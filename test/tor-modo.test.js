// La ventana con Tor cierra Node: solo se habla con Tor, sin DNS, sin UDP y sin otros
// programas (src/tor/modo.js). Cada archivo de prueba corre en su propio proceso, así
// que cerrar Node aquí no afecta a los demás.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const path = require('node:path');
const modo = require('../src/tor/modo');

const TOR = path.join(__dirname, 'no-existe', 'tor.exe');
let cierre, servidor, puerto;
test.before(async () => {
  cierre = modo.cierraNode({ programa: TOR });
  servidor = net.createServer((s) => s.end('hola'));
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  puerto = servidor.address().port;
});
test.after(() => servidor.close());

const recibe = (...a) => new Promise((bien, mal) => { const s = net.connect(...a); s.once('data', (d) => { s.destroy(); bien(String(d)); }); s.once('error', mal); });
const cerrado = (p) => assert.rejects(p, (e) => { const m = String((e && e.cause && e.cause.message) || (e && e.message)); assert.match(m, /Cerrado en la ventana con Tor/); return true; });

test('solo se conecta a los puertos dados de alta, y solo en 127.0.0.1', async () => {
  await cerrado(recibe({ port: puerto, host: '127.0.0.1' }));
  cierre.permite(puerto);
  assert.equal(await recibe({ port: puerto, host: '127.0.0.1' }), 'hola');
  assert.equal(await recibe(puerto, '127.0.0.1'), 'hola');
  await cerrado(recibe({ port: puerto, host: 'localhost' }));
  await cerrado(recibe({ port: puerto }));
  await cerrado(recibe({ port: puerto, host: '1.1.1.1' }));
  await cerrado(recibe(443, '1.1.1.1'));
  await cerrado(recibe('\\\\.\\pipe\\naviris-prueba'));
  cierre.quita(puerto);
  await cerrado(recibe({ port: puerto, host: '127.0.0.1' }));
});

test('fetch, https, http2, tls y WebSocket no salen, ni por nombre ni por IP', async () => {
  await cerrado(fetch('https://example.com/'));
  await cerrado(fetch('https://1.1.1.1/'));
  await cerrado(new Promise((b, m) => require('node:https').get('https://example.com/', b).once('error', m)));
  await cerrado(new Promise((b, m) => require('node:http').get('http://1.1.1.1/', b).once('error', m)));
  await cerrado(new Promise((b, m) => { const s = require('node:http2').connect('https://1.1.1.1'); s.once('connect', b); s.once('error', m); }));
  await cerrado(new Promise((b, m) => { const s = require('node:tls').connect(443, '1.1.1.1', {}, b); s.once('error', m); }));
  await assert.rejects(new Promise((b, m) => { const s = new WebSocket('wss://example.com/'); s.onopen = b; s.onerror = () => m(new Error('no')); }));
});

test('no se pregunta al DNS por ningún camino', async () => {
  const dns = require('node:dns');
  await cerrado(dns.promises.lookup('example.com'));
  await cerrado(dns.promises.resolve4('example.com'));
  await cerrado(new Promise((b, m) => dns.lookup('example.com', (e) => (e ? m(e) : b()))));
  await cerrado(new Promise((b, m) => dns.resolve('example.com', (e) => (e ? m(e) : b()))));
  assert.throws(() => new dns.Resolver().resolve4('example.com', () => {}), /Cerrado/);
  assert.throws(() => new dns.promises.Resolver().resolve4('example.com'), /Cerrado/);
  assert.equal((await dns.promises.lookup('127.0.0.1')).address, '127.0.0.1');
});

test('nada de UDP', () => {
  assert.throws(() => require('node:dgram').createSocket('udp4'), /Cerrado/);
});

test('no se lanza ningún programa que no sea el tor.exe de su carpeta', () => {
  const hijos = require('node:child_process');
  for (const f of ['yt-dlp.exe', 'tor.exe', path.join(__dirname, 'tor.exe')]) assert.throws(() => hijos.spawn(f, []), /Cerrado/);
  for (const n of ['exec', 'execFile', 'execSync', 'execFileSync', 'spawnSync', 'fork']) assert.throws(() => hijos[n]('yt-dlp.exe'), /Cerrado/);
  // El suyo sí se intenta (aquí no existe: el error es de Windows, no del cierre).
  return new Promise((r) => hijos.spawn(TOR, []).once('error', (e) => { assert.equal(e.code, 'ENOENT'); r(); }));
});

test('las opciones solo valen si son opciones de verdad', () => {
  assert.equal(modo.leeModo(['--otra']), null);
  assert.deepEqual(modo.leeModo(['--ventana-tor', '--tor-base=C:\\con espacio', '--tor-tema=rosa']), { base: 'C:\\con espacio', tema: 'rosa' });
  assert.equal(modo.leeModo(['--ventana-tor', '--tor-tema="><script>']).tema, '');
  const { opcionesPropias } = require('../src/abrir-desde-fuera');
  assert.equal(modo.leeModo(opcionesPropias(['Naviris.exe', '--single-argument', 'https://x.com/', '--ventana-tor'])), null);
});

test('de fábrica, el proxy del proceso no lleva a ningún sitio y no hay nombres', () => {
  const puestos = new Map();
  modo.cierraChromium({ commandLine: { appendSwitch: (n, v) => puestos.set(n, v) } });
  assert.equal(puestos.get('proxy-server'), 'socks5://127.0.0.1:1');
  assert.equal(puestos.get('proxy-bypass-list'), '<-loopback>');
  assert.match(puestos.get('host-resolver-rules'), /^MAP \* ~NOTFOUND/);
  assert.ok(puestos.has('disable-quic'));
});
