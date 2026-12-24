// La ventana privada no deja rastro (2026-12-24), en la app de verdad: ni el nombre de la
// web en la caché de iconos, ni una petición fuera de su sesión, ni las cuentas al cerrarla.
// NAVIRIS_E2E_PUERTO=9421 node --test test/e2e/privada.e2e.js
'use strict';
require('./callado.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { arranca, conecta, lista, hasta, espera, PUERTO } = require('./naviris');

const PIDE = path.join(os.tmpdir(), 'naviris-e2e-pide-' + process.pid + '.txt');
const GANCHO = path.join(os.tmpdir(), 'naviris-e2e-gancho-' + process.pid + '.js');
const BAJADAS = path.join(os.tmpdir(), 'naviris-e2e-bajadas-' + process.pid);   // no en la carpeta de Descargas de nadie
let nav, web, base;
test.before(async () => {
  fs.writeFileSync(PIDE, '');
  // Apunta lo que Naviris pide por su cuenta desde la sesión normal.
  fs.writeFileSync(GANCHO, `const fs = require('node:fs'); const { net, app } = require('electron'); const o = net.fetch;
fs.mkdirSync(${JSON.stringify(BAJADAS)}, { recursive: true }); app.whenReady().then(() => app.setPath('downloads', ${JSON.stringify(BAJADAS)}));
net.fetch = function (...a) { try { fs.appendFileSync(${JSON.stringify(PIDE)}, String((a[0] && a[0].url) || a[0]) + '\\n'); } catch {} return o.apply(net, a); };`);
  web = http.createServer((q, r) => {
    if (/icono/.test(q.url)) { r.setHeader('Content-Type', 'image/svg+xml'); r.end('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="red"/></svg>'); return; }
    if (/bajada/.test(q.url)) { r.setHeader('Content-Type', 'application/octet-stream'); r.setHeader('Content-Disposition', 'attachment; filename="cosa-secreta.bin"'); r.end('hola'); return; }
    r.setHeader('Content-Type', 'text/html'); r.end('<!doctype html><title>secreta</title><link rel="icon" href="/icono.svg"><p>hola</p>');
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  base = 'http://web-secreta.localhost:' + web.address().port + '/';
  nav = await arranca([], ['-r', GANCHO]);
});
test.after(async () => { if (nav) await nav.cierra(); web.close(); fs.rmSync(PIDE, { force: true }); fs.rmSync(GANCHO, { force: true }); fs.rmSync(BAJADAS, { recursive: true, force: true }); });

async function privada() {
  const antes = new Set((await lista()).map((x) => x.id));
  await nav.ui.evalua('window.navirisApp.newPrivateWindow()');
  const p = await hasta(async () => (await lista()).find((x) => x.type === 'page' && /index\.html\?private=1/.test(x.url) && !antes.has(x.id)));
  const ui = await conecta(p.webSocketDebuggerUrl);
  await hasta(() => ui.evalua('typeof createTab === "function" && IS_PRIVATE === true'));
  await ui.evalua(`void createTab(${JSON.stringify(base)})`);
  const w = await hasta(async () => (await lista()).find((x) => x.type === 'webview' && x.url === base && !antes.has(x.id)));
  const pag = await conecta(w.webSocketDebuggerUrl);
  await hasta(() => pag.evalua('document.readyState === "complete"'));
  return { ui, pag, cierra: async () => { ui.cierra(); pag.cierra(); await fetch(`http://127.0.0.1:${PUERTO}/json/close/${p.id}`); await espera(900); } };
}

test('el icono sale por la sesión privada y no queda apuntado', async () => {
  const p = await privada();
  await hasta(() => p.ui.evalua('tabs.some((t) => /web-secreta/.test(t.url) && /^data:image\\/svg/.test(t.favicon || ""))'), 10000);
  await p.pag.evalua('document.cookie = "cuenta=mia; path=/; max-age=9999"; localStorage.setItem("cuenta", "mia")');
  await espera(1600);   // la caché de iconos se escribe un segundo después
  await p.cierra();
  assert.equal(await nav.ui.evalua('Object.keys(localStorage).filter((k) => /web-secreta/.test(k + localStorage[k])).join()'), '');
  assert.doesNotMatch(fs.readFileSync(PIDE, 'utf8'), /web-secreta/);
});

test('lo permitido y lo bajado en una privada no se escribe, no viaja con la cuenta y no sale en la normal', async () => {
  const p = await privada(), ajustes = () => fs.readFileSync(path.join(nav.perfil, 'naviris-settings.json'), 'utf8');
  await p.ui.evalua(`(async () => { await window.navirisApp.adblockWhitelist('add', 'web-secreta.localhost'); window.navirisApp.permitirEmergentes(${JSON.stringify(base)}, 0); })()`);
  await espera(300);
  assert.ok((await p.ui.evalua('window.navirisApp.adblockGet().then((x) => x.whitelist)')).includes('web-secreta.localhost'), 'en la privada sí vale');
  assert.ok(!(await nav.ui.evalua('window.navirisApp.adblockGet().then((x) => x.whitelist)')).includes('web-secreta.localhost'), 'en la normal ni sale');
  assert.equal(await p.pag.evalua('(() => { const v = window.open(location.href, "x", "width=300,height=300"); if (v) v.close(); return !!v; })()'), true, 'emergente permitida sin gesto');
  await p.pag.evalua('void (location.href = "/bajada")'); await hasta(() => p.ui.evalua('[...dlMeta.values()].some((m) => m.name.startsWith("cosa-secreta"))'));
  const mira = async (cuando) => {
    assert.doesNotMatch(ajustes(), /web-secreta/, cuando);
    assert.doesNotMatch(await nav.ui.evalua('window.navirisApp.getSettings().then((s) => { settings = s; return JSON.stringify(typeof buildSyncData === "function" ? buildSyncData() : {}); })'), /web-secreta/, cuando + ', lo que se sube con la cuenta');
    assert.equal(await nav.ui.evalua('[...dlMeta.values()].map((m) => m.name + m.source).join()'), '', cuando + ', las descargas de la normal');
  };
  await mira('con la privada abierta'); await p.cierra(); await mira('después de cerrarla');
});

test('al cerrar la última privada se olvidan sus cuentas', async () => {
  const p = await privada();
  assert.equal(await p.pag.evalua('document.cookie + (localStorage.getItem("cuenta") || "")'), '');
  await p.cierra();
});
