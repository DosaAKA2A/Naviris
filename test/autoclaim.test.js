// AutoClaim de Twitch (preload): qué reclama, cuántas veces lo avisa y qué saldo manda.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { cargaPreload } = require('./ayudas/preload-en-vm');

function boton(texto, props = {}) {
  return {
    textContent: texto, clics: 0,
    getAttribute: (k) => (k === 'aria-label' ? props.aria || null : null),
    getBoundingClientRect: () => props.rect || { width: 120, height: 30 },
    click() { this.clics++; },
    closest: () => null
  };
}
// Resumen de puntos como lo pinta Twitch hoy: el cofre aparece en el 2º hijo
function resumen(cofre) {
  return { querySelector: (s) => (s === ':scope > :nth-child(2) button' ? cofre || null : null) };
}
function twitch(dom) {
  let ahora = 1e6;
  const p = cargaPreload('https://www.twitch.tv/canal', { dom, ahora: () => ahora });
  p.avanza = (ms) => { ahora += ms; };
  p.reclamos = () => p.enviados.filter((m) => m.canal === 'naviris-twitch' && m.datos.type === 'claim').map((m) => JSON.parse(JSON.stringify(m.datos)));
  p.enciende = () => p.manejadores['naviris-autoloot']({}, { on: true, lowRes: false });
  // Entre pulsar y contarlo hay una pregunta a Twitch: corre esa espera
  p.confirma = async () => { for (let i = 0; i < 2; i++) { p.corre('timeout'); for (let j = 0; j < 4; j++) await new Promise(setImmediate); } };
  return p;
}

test('AutoClaim: pulsa el cofre una vez y avisa sin contador propio, con el saldo de puntos', async () => {
  const cofre = boton('');
  const dom = {
    '.community-points-summary': resumen(cofre),
    '[data-test-selector="copo-balance-string"]': { textContent: '1.250' }
  };
  const p = twitch(dom);
  p.enciende();
  assert.strictEqual(cofre.clics, 1);
  await p.confirma();
  assert.deepStrictEqual(p.reclamos(), [{ type: 'claim', kind: 'points', balance: 1250 }]);
  // El mismo cofre sigue ahí un momento: no se cuenta dos veces
  p.avanza(2000); p.corre('interval'); await p.confirma();
  assert.strictEqual(p.reclamos().length, 1);
  // Pasados 5 s, un cofre nuevo sí
  p.avanza(5000); p.corre('interval'); await p.confirma();
  assert.strictEqual(p.reclamos().length, 2);
  assert.ok(p.reclamos().every((r) => !('count' in r)), 'la cuenta la lleva la interfaz');
});

test('AutoClaim: el cofre también se encuentra por su icono (.claimable-bonus__icon)', () => {
  const cofre = boton('');
  const p = twitch({ '.claimable-bonus__icon': { closest: (s) => (s === 'button' ? cofre : null) } });
  p.enciende();
  assert.strictEqual(cofre.clics, 1);
});

test('AutoClaim: el saldo ya no junta los Bits con los puntos y entiende las abreviaturas', async () => {
  const casos = [['1.250', 1250], ['980', 980], ['12,3 mil', 12300], ['1.2K', 1200], ['3,4 M', 3400000], ['', null]];
  for (const [texto, esperado] of casos) {
    const p = twitch({
      '.community-points-summary': resumen(boton('')),
      '[data-test-selector="copo-balance-string"]': { textContent: texto }
    });
    p.enciende(); await p.confirma();
    assert.strictEqual(p.reclamos()[0].balance, esperado, texto);
  }
});

// Al reiniciarse la gráfica el reproductor a veces se queda en un error, y de noche nadie pulsa «recargar» (2026-12-26)
test('AutoClaim: si el reproductor se rinde lo recarga, sin insistir de más; el aviso de contenido no lo toca', () => {
  const monta = (texto, b) => {
    const caja = { querySelector: () => b, textContent: texto }, p = twitch({ '[data-a-target="player-overlay-content-gate"]': { textContent: texto, closest: () => caja, querySelector: () => null } });
    p.atascado = () => p.enviados.filter((m) => m.canal === 'naviris-twitch' && m.datos.type === 'atascado').length;
    return p;
  };
  const b = boton('Haz clic aquí para recargar el reproductor'), p = monta('El navegador no ha podido descodificar el vídeo. (Error #3000)', b);
  p.enciende(); assert.strictEqual(b.clics, 1);
  p.avanza(8000); p.corre('interval'); assert.strictEqual(b.clics, 1);     // le da tiempo
  p.avanza(8000); p.corre('interval'); assert.strictEqual(b.clics, 2);
  p.avanza(16000); p.corre('interval'); assert.strictEqual(b.clics, 3); assert.strictEqual(p.atascado(), 0);
  p.avanza(16000); p.corre('interval'); assert.strictEqual(b.clics, 3); assert.strictEqual(p.atascado(), 1);   // a la cuarta, la página
  const sin = monta('Este vídeo no está disponible. (Error #4000)', null);
  sin.enciende(); assert.strictEqual(sin.atascado(), 1);
  const ver = boton('Empezar a ver'), q = monta('Espera un momento... Juego para adultos', ver);
  q.enciende(); q.avanza(16000); q.corre('interval');
  assert.strictEqual(ver.clics, 0); assert.strictEqual(q.atascado(), 0);
});

// En la cuenta de Dosa Twitch los rechazaba todos (2026-12-26) y AutoClaim los contaba como cobrados.
test('AutoClaim: un cofre solo se cuenta cuando Twitch dice que está cobrado', async () => {
  const monta = (porCobrar) => {
    const cofre = boton(''), p = twitch({ '.community-points-summary': resumen(cofre), '[data-test-selector="copo-balance-string"]': { textContent: '12,3 mil' } });
    p.ctx.document.cookie = 'auth-token=abc123'; p.canales = [];
    p.ctx.fetch = (_url, o) => { const q = JSON.parse(o.body); if (q.variables && q.variables.c) p.canales.push(q.variables.c); return Promise.resolve({ json: () => Promise.resolve({ data: { channel: { self: { communityPoints: { balance: 12345, availableClaim: porCobrar() } } } } }) }); };
    p.rechazos = () => p.enviados.filter((m) => m.canal === 'naviris-twitch' && m.datos.type === 'rechazado').length;
    p.enciende(); assert.strictEqual(cofre.clics, 1); assert.strictEqual(p.reclamos().length, 0, 'pulsar no es cobrar');
    return p;
  };
  const bien = monta(() => null); await bien.confirma();
  assert.deepStrictEqual(bien.reclamos(), [{ type: 'claim', kind: 'points', balance: 12345 }], 'con el saldo exacto, no el abreviado');
  assert.deepStrictEqual([bien.canales, bien.rechazos()], [['canal'], 0]);
  // Tarda un poco en apuntarlo: a la segunda ya está
  let veces = 0; const lento = monta(() => (++veces < 2 ? { id: 'x' } : null)); await lento.confirma();
  assert.deepStrictEqual([lento.reclamos().length, lento.rechazos()], [1, 0]);
  const mal = monta(() => ({ id: 'x' })); await mal.confirma();
  assert.deepStrictEqual([mal.reclamos().length, mal.rechazos()], [0, 1], 'sigue sin cobrar: no se cuenta y se avisa');
});

test('AutoClaim: cada botón de drop se pulsa y se cuenta una sola vez', async () => {
  const drop = boton('Reclamar ahora');
  const otros = [boton('Claim your channel points'), boton('Reclamar', { rect: { width: 0, height: 0 } }), boton('Seguir')];
  const p = twitch({ 'button, [role="button"]': [drop, ...otros] });
  p.enciende();
  assert.strictEqual(drop.clics, 1);
  p.avanza(9000); p.corre('interval');
  p.avanza(9000); p.corre('interval');
  await p.confirma();
  assert.strictEqual(drop.clics, 1, 'el botón que tarda en irse no se vuelve a pulsar');
  assert.deepStrictEqual(p.reclamos(), [{ type: 'claim', kind: 'drop' }]);
  assert.ok(otros.every((b) => b.clics === 0), 'ni "claim your channel points", ni invisibles, ni otros');
});

test('AutoClaim: apagado no reclama nada', () => {
  const cofre = boton('');
  const p = twitch({ '.community-points-summary': resumen(cofre) });
  p.enciende();
  p.manejadores['naviris-autoloot']({}, { on: false });
  p.avanza(10000); p.corre('interval');
  assert.strictEqual(cofre.clics, 1);
});

// Con dos directos a la vez, los dos tocan la misma calidad guardada: van por turnos (Web Locks).
test('AutoClaim: para cambiar la calidad espera su turno, y si mientras tanto cambias de idea no la toca', async () => {
  const monta = (pide) => {
    const engranaje = boton('');
    const p = twitch({ video: { paused: false, videoHeight: 720, play: () => Promise.resolve() }, '[data-a-target="player-settings-button"]': engranaje });
    Object.assign(p.ctx.document, { createElement: () => ({ remove() {} }) });
    p.ctx.document.documentElement.appendChild = () => {};
    p.ctx.AbortSignal = AbortSignal;
    p.ctx.navigator.locks = { request: (nombre, _opciones, entra) => { assert.strictEqual(nombre, 'naviris-calidad'); return pide(entra); } };
    p.modo = (lowRes) => p.manejadores['naviris-autoloot']({}, { on: true, lowRes });
    return { p, engranaje };
  };
  let turno;
  const espera = (entra) => new Promise((ok) => { turno = () => { const suelto = entra(); ok(suelto); return suelto; }; });

  const a = monta(espera);
  a.p.modo(true);
  assert.strictEqual(a.engranaje.clics, 0, 'la otra pestaña aún la está cambiando');
  turno();
  assert.strictEqual(a.engranaje.clics, 1);

  const b = monta(espera);
  b.p.modo(true); b.p.modo(false);
  await turno();   // y suelta el turno enseguida, para la siguiente
  assert.strictEqual(b.engranaje.clics, 0, 'ya no está de fondo');

  const c = monta(() => Promise.reject(new Error('AbortError')));
  c.p.modo(true);
  await new Promise(setImmediate);
  assert.strictEqual(c.engranaje.clics, 1, 'si el turno no llega, sigue sin él');
});
