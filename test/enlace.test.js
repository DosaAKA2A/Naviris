'use strict';
// Enlace entre aparatos (src/enlace.js): dos Naviris de mentira que hablan de
// verdad, por un servidor en memoria o, con NAVIRIS_ENLACE_PRUEBA=<url> y
// NAVIRIS_ENLACE_TOKEN, por el worker de sync/enlace.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const e = require('../src/enlace.js');
const { servidor } = require('./enlace-falso.js');

const REAL = process.env.NAVIRIS_ENLACE_PRUEBA;
const T1 = process.env.NAVIRIS_ENLACE_TOKEN || 'a'.repeat(64);
const espera = async (f, ms = 6000) => { const fin = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > fin) throw new Error('no llegó: ' + f); await new Promise((r) => setTimeout(r, 15)); } };

const carpetas = [];
function aparato(nombre, tipo, srv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nav-enlace-')); carpetas.push(dir);
  let datos = null; const avisos = [];
  const x = e.creaEnlace({
    lee: () => datos, guarda: (d) => { datos = { ...d }; }, avisa: (t, d) => { if (t !== 'cambia') avisos.push([t, d]); },
    nombre, tipo, version: '1', carpeta: () => dir, servidor: REAL,
    nombreLibre: (c, n) => { let r = path.join(c, n), i = 1; while (fs.existsSync(r)) r = path.join(c, i++ + '-' + n); return r; },
    ...(srv ? { WebSocket: srv.WebSocket, fetch: srv.fetch } : {})
  });
  return { x, dir, avisos, datos: () => datos, de: (t) => { const i = avisos.findIndex((a) => a[0] === t); return i < 0 ? null : avisos.splice(i, 1)[0][1]; } };
}
test.after(() => carpetas.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

test('cifrado: solo se lee con la misma clave, el mismo remitente y sin tocar', () => {
  const k = crypto.randomBytes(32), de = 'a'.repeat(32), c = e.cifra(k, de, 'msg', { x: 'ñandú' });
  assert.equal(e.descifra(k, de, 'msg', c).x, 'ñandú');
  assert.equal(e.descifra(crypto.randomBytes(32), de, 'msg', c), null);
  assert.equal(e.descifra(k, 'b'.repeat(32), 'msg', c), null);
  assert.equal(e.descifra(k, de, 'estado', c), null);
  const b = Buffer.from(c, 'base64'); b[20] ^= 1; assert.equal(e.descifra(k, de, 'msg', b.toString('base64')), null);
  assert.equal(e.descifra(k, de, 'msg', 'corto'), null);
});

test('el texto del QR se lee entero o no vale', () => {
  const k = crypto.randomBytes(32), t = e.textoVinculo('c'.repeat(32), k);
  assert.deepEqual(e.leeVinculo('  ' + t + '\n'), { codigo: 'c'.repeat(32), clave: k });
  for (const malo of ['', 'https://naviris.site', t + 'x', t.replace('naviris:', 'http:'), t.slice(0, -1)]) assert.equal(e.leeVinculo(malo), null, malo);
});

test('nombres de archivo que llegan de fuera', () => {
  for (const [n, bien] of [['foto.jpg', 'foto.jpg'], ['../../Windows/x.dll', 'x.dll'], ['C:\\a\\b.txt', 'b.txt'], ['a<b>:c?.png', 'a_b__c_.png'], ['CON.txt', '_CON.txt'], ['...', 'archivo'], ['', 'archivo'], ['informe\u202Egpj.exe', 'informe gpj.exe'], ['x'.repeat(300) + '.pdf', 'x'.repeat(116) + '.pdf']]) assert.equal(e.nombreLimpio(n), bien);
});

test('solo salen y entran pestañas web, y los números de un video van en su sitio', () => {
  assert.deepEqual(e.limpiaPestanas([{ id: 1, u: 'https://a.test', t: 'A' }, { u: 'file:///c:/x' }, { u: 'javascript:alert(1)' }, null]).map((p) => p.u), ['https://a.test']);
  assert.deepEqual(e.limpiaMedio({ id: 'x', tit: 't', u: 'javascript:1', pos: -5, dur: Infinity, vol: 7 }), { id: 'x', tit: 't', sitio: '', u: '', pos: 0, dur: 0, pausa: false, vol: 1, mudo: false });
});

test('dos aparatos de punta a punta', { timeout: 60000 }, async (t) => {
  const srv = REAL ? null : servidor();
  const pc = aparato('PC de prueba', 'pc', srv), mv = aparato('Móvil', 'movil', srv);
  t.after(() => { pc.x.cierra(); mv.x.cierra(); });
  assert.equal((await pc.x.nuevoVinculo()).ok, false, 'sin cuenta no hay QR');
  pc.x.cuenta(T1); await new Promise((r) => setTimeout(r, 100));
  assert.equal(pc.x.resumen().conectado, false, 'sin nadie vinculado no se conecta');
  const v = await pc.x.nuevoVinculo(); assert.ok(v.ok, v.error); await espera(() => pc.x.resumen().conectado);
  pc.x.pon({ pestanas: [{ id: '1.1', u: 'https://a.test/secreto', t: 'Página A', act: true }], medio: { id: '1.1', tit: 'Video', u: 'https://a.test/v', pos: 40, dur: 100, pausa: false, vol: 0.5 } });
  assert.equal((await mv.x.canjea('naviris://otra')).ok, false);
  assert.ok((await mv.x.canjea(v.texto)).ok); assert.equal((await mv.x.canjea(v.texto)).ok, false, 'el código no vale dos veces');
  const suPc = () => mv.x.resumen().aparatos.find((a) => a.d === pc.datos().id), suMv = () => pc.x.resumen().aparatos.find((a) => a.d === mv.datos().id);
  await espera(() => suPc()?.pestanas.length && suPc().medio && suMv()?.online);
  assert.equal(suPc().nombre, 'PC de prueba'); assert.equal(suPc().pestanas[0].t, 'Página A'); assert.ok(suPc().medio.pos >= 40 && suPc().medio.pos < 48); assert.equal(pc.de('nuevo').nombre, 'Móvil');
  const PC = pc.datos().id, MV = mv.datos().id;
  mv.x.despierta(); await espera(() => mv.x.resumen().conectado && suPc()?.online && suMv()?.online);

  assert.equal(await mv.x.envia(PC, { k: 'orden', a: 'salta', v: -10, tab: '1.1' }), 'entregado');
  assert.deepEqual((({ a, v: n, tab }) => [a, n, tab])(await espera(() => pc.de('orden'))), ['salta', -10, '1.1']);
  await mv.x.envia(PC, { k: 'orden', a: 'abrir', u: 'file:///c:/x' }); await mv.x.envia(PC, { k: 'enlace', u: 'javascript:alert(1)' }, true); await mv.x.envia(PC, { k: 'orden', a: 'formatear' });
  pc.x.control(false); await mv.x.envia(PC, { k: 'orden', a: 'play' }); if (REAL) await new Promise((ok) => setTimeout(ok, 800)); pc.x.control(true);
  await mv.x.envia(PC, { k: 'texto', x: 'hola' }, true); await espera(() => pc.de('texto'));
  assert.deepEqual(pc.avisos, [], 'nada de lo no permitido llega');

  const orig = path.join(pc.dir, 'foto de prueba.bin'), datos = crypto.randomBytes(3 * 1024 * 1024 + 123); fs.writeFileSync(orig, datos);
  assert.deepEqual(await pc.x.mandaArchivo(MV, orig), { ok: true });
  const r = await espera(() => mv.de('archivo')); assert.equal(r.estado, 'recibido'); assert.ok(fs.readFileSync(r.ruta).equals(datos)); assert.equal(path.dirname(r.ruta), mv.dir);
  assert.equal(fs.readdirSync(mv.dir).length, 1, 'sin restos');
  const p = pc.x.mandaArchivo(MV, orig); await espera(() => mv.x.resumen().archivos.length); mv.x.cancela(mv.x.resumen().archivos[0].aid);
  assert.equal((await p).ok, false); assert.equal(fs.readdirSync(mv.dir).length, 1, 'cancelado: sin restos');

  mv.x.cuenta(''); await espera(() => !suMv().online);
  assert.equal(await pc.x.envia(MV, { k: 'orden', a: 'play' }), 'sin'); assert.equal(await pc.x.envia(MV, { k: 'enlace', u: 'https://b.test', t: 'B' }, true), 'guardado');
  mv.avisos.length = 0;
  assert.ok((await mv.x.canjea((await pc.x.nuevoVinculo()).texto)).ok);
  assert.equal((await espera(() => mv.de('enlace'))).u, 'https://b.test');
  if (srv) assert.ok(!srv.visto.some((l) => /secreto|Página|prueba|b\.test/.test(l)), 'el servidor no puede leer nada');

  pc.x.olvida(MV); await espera(() => mv.de('quitado') !== null || mv.x.resumen().vinculado === false);
  assert.equal(mv.datos().clave, null); await espera(() => !suMv());
  if (REAL) { pc.x.olvida(PC); await new Promise((ok) => setTimeout(ok, 500)); }   // en el servidor de verdad no queda rastro
});
