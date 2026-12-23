// Las formas de los widgets y del dock (src/renderer/formas.js): todas se pintan en todas sus tallas sin
// errores, la elegida se guarda con el widget, y las cuentas y los códigos solo salen si existen de verdad.
const test = require('node:test');
const assert = require('node:assert/strict');
const { arranca, espera } = require('./naviris.js');

const FORMAS = {
  user: ['circulo', 'diagonal'], monitor: ['liquido', 'marcas'], wallet: ['siempre', 'funda'], date: ['semana', 'hoja'],
  weather: ['circulo', 'diagonal', 'liquido'], search: ['redondo', 'diagonal', 'siempre', 'viva'], notes: ['una', 'libreta', 'esquina'],
  descargas: ['circulo', 'liquido'], spotify: ['portada', 'ondas'], calendar: ['una', 'puntos']
};

test('formas del inicio', async (t) => {
  const n = await arranca();
  const ev = (x) => n.ui.evalua(x);
  try {
    await ev("window.fallos=[];addEventListener('error',(e)=>fallos.push(e.message));addEventListener('unhandledrejection',(e)=>fallos.push(String(e.reason&&e.reason.stack||e.reason)))");

    await t.test('cada widget se pinta en todas sus formas y tallas, también en una ventana estrecha', async () => {
      const total = await ev(`(async () => { const F = ${JSON.stringify(FORMAS)}, L = [];
        for (const type of Object.keys(TAMANOS)) if (type !== 'shortcuts') for (const [w, h] of TAMANOS[type]) for (const forma of F[type] || ['']) L.push({ id: 'f' + L.length, type, forma, w, h });
        window.vacios = []; COLS_MAESTRA = 17;
        for (const x of L) { widgets = [{ ...x, col: 1, row: 1, geo: { m: { col: 1, row: 1, w: x.w, h: x.h } } }]; renderHub(); if (x.type === 'auth') await new Promise((r) => setTimeout(r, 80)); const b = document.querySelector('.widget > :first-child'); if (!b || !b.children.length) vacios.push([x.type, x.forma, x.w, x.h].join(' ')); }
        return L.length; })()`);
      assert.ok(total > 60, 'se han probado ' + total);
      assert.deepEqual(await ev('vacios'), []);
      await n.ui.envia('Emulation.setDeviceMetricsOverride', { width: 420, height: 800, deviceScaleFactor: 1, mobile: false });
      await espera(400);
      await ev("widgets=Object.keys(TAMANOS).filter((t)=>t!=='shortcuts').flatMap((type,i)=>TAMANOS[type].map(([w,h],j)=>({id:'e'+i+'_'+j,type,w,h,col:1,row:1,geo:{m:{col:1+(i*3)%14,row:1+j,w,h}}})));renderHub()");
      await espera(400);
      await n.ui.envia('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
      await espera(300);
      assert.deepEqual(await ev('fallos'), []);
    });

    await t.test('la forma elegida en Editar se guarda con el widget', async () => {
      await ev("widgets=[{id:'x',type:'user',col:2,row:2,w:2,h:1,geo:{m:{col:2,row:2,w:2,h:1}}}];saveWidgets();renderHub();els.hubEdit.click()");
      await espera(200);
      assert.deepEqual(await ev("(()=>{document.querySelector('.widget .b-forma').click();const o=[...document.querySelectorAll('.ho-formas button')].map((b)=>b.dataset.k);document.querySelector('.ho-formas [data-k=diagonal]').click();return o})()"), ['circulo', 'diagonal']);
      assert.equal(await ev("store.get('naviris.widgets')[0].forma"), 'diagonal');
      await ev('els.hubEdit.click()');
    });

    await t.test('en un portátil ningún botón de Editar tapa a los de otro widget', async () => {
      await n.ui.envia('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
      await ev("widgets=[['search',7,3,3,1],['clock',10,3,2,1],['weather',12,3,1,1],['xtrends',7,4,2,2],['monitor',9,4,2,1],['descargas',11,4,2,1],['notes',9,5,2,1],['clip',11,5,2,1]].map(([type,col,row,w,h],i)=>({id:'p'+i,type,col,row,w,h,geo:{m:{col,row,w,h}}}));saveWidgets();renderHub();els.hubEdit.click()");
      await espera(400);
      const tapados = await ev("[...document.querySelectorAll('.widget .w-redim.rb, .widget .w-tools button')].filter((a)=>{const r=a.getBoundingClientRect(),q=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return q!==a&&!a.contains(q)}).map((a)=>a.className+' '+a.title)");
      await ev('els.hubEdit.click()');
      await n.ui.envia('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
      assert.deepEqual(tapados, []);
    });

    await t.test('sin sesión ni códigos guardados no se inventa ninguno', async () => {
      await ev("widgets=[{id:'x',type:'user',col:2,row:2,w:2,h:1,geo:{m:{col:2,row:2,w:2,h:1}}},{id:'y',type:'auth',col:4,row:2,w:2,h:2,geo:{m:{col:4,row:2,w:2,h:2}}}];renderHub()");
      await espera(400);
      assert.match(await ev("document.querySelector('.w-user').innerText"), /Tu cuenta\s+Iniciar sesión/);
      assert.match(await ev("document.querySelector('.w-auth').innerText"), /Sin cuentas|No disponible/);
      assert.equal(await ev("document.querySelectorAll('.hu-it').length"), 0);
    });

    await t.test('el dock conserva el estilo que tenía cada uno antes de las formas', async () => {
      const clase = (v) => ev(`store.set('naviris.dockEstilo',${JSON.stringify(v)});renderDock();els.hubDock.className`);
      assert.match(await clase('contenedor'), /dk-siempre/);
      assert.match(await clase('repisa'), /dk-viva/);
      assert.match(await clase('diagonal'), /dk-diagonal/);
      assert.match(await clase('nada'), /dk-siempre/);
      assert.equal(await ev("els.hubDock.querySelectorAll('.dial:not(.add)').length===dials.length"), true);
      assert.deepEqual(await ev('fallos'), []);
    });
  } finally { await n.cierra(); }
});
