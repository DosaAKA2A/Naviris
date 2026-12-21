// La paleta de comandos (Ctrl+K) en la app de verdad y solo con el teclado: ir a una
// pestaña dormida, abrir algo del historial, lanzar acciones y cambiar un ajuste. Y lo que
// no debe pasar: que le quite Ctrl+K a una web que lo usa o enseñe un espacio con clave.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { arranca, hasta, espera } = require('./naviris');

const pag = (t, extra = '') => ({ cuerpo: `<!doctype html><meta charset="utf-8"><title>${t}</title><h1>${t}</h1>${extra}`, tipo: 'text/html; charset=utf-8' });
const RUTAS = [['https://*', (u) => (/propia/.test(u) ? pag('Editor', '<script>window.__k=0;addEventListener("keydown",e=>{if(e.ctrlKey&&!e.shiftKey&&e.key.toLowerCase()==="k"){e.preventDefault();window.__k++}})</script>') : pag('Página ' + new URL(u).hostname))]];
let app;
test.before(async () => { app = await arranca(); });
test.after(async () => { await app?.cierra(); });
const ui = () => app.ui;
const VK = { ArrowDown: 40, ArrowUp: 38, Enter: 13, Escape: 27, Delete: 46 };
async function tecla(dest, key, mod = 0) {
  const p = { modifiers: mod, key, code: key.length === 1 ? 'Key' + key.toUpperCase() : key, windowsVirtualKeyCode: VK[key] || key.toUpperCase().charCodeAt(0) };
  await dest.envia('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...p }); await dest.envia('Input.dispatchKeyEvent', { type: 'keyUp', ...p });
}
const abierta = () => ui().evalua('paletaAbierta()');
const filas = () => ui().evalua(`[...paletaEls.lista.children].map((f) => f.querySelector('.pal-tit').textContent + (f.classList.contains('sel') ? ' <' : ''))`);
async function abre(texto) {
  await ui().evalua('document.activeElement.blur(), window.focus()');
  await tecla(ui(), 'k', 2);
  assert.equal(await abierta(), true);
  if (texto) await ui().envia('Input.insertText', { text: texto });
}
const captura = async (k) => { if (!process.env.NAVIRIS_CAPTURA) return; await espera(300); const { data } = await ui().envia('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.NAVIRIS_CAPTURA, k + '.png'), Buffer.from(data, 'base64')); };

test('encuentra una pestaña dormida sin tildes y la abre con Intro', async () => {
  await app.abre('https://uno.test/', RUTAS);
  await ui().evalua(`bookmarks = [{ type: 'link', title: 'Recetas de pan casero', url: 'https://pan.test/' }]; refrescaBm();
    history.push({ url: 'https://gatos.test/video', title: 'Vídeo de gatos', visits: 3, ts: Date.now() });
    crearDormida({ u: 'https://dormida.test/', t: 'Canción de otoño' }); renderTabs(true)`);
  await abre(); await captura('paleta-vacia');
  assert.ok((await filas()).some((f) => f.startsWith('Canción de otoño')), 'sin escribir salen las pestañas');
  await ui().envia('Input.insertText', { text: 'cancion oto' });
  assert.equal((await filas())[0], 'Canción de otoño <');
  await tecla(ui(), 'Enter');
  assert.equal(await abierta(), false);
  await hasta(() => ui().evalua(`activeTab().title === 'Canción de otoño' || activeTab().url === 'https://dormida.test/'`));
  assert.equal(await ui().evalua('activeTab().asleep'), false, 'se ha despertado');
});

test('el historial y los marcadores se abren en una pestaña nueva', async () => {
  const antes = await ui().evalua('tabs.length');
  await abre('gatos');
  assert.match((await filas())[0], /^Vídeo de gatos/);
  await captura('paleta-busca');
  await tecla(ui(), 'Enter');
  await hasta(() => ui().evalua(`activeTab().webview?.src === 'https://gatos.test/video'`));
  assert.equal(await ui().evalua('tabs.length'), antes + 1);
  // El teclado se mueve y da la vuelta
  await abre('pan');
  const n = (await filas()).length;
  assert.ok(n > 1);
  await tecla(ui(), 'ArrowDown'); assert.match((await filas())[1], / <$/);
  await tecla(ui(), 'ArrowUp'); await tecla(ui(), 'ArrowUp'); assert.match((await filas())[n - 1], / <$/);
  await tecla(ui(), 'Escape');
  assert.equal(await abierta(), false);
});

test('las acciones hacen lo que dicen: cerrar duplicadas, dormir las demás, tema y un ajuste', async () => {
  await ui().evalua(`crearDormida({ u: 'https://rep.test/', t: 'Repe' }); crearDormida({ u: 'https://rep.test/', t: 'Repe' }); renderTabs(true)`);
  await abre('duplicadas'); await tecla(ui(), 'Enter');
  assert.equal(await ui().evalua(`tabs.filter((t) => t.url === 'https://rep.test/').length`), 1);
  assert.ok(await ui().evalua(`tabs.some((t) => t.kind === 'web' && !t.asleep && t.id !== activeId)`));
  await abre('dormir demas'); await tecla(ui(), 'Enter');
  assert.equal(await ui().evalua(`tabs.some((t) => t.kind === 'web' && !t.asleep && t.id !== activeId)`), false);
  await abre('tema claro'); await tecla(ui(), 'Enter');
  await hasta(() => ui().evalua(`document.documentElement.classList.contains('light')`));
  await abre('otono'); await captura('paleta-claro'); await tecla(ui(), 'Escape');
  assert.equal(await ui().evalua('settings.traducirBurbuja !== false'), true);
  await abre('burbuja traducir'); await tecla(ui(), 'Enter');
  await hasta(() => ui().evalua('settings.traducirBurbuja === false'));
  await ui().evalua(`document.querySelector('.tema-op[data-tema="mono"]').click()`);
});

test('Mayús+Supr cierra la pestaña marcada sin salir', async () => {
  await abre('repe');
  assert.match((await filas())[0], /^Repe/);
  await tecla(ui(), 'Delete', 8);
  assert.equal(await ui().evalua(`tabs.some((t) => t.url === 'https://rep.test/')`), false);
  assert.equal(await abierta(), true);
  await tecla(ui(), 'Escape');
});

test('una web con su propio Ctrl+K lo conserva; Ctrl+Mayús+K es siempre de Naviris', async () => {
  const web = await app.abre('https://propia.test/', RUTAS);
  await ui().evalua('activeWv().focus()');
  await tecla(web, 'k', 2); await espera(500);
  assert.equal(await web.evalua('window.__k'), 1);
  assert.equal(await abierta(), false);
  // Las teclas de CDP no pasan por before-input-event, donde main corta las reservadas; sendInputEvent sí.
  await ui().evalua(`activeWv().sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['control', 'shift'] })`);
  await hasta(abierta, 4000);
  await ui().evalua('cierraPaleta()');
  assert.equal(await ui().evalua('document.activeElement.tagName'), 'WEBVIEW', 'el foco vuelve a la página');
});

test('no enseña las pestañas de un espacio con contraseña sin abrir', async () => {
  await ui().evalua(`espacios.push({ id: 'sec', nombre: 'Secreto', bloqueado: true, particion: 'persist:esp-sec' }); crearDormida({ u: 'https://oculta.test/', t: 'Cosa oculta', e: 'sec' }); 1`);
  await abre('oculta');
  assert.deepEqual(await filas(), ['Buscar «oculta» <']);
  await tecla(ui(), 'Escape');
});
