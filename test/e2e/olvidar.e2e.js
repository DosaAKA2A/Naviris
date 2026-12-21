// Olvidar este sitio en la app de verdad: dos webs guardan de todo y solo una se olvida.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const { arranca, hasta, espera } = require('./naviris');
const { certificado } = require('../ayudas/certificado');

const srv = https.createServer(certificado(['uno.test', '*.uno.test', 'dos.test']), (q, r) => {
  if (q.url === '/sw.js') { r.setHeader('Content-Type', 'text/javascript'); return r.end('self.addEventListener("fetch", () => {});'); }
  if (q.url === '/llena') r.setHeader('Set-Cookie', ['sesion=abc; Path=/; Max-Age=86400; Secure', 'todo=1; Path=/; Max-Age=86400; Domain=' + q.headers.host.split('.').slice(-2).join('.')]);
  r.setHeader('Content-Type', 'text/html; charset=utf-8'); r.end(`<!doctype html><meta charset="utf-8"><title>${q.headers.host}</title><p>${q.headers.cookie || 'sin cookies'}</p>`);
});
let app, args;
const ui = () => app.ui;
const enPagina = (js) => ui().evalua(`activeWv().executeJavaScript(${JSON.stringify(js)})`);
const va = async (url) => { await ui().evalua(`navigateActive(${JSON.stringify(url)})`); await hasta(() => ui().evalua(`activeWv() && !activeWv().isLoading() && activeWv().getURL() === ${JSON.stringify(url)}`), 12000); };
const LLENA = `(async () => { localStorage.setItem('a', '1'); sessionStorage.setItem('s', '1');
  await new Promise((r) => { const q = indexedDB.open('base', 1); q.onsuccess = () => { q.result.close(); r(); }; });
  (await caches.open('c')).put('/x', new Response('x'));
  await navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready); return 1; })()`;
const MIRA = `(async () => [document.cookie.split('; ').sort().join('; '), localStorage.getItem('a'), sessionStorage.getItem('s'), (await indexedDB.databases()).length, (await caches.keys()).length, (await navigator.serviceWorker.getRegistrations()).length].join())()`;
const LLENO = 'sesion=abc; todo=1,1,1,1,1,1', VACIO = ',,,0,0,0';
const captura = async (k) => { if (!process.env.NAVIRIS_CAPTURA) return; await espera(350); const { data } = await ui().envia('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.NAVIRIS_CAPTURA, k + '.png'), Buffer.from(data, 'base64')); };

test.before(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const p = srv.address().port;
  args = ['--ignore-certificate-errors', '--host-resolver-rules=' + ['uno.test', '*.uno.test', 'dos.test'].map((h) => `MAP ${h}:443 127.0.0.1:${p}`).join(', ') + ', MAP x.com ~NOTFOUND, MAP *.x.com ~NOTFOUND'];
  app = await arranca(args);
});
test.after(async () => { await app?.cierra(); srv.closeAllConnections(); srv.close(); });

test('en el inicio no se ofrece', async () => {
  await ui().evalua('els.navShield.click()'); await hasta(() => ui().evalua('els.adblockCount.textContent !== ""')); await espera(200);
  assert.equal(await ui().evalua('olv.caja.classList.contains("hidden")'), true); await ui().evalua('els.navShield.click()');
});

test('pregunta antes, y si se cancela no se borra nada', async () => {
  for (const h of ['dos.test', 'app.uno.test', 'uno.test']) { await va(`https://${h}/llena`); await enPagina(LLENA); assert.equal(await enPagina(MIRA), LLENO, h); }
  await ui().evalua(`history.unshift({ url: 'https://app.uno.test/llena', title: 'app', ts: Date.now() })`);
  await ui().evalua('els.navShield.click()'); await hasta(() => ui().evalua('!olv.caja.classList.contains("hidden")'));
  assert.equal(await ui().evalua('olv.ya.textContent'), 'Olvidar uno.test…');
  await captura('olvidar-panel');
  if (process.env.NAVIRIS_CAPTURA) { await ui().evalua('window.temaDeAntes = temaActual(); aplicaTema("claro")'); await captura('olvidar-panel-claro'); await ui().evalua('aplicaTema(temaDeAntes)'); }
  await ui().evalua('olv.ya.click()'); await captura('olvidar-pregunta');
  assert.match(await ui().evalua('els.promptTitle.textContent'), /¿Olvidar uno\.test\?.*claves, marcadores e historial se quedan/);
  await ui().evalua('els.promptCancel.click()'); await espera(300);
  assert.equal(await enPagina(MIRA), LLENO);
});

test('al aceptar se borra todo lo del sitio, con sus subdominios, y nada de otro', async () => {
  const antes = await ui().evalua('({ m: bookmarks.length, h: history.length })');
  await ui().evalua(`pideOlvidar(); els.promptOk.click()`);
  await hasta(() => ui().evalua('/^uno\\.test, olvidado/.test(els.toast.textContent) && activeWv() && !activeWv().isLoading() && !activeTab().asleep'), 10000); await espera(400);
  assert.equal(await ui().evalua('activeWv().getURL()'), 'https://uno.test/llena', 'la página vuelve sola');
  await va('https://uno.test/'); // /llena vuelve a poner las suyas al recargar: aquí solo pueden estar esas dos
  assert.match(await enPagina(MIRA), /^(sesion=abc; todo=1)?,,,0,0,0$/);
  await va('https://app.uno.test/'); assert.match(await enPagina(MIRA), /^(todo=1)?,,,0,0,0$/);
  // La memoria de la pestaña (sessionStorage) sí se fue: era la misma pestaña, que se vuelve a crear.
  await va('https://dos.test/'); assert.equal(await enPagina(MIRA), 'sesion=abc; todo=1,1,,1,1,1');
  assert.ok(await ui().evalua(`bookmarks.length === ${antes.m} && history.length >= ${antes.h}`));
});

test('sin nada que lo reponga queda vacío, también los permisos', async () => {
  await va('https://uno.test/'); await enPagina(LLENA);
  await ui().evalua(`window.navirisApp.setSettings({ permissions: { 'https://app.uno.test|media': 'allow', 'https://dos.test|media': 'allow' } })`);
  await ui().evalua(`pideOlvidar(); els.promptOk.click()`);
  await hasta(async () => (await enPagina(MIRA)) === VACIO, 10000);
  assert.match(await enPagina('document.body.textContent'), /sin cookies/);
  assert.deepEqual(await ui().evalua('window.navirisApp.permList()'), { 'https://dos.test|media': 'allow' });
});

test('siempre al cerrar: al volver a abrir no queda nada suyo, y lo del otro sitio sigue', async () => {
  await va('https://uno.test/llena'); await enPagina(LLENA);
  await ui().evalua('els.navShield.click()'); await hasta(() => ui().evalua('!olv.caja.classList.contains("hidden")')); await ui().evalua('olv.siempreIn.click()');
  await hasta(() => ui().evalua('settings.olvidarAlCerrar?.length === 1'));
  await va('https://app.uno.test/llena'); await enPagina(LLENA);
  await va('https://dos.test/');
  await app.cierra(true); app = await arranca(args, [], app.perfil);
  await ui().evalua('createTab()');
  for (const h of ['uno.test', 'app.uno.test']) { await va(`https://${h}/`); assert.equal(await enPagina(MIRA), VACIO, h); }
  await va('https://dos.test/'); assert.match(await enPagina(MIRA), /^sesion=abc; todo=1,1,/);
  await va('https://uno.test/'); await ui().evalua('els.navShield.click()'); await hasta(() => ui().evalua('olv.siempreIn.checked'));
});
