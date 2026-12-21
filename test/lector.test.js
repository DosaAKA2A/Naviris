// Modo lectura: lo que llega de la página se trata como si viniera de un enemigo.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sanea, minutos, frases, textoDeBloque, construye } = require('../src/lector.js');

const largo = 'Una frase cualquiera con sus palabras. '.repeat(20);
const con = (...bloques) => ({ titulo: 'T', bloques: [{ t: 'p', h: [largo] }, ...bloques] });
const resto = (d, url = 'https://web.com/a') => sanea(d, url).bloques.slice(1);

test('solo pasan los bloques y trozos de la lista', () => {
  assert.deepEqual(resto(con({ t: 'script', h: ['alert(1)'] }, { t: 'iframe', s: 'https://x.com' }, { t: 'p', h: [{ t: 'script', h: ['a'] }, { t: 'b', h: ['b'], onclick: 'x', style: 'y' }] }, null, 7, 'hola')),
    [{ t: 'p', h: ['a', { t: 'b', h: ['b'] }] }]);
});

test('los enlaces y las imágenes, solo http(s) y sin usuario ni clave', () => {
  const mal = ['javascript:alert(1)', 'data:text/html,x', 'file:///c:/x', 'naviris://app/', 'https://u:c@web.com/', 'nada', 7, null];
  for (const u of mal) {
    assert.deepEqual(resto(con({ t: 'p', h: [{ t: 'a', h: ['x'], u }] })), [{ t: 'p', h: ['x'] }], String(u));
    assert.deepEqual(resto(con({ t: 'img', s: u })), [], String(u));
  }
  assert.deepEqual(resto(con({ t: 'p', h: [{ t: 'a', h: ['x'], u: 'https://b.com/' }, { t: 'a', h: ['nota'], u: 'https://web.com/a#n1' }] })), [{ t: 'p', h: [{ t: 'a', h: ['x'], u: 'https://b.com/' }, 'nota'] }]);
});

test('datos raros, enormes o sin fondo no lo cuelgan', () => {
  for (const d of [null, 5, {}, { bloques: 'x' }, { bloques: [] }, { bloques: [{ t: 'p', h: ['corto'] }] }]) assert.equal(sanea(d, ''), null);
  let hondo = ['fin']; for (let i = 0; i < 5000; i++) hondo = [{ t: 'b', h: hondo }];
  assert.doesNotThrow(() => sanea(con({ t: 'p', h: hondo }), ''));
  const mucho = sanea(con(...Array.from({ length: 9000 }, () => ({ t: 'p', h: ['x'.repeat(5000)] }))), '');
  assert.ok(mucho.bloques.reduce((n, b) => n + b.h.join('').length, 0) <= 2e6);
  const t = sanea({ ...con(), titulo: {}, autor: 5, idioma: '"><b', fecha: 'nunca' }, '');
  assert.deepEqual([t.titulo, t.autor, t.idioma, t.fecha], ['Sin título', '', '', '']);
});

test('minutos de lectura', () => {
  assert.equal(minutos(20), 1); assert.equal(minutos(230 * 7), 7);
  assert.equal(sanea(con(), '').palabras, 120);
});

test('la voz recibe frases enteras y nunca más de lo que aguanta', () => {
  assert.deepEqual(frases('Primera frase, bastante larga para ir sola en su turno de voz. Segunda frase, también con su tamaño suficiente para ir aparte.').length, 2);
  assert.deepEqual(frases('Sí. No. Ya.'), ['Sí. No. Ya.'], 'las muy cortas, juntas');
  const texto = 'palabra '.repeat(200).trim(), r = frases(texto);
  assert.ok(r.every((f) => f.length <= 221)); assert.equal(r.join(' '), texto);
  assert.equal(frases('x'.repeat(1000)).join(''), 'x'.repeat(1000));
  assert.deepEqual(frases('  '), []);
  assert.equal(textoDeBloque({ t: 'ul', li: [['uno'], [{ t: 'b', h: ['dos'] }]] }), 'uno. dos');
  assert.equal(textoDeBloque({ t: 'pre', x: 'código' }), '');
});

test('se construye con createElement y texto: el HTML se queda en letras y el enlace no lleva href', () => {
  const hechos = [];
  const doc = { createElement(tag) { const e = { tag, hijos: [], dataset: {}, attrs: {}, oye: {}, append(...x) { this.hijos.push(...x); }, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(t, f) { this.oye[t] = f; } }; hechos.push(e); return e; } };
  let abierto = null;
  const d = sanea(con({ t: 'p', h: ['<img src=x onerror=alert(1)>', { t: 'a', h: ['ir'], u: 'https://b.com/' }] }), '');
  const [, p] = construye(doc, d, { alEnlace: (u) => { abierto = u; } });
  assert.equal(p.hijos[0], '<img src=x onerror=alert(1)>');
  assert.ok(!hechos.some((e) => e.tag === 'img' || 'innerHTML' in e || 'href' in e || 'href' in e.attrs));
  p.hijos[1].oye.click({}); assert.equal(abierto, 'https://b.com/');
});
