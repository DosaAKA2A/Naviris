// Accesos del hub: las webs sin marca van con la silueta de su icono, sin fondo ni márgenes.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { arranca } = require('./naviris.js');

test('silueta de los iconos de webs sin marca', { timeout: 90000 }, async (t) => {
  const n = await arranca(); t.after(() => n.cierra());
  // Un icono de 64 px: `fondo` (o nada) y un cuadro de 20 px en el centro. Devuelve el
  // ancho de la silueta y su opacidad en el centro y en la esquina, o '' si no hay.
  const mira = (fondo, dibujo) => n.ui.evalua(`(async () => {
    const carga = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    if (${JSON.stringify(fondo)}) { x.fillStyle = ${JSON.stringify(fondo)}; x.fillRect(0, 0, 64, 64); }
    if (${JSON.stringify(dibujo)}) { x.fillStyle = ${JSON.stringify(dibujo)}; x.fillRect(22, 22, 20, 20); }
    const s = siluetaIcono(await carga(c.toDataURL())); if (!s) return '';
    const im = await carga(s); const d = document.createElement('canvas'); d.width = im.width; d.height = im.height;
    const y = d.getContext('2d'); y.drawImage(im, 0, 0);
    return [im.width, y.getImageData(im.width >> 1, im.height >> 1, 1, 1).data[3]];
  })()`);
  for (const [fondo, dibujo] of [['#ffffff', '#000000'], ['#000000', '#ffffff'], ['#e50914', '#ffffff'], ['', '#101010'], ['', '#3478f6']]) {
    const [ancho, centro] = await mira(fondo, dibujo);
    assert.ok(ancho >= 38 && ancho <= 46, `${fondo || 'transparente'}: sin fondo ni márgenes (${ancho})`);
    assert.ok(centro > 240, `${fondo || 'transparente'}: el dibujo queda entero (${centro})`);
  }
  assert.equal(await mira('#3478f6', ''), '', 'un color liso no tiene silueta');
});
