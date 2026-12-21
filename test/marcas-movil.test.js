// Los logos de los accesos son los mismos en el ordenador y en el móvil:
// la app de Android lleva una copia de src/brands.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const lee = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('la copia de los logos que lleva Android está al día', () => {
  assert.equal(lee('mobile/app/src/main/assets/marcas.js'), lee('src/brands.js'), 'cópialo: cp src/brands.js mobile/app/src/main/assets/marcas.js');
});
