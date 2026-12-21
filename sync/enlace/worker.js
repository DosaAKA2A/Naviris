/* Enlace Naviris: une en vivo los aparatos de una cuenta (ver PROTOCOLO.md).
 *
 * El contenido llega cifrado con una clave que solo tienen los aparatos: aquí
 * se reparte y, si el destino está apagado, se guarda hasta 7 días sin poder
 * leerlo. Va en un worker aparte de naviris-account para que un fallo de aquí
 * no deje a nadie sin entrar en su cuenta; de aquel solo usa las sesiones (KV
 * `tok:<sha256(token)>` -> correo).
 *
 * Desplegar: npx wrangler deploy (desde sync/enlace/). Salud: GET /health */
import { DurableObject } from 'cloudflare:workers';

const TOKEN_TTL = 90 * 24 * 3600;
const PAREJA_MS = 3 * 60 * 1000;
const MAX_MSG = 900 * 1024;
const MAX_INFO = 2 * 1024, MAX_ESTADO = 128 * 1024, MAX_GUARDADO = 64 * 1024;
const MAX_COLA = 50, MAX_APARATOS = 12;
const COLA_MS = 7 * 24 * 3600 * 1000;
const APARATO_MS = 90 * 24 * 3600 * 1000;
const ID = /^[0-9a-f]{32}$/;
const MID = /^[A-Za-z0-9_-]{6,64}$/;

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  }
});
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const azar = (n) => crypto.getRandomValues(new Uint8Array(n));
const huella = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return json({ ok: true });
    if (url.pathname === '/health') return json({ ok: true, service: 'naviris-enlace' });

    if (url.pathname === '/ws') {
      if ((req.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') return json({ ok: false, error: 'Falta el WebSocket' }, 426);
      const m = (req.headers.get('Sec-WebSocket-Protocol') || '').match(/(?:^|[,\s])tok\.([0-9a-f]{64})(?:$|[,\s])/);
      const d = url.searchParams.get('d') || '', tipo = url.searchParams.get('tipo') === 'movil' ? 'movil' : 'pc';
      if (!m || !ID.test(d)) return json({ ok: false, error: 'Petición no válida' }, 401);
      const h = await huella(m[1]);
      const email = await env.SYNC.get('tok:' + h);
      if (!email) return json({ ok: false, error: 'Sesión caducada: vuelve a entrar' }, 401);
      // Lo que ve el objeto lo pone el worker: nada de lo que mande el cliente en estas cabeceras vale
      return env.ENLACE.get(env.ENLACE.idFromName(email)).fetch('https://enlace/ws', {
        headers: { Upgrade: 'websocket', 'X-Aparato': d, 'X-Tipo': tipo, 'X-Sesion': h }
      });
    }

    if (req.method === 'POST' && url.pathname === '/par/nuevo') {
      const m = (req.headers.get('Authorization') || '').match(/^Bearer ([0-9a-f]{64})$/);
      const email = m && await env.SYNC.get('tok:' + (await huella(m[1])));
      if (!email) return json({ ok: false, error: 'Sesión caducada: vuelve a entrar' }, 401);
      const codigo = hex(azar(16));
      const caduca = await env.PAREJA.get(env.PAREJA.idFromName(codigo)).crear(email);
      return json({ ok: true, codigo, caduca });
    }

    if (req.method === 'POST' && url.pathname === '/par/canjear') {
      let codigo = '';
      try { codigo = String((await req.json()).codigo || ''); } catch { /* sin cuerpo */ }
      const email = ID.test(codigo) ? await env.PAREJA.get(env.PAREJA.idFromName(codigo)).canjear() : null;
      if (!email) return json({ ok: false, error: 'Este código ya no vale. Saca uno nuevo en el ordenador.' }, 404);
      const token = hex(azar(32));
      await env.SYNC.put('tok:' + (await huella(token)), email, { expirationTtl: TOKEN_TTL });
      // La sesión que tenía ese aparato se queda sin uso: se cierra
      const antes = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('Authorization') || '');
      if (antes) await env.SYNC.delete('tok:' + (await huella(antes[1])));
      return json({ ok: true, token, email });
    }
    return json({ ok: false, error: 'Ruta desconocida' }, 404);
  }
};

/* Un código de vinculación: vale una vez y tres minutos. Va en su propio
   objeto y no en KV porque KV tarda en verse desde otra red. */
export class Pareja extends DurableObject {
  async crear(email) {
    const caduca = Date.now() + PAREJA_MS;
    await this.ctx.storage.put('p', { email, caduca });
    await this.ctx.storage.setAlarm(caduca + 1000);
    return caduca;
  }
  async canjear() {
    const p = await this.ctx.storage.get('p');
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    return p && p.caduca > Date.now() ? p.email : null;
  }
  async alarm() { await this.ctx.storage.deleteAll(); }
}

export class Enlace extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`CREATE TABLE IF NOT EXISTS aparatos (d TEXT PRIMARY KEY, tipo TEXT, info TEXT, estado TEXT, sesion TEXT, visto INTEGER)`);
      this.sql.exec(`CREATE TABLE IF NOT EXISTS cola (para TEXT, id TEXT, de TEXT, c TEXT, ts INTEGER, PRIMARY KEY (para, id))`);
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(req) {
    const d = req.headers.get('X-Aparato'), tipo = req.headers.get('X-Tipo'), sesion = req.headers.get('X-Sesion');
    this.limpia();
    const nuevo = !this.fila(d);
    if (nuevo && this.sql.exec('SELECT COUNT(*) n FROM aparatos').one().n >= MAX_APARATOS) {
      return json({ ok: false, error: 'Hay demasiados aparatos en esta cuenta. Quita alguno.' }, 409);
    }
    for (const viejo of this.ctx.getWebSockets(d)) { try { viejo.close(4002, 'otra copia'); } catch { /* ya cerrado */ } }
    this.sql.exec('INSERT INTO aparatos (d, tipo, sesion, visto) VALUES (?, ?, ?, ?) ON CONFLICT(d) DO UPDATE SET tipo = excluded.tipo, sesion = excluded.sesion, visto = excluded.visto', d, tipo, sesion, Date.now());
    const [cliente, servidor] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(servidor, [d]);
    servidor.serializeAttachment({ d, saludo: false });
    return new Response(null, { status: 101, webSocket: cliente, headers: { 'Sec-WebSocket-Protocol': 'naviris-enlace' } });
  }

  fila(d) { return this.sql.exec('SELECT * FROM aparatos WHERE d = ?', d).toArray()[0] || null; }
  // Los que han saludado y siguen abiertos; `menos` = el socket que se está cerrando
  sockets(d, menos) {
    return this.ctx.getWebSockets(d).filter((w) => w !== menos && w.readyState === 1 && w.deserializeAttachment()?.saludo);
  }
  manda(ws, obj) { try { ws.send(JSON.stringify(obj)); return true; } catch { return false; } }
  aLosDemas(d, obj) { for (const w of this.sockets()) if (w.deserializeAttachment().d !== d) this.manda(w, obj); }
  ficha(f, online) { return { d: f.d, tipo: f.tipo, info: f.info, online, visto: f.visto }; }
  limpia() {
    const ahora = Date.now();
    this.sql.exec('DELETE FROM cola WHERE ts < ?', ahora - COLA_MS);
    this.sql.exec('DELETE FROM aparatos WHERE visto < ?', ahora - APARATO_MS);
  }

  async webSocketMessage(ws, texto) {
    if (typeof texto !== 'string' || texto.length > MAX_MSG) { ws.close(1009, 'demasiado grande'); return; }
    if (texto === 'ping') { ws.send('pong'); return; }
    const yo = ws.deserializeAttachment();
    let m; try { m = JSON.parse(texto); } catch { return; }
    if (!m || typeof m !== 'object') return;

    if (m.t === 'hola') {
      if (typeof m.info !== 'string' || m.info.length > MAX_INFO || !this.fila(yo.d)) return;
      ws.serializeAttachment({ ...yo, saludo: true });
      this.sql.exec('UPDATE aparatos SET info = ?, visto = ? WHERE d = ?', m.info, Date.now(), yo.d);
      const otros = this.sql.exec('SELECT * FROM aparatos WHERE d != ? AND info IS NOT NULL ORDER BY visto DESC', yo.d).toArray();
      this.manda(ws, { t: 'lista', tu: yo.d, aparatos: otros.map((f) => ({ ...this.ficha(f, this.sockets(f.d).length > 0), estado: f.estado })) });
      this.aLosDemas(yo.d, { t: 'aparato', ...this.ficha(this.fila(yo.d), true) });
      for (const g of this.sql.exec('SELECT * FROM cola WHERE para = ? ORDER BY ts', yo.d).toArray()) {
        this.manda(ws, { t: 'msg', de: g.de, id: g.id, c: g.c, guardado: true });
      }
      return;
    }
    if (!yo.saludo) return;

    if (m.t === 'estado') {
      if (typeof m.c !== 'string' || m.c.length > MAX_ESTADO) return;
      this.sql.exec('UPDATE aparatos SET estado = ?, visto = ? WHERE d = ?', m.c, Date.now(), yo.d);
      this.aLosDemas(yo.d, { t: 'estado', de: yo.d, c: m.c });
    } else if (m.t === 'msg') {
      if (typeof m.c !== 'string' || !MID.test(m.id || '')) return;
      const destinos = m.para === '*'
        ? this.sql.exec('SELECT d FROM aparatos WHERE d != ? AND info IS NOT NULL', yo.d).toArray().map((f) => f.d)
        : (ID.test(m.para || '') && m.para !== yo.d && this.fila(m.para) ? [m.para] : []);
      let entregado = false, guardado = false;
      for (const d of destinos) {
        const vivos = this.sockets(d);
        const guardar = m.guardar === true && m.c.length <= MAX_GUARDADO;
        /* Con `guardar` se apunta aunque parezca conectado: un móvil que perdió
           la red sigue contando como abierto un rato y el mensaje se perdería.
           Se borra cuando el aparato contesta `ok`. */
        if (guardar) {
          this.sql.exec('INSERT OR IGNORE INTO cola (para, id, de, c, ts) VALUES (?, ?, ?, ?, ?)', d, m.id, yo.d, m.c, Date.now());
          this.sql.exec('DELETE FROM cola WHERE para = ? AND id NOT IN (SELECT id FROM cola WHERE para = ? ORDER BY ts DESC LIMIT ?)', d, d, MAX_COLA);
          guardado = true;
        }
        for (const w of vivos) if (this.manda(w, { t: 'msg', de: yo.d, id: m.id, c: m.c, guardado: guardar })) entregado = true;
      }
      this.manda(ws, { t: entregado ? 'entregado' : guardado ? 'guardado' : 'sin', id: m.id });
    } else if (m.t === 'ok' && Array.isArray(m.ids)) {
      for (const id of m.ids.slice(0, MAX_COLA)) if (typeof id === 'string') this.sql.exec('DELETE FROM cola WHERE para = ? AND id = ?', yo.d, id);
    } else if (m.t === 'olvidar' && ID.test(m.d || '')) {
      const f = this.fila(m.d); if (!f) return;
      this.sql.exec('DELETE FROM aparatos WHERE d = ?', m.d);
      this.sql.exec('DELETE FROM cola WHERE para = ?', m.d);
      // Sin su sesión no puede volver a entrar aunque conserve la clave
      if (f.sesion) await this.env.SYNC.delete('tok:' + f.sesion);
      for (const w of this.ctx.getWebSockets(m.d)) { try { w.close(4001, 'quitado'); } catch { /* ya cerrado */ } }
      for (const w of this.sockets()) if (w.deserializeAttachment().d !== m.d) this.manda(w, { t: 'fuera', d: m.d });
    }
  }

  seFue(ws) {
    const { d, saludo } = ws.deserializeAttachment() || {};
    if (!d || !saludo || this.sockets(d, ws).length) return;
    const f = this.fila(d); if (!f) return;   // quitado: ya se avisó
    this.sql.exec('UPDATE aparatos SET visto = ? WHERE d = ?', Date.now(), d);
    this.aLosDemas(d, { t: 'aparato', ...this.ficha({ ...f, visto: Date.now() }, false) });
  }
  async webSocketClose(ws, code) { this.seFue(ws); try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* ya cerrado */ } }
  async webSocketError(ws) { this.seFue(ws); }
}
