// e2e: Naviris firma con las marcas de SU motor. Al cambiar de versión de Electron se quedaron las de la anterior y
// Twitch lo tomó por un navegador falseado: ni lista de campañas ni drops (2026-12-26). La interfaz no lleva el
// preload de las webs, así que en ella se lee lo que dice Chromium sin retocar.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { arranca, conecta, lista, hasta } = require('./naviris');

test('las marcas del navegador son las de su motor, en la página y en la cabecera', { timeout: 90000 }, async (t) => {
  const cabeceras = [];
  const servidor = http.createServer((q, r) => { cabeceras.push(q.headers['sec-ch-ua']); r.end('<!doctype html><title>marcas</title>hola'); });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  const nav = await arranca(); t.after(async () => { servidor.close(); await nav.cierra(); });
  const url = `http://127.0.0.1:${servidor.address().port}/`;
  await nav.ui.evalua(`void createTab(${JSON.stringify(url)})`);
  const web = await conecta((await hasta(async () => (await lista()).find((x) => x.type === 'webview' && x.url === url))).webSocketDebuggerUrl);
  await hasta(() => web.evalua('document.title === "marcas"'));   // antes de eso es el documento vacío, sin userAgentData
  const deMotor = JSON.parse(await nav.ui.evalua('JSON.stringify(navigator.userAgentData.brands)'));
  const dePagina = JSON.parse(await web.evalua('JSON.stringify(navigator.userAgentData.brands)'));
  const texto = (l) => l.map((m) => `"${m.brand}";v="${m.version}"`).join(', ');
  assert.strictEqual(cabeceras[0], texto(dePagina), 'la cabecera y la página cuentan lo mismo');
  for (const m of deMotor) assert.ok(dePagina.some((x) => x.brand === m.brand && x.version === m.version), `falta la del motor: ${m.brand} ${m.version} en ${texto(dePagina)}`);
  assert.strictEqual(dePagina.length, 3);
});
