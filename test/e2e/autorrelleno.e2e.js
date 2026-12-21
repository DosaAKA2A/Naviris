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
  // Envío como lo hacen muchas tiendas: sin autocomplete, solo etiquetas, y provincia y país en desplegables.
  '/envio': h('<title>Envío</title><form onsubmit="return false"><label>Nombre<input id="no" name="nombre"></label><label>Apellidos<input id="ap" name="apellidos"></label><label>Dirección<input id="di" name="direccion"></label><label>Piso / puerta<input id="pi" name="piso"></label><label>Código postal<input id="cp" name="cp"></label><label>Ciudad<input id="ci" name="ciudad"></label><label>Provincia<select id="pr" name="provincia"><option value="">Elige<option value="M">Madrid<option value="SE">Sevilla</select></label><label>País<select id="pa" name="pais"><option value="">Elige<option value="ES">España<option value="PT">Portugal</select></label><label>Teléfono<input id="te" name="telefono" type="tel"></label><label>Email<input id="em" name="email" type="email"></label><button id="ir">Continuar</button></form>'),
  // Con autocomplete estándar, un solo campo de nombre y sin línea para el piso.
  '/envio-ac': h('<title>Envío AC</title><form onsubmit="return false"><input id="na" autocomplete="shipping name"><input id="l1" autocomplete="shipping address-line1"><input id="zc" autocomplete="shipping postal-code"><input id="ci" autocomplete="shipping address-level2"><input id="te" autocomplete="shipping tel"></form>'),
  // Pago con la facturación en la misma página; el código postal ya viene escrito.
  '/pagar-fact': h('<title>Pagar fact</title><form onsubmit="return false"><input id="n" autocomplete="cc-number"><input id="t" autocomplete="cc-name"><input id="e" autocomplete="cc-exp" placeholder="MM/AA"><input id="fn" autocomplete="billing name"><input id="fd" autocomplete="billing street-address"><input id="fc" autocomplete="billing postal-code" value="99999"><input id="fl" autocomplete="billing address-level2"></form>'),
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
  // La lista se ve antes de que la página sepa que está abierta (ese aviso pasa
  // por main; la tecla de la prueba va directa por CDP). Una persona no pulsa
  // tan rápido; la prueba espera un poco para no ganar esa carrera.
  const conLista = async () => { await hasta(ops); await espera(150); };
  await pulsa(w, '#p'); await conLista();
  await tecla(w, 'Escape', 27); await hasta(async () => !(await ops()));
  await pulsa(w, '#p'); await conLista();
  await w.envia('Input.insertText', { text: 'z' }); await hasta(async () => !(await ops()));
  await w.evalua(`document.getElementById('p').value = ''`);
  await pulsa(w, '#u'); await conLista();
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

/* ===== Direcciones (2026-12-21) ===== */
// Abre la lista de un campo sin confundirla con la de la página anterior, que
// puede seguir a la vista unos milisegundos: se espera a que se cierre y a la nueva.
const listaDe = async (w, sel, re) => { await hasta(async () => !(await ops())); await pulsa(w, sel); const l = await hasta(async () => { const x = await ops(); return x && re.test(x[0]) && x; }); await espera(150); return l; };
const DIRS = { casa: { etiqueta: 'Casa', nombre: 'Ana', apellidos: 'Prueba Ejemplo', direccion: 'Calle Falsa 1', piso: '2ºA', cp: '28013', ciudad: 'Madrid', provincia: 'Madrid', pais: 'España', tel: '600000001', email: 'ana@prueba.test' },
  trabajo: { etiqueta: 'Trabajo', nombre: 'Ana', apellidos: 'Prueba Ejemplo', direccion: 'Avenida Inventada 50', piso: '', cp: '41001', ciudad: 'Sevilla', provincia: 'Sevilla', pais: 'Portugal', tel: '600000002', email: '' } };
let idCasa;
test('direcciones: se guardan cifradas y la primera es la principal', { timeout: 30000 }, async () => {
  const r1 = await ui.evalua(`window.navirisApp.dirsSave(${JSON.stringify(DIRS.casa)})`);
  const r2 = await ui.evalua(`window.navirisApp.dirsSave(${JSON.stringify(DIRS.trabajo)})`);
  assert.ok(r1.ok && r2.ok); idCasa = r1.id;
  const l = await ui.evalua('window.navirisApp.dirsList()');
  assert.deepEqual(l.map((d) => [d.etiqueta, d.principal]), [['Casa', true], ['Trabajo', false]]);
  assert.equal((await ui.evalua(`window.navirisApp.dirsSave({ nombre: 'X' })`)).error, 'Falta la dirección');
});

test('envío sin autocomplete: la principal primero y un clic rellena todo, desplegables incluidos', { timeout: 60000 }, async () => {
  const w = await abre('/envio');
  const l = await listaDe(w, '#no', /Casa/);
  assert.match(l[0], /^Casa \| Ana Prueba Ejemplo · Calle Falsa 1, Madrid/); assert.match(l[1], /^Trabajo/); assert.match(l[2], /Gestionar direcciones/);
  await captura('direccion-web');
  await elige('Trabajo');
  await hasta(() => w.evalua(`document.getElementById('di').value === 'Avenida Inventada 50'`));
  assert.deepEqual(await w.evalua(`['no','ap','di','pi','cp','ci','pr','pa','te','em'].map((i) => document.getElementById(i).value)`),
    ['Ana', 'Prueba Ejemplo', 'Avenida Inventada 50', '', '41001', 'Sevilla', 'SE', 'PT', '600000002', '']);
  w.cierra();
});

test('envío con autocomplete: nombre completo en un campo y el piso pegado a la calle', { timeout: 60000 }, async () => {
  const w = await abre('/envio-ac');
  await listaDe(w, '#zc', /Casa/); await elige('Casa');
  await hasta(() => w.evalua(`document.getElementById('na').value !== ''`));
  assert.deepEqual(await w.evalua(`['na','l1','zc','ci','te'].map((i) => document.getElementById(i).value)`),
    ['Ana Prueba Ejemplo', 'Calle Falsa 1, 2ºA', '28013', 'Madrid', '600000001']);
  w.cierra();
});

test('la tarjeta rellena también su facturación, sin pisar lo escrito', { timeout: 60000 }, async () => {
  const c = (await ui.evalua('window.navirisApp.cardsList()')).find((x) => x.last4 === '4242');
  const r = await ui.evalua(`window.navirisApp.cardsAdd({ id: ${JSON.stringify(c.id)}, holder: 'Ana Prueba', expMonth: 9, expYear: 2031, apodo: 'Débito', color: 'verde', dirId: ${JSON.stringify(idCasa)} })`);
  assert.ok(r.ok && r.updated);
  const c2 = (await ui.evalua('window.navirisApp.cardsList()')).find((x) => x.id === c.id);
  assert.deepEqual([c2.apodo, c2.color, c2.dirId, c2.last4], ['Débito', 'verde', idCasa, '4242'], 'editar sin número conserva la tarjeta');
  const w = await abre('/pagar-fact');
  const l = await listaDe(w, '#n', /4242/); assert.match(l[0], /^Débito •••• 4242/);
  await elige('4242');
  await hasta(() => w.evalua(`document.getElementById('n').value === '4242424242424242'`));
  await hasta(() => w.evalua(`document.getElementById('fd').value !== ''`));
  assert.deepEqual(await w.evalua(`['t','e','fn','fd','fc','fl'].map((i) => document.getElementById(i).value)`),
    ['Ana Prueba', '09/31', 'Ana Prueba Ejemplo', 'Calle Falsa 1, 2ºA', '99999', 'Madrid']);
  w.cierra();
});

test('panel: la tarjeta se reconoce al escribir y se guarda con color y facturación', { timeout: 60000 }, async () => {
  await ui.evalua(`(async () => { togglePwPanel(true); switchPwTab('cards'); await new Promise((r) => setTimeout(r, 300)); return 1; })()`);
  assert.ok(await hasta(() => ui.evalua(`document.querySelectorAll('#card-list .tj-fila-tj').length >= 2`)));
  await captura('panel-tarjetas');
  await ui.evalua(`(() => { abreFormTarjeta(null); const n = cardEls.number; n.value = '378282246310005'; n.dispatchEvent(new Event('input')); return 1; })()`);
  assert.equal(await ui.evalua(`cardEls.number.value`), '3782 822463 10005', 'American Express en 4-6-5');
  assert.equal(await ui.evalua(`cardEls.prevMarca.textContent`), 'AMEX');
  assert.equal(await ui.evalua(`getComputedStyle(cardEls.preview).getPropertyValue('--tj-a').trim()`), '#127a8e', 'el color de su marca');
  await ui.evalua(`(() => { const e = cardEls.exp; e.value = '0428'; e.dispatchEvent(new Event('input')); cardEls.holder.value = 'Ana Prueba'; cardEls.apodo.value = 'Viajes'; cardEls.colores.querySelector('[data-color="lila"]').click(); return 1; })()`);
  assert.equal(await ui.evalua(`cardEls.exp.value`), '04/28');
  await hasta(() => ui.evalua(`cardEls.dir.options.length > 2`));
  await ui.evalua(`(() => { cardEls.dir.value = ${JSON.stringify(idCasa)}; cardEls.dir.dispatchEvent(new Event('change')); return 1; })()`);
  assert.equal(await ui.evalua(`cardEls.factTit.textContent`), 'Casa');
  await captura('panel-nueva-tarjeta');
  await ui.evalua(`cardEls.form.requestSubmit()`);
  const t = await hasta(async () => (await ui.evalua('window.navirisApp.cardsList()')).find((x) => x.last4 === '0005'));
  assert.deepEqual([t.brand, t.apodo, t.color, t.dirId, t.expMonth, t.expYear], ['American Express', 'Viajes', 'lila', idCasa, 4, 2028]);
  await ui.evalua(`switchPwTab('dirs')`);
  assert.ok(await hasta(() => ui.evalua(`document.querySelectorAll('#dir-lista .dir-bx.principal').length === 1`)));
  await captura('panel-direcciones');
  await ui.evalua(`togglePwPanel(false)`);
});
