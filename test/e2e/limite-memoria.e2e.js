// e2e (app real por CDP): el límite de memoria y la lista de pestañas por consumo.
//   - el ajuste ofrece «Sin límite» y valores según la RAM, y se guarda,
//   - al pasarse duerme de una en una, primero la que hace más que no se usa, y
//     nunca la activa, la que suena, la del formulario a medias, la de AutoClaim
//     ni la de un sitio de «No dormir nunca»; las fijadas, las últimas,
//   - por debajo del límite no duerme ninguna,
//   - en el Centro de rendimiento, Dormir y Cerrar funcionan, y
//   - al cambiar de pestaña, los elementos de la barra se aprovechan.
// NAVIRIS_E2E_PUERTO=9432 node --test test/e2e/limite-memoria.e2e.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { arranca, hasta, espera } = require('./naviris');

let app, ui, srv, web;
test.before(async () => {
  srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(`<!doctype html><title>Página ${q.url}</title><p>x</p>`); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); web = 'http://127.0.0.1:' + srv.address().port;
  app = await arranca(); ui = app.ui;
});
test.after(async () => { await app?.cierra(); srv?.close(); });

const abre = async (n) => {
  const id = await ui.evalua(`createTab('${web}/${n}').id`);
  await hasta(() => ui.evalua(`tabs.find((t) => t.id === ${id}).title === 'Página /${n}'`));
  return id;
};
const dormidas = () => ui.evalua('tabs.filter((t) => t.asleep).map((t) => t.id)');

test('el ajuste: sin límite de fábrica y valores según la RAM', { timeout: 60000 }, async () => {
  await hasta(() => ui.evalua('document.getElementById("opt-limite").options.length > 2'));
  const v = await ui.evalua('({ valor: optLimite.value, textos: [...optLimite.options].map((o) => o.text), reloj: limTimer })');
  assert.equal(v.valor, '0'); assert.equal(v.textos[0], 'Sin límite'); assert.match(v.textos[1], /^\d+ GB$/);
  assert.equal(v.reloj, null, 'sin límite no hay reloj');
  await ui.evalua('optLimite.selectedIndex = optLimite.options.length - 1; optLimite.dispatchEvent(new Event("change")); 1');
  await hasta(() => ui.evalua('limTimer !== null && settings.limiteMemoria > 0'));
  assert.equal(await ui.evalua('window.navirisApp.getSettings().then((s) => s.limiteMemoria === settings.limiteMemoria)'), true);
  await ui.evalua('optLimite.value = "0"; optLimite.dispatchEvent(new Event("change")); 1');
  await hasta(() => ui.evalua('limTimer === null'));
});

test('duerme las menos usadas y respeta las protegidas', { timeout: 120000 }, async () => {
  const ids = {};
  for (const n of ['fijada', 'vieja', 'media', 'suena', 'escribe', 'loot', 'activa']) ids[n] = await abre(n);
  await ui.evalua(`(() => { const t = (id) => tabs.find((x) => x.id === id);
    [${Object.values(ids).join()}].forEach((id, i) => { t(id).lastActive = 1000 + i; });
    t(${ids.fijada}).pinned = true; t(${ids.suena}).audible = true; t(${ids.escribe}).escribiendo = true; t(${ids.loot}).autoLoot = true; return 1; })()`);
  // Con sitio de sobra no toca nada
  assert.equal(await ui.evalua('aplicaLimite(1000000, 0)'), 0);
  assert.deepEqual(await dormidas(), []);
  // El sitio entero en «No dormir nunca» (todas son del mismo host)
  assert.equal(await ui.evalua(`(async () => { settings.noDormir = ['127.0.0.1']; const n = await aplicaLimite(1, 0); settings.noDormir = []; return n; })()`), 0);
  // Las recién dejadas tienen una tregua
  assert.equal(await ui.evalua(`(async () => { const v = tabs.map((t) => t.lastActive); tabs.forEach((t) => { t.lastActive = Date.now(); }); const n = await aplicaLimite(1); tabs.forEach((t, i) => { t.lastActive = v[i]; }); return n; })()`), 0);
  // Pasado del todo: caen las tres que se pueden, en su orden
  await ui.evalua(`window.__orden = []; window.__mira = setInterval(() => { for (const t of tabs) if (t.asleep && !__orden.includes(t.id)) __orden.push(t.id); }, 50); 1`);
  assert.equal(await ui.evalua('aplicaLimite(1, 0)'), 3);
  await espera(100);
  assert.deepEqual(await ui.evalua('clearInterval(__mira), __orden'), [ids.vieja, ids.media, ids.fijada]);
  await ui.evalua('tabs.forEach((t) => { t.audible = t.escribiendo = t.autoLoot = false; }); 1');
});

test('Centro: pestañas por consumo con Dormir y Cerrar', { timeout: 60000 }, async () => {
  const antes = await ui.evalua('tabs.filter((t) => t.webview).length');
  await ui.evalua('abreCentro()');
  await hasta(() => ui.evalua(`document.querySelectorAll('#cr-calientes .perf-fila').length === ${antes}`));
  const f = await ui.evalua(`[...document.querySelectorAll('#cr-calientes .perf-fila')].map((x) => ({ mb: x.querySelector('.perf-mb').textContent, dormir: !x.querySelector('.cr-dormir').disabled }))`);
  for (const x of f) assert.match(x.mb, /^\d+(\.\d)? (MB|GB)$/);
  assert.equal(f.filter((x) => !x.dormir).length, 1, 'solo la activa no se puede dormir');
  await ui.evalua(`document.querySelector('#cr-calientes .cr-dormir:not(:disabled)').click()`);
  await hasta(() => ui.evalua(`document.querySelectorAll('#cr-calientes .perf-fila').length === ${antes - 1}`));
  const total = await ui.evalua('tabs.length');
  await ui.evalua(`document.querySelector('#cr-calientes .cr-dormir:not(:disabled)').parentNode.querySelector('.cr-cerrar').click()`);
  await hasta(() => ui.evalua(`document.querySelectorAll('#cr-calientes .perf-fila').length === ${antes - 2}`));
  assert.equal(await ui.evalua('tabs.length'), total - 1);
  // Cerrar la activa no saca del Centro
  await ui.evalua(`[...document.querySelectorAll('#cr-calientes .perf-fila')].find((x) => x.querySelector('.cr-dormir').disabled).querySelector('.cr-cerrar').click()`);
  assert.equal(await ui.evalua('document.getElementById("centro-page").classList.contains("active")'), true);
  await ui.evalua('cierraCentro()');
});

test('la barra aprovecha sus elementos y queda igual que hecha de nuevo', { timeout: 60000 }, async () => {
  const a = await abre('uno'), b = await abre('dos'); await abre('tres');
  const iguales = () => ui.evalua(`(() => { const s = [...document.querySelectorAll('#tabstrip .tab:not(.ida)')], v = tabsVisibles();
    return s.length === v.length && v.every((t, i) => { const n = makeTabEl(t); return s[i].outerHTML === n.outerHTML; }); })()`);
  await ui.evalua(`window.__n = document.querySelector('.tab[data-tab-id="${a}"]'); activateTab(${b}); 1`);
  assert.equal(await ui.evalua(`document.querySelector('.tab[data-tab-id="${a}"]') === __n`), true, 'la que no cambia es el mismo elemento');
  await espera(400);
  assert.equal(await iguales(), true, 'tras cambiar');
  await ui.evalua(`(() => { const t = tabs.find((x) => x.id === ${a}); t.muted = true; t.contenedor = { id: 'c', nombre: 'Trabajo', color: 'red' }; tabs.reverse(); renderTabs(); return 1; })()`);
  await espera(400);
  assert.equal(await iguales(), true, 'silenciada, con contenedor y en otro orden');
  await ui.evalua(`setPinned(tabs.find((x) => x.id === ${b}), true); duermePestana(tabs.find((x) => x.id === ${a})); renderTabs(); 1`);
  await espera(400);
  assert.equal(await iguales(), true, 'fijada y dormida');
});
