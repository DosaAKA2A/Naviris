/* La VPN como un espacio más: el turno entre las dos ventanas, con ventanas y proceso de mentira.
   Con los de verdad: test/tor/espacio.js. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { creaVPN } = require('../src/vpn-espacio');
const { monta } = require('../src/tor/espacio');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const CAJA = { x: 100, y: 80, width: 1200, height: 800 };

let encima = [], vistos = [];   // las ventanas a la vista, de abajo arriba; y lo que se ha visto aparecer o desaparecer
const orden = () => [...encima.filter((w) => !w.top), ...encima.filter((w) => w.top)];
class Ventana extends EventEmitter {
  constructor(nombre, { visible = false, caja = CAJA, maxima = false } = {}) { super(); Object.assign(this, { nombre, caja: { ...caja }, maxima, visible, rota: false, foco: false, top: false, dicho: [] }); this.webContents = { send: (...a) => this.dicho.push(a), focus: () => { this.teclado = true; } }; if (visible) encima.push(this); }
  isDestroyed() { return this.rota; } isVisible() { return this.visible; } isMaximized() { return this.maxima; } isMinimized() { return false; }
  getBounds() { return { ...this.caja }; } getNormalBounds() { return { ...this.caja }; } setBounds(c) { if (this.visible && orden().at(-1) === this) vistos.push(this.nombre + ' se mueve'); this.caja = { ...c }; } setAppDetails(d) { this.detalles = d; }
  // Al abrirse queda por encima de las normales, que es lo peor que puede hacer Windows.
  showInactive() { if (!this.visible) { this.visible = true; encima.push(this); if (orden().at(-1) === this) vistos.push(this.nombre + ' aparece'); this.emit('show'); } }
  maximize() { this.maxima = true; this.showInactive(); } unmaximize() { this.maxima = false; this.showInactive(); }
  hide() { if (this.visible && orden().at(-1) === this) vistos.push(this.nombre + ' desaparece'); this.visible = false; this.foco = false; encima = encima.filter((w) => w !== this); this.emit('hide'); }
  setAlwaysOnTop(si) { if (this.top === si) return; this.top = si; if (this.visible) encima = [...encima.filter((w) => w !== this), this]; }
  focus() { this.foco = this.visible; } close() { const e = { preventDefault() { this.no = true; } }; this.emit('close', e); if (!e.no) { this.rota = true; this.hide(); this.emit('closed'); } }
}
// Un Naviris de siempre y el proceso de la VPN, unidos por un canal que tarda un poco, como el de verdad.
function pareja(op = {}) {
  encima = []; vistos = []; const otro = new Ventana('otro programa', { visible: true }), w = new Ventana('siempre', { visible: true, ...op });
  const r = { otro, w, avisos: [], abiertas: [], nuevas: [], lanzadas: 0, matados: [] };
  const lanza = async () => {
    r.lanzadas++; const hijo = new EventEmitter(), dentro = new EventEmitter(); Object.assign(hijo, { connected: true, exitCode: null, signalCode: null, pid: 1000 + r.lanzadas });
    hijo.limpio = new Promise((b) => hijo.once('exit', b)); const muere = () => { if (hijo.exitCode !== null) return; hijo.exitCode = 0; hijo.connected = false; if (r.v.visible) r.v.hide(); r.v.rota = true; hijo.emit('exit', 0); };
    hijo.send = (m) => setTimeout(() => hijo.connected && dentro.emit('message', JSON.parse(JSON.stringify(m))), 2); dentro.send = (m) => setTimeout(() => hijo.connected && hijo.emit('message', JSON.parse(JSON.stringify(m))), 2);
    r.v = new Ventana('vpn'); r.hijo = hijo; r.muere = muere;
    r.dentro = monta({ app: Object.assign(new EventEmitter(), { quit: () => { if (!op.terca) muere(); } }), win: r.v, proceso: dentro, avisa: (...a) => r.v.dicho.push(a), pinta: () => espera(3), lista: espera(op.tarda || 5) });
    return hijo;
  };
  r.vpn = creaVPN({ lanza, avisa: (c, x) => r.avisos.push(x), pinta: () => espera(3), abre: (u, win) => r.abiertas.push([u, win && win.nombre]), ventana: (p) => r.nuevas.push(p), mata: (pid) => { r.matados.push(pid); r.muere(); }, registra: () => {} });
  r.entra = (win = w) => r.vpn.entra(win, { tema: 'rojo', identidad: 'com.x', espacios: [{ id: null, nombre: 'General' }] });
  return r;
}
const arriba = () => orden().at(-1).nombre;
const sinVerse = () => assert.deepEqual(vistos, [], 'nada aparece ni desaparece a la vista');
const pasos = (w) => w.dicho.filter((x) => x[0] === 'vpn:paso').map((x) => x[1]), sinPasos = (w) => w.dicho.filter((x) => x[0] !== 'vpn:paso');
const una = (r) => assert.equal([r.w, r.v].filter((x) => x.visible).length, 1, 'se ve una y solo una');

test('entrar: la VPN, en el mismo sitio, delante de todo y con el teclado', async () => {
  const r = pareja(); await r.entra(); await espera(700); una(r);
  assert.equal(arriba(), 'vpn'); assert.deepEqual(r.v.caja, CAJA); assert.ok(r.v.foco && r.v.teclado); assert.ok(!r.v.top && !r.w.top, 'no se queda por encima de los demás programas'); sinVerse(); assert.deepEqual(pasos(r.w), [true], 'la de siempre deja la hoja vacía antes de irse');
  assert.deepEqual(r.v.dicho[0], ['vpn:entra', { tema: 'rojo', espacios: [{ id: null, nombre: 'General' }] }]); assert.equal(r.v.dicho[1][0], 'vpn:visible');
  assert.deepEqual(r.v.detalles, { appId: 'com.x' }, 'la misma identidad para la barra de tareas'); await r.entra(); assert.equal(r.lanzadas, 1);
});
test('volver: la de siempre donde se dejó la VPN, delante de otros programas y con el teclado', async () => {
  const r = pareja(); await r.entra(); r.v.caja = { x: 5, y: 6, width: 1000, height: 700 }; r.dentro.vuelve('abc123'); await espera(700); una(r);
  assert.equal(arriba(), 'siempre'); assert.deepEqual(r.w.caja, r.v.caja); assert.ok(r.w.foco && !r.w.top && !r.v.top); assert.deepEqual(sinPasos(r.w), [['vpn:a-espacio', 'abc123']]); assert.deepEqual(pasos(r.w), [true, false]); assert.deepEqual(vistos.filter((x) => !/se mueve/.test(x)), []);
  await r.entra(); r.dentro.vuelve(undefined); await espera(700); assert.equal(sinPasos(r.w).length, 1, 'sin elegir espacio, se queda el que estaba');
  await r.entra(); r.dentro.vuelve(null); await espera(700); assert.deepEqual(sinPasos(r.w)[1], ['vpn:a-espacio', null]);
  await r.entra(); r.dentro.vuelve('../../x'); await espera(700); assert.equal(sinPasos(r.w).length, 2, 'un nombre raro no llega');
});
test('maximizada se queda maximizada, en los dos sentidos', async () => {
  const r = pareja({ maxima: true }); await r.entra(); assert.ok(r.v.maxima); sinVerse(); r.dentro.vuelve(); await espera(900); una(r); assert.ok(r.w.maxima); sinVerse(); await r.entra(); await r.vpn.vuelve(); assert.ok(r.w.maxima, 'también si la llama un enlace de fuera'); sinVerse();
  await r.entra(); r.v.unmaximize(); r.v.caja = { ...CAJA, x: 7 }; r.dentro.vuelve(); await espera(700); assert.equal(r.w.maxima, false); assert.equal(r.w.caja.x, 7);
});
test('entrar y salir a toda prisa acaba siempre con una a la vista', async () => {
  for (const v of [0, 4, 11]) { const r = pareja({ tarda: v }); for (let i = 0; i < 6; i++) { r.entra().catch(() => {}); await espera(v); if (r.dentro) r.dentro.vuelve(); await espera(12 - v); } await espera(5200); sinVerse(); una(r); assert.equal(r.lanzadas, 1); assert.ok(!r.w.top && !r.v.top); }
});
test('si algo enseña la ventana de siempre por su cuenta, la VPN se aparta', async () => {
  const r = pareja(); await r.entra(); r.w.showInactive(); await espera(700); una(r); assert.equal(r.vpn.tapa(r.w), false); await r.entra(); una(r); assert.equal(r.v.visible, true);
});
test('desde otra ventana, la VPN pasa a ella y la primera vuelve', async () => {
  const r = pareja(), b = new Ventana('b', { visible: true, caja: { ...CAJA, x: 900 } }); await r.entra(); await r.entra(b); assert.deepEqual([r.w.visible, b.visible, r.v.visible, r.v.caja.x], [true, false, true, 900]);
});
test('si la VPN se cae, vuelve la de siempre y avisa; si se apaga, no avisa', async () => {
  const r = pareja(); await r.entra(); r.muere(); await espera(700); assert.ok(r.w.visible && r.w.foco); assert.deepEqual(r.w.dicho.at(-1), ['vpn:caida']); assert.equal(r.avisos.at(-1), null);
  await r.entra(); assert.equal(r.lanzadas, 2); r.dentro.vuelve(null, true); await espera(700); assert.equal(r.vpn.encendida(), false); assert.ok(r.w.visible); assert.equal(r.w.dicho.filter((x) => x[0] === 'vpn:caida').length, 1);
});
test('si no quiere apagarse, se la termina', async () => {
  const r = pareja({ terca: true }); await r.entra(); await r.vpn.vuelve(); await r.vpn.apaga(40); assert.equal(r.matados.length, 1); assert.equal(r.vpn.encendida(), false);
});
test('cerrar la VPN cierra también la ventana que tapaba', async () => {
  const r = pareja(); await r.entra(); r.v.close(); await espera(700); assert.equal(r.w.rota, true); assert.equal(r.vpn.encendida(), false);
});
test('si la de siempre ya no está, al volver nace una normal', async () => {
  const r = pareja(); await r.entra(); r.w.rota = true; r.w.emit('closed'); r.dentro.vuelve(null); await espera(700); assert.deepEqual(r.nuevas, [false]); assert.equal(r.v.visible, false);
});
test('«abrir sin VPN», solo direcciones web; y las ventanas nuevas, fuera', async () => {
  const r = pareja(); await r.entra(); for (const u of ['file:///c:/x', 'javascript:1', 'naviris://app', 7]) r.dentro.fuera(u); await espera(700); assert.deepEqual(r.abiertas, []); assert.ok(r.v.visible);
  r.dentro.fuera('https://a.com/'); await espera(700); assert.deepEqual(r.abiertas, [['https://a.com/', 'siempre']]); una(r); r.dentro.ventana(false); r.dentro.ventana(true); await espera(700); assert.deepEqual(r.nuevas, [false, true]);
});
test('el tema cambiado en la VPN llega a los demás espacios, y solo si es un nombre de tema', async () => {
  const r = pareja(), v = []; const de = r.avisos.push.bind(r.avisos); r.avisos.push = (x) => { if (typeof x === 'string') v.push(x); return de(x); };
  await r.entra(); r.dentro.tema('rosa'); r.dentro.tema('<img src=x>'); r.dentro.tema(null); await espera(700); assert.deepEqual(v, ['rosa']);
});
test('si no arranca, lo dice y todo sigue como estaba', async () => {
  const r = pareja(); const vpn = creaVPN({ lanza: async () => { throw Object.assign(new Error('no'), { motivo: 'sin-red' }); }, avisa() {}, pinta: async () => {}, abre() {}, ventana() {} });
  await assert.rejects(vpn.entra(r.w, {}), { motivo: 'sin-red' }); assert.ok(r.w.visible); await assert.rejects(vpn.entra(r.w, {}), { motivo: 'sin-red' });
});
