// Marcadores en carpetas: el botón con su panel, crear carpeta al guardar y arrastrar en la barra.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { arranca, hasta, espera } = require('./naviris.js');

test('marcadores en carpetas', { timeout: 120000 }, async (t) => {
  const n = await arranca(); t.after(() => n.cierra());
  const { ui } = n;
  const captura = async (k) => { if (!process.env.NAVIRIS_CAPTURA) return; await espera(300); const { data } = await ui.envia('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.NAVIRIS_CAPTURA, k + '.png'), Buffer.from(data, 'base64')); };
  const caja = (js) => ui.evalua(`(() => { const r = (${js}).getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  const pulsa = async (js) => { const [x, y, w, h] = await caja(js); await ui.clic(x + w / 2, y + h / 2); };
  const arbol = () => ui.evalua(`bookmarks.map((b) => b.type === 'folder' ? b.name + '[' + b.children.map((c) => c.title).join() + ']' : b.title).join(' ')`);
  const enBarra = (txt) => `[...els.bookmarksBar.children].find((x) => x.textContent.includes('${txt}'))`;
  // Arrastre de verdad, sin el del sistema: Chromium lo entrega y se reparte por CDP.
  let datos = null; ui.en((m) => { if (m.method === 'Input.dragIntercepted') datos = m.params.data; });
  await ui.envia('Input.setInterceptDrags', { enabled: true });
  const arrastra = async (de, a, parte, parado = 0) => {
    datos = null;
    const [x, y, w, h] = await caja(de), ev = (type, px, py) => ui.envia('Input.dispatchMouseEvent', { type, x: px, y: py, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    await ev('mousePressed', x + w / 2, y + h / 2); await ev('mouseMoved', x + w / 2 + 4, y + h / 2); await ev('mouseMoved', x + w / 2 + 12, y + h / 2);
    await hasta(() => datos, 5000, 30);
    let p; const d = (type) => ui.envia('Input.dispatchDragEvent', { type, x: p[0], y: p[1], data: datos });
    const va = async (js, f) => { const c = await caja(js); p = [c[0] + c[2] * f, c[1] + c[3] * (parado && js !== a ? .5 : .5)]; await d('dragEnter'); await d('dragOver'); };
    await va(a, parte); if (parado) await espera(parado);
    if (process.env.NAVIRIS_CAPTURA && parado) await captura('marcador-carpeta');
    await d('drop'); await ev('mouseReleased', p[0], p[1]); await espera(120);
  };
  await ui.evalua(`bookmarks = [{ type: 'link', title: 'Uno', url: 'https://uno.test/' }, { type: 'link', title: 'Dos', url: 'https://dos.test/' }, { type: 'folder', name: 'Trabajo', children: [{ type: 'link', title: 'Tres', url: 'https://tres.test/' }] }]; refrescaBm()`);
  await n.abre('https://receta.test/', [['https://*', () => ({ cuerpo: '<title>Receta de pan</title><h1>Pan</h1>', tipo: 'text/html' })]]);
  await hasta(() => ui.evalua(`activeTab().title === 'Receta de pan'`));

  await t.test('el botón guarda y abre el panel: nombre y carpeta nueva', async () => {
    const icono = () => ui.evalua('els.navStar.innerHTML'), antes = await icono();
    await pulsa('els.navStar');
    assert.equal(await arbol(), 'Uno Dos Trabajo[Tres] Receta de pan');
    assert.notEqual(await icono(), antes, 'la carpeta pasa a rellena');
    await captura('panel-marcador');
    await pulsa(`els.bmpopCarpetas.children[1]`);
    assert.equal(await arbol(), 'Uno Dos Trabajo[Tres,Receta de pan]');
    await ui.evalua(`els.bmpopNueva.querySelector('input').focus()`);
    await ui.envia('Input.insertText', { text: 'Cocina' });
    await pulsa(`els.bmpopNueva.querySelector('button')`);
    assert.equal(await arbol(), 'Uno Dos Trabajo[Tres] Cocina[Receta de pan]');
    await ui.evalua(`els.bmpopNombre.focus(), els.bmpopNombre.select()`);
    await ui.envia('Input.insertText', { text: 'Pan' });
    await pulsa('els.bmpopListo');
    assert.equal(await arbol(), 'Uno Dos Trabajo[Tres] Cocina[Pan]');
    assert.equal(await ui.evalua(`els.bmPop.classList.contains('hidden')`), true);
  });

  await t.test('arrastrar: reordenar, meter en una carpeta y sacar de ella', async () => {
    await arrastra(enBarra('Uno'), enBarra('Dos'), .8);
    assert.equal(await arbol(), 'Dos Uno Trabajo[Tres] Cocina[Pan]');
    await arrastra(enBarra('Uno'), enBarra('Trabajo'), .5, 700);
    assert.equal(await arbol(), 'Dos Trabajo[Tres,Uno] Cocina[Pan]');
    await ui.evalua('closeFolderPop()');
    await pulsa(enBarra('Trabajo'));
    assert.equal(await ui.evalua('folderPop.children.length'), 2);
    await arrastra(`[...folderPop.children].find((x) => x.textContent.includes('Tres'))`, enBarra('Dos'), .2);
    assert.equal(await arbol(), 'Tres Dos Trabajo[Uno] Cocina[Pan]');
    await arrastra(enBarra('Cocina'), enBarra('Tres'), .2);
    assert.equal(await arbol(), 'Cocina[Pan] Tres Dos Trabajo[Uno]');
  });

  await t.test('una carpeta no entra en otra, y Quitar lo quita', async () => {
    await arrastra(enBarra('Cocina'), enBarra('Trabajo'), .7);
    assert.equal(await arbol(), 'Tres Dos Trabajo[Uno] Cocina[Pan]', 'cae al lado');
    await pulsa('els.navStar'); await pulsa('els.bmpopQuitar');
    assert.equal(await arbol(), 'Tres Dos Trabajo[Uno] Cocina[]');
    await ui.evalua('showBookmarkPage()'); await captura('pagina-marcadores');
  });
  assert.equal(JSON.stringify(await ui.evalua('bookmarks')), JSON.stringify(await ui.evalua(`store.get('naviris.bookmarks2', null)`)), 'queda guardado');
});
