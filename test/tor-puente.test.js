// El puente de la ventana con Tor (src/tor/puente.js), con un Tor de mentira que apunta
// con qué usuario y a dónde se le pide cada conexión. Sin red.
'use strict';
const test = require('node:test');
const { afterEach } = test;
const assert = require('node:assert/strict');
const net = require('node:net');
const { Puente, esDeCasa } = require('../src/tor/puente');

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
// Un SOCKS5 con usuario y contraseña que contesta «eco:» a lo que le llega. `codigo`: lo que responde al conectar.
const deLaPrueba = [];   // lo que hay que cerrar pase lo que pase
afterEach(() => { for (const x of deLaPrueba.splice(0)) x.cierra(); });
function torFalso({ codigo = 0, tarda = 0, malos = {} } = {}) {
  const pedidos = [], abiertas = new Set();
  const s = net.createServer((c) => {
    abiertas.add(c); c.on('close', () => abiertas.delete(c));
    let b = Buffer.alloc(0), paso = 0, quien = null, contestado = false;
    c.on('error', () => {});
    c.on('data', async (d) => {
      b = Buffer.concat([b, d]);
      if (paso === 0 && b.length >= 3) { assert.deepEqual([...b.subarray(0, 3)], [5, 1, 2]); b = b.subarray(3); paso = 1; c.write(Buffer.from([5, 2])); }
      if (paso === 1 && b.length > 2) { const u = b[1], p = b[2 + u]; if (b.length < 3 + u + p) return; quien = { usuario: b.toString('latin1', 2, 2 + u), clave: b.toString('latin1', 3 + u, 3 + u + p) }; b = b.subarray(3 + u + p); paso = 2; c.write(Buffer.from([1, 0])); }
      if (paso === 2 && b.length > 5) {
        const l = b[4]; if (b.length < 7 + l) return;
        const p = { ...quien, host: b.toString('latin1', 5, 5 + l), puerto: b.readUInt16BE(5 + l), datos: '' }; pedidos.push(p); b = b.subarray(7 + l); paso = 3;
        if (malos[p.host] === 'callado') return;
        if (malos[p.host]) { c.end(Buffer.from([5, malos[p.host], 0, 1, 0, 0, 0, 0, 0, 0])); return; }
        if (tarda) await espera(tarda);
        p.yaLlegaba = b.length; c.write(Buffer.from([5, codigo, 0, 1, 0, 0, 0, 0, 0, 0]));
        contestado = true;
        if (codigo) return c.end();
      }
      if (contestado && b.length) { pedidos.at(-1).datos += b.toString('latin1'); c.write(Buffer.concat([Buffer.from('eco:'), b])); b = Buffer.alloc(0); }
    });
  });
  return new Promise((r) => s.listen(0, '127.0.0.1', () => { const x = { puerto: s.address().port, pedidos, cierra: () => { for (const c of abiertas) c.destroy(); s.close(); } }; deLaPrueba.push(x); r(x); }));
}
const puenteDe = (o) => { const x = new Puente(o); deLaPrueba.push(x); return x; };
// Lo que hace Chromium: saludo sin clave y petición por nombre. Devuelve el socket y el código.
async function pide(puerto, host, p = 443) {
  const s = net.connect(puerto, '127.0.0.1'); s.on('error', () => {}); s.unref();
  const lee = (n) => new Promise((b, m) => { let q = Buffer.alloc(0); const f = (d) => { q = Buffer.concat([q, d]); if (q.length >= n) { s.off('data', f); s.off('close', cerrado); b(q); } }; const cerrado = () => m(new Error('cerrado')); s.on('data', f); s.once('close', cerrado); });
  s.write(Buffer.from([5, 1, 0])); await lee(2);
  s.write(Buffer.concat([Buffer.from([5, 1, 0, 3, host.length]), Buffer.from(host), Buffer.from([p >> 8, p & 255])]));
  const r = await lee(10);
  return { s, codigo: r[1], lee };
}
const TLS = Buffer.from([0x16, 3, 1, 0, 1, 7]);

test('pasa los datos y manda el saludo sin esperar a que Tor conecte', async () => {
  const tor = await torFalso({ tarda: 150 }), pu = puenteDe({ puertoTor: async () => tor.puerto });
  const c = await pide(await pu.canal('a'), 'web.com');
  assert.equal(c.codigo, 0);
  c.s.write(TLS);
  assert.equal((await c.lee(4 + TLS.length)).toString('latin1'), 'eco:' + TLS.toString('latin1'));
  assert.equal(tor.pedidos[0].host, 'web.com');
  assert.ok(tor.pedidos[0].yaLlegaba >= 0);
  c.s.destroy(); pu.cierra(); tor.cierra();
});

test('lo que no va cifrado se corta, salvo en .onion', async () => {
  const tor = await torFalso(), pu = puenteDe({ puertoTor: async () => tor.puerto }), p = await pu.canal('a');
  const c = await pide(p, 'web.com', 80);
  c.s.write('GET / HTTP/1.1\r\n\r\n');
  await assert.rejects(c.lee(4), /cerrado/);
  assert.equal(tor.pedidos[0].datos, ''); assert.equal(pu.sinCifrar, 1);
  const o = await pide(p, 'abc.onion', 80);
  o.s.write('GET /');
  assert.equal((await o.lee(9)).toString(), 'eco:GET /');
  o.s.destroy(); pu.cierra(); tor.cierra();
});

test('cada pestaña y cada web, su camino; el mismo dentro de una web', async () => {
  const tor = await torFalso(), pu = puenteDe({ puertoTor: async () => tor.puerto }), a = await pu.canal('a'), b = await pu.canal('b');
  // Las dos pestañas piden EL MISMO servidor a la vez, desde webs distintas.
  pu.apunta('a', 'rastreador.com', 443, 'uno.com'); pu.apunta('b', 'rastreador.com', 443, 'dos.com');
  await Promise.all([pide(a, 'rastreador.com'), pide(b, 'rastreador.com'), pide(a, 'rastreador.com')]);
  await espera(30);
  assert.deepEqual(tor.pedidos.map((x) => x.usuario).sort(), ['dos.com|b', 'uno.com|a', 'uno.com|a']);
  const deA = tor.pedidos.filter((x) => x.usuario === 'uno.com|a');
  assert.equal(deA[0].clave, deA[1].clave);
  assert.notEqual(deA[0].clave, tor.pedidos.find((x) => x.usuario === 'dos.com|b').clave);
  // Sin dueño conocido, el camino es el de su propio dominio, no el de otro.
  await pide(a, 'suelto.net'); await espera(20);
  assert.equal(tor.pedidos.at(-1).usuario, 'suelto.net|a');
  pu.nuevoCamino('a', 'uno.com'); await pide(a, 'rastreador.com'); await espera(20);
  assert.notEqual(tor.pedidos.at(-1).clave, deA[0].clave);
  pu.cierra(); tor.cierra();
});

test('mientras Tor conecta se espera; si no hay Tor, no se pasa', async () => {
  const tor = await torFalso(); let listo;
  const pu = puenteDe({ puertoTor: () => new Promise((r) => { listo = () => r(tor.puerto); }) }), p = await pu.canal('a');
  let codigo = null; const c = pide(p, 'web.com').then((x) => { codigo = x.codigo; return x; });
  await espera(120); assert.equal(codigo, null); assert.equal(tor.pedidos.length, 0);
  listo(); await c; assert.equal(codigo, 0);
  const sin = puenteDe({ puertoTor: () => Promise.reject(new Error('no está')) });
  assert.equal((await pide(await sin.canal('a'), 'web.com')).codigo, 4);
  const lento = puenteDe({ puertoTor: () => new Promise(() => {}), plazo: 60 });
  assert.equal((await pide(await lento.canal('a'), 'web.com')).codigo, 4);
  for (const x of [pu, sin, lento]) x.cierra(); tor.cierra();
});

test('la red de casa no existe', async () => {
  for (const h of ['localhost', 'router', 'nas.local', 'a.localhost', '127.0.0.1', '10.0.0.1', '192.168.1.1', '172.16.0.1', '172.31.9.9', '169.254.1.1', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:7f00:1']) assert.equal(esDeCasa(h), true, h);
  for (const h of ['web.com', '1.1.1.1', '172.32.0.1', '100.128.0.1', '2606:4700::1111', 'abc.onion']) assert.equal(esDeCasa(h), false, h);
  const tor = await torFalso(), pu = puenteDe({ puertoTor: async () => tor.puerto });
  assert.equal((await pide(await pu.canal('a'), 'localhost', 8080)).codigo, 2);
  assert.equal(tor.pedidos.length, 0);
  pu.cierra(); tor.cierra();
});

test('apunta por qué no se llegó y cierra el canal con sus conexiones', async () => {
  const tor = await torFalso({ codigo: 4 }), pu = puenteDe({ puertoTor: async () => tor.puerto }), p = await pu.canal('a');
  const c = await pide(p, 'web.com'); await new Promise((r) => { c.s.once('close', r); c.s.resume(); });
  assert.equal(pu.falloDe('WEB.com'), 4);
  tor.cierra();
  const bien = await torFalso(), p2 = puenteDe({ puertoTor: async () => bien.puerto }), d = await pide(await p2.canal('x'), 'web.com');
  const cerrado = new Promise((r) => { d.s.once('close', r); d.s.resume(); }); p2.cierraCanal('x'); await cerrado; await espera(20);
  assert.equal(p2.conexiones.size, 0); assert.equal(p2.canales.size, 0);
  pu.cierra(); bien.cierra();
});

test('un servidor elegido que no contesta: se prueba con otro y la página no se entera', async () => {
  const tor = await torFalso({ malos: { 'uno.example': 'callado', 'dos.example': 4 } }), nombres = ['uno.example', 'dos.example', 'tres.example'], malos = [];
  const pu = puenteDe({ puertoTor: async () => tor.puerto, nombre: async () => nombres[malos.length], alFallar: (canal, n) => malos.push(canal + ' ' + n), esperaElegida: 120 });
  const c = await pide(await pu.canal('a'), 'www.google.com'); c.s.write(TLS);
  assert.equal((await c.lee(4 + TLS.length)).toString('latin1'), 'eco:' + TLS.toString('latin1'), 'su saludo llega entero, y una sola vez, al que contesta');
  assert.deepEqual(malos, ['a uno.example', 'a dos.example']);
  assert.deepEqual(tor.pedidos.map((p) => p.host), nombres);
  c.s.write('hola'); assert.equal((await c.lee(8)).toString('latin1'), 'eco:hola', 'y se sigue hablando con él');
  c.s.destroy(); pu.cierra(); tor.cierra();
});

test('si ninguno contesta se corta, y sin servidor elegido no se repite nada', async () => {
  const tor = await torFalso({ malos: { 'x.example': 'callado', 'web.com': 4 } }); let veces = 0;
  const pu = puenteDe({ puertoTor: async () => tor.puerto, nombre: async (_c, web, host) => (web === 'google.com' ? 'x.example' : host), alFallar: () => veces++, webDe: (h) => h.replace('www.', ''), esperaElegida: 60 });
  const cierra = async (host) => { const c = await pide(await pu.canal('a'), host); c.s.write(TLS); await new Promise((r) => c.s.once('close', r)); };
  await cierra('www.google.com'); assert.equal(veces, 2); assert.equal(tor.pedidos.length, 3);
  await cierra('web.com'); assert.equal(tor.pedidos.length, 4); assert.equal(pu.falloDe('web.com'), 4);
  pu.cierra(); tor.cierra();
});

test('lo sin cifrar se corta aunque la salida haya contestado antes de que hable la página', async () => {
  const tor = await torFalso(), pu = puenteDe({ puertoTor: async () => tor.puerto });
  const c = await pide(await pu.canal('a'), 'web.com'); await espera(80);
  assert.equal(tor.pedidos.length, 1, 'ya había contestado');
  const cerrado = new Promise((r) => c.s.once('close', r)); c.s.write('GET / HTTP/1.1\r\n\r\n'); await cerrado; await espera(20);
  assert.equal(tor.pedidos[0].datos, '', 'no le llega ni un byte'); assert.equal(pu.sinCifrar, 1);
  pu.cierra(); tor.cierra();
});
