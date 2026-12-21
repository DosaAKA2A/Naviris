// HTTPS primero en la app de verdad, con servidores locales http y https que apuntan lo que
// reciben (los dominios .test se llevan a ellos con las reglas de Chromium).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const { arranca, hasta, espera } = require('./naviris');
const { certificado } = require('../ayudas/certificado');

let app; const pedidos = [], abiertos = [], enchufes = new Set(); let puertoHttp;
const pagina = (q, r, esquema) => {
  pedidos.push(`${esquema} ${q.method} ${q.headers.host}${q.url}`);
  if (esquema === 'https' && q.headers.host === 'baja.test') { r.writeHead(302, { Location: 'http://baja.test' + q.url }); r.end(); return; }
  r.setHeader('Content-Type', 'text/html; charset=utf-8');
  const terca = esquema === 'https' && q.headers.host === 'terca.test' ? '<script>location.replace("http://terca.test/")</script>' : '';
  r.end(`<!doctype html><meta charset="utf-8"><title>${esquema} ${q.headers.host}</title><h1>${esquema}</h1>${terca}`);
};
const escucha = async (s) => { s.on('connection', (c) => { enchufes.add(c); c.on('close', () => enchufes.delete(c)); c.on('error', () => {}); }); await new Promise((r) => s.listen(0, '127.0.0.1', r)); abiertos.push(s); return s.address().port; };
test.before(async () => {
  puertoHttp = await escucha(http.createServer((q, r) => pagina(q, r, 'http')));
  const seguro = await escucha(https.createServer(certificado(['buena.test', 'baja.test', 'terca.test']), (q, r) => pagina(q, r, 'https')));
  const callado = await escucha(net.createServer(() => { /* acepta y no contesta */ }));
  const cerrado = await new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const mapa = (h, p) => `MAP ${h}:443 127.0.0.1:${p}, MAP ${h}:80 127.0.0.1:${puertoHttp}`;
  app = await arranca(['--ignore-certificate-errors', '--host-resolver-rules=' + [mapa('buena.test', seguro), mapa('baja.test', seguro), mapa('terca.test', seguro), mapa('vieja.test', cerrado), mapa('lenta.test', callado), 'MAP x.com ~NOTFOUND', 'MAP *.x.com ~NOTFOUND'].join(', ')]);
});
test.after(async () => { await app?.cierra(); for (const c of enchufes) c.destroy(); for (const s of abiertos) s.close(); });
const ui = () => app.ui;
const va = async (url, final, ms = 12000) => {
  await ui().evalua(`navigateActive(${JSON.stringify(url)})`);
  await hasta(() => ui().evalua(`activeWv() && !activeWv().isLoading() && activeWv().getURL() === ${JSON.stringify(final)}`), ms);
  await espera(200);
};
const aviso = () => ui().evalua('els.toast.classList.contains("show") ? els.toast.textContent : ""');
const quitaAviso = () => ui().evalua('els.toast.classList.remove("show")');

test('una web con https se abre por https aunque se pida por http, sin aviso', async () => {
  await va('http://buena.test/a?b=1#c', 'https://buena.test/a?b=1#c');
  assert.deepEqual(pedidos.filter((p) => /buena/.test(p) && !/favicon/.test(p)), ['https HEAD buena.test/a?b=1', 'https GET buena.test/a?b=1']);
  assert.equal(await aviso(), '');
  await va('http://buena.test/dos', 'https://buena.test/dos');
  assert.equal(pedidos.filter((p) => /HEAD buena/.test(p)).length, 1, 'no se vuelve a preguntar');
});

test('una web sin https se abre por http, avisa una vez y no se vuelve a intentar', async () => {
  await va('http://vieja.test/uno', 'http://vieja.test/uno');
  assert.match(await aviso(), /^vieja\.test no tiene conexión segura/);
  assert.equal(await ui().evalua('!!activeTab().fallo'), false, 'sin página de error por medio');
  if (process.env.NAVIRIS_CAPTURA) { await espera(300); const { data } = await ui().envia('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.NAVIRIS_CAPTURA, 'https-aviso.png'), Buffer.from(data, 'base64')); }
  await quitaAviso();
  await va('http://vieja.test/dos', 'http://vieja.test/dos');
  assert.equal(await aviso(), '');
});

test('si el https no contesta se espera poco y se sigue por http', async () => {
  const t0 = Date.now();
  await va('http://lenta.test/', 'http://lenta.test/');
  assert.ok(Date.now() - t0 < 6000, 'tardó ' + (Date.now() - t0) + ' ms');
  assert.match(await aviso(), /^lenta\.test/);
  await quitaAviso();
});

test('una web que devuelve a http no entra en bucle, ni por redirección ni por JavaScript', async () => {
  await va('http://baja.test/', 'http://baja.test/');
  assert.equal(await aviso(), '');
  await va('http://terca.test/', 'http://terca.test/');
  await espera(1500);
  assert.ok(pedidos.filter((p) => /GET terca\.test\/$/.test(p)).length <= 6, pedidos.filter((p) => /terca/.test(p)).join('\n'));
  assert.equal(await ui().evalua('activeWv().getURL()'), 'http://terca.test/');
});

test('lo local no se toca, y con el ajuste apagado tampoco lo demás', async () => {
  await va(`http://127.0.0.1:${puertoHttp}/local`, `http://127.0.0.1:${puertoHttp}/local`);
  await va(`http://localhost:${puertoHttp}/local`, `http://localhost:${puertoHttp}/local`);
  assert.ok(!pedidos.some((p) => p.startsWith('https') && /127|localhost/.test(p)));
  assert.equal(await ui().evalua('optHttps.checked'), true, 'viene encendido');
  await ui().evalua('optHttps.click()'); await hasta(() => ui().evalua('settings.httpsPrimero === false'));
  await va('http://buena.test/apagado', 'http://buena.test/apagado');
  assert.ok(pedidos.includes('http GET buena.test/apagado'));
});
