/* El aviso de «esta web no deja entrar por la VPN». */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { mira, creaVigia } = require('../src/tor/bloqueo');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const pagina = (statusCode, url = 'https://a.com/', responseHeaders = {}) => ({ resourceType: 'mainFrame', statusCode, url, responseHeaders });

test('qué se toma por un bloqueo', () => {
  for (const c of [403, 429, 451]) assert.equal(mira(c, {}), 'no');
  for (const c of [200, 204, 301, 401, 404, 405, 500, 503]) assert.equal(mira(c, {}), null, String(c));
  assert.equal(mira(403, { 'CF-Mitigated': ['challenge'] }), 'reto');
});

test('avisa de la página, no de lo que lleva dentro', () => {
  const v = [], g = creaVigia({ avisa: (p, u) => v.push([p, u]) });
  g.respuesta('p1', { ...pagina(403), resourceType: 'image' });
  g.respuesta('p1', { ...pagina(403), resourceType: 'subFrame' });
  g.respuesta('p1', pagina(200));
  assert.deepEqual(v, []);
  g.respuesta('p1', pagina(403));
  assert.deepEqual(v, [['p1', 'https://a.com/']]);
});

test('la comprobación de «no eres un robot» solo avisa si no pasa', async () => {
  const v = [], g = creaVigia({ avisa: (p) => v.push(p), plazo: 40 }), reto = { 'cf-mitigated': ['challenge'] };
  g.respuesta('pasa', pagina(403, 'https://a.com/', reto)); g.respuesta('se queda', pagina(403, 'https://b.com/', reto)); g.respuesta('se cierra', pagina(403, 'https://c.com/', reto));
  await espera(10); g.respuesta('pasa', pagina(200)); g.olvida('se cierra');
  await espera(70); assert.deepEqual(v, ['se queda']);
});
