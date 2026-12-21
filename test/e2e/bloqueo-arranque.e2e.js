// e2e (app real por CDP): el bloqueador y las listas de webs peligrosas se cargan con
// la ventana ya a la vista, pero SIEMPRE antes de la primera web. Naviris se abre
// directamente con un enlace que está en la lista de phishing del perfil: tiene que salir
// el aviso y la web no puede recibir ni una petición.
// NAVIRIS_E2E_PUERTO=9432 node --test test/e2e/bloqueo-arranque.e2e.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { arranca, hasta, espera } = require('./naviris');

test('abierto con un enlace peligroso, el aviso sale sin que la web reciba nada', { timeout: 60000 }, async () => {
  let peticiones = 0;
  const srv = http.createServer((q, r) => { peticiones++; r.end('x'); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  // El gancho corre antes que main.js y deja la lista puesta en el perfil recién creado.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'naviris-gancho-')), gancho = path.join(dir, 'gancho.js');
  fs.writeFileSync(gancho, `const fs = require('fs'), path = require('path');
    const d = path.join(process.argv.find((a) => a.startsWith('--user-data-dir=')).slice(16), 'peligros');
    fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'phishing.txt'), 'peligro-prueba.localhost\\n');
    fs.writeFileSync(path.join(d, 'meta.json'), JSON.stringify({ actualizado: Date.now() }));`);
  // *.localhost es siempre este equipo: si no se cortara, la petición llegaría al servidor.
  const app = await arranca([`http://peligro-prueba.localhost:${srv.address().port}/`], ['-r', gancho]);
  try {
    await hasta(() => app.ui.evalua(`tabs.some((t) => t.fallo && t.fallo.peligro && t.fallo.peligro.tipo === 'phishing')`), 15000);
    await espera(500);
    assert.equal(peticiones, 0);
  } finally { await app.cierra(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
