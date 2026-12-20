'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ventanaEn, sitioNueva, pagina } = require('../src/fantasma-pestana.js');
const { origenSeguro, FUNCIONES } = require('../src/marcos-pago.js');

const ven = (x, y, w, h) => ({ isDestroyed: () => false, isVisible: () => true, isMinimized: () => false, getBounds: () => ({ x, y, width: w, height: h }) });

test('la ventana bajo el puntero, y ninguna fuera', () => {
  const a = ven(0, 0, 500, 400), b = ven(600, 0, 500, 400);
  assert.equal(ventanaEn([a, b], 700, 50), b);
  assert.equal(ventanaEn([a, b], 550, 50) || null, null);
});
test('la ventana nueva no se sale de la pantalla', () => {
  const area = { x: 0, y: 0, width: 1920, height: 1040 };
  for (const [x, y] of [[1915, 1035], [2, 2], [900, 500]]) {
    const s = sitioNueva({ x, y, ancho: 1200, alto: 800, area });
    assert.ok(s.x >= 0 && s.y >= 0 && s.x + 1200 <= 1920 && s.y + 800 <= 1040, JSON.stringify(s));
  }
});
test('el título de la tarjeta no puede meter HTML', () => {
  assert.doesNotMatch(decodeURIComponent(pagina({ titulo: '<img src=x onerror=alert(1)>' })), /<img src=x/);
});
test('los marcos de pago: solo https, o el propio equipo', () => {
  assert.equal(origenSeguro('https://js.stripe.com/v3/x'), 'https://js.stripe.com');
  assert.equal(origenSeguro('http://pago.test/'), null);
  assert.equal(origenSeguro('about:blank'), null);
  assert.match(FUNCIONES, /function rellenaTarjeta/);
  assert.doesNotMatch(FUNCIONES, /ipcRenderer|require\(/);
});
