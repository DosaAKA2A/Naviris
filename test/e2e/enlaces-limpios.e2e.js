// Enlaces limpios en la app de verdad, contra un servidor local que apunta lo que recibe:
// al navegar y al copiar. Y lo que no debe tocar: formularios POST, subrecursos, inicios de
// sesión, webs que vuelven a poner el parámetro y el ajuste apagado.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { arranca, hasta, espera, lista, conecta } = require('./naviris');

let app, servidor, base; const pedidos = [];
test.before(async () => {
  servidor = http.createServer((q, r) => {
    pedidos.push(q.method + ' ' + q.url);
    if (q.url === '/pone') { r.writeHead(302, { Location: '/pone?utm_source=siempre' }); r.end(); return; }
    r.setHeader('Content-Type', 'text/html; charset=utf-8');
    r.end('<!doctype html><meta charset="utf-8"><title>Prueba</title><img src="/img.png?utm_source=img"><form id="f" method="post" action="/envio?utm_source=form"><input name="a" value="1"></form><a id="e" href="/destino?id=1&fbclid=zzz">enlace</a>');
  });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + servidor.address().port;
  app = await arranca();
});
test.after(async () => { await app?.cierra(); servidor?.close(); });
const ui = () => app.ui;
const va = async (ruta, final = ruta) => {
  await ui().evalua(`navigateActive(${JSON.stringify(base + ruta)})`);
  await hasta(() => ui().evalua(`activeWv() && !activeWv().isLoading() && activeWv().getURL() === ${JSON.stringify(base + final)}`), 10000);
  await espera(150);
};
const enPagina = (js) => ui().evalua(`activeWv().executeJavaScript(${JSON.stringify(js)}, true)`);

test('al abrir una dirección el servidor ya no ve el rastreador, y el historial tampoco', async () => {
  await va('/articulo?id=7&utm_source=boletin&gclid=1#dos', '/articulo?id=7#dos');
  assert.ok(pedidos.includes('GET /articulo?id=7'));
  assert.ok(!pedidos.some((p) => p.startsWith('GET /articulo') && /utm_|gclid/.test(p)), pedidos.join('\n'));
  assert.ok(await ui().evalua(`history.some((h) => h.url.endsWith('/articulo?id=7#dos')) && !history.some((h) => /utm_/.test(h.url))`));
  assert.ok(pedidos.includes('GET /img.png?utm_source=img'), 'un subrecurso no se toca');
});

test('un enlace pulsado en la página también se limpia', async () => {
  await enPagina('document.getElementById("e").click()');
  await hasta(() => pedidos.includes('GET /destino?id=1'), 6000);
  assert.ok(!pedidos.some((p) => /fbclid/.test(p)));
});

test('ni formularios, ni inicios de sesión', async () => {
  await enPagina('document.getElementById("f").submit()');
  await hasta(() => pedidos.includes('POST /envio?utm_source=form'), 6000);
  await espera(300);
  await va('/oauth/authorize?client_id=1&utm_source=x');
  assert.ok(pedidos.includes('GET /oauth/authorize?client_id=1&utm_source=x'));
});

test('una web que vuelve a poner el parámetro no entra en bucle', async () => {
  await va('/pone', '/pone?utm_source=siempre');
  assert.ok(pedidos.filter((p) => p.startsWith('GET /pone')).length <= 5, pedidos.filter((p) => /pone/.test(p)).join('\n'));
});

test('copiar: la barra entera sale limpia; un trozo elegido, tal cual', async () => {
  const antes = await ui().evalua('window.navirisApp.readClipboard()');
  try {
    const copia = (js) => ui().evalua(`(() => { els.urlbar.focus(); els.urlbar.value = 'https://youtu.be/abc?si=rastro&t=9'; ${js}; const d = new DataTransfer(); const e = new ClipboardEvent('copy', { clipboardData: d, cancelable: true, bubbles: true }); els.urlbar.dispatchEvent(e); els.urlbar.blur(); return e.defaultPrevented ? d.getData('text/plain') : null; })()`);
    assert.equal(await copia('els.urlbar.select()'), 'https://youtu.be/abc?t=9');
    assert.equal(await copia('els.urlbar.setSelectionRange(0, 12)'), null, 'el trozo lo copia Chromium');
    // «Copiar dirección de página» de la pestaña (sin foco en la ventana Chromium no deja escribir: se mira qué se iba a copiar)
    assert.equal(await ui().evalua(`(() => { let t; const de = navigator.clipboard.writeText; navigator.clipboard.writeText = (x) => { t = x; return Promise.resolve(); }; copiarDireccion({ url: 'https://a.test/x?utm_campaign=1&b=2' }); navigator.clipboard.writeText = de; return t; })()`), 'https://a.test/x?b=2');
    // «Copiar el enlace» del menú de la página, hasta el portapapeles de verdad
    await va('/menu');
    const w = (await lista()).find((x) => x.type === 'webview' && x.url.endsWith('/menu')), web = await conecta(w.webSocketDebuggerUrl);
    const [x, y] = await web.evalua('(() => { const r = document.getElementById("e").getBoundingClientRect(); return [r.x + 5, r.y + r.height / 2]; })()');
    await web.envia('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    for (const type of ['mousePressed', 'mouseReleased']) await web.envia('Input.dispatchMouseEvent', { type, x, y, button: 'right', buttons: type === 'mousePressed' ? 2 : 0, clickCount: 1 });
    await hasta(() => ui().evalua('!!ctxMenuEl'), 5000);
    assert.equal(await ui().evalua(`(() => { const b = [...ctxMenuEl.querySelectorAll('.ctx-item')], c = b.find((x) => x.querySelector('.ctx-tx').textContent === 'Copiar el enlace'); c?.click(); return c ? 'ok' : b.map((x) => x.textContent).join(); })()`), 'ok');
    await hasta(async () => (await ui().evalua('window.navirisApp.readClipboard()')) === base + '/destino?id=1', 4000);
    web.cierra();
  } finally { await ui().evalua(`window.navirisApp.clipWrite(${JSON.stringify(antes || '')})`); }
});

test('apagado, las direcciones se quedan como vienen', async () => {
  if (process.env.NAVIRIS_CAPTURA) {
    await ui().evalua(`els.navMenu.click(), vistaMenu(true), optLimpios.scrollIntoView({ block: 'center' })`); await espera(300);
    const { data } = await ui().envia('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.NAVIRIS_CAPTURA, 'ajustes-navegacion.png'), Buffer.from(data, 'base64'));
    await ui().evalua(`els.menuPop.classList.add('hidden')`);
  }
  assert.equal(await ui().evalua('optLimpios.checked'), true, 'viene encendido');
  await ui().evalua('optLimpios.click()');
  await hasta(() => ui().evalua('settings.limpiaEnlaces === false'));
  await va('/apagado?utm_source=x');
  assert.ok(pedidos.includes('GET /apagado?utm_source=x'));
  assert.equal(await ui().evalua(`enlaceParaCopiar('https://a.test/?utm_source=1')`), 'https://a.test/?utm_source=1');
});
