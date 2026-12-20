// Arrastrar pestañas con el ratón: reordenar viendo el hueco, despegar a una ventana
// nueva, llevarla de una ventana a otra, y la zona de clic hasta el borde.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { arranca, conecta, lista, hasta, espera } = require('./naviris.js');

const interfaces = async () => (await lista()).filter((x) => x.type === 'page' && /index\.html/.test(x.url));
const raton = (ui) => {
  const ev = (type, x, y, extra) => ui.envia('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, ...extra });
  return {
    baja: (x, y) => ev('mousePressed', x, y, { clickCount: 1 }), sube: (x, y) => ev('mouseReleased', x, y, { clickCount: 1 }),
    async ve(x0, y0, x1, y1, pasos = 12) { for (let i = 1; i <= pasos; i++) { await ev('mouseMoved', x0 + (x1 - x0) * i / pasos, y0 + (y1 - y0) * i / pasos); await espera(12); } }
  };
};
const centro = (ui, i) => ui.evalua(`(() => { const r = document.querySelectorAll('#tabstrip .tab:not(.ida)')[${i}].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
const titulos = (ui) => ui.evalua('tabsVisibles().map((t) => t.title).join()');

test('arrastrar pestañas', { timeout: 120000 }, async (t) => {
  const n = await arranca();
  t.after(() => n.cierra());
  const { ui } = n, m = raton(ui);
  // Páginas servidas desde la propia prueba, con su <title>
  for (const l of ['A', 'B', 'C']) await n.abre(`https://${l.toLowerCase()}.prueba.test/`, [['https://*', () => ({ cuerpo: `<title>${l}</title><h1>${l}</h1>`, tipo: 'text/html' })]]);
  await ui.evalua('closeTab(tabs[0].id, true)');
  await hasta(async () => (await titulos(ui)) === 'A,B,C');
  await espera(300);

  await t.test('se aparta la vecina y el orden cambia al soltar', async () => {
    const [x0, y0] = await centro(ui, 0), [x1] = await centro(ui, 1);
    await m.baja(x0, y0); await m.ve(x0, y0, x1 + 10, y0);
    const e = await ui.evalua(`(() => { const t = [...document.querySelectorAll('#tabstrip .tab')]; return { mano: t[0].classList.contains('dragging'), yo: t[0].style.transform, vecina: t[1].style.transform, tercera: t[2].style.transform, orden: tabs.map((x) => x.title).join() }; })()`);
    assert.ok(e.mano); assert.match(e.yo, /translateX\(2\d\d/); assert.match(e.vecina, /translateX\(-2/); assert.equal(e.tercera, '');
    assert.equal(e.orden, 'A,B,C', 'no cambia hasta soltar');
    if (process.env.NAVIRIS_CAPTURA) await captura(ui, 'mover');
    await m.sube(x1 + 10, y0);
    assert.equal(await titulos(ui), 'B,A,C');
    assert.equal(await ui.evalua(`[...document.querySelectorAll('#tabstrip .tab')].some((x) => x.style.transform || x.classList.contains('dragging'))`), false);
    await espera(250);
    const [xa, ya] = await centro(ui, 1), [xb] = await centro(ui, 0);
    await m.baja(xa, ya); await m.ve(xa, ya, xb - 10, ya); await m.sube(xb - 10, ya);
    assert.equal(await titulos(ui), 'A,B,C', 'y vuelta hacia la izquierda');
    await espera(250);
  });

  await t.test('una pestaña que se cierra a mitad de arrastre no lo rompe, y Esc cancela', async () => {
    const [x0, y0] = await centro(ui, 2);
    await ui.evalua('void createTab(null, false)'); await espera(300);
    await m.baja(x0, y0); await m.ve(x0, y0, x0 - 60, y0);
    await ui.evalua('closeTab(tabs[3].id, true)');
    assert.match(await ui.evalua(`document.querySelector('.tab.dragging')?.style.transform || ''`), /translateX\(-/);
    await ui.envia('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    assert.equal(await ui.evalua('arrastre'), null);
    await m.sube(x0 - 60, y0);
    assert.equal(await titulos(ui), 'A,B,C'); await espera(250);
  });

  await t.test('la zona de clic llega al borde de arriba y la X también', async () => {
    const [x] = await centro(ui, 0);
    await ui.clic(x - 40, 1);
    assert.equal(await ui.evalua('activeTab().title'), 'A');
    const r = await ui.evalua(`(() => { const r = document.querySelectorAll('#tabstrip .tab')[1].querySelector('.t-close').getBoundingClientRect(), p = document.getElementById('newtab-btn').getBoundingClientRect(); const q = (x, y) => document.elementFromPoint(x, y); return [q(r.left + 10, 1).closest('.t-close') !== null, q(p.left + 15, 1).closest('#newtab-btn') !== null, q(r.left - 60, 46).closest('.tab') !== null]; })()`);
    assert.deepEqual(r, [true, true, true]);
  });

  let otra;
  await t.test('despegada: tarjeta en la mano y ventana nueva al soltar, con su atrás', async () => {
    await ui.evalua('activateTab(tabs[1].id)'); await espera(300);
    const antes = await ui.evalua('window.navirisApp.historialDe(activeTab().webview.getWebContentsId()).entries.length');
    const [x0, y0] = await centro(ui, 1);
    await m.baja(x0, y0); await m.ve(x0, y0, x0 + 80, 300);
    assert.ok(await ui.evalua(`document.querySelectorAll('#tabstrip .tab')[1].classList.contains('despegada')`));
    const fantasma = await hasta(async () => (await lista()).find((x) => x.url.startsWith('data:text/html') && x.type === 'page'));
    const f = await conecta(fantasma.webSocketDebuggerUrl);
    await hasta(() => f.evalua(`document.getElementById('q').textContent === 'Suelta para abrir otra ventana' && document.getElementById('m').style.backgroundImage.startsWith('url')`));
    if (process.env.NAVIRIS_CAPTURA) await captura(f, 'tarjeta');
    f.cierra();
    await m.sube(x0 + 80, 300);
    const una = await hasta(async () => { const v = await interfaces(); return v.length === 2 && v.find((x) => /sacada=1/.test(x.url)); });
    otra = await conecta(una.webSocketDebuggerUrl);
    await hasta(() => otra.evalua(`typeof tabs !== 'undefined' && tabs.some((t) => /b\\.prueba/.test(t.url))`));
    assert.equal(await titulos(ui), 'A,C');
    await hasta(() => otra.evalua(`(() => { const t = tabs.find((x) => /b\\.prueba/.test(x.url)); return window.navirisApp.historialDe(t.webview.getWebContentsId())?.entries.length === ${antes}; })()`));
    assert.equal((await lista()).some((x) => x.type === 'page' && x.url.startsWith('data:')), false, 'la tarjeta se quita');
  });

  await t.test('de una ventana a otra: hueco en la de destino y cae en ese sitio', async () => {
    const dy = await otra.evalua('window.screenY') - await ui.evalua('window.screenY');
    assert.ok(Math.abs(dy) > 1000, 'las ventanas no se tapan');
    await hasta(async () => (await otra.evalua('tabs.length')) === 1);
    const [x0, y0] = await centro(ui, 1), [xd, yd] = await centro(otra, 0);
    await m.baja(x0, y0); await m.ve(x0, y0, x0, 260);
    await m.ve(x0, 260, xd - 40, dy + yd);
    await hasta(() => otra.evalua(`!!document.querySelector('.tab-hueco')?.nextElementSibling`));
    if (process.env.NAVIRIS_CAPTURA) { await espera(200); await captura(otra, 'hueco'); }
    await m.sube(xd - 40, dy + yd);
    await hasta(() => otra.evalua(`tabs.length === 2 && /c\\.prueba/.test(tabs[0].url) && /b\\.prueba/.test(tabs[1].url)`));
    assert.equal(await otra.evalua(`!!document.querySelector('.tab-hueco')`), false);
    assert.equal(await titulos(ui), 'A');
    otra.cierra();
  });
});

async function captura(s, nombre) {
  const { data } = await s.envia('Page.captureScreenshot', { format: 'png' });
  require('node:fs').writeFileSync(require('node:path').join(process.env.NAVIRIS_CAPTURA, nombre + '.png'), Buffer.from(data, 'base64'));
}
