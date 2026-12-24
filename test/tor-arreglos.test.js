// Lo que encontró la revisión del 24/12/2026 en la ventana con Tor, sin red ni Electron.
// Lo que solo se ve en la app de verdad está en test/tor/ventana.js.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Tor, limpiaEstado } = require('../src/tor/proceso');
const { creaSesiones, filtra } = require('../src/tor/sesiones');
const { ofrece } = require('../src/tor/paises');
const modo = require('../src/tor/modo');
const { dominioDe } = require('../src/sitio');

const SRC = path.join(__dirname, '..', 'src'), lee = (...p) => fs.readFileSync(path.join(SRC, ...p), 'utf8').replace(/\r\n/g, '\n');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const P = 'tor-abcdefgh12345678', Q = 'tor-zzzzzzzz12345678';

test('si se cae el servicio de red, cada sesión vuelve a su puente', async () => {
  const puestos = [], hechas = new Map(); let puerto = 5000;
  const sesion = (p) => { if (!hechas.has(p)) { const x = { proxy: null, falla: false }; x.ses = { isPersistent: () => false, setProxy: async (c) => { if (x.falla) throw new Error('no'); puestos.push(p); x.proxy = c.proxyRules; }, resolveProxy: async () => (x.proxy ? 'SOCKS5 ' + x.proxy.slice(9) : 'SOCKS5 127.0.0.1:1'), registerPreloadScript() {}, setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, setDevicePermissionHandler() {}, setSpellCheckerEnabled() {} }; hechas.set(p, x); } return hechas.get(p); };
  const s = creaSesiones({ session: { fromPartition: (p) => sesion(p).ses }, puente: { canal: async () => ++puerto, cierraCanal() {} }, monta() {} });
  await s.prepara(P); await s.prepara(Q); const suyos = [sesion(P).proxy, sesion(Q).proxy];
  for (const p of [P, Q]) sesion(p).proxy = null;   // Chromium las deja con el proxy de fábrica
  assert.equal(await s.repara(), 0);
  assert.deepEqual([sesion(P).proxy, sesion(Q).proxy], suyos, 'cada una al suyo'); assert.equal(puestos.length, 4);
  sesion(P).falla = true; assert.equal(await s.repara(), 1, 'y dice cuántas no ha podido');
});

test('lo que llega sin decir de quién es se apunta a la web que se ve', () => {
  const apuntes = [], puente = { apunta: (...a) => apuntes.push(a[3]) };
  const d = { url: 'https://tercero.net/w.js', resourceType: 'other' };
  filtra({ puente, dominioDe, pagina: 'https://www.uno.com/a' }, P, d); filtra({ puente, dominioDe, pagina: 'https://dos.org/' }, P, d); filtra({ puente, dominioDe }, P, d);
  assert.deepEqual(apuntes, ['uno.com', 'dos.org', 'tercero.net']);
});

test('dos cambios de país seguidos: uno detrás de otro, y manda el último', async () => {
  const t = new Tor({ programa: 'x', datos: 'y' }), pasos = []; t.estado = 'listo';
  t._estrena = async (p, s) => { pasos.push('estrena ' + p + (s ? ' ' + s : '')); await espera(15); };
  t._muestras = async (p) => { pasos.push('mira ' + p); await espera(15); return ['A', 'B', 'C'].map((x) => ({ salida: p + x, ve: p })); };
  const [a, b] = await Promise.all([t.ponPais('nl'), t.ponPais('de')]);
  assert.ok(a.comprobado && b.comprobado); assert.equal(t.pais, 'de'); assert.deepEqual(t.salidasPais, ['deA', 'deB', 'deC']);
  assert.deepEqual(pasos, ['estrena nl', 'mira nl', 'estrena nl nlA,nlB,nlC', 'estrena de', 'mira de', 'estrena de deA,deB,deC'], 'sin mezclarse');
  await assert.rejects(t.ponPais('../x'), /no válido/);
  assert.equal((await t.ponPais(null)).comprobado, null); assert.equal(t.pais, null, 'un país que no vale no atasca la cola');
});

test('sin internet se dice, y un fallo suelto no cuenta', { timeout: 15000 }, async () => {
  const caso = async (lee_) => { const t = new Tor({ programa: 'x', datos: 'y' }); t.estado = 'listo'; let n = 0; t.info = async () => ({ 'traffic/read': String(lee_(n++)) }); t._aviso('CIRC 3 FAILED $AA'); return t; };
  const [sin, con, vuelve] = await Promise.all([caso(() => 100), caso((n) => 100 + n), caso(() => 100)]);
  setTimeout(() => vuelve._aviso('CIRC 4 BUILT $' + 'A'.repeat(40)), 3000);
  await espera(9200);
  assert.equal(sin.sinRed, true, 'ni un byte: no hay internet'); assert.equal(con.sinRed, false, 'llegan datos: era un camino malo'); assert.equal(vuelve.sinRed, false, 'consiguió otro camino');
  sin._aviso('CIRC 9 BUILT $' + 'B'.repeat(40)); assert.equal(sin.sinRed, false);
});

test('las rutas de tor.exe no llevan el nombre de usuario de Windows', () => {
  const base = path.join(os.tmpdir(), 'Дмитрий', '田中'), t = new Tor({ programa: path.join(base, 'tor', 'programa-1'), datos: path.join(base, 'tor', 'datos') });
  const a = t.argumentos('16:AA'); assert.doesNotMatch(a.join(' '), /[^\x20-\x7e]/);
  assert.equal(a[a.indexOf('--DataDirectory') + 1], path.join('..', 'datos')); assert.equal(a[a.indexOf('--ControlPortWriteToFile') + 1], path.join('..', 'datos', 'control'));
});

test('al parar tampoco queda la hora en la primera línea', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'naviris-tor-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.writeFileSync(path.join(d, 'state'), '# Tor state file last generated on 2026-12-24 13:29:28 local time\n# Other times below are in UTC\nGuard in=default rsa_id=AA\nLastWritten 2026-12-24 13:29:28\n');
  await limpiaEstado(d); assert.equal(fs.readFileSync(path.join(d, 'state'), 'utf8').trim(), '# Other times below are in UTC\nGuard in=default rsa_id=AA');
});

test('no se ofrecen los países que no están donde dicen ni los que no contestan', () => {
  assert.deepEqual(ofrece(['de', 'es', 'hk', 'za', 'jp'].map((pais) => ({ pais, salidas: 9, parte: .1 }))).map((p) => p.pais), ['de', 'jp']);
});

test('lo que suena no se le cuenta a Windows, y lo que se copia va marcado', async () => {
  assert.ok(modo.RASGOS.apaga.includes('HardwareMediaKeyHandling'));
  let escrito = null; class ClipboardItem { constructor(x) { this.x = x; } }
  const clipboard = { writeText: async () => { throw new Error('la de siempre no'); }, write: async (l) => { escrito = l[0].x; } };
  modo.cierraElectron({ shell: {}, net: {}, clipboard, ClipboardItem }); await clipboard.writeText('https://web.com/');
  assert.equal(escrito['text/plain'], 'https://web.com/');
  for (const f of ['ExcludeClipboardContentFromMonitorProcessing', 'CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard']) { const k = Object.keys(escrito).find((x) => x.includes(f)); assert.ok(k, f); assert.deepEqual([...new Uint8Array(await escrito[k].arrayBuffer())], [0, 0, 0, 0]); }
  // En la interfaz nadie copia sin pasar por ahí.
  for (const f of fs.readdirSync(path.join(SRC, 'renderer'))) if (f.endsWith('.js')) for (const l of lee('renderer', f).split('\n')) if (/navigator\.clipboard\.writeText/.test(l)) assert.match(l, /^const copiaTexto = /, f + ': ' + l.trim().slice(0, 90));
});

test('una web no puede saber que esto es Naviris por los nombres de sus esquemas', () => {
  const main = lee('main.js');
  assert.match(main, /if \(MODO_TOR\) protocolo\.usaEsquema\('n' \+ require\('crypto'\)\.randomBytes\(8\)\.toString\('hex'\)\);\nprotocol\.registerSchemesAsPrivileged/);
  assert.match(main, /if \(brave\.sustituto && !particionTor\) return callback/);
  const p = require('../src/protocolo'), antes = p.ESQUEMA; p.usaEsquema('n0123456789abcdef');
  assert.ok(p.esInterfaz('n0123456789abcdef://app/index.html?tor=1')); assert.equal(p.esInterfaz('naviris://app/index.html'), false); assert.ok(p.url('index.html').startsWith('n0123456789abcdef://app/'));
  p.usaEsquema('no vale'); assert.equal(p.ESQUEMA, 'n0123456789abcdef'); p.usaEsquema(antes); assert.equal(p.ESQUEMA, 'naviris');
});

test('en esa ventana no se escribe nada ni se enciende lo que abriría un agujero', () => {
  const main = lee('main.js');
  assert.match(main, /function saveSettings\(s\) \{\n  if \(MODO_TOR\) return;/); assert.match(main, /if \(settings\.agentMode && !MODO_TOR\) app\.commandLine/);
  assert.match(main, /ipcMain\.on\('app:restart', soloUI\(\(\) => \{ if \(MODO_TOR\) return;/); assert.match(main, /for \(const k of \['agentMode', 'hardwareAcceleration', 'updatesAuto'/);
  assert.match(lee('renderer', 'nucleo.js'), /const cajon = IS_TOR \? new Map\(\) : null;/);
  const directo = fs.readdirSync(path.join(SRC, 'renderer')).filter((f) => f.endsWith('.js') && f !== 'nucleo.js' && lee('renderer', f).split('\n').some((l) => /localStorage\.(get|set|remove)Item/.test(l) && !/^\s*(\/\/|\*)/.test(l)));
  assert.deepEqual(directo, [], 'todo pasa por store');
});
