/* Prueba del servidor de Enlace: dos aparatos de mentira contra un worker.
   Local:  npx wrangler dev --port 8799 --local   y   node prueba.mjs http://127.0.0.1:8799 <token>
   El token sale de una cuenta de prueba (en local se mete en KV a mano). */
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const BASE = process.argv[2], TOKEN = process.argv[3];
const K = crypto.randomBytes(32);
const id = () => crypto.randomBytes(16).toString('hex');
const cifra = (de, t, o) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', K, iv); c.setAAD(Buffer.from(`naviris-enlace:1|${de}|${t}`)); return Buffer.concat([iv, c.update(JSON.stringify(o)), c.final(), c.getAuthTag()]).toString('base64'); };
const abre = (de, t, b) => { const x = Buffer.from(b, 'base64'), d = crypto.createDecipheriv('aes-256-gcm', K, x.subarray(0, 12)); d.setAAD(Buffer.from(`naviris-enlace:1|${de}|${t}`)); d.setAuthTag(x.subarray(-16)); return JSON.parse(d.update(x.subarray(12, -16), undefined, 'utf8') + d.final('utf8')); };
const post = (r, b, tk) => fetch(BASE + r, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tk ? { Authorization: 'Bearer ' + tk } : {}) }, body: JSON.stringify(b || {}) }).then((x) => x.json());
class Ap {
  constructor(tipo) { this.d = id(); this.tipo = tipo; this.todo = []; }
  async entra(token) {
    this.token = token || this.token;
    this.ws = new WebSocket(BASE.replace(/^http/, 'ws') + `/ws?d=${this.d}&tipo=${this.tipo}`, ['naviris-enlace', 'tok.' + this.token]);
    this.ws.onmessage = (e) => this.todo.push(e.data === 'pong' ? { t: 'pong' } : JSON.parse(e.data));
    this.ws.onclose = (e) => { this.cierre = e.code; };
    await new Promise((ok, no) => { this.ws.onopen = ok; this.ws.onerror = () => no(new Error('no conecta')); });
    this.manda({ t: 'hola', info: cifra(this.d, 'info', { nombre: this.tipo, tipo: this.tipo, version: '1' }) });
    return this.espera((m) => m.t === 'lista');
  }
  manda(o) { this.ws.send(typeof o === 'string' ? o : JSON.stringify(o)); }
  async espera(f, ms = 5000) { const fin = Date.now() + ms; while (Date.now() < fin) { const i = this.todo.findIndex(f); if (i >= 0) return this.todo.splice(i, 1)[0]; await new Promise((r) => setTimeout(r, 20)); } throw new Error(`${this.tipo}: no llegó ${f}`); }
}
const pasa = (t) => console.log('ok  ' + t);

assert.equal((await fetch(BASE + '/ws')).status, 426); pasa('sin WebSocket: 426');
await assert.rejects(new Ap('pc').entra('0'.repeat(64))); pasa('token falso: no entra');
assert.equal((await post('/par/nuevo')).ok, false); assert.equal((await post('/par/canjear', { codigo: id() })).ok, false); pasa('emparejar sin sesión o con código inventado: no');
const pc = new Ap('pc'); assert.deepEqual((await pc.entra(TOKEN)).aparatos.filter((a) => a.online), []);
const par = await post('/par/nuevo', {}, TOKEN); assert.ok(par.ok);
const can = await post('/par/canjear', { codigo: par.codigo }); assert.ok(can.ok && can.token !== TOKEN && can.email);
assert.equal((await post('/par/canjear', { codigo: par.codigo })).ok, false); pasa('el código vale una sola vez y da otra sesión');
pc.manda({ t: 'estado', c: cifra(pc.d, 'estado', { pestanas: [{ id: 1, u: 'https://a.test', t: 'A' }] }) });
await new Promise((r) => setTimeout(r, 300));
const mv = new Ap('movil'); const l = await mv.entra(can.token);
const yo = l.aparatos.find((a) => a.d === pc.d); assert.ok(yo.online); assert.equal(abre(pc.d, 'info', yo.info).nombre, 'pc'); assert.equal(abre(pc.d, 'estado', yo.estado).pestanas[0].t, 'A');
assert.equal((await pc.espera((m) => m.t === 'aparato')).d, mv.d); pasa('el móvil ve el PC con sus pestañas y el PC se entera');
mv.manda('ping'); await mv.espera((m) => m.t === 'pong'); pasa('ping');
const envia = (de, a, o, guardar, mid = id()) => { de.manda({ t: 'msg', para: a.d || a, id: mid, guardar, c: cifra(de.d, 'msg', o) }); return mid; };
let t0 = performance.now(); let mid = envia(mv, pc, { k: 'orden', a: 'pausa' });
let m = await pc.espera((x) => x.t === 'msg' && x.id === mid); assert.equal(abre(mv.d, 'msg', m.c).a, 'pausa'); const ida = Math.round(performance.now() - t0);
await mv.espera((x) => x.t === 'entregado' && x.id === mid); pasa(`orden del móvil al PC en ${ida} ms`);
const trozo = crypto.randomBytes(256 * 1024).toString('base64'); mid = envia(pc, mv, { k: 'archivo-trozo', aid: 'x', i: 0, b: trozo });
m = await mv.espera((x) => x.id === mid && x.t === 'msg'); assert.equal(abre(pc.d, 'msg', m.c).b, trozo); pasa('trozo de archivo de 256 KB');
mv.ws.close(); assert.equal((await pc.espera((x) => x.t === 'aparato' && x.online === false)).d, mv.d); pasa('el PC ve que el móvil se fue');
mid = envia(pc, mv, { k: 'orden', a: 'play' }, false); await pc.espera((x) => x.t === 'sin' && x.id === mid);
mid = envia(pc, mv, { k: 'enlace', u: 'https://b.test' }, true); await pc.espera((x) => x.t === 'guardado' && x.id === mid);
await mv.entra(); m = await mv.espera((x) => x.id === mid); assert.ok(m.guardado); mv.manda({ t: 'ok', ids: [mid] }); await new Promise((r) => setTimeout(r, 300));
mv.ws.close(); await new Promise((r) => setTimeout(r, 200)); mv.todo = []; await mv.entra(); await assert.rejects(mv.espera((x) => x.t === 'msg', 700)); pasa('apagado: se guarda, llega al volver y no se repite');
pc.manda({ t: 'olvidar', d: mv.d }); await pc.espera((x) => x.t === 'fuera'); await new Promise((r) => setTimeout(r, 400)); assert.equal(mv.cierre, 4001);
if (!process.argv.includes('--remoto')) await assert.rejects(mv.entra()); pasa('quitar un aparato lo echa y anula su sesión');
pc.manda({ t: 'olvidar', d: pc.d });   // la prueba no deja rastro
await new Promise((r) => setTimeout(r, 400)); console.log('TODO BIEN'); process.exit(0);
