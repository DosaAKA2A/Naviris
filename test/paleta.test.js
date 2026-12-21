// La búsqueda de la paleta de comandos (Ctrl+K), sin interfaz.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { llano, prepara, busca } = require('../src/paleta.js');

const datos = [
  { tipo: 'pestana', titulo: 'YouTube', url: 'https://www.youtube.com/' },
  { tipo: 'pestana', titulo: 'Vídeo de gatos', url: 'https://videos.test/gatos' },
  { tipo: 'accion', titulo: 'Silenciar todas las pestañas', claves: 'todo mute sonido' },
  { tipo: 'accion', titulo: 'Cerrar las pestañas duplicadas', claves: 'repetidas' },
  { tipo: 'accion', titulo: 'Contraseñas' },
  { tipo: 'marcador', titulo: 'Recetas de pan', url: 'https://cocina.test/pan' },
  { tipo: 'historial', titulo: 'Panel de control', url: 'https://admin.test/' },
  { tipo: 'historial', titulo: 'YouTube', url: 'https://www.youtube.com/' }
].map(prepara);
const titulos = (q, n) => busca(datos, q, n).map((r) => r.it.titulo);

test('no importan las tildes, la eñe ni las mayúsculas', () => {
  assert.equal(titulos('video')[0], 'Vídeo de gatos');
  assert.equal(titulos('CONTRASENAS')[0], 'Contraseñas');
  assert.equal(titulos('contraseñas')[0], 'Contraseñas');
  assert.equal(llano('Ñandú ß €').length, 'Ñandú ß €'.length, 'mide lo mismo que el original');
  assert.equal(titulos('vi\u0301deo')[0], 'Vídeo de gatos', 'también con la tilde suelta');
});

test('las palabras encajan en cualquier orden y tienen que encajar todas', () => {
  assert.equal(titulos('gat vid')[0], 'Vídeo de gatos');
  assert.deepEqual(titulos('gatos cocina'), []);
});

test('letras sueltas: sí al empezar una palabra, no en cualquier sitio', () => {
  assert.equal(titulos('yt')[0], 'YouTube');
  assert.equal(titulos('cpd')[0], 'Cerrar las pestañas duplicadas');
  assert.ok(!titulos('ube').includes('Recetas de pan'));
  assert.deepEqual(titulos('zxq'), []);
});

test('se encuentra por el sitio y por otras palabras', () => {
  assert.equal(titulos('cocina')[0], 'Recetas de pan');
  assert.equal(titulos('mute')[0], 'Silenciar todas las pestañas');
  assert.deepEqual(titulos('https'), [], 'el https:// no cuenta: lo llevan todas');
});

test('una página abierta sale una vez, como pestaña', () => {
  const r = busca(datos, 'youtube');
  assert.equal(r.length, 1);
  assert.equal(r[0].it.tipo, 'pestana');
});

test('marca lo que encaja sobre el título de verdad', () => {
  const [r] = busca(datos, 'video');
  assert.deepEqual(r.marcas, [[0, 5]]);
  assert.equal(r.it.titulo.slice(...r.marcas[0]), 'Vídeo');
});

test('sin nada escrito no busca, y respeta el tope', () => {
  assert.deepEqual(busca(datos, '   '), []);
  assert.equal(busca(datos, 'a', 2).length, 2);
});

test('es instantánea con mucho historial', () => {
  const muchos = Array.from({ length: 5000 }, (_, i) => prepara({ tipo: 'historial', titulo: 'Página número ' + i + ' sobre cosas varias', url: 'https://sitio' + i + '.test/ruta/larga' }));
  const t0 = performance.now();
  busca(muchos, 'pag 4999 cosas');
  assert.ok(performance.now() - t0 < 150, 'tardó ' + (performance.now() - t0) + ' ms');
});
