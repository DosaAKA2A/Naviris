// Las marcas que manda Naviris en los client hints tienen que ser las de su versión de Chromium: con las de otra,
// Twitch (y cualquier antifraude) lo toma por un navegador falseado: ni campañas de drops ni cofres.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { marcasDe } = require('../src/marcas-navegador');

test('marcas: iguales que las que manda Chrome de verdad en cada versión', () => {
  // La 159, leída en el Chrome de este equipo el 2026-12-26; las otras, las conocidas de esas versiones
  const deChrome = {
    '120.0.6099.109': '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"',
    '124.0.6367.60': '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
    '131.0.6778.86': '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
    '159.0.0.0': '"Google Chrome";v="159", "Not/A)Brand";v="8", "Chromium";v="159"'
  };
  for (const [v, esperado] of Object.entries(deChrome)) assert.strictEqual(marcasDe(v).marcas, esperado, v);
});

test('marcas: la lista de la página cuenta lo mismo que la cabecera, y la completa lleva la versión entera', () => {
  const m = marcasDe('156.0.8078.75');
  assert.strictEqual(m.marcas, '"Not:A-Brand";v="8", "Chromium";v="156", "Google Chrome";v="156"');
  assert.strictEqual(m.marcasCompletas, '"Not:A-Brand";v="8.0.0.0", "Chromium";v="156.0.8078.75", "Google Chrome";v="156.0.8078.75"');
  assert.strictEqual(m.lista.map((x) => `"${x.brand}";v="${x.version}"`).join(', '), m.marcas);
  assert.strictEqual(m.listaCompleta.map((x) => x.brand).join(), m.lista.map((x) => x.brand).join());
});
