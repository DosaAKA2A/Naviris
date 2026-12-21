// Ctrl+F y los atajos que la página ve primero (src/atajos.js, webview-preload).
// Google Docs pinta el texto en un canvas: el buscador de Naviris solo
// encontraba el título. Ahora Ctrl+F va antes a la página; si la página lo usa
// (Docs, Sheets, Notion…) abre el suyo, si no, se abre el de Naviris. En un PDF
// sigue siendo de Naviris. Las teclas llegan por CDP al webview, como las de
// verdad: pasan por before-input-event y por la página.
// NAVIRIS_E2E_PUERTO=9442 node --test test/e2e/buscar.e2e.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { arranca, hasta, espera, lista, conecta } = require('./naviris');

const PROPIO = '<!doctype html><meta charset="utf-8"><title>propio</title><p>hola hola</p><script>window.__f=0;addEventListener("keydown",e=>{if(e.ctrlKey&&e.key.toLowerCase()==="f"){e.preventDefault();window.__f++;}})</script>';
const NORMAL = '<!doctype html><meta charset="utf-8"><title>normal</title><p>hola hola</p>';
const PDF = fs.readFileSync(path.join(__dirname, 'paginas', 'prueba.pdf'));

let app, servidor, base;
test.before(async () => {
  servidor = http.createServer((q, r) => {
    if (q.url.startsWith('/doc.pdf')) { r.setHeader('Content-Type', 'application/pdf'); r.end(PDF); return; }
    r.setHeader('Content-Type', 'text/html; charset=utf-8'); r.end(q.url.startsWith('/propio') ? PROPIO : NORMAL);
  });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${servidor.address().port}`;
  app = await arranca();
});
test.after(async () => { await app?.cierra(); servidor?.close(); });

const ui = () => app.ui;
const barraAbierta = () => ui().evalua('!els.findBar.classList.contains("hidden")');

// Abre la URL y devuelve una conexión CDP a su webview, con el foco dentro.
async function abre(url) {
  const antes = new Set((await lista()).map((x) => x.id));
  await ui().evalua(`void createTab(${JSON.stringify(url)})`);
  const w = await hasta(async () => (await lista()).find((x) => x.type === 'webview' && !antes.has(x.id)), 20000);
  await hasta(() => ui().evalua(`activeWv() && !activeWv().isLoading() && activeWv().getURL() === ${JSON.stringify(url)}`), 20000);
  await espera(800);
  await ui().evalua('els.findBar.classList.add("hidden"); activeWv().focus()');
  return conecta(w.webSocketDebuggerUrl);
}
async function ctrl(web, letra) {
  const code = 'Key' + letra.toUpperCase();
  const vk = letra.toUpperCase().charCodeAt(0);
  await web.envia('Input.dispatchKeyEvent', { type: 'rawKeyDown', modifiers: 2, key: letra, code, windowsVirtualKeyCode: vk });
  await web.envia('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, key: letra, code, windowsVirtualKeyCode: vk });
  await espera(700);
}

test('una página que no usa Ctrl+F: abre el buscador de Naviris', async () => {
  const web = await abre(base + '/normal');
  await ctrl(web, 'f');
  assert.equal(await barraAbierta(), true);
  web.cierra();
});

test('una página con buscador propio (Google Docs): Ctrl+F es suyo', async () => {
  const web = await abre(base + '/propio');
  await ctrl(web, 'f');
  assert.equal(await web.evalua('window.__f'), 1, 'la página recibió Ctrl+F');
  assert.equal(await barraAbierta(), false, 'y Naviris no le pisó el suyo');
  web.cierra();
});

test('otro atajo sin reservar (Ctrl+K) también llega a la interfaz si la página no lo usa', async () => {
  const web = await abre(base + '/normal');
  await ctrl(web, 'k');
  assert.equal(await ui().evalua('document.activeElement && document.activeElement.id'), 'paleta-campo');
  await ui().evalua('cierraPaleta()');
  web.cierra();
});

test('en un PDF Ctrl+F abre el buscador de Naviris', async () => {
  const web = await abre(base + '/doc.pdf');
  await hasta(() => ui().evalua(`activeWv().executeJavaScript('1').then(() => true)`), 5000);
  await ctrl(web, 'f');
  assert.equal(await barraAbierta(), true);
  web.cierra();
});
