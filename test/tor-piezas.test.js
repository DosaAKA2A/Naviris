// Las demás piezas de la ventana con Tor sin red ni Electron: el puerto de control, la
// instalación comprobada, las sesiones y el lanzador.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { clavePicada, creaLector, campos, limpiaEstado } = require('../src/tor/proceso');
const instala = require('../src/tor/instala');
const { creaSesiones, filtra } = require('../src/tor/sesiones');
const lanza = require('../src/tor/lanza');
const { dominioDe } = require('../src/sitio');

const carpeta = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'naviris-tor-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test('la clave del control sale igual que con «tor --hash-password»', () => {
  assert.equal(clavePicada('foo', Buffer.from('0102030405060708', 'hex')), '16:010203040506070860C67961B5697C2DA3190BAB50DA17BAE9A5E678B6');
});

test('lee las respuestas del control aunque lleguen a trozos', () => {
  const r = [], a = [], lee = creaLector({ respuesta: (x) => r.push(x), aviso: (x) => a.push(x) });
  for (const c of '250-a=1\r\n250+ns/all=\r\nuno\r\n..dos\r\n.\r\n250 OK\r\n650 CIRC 3 BUILT $AA\r\n515 mal\r\n') lee(c);
  assert.equal(r.length, 2);
  assert.equal(r[0].lineas[1].datos, 'uno\n.dos');
  assert.equal(r[1].codigo, '515');
  assert.equal(a[0].lineas[0].texto, 'CIRC 3 BUILT $AA');
  assert.deepEqual(campos('X PROGRESS=45 SUMMARY="Dos \\"cosas\\""'), { PROGRESS: '45', SUMMARY: 'Dos "cosas"' });
});

test('al parar se conservan los servidores de entrada y se van las horas de uso', async (t) => {
  const d = carpeta(t); fs.writeFileSync(path.join(d, 'state'), 'Guard in=default rsa_id=AA\nLastWritten 2026-12-24 02:03:01\nTotalBuildTimes 9\nCircuitBuildTimeBin 275 1\nDormant 0\nTorVersion Tor 0.4.9\n');
  await limpiaEstado(d);
  assert.equal(fs.readFileSync(path.join(d, 'state'), 'utf8').trim(), 'Guard in=default rsa_id=AA\nTorVersion Tor 0.4.9');
});

// Un .tar.gz mínimo
function tar(archivos) {
  const partes = [];
  for (const [n, c] of Object.entries(archivos)) {
    const b = Buffer.from(c), h = Buffer.alloc(512); h.write(n, 0); h.write('0000644\0', 100); h.write(b.length.toString(8).padStart(11, '0') + '\0', 124); h.write('0', 156); h.write('ustar\0', 257);
    partes.push(h, b, Buffer.alloc((512 - (b.length % 512)) % 512));
  }
  return zlib.gzipSync(Buffer.concat([...partes, Buffer.alloc(1024)]));
}

test('del paquete solo se saca lo pedido', async (t) => {
  const d = carpeta(t), f = path.join(d, 'p.tar.gz');
  fs.writeFileSync(f, tar({ 'tor/tor.exe': 'x'.repeat(3000), '../fuera.txt': 'no', 'data/geoip': 'lista', 'tor/otro.exe': 'no' }));
  assert.deepEqual(await instala.sacaDeTar(f, { 'tor/tor.exe': path.join(d, 'tor.exe'), 'data/geoip': path.join(d, 'geoip') }), ['tor/tor.exe', 'data/geoip']);
  assert.equal(fs.readFileSync(path.join(d, 'tor.exe'), 'utf8').length, 3000);
  assert.equal(fs.readFileSync(path.join(d, 'geoip'), 'utf8'), 'lista');
  assert.deepEqual(fs.readdirSync(d).sort(), ['geoip', 'p.tar.gz', 'tor.exe']);
  assert.ok(!fs.existsSync(path.join(d, '..', 'fuera.txt')));
});

test('lo que no es el paquete oficial no se usa, y sin red se dice', async (t) => {
  const base = carpeta(t); let veces = 0;
  await assert.rejects(instala.prepara({ base, descarga: async (_u, f) => { veces++; fs.writeFileSync(f, tar({ 'tor/tor.exe': 'malo' })); } }), (e) => e.motivo === 'no-es');
  assert.equal(veces, 2, 'prueba las dos direcciones oficiales');
  await assert.rejects(instala.prepara({ base, descarga: async () => { throw new Error('ERR'); } }), (e) => e.motivo === 'sin-red');
  assert.deepEqual(fs.readdirSync(path.join(base, 'tor')), [], 'no queda nada a medias');
  // Un tor.exe cambiado por otro no pasa.
  const c = instala.carpetaDe(base); fs.mkdirSync(c, { recursive: true });
  for (const n of ['tor.exe', 'geoip', 'geoip6']) fs.writeFileSync(path.join(c, n), 'otro');
  assert.equal(await instala.estaBien(c), false);
  for (const u of instala.PAQUETE.de) assert.match(u, /^https:\/\/(dist|archive)\.torproject\.org\//);
  assert.match(instala.PAQUETE.huella, /^[0-9a-f]{64}$/);
});

// Una sesión de Electron de mentira. `tarda`: cuántas consultas pasan antes de que el proxy esté aplicado.
function sesionFalsa({ tarda = 0, nunca = false } = {}) {
  const x = { puesto: null, montada: false, borrado: [], preload: null };
  let n = 0;
  x.ses = {
    isPersistent: () => false, setProxy: async (c) => { x.puesto = c; }, resolveProxy: async () => (nunca || n++ < tarda ? 'SOCKS5 127.0.0.1:1' : 'SOCKS5 ' + x.puesto.proxyRules.slice(9)),
    registerPreloadScript: (p) => { x.preload = p; }, setPermissionRequestHandler: (f) => { x.pide = f; }, setPermissionCheckHandler: (f) => { x.mira = f; }, setDevicePermissionHandler: (f) => { x.aparato = f; }, setSpellCheckerEnabled: () => {},
    ...Object.fromEntries(['closeAllConnections', 'clearStorageData', 'clearCache', 'clearAuthCache', 'clearHostResolverCache', 'clearSharedDictionaryCache', 'clearCodeCaches'].map((f) => [f, async () => { x.borrado.push(f); }]))
  };
  return x;
}
const P = 'tor-abcdefgh12345678';

test('una sesión no vale hasta que va por el puente, y nunca si no llega a ir', async () => {
  const f = sesionFalsa({ tarda: 6 }), cerrados = [], puente = { canal: async () => 4321, cierraCanal: (p) => cerrados.push(p) };
  const s = creaSesiones({ session: { fromPartition: () => f.ses }, puente, monta: () => { f.montada = true; } });
  await s.prepara(P);
  assert.ok(s.lista(P) && f.montada);
  assert.deepEqual(f.puesto, { mode: 'fixed_servers', proxyRules: 'socks5://127.0.0.1:4321', proxyBypassRules: '<-loopback>' });
  for (const permiso of ['media', 'geolocation', 'notifications', 'openExternal', 'mediaKeySystem', 'usb', 'clipboard-read']) f.pide(null, permiso, (ok) => assert.equal(ok, false, permiso));
  assert.equal(f.aparato(), false);
  await s.cierra(P);
  assert.equal(s.lista(P), false); assert.ok(f.borrado.includes('clearStorageData') && f.borrado.includes('closeAllConnections')); assert.deepEqual(cerrados, [P]);
  await assert.rejects(s.prepara('persist:naviris'), /no válida/);
  await assert.rejects(s.prepara('naviris-private'), /no válida/);
});

test('si el proxy no se aplica, la sesión no se usa', { timeout: 15000 }, async () => {
  const f = sesionFalsa({ nunca: true }), s = creaSesiones({ session: { fromPartition: () => f.ses }, puente: { canal: async () => 4321, cierraCanal: () => {} }, monta: () => { f.montada = true; } });
  await assert.rejects(s.prepara(P), /no va por Tor/);
  assert.equal(s.lista(P), false); assert.equal(f.montada, false);
});

test('lo que sale: solo https (o .onion), y apuntado a la web de su pestaña', () => {
  const apuntes = [], puente = { apunta: (...a) => apuntes.push(a) }, f = (d) => filtra({ puente, dominioDe }, P, d);
  const pag = (url) => ({ isDestroyed: () => false, getURL: () => url });
  assert.deepEqual(f({ url: 'http://web.com/a?b=1', resourceType: 'mainFrame' }), { redirectURL: 'https://web.com/a?b=1' });
  assert.deepEqual(f({ url: 'http://web.com/i.png', resourceType: 'image' }), { cancel: true });
  assert.deepEqual(f({ url: 'ws://web.com/', resourceType: 'webSocket' }), { cancel: true });
  for (const url of ['file:///C:/x', 'ftp://web.com/', 'magnet:?x', 'no es una dirección']) assert.deepEqual(f({ url, resourceType: 'mainFrame' }), { cancel: true }, url);
  for (const url of ['data:text/html,x', 'blob:https://web.com/1', 'about:blank', 'devtools://devtools/x']) assert.equal(f({ url, resourceType: 'script' }), null, url);
  assert.deepEqual(f({ url: 'naviris-sustituto://r/abc', resourceType: 'script' }), { cancel: true }, 'aquí ese esquema no existe');
  assert.deepEqual(apuntes, []);
  assert.equal(f({ url: 'https://cdn.rastreador.com/x.js', resourceType: 'script', webContents: pag('https://www.web.co.uk/p') }), null);
  assert.equal(f({ url: 'wss://chat.web.com:8443/', resourceType: 'webSocket', webContents: pag('https://web.com/') }), null);
  assert.equal(f({ url: 'https://foro.otra.com/', resourceType: 'mainFrame', webContents: pag('https://web.com/') }), null);
  assert.equal(f({ url: 'http://abc.onion/', resourceType: 'mainFrame' }), null);
  assert.deepEqual(apuntes, [[P, 'cdn.rastreador.com', 443, 'web.co.uk'], [P, 'chat.web.com', 8443, 'web.com'], [P, 'foro.otra.com', 443, 'otra.com'], [P, 'abc.onion', 80, 'abc.onion']]);
});

test('al Naviris aparte no le llega nada de la persona', () => {
  for (const k of ['permissions', 'contenedores', 'espacios', 'moovinPase', 'addons', 'adblockWhitelist', 'olvidarAlCerrar', 'noDormir']) assert.ok(!lanza.AJUSTES.includes(k), k);
  assert.equal(lanza.FIJOS.agentMode, false); assert.equal(lanza.FIJOS.updatesAuto, false); assert.equal(lanza.FIJOS.restoreSession, false);
});

test('de una vez a otra solo se recuerda el buscador, y solo uno de la lista', (t) => {
  const base = carpeta(t); fs.mkdirSync(path.join(base, 'tor'));
  assert.deepEqual(lanza.leeRecordado(base), {});
  lanza.recuerda(base, { buscador: 'startpage', permissions: { 'https://web.com|media': 'allow' } });
  assert.equal(fs.readFileSync(path.join(base, 'tor', 'ajustes.json'), 'utf8'), '{"buscador":"startpage"}');
  assert.deepEqual(lanza.leeRecordado(base), { buscador: 'startpage' });
  lanza.recuerda(base, { buscador: 'otro' }); assert.deepEqual(lanza.leeRecordado(base), { buscador: 'startpage' });
  fs.writeFileSync(path.join(base, 'tor', 'ajustes.json'), '{"buscador":"javascript:1","agentMode":true}'); assert.deepEqual(lanza.leeRecordado(base), {});
});

test('desde dónde te ven: qué salidas de un país se usan', () => {
  const { decide, paisDe } = require('../src/tor/comprueba');
  const m = (...x) => x.map(([salida, ve]) => ({ salida, ve }));
  assert.deepEqual(decide('jp', m(['A', 'jp'], ['B', 'jp'], ['C', null], ['A', 'jp'])), { que: 'estas', buenas: ['A', 'B'] });
  assert.deepEqual(decide('lt', m(['A', 'lt'], ['B', 'us'], ['A', 'lt'], ['A', 'lt'])), { que: 'estas', buenas: ['A'] });
  assert.deepEqual(decide('it', m(['A', 'us'], ['B', 'us'], ['C', 'de'])), { que: 'no', ven: 'us' });
  assert.deepEqual(decide('es', m(['A', null], [undefined, 'es'])), { que: 'nadie' });
  assert.deepEqual(decide('es', m(['A', 'es'], ['A', null], ['B', null], ['A', 'es'])), { que: 'nadie' }, 'contesta tan poco que no serviría');
  assert.deepEqual(decide('ch', m(['A', 'ch'], ['A', 'us'], ['B', 'ch'], ['B', 'ch'])), { que: 'estas', buenas: ['B'] });
  assert.equal(paisDe('HTTP/1.1 200 OK\r\nA: b\r\n\r\nJP\n'), 'jp');
  assert.equal(paisDe('HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n3\r\nJP\n\r\n0\r\n\r\n'), 'jp');
  assert.equal(paisDe('HTTP/1.1 200 OK\r\n\r\n{"ip":"1.2.3.4","country_code": "SE"}'), 'se');
  assert.equal(paisDe('HTTP/1.1 403 Forbidden\r\n\r\nUS'), null);
  assert.equal(paisDe('nada'), null);
});

test('los países con pocos servidores salen avisando; con uno solo, no', () => {
  const { ofrece } = require('../src/tor/paises');
  assert.deepEqual(ofrece([{ pais: 'de', salidas: 394, parte: .25 }, { pais: 'jp', salidas: 2, parte: .00001 }, { pais: 'kr', salidas: 1, parte: .00004 }]).map((p) => [p.pais, p.pocos]), [['de', false], ['jp', true]]);
});

test('Google: por dónde sale cada pestaña y qué se hace con el captcha', async () => {
  const { creaGoogle, captcha, alAzar } = require('../src/tor/google');
  const F = (c) => c.repeat(40), apodos = [], ultima = () => apodos.at(-1)[2];
  const tor = { pais: null, salidasPais: null, salidasDe: async (p) => (p === 'us' ? [...'ABCDEF'].map((c) => ({ salida: F(c), peso: 1 })) : []), apoda: async (...a) => { apodos.push(a); } };
  const g = creaGoogle({ tor }), pide = (canal, host = 'www.google.com') => g.nombre(canal, 'google.com', host);
  assert.equal(await g.nombre('c1', 'web.com', 'www.google.com'), 'www.google.com', 'lo incrustado en otra web va con esa web');
  const n = await pide('c1');
  assert.match(n, /^[0-9a-f]{20}\.salida\.example$/);
  assert.equal(await pide('c1'), n, 'el mismo mientras dure');
  assert.equal(apodos[0][1], 'www.google.com');
  await pide('c1', 'www.gstatic.com'); assert.equal(apodos[1][2], apodos[0][2], 'toda la página por la misma salida');
  assert.notEqual(await pide('c2'), n, 'otra pestaña, otro nombre');
  const malo = 'https://www.google.com/sorry/index?continue=' + encodeURIComponent('https://www.google.com/search?q=a') + '&q=x';
  assert.equal(captcha(malo), 'https://www.google.com/search?q=a');
  for (const u of ['https://www.google.com/search?q=sorry', 'https://malo.com/sorry/?continue=https://www.google.com/', 'https://www.google.com/sorry/index?continue=https://malo.com/', 'https://www.google.com/sorry/index?continue=javascript:1', 'x']) assert.equal(captcha(u), null, u);
  const vistas = new Set([apodos[0][2]]);
  for (let i = 1; i <= 3; i++) { assert.equal(await g.reintenta('c1', malo, i * 1000), 'https://www.google.com/search?q=a'); await pide('c1'); assert.ok(!vistas.has(ultima()), 'a los que frena no se vuelve'); vistas.add(ultima()); }
  assert.equal(await g.reintenta('c1', malo, 4000), null, 'a la cuarta lo resuelve la persona');
  assert.ok(await g.reintenta('c1', malo, 99000), 'pasado un rato se vuelve a intentar');
  // Con un país elegido, solo los servidores comprobados de ese país; si no quedan, como diga Tor.
  tor.pais = 'jp'; tor.salidasPais = [F('1')]; g.todas();
  const jp = await pide('c1'); assert.equal(ultima(), F('1'));
  g.falla('c1', 'otro.example'); assert.equal(await pide('c1'), jp, 'el fallo de otro no cuenta');
  g.falla('c1', jp); assert.equal(await pide('c1'), 'www.google.com');
  assert.equal(alAzar([{ salida: 'x', peso: 1 }, { salida: 'y', peso: 3 }], () => .5), 'y'); assert.equal(alAzar([]), null);
});
