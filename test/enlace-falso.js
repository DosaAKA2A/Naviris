'use strict';
// El servidor de Enlace para las pruebas, en memoria. `servidor()` da el WebSocket
// y el fetch de mentira a enlace.test.js; `escucha()` lo pone en un puerto de
// verdad para el Naviris de la prueba e2e, sin dependencias.
const crypto = require('node:crypto');
const http = require('node:http');

/* El servidor de mentira hace lo mismo que worker.js: reparte sin leer */
function servidor() {
  const vivos = new Map(), fichas = new Map(), cola = [], codigos = new Set();
  const visto = [];   // todo lo que pasa por él, para comprobar que no puede leer nada
  class WS {
    constructor(url) {
      this.d = new URL(url).searchParams.get('d'); this.tipo = new URL(url).searchParams.get('tipo'); this.readyState = 0;
      setImmediate(() => { this.readyState = 1; vivos.set(this.d, this); this.onopen?.(); });
    }
    da(o) { setImmediate(() => this.readyState === 1 && this.onmessage?.({ data: typeof o === 'string' ? o : JSON.stringify(o) })); }
    demas() { return [...vivos.values()].filter((w) => w.d !== this.d); }
    send(t) {
      visto.push(t); if (t === 'ping') { this.da('pong'); return; }
      const m = JSON.parse(t), yo = this.d;
      if (m.t === 'hola') {
        this.da({ t: 'lista', tu: yo, aparatos: [...fichas.entries()].filter(([d]) => d !== yo).map(([d, f]) => ({ d, ...f, online: vivos.has(d) })) });
        fichas.set(yo, { tipo: this.tipo, info: m.info, visto: Date.now(), estado: null });
        this.demas().forEach((w) => w.da({ t: 'aparato', d: yo, tipo: this.tipo, info: m.info, online: true, visto: Date.now() }));
        cola.filter((x) => x.para === yo).forEach((x) => this.da({ t: 'msg', de: x.de, id: x.id, c: x.c, guardado: true }));
      } else if (m.t === 'estado') { fichas.get(yo).estado = m.c; this.demas().forEach((w) => w.da({ t: 'estado', de: yo, c: m.c })); }
      else if (m.t === 'msg') {
        const w = vivos.get(m.para);
        if (m.guardar) cola.push({ para: m.para, de: yo, id: m.id, c: m.c });
        if (w) w.da({ t: 'msg', de: yo, id: m.id, c: m.c, guardado: !!m.guardar });
        this.da({ t: w ? 'entregado' : m.guardar ? 'guardado' : 'sin', id: m.id });
      } else if (m.t === 'ok') { for (const id of m.ids) { const i = cola.findIndex((x) => x.id === id && x.para === yo); if (i >= 0) cola.splice(i, 1); } }
      else if (m.t === 'olvidar') { fichas.delete(m.d); const w = vivos.get(m.d); vivos.delete(m.d); if (w) { w.readyState = 3; setImmediate(() => w.onclose?.({ code: 4001 })); } this.demas().forEach((x) => x.da({ t: 'fuera', d: m.d })); this.da({ t: 'fuera', d: m.d }); }
    }
    close() { if (this.readyState === 3) return; this.readyState = 3; vivos.delete(this.d); const f = fichas.get(this.d); if (f) this.demas().forEach((w) => w.da({ t: 'aparato', d: this.d, ...f, online: false })); setImmediate(() => this.onclose?.({ code: 1000 })); }
  }
  const pide = async (url, o) => ({ json: async () => {
    if (url.endsWith('/par/nuevo')) { const codigo = crypto.randomBytes(16).toString('hex'); codigos.add(codigo); return { ok: true, codigo }; }
    return codigos.delete(JSON.parse(o.body).codigo) ? { ok: true, token: 'b'.repeat(64), email: 'x@x.test' } : { ok: false, error: 'Este código ya no vale' };
  } });
  return { WebSocket: WS, fetch: pide, visto };
}

/* WebSocket del lado del servidor, lo justo: marcos de texto enmascarados del
   cliente (con sus continuaciones), y texto o cierre hacia él. */
async function escucha(paginas = {}) {
  const srv = servidor();
  const web = http.createServer((req, res) => {
    const ruta = req.url.split('?')[0];
    if (req.method === 'POST') {
      let c = ''; req.on('data', (d) => { c += d; });
      req.on('end', async () => { const r = await (await srv.fetch(ruta, { body: c || '{}' })).json(); res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(r)); });
      return;
    }
    const p = paginas[ruta]; if (!p) { res.statusCode = 404; res.end(); return; }
    res.setHeader('Content-Type', p.tipo); res.setHeader('Accept-Ranges', 'bytes');
    const b = Buffer.from(p.cuerpo), m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    if (!m) { res.end(b); return; }
    const a = Number(m[1]), z = m[2] ? Number(m[2]) : b.length - 1;
    res.statusCode = 206; res.setHeader('Content-Range', `bytes ${a}-${z}/${b.length}`); res.end(b.subarray(a, z + 1));
  });
  web.on('upgrade', (req, s) => {
    const firma = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${firma}\r\nSec-WebSocket-Protocol: naviris-enlace\r\n\r\n`);
    const marco = (op, b) => {
      const cab = b.length < 126 ? Buffer.from([0x80 | op, b.length]) : b.length < 65536 ? Buffer.from([0x80 | op, 126, b.length >> 8, b.length & 255]) : Buffer.concat([Buffer.from([0x80 | op, 127]), (() => { const l = Buffer.alloc(8); l.writeBigUInt64BE(BigInt(b.length)); return l; })()]);
      if (!s.destroyed) s.write(Buffer.concat([cab, b]));
    };
    const w = new srv.WebSocket('http://x' + req.url), cola = [];
    let listo = false;
    w.onopen = () => { listo = true; cola.forEach((t) => w.send(t)); };
    w.onmessage = (e) => marco(1, Buffer.from(e.data));
    w.onclose = (e) => { const b = Buffer.alloc(2); b.writeUInt16BE(e.code || 1000); marco(8, b); s.end(); };
    let buf = Buffer.alloc(0), partes = [];
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 2) return;
        let n = buf[1] & 127, i = 2;
        if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); i = 4; } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); i = 10; }
        if (buf.length < i + 4 + n) return;
        const mas = buf.subarray(i, i + 4), dato = Buffer.from(buf.subarray(i + 4, i + 4 + n)), op = buf[0] & 15, fin = buf[0] & 128;
        for (let k = 0; k < n; k++) dato[k] ^= mas[k & 3];
        buf = buf.subarray(i + 4 + n);
        if (op === 8) { w.close(); s.end(); return; }
        if (op === 9) { marco(10, dato); continue; }
        if (op > 2) continue;
        partes.push(dato);
        if (fin) { const t = Buffer.concat(partes).toString('utf8'); partes = []; if (listo) w.send(t); else cola.push(t); }
      }
    });
    s.on('close', () => w.close()); s.on('error', () => {});
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${web.address().port}`, visto: srv.visto, cierra: () => { web.closeAllConnections(); web.close(); } };
}
module.exports = { servidor, escucha };
