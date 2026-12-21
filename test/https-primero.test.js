// HTTPS primero: cuándo se intenta, qué se recuerda y que no dé vueltas.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { creaHttpsPrimero, creaPregunta, seIntenta, RATO } = require('../src/https-primero.js');

function monta(respuesta) {
  const preguntas = [], avisos = [];
  const h = creaHttpsPrimero({ pregunta: async (u) => { preguntas.push(u); return typeof respuesta === 'function' ? respuesta(u) : respuesta; }, avisa: (p, host) => avisos.push(p + ' ' + host) });
  return { ...h, preguntas, avisos };
}

test('qué se intenta: webs de fuera sí; equipo, red local, IP y puertos no', () => {
  for (const u of ['http://web.com/', 'http://www.web.co.uk/a?b=1', 'http://web.com:80/']) assert.equal(seIntenta(u), true, u);
  for (const u of ['https://web.com/', 'http://localhost/', 'http://app.localhost/', 'http://127.0.0.1/', 'http://192.168.1.1/', 'http://10.0.0.2/', 'http://8.8.8.8/', 'http://[::1]/',
    'http://impresora.local/', 'http://nas.lan/', 'http://router/', 'http://web.com:8080/', 'http://u:c@web.com/', 'ftp://web.com/', 'nada']) assert.equal(seIntenta(u), false, u);
});

test('si contesta por https se va por https y no se vuelve a preguntar en un rato', async () => {
  const h = monta('bien');
  assert.equal(await h.sube('http://web.com/a?b=1#c', { ahora: 0 }), 'https://web.com/a?b=1#c');
  assert.equal(h.sube('http://web.com/otra', { ahora: 1 }), 'https://web.com/otra', 'ya sabido: al momento');
  assert.equal(h.preguntas.length, 1);
  await h.sube('http://web.com/mas', { ahora: RATO + 1 });
  assert.equal(h.preguntas.length, 2);
  assert.deepEqual(h.avisos, []);
});

test('si falla se sigue por http, se avisa una vez y se recuerda', async () => {
  const h = monta('mal');
  assert.equal(await h.sube('http://vieja.com/', { pestana: 5 }), null);
  assert.equal(h.sube('http://vieja.com/otra', { pestana: 5 }), null);
  assert.equal(h.sube('http://vieja.com/', { ahora: Date.now() + RATO * 50 }), null, 'hasta cerrar Naviris');
  assert.equal(h.preguntas.length, 1);
  assert.deepEqual(h.avisos, ['5 vieja.com']);
});

test('sin red o con un 404 no se avisa ni se recuerda', async () => {
  for (const r of ['sin-red', 'no-esta']) {
    const h = monta(r);
    assert.equal(await h.sube('http://web.com/a'), null);
    assert.equal(await h.sube('http://web.com/b'), null);
    assert.equal(h.preguntas.length, 2, r);
    assert.deepEqual(h.avisos, [], r);
  }
});

test('una web que baja de https a http se deja en http, sin aviso ni bucle', async () => {
  const h = monta('bien');
  assert.equal(await h.sube('http://baja.com/'), 'https://baja.com/');
  assert.equal(h.sube('http://baja.com/', { salto: { de: 'https://baja.com/', a: 'http://baja.com/' } }), null);
  assert.equal(h.sube('http://baja.com/otra'), null);
  assert.deepEqual(h.avisos, []);
  const d = monta('baja');
  assert.equal(await d.sube('http://baja.com/'), null);
  assert.deepEqual(d.avisos, []);
});

test('si la página vuelve a http con JavaScript, a la tercera se la deja', async () => {
  const h = monta('bien');
  assert.ok(await h.sube('http://terca.com/', { pestana: 1, ahora: 0 }));
  assert.ok(h.sube('http://terca.com/', { pestana: 1, ahora: 500 }));
  assert.equal(h.sube('http://terca.com/', { pestana: 1, ahora: 1000 }), null);
  assert.equal(h.sube('http://terca.com/', { pestana: 2, ahora: 1100 }), null);
});

test('dos pestañas a la vez preguntan una sola vez, y si la pregunta revienta se va por http', async () => {
  const h = monta('bien');
  await Promise.all([h.sube('http://web.com/a', { pestana: 1 }), h.sube('http://web.com/b', { pestana: 2 })]);
  assert.equal(h.preguntas.length, 1);
  const r = monta(() => { throw new Error('x'); });
  assert.equal(await r.sube('http://web.com/'), null);
});

test('la pregunta entiende las respuestas, los errores y el tiempo', async () => {
  const { EventEmitter } = require('node:events');
  const con = (haz) => { const q = creaPregunta({ request: (o) => { assert.equal(o.method, 'HEAD'); assert.equal(o.credentials, 'omit'); const r = new EventEmitter(); r.abort = () => {}; r.end = () => setImmediate(() => haz(r)); return r; } }, 40); return q({}, 'https://web.com/'); };
  assert.equal(await con((r) => r.emit('response', { statusCode: 200 })), 'bien');
  assert.equal(await con((r) => r.emit('response', { statusCode: 405 })), 'bien');
  assert.equal(await con((r) => r.emit('response', { statusCode: 503 })), 'mal');
  assert.equal(await con((r) => r.emit('response', { statusCode: 404 })), 'no-esta');
  assert.equal(await con((r) => r.emit('redirect', 301, 'GET', 'http://web.com/')), 'baja');
  assert.equal(await con((r) => r.emit('redirect', 301, 'GET', 'https://www.web.com/')), 'bien');
  assert.equal(await con((r) => r.emit('error', new Error('net::ERR_CERT_AUTHORITY_INVALID'))), 'mal');
  assert.equal(await con((r) => r.emit('error', new Error('net::ERR_NAME_NOT_RESOLVED'))), 'sin-red');
  assert.equal(await con(() => {}), 'mal', 'si no contesta a tiempo');
});
