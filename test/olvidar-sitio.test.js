// Olvidar un sitio: qué se borra, y sobre todo qué NO.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { dominioDe, dominioDeUrl, esDe } = require('../src/sitio.js');
const { limpia, quitaPermisos, origenesDe, creaOlvido } = require('../src/olvidar-sitio.js');

test('el sitio de una dirección', () => {
  for (const [h, d] of [['www.web.com', 'web.com'], ['a.b.web.com', 'web.com'], ['web.com', 'web.com'], ['foro.web.co.uk', 'web.co.uk'], ['tienda.com.es', 'tienda.com.es'], ['www.abc.es', 'abc.es'], ['yo.github.io', 'yo.github.io'], ['x.yo.github.io', 'yo.github.io'],
    ['app.pages.dev', 'app.pages.dev'], ['localhost', 'localhost'], ['192.168.1.5', '192.168.1.5'], ['[::1]', '[::1]'], ['WEB.com.', 'web.com']]) assert.equal(dominioDe(h), d, h);
  assert.equal(dominioDeUrl('naviris://app/index.html'), ''); assert.equal(dominioDeUrl('file:///c:/x'), ''); assert.equal(dominioDeUrl('nada'), '');
  assert.equal(esDe('.web.com', 'web.com'), true); assert.equal(esDe('miweb.com', 'web.com'), false); assert.equal(esDe('web.com.malo.net', 'web.com'), false);
  assert.equal(esDe('otra.github.io', 'github.io'), false, 'la página de otra persona no es de github.io');
});

test('los orígenes son solo del sitio, en http y https, y con su puerto', () => {
  assert.deepEqual(origenesDe('web.com', ['https://app.web.com/a?b', 'http://web.com:8080/x', 'https://otra.com/', 'chrome://x', 'mal'], ['.id.web.com', 'miweb.com']).sort(),
    ['http://app.web.com', 'http://id.web.com', 'http://web.com', 'http://web.com:8080', 'http://www.web.com', 'https://app.web.com', 'https://id.web.com', 'https://web.com', 'https://www.web.com']);
  assert.ok(origenesDe('web.com', Array.from({ length: 5000 }, (_, i) => `https://s${i}.web.com/`)).length <= 201);
});

function sesion(cookies) {
  const s = { quitadas: [], datos: null, almacen: [] };
  s.cookies = { get: async () => cookies, remove: async (u, n) => { s.quitadas.push(u + ' ' + n); }, flushStore: async () => {} };
  s.clearData = async (o) => { s.datos = o; }; s.clearStorageData = async (o) => { s.almacen.push(o.origin); };
  return s;
}
const galletas = [{ domain: '.web.com', path: '/', name: 'a', secure: true }, { domain: 'app.web.com', path: '/x', name: 'b' }, { domain: '.miweb.com', path: '/', name: 'c' }, { domain: 'otra.com', path: '/', name: 'd' }];

test('limpia las cookies y los datos del sitio y ni una de las demás', async () => {
  const s = sesion(galletas), r = await limpia(s, 'web.com', ['https://web.com/']);
  assert.equal(r.cookies, 2); assert.deepEqual(s.quitadas, ['https://web.com/ a', 'http://app.web.com/x b']);
  assert.ok(s.datos.origins.includes('https://app.web.com')); assert.ok(s.datos.origins.every((o) => /[/.]web\.com$/.test(o) && !/miweb/.test(o)));
  assert.ok(!s.datos.dataTypes.includes('downloads'), 'las descargas no son del sitio'); assert.deepEqual(s.almacen, s.datos.origins);
});

test('los permisos del sitio se quitan y los demás se quedan', () => {
  const p = { 'https://web.com|geolocation': 'allow', 'https://a.web.com|media': 'block', 'https://otra.com|media': 'allow', 'raro': 'x' };
  assert.equal(quitaPermisos(p, 'web.com'), 2); assert.deepEqual(Object.keys(p), ['https://otra.com|media', 'raro']);
  assert.equal(quitaPermisos(undefined, 'web.com'), 0);
});

test('siempre al cerrar: se apunta por sesión, aprende subdominios y limpia solo lo suyo', async () => {
  const ajustes = { permissions: { 'https://web.com|media': 'allow' } }, sesiones = { normal: sesion(galletas), cont: sesion(galletas) }; let guardados = 0;
  const o = creaOlvido({ ajustes: () => ajustes, guarda: () => { guardados++; }, sesion: (p) => sesiones[p] || null });
  assert.equal(o.hay(), false); o.apunta('normal', 'https://web.com/'); assert.equal(await o.todos(), 0); assert.equal(guardados, 0);
  o.siempre('web.com', 'normal', true, ['https://web.com/']); o.siempre('web.com', 'normal', true); assert.equal(ajustes.olvidarAlCerrar.length, 1, 'no se repite');
  o.apunta('normal', 'https://nuevo.web.com/x'); o.apunta('cont', 'https://otro.web.com/'); o.apunta('normal', 'https://otra.com/');
  assert.ok(ajustes.olvidarAlCerrar[0].origenes.includes('https://nuevo.web.com')); assert.ok(!ajustes.olvidarAlCerrar[0].origenes.some((x) => /otr/.test(x)));
  const n = guardados; o.apunta('normal', 'https://nuevo.web.com/y'); assert.equal(guardados, n, 'lo ya sabido no se vuelve a escribir');
  o.siempre('ido.com', 'borrada', true);
  assert.equal(await o.todos(), 1, 'una sesión que ya no existe se salta');
  assert.equal(sesiones.normal.quitadas.length, 2); assert.equal(sesiones.cont.quitadas.length, 0); assert.deepEqual(ajustes.permissions, {});
  o.siempre('web.com', 'normal', false); assert.deepEqual(ajustes.olvidarAlCerrar.map((x) => x.dominio), ['ido.com']);
});
