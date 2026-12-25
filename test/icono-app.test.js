'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { iconoDeTema, rutaIcono, cambiaAccesos } = require('../src/icono-app');

test('cada tema tiene su icono y lo desconocido cae en el base', () => {
  assert.deepEqual(['mono', 'oscuro', 'claro', 'rojo', 'azul', 'rosanegro', 'rosa', undefined, 'constructor'].map(iconoDeTema),
    ['grabado', 'acido', 'claro', 'rojo', 'azul', 'rosanegro', 'cristal', 'grabado', 'grabado']);
});

test('los accesos directos cambian y vuelven, sin tocar los ajenos', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'naviris-icono-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const exe = path.join(dir, 'Naviris.exe'), otro = path.join(dir, 'Otro.exe');
  const links = { 'Naviris.lnk': { target: exe, icon: exe }, 'Sin.lnk': { target: exe, icon: '' }, 'Suyo.lnk': { target: exe, icon: path.join(dir, 'mio.ico') }, 'Otro.lnk': { target: otro, icon: otro } };
  for (const n of Object.keys(links)) fs.writeFileSync(path.join(dir, n), '');
  const shell = {
    readShortcutLink: (p) => ({ ...links[path.basename(p)] }),
    writeShortcutLink: (p, modo, d) => { assert.equal(modo, 'update'); Object.assign(links[path.basename(p)], d); return true; }
  };
  const pon = (tema) => cambiaAccesos({ shell, carpetas: [dir, path.join(dir, 'no-existe')], exe, tema, datos: dir }).map((p) => path.basename(p)).sort();
  const rojo = rutaIcono('rojo', dir);
  assert.deepEqual(pon('rojo'), ['Naviris.lnk', 'Sin.lnk']);
  assert.equal(links['Naviris.lnk'].icon, rojo);
  assert.ok(fs.statSync(rojo).size > 1000);
  assert.deepEqual(pon('rojo'), []);
  assert.deepEqual(pon('mono'), ['Naviris.lnk', 'Sin.lnk']);
  assert.equal(links['Naviris.lnk'].icon, exe);
  assert.equal(links['Suyo.lnk'].icon, path.join(dir, 'mio.ico'));
  assert.equal(links['Otro.lnk'].icon, otro);
});
