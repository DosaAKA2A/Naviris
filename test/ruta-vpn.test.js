/* La ruta del inicio de la VPN: con cualquier combinación de países, nada se pisa ni se sale. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { coloca, seguidas, pisa, camara, punto, alza, baja } = require('../src/ruta-vpn');

const caja = {}; vm.createContext(caja);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/renderer/tor-mapa.js'), 'utf8') + ';globalThis.M = TOR_MAPA', caja);
const M = caja.M, C = M.centro;
// Los países por los que se sale de verdad, y desde dónde se puede estar mirando.
const SALTOS = 'nl de us at se fr no dk lu ro ch it pl fi is hu ua bg gb cz ca md hr sg id cl mx my cr pe vn tw jp au'.split(' ');
const CASAS = 'es pe mx ar us cl co de jp au nz za br'.split(' ');
let semilla = 7; const azar = (l) => l[(semilla = (semilla * 48271) % 2147483647) % l.length];

const TAMANOS = [[836, 452], [1016, 560], [1216, 692], [1500, 800], [1850, 940], [2480, 1300]];
function pantalla(W, H) {
  const chica = W < 1000 || H < 560;
  return { W, H, titulo: chica ? 122 : 150, letreros: [[112, 50], [128, 50], [138, 50], [136, 50]].map(([w, h]) => (chica ? [w - 18, h - 8] : [w, h])),
    vetos: [{ x: chica ? 32 : 60, y: chica ? 28 : 46, w: chica ? 300 : 400, h: chica ? 94 : 104 }, { x: W / 2 - Math.min(700, W - 40) / 2, y: H - 86, w: Math.min(700, W - 40), h: 56 }, { x: W - 110, y: H - 44, w: 90, h: 28 }] };
}

test('las longitudes se cortan por donde no hay nadie', () => {
  assert.deepEqual(seguidas([-70, 138]), [-70 + 360, 138]);
  assert.deepEqual(seguidas([-4, 15, 25]), [-4, 15, 25]);
  assert.deepEqual(seguidas([10]), [10]);
});

test('el centro del mapa cae donde dice la cámara', () => {
  const c = camara(1216, 692, [C.es, C.se, C.ro, C.de]);
  const [x, y] = punto(c, c.lon, baja(c.alto)); assert.ok(Math.hypot(x - c.x, y - c.y) < 1e-6, [x, y].join());
  assert.ok(c.esc > 12, 'Europa se ve de cerca');
  assert.ok(camara(1216, 692, [C.es, C.us, C.jp, C.au]).esc < 6, 'medio mundo, de lejos');
});

// «Mapa mundo deformado» (Dosa, 2026-12-28): la forma de los países dependía de por dónde pasara la ruta.
test('el mundo tiene siempre la misma forma, pase por donde pase la ruta', () => {
  for (const l of [-55, -20, 0, 35, 60, 80]) assert.ok(Math.abs(baja(alza(l)) - l) < 1e-9, String(l));
  assert.ok(Math.abs(alza(60) - 68.57) < .01 && Math.abs(alza(-60) + alza(60)) < 1e-9, 'la de Miller: ' + alza(60));
  const forma = (sitios) => { const c = camara(1216, 692, sitios), [x0, y0] = punto(c, -17, 37), [x1, y1] = punto(c, 51, -35); return (x1 - x0) / (y1 - y0); };   // África, de punta a punta
  const norte = forma([C.es, C.de, C.fi, C.jp]), sur = forma([C.br, C.au, C.nz]);
  assert.ok(Math.abs(norte - sur) < 1e-9 && norte > .85 && norte < 1, `${norte} y ${sur}`);
});

test('con 3.000 rutas al azar y seis tamaños de ventana, nada se pisa ni se sale', () => {
  const malas = { fuera: 0, juntos: 0, letrero: 0, veto: 0 }; const ej = [];
  for (let v = 0; v < 3000; v++) {
    const [W, H] = TAMANOS[v % TAMANOS.length], p = pantalla(W, H), ruta = [azar(CASAS), azar(SALTOS), azar(SALTOS), azar(SALTOS)];
    if (v % 5 === 0) ruta[2] = ruta[1]; if (v % 11 === 0) ruta[3] = ruta[1];
    const r = coloca({ ...p, sitios: ruta.map((c) => C[c]) }); let mal = '';
    for (const [x, y] of r.nodos) if (x < 20 || y < 20 || x > W - 20 || y > H - 60) { malas.fuera++; mal = 'fuera'; }
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      if (Math.hypot(r.nodos[i][0] - r.nodos[j][0], r.nodos[i][1] - r.nodos[j][1]) < 50) { malas.juntos++; mal = 'juntos'; }
      if (pisa(r.letreros[i], r.letreros[j])) { malas.letrero++; mal = 'letrero'; }
    }
    for (const l of r.letreros) { if (l.x < 0 || l.y < 0 || l.x + l.w > W || l.y + l.h > H) { malas.fuera++; mal = 'letrero fuera'; } for (const t of p.vetos) if (pisa(l, t)) { malas.veto++; mal = 'veto'; } }
    if (mal && ej.length < 6) ej.push(`${mal} ${W}x${H} ${ruta}`);
  }
  assert.deepEqual(malas, { fuera: 0, juntos: 0, letrero: 0, veto: 0 }, ej.join(' · '));
});

test('colocar una ruta es cosa de milisegundos', () => {
  const p = pantalla(1216, 692), t = process.hrtime.bigint();
  for (let i = 0; i < 100; i++) coloca({ ...p, sitios: [C.es, C.de, C.de, C.de] });
  assert.ok(Number(process.hrtime.bigint() - t) / 1e8 < 25, 'ms cada una');
});

test('el mapa tiene el dibujo y el centro de todos los países por los que se sale', () => {
  for (const c of [...SALTOS, ...CASAS]) { assert.ok(M.paises[c], c); assert.equal(C[c].length, 2, c); }
  const puntos = Object.values(M.paises).join(' ').split(' ').reduce((s, t) => s + (parseInt(t.split('-')[1] || '1', 36)), 0);
  assert.ok(puntos > 55000 && puntos < M.ancho * M.alto / 2, String(puntos));
});
