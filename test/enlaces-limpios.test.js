// Quitar los parámetros de rastreo de una dirección sin romper lo demás.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { limpia, creaLimpiador, PAUSA } = require('../src/enlaces-limpios.js');
const igual = (u) => assert.equal(limpia(u), u);

test('quita lo que rastrea en cualquier web y deja el resto tal cual', () => {
  assert.equal(limpia('https://tienda.test/p?id=7&utm_source=x&utm_medium=y&color=azul'), 'https://tienda.test/p?id=7&color=azul');
  assert.equal(limpia('https://a.test/?fbclid=abc'), 'https://a.test/');
  assert.equal(limpia('https://a.test/?gclid=1&igshid=2&mc_eid=3#seccion'), 'https://a.test/#seccion');
  // Nada se recodifica: ni espacios, ni mayúsculas del %, ni repetidos, ni vacíos.
  assert.equal(limpia('https://a.test/b?q=ca%c3%b1a+y%20sal&x&utm_id=1&x=&q=2'), 'https://a.test/b?q=ca%c3%b1a+y%20sal&x&x=&q=2');
});

test('las reglas de cada sitio solo valen en su sitio', () => {
  assert.equal(limpia('https://youtu.be/dQw4?si=XyZ&t=43'), 'https://youtu.be/dQw4?t=43');
  assert.equal(limpia('https://www.youtube.com/watch?v=abc&si=q&list=PL1'), 'https://www.youtube.com/watch?v=abc&list=PL1');
  assert.equal(limpia('https://open.spotify.com/track/1?si=9'), 'https://open.spotify.com/track/1');
  assert.equal(limpia('https://x.com/a/status/1?s=20&t=zz'), 'https://x.com/a/status/1');
  assert.equal(limpia('https://www.amazon.es/dp/B0?pd_rd_w=1&th=1&pf_rd_p=2'), 'https://www.amazon.es/dp/B0?th=1');
  igual('https://otra.test/?si=1&t=5&s=2&trk=3');
  igual('https://noyoutube.com/?si=1');
  igual('https://x.com/search?q=gatos&s=1&t=2');
});

test('no toca inicios de sesión, pagos, bajas ni enlaces firmados', () => {
  igual('https://accounts.google.com/signin?utm_source=x&continue=y');
  igual('https://www.paypal.com/pay?utm_source=x');
  igual('https://web.test/oauth/authorize?client_id=1&utm_source=x');
  igual('https://web.test/auth/callback?utm_source=x');
  igual('https://correo.test/unsubscribe?mc_eid=1');
  igual('https://cubo.s3.test/f.zip?X-Amz-Signature=abc&utm_source=x');
  igual('https://web.test/entrar?token=abc&utm_source=x');
  igual('https://web.test/vuelta?code=1&state=2&utm_source=x');
});

test('lo que no es una dirección web o no lleva nada sale igual', () => {
  for (const u of ['', 'hola?utm_source=1', 'about:blank', 'file:///C:/a.html?utm_source=1', 'https://a.test/', 'https://a.test/?', 'https://a.test/#?utm_source=1', 'https://a.test/?url=https%3A%2F%2Fb.test%3Futm_source%3D1']) igual(u);
});

test('si la web vuelve a poner el parámetro no se entra en bucle', () => {
  const nav = creaLimpiador();
  assert.equal(nav(1, 'https://a.test/?utm_source=1', 1000), 'https://a.test/');
  assert.equal(nav(1, 'https://a.test/?utm_source=1', 1200), null, 'la segunda se deja pasar');
  assert.equal(nav(2, 'https://a.test/?utm_source=1', 1200), 'https://a.test/', 'otra pestaña es otra cuenta');
  assert.equal(nav(1, 'https://a.test/?utm_source=1', 1001 + PAUSA), 'https://a.test/');
  assert.equal(nav(1, 'https://a.test/limpia', 0), null);
});
