// El hub escala entero (src/hub-escala.js) en la app real: tres tamaños de ventana,
// la composición no se reordena ni se corta, el texto no baja de 11 px, editar
// acierta las celdas y redimensionar no deja tareas largas.
// npm run test:e2e   (puerto CDP: NAVIRIS_E2E_PUERTO, 9405 por defecto)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { arranca, hasta, espera } = require('./naviris');

// Ventanas maximizadas: portátil 1366×768 al 125 %, al 100 % y 1920×1080.
const TAMANOS = [
  { id: '1366x768 al 125 %', w: 1093, h: 576, dsf: 1.25 },
  { id: '1366x768 al 100 %', w: 1366, h: 720, dsf: 1 },
  { id: '1920x1080', w: 1920, h: 1032, dsf: 1 }
];

const MIDE = `(() => {
  const vw = innerWidth, vh = innerHeight;
  const scr = document.querySelector('#hub .hub-scroll').getBoundingClientRect();
  const z = encuadreHub.s, paso = z * hubEscala.PASO;
  const g = document.getElementById('widget-grid').getBoundingClientRect();
  const piezas = ['#hub-dock', '.hub-actions', '.hub-corner'].map((s) => document.querySelector(s).getBoundingClientRect());
  const pisa = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  let letraMin = 99;
  const ws = [...document.querySelectorAll('#widget-grid > .widget')].map((el) => {
    const r = el.getBoundingClientRect(), card = el.firstElementChild.getBoundingClientRect();
    const w = widgets.find((x) => x.id === el.dataset.id).geo.m;
    let saleDeLaTarjeta = 0;
    el.firstElementChild.querySelectorAll('*').forEach((d) => {
      const cs = getComputedStyle(d); if (cs.display === 'none' || d.closest('.nvs-bar') || d.ownerSVGElement) return;   // lo de dentro de un svg lo recorta el propio svg
      const rd = d.getBoundingClientRect(); if (!rd.width || !rd.height) return;
      // 1,5: los dibujos de fondo (la huella, el agua) miden la tarjeta con su borde, que al encoger se redondea
      if (rd.right > card.right + 1.5 || rd.bottom > card.bottom + 1.5 || rd.left < card.left - 1.5 || rd.top < card.top - 1.5) saleDeLaTarjeta++;
      if ([...d.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) letraMin = Math.min(letraMin, parseFloat(cs.fontSize) * z);
    });
    return {
      id: el.dataset.id, geo: w,
      // celda que ocupa en pantalla, deducida de su rectángulo
      col: Math.round((r.left - g.left) / paso) + 1, row: Math.round((r.top - g.top) / paso) + 1,
      dentro: r.left >= -0.5 && r.top >= -0.5 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5 && r.bottom <= scr.bottom + 0.5 && r.top >= scr.top - 0.5,
      pisaCromo: piezas.some((p) => pisa(p, r)), saleDeLaTarjeta
    };
  });
  return { modo: encuadreHub.modo, s: z, reflujo: document.getElementById('hub').classList.contains('reflujo'), ws, letraMin };
})()`;

async function aTamano(ui, t) {
  await ui.envia('Emulation.setDeviceMetricsOverride', { width: t.w, height: t.h, deviceScaleFactor: t.dsf, mobile: false, screenWidth: t.w, screenHeight: t.h + 40 });
}
async function deFabrica(ui) {
  await ui.evalua(`['naviris.widgets', 'naviris.maqueta'].forEach((k) => localStorage.removeItem(k)); localStorage.setItem('naviris.hub.v3', 'true'); true`);
  await ui.envia('Page.reload', { ignoreCache: true });
  await espera(1000);
  await hasta(() => ui.evalua(`typeof encuadreHub !== 'undefined' && !!encuadreHub && document.querySelectorAll('#widget-grid > .widget').length >= 6`));
  await espera(2200);   // entrada escalonada del arranque
}

test('el hub escala la composición entera en tres tamaños, sin reordenar ni cortar', { timeout: 180000 }, async () => {
  const app = await arranca();
  try {
    for (const t of TAMANOS) {
      await aTamano(app.ui, t);
      await deFabrica(app.ui);
      const d = await app.ui.evalua(MIDE);
      assert.equal(d.reflujo, false, `${t.id}: se reordenó en columnas`);
      assert.equal(d.modo, 'maqueta', `${t.id}: modo ${d.modo}`);
      assert.ok(d.s >= 0.7, `${t.id}: escala ${d.s}`);
      for (const w of d.ws) {
        assert.deepEqual([w.col, w.row], [w.geo.col, w.geo.row], `${t.id}: ${w.id} no está en su celda`);
        assert.ok(w.dentro, `${t.id}: ${w.id} se sale de la vista`);
        assert.ok(!w.pisaCromo, `${t.id}: ${w.id} pisa el dock, los botones o la esquina`);
        assert.equal(w.saleDeLaTarjeta, 0, `${t.id}: a ${w.id} se le sale contenido de la tarjeta`);
      }
      assert.ok(d.letraMin >= 10.95, `${t.id}: letra de ${d.letraMin} px`);
    }
  } finally { await app.cierra(); }
});

test('editar en un portátil: la maqueta entera escalada y el ratón acierta celdas y asas', { timeout: 120000 }, async () => {
  const app = await arranca();
  try {
    await aTamano(app.ui, TAMANOS[0]);
    await deFabrica(app.ui);
    await app.ui.evalua(`document.getElementById('hub-edit').click(); true`);
    await espera(400);
    const e = await app.ui.evalua(`({ editando: document.getElementById('hub').classList.contains('editing'), modo: encuadreHub.modo, s: encuadreHub.s })`);
    assert.equal(e.editando, true);
    assert.notEqual(e.modo, 'reflujo');
    // El centro de cada widget cae en una celda suya (celdaDe con la escala)
    const malas = await app.ui.evalua(`[...document.querySelectorAll('#widget-grid > .widget')].filter((el) => {
      const r = el.getBoundingClientRect(), g = widgets.find((x) => x.id === el.dataset.id).geo.m;
      const c = celdaDe({ clientX: r.left + 4, clientY: r.top + 4 });
      return c.col !== g.col || c.row !== g.row;
    }).map((el) => el.dataset.id)`);
    assert.deepEqual(malas, []);
    // Asa de la esquina del buscador: una celda a la izquierda encoge de 3 a 2
    const asa = await app.ui.evalua(`(() => { const r = document.querySelector('.widget[data-id="wse"] .w-redim.rb').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, paso: encuadreHub.s * hubEscala.PASO }; })()`);
    const raton = (type, x, y) => app.ui.envia('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    await raton('mouseMoved', asa.x, asa.y);
    await raton('mousePressed', asa.x, asa.y);
    for (let i = 1; i <= 5; i++) await raton('mouseMoved', asa.x - asa.paso * i / 5, asa.y);
    await raton('mouseReleased', asa.x - asa.paso, asa.y);
    await espera(300);
    const geo = await app.ui.evalua(`widgets.find((x) => x.id === 'wse').geo.m`);
    assert.equal(geo.w, 2, 'el asa no movió una celda justa');
  } finally { await app.cierra(); }
});

// Lo que hay puesto: medida de fábrica (o null), widgets a la vista, cuántos se guardan y si se ve entero.
const PUESTO = `({ medida: fabrica, vista: [...document.querySelectorAll('#widget-grid > .widget')].map((e) => e.dataset.id).sort().join(' '), hay: widgets.length, modo: encuadreHub.modo, cristal: store.get('naviris.hubTransparencia', null) })`;
test('sin tocar, la de fábrica sigue a la ventana; al tocarla se queda como la dejas', { timeout: 120000 }, async () => {
  const app = await arranca(), ve = async (t) => { await aTamano(app.ui, t); await espera(900); return app.ui.evalua(PUESTO); };
  const ABRE = { w: 1280, h: 800, dsf: 1 };
  try {
    let p = await ve(ABRE);
    assert.deepEqual([p.medida, p.modo, p.vista.split(' ').length, p.cristal], ['lap', 'maqueta', 8, 40], 'recién instalado');
    p = await ve(TAMANOS[2]); assert.deepEqual([p.medida, p.modo, p.vista.split(' ').length], ['std', 'maqueta', 10], 'maximizada');
    p = await ve(ABRE); assert.deepEqual([p.medida, p.vista.split(' ').length], ['lap', 8], 'y de vuelta');
    // quitar uno en la ventana pequeña: se queda lo que había a la vista, sin que aparezcan los que no salían
    await app.ui.evalua(`els.hubEdit.click(); document.querySelector('.widget[data-id="wwl"] .w-tools .rm').click(); els.hubEdit.click(); true`);
    p = await ve(ABRE); assert.deepEqual([p.medida, p.vista, p.hay], [null, 'wau wcal wdl wmon wse wus wwx', 7], 'editada');
    p = await ve(TAMANOS[2]); assert.deepEqual([p.medida, p.vista, p.hay], [null, 'wau wcal wdl wmon wse wus wwx', 7], 'maximizada, la suya');
    await app.ui.envia('Page.reload', { ignoreCache: true }); await espera(3000);
    p = await app.ui.evalua(PUESTO); assert.deepEqual([p.medida, p.vista, p.hay], [null, 'wau wcal wdl wmon wse wus wwx', 7], 'al volver a abrir');
  } finally { await app.cierra(); }
});

test('al actualizar: quien tenía la de antes sin tocar estrena la nueva; quien compuso, ni se entera', { timeout: 120000 }, async () => {
  const app = await arranca();
  const VIEJA = [['wse', 'search', 4, 3, 3, 1], ['wck', 'clock', 7, 3, 2, 1], ['wwx', 'weather', 9, 3, 1, 1], ['wxt', 'xtrends', 4, 4, 2, 2], ['wmon', 'monitor', 6, 4, 2, 1], ['wdl', 'descargas', 8, 4, 2, 1], ['wnt', 'notes', 6, 5, 2, 1], ['wcl', 'clip', 8, 5, 2, 1]];
  const abreCon = async (lista) => {
    await app.ui.evalua(`localStorage.setItem('naviris.widgets', ${JSON.stringify(JSON.stringify(lista.map(([id, type, col, row, w, h]) => ({ id, type, col, row, w, h, geo: { m: { col, row, w, h } } }))))}); localStorage.setItem('naviris.maqueta', '{"cols":13,"filas":7}'); localStorage.setItem('naviris.hub.v3', 'true'); localStorage.removeItem('naviris.hubTransparencia'); true`);
    await app.ui.envia('Page.reload', { ignoreCache: true }); await espera(3000); return app.ui.evalua(PUESTO);
  };
  try {
    await aTamano(app.ui, TAMANOS[2]);
    let p = await abreCon(VIEJA); assert.deepEqual([p.medida, p.hay, p.cristal], ['std', 10, 40]);
    const mia = VIEJA.filter((w) => w[1] !== 'clip'); mia[1] = ['wck', 'clock', 7, 2, 2, 1];   // reloj una fila más arriba y sin portapapeles (que enseñaría lo copiado)
    p = await abreCon(mia); assert.deepEqual([p.medida, p.vista, p.hay, p.cristal], [null, 'wck wdl wmon wnt wse wwx wxt', 7, null]);
  } finally { await app.cierra(); }
});

test('equipo nuevo: al entrar con tu cuenta llega tu inicio, entero y en su sitio', { timeout: 120000 }, async () => {
  const app = await arranca();
  // compuesto en 21:9 (17 columnas): una columna pegada a la derecha y un widget con el nombre de los de fábrica
  const MIO = [['m1', 'user', 16, 2, 2, 1], ['m2', 'monitor', 16, 3, 2, 1], ['wnt', 'notes', 16, 4, 2, 2]];
  const llega = async (l, sinM) => { await app.ui.evalua(`applySyncData(${JSON.stringify({ widgets: l.map(([id, type, col, row, w, h]) => ({ id, type, geo: { [sinM ? 'std' : 'm']: { col, row, w, h } } })) })}).then(() => true)`); await espera(900); return app.ui.evalua(PUESTO); };
  try {
    await aTamano(app.ui, { w: 1280, h: 800, dsf: 1 }); await espera(900);
    let p = await llega(MIO);
    assert.deepEqual([p.medida, p.vista, p.hay], [null, 'm1 m2 wnt', 3]);
    assert.deepEqual(await app.ui.evalua(`[COLS_MAESTRA, store.get('naviris.maqueta').cols, widgets.map((w) => w.col).join(' ')]`), [17, 17, '16 16 16'], 'en sus columnas, también al volver a abrir');
    p = await llega([['x', 'clock', 2, 2, 2, 1]], true); assert.deepEqual([p.vista, p.hay], ['x', 1], 'de una versión vieja, sin posición única: no se pierde');
  } finally { await app.cierra(); }
});

test('redimensionar 20 veces no deja tareas de más de 50 ms', { timeout: 120000 }, async () => {
  const app = await arranca();
  try {
    await aTamano(app.ui, TAMANOS[2]);
    await deFabrica(app.ui);
    await app.ui.evalua(`window.__largas = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__largas.push(Math.round(e.duration)))).observe({ type: 'longtask' }); true`);
    // Control: el observador SÍ ve una tarea larga de verdad (si no, la prueba no valdría nada)
    await app.ui.evalua(`setTimeout(() => { const t0 = performance.now(); while (performance.now() - t0 < 70); }, 0); true`);
    await espera(400);
    assert.equal((await app.ui.evalua('window.__largas.splice(0).length')), 1, 'el observador de tareas largas no funciona');
    // Electron no deja cambiar la ventana por CDP (Browser.setWindowBounds no existe):
    // se cambia el viewport, que dispara lo mismo en la interfaz (resize, ResizeObserver, maquetación).
    // Del 1920 al portátil y vuelta, pasando por el reflujo (ventana estrecha)
    const anchos = [1920, 1700, 1500, 1366, 1280, 1200, 1093, 1000, 900, 1093, 1280, 1366, 1500, 1700, 1920, 1600, 1400, 1200, 1500, 1920];
    for (const w of anchos) {
      await app.ui.envia('Emulation.setDeviceMetricsOverride', { width: w, height: Math.round(w * 0.54), deviceScaleFactor: 1, mobile: false });
      await espera(60);
    }
    await espera(800);
    const largas = await app.ui.evalua('window.__largas');
    assert.deepEqual(largas, [], 'tareas largas: ' + largas.join(', ') + ' ms');
  } finally { await app.cierra(); }
});
