// Clic derecho en fotos y videos TAPADOS por una capa, como en Instagram o
// Facebook (src/medio-bajo-clic.js): antes el menú no ofrecía guardar la foto
// ni Rat Tool, porque el clic caía en la capa transparente de encima.
// La página imita el feed de Instagram: cada publicación es un <article> con el
// enlace a la publicación en la fecha, la foto con srcset (320 y 1080 px) y una
// capa encima; el video igual, con su enlace /reel/.
// NAVIRIS_E2E_PUERTO=9443 node --test test/e2e/medios.e2e.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { arranca, hasta, espera } = require('./naviris');

const BASE = 'https://insta.test/';
const FOTO = 'naviris-e2e-foto-' + process.pid + '.jpg';
const capa = '<div style="position:absolute;inset:0"></div>';
const PAGINA = `<!doctype html><meta charset="utf-8"><title>Feed</title>
<style>body{margin:0;font:14px sans-serif} article{width:470px;margin:10px} .m{position:relative;width:470px;height:300px} .m img,.m video{width:100%;height:100%;object-fit:cover;display:block}</style>
<a href="/explore/">Explorar</a>
<article><a href="/autor/"><img src="${BASE}avatar.jpg" width="32" height="32"></a> <a href="/p/OTRA/">publicación sugerida</a>
  <div class="m" id="foto"><div><img src="${BASE}chica.jpg" srcset="${BASE}chica.jpg 320w, ${BASE}${FOTO} 1080w" sizes="470px"></div>${capa}</div>
  <a href="/p/ABC123/"><time>hace 2 h</time></a> <a href="/p/ABC123/liked_by/">12 me gusta</a> <a href="/p/ABC123/c/9/">comentario</a></article>
<article><div class="m" id="video"><video muted src="${BASE}clip.webm"></video>${capa}</div>
  <a href="/reel/XYZ789/"><time>ayer</time></a></article>`;
const JPG = fs.readFileSync(path.join(__dirname, '..', '..', 'build', 'icon.png'));
const CLIP = fs.readFileSync(path.join(__dirname, 'paginas', 'clip.webm'));
const RUTAS = [[BASE + '*', (url) => /\.jpg$/.test(url) ? { cuerpo: JPG, tipo: 'image/png' }
  : /\.webm$/.test(url) ? { cuerpo: CLIP, tipo: 'video/webm' } : { cuerpo: PAGINA, tipo: 'text/html; charset=utf-8' }]];

let app, portapapeles = '';
test.before(async () => { app = await arranca(); portapapeles = await app.ui.evalua('window.navirisApp.readClipboard()'); });
test.after(async () => {
  await app?.ui.evalua(`window.navirisApp.clipWrite(${JSON.stringify(portapapeles || '')})`).catch(() => {});
  await app?.cierra();
  fs.rmSync(path.join(os.homedir(), 'Downloads', FOTO), { force: true });
});

const ui = () => app.ui;
const menuAbierto = () => ui().evalua('!!document.querySelector(".ctx-menu.abierto") && !!ctxMenuEl');
const opciones = () => ui().evalua(`[...ctxMenuEl.querySelectorAll('.ctx-item')].map((b) => b.querySelector('.ctx-tx').textContent)`);
async function clicDerecho(web, sel) {
  const [x, y] = await web.evalua(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  for (let intento = 0; ; intento++) {
    await web.envia('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await web.envia('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'right', buttons: 2, clickCount: 1 });
    await web.envia('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'right', buttons: 0, clickCount: 1 });
    try { await hasta(menuAbierto, 4000); break; } catch (e) { if (intento >= 3) throw e; }
  }
  await espera(250);
}
async function elige(texto) {
  const p = await ui().evalua(`(() => { const b = [...ctxMenuEl.querySelectorAll('.ctx-item')].find((x) => x.querySelector('.ctx-tx').textContent === ${JSON.stringify(texto)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + 20, r.y + r.height / 2]; })()`);
  assert.ok(p, 'falta «' + texto + '»');
  await ui().clic(p[0], p[1]);
  await hasta(async () => !(await menuAbierto()), 3000);
}

let web;
test('una foto tapada por una capa se puede guardar, en su tamaño más grande', async () => {
  web = await app.abre(BASE, RUTAS);
  await clicDerecho(web, '#foto');
  const ops = await opciones();
  for (const t of ['Guardar la imagen como…', 'Descargar la imagen con Rat Tool', 'Copiar la dirección de la imagen']) assert.ok(ops.includes(t), 'falta «' + t + '»: ' + ops.join(', '));
  await elige('Copiar la dirección de la imagen');
  await hasta(async () => (await ui().evalua('window.navirisApp.readClipboard()')) === BASE + FOTO, 4000);
});

test('«Descargar la imagen con Rat Tool» la baja directa a Descargas', async () => {
  await clicDerecho(web, '#foto');
  await elige('Descargar la imagen con Rat Tool');
  const destino = path.join(os.homedir(), 'Downloads', FOTO);
  await hasta(() => fs.existsSync(destino) && fs.statSync(destino).size === JPG.length, 15000, 300);
});

test('un video tapado ofrece Rat Tool con el enlace de SU publicación, no el del feed', async () => {
  await clicDerecho(web, '#video');
  const ops = await opciones();
  assert.ok(ops.includes('Descargar el video con Rat Tool'), ops.join(', '));
  await elige('Descargar el video con Rat Tool');
  await hasta(() => ui().evalua('!els.ratPop.classList.contains("hidden") && els.ratUrl.value === ' + JSON.stringify(BASE + 'reel/XYZ789/')), 5000);
  await ui().evalua('els.sbRat.click()');
});

test('el enlace de la foto es el de su publicación aunque haya otros en el artículo', async () => {
  const m = await ui().evalua(`activeWv().executeJavaScript(${JSON.stringify('(' + "() => { const r = document.querySelector('#foto').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }" + ')()')})`);
  const codigo = require('../../src/medio-bajo-clic').codigo(m[0], m[1]);
  const r = await ui().evalua(`activeWv().executeJavaScript(${JSON.stringify(codigo)})`);
  assert.deepEqual(r, { tipo: 'imagen', src: BASE + FOTO, enlace: BASE + 'p/ABC123/' });
});
