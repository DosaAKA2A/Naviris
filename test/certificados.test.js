// A quién se le enseña el certificado personal de Windows (src/certificados.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { leToca, opciones, hostDe } = require('../src/certificados');

test('solo a la página a la que se va o a la web en la que se está', () => {
  // Se va a la sede (el servidor llega como «servidor:puerto»).
  assert.equal(leToca({ pide: 'pasarela.clave.gob.es:443', pedida: 'https://pasarela.clave.gob.es/entrar', abierta: 'https://sede.seg-social.gob.es/' }), true);
  // Lo pide otra dirección de la misma web.
  assert.equal(leToca({ pide: 'www1.agenciatributaria.gob.es:443', pedida: 'https://sede.agenciatributaria.gob.es/x', abierta: 'https://sede.agenciatributaria.gob.es/x' }), true);
  // Un tercero metido en la página: ni publicidad, ni marcos, ni llamadas escondidas.
  assert.equal(leToca({ pide: 'rastreador.com:443', pedida: 'https://periodico.es/', abierta: 'https://periodico.es/' }), false);
  assert.equal(leToca({ pide: 'otra.gob.es:443', pedida: 'https://sede.agenciatributaria.gob.es/', abierta: 'https://sede.agenciatributaria.gob.es/' }), false);
  // Dos personas distintas en el mismo alojamiento.
  assert.equal(leToca({ pide: 'malo.github.io:443', pedida: 'https://bueno.github.io/', abierta: 'https://bueno.github.io/' }), false);
  for (const x of [{}, { pide: '' }, { pide: 'a.com:443' }, { pide: 'a.com:443', pedida: undefined, abierta: '' }, { pide: 'a.com:443', abierta: 'about:blank' }]) assert.equal(leToca(x), false, JSON.stringify(x));
  assert.equal(hostDe('Sede.Ejemplo.es:8443'), 'sede.ejemplo.es'); assert.equal(hostDe('https://a.es/x?y'), 'a.es');
});

test('lo que se enseña para elegir: nombre, quién lo dio y hasta cuándo, con los caducados al final', () => {
  const ahora = Date.UTC(2026, 11, 24), s = (a) => Date.UTC(a, 0, 1) / 1000;
  const l = opciones([{ subjectName: 'VIEJO', issuerName: 'AC X', validExpiry: s(2020) }, { subjectName: '  APELLIDO \n NOMBRE ', issuerName: 'AC FNMT Usuarios', validExpiry: s(2028) }, { subject: { organizations: ['Empresa SL'] }, issuer: { commonName: 'CA' } }, {}], ahora);
  assert.deepEqual(l.map((x) => [x.i, x.nombre, x.emisor, x.caducado]), [[1, 'APELLIDO NOMBRE', 'AC FNMT Usuarios', false], [2, 'Empresa SL', 'CA', false], [3, 'Certificado sin nombre', '', false], [0, 'VIEJO', 'AC X', true]]);
});

test('Electron no puede elegir solo: alguien atiende el aviso y siempre lo corta', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
  assert.match(main, /app\.on\('select-client-certificate', \(e, wc, servidor, lista, contesta\) => \{\s*e\.preventDefault\(\);/);
});
