// Minireproductor con el video dentro de un iframe de OTRO sitio, como en JKAnime
// (jkanime.net/jkplayer/…): antes salía «No hay ningún video en esta página».
// La página de arriba va por 127.0.0.1 y el reproductor por localhost, que son
// sitios distintos: el iframe corre en otro proceso, como en la web real.
// NAVIRIS_E2E_PUERTO=9441 node --test test/e2e/minireproductor.e2e.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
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
const SIN_VIDEO = '<!doctype html><meta charset="utf-8"><title>Nada</title><p>Sin video</p>';

let app, puerto;
const servidores = [];
const responde = (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(req.url.startsWith('/rep') ? REPRODUCTOR : req.url.startsWith('/nada') ? SIN_VIDEO : arriba(puerto));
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
  await hasta(() => ui().evalua(`activeWv() && activeWv().getURL() === ${JSON.stringify(url)} && !activeWv().isLoading()`), 20000);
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

test('una página sin videos sigue diciendo que no hay ninguno', async () => {
  await abre(`http://127.0.0.1:${puerto}/nada`);
  assert.equal(await pip('alternar'), 'sin-video');
});
