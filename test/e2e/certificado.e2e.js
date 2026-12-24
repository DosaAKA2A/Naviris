// El certificado personal de Windows: a quién se le enseña y cómo se pregunta (2026-12-24), con la app de verdad y un
// servidor de este equipo que lo pide. Nada sale fuera. La lista de certificados de las
// pruebas de elegir es inventada: así valen igual en un equipo sin ninguno.
// NAVIRIS_E2E_PUERTO=9423 node --test test/e2e/certificado.e2e.js
'use strict';
require('./callado.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const https = require('node:https');
const { certificado } = require('../ayudas/certificado');
const { arranca, conecta, lista, hasta, espera, PUERTO } = require('./naviris');

const PUERTO_MAIN = PUERTO + 100, vistos = [];
let nav, srv, base, main;
test.before(async () => {
  srv = https.createServer({ ...certificado(['web.localhost', 'tercero.localhost', 'localhost']), requestCert: true, rejectUnauthorized: false }, (q, r) => {
    vistos.push([q.headers.host.split(':')[0] + q.url, !!q.socket.getPeerCertificate().raw]);
    r.setHeader('Access-Control-Allow-Origin', '*'); r.setHeader('Content-Type', 'text/html'); r.end('<!doctype html><title>ok</title>hola');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); base = `https://web.localhost:${srv.address().port}`;
  nav = await arranca(['--ignore-certificate-errors', `--inspect=${PUERTO_MAIN}`]);
  main = await conecta((await (await fetch(`http://127.0.0.1:${PUERTO_MAIN}/json/list`)).json())[0].webSocketDebuggerUrl);
});
test.after(async () => { if (main) main.cierra(); if (nav) await nav.cierra(); srv.closeAllConnections(); srv.close(); });

async function abre(ruta) {
  const antes = new Set((await lista()).map((x) => x.id));
  await nav.ui.evalua(`void createTab(${JSON.stringify(base + ruta)})`);
  return conecta((await hasta(async () => (await lista()).find((x) => x.type === 'webview' && !antes.has(x.id)))).webSocketDebuggerUrl);
}
const cuadro = () => nav.ui.evalua(`els.tabDialogo.classList.contains('hidden') ? null : { tit: els.tdTit.textContent, filas: [...els.tdCerts.querySelectorAll('.td-cert')].map((x) => x.innerText.replace(/\\s+/g, ' ').trim()), boton: els.tdAceptar.disabled, foco: document.activeElement.id }`);

test('a un tercero escondido en otra web no le llega, ni se pregunta', async () => {
  const w = await abre('/pagina');
  // Con certificados en el equipo pregunta por la página; sin ninguno, Electron ni avisa. En los dos casos, que no se enseñe.
  await espera(1500); if (await cuadro()) await nav.ui.evalua('els.tdCancelar.click()');
  await hasta(() => w.evalua('document.title === "ok"'));
  const t = `https://tercero.localhost:${srv.address().port}`;
  await w.evalua(`fetch('${t}/escondido', { mode: 'no-cors', credentials: 'include' }).then(() => 1, () => 0)`);
  await w.evalua(`new Promise((r) => { const i = document.createElement('iframe'); i.src = '${t}/marco'; i.onload = r; document.body.append(i); setTimeout(r, 4000); })`);
  assert.equal(await cuadro(), null, 'un tercero no hace preguntar');
  assert.ok(vistos.some(([u]) => u === 'tercero.localhost/escondido') && vistos.some(([u]) => u === 'tercero.localhost/marco'));
  assert.deepEqual(vistos.filter(([, c]) => c), [], 'nadie ha recibido un certificado');
});

// Hace como si Chromium pidiera uno, con una lista inventada, y guarda lo que se contesta.
const pide = (servidor, id) => main.evalua(`(() => { const { app, webContents } = process.mainModule.require('electron'); globalThis.dicho = 'nada';
  const wc = webContents.getAllWebContents().find((x) => x.getType() === 'webview' && x.getURL().endsWith('/otra'));
  const l = [{ subjectName: 'APELLIDO NOMBRE', issuerName: 'AC de prueba', validExpiry: 4102444800 }, { subjectName: 'EMPRESA SL', issuerName: 'AC de prueba', validExpiry: 1500000000 }].slice(0, ${id || 2});
  app.emit('select-client-certificate', { preventDefault() {} }, ${servidor === null ? 'null' : 'wc'}, ${JSON.stringify(servidor || 'web.localhost:1')}, l, (c) => { globalThis.dicho = c ? c.subjectName : 'ninguno'; }); return 1; })()`);
const dicho = () => main.evalua('globalThis.dicho');

test('la web en la que se está pregunta: hay que elegir, y con Intro a ciegas no se enseña', async () => {
  await abre('/otra'); await espera(1200); if (await cuadro()) await nav.ui.evalua('els.tdCancelar.click()');
  await pide('web.localhost:443');
  const c = await hasta(cuadro);
  if (process.env.NAVIRIS_E2E_FOTO) await espera(600);
  if (process.env.NAVIRIS_E2E_FOTO) require('node:fs').writeFileSync(process.env.NAVIRIS_E2E_FOTO, Buffer.from((await nav.ui.envia('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  assert.equal(c.tit, '¿Enseñar tu certificado a web.localhost?');
  assert.deepEqual(c.filas.map((x) => x.split(' De ')[0]), ['APELLIDO NOMBRE', 'EMPRESA SL']); assert.match(c.filas[1], /caducó/);
  assert.equal(c.boton, true, 'ninguno va marcado');
  const enColor = () => nav.ui.evalua("[els.tdCancelar, els.tdAceptar].filter((b) => b.classList.contains('primary')).map((b) => b.textContent).join()");
  assert.equal(await enColor(), 'No enseñar ninguno'); assert.equal(await hasta(async () => (await cuadro()).foco), 'td-cancelar');
  await nav.ui.evalua(`els.tdCerts.querySelectorAll('input')[0].click()`); assert.equal((await cuadro()).boton, false); assert.equal(await enColor(), 'Enseñar', 'al marcar uno, el color pasa a este');
  await nav.ui.evalua('els.tdAceptar.click()'); assert.equal(await hasta(async () => (await dicho()) !== 'nada' && dicho()), 'APELLIDO NOMBRE');
  await pide('web.localhost:443'); await hasta(cuadro); await nav.ui.evalua('els.tdCancelar.click()');
  assert.equal(await hasta(async () => (await dicho()) !== 'nada' && dicho()), 'ninguno');
});

test('lo que Naviris pide por su cuenta y los otros dominios: que no hay ninguno', async () => {
  for (const s of [null, 'rastreador.com:443']) { await pide(s); assert.equal(await hasta(async () => (await dicho()) !== 'nada' && dicho()), 'ninguno'); assert.equal(await cuadro(), null); }
});
