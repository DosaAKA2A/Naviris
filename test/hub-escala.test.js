// Cuentas de escala y celdas del hub (src/hub-escala.js): sin DOM ni Electron.
// npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const he = require('../src/hub-escala');

// Hub medido en la app (px CSS) para varias ventanas maximizadas; inf = dock y
// botones de abajo, esquina = pastillas de arriba a la derecha.
const HUB = {
  '1366x768@125': { ancho: 1023, alto: 479, inf: 90 },
  '1280x720@100': { ancho: 1210, alto: 575, inf: 90 },
  '1920x1080@100': { ancho: 1850, alto: 920, inf: 116 },
  '2560x1440@100': { ancho: 2490, alto: 1280, inf: 116 }
};
const ESQUINA = { ancho: 146, alto: 70 };
const BLOQUE = { c0: 4, c1: 9, r0: 3, r1: 5 };           // bloque 6×3 en 13×7 (la de fábrica hasta la 3.0.2-dev.13)
const CARGADA = { c0: 1, c1: 13, r0: 2, r1: 6 };         // casi toda la maqueta
const COLUMNA = { c0: 16, c1: 17, r0: 2, r1: 7 };        // la de Dosa: 2×6 a la derecha de 17
const encuadre = (t, caja, extra = {}) => he.encuadre({
  hub: { ancho: HUB[t].ancho, alto: HUB[t].alto }, inf: HUB[t].inf, esquina: ESQUINA,
  cols: extra.cols || 13, filas: 7, caja, ...extra
});
// Rectángulo en pantalla (desde la esquina del hub) de las celdas ocupadas
const ocupado = (m, c) => ({
  izq: m.x + m.s * he.PASO * (c.c0 - 1), der: m.x + m.s * (he.PASO * c.c1 - he.GAP),
  sup: m.y + m.s * he.PASO * (c.r0 - 1), inf: m.y + m.s * (he.PASO * c.r1 - he.GAP)
});

test('cajaOcupada: rectángulo mínimo que contiene todos los widgets', () => {
  assert.deepEqual(he.cajaOcupada([{ col: 4, row: 3, w: 3, h: 1 }, { col: 7, row: 4, w: 3, h: 2 }]), { c0: 4, c1: 9, r0: 3, r1: 5 });
  assert.equal(he.cajaOcupada([]), null);
  assert.equal(he.cajaOcupada([null, { col: 1, row: 1, w: 0, h: 1 }]), null);
});

test('tam y celdas: 13 celdas de 150 con hueco de 12 miden 2094', () => {
  assert.equal(he.tam(13), 13 * 150 + 12 * 12);
  assert.equal(he.tam(1), 150);
});

test('portátil 1366×768 al 125 %: un bloque de 6×3 se ve ENTERO, sin reflujo ni scroll', () => {
  const m = encuadre('1366x768@125', BLOQUE);
  assert.equal(m.modo, 'maqueta');
  assert.ok(m.s >= he.SUELO && m.s < 1, 'escala ' + m.s);
  const o = ocupado(m, BLOQUE), h = HUB['1366x768@125'];
  assert.ok(o.izq >= 0 && o.der <= h.ancho, 'cabe a lo ancho');
  assert.ok(o.sup >= 0 && o.inf <= h.alto - h.inf + 0.01, 'no pisa el dock');
});

test('1920×1080: un bloque de 6×3, a su tamaño de diseño (no gigante) y con la maqueta centrada', () => {
  const m = encuadre('1920x1080@100', BLOQUE);
  assert.equal(m.modo, 'maqueta');
  assert.equal(m.s, 1);
  // Centrada la MAQUETA (13 columnas), no el bloque: este va media columna a la
  // izquierda del centro, como en la pantalla grande.
  assert.ok(Math.abs(m.x - (HUB['1920x1080@100'].ancho - he.tam(13)) / 2) < 1e-9);
});

test('2560×1440: si la maqueta entera cabe más grande, crece con la pantalla', () => {
  const m = encuadre('2560x1440@100', BLOQUE);
  assert.ok(m.s > 1, 'escala ' + m.s);
  assert.equal(m.s, Math.min((2490 * 0.94) / he.tam(13), (1280 - 16 - 116) / he.tam(7)));
});

test('la composición no se reordena: misma distancia entre widgets a cualquier escala', () => {
  for (const t of Object.keys(HUB)) {
    const m = encuadre(t, BLOQUE);
    if (m.modo === 'reflujo') continue;
    const a = ocupado(m, { c0: 4, c1: 6, r0: 3, r1: 3 }), b = ocupado(m, { c0: 7, c1: 8, r0: 3, r1: 3 });
    assert.ok(Math.abs((b.izq - a.izq) - m.s * he.PASO * 3) < 1e-6, t);
  }
});

test('composición pegada a un lado (la de Dosa): se desplaza lo justo para no salirse', () => {
  const m = encuadre('1920x1080@100', COLUMNA, { cols: 17 });
  assert.equal(m.modo, 'maqueta');
  const o = ocupado(m, COLUMNA), h = HUB['1920x1080@100'];
  assert.ok(o.der <= h.ancho * 0.97 + 0.01, 'no se sale por la derecha');
  assert.ok(o.der > h.ancho * 0.9, 'sigue pegada a la derecha');
  assert.ok(o.sup >= ESQUINA.alto + 8 - 0.01, 'deja sitio a la esquina de arriba');
});

test('por debajo del suelo: scroll si cabe a lo ancho, reflujo si no', () => {
  const col = encuadre('1366x768@125', COLUMNA, { cols: 17 });
  assert.equal(col.modo, 'scroll');
  assert.equal(col.s, he.SUELO);
  assert.ok(col.alto > HUB['1366x768@125'].alto, 'el contenido pide scroll');
  const cargada = encuadre('1366x768@125', CARGADA);
  assert.equal(cargada.modo, 'reflujo');
  // el reflujo va a la escala del suelo (no a 1): misma densidad, más columnas
  assert.equal(cargada.s, he.SUELO);
  assert.equal(cargada.cols, Math.floor((1023 * 0.94 / he.SUELO + he.GAP) / he.PASO));
  assert.ok(cargada.cols * he.PASO * he.SUELO - he.GAP * he.SUELO <= 1023 * 0.94, 'las columnas caben');
});

test('reflujo muy estrecho: dos columnas encogidas, nunca menos', () => {
  const m = he.encuadre({ hub: { ancho: 200, alto: 500 }, cols: 13, filas: 7, caja: CARGADA, inf: 90 });
  assert.equal(m.modo, 'reflujo');
  assert.equal(m.cols, 2);
  assert.ok(m.s < he.SUELO && m.s >= 0.45);
});

test('editando: la maqueta ENTERA a lo ancho, a cualquier escala', () => {
  const m = encuadre('1366x768@125', BLOQUE, { edicion: true });
  const ancho = 1023 * 0.94;
  assert.ok(Math.abs(m.s - Math.min(ancho / he.tam(13), Math.max((479 - 16 - 90) / he.tam(7), he.SUELO_EDICION))) < 1e-9);
  const o = ocupado(m, { c0: 1, c1: 13, r0: 1, r1: 7 });
  assert.ok(o.izq >= 1023 * 0.03 - 0.01 && o.der <= 1023 * 0.97 + 0.01);
  assert.notEqual(m.modo, 'reflujo');
});

test('celdaEn y celdasDe: el ratón en px de pantalla con la rejilla escalada', () => {
  const s = 0.7, origen = { left: 100, top: 50 };
  // centro de la celda (3, 2)
  const x = 100 + s * (2 * he.PASO + 75), y = 50 + s * (1 * he.PASO + 75);
  assert.deepEqual(he.celdaEn(x, y, origen, s), { col: 3, row: 2 });
  assert.deepEqual(he.celdaEn(0, 0, origen, s), { col: 1, row: 1 });
  assert.equal(he.celdasDe(s * he.PASO * 2, s), 2);
  assert.equal(he.celdasDe(s * he.PASO * 0.4, s), 0);
  assert.equal(he.celdasDe(-s * he.PASO, s), -1);
});

/* ===== la composición de fábrica: una idea en cuatro medidas ===== */
// Hueco medido en la app: [ancho, alto, lo que ocupa abajo el dock, medida que toca]
const VENTANAS = {
  'la de 1280×800 con la que abre': [1216, 692, 174, 'lap'],
  '1366×768 al 125 %': [1029, 474, 90, 'mini'],
  '1366×768 al 100 %': [1302, 628, 90, 'lap'],
  '1920×1080 al 125 %': [1472, 708, 174, 'lap'],
  '1920×1080': [1856, 924, 116, 'std'],
  '2560×1440': [2496, 1284, 116, 'std'],
  '3440×1440': [3376, 1284, 116, 'uw'],
  '2560×1080': [2496, 924, 116, 'uw'],
  'media pantalla de 3440×1440': [1656, 1284, 116, 'std'],
  '1440×2560 en vertical': [1376, 2404, 116, 'lap']
};
const maquetaDe = (k) => he.deFabrica(k).filter((w) => w.geo.m).map((w) => ({ id: w.id, ...w.geo.m }));
test('de fábrica: en cada ventana, la medida más completa que se lee entera', () => {
  for (const [nombre, [ancho, alto, inf, toca]] of Object.entries(VENTANAS)) {
    const hueco = { hub: { ancho, alto }, inf, esquina: inf === 90 ? { ancho: 80, alto: 37 } : { ancho: 84, alto: 41 } };   // en ventanas bajas, todo más junto
    assert.equal(he.medidaDeFabrica(hueco), toca, nombre);
    const caja = he.cajaOcupada(maquetaDe(toca)), m = he.encuadre({ ...hueco, cols: he.COLS[toca], filas: he.FILAS, caja });
    assert.equal(m.modo, 'maqueta', nombre); assert.ok(m.s >= he.SUELO, `${nombre}: escala ${m.s}`);
    const o = ocupado(m, caja);
    assert.ok(Math.abs(o.izq - (ancho - o.der)) < 0.01, `${nombre}: mismo margen a los dos lados`);
    assert.ok(o.sup >= 0 && o.inf <= alto - inf + 0.01, `${nombre}: ni se corta ni pisa el dock`);
  }
});
test('de fábrica: nada se pisa, todo cae en la rejilla y el buscador va en el eje', () => {
  for (const k of he.MEDIDAS) {
    const l = maquetaDe(k), vistas = new Set();
    for (const w of l) for (let c = w.col; c < w.col + w.w; c++) for (let r = w.row; r < w.row + w.h; r++) {
      assert.ok(c >= 1 && c <= he.COLS[k] && r >= 1 && r <= he.FILAS, `${k}: ${w.id} se sale`);
      assert.ok(!vistas.has(c + ':' + r), `${k}: ${w.id} pisa a otro`); vistas.add(c + ':' + r);
    }
    const b = l.find((w) => w.id === 'wse'), caja = he.cajaOcupada(l);
    assert.equal(b.col + (b.w - 1) / 2, (he.COLS[k] + 1) / 2, `${k}: buscador centrado`);
    assert.equal(caja.c0 - 1, he.COLS[k] - caja.c1, `${k}: columnas simétricas`);
    assert.ok(!l.some((w) => w.type === 'clip'), 'el portapapeles enseñaría lo último copiado');
  }
});
test('de fábrica: se reconoce sin tocar en cualquier medida y deja de serlo al primer cambio', () => {
  for (const k of he.MEDIDAS) {
    assert.equal(he.huellaDeFabrica(JSON.parse(JSON.stringify(he.deFabrica(k)))), k);
    const toca = (fn) => { const l = he.deFabrica(k); fn(l); return he.huellaDeFabrica(l); };
    assert.equal(toca((l) => { l[1].forma = 'liquido'; }), k, 'cambiar la forma no es componer');
    assert.equal(toca((l) => { l[1].geo.m.col++; }), null, 'mover');
    assert.equal(toca((l) => { l[0].geo.m.w--; }), null, 'estirar');
    assert.equal(toca((l) => { l.pop(); }), null, 'quitar');
    assert.equal(toca((l) => { l.push({ id: 'w101', type: 'clock', geo: { m: { col: 6, row: 5, w: 2, h: 1 } } }); }), null, 'añadir');
  }
  for (const l of [null, [], [null]]) assert.equal(he.huellaDeFabrica(l), null);
});
test('la de fábrica de antes se reconoce solo si nadie la tocó', () => {
  const vieja = (dx) => Object.entries({ wse: [4, 3, 3, 1], wck: [7, 3, 2, 1], wwx: [9, 3, 1, 1], wxt: [4, 4, 2, 2], wmon: [6, 4, 2, 1], wdl: [8, 4, 2, 1], wnt: [6, 5, 2, 1], wcl: [8, 5, 2, 1] })
    .map(([id, [col, row, w, h]]) => ({ id, geo: { m: { col: col + dx, row, w, h } } }));
  assert.ok(he.eraDeFabrica(vieja(0))); assert.ok(he.eraDeFabrica(vieja(2)), 'en 21:9');
  const toca = (fn) => { const l = vieja(0); fn(l); return he.eraDeFabrica(l); };
  assert.equal(toca((l) => { l[3].geo.m.row++; }), false, 'movida');
  assert.equal(toca((l) => { l[4].forma = 'marcas'; }), false, 'con otra forma');
  assert.equal(toca((l) => { l.pop(); }), false, 'sin un widget');
  assert.equal(he.eraDeFabrica(he.deFabrica('std')), false, 'la de ahora no es la de antes');
  assert.equal(he.eraDeFabrica(null), false);
});

/* ===== juntar las calles vacías antes de reordenar ===== */
// Una composición real de 21:9: dos columnas a los lados y el buscador con el reloj abajo en el centro.
const ANCHA = [[1, 1, 2, 1], [16, 2, 2, 1], [15, 5, 2, 2], [17, 5, 1, 1], [1, 7, 2, 1], [8, 7, 3, 1], [11, 7, 2, 1], [16, 7, 2, 1]].map(([col, row, w, h]) => ({ col, row, w, h }));
const junto = (ancho, alto, inf = 116, lista = ANCHA) => he.encuadreJunto({ hub: { ancho, alto }, inf, esquina: { ancho: 84, alto: 41 }, cols: 17, filas: 7, lista });
test('una composición de 21:9 no se reordena en 1080p, media pantalla, portátil ni en vertical', () => {
  for (const [ancho, alto, inf] of [[3376, 1284, 116], [1856, 924, 116], [1656, 1284, 116], [1302, 628, 90], [1016, 1764, 174]]) {
    const m = junto(ancho, alto, inf), donde = `${ancho}×${alto}`;
    assert.equal(m.modo, 'maqueta', donde); assert.ok(m.s >= 0.55, `${donde}: escala ${m.s}`);
    const p = ANCHA.map((g) => ({ ...g, col: he.enJunta(g.col, m.quitadas.col), row: he.enJunta(g.row, m.quitadas.row) }));
    const celdas = p.flatMap((g) => Array.from({ length: g.w * g.h }, (_, i) => (g.col + i % g.w) + ':' + (g.row + Math.floor(i / g.w))));
    assert.equal(new Set(celdas).size, celdas.length, `${donde}: dos widgets se pisan`);
    p.forEach((a, i) => p.forEach((b, j) => {
      assert.equal(Math.sign(a.col - b.col), Math.sign(ANCHA[i].col - ANCHA[j].col), `${donde}: cambia el orden a lo ancho`);
      assert.equal(Math.sign(a.row - b.row), Math.sign(ANCHA[i].row - ANCHA[j].row), `${donde}: cambia el orden a lo alto`);
    }));
    const o = ocupado(m, m.caja);
    assert.ok(o.izq >= 0 && o.der <= ancho && o.sup >= 0 && o.inf <= alto - inf + 0.01, `${donde}: se sale`);
  }
});
test('si cabe no se junta nada; editando tampoco; y sin huecos que juntar, reflujo como siempre', () => {
  assert.deepEqual(junto(3376, 1284).quitadas, { col: [], row: [] });
  const ed = he.encuadreJunto({ hub: { ancho: 1856, alto: 924 }, cols: 17, filas: 7, lista: ANCHA, edicion: true });
  assert.deepEqual(ed.quitadas, { col: [], row: [] });
  const llena = Array.from({ length: 17 }, (_, i) => ({ col: i + 1, row: 1, w: 1, h: 1 }));
  assert.equal(junto(1302, 628, 90, llena).modo, 'reflujo');
  assert.deepEqual(junto(1302, 628, 90, llena).quitadas, { col: [], row: [] });
});
