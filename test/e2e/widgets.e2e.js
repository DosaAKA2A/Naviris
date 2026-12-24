/* Los widgets del inicio, con sus márgenes: en el de la cuenta el texto casi tocaba el borde y no podía salirse. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { arranca, espera } = require('./naviris.js');
let app; const ui = () => app.ui;
test.before(async () => { app = await arranca(); await espera(700); });
test.after(async () => { await app?.cierra(); });
const pon = (w) => ui().evalua(`widgets=${JSON.stringify([{ id: 'x1', col: 0, row: 0, ...w }])};renderHub();new Promise(r=>setTimeout(()=>r(1),250))`);
// Lo que mide cada texto respecto a la caja del widget, en medidas de diseño: [texto, izquierda, arriba, derecha, abajo]
const textos = () => ui().evalua(`(()=>{const w=document.querySelector('#hub .widget'),B=w.getBoundingClientRect(),z=B.width/w.offsetWidth;return [...w.querySelectorAll('.tx,.tx p,.ce span,.ce b')].filter(x=>!x.children.length||x.matches('b')).map(x=>{const g=document.createRange();g.selectNodeContents(x);const t=g.getBoundingClientRect(),c=x.getBoundingClientRect(),b={l:Math.max(t.left,c.left),t:t.top,r:Math.min(t.right,c.right),b:t.bottom};return [x.textContent,...[b.l-B.left,b.t-B.top,B.right-b.r,B.bottom-b.b].map(v=>Math.round(v/z))]})})()`);

test('cuenta: con cualquier nombre, el texto respeta el margen y no pisa la flecha', async () => {
  for (const nombre of ['Dosa', 'Alejandro', 'Maximiliano José', 'correo.muy.largo@ejemplo.com']) for (const forma of ['circulo', 'diagonal']) {
    await ui().evalua(`account={token:'x',email:'a@b.c'};nombreCuenta=()=>${JSON.stringify(nombre)};fotoLocal=()=>'';store.set('naviris.syncStamp',Date.parse('2026-09-23T10:00:00'));1`); await pon({ type: 'user', w: 2, h: 1, forma });
    const l = await textos(), ir = await ui().evalua(`(()=>{const w=document.querySelector('#hub .widget'),B=w.getBoundingClientRect(),z=B.width/w.offsetWidth,b=w.querySelector('.ir').getBoundingClientRect();return [B.right-b.left,b.bottom-B.top].map(v=>v/z)})()`);
    assert.ok(l.some((x) => /^Al día · 23 sept?$/.test(x[0])), JSON.stringify(l));
    for (const [t, , arr, der, aba] of l) { assert.ok(der >= 13 && aba >= 13, `${forma} «${t}» ${der}/${aba}`); if (t !== 'Cuenta') assert.ok(arr > ir[1], `«${t}» pisa la flecha`); else assert.ok(der > ir[0], 'el rótulo pisa la flecha'); }
  }
});
test('CPU: el número y su rótulo van en la parte de arriba, y el color llega hasta abajo', async () => {
  await pon({ type: 'monitor', w: 2, h: 1, forma: 'liquido' });
  const r = await ui().evalua(`(()=>{const p=document.querySelector('.pl').closest('.cu').getBoundingClientRect(),q=s=>document.querySelector(s).getBoundingClientRect(),z=p.width/150,re=q('.pl .re');return {num:(q('.v-cpu').bottom-p.top)/z,linea:(q('.pl path:not(.re)').top-p.top)/z,fin:(re.bottom-p.bottom)/z}})()`);
  assert.ok(r.num < 104 && r.fin >= 0, JSON.stringify(r));
});
