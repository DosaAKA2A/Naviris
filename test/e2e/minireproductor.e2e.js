// Minireproductor con el video dentro de un iframe de OTRO sitio, como en JKAnime
// (jkanime.net/jkplayer/…): antes salía «No hay ningún video en esta página».
// La página de arriba va por 127.0.0.1 y el reproductor por localhost, que son
// sitios distintos: el iframe corre en otro proceso, como en la web real.
// También los casos de «cualquier video»: uno sin cargar hasta darle a play
// (Dailymotion, archive.org) y uno que la web prohíbe sacar
// (disablePictureInPicture), los dos dentro del iframe.
// NAVIRIS_E2E_PUERTO=9441 node --test test/e2e/minireproductor.e2e.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { arranca, hasta, espera } = require('./naviris');

// Un video de verdad sin archivos: el lienzo pintado como flujo.
const REPRODUCTOR = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#000}</style>
<video id="v" width="640" height="360" muted autoplay playsinline></video>
<script>
  const c = document.createElement('canvas'); c.width = 640; c.height = 360;
  const g = c.getContext('2d'); let n = 0;
  setInterval(() => { g.fillStyle = 'hsl(' + (n++ % 360) + ',60%,40%)'; g.fillRect(0, 0, 640, 360); }, 40);
  document.getElementById('v').srcObject = c.captureStream(25);
</script>`;
const arriba = (puerto) => `<!doctype html><meta charset="utf-8"><title>Capítulo</title>
<h1>Capítulo 1</h1><iframe id="rep" src="http://localhost:${puerto}/rep" width="660" height="380" allow="autoplay; fullscreen; picture-in-picture"></iframe>`;
// Sin cargar (preload="none") y con la miniatura prohibida por la web.
const SIN_CARGAR = `<!doctype html><meta charset="utf-8"><style>body{margin:0}</style>
<video id="v" width="640" height="360" preload="none" muted disablepictureinpicture src="/clip.webm"></video>`;
// El <video> existe pero la web aún no le puso fuente: la pone su propio play
// (Dailymotion, archive.org). Aquí ese «play» llega solo a los 3 s.
const SIN_FUENTE = `<!doctype html><meta charset="utf-8"><style>body{margin:0}</style><video id="v" width="640" height="360" muted></video>
<script>setTimeout(() => { const v = document.getElementById('v'); v.src = '/clip.webm'; v.loop = true; v.play(); }, 3000);</script>`;
const conIframe = (puerto, ruta) => `<!doctype html><meta charset="utf-8"><title>Otro</title>
<iframe src="http://localhost:${puerto}${ruta}" width="660" height="380"></iframe>`;
const CLIP = fs.readFileSync(path.join(__dirname, 'paginas', 'clip.webm'));
const SIN_VIDEO = '<!doctype html><meta charset="utf-8"><title>Nada</title><p>Sin video</p>';

let app, puerto;
const servidores = [];
const responde = (req, res) => {
  const u = req.url;
  if (u.startsWith('/clip.webm')) { res.setHeader('Content-Type', 'video/webm'); res.end(CLIP); return; }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(u.startsWith('/rep') ? REPRODUCTOR : u.startsWith('/nada') ? SIN_VIDEO
    : u.startsWith('/frio-dentro') ? SIN_CARGAR : u.startsWith('/frio') ? conIframe(puerto, '/frio-dentro')
    : u.startsWith('/vacio-dentro') ? SIN_FUENTE : u.startsWith('/vacio') ? conIframe(puerto, '/vacio-dentro')
    : arriba(puerto));
};
test.before(async () => {
  // Mismo puerto en 127.0.0.1 y en ::1, para que «localhost» conteste sea cual sea la que elija.
  const s1 = http.createServer(responde);
  await new Promise((r) => s1.listen(0, '127.0.0.1', r));
  puerto = s1.address().port;
  const s2 = http.createServer(responde);
  await new Promise((r) => { s2.on('error', () => r()); s2.listen(puerto, '::1', r); });
  servidores.push(s1, s2);
  app = await arranca();
});
test.after(async () => { await app?.cierra(); for (const s of servidores) s.close(); });

const ui = () => app.ui;
const pip = (que, valor) => ui().evalua(`pipDe(activeWv(), ${JSON.stringify(que)}${valor === undefined ? '' : ', ' + valor})`);

async function abre(url) {
  await ui().evalua(`void createTab(${JSON.stringify(url)})`);
  await hasta(() => ui().evalua(`activeWv() && activeWv().getURL() === ${JSON.stringify(url)} && !activeWv().isLoading()`), 40000);
}

test('saca a la ventanita el video que vive en un iframe de otro sitio y lo devuelve', async () => {
  await abre(`http://127.0.0.1:${puerto}/capitulo`);
  // El de arriba no tiene ningún <video>: es justo el caso de JKAnime.
  assert.equal(await ui().evalua('activeWv().executeJavaScript("document.querySelectorAll(\'video\').length")'), 0);
  const r = await hasta(async () => { const x = await pip('alternar'); return x === 'sin-video' ? null : x; }, 10000, 500);
  assert.equal(r, 'ok');
  assert.equal(await pip('activo'), true);
  assert.equal(await pip('volumen', 40), true);
  assert.equal(await pip('volumen'), 40);
  assert.equal(await pip('alternar'), 'salido');
  await espera(300);
  assert.equal(await pip('activo'), false);
});

test('Alt+P desde la interfaz usa el mismo camino y avisa', async () => {
  await abre(`http://127.0.0.1:${puerto}/capitulo2`);
  await hasta(async () => (await pip('alternar')) === 'ok', 10000, 500);
  await pip('alternar');
  await ui().evalua('void miniReproductor()');
  await hasta(() => ui().evalua('/minireproductor/.test(els.toast.textContent)'), 4000);
  assert.equal(await pip('activo'), true);
  await pip('devolver');
});

test('una página sin videos se queda esperando y otra pulsación lo cancela', async () => {
  await abre(`http://127.0.0.1:${puerto}/nada`);
  assert.equal(await pip('alternar'), 'armado');
  assert.equal(await pip('alternar'), 'desarmado');
});

test('un video sin cargar y con la miniatura prohibida por la web también sale', async () => {
  await abre(`http://127.0.0.1:${puerto}/frio`);
  await espera(500);
  assert.equal(await pip('alternar'), 'ok');
  assert.equal(await pip('activo'), true);
  assert.equal(await pip('devolver'), 'salido');
});

test('un video que la web arranca después sale solo al empezar a sonar', async () => {
  await abre(`http://127.0.0.1:${puerto}/vacio`);
  await ui().evalua('void miniReproductor()');
  await hasta(() => ui().evalua('/Dale a reproducir/.test(els.toast.textContent)'), 6000);
  assert.equal(await pip('activo'), false);
  await hasta(() => pip('activo'), 10000, 300);
  assert.equal(await pip('devolver'), 'salido');
});
