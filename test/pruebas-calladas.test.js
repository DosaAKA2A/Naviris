// Ninguna prueba que abra Naviris puede salir en pantalla ni sonar.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('toda prueba que abre Naviris va en segundo plano y muda', () => {
  const dir = path.join(__dirname, 'e2e');
  let vistas = 0;
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
    const js = fs.readFileSync(path.join(dir, f), 'utf8');
    const lanza = js.split('\n').filter((l) => /spawn(Sync)?\((exe \|\| )?(ELECTRON\w*|electron|exe,|require\('electron'\))/.test(l));
    if (!lanza.length) continue;
    vistas++;
    assert.ok(js.includes("require('./callado.js')"), `${f}: falta require('./callado.js')`);
    for (const l of lanza) assert.ok(l.includes('MUDO'), `${f}: abre Naviris con sonido`);
  }
  assert.ok(vistas >= 9, `solo se han reconocido ${vistas}`);
});
