// Modo lectura en la app de verdad: cuándo sale el botón, qué saca, y que una página
// mala no consiga meter nada en la interfaz. La voz se sustituye: aquí no suena nada.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { arranca, hasta, espera } = require('./naviris');

const P = (n) => `Párrafo ${n} del artículo, con <b>negrita</b> y un <a href="/otra?n=${n}">enlace ${n}</a>. Habla de cómo se cuidan los faros de la costa, de quién sube cada noche a encender la lámpara, y de por qué algunos siguen en pie después de dos siglos de temporales. Es una historia larga, contada sin prisa, con los nombres de quienes vivieron allí y las cartas que dejaron en los cajones de la casa del farero.`;
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const articulo = `<!doctype html><html lang="es"><meta charset="utf-8"><title>Los faros | Diario</title><meta property="og:site_name" content="Diario de la Costa"><meta name="author" content="Lucía Ferrer"><meta property="article:published_time" content="2026-12-01T10:00:00Z">
<nav><a href="/">MENU-PORTADA</a><a href="/b">MENU-DOS</a></nav>
<article><h1>Los últimos faros</h1><p>${P(1)}</p><figure><img src="/foto.svg" width="800" height="400" alt="Un faro"><figcaption>El faro de noche</figcaption></figure><p>${P(2)}</p>
<h2>La subida</h2><p>${P(3)}</p><ul><li>Primero la escalera</li><li>Luego la <em>lámpara</em></li></ul><blockquote><p>La luz no se apaga nunca, ni con el mar encima.</p></blockquote>
<div class="social-share">COMPARTIR-EN-REDES</div><div style="display:none">TEXTO-ESCONDIDO</div>
<p>Malo: &lt;img src=x onerror="window.entro=1"&gt; <a href="javascript:window.entro=1">enlace malo</a> <img src=x onerror="window.pagina=1"></p><script>window.pagina=1</script>
<iframe src="about:blank"></iframe><pre>linea uno\n  linea dos</pre><table><tr><th>Año</th><th>Faros</th></tr><tr><td>1900</td><td>40</td></tr></table><p>${P(4)}</p><p>${P(5)}</p></article>
<section class="comments"><p>COMENTARIO-DE-ALGUIEN ${P(9)}</p></section><footer>PIE</footer></html>`;
const portada = `<!doctype html><meta charset="utf-8"><title>Portada</title>${Array.from({ length: 40 }, (_, i) => `<div><a href="/n${i}">Titular número ${i} de la portada, que es bastante largo como suelen ser los titulares de prensa digital</a><p>Entradilla corta ${i}.</p></div>`).join('')}`;
const app0 = `<!doctype html><meta charset="utf-8"><title>Formulario</title><form><label>Nombre <input></label><p>Rellena los datos.</p><button>Enviar</button></form>`;

let app, base; const pedidos = [];
const srv = http.createServer((q, r) => {
  const p = new URL(q.url, 'http://x').pathname; pedidos.push(p);
  if (p === '/foto.svg') { r.setHeader('Content-Type', 'image/svg+xml'); return r.end('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="#1d3a57"/><path d="M380 330h40l-8-190h-24z" fill="#e8e2d2"/><circle cx="400" cy="125" r="16" fill="#ffd97a"/><rect y="330" width="800" height="70" fill="#0f2235"/></svg>'); }
  if (p === '/pixel.png') { r.setHeader('Content-Type', 'image/png'); return r.end(PIXEL); }
  r.setHeader('Content-Type', 'text/html; charset=utf-8');
  r.end(p === '/articulo' ? articulo : p === '/portada' ? portada : p === '/form' ? app0 : '<!doctype html><title>Otra</title><p>otra</p>');
});
test.before(async () => { await new Promise((r) => srv.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + srv.address().port; app = await arranca(); });
test.after(async () => { await app?.cierra(); srv.closeAllConnections(); srv.close(); });
const ui = () => app.ui;
const va = async (p) => { await ui().evalua(`navigateActive(${JSON.stringify(base + p)})`); await hasta(() => ui().evalua(`activeWv() && !activeWv().isLoading() && activeWv().getURL() === ${JSON.stringify(base + p)}`), 12000); };
const boton = () => ui().evalua('!lec.boton.classList.contains("hidden")');
const captura = async (k) => { if (!process.env.NAVIRIS_CAPTURA) return; await espera(400); const { data } = await ui().envia('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.NAVIRIS_CAPTURA, k + '.png'), Buffer.from(data, 'base64')); };

test('en una portada o en un formulario no hay botón, y F9 lo dice sin abrir nada', async () => {
  for (const p of ['/portada', '/form']) { await va(p); await espera(2000); assert.equal(await boton(), false, p); }
  await ui().evalua('ejecutaComando("lector")');
  await hasta(() => ui().evalua('/no hay un artículo/.test(els.toast.textContent)'));
  assert.equal(await ui().evalua('lec.caja.classList.contains("hidden")'), true);
});

test('en un artículo sale el botón y la vista trae lo suyo y nada más', async () => {
  await va('/articulo'); await hasta(boton, 6000);
  await captura('lector-boton');
  await ui().evalua('lec.boton.click()'); await hasta(() => ui().evalua('!lec.caja.classList.contains("hidden")'));
  const r = await ui().evalua('({ tit: lec.tit.textContent, sitio: lec.sitio.textContent, datos: lec.datos.textContent, txt: lec.cuerpo.textContent, tags: [...new Set([...lec.cuerpo.querySelectorAll("*")].map((e) => e.localName))].sort().join() })');
  assert.equal(r.tit, 'Los últimos faros'); assert.equal(r.sitio, 'Diario de la Costa');
  assert.match(r.datos, /^Lucía Ferrer · 1 de diciembre de 2026 · \d minutos? de lectura$/);
  for (const s of ['Párrafo 1 ', 'Párrafo 5 ', 'La subida', 'Primero la escalera', 'La luz no se apaga', 'linea dos', '1900', 'El faro de noche']) assert.ok(r.txt.includes(s), 'falta ' + s);
  for (const s of ['MENU-', 'COMPARTIR', 'ESCONDIDO', 'COMENTARIO', 'PIE', 'window.pagina', 'Los últimos faros']) assert.ok(!r.txt.includes(s), 'sobra ' + s);
  assert.ok(!/script|iframe|form|input/.test(r.tags), r.tags);
});

test('lo malo de la página se queda en letras', async () => {
  const r = await ui().evalua(`({ entro: window.entro, letras: lec.cuerpo.textContent.includes('<img src=x onerror='), attrs: [...lec.cuerpo.querySelectorAll('*')].flatMap((e) => e.getAttributeNames()).filter((a) => /^on|href|style/.test(a)), malo: [...lec.cuerpo.querySelectorAll('a')].some((a) => a.textContent === 'enlace malo') })`);
  assert.equal(r.entro, undefined); assert.equal(r.letras, true); assert.deepEqual(r.attrs, []); assert.equal(r.malo, false);
  assert.equal(await ui().evalua('window.navirisApp.lectorExtrae(1)'), null, 'solo vale para pestañas de esta ventana');
  assert.equal(await ui().evalua(`window.navirisApp.lectorImagen(activeWv().getWebContentsId(), 'file:///C:/Windows/win.ini')`), '');
  assert.equal(await ui().evalua(`window.navirisApp.lectorImagen(activeWv().getWebContentsId(), ${JSON.stringify(base + '/form')})`), '', 'lo que no es imagen no pasa');
});

test('la imagen llega como datos', async () => {
  await hasta(() => ui().evalua('lec.cuerpo.querySelector("img.lista")?.naturalWidth > 0'), 6000);
  assert.match(await ui().evalua('lec.cuerpo.querySelector("img").src'), /^data:image\/svg/);
  await captura('lector-oscuro');
});

test('letra, ancho y color se cambian y se recuerdan', async () => {
  await ui().evalua('lec.ajustes.click(); lec.mas.click(); lec.pop.querySelector("[data-v=sepia]").click(); lec.pop.querySelector("[data-v=amplio]").click()');
  const r = await ui().evalua('({ letra: getComputedStyle(lec.hoja).fontSize, tema: lec.caja.dataset.tema, guardado: store.get("naviris.lector") })');
  assert.equal(r.letra, '21px'); assert.equal(r.tema, 'sepia'); assert.equal(r.guardado.ancho, 'amplio');
  await captura('lector-sepia');
  await ui().evalua('ejecutaComando("zoom-out")');
  assert.equal(await ui().evalua('getComputedStyle(lec.hoja).fontSize'), '19px'); assert.equal(await ui().evalua('activeWv().getZoomFactor()'), 1);
  await ui().evalua('lec.pop.querySelector("[data-v=claro]").click(); lec.pop.querySelector("[data-v=medio]").click(); popLector(false)');
});

test('leer en voz alta: por orden, con el párrafo marcado, y se pausa, sigue y para', async () => {
  await ui().evalua(`(() => { window.dichas = []; window.cortes = 0;
    speechSynthesis.speak = (u) => { dichas.push(u.text); window.frase = u; }; speechSynthesis.cancel = () => { cortes++; };
    speechSynthesis.getVoices = () => [{ name: 'Prueba', lang: 'es-ES', localService: true }]; window.SpeechSynthesisUtterance = function (t) { this.text = t; }; })()`);
  await ui().evalua('lec.leer.click()');
  assert.deepEqual(await ui().evalua('dichas'), ['Los últimos faros']);
  await ui().evalua('frase.onend()');
  assert.match(await ui().evalua('dichas[1]'), /^Párrafo 1 del artículo/);
  assert.match(await ui().evalua('lec.cuerpo.querySelector(".leyendo").textContent'), /^Párrafo 1 /);
  await captura('lector-voz');
  assert.equal(await ui().evalua('lec.leerTx.textContent'), 'Pausar');
  await ui().evalua('lec.leer.click(); frase.onend()');
  assert.equal(await ui().evalua('dichas.length'), 2, 'en pausa no avanza'); assert.equal(await ui().evalua('lec.leerTx.textContent'), 'Seguir');
  await ui().evalua('lec.leer.click()'); assert.equal(await ui().evalua('dichas[2] === dichas[1]'), true, 'sigue por la misma frase');
  await ui().evalua('lec.parar.click()');
  assert.equal(await ui().evalua('vozLector === null && !lec.cuerpo.querySelector(".leyendo") && cortes > 0'), true);
});

test('cambiar de pestaña lo guarda, y salir de la página o Esc lo cierra y lo calla', async () => {
  await ui().evalua('lec.scroll.scrollTop = 300; lec.leer.click(); window.laDelArticulo = activeId; createTab()');
  await hasta(() => ui().evalua('lec.caja.classList.contains("hidden") && vozLector === null'));
  await ui().evalua('activateTab(laDelArticulo)');
  assert.equal(await ui().evalua('!lec.caja.classList.contains("hidden") && lec.scroll.scrollTop'), 300);
  await ui().evalua('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))');
  await hasta(() => ui().evalua('lec.caja.classList.contains("hidden")'));
  await ui().evalua('alternaLector()'); await hasta(() => ui().evalua('!lec.caja.classList.contains("hidden")'));
  await ui().evalua('[...lec.cuerpo.querySelectorAll("a")][0].click()');
  await hasta(() => ui().evalua(`activeWv().getURL() === ${JSON.stringify(base + '/otra?n=1')} && lec.caja.classList.contains("hidden")`), 8000);
  assert.equal(await boton(), false);
});
