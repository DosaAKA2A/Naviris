// Claves y tarjetas como en Chrome: la lista bajo el campo, dos cuentas, teclado,
// acceso en dos pasos, preguntar por las nuevas y los marcos de pago de otro sitio.
// Todo con datos inventados, un perfil temporal y páginas del propio equipo.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const { arranca, conecta, lista, hasta, espera } = require('./naviris.js');

const h = (c) => '<!doctype html><meta charset="utf-8"><style>body{font:16px sans-serif;margin:40px}input,select,button{display:block;margin:10px 0;width:280px;height:36px;box-sizing:border-box}iframe{border:2px solid #999;width:360px;height:260px;margin:30px}</style>' + c;
const PAGINAS = {
  '/entrar': h('<title>Entrar</title><form onsubmit="return false"><input id="u" name="email" type="email"><input id="p" type="password" name="password"><button type="button" id="ojo" aria-label="Mostrar contraseña">o</button><button id="ir">Entrar</button></form>'),
  '/paso1': h('<title>Paso 1</title><form action="/paso2"><input id="u" name="identifier" type="email" autofocus><button id="ir">Siguiente</button></form>'),
  '/paso2': h('<title>Paso 2</title><form onsubmit="return false"><input id="p" type="password"><button id="ir">Entrar</button></form>'),
  '/pagar': h('<title>Pagar</title><form onsubmit="return false"><input id="n" autocomplete="cc-number"><input id="t" autocomplete="cc-name"><select id="m" autocomplete="cc-exp-month"><option value="">Mes<option value="3">marzo<option value="9">septiembre</select><select id="a" autocomplete="cc-exp-year"><option value="">Año<option>2029<option>2031</select><input id="c" autocomplete="cc-csc"><button id="ir">Pagar</button></form>'),
  '/buscar': h('<title>Buscar</title><input id="q" name="q" type="text"><input id="exp" name="experiencia">'),
  '/tarjeta': h('<input id="n" name="cardnumber" autocomplete="cc-number"><input id="e" name="exp-date" autocomplete="cc-exp" placeholder="MM / AA"><input id="c" name="cvc" autocomplete="cc-csc">')
};
let app, ui, srv, B, M;
const captura = async (n) => { if (!process.env.NAVIRIS_CAPTURA) return; await espera(250); const { data } = await ui.envia('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.NAVIRIS_CAPTURA, n + '.png'), Buffer.from(data, 'base64')); };
const ops = () => ui.evalua(`document.getElementById('relleno-pop').classList.contains('hidden') ? null : [...document.querySelectorAll('#relleno-pop .rel-op')].map((n) => n.innerText.replace(/\\n+/g, ' | '))`);
const tecla = (s, key, vk) => s.envia('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: vk, ...(key === 'Enter' ? { text: '\r' } : {}) }).then(() => s.envia('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: vk }));
const pulsa = async (w, sel) => { const [x, y] = await w.evalua(`(() => { const r = document.querySelector('${sel}').getBoundingClientRect(); return [r.left + 20, r.top + r.height / 2]; })()`); await w.clic(x, y); };
const barra = () => ui.evalua(`(() => { const b = els.pwBar; return b.classList.contains('hidden') ? '' : b.innerText; })()`);
const elige = async (texto) => { const [x, y] = await ui.evalua(`(() => { const r = [...document.querySelectorAll('#relleno-pop .rel-op')].find((n) => n.innerText.includes('${texto}')).getBoundingClientRect(); return [r.left + 30, r.top + r.height / 2]; })()`); await ui.clic(x, y); };
async function abre(ruta) {
  const antes = new Set((await lista()).map((x) => x.id));
  await ui.evalua(`void createTab(${JSON.stringify(B + ruta)})`);
  const w = await conecta((await hasta(async () => (await lista()).find((x) => x.type === 'webview' && !antes.has(x.id) && x.url.startsWith(B)))).webSocketDebuggerUrl);
  await hasta(() => w.evalua(`document.readyState === 'complete'`));
  return w;
}

test.before(async () => {
  srv = http.createServer((q, s) => { const p = q.url.split('?')[0]; s.setHeader('Content-Type', 'text/html; charset=utf-8'); s.end(p === '/marco' ? h(`<title>Marco</title><h1>Pago</h1><iframe src="${M}/tarjeta"></iframe>`) : PAGINAS[p] || ''); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  B = `http://localhost:${srv.address().port}`; M = `http://127.0.0.1:${srv.address().port}`;
  app = await arranca([], ['-r', path.join(__dirname, 'hello-falso.js')]); ui = app.ui;
  await ui.evalua(`(async () => { const a = window.navirisApp; await a.pwAdd('localhost', 'ana@prueba.test', 'clave-ana', 'http'); await a.pwAdd('localhost', 'luis@prueba.test', 'clave-luis', 'http'); await a.pwAdd('otro.test', 'nadie', 'x', 'https'); await a.cardsAdd({ number: '4242424242424242', holder: 'Ana Prueba', expMonth: 9, expYear: 2031 }); })()`);
});
test.after(async () => { await app?.cierra(); srv?.close(); });

test('las dos cuentas bajo el campo, y la elegida se rellena entera', { timeout: 60000 }, async () => {
  const w = await abre('/entrar');
  await pulsa(w, '#u');
  const l = await hasta(ops);
  assert.equal(l.length, 3); assert.match(l[0], /ana@/); assert.match(l[1], /luis@/); assert.match(l[2], /Gestionar/);
  await ui.evalua(`Promise.all(document.getElementById('relleno-pop').getAnimations().map((x) => x.finished)).then(() => 1)`);
  const sitio = await ui.evalua(`(() => { const r = document.getElementById('relleno-pop').getBoundingClientRect(), v = activeTab().webview.getBoundingClientRect(); return [r.left - v.left, r.top - v.top]; })()`);
  const campo = await w.evalua(`(() => { const r = document.getElementById('u').getBoundingClientRect(); return [r.left, r.bottom]; })()`);
  assert.ok(Math.abs(sitio[0] - campo[0]) < 3 && Math.abs(sitio[1] - campo[1] - 4) < 3, JSON.stringify([sitio, campo]));
  await captura('claves');
  await elige('luis@');
  await hasta(() => w.evalua(`document.getElementById('p').value === 'clave-luis' && document.getElementById('u').value === 'luis@prueba.test'`));
  // Entrar con la que ya está guardada no pregunta nada.
  await pulsa(w, '#ir'); await espera(400);
  assert.equal(await barra(), '');
  w.cierra();
});

test('con el teclado: flechas e Intro, Esc, y al escribir se quita', { timeout: 60000 }, async () => {
  const w = await abre('/entrar');
  await pulsa(w, '#p'); await hasta(ops);
  await tecla(w, 'Escape', 27); await hasta(async () => !(await ops()));
  await pulsa(w, '#p'); await hasta(ops);
  await w.envia('Input.insertText', { text: 'z' }); await hasta(async () => !(await ops()));
  await w.evalua(`document.getElementById('p').value = ''`);
  await pulsa(w, '#u'); await hasta(ops);
  await tecla(w, 'ArrowDown', 40); await hasta(() => ui.evalua('relleno && relleno.i === 0')); await espera(100);
  await tecla(w, 'Enter', 13);
  await hasta(() => w.evalua(`document.getElementById('p').value === 'clave-ana'`));
  w.cierra();
});

test('acceso en dos pasos: ofrece el usuario, y la cuenta nueva se pregunta con él', { timeout: 60000 }, async () => {
  const w = await abre('/paso1');
  await pulsa(w, '#u'); await hasta(ops); await elige('ana@');
  await hasta(() => w.evalua(`document.getElementById('u').value === 'ana@prueba.test'`));
  await w.evalua(`document.getElementById('u').value = ''`);
  await pulsa(w, '#u'); await w.envia('Input.insertText', { text: 'nueva@prueba.test' });
  await pulsa(w, '#ir');
  await hasta(() => w.evalua(`location.pathname === '/paso2' && document.readyState === 'complete'`));
  await pulsa(w, '#p'); await w.envia('Input.insertText', { text: 'secreta-1' });
  await pulsa(w, '#ir');
  const t = await hasta(barra);
  assert.match(t, /nueva@prueba\.test/); await captura('guardar-clave');
  await ui.evalua('hidePwBar()'); w.cierra();
});

test('ver la contraseña no es iniciar sesión, y un buscador no ofrece nada', { timeout: 60000 }, async () => {
  const w = await abre('/entrar');
  await pulsa(w, '#p'); await w.envia('Input.insertText', { text: 'otra' });
  await pulsa(w, '#ojo'); await espera(400); assert.equal(await barra(), '');
  w.cierra();
  const q = await abre('/buscar');
  for (const s of ['#q', '#exp']) { await pulsa(q, s); await espera(300); assert.equal(await ops(), null, s); }
  q.cierra();
});

test('tarjeta en la página: desplegables incluidos, sin CVC; y una nueva se pregunta', { timeout: 60000 }, async () => {
  const w = await abre('/pagar');
  await pulsa(w, '#n');
  const l = await hasta(ops); assert.match(l[0], /4242 \| 09\/31 · Ana Prueba/);
  await captura('tarjeta-web'); await elige('4242');
  await hasta(() => w.evalua(`document.getElementById('n').value === '4242424242424242'`));
  assert.deepEqual(await w.evalua(`['t','m','a','c'].map((i) => document.getElementById(i).value)`), ['Ana Prueba', '9', '2031', '']);
  await pulsa(w, '#ir'); await espera(400); assert.equal(await barra(), '', 'la guardada no se pregunta');
  await w.evalua(`(() => { const p = (i, v) => { document.getElementById(i).value = v; }; p('n', '5555 5555 5555 4444'); p('m', '3'); p('a', '2029'); p('c', '123'); })()`);
  await pulsa(w, '#ir');
  assert.match(await hasta(barra), /4444/);
  const [x, y] = await ui.evalua(`(() => { const b = [...els.pwBar.querySelectorAll('button')].find((n) => n.textContent.trim() === 'Guardar').getBoundingClientRect(); return [b.left + 10, b.top + 10]; })()`);
  await ui.clic(x, y);
  const c = await hasta(async () => { const v = await ui.evalua('window.navirisApp.cardsList()'); return v.length === 2 && v[1]; });
  assert.deepEqual([c.last4, c.expMonth, c.expYear], ['4444', 3, 2029]);
  w.cierra();
});

test('la página oculta de las tendencias no puede pedir claves de paso', { timeout: 60000 }, async () => {
  // Solo se mira, no se pide: si fallara, saldría la ventana de Windows.
  const v = await ui.evalua(`scrapeOculto(${JSON.stringify(B + '/buscar')}, "[typeof window.PublicKeyCredential, /native code/.test(String(navigator.credentials.get)), /native code/.test(String(navigator.credentials.create)), location.pathname].join()", 10000)`);
  assert.equal(v, 'undefined,false,false,/buscar');
});

test('tarjeta en un marco de pago de otro sitio', { timeout: 60000 }, async () => {
  const w = await abre('/marco');
  const f = await w.evalua(`(() => { const r = document.querySelector('iframe').getBoundingClientRect(); return [r.left, r.top]; })()`);
  await espera(500);
  await w.clic(f[0] + 80, f[1] + 2 + 40 + 18 + 0);
  const l = await hasta(ops); assert.match(l[0], /4242/);
  await captura('tarjeta-marco'); await elige('4242');
  const valores = async () => { const m = (await lista()).find((x) => x.url === M + '/tarjeta'); const s = m ? await conecta(m.webSocketDebuggerUrl) : null; if (!s) return null; const v = await s.evalua(`['n','e','c'].map((i) => document.getElementById(i).value)`); s.cierra(); return v[0] && v; };
  assert.deepEqual(await hasta(valores), ['4242424242424242', '09/31', '']);
  w.cierra();
});
