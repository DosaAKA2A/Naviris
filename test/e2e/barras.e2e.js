/* Las barras de escribir responden en toda su superficie, con clics de verdad: la de direcciones y
   la del inicio. Antes solo lo hacía la franja del texto: 18 píxeles de 34. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { arranca, hasta, espera } = require('./naviris.js');
let app; const ui = () => app.ui;
test.before(async () => { app = await arranca(); await espera(700); });
test.after(async () => { await app?.cierra(); });
const caja = (s) => ui().evalua(`(()=>{const b=document.querySelector(${JSON.stringify(s)}).getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height}})()`);
// Puntos repartidos por toda la barra, también pegados a los bordes. `sin`: lo que lleva dentro con su propio clic.
async function puntos(s, sin) {
  const b = await caja(s), l = [];
  for (const y of [2, b.h * .2, b.h / 2, b.h * .8, b.h - 2]) for (const x of [12, b.w * .1, b.w * .3, b.w / 2, b.w * .8, b.w - 12]) l.push([Math.round(b.x + x), Math.round(b.y + y)]);
  return JSON.parse(await ui().evalua(`JSON.stringify(${JSON.stringify(l)}.filter(([x,y])=>{const e=document.elementFromPoint(x,y);return e&&e.closest(${JSON.stringify(s)})&&!e.closest(${JSON.stringify(sin)})}))`));
}
async function responde(s, campo, sin) {
  const l = await puntos(s, sin), mal = []; assert.ok(l.length >= 22, 'puntos: ' + l.length);
  for (const [x, y] of l) { await ui().evalua('document.activeElement.blur(),1'); await ui().clic(x, y); if (!(await ui().evalua(`document.activeElement===document.querySelector(${JSON.stringify(campo)})`))) mal.push([x, y]); }
  assert.deepEqual(mal, [], 'no responden'); return l;
}

test('la barra de direcciones, de borde a borde', async () => { await responde('#urlbox', '#urlbar', 'button,#suggest'); });
test('un clic en el borde también deja la dirección seleccionada, y el segundo pone el cursor', async () => {
  await ui().evalua("document.activeElement.blur(),els.urlbar.value='https://example.com/una/ruta',1"); const b = await caja('#urlbox');
  await ui().clic(Math.round(b.x + b.w / 2), Math.round(b.y + 2)); assert.deepEqual(await ui().evalua('[els.urlbar.selectionStart,els.urlbar.selectionEnd]'), [0, 28]);
  await ui().clic(Math.round(b.x + b.w - 4), Math.round(b.y + b.h - 2)); assert.deepEqual(await ui().evalua('[els.urlbar.selectionStart,els.urlbar.selectionEnd]'), [28, 28]);
  await ui().evalua("els.urlbar.value='',1");
});
test('el candado se acierta sin apuntar y sigue siendo el candado', async () => {
  const b = await caja('#url-secure'); assert.ok(b.w >= 26 && b.h >= 26, JSON.stringify(b)); await ui().evalua('document.activeElement.blur(),1'); await ui().clic(Math.round(b.x + 3), Math.round(b.y + 3)); assert.equal(await ui().evalua('document.activeElement===els.urlbar'), false);
});
test('al pasar el ratón se ilumina entera, y se nota', async () => {
  const b = await caja('#urlbox'), fondo = () => ui().evalua("getComputedStyle(document.getElementById('urlbox')).backgroundColor"); await ui().evalua('document.activeElement.blur(),1');
  await ui().envia('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 600, y: 500 }); await espera(300); const antes = await fondo();
  for (const y of [2, b.h - 2]) { await ui().envia('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(b.x + 60), y: Math.round(b.y + y) }); await espera(300); const alfa = (c) => Number(c.match(/([\d.]+)\)$/)[1]); assert.ok(alfa(await fondo()) - alfa(antes) >= .045, antes + ' → ' + await fondo()); }
});
test('el buscador del inicio, de borde a borde, y al mover los widgets no', async () => {
  await hasta(() => ui().evalua("!!document.getElementById('hub-search')")); await responde('#hub-search', '#hub-search-input', 'button');
  await ui().evalua("document.activeElement.blur(),els.hub.classList.add('editing'),1"); const b = await caja('#hub-search'); await ui().clic(Math.round(b.x + 8), Math.round(b.y + b.h / 2)); assert.equal(await ui().evalua("document.activeElement===document.getElementById('hub-search-input')"), false); await ui().evalua("els.hub.classList.remove('editing'),1");
});
