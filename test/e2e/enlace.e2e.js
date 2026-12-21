// e2e (app real por CDP): Mis aparatos. Un móvil de mentira (src/enlace.js en
// Node) entra con el QR de un Naviris de verdad, por un servidor local.
// Se ejecuta con: npm run test:e2e:enlace
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
if (!process.env.NAVIRIS_E2E_PUERTO) process.env.NAVIRIS_E2E_PUERTO = '9427';
const { arranca, conecta, lista, hasta, espera } = require('./naviris');
const { escucha } = require('../enlace-falso.js');
const { creaEnlace } = require('../../src/enlace.js');

// 90 s de silencio en WAV: se puede saltar a cualquier segundo
function silencio(s) {
  const n = 8000 * s, b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  return b;
}
const FOTOS = process.env.NAVIRIS_E2E_FOTOS;   // carpeta: guarda capturas del panel

test('Mis aparatos', { timeout: 180000 }, async (t) => {
  const pag = (tit, extra = '') => ({ tipo: 'text/html; charset=utf-8', cuerpo: `<!doctype html><title>${tit}</title><h1>${tit}</h1>${extra}` });
  const srv = await escucha({ '/uno': pag('Página uno'), '/dos': pag('Página dos'), '/concierto': pag('Concierto en directo', '<audio id="a" controls src="/a.wav"></audio>'), '/a.wav': { tipo: 'audio/wav', cuerpo: silencio(90) } });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nav-enl-')), bajadas = path.join(dir, 'bajadas'), delMovil = path.join(dir, 'movil');
  fs.mkdirSync(bajadas); fs.mkdirSync(delMovil);
  process.env.NAVIRIS_ENLACE_PRUEBA = srv.url; process.env.NAVIRIS_E2E_DESCARGAS = bajadas;
  const app = await arranca([], ['-r', path.join(__dirname, 'descargas-aparte.js')]);
  const { ui } = app;
  const foto = async (n) => { if (!FOTOS) return; await espera(500); const r = await ui.envia('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(FOTOS, n + '.png'), Buffer.from(r.data, 'base64')); };
  const avisos = []; let datos = null;
  const movil = creaEnlace({ lee: () => datos, guarda: (d) => { datos = { ...d }; }, avisa: (k, d) => { if (k !== 'cambia') avisos.push([k, d]); }, nombre: 'Nothing Phone', tipo: 'movil', version: '4', carpeta: () => delMovil, nombreLibre: (c, n) => path.join(c, n), servidor: srv.url });
  const de = async (k) => (await hasta(() => { const i = avisos.findIndex((a) => a[0] === k); return i >= 0 && avisos.splice(i, 1)[0]; }))[1];
  const pc = () => movil.resumen().aparatos[0];
  const cuerpo = () => ui.evalua('document.getElementById("enlace-cuerpo").innerText');
  const pulsa = (txt) => ui.evalua(`(() => { const b = [...document.querySelectorAll('#enlace-cuerpo button')].find((x) => x.textContent.includes(${JSON.stringify(txt)}) || x.title === ${JSON.stringify(txt)}); b.click(); return true; })()`);
  try {
    // La cuenta de mentira no pregunta nada al servidor de cuentas
    await ui.evalua('window.accRequest = async () => ({ ok: false }); accRequest = window.accRequest; true');
    await t.test('sin cuenta explica qué es; con cuenta y sin móvil, nada se conecta', async () => {
      await ui.evalua('document.getElementById("sb-enlace").click()');
      assert.match(await cuerpo(), /Entrar en mi cuenta/); await foto('1-sin-cuenta');
      await ui.evalua('entraConToken("prueba@naviris.test", "a".repeat(64)).then(() => { pintaEnlace(); return true; })');
      assert.match(await cuerpo(), /Conecta tu móvil/); await foto('2-sin-movil');
      await espera(500); assert.equal(srv.visto.length, 0, 'ni una conexión hasta vincular');
    });
    await t.test('el móvil entra con el QR', async () => {
      await pulsa('Mostrar el código'); await hasta(() => ui.evalua('!!document.querySelector(".enl-qr svg path")')); await foto('3-qr');
      const r = await movil.canjea(await ui.evalua('enlaceQr.texto')); assert.ok(r.ok, r.error);
      await hasta(async () => /Nothing Phone/.test(await cuerpo())); assert.match(await cuerpo(), /Conectado/);
      const guardado = fs.readFileSync(path.join(app.perfil, 'naviris-enlace.json'), 'utf8');
      assert.ok(!guardado.includes(datos.clave.toString('base64')) && JSON.parse(guardado).enc, 'la clave se guarda cifrada');
    });
    await t.test('el móvil ve las pestañas, menos las de un espacio con contraseña', async () => {
      await ui.evalua(`createTab(${JSON.stringify(srv.url + '/uno')}); true`);
      await hasta(() => pc()?.pestanas.some((p) => p.t === 'Página uno' && p.act));
      await ui.evalua(`(() => { const e = { id: 'esp-x', nombre: 'Secreto', bloqueado: true }; espacios.push(e); const x = createTab(${JSON.stringify(srv.url + '/dos')}, false); x.espacio = 'esp-x'; renderTabs(true); return true; })()`);
      await espera(4000); assert.ok(!pc().pestanas.some((p) => p.u.endsWith('/dos')), 'la del espacio protegido no sale');
      await ui.evalua('(() => { closeTab(tabs.find((x) => x.espacio === "esp-x").id); espacios.pop(); renderTabs(true); return true; })()');
    });
    await t.test('una página enviada desde el móvil se abre de fondo', async () => {
      const activa = await ui.evalua('activeId');
      assert.equal(await movil.envia(pc().d, { k: 'enlace', u: srv.url + '/dos', t: 'Página dos' }, true), 'entregado');
      await hasta(() => ui.evalua('tabs.some((x) => (x.url || "").endsWith("/dos"))')); assert.equal(await ui.evalua('activeId'), activa);
    });
    let audio;
    await t.test('mando a distancia de lo que suena, y seguirlo en el móvil', async () => {
      await movil.envia(pc().d, { k: 'orden', a: 'abrir', u: srv.url + '/concierto' });
      const w = await hasta(async () => (await lista()).find((x) => x.type === 'webview' && x.url.endsWith('/concierto'))); audio = await conecta(w.webSocketDebuggerUrl);
      await hasta(() => audio.evalua('document.getElementById("a")?.readyState > 0'));
      await audio.envia('Runtime.evaluate', { expression: 'document.getElementById("a").currentTime = 20; document.getElementById("a").play()', userGesture: true });
      await hasta(() => pc().medio && !pc().medio.pausa); assert.equal(pc().medio.tit, 'Concierto en directo'); assert.equal(pc().medio.dur, 90); assert.ok(pc().medio.pos >= 19.5);
      const orden = (a, v) => movil.envia(pc().d, { k: 'orden', a, v, tab: pc().medio.id });
      await orden('pausa'); await hasta(() => audio.evalua('document.getElementById("a").paused'));
      await orden('ir', 50); await hasta(() => audio.evalua('Math.abs(document.getElementById("a").currentTime - 50) < 1'));
      await orden('salta', -10); await hasta(() => audio.evalua('Math.abs(document.getElementById("a").currentTime - 40) < 1'));
      await orden('vol', 0.3); await hasta(() => audio.evalua('Math.abs(document.getElementById("a").volume - .3) < .01'));
      await orden('play'); await hasta(() => audio.evalua('!document.getElementById("a").paused'));
      await movil.envia(pc().d, { k: 'pide-seguir', tab: '' });
      const s = await de('seguir'); assert.ok(s.u.endsWith('/concierto') && s.pos >= 39 && s.pos < 50, JSON.stringify(s));
      await hasta(() => audio.evalua('document.getElementById("a").paused'));
    });
    await t.test('seguir en el ordenador lo que se veía en el móvil', async () => {
      await ui.evalua('closeTab(tabs.find((x) => (x.url || "").endsWith("/concierto")).id); true'); audio.cierra(); await espera(400);
      await movil.envia(pc().d, { k: 'seguir', u: srv.url + '/concierto', t: 'Concierto', pos: 62 }, true);
      const w = await hasta(async () => (await lista()).find((x) => x.type === 'webview' && x.url.endsWith('/concierto'))); audio = await conecta(w.webSocketDebuggerUrl);
      await hasta(() => audio.evalua('(() => { const a = document.getElementById("a"); return a && !a.paused && a.currentTime > 61 && a.currentTime < 75; })()'));
      await ui.evalua('closeTab(tabs.find((x) => (x.url || "").endsWith("/concierto")).id); true'); audio.cierra();
    });
    await t.test('lo del móvil se ve y se maneja desde el panel', async () => {
      movil.pon({ pestanas: [{ id: '1', u: 'https://www.youtube.com/watch?v=abc', t: 'Cómo se hace un navegador', act: true }, { id: '2', u: 'https://es.wikipedia.org/wiki/Iris', t: 'Iris (anatomía) - Wikipedia' }], medio: { id: '1', tit: 'Cómo se hace un navegador', sitio: 'youtube.com', u: 'https://www.youtube.com/watch?v=abc', pos: 125, dur: 600, pausa: false, vol: 1 } });
      await hasta(async () => /Cómo se hace un navegador/.test(await cuerpo()) && /Wikipedia/.test(await cuerpo())); await foto('4-aparato');
      await pulsa('Pausar'); const o = await de('orden'); assert.equal(o.a, 'pausa'); assert.equal(o.tab, '1');
      await pulsa('Seguir viéndolo aquí'); await de('pide-seguir');
      await ui.evalua('activateTab(tabs.find((x) => (x.url || "").endsWith("/uno")).id); true'); await ui.evalua('toggleEnlace(true); true');
      await pulsa('Esta página'); assert.ok((await de('enlace')).u.endsWith('/uno'));
      await pulsa('Texto'); await foto('5-texto');
      await ui.evalua('(() => { document.querySelector(".enl-area").value = "hola móvil"; return true; })()'); await pulsa('Enviar a'); assert.equal((await de('texto')).x, 'hola móvil');
    });
    await t.test('archivos en los dos sentidos', async () => {
      const f = path.join(dir, 'foto.jpg'), b = crypto.randomBytes(900000); fs.writeFileSync(f, b);
      assert.deepEqual(await ui.evalua(`navirisApp.enlace.archivos(${JSON.stringify(datos && movil.resumen().id)}, [${JSON.stringify(f)}])`), { ok: true });
      await hasta(() => fs.existsSync(path.join(delMovil, 'foto.jpg'))); assert.ok(fs.readFileSync(path.join(delMovil, 'foto.jpg')).equals(b));
      assert.deepEqual(await movil.mandaArchivo(pc().d, f), { ok: true });
      await hasta(() => fs.existsSync(path.join(bajadas, 'foto.jpg'))); assert.ok(fs.readFileSync(path.join(bajadas, 'foto.jpg')).equals(b));
      if (process.platform === 'win32') await hasta(() => /ZoneId=3/.test(fs.readFileSync(path.join(bajadas, 'foto.jpg:Zone.Identifier'), 'utf8')));
      await hasta(async () => /foto\.jpg/.test(await cuerpo())); await foto('6-recibido');
    });
    await t.test('salir de la cuenta borra la clave de este equipo', async () => {
      await ui.evalua('document.getElementById("acc-logout").click()');
      await hasta(() => JSON.parse(fs.readFileSync(path.join(app.perfil, 'naviris-enlace.json'), 'utf8')).enc === null);
      await hasta(() => !pc().online);
      assert.ok(!srv.visto.some((l) => /Página|Concierto|hola móvil|foto\.jpg/.test(l)), 'el servidor no ve nada legible');
    });
  } finally { movil.cierra(); await app.cierra(); srv.cierra(); fs.rmSync(dir, { recursive: true, force: true }); }
});
