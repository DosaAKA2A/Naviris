// e2e: AutoClaim sobre un canal de Twitch de mentira servido como www.twitch.tv.
// Silencia, baja a la calidad mínima (también tras navegar a otro canal sin recargar,
// como en un raid), reclama el cofre y los drops una sola vez cada uno y la cuenta
// de la pestaña sobrevive a una recarga de la página.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { arranca, conecta, lista, hasta, espera, RAIZ } = require('./naviris');

const PAGINA = fs.readFileSync(path.join(__dirname, 'paginas', 'twitch-canal.html'));
const CANAL = 'https://www.twitch.tv/naviris-prueba';
const FFMPEG = path.join(RAIZ, 'resources', 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');

// Dos streams de prueba de 4 s: 720p y 160p (VP8, lo reproduce cualquier Chromium)
function videos() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'naviris-e2e-video-'));
  const out = {};
  for (const [nombre, tam] of [['v720', '1280x720'], ['v160', '284x160']]) {
    const f = path.join(dir, nombre + '.webm');
    execFileSync(FFMPEG, ['-loglevel', 'error', '-f', 'lavfi', '-i', `testsrc=size=${tam}:rate=15`, '-t', '4', '-c:v', 'libvpx', '-b:v', '200k', f]);
    out[nombre] = fs.readFileSync(f);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  return out;
}

const rutas = (vid) => [['https://www.twitch.tv/naviris-*', (url) => {
  const m = url.match(/\/(v720|v160)\.webm$/);
  return m ? { cuerpo: vid[m[1]], tipo: 'video/webm' } : { cuerpo: PAGINA, tipo: 'text/html; charset=utf-8' };
}]];
const SALTA = !fs.existsSync(FFMPEG) && 'falta resources/bin/ffmpeg (npm run fetch-bin)';

/* El panel, con los mismos botones que usa la persona (que se puede tocar y arrastrar de verdad lo prueba
   autoclaim-panel.test.js). Los canales se nombran por el final: 'fondo' es naviris-prueba-fondo. */
async function panelDe(nav) {
  await nav.ui.evalua(`window.P = {
    ficha: (c) => [...document.querySelectorAll('#loot-panel .ac-ficha:not(.se-va)')].find((f) => f.dataset.canal === c),
    abre(c) { const f = P.ficha(c), otra = document.querySelector('#loot-panel .ac-ficha.abierta'); if (otra === f) return; if (otra) otra.querySelector('.ac-plato').click(); f.querySelector('.ac-plato').click(); },
    opcion(c, op) { P.abre(c); document.querySelector('#loot-panel .ac-opciones [data-op="' + op + '"]').click(); return 1; },
    // Deja así el canal que tienes delante: apagado, lo enciende; reclamando, abre su cara y lo cambia
    modo(m) { const c = canalTwitch(activeTab().url), f = P.ficha(c); if (f.dataset.estado !== 'espera') return P.opcion(c, m); f.querySelector(m === 'fondo' ? '.ac-aparte' : '.ac-plato').click(); return 1; }
  }, 1`);
  const canal = (c) => JSON.stringify('naviris-prueba' + (c ? '-' + c : '')), abre = () => nav.ui.evalua('toggleLootPanel(true), 1');
  return {
    abre,
    modo: async (m) => { await abre(); return nav.ui.evalua(`P.modo('${m}')`); },
    opcion: async (c, op) => { await abre(); return nav.ui.evalua(`P.opcion(${canal(c)}, '${op}')`); },
    opciones: async (c) => { await abre(); return nav.ui.evalua(`(P.abre(${canal(c)}), [...document.querySelectorAll('#loot-panel .ac-opciones button[data-op]')].map((b) => b.dataset.op).join())`); },
    etiqueta: (c) => nav.ui.evalua(`P.ficha(${canal(c)}).querySelector('.ac-pildora .ac-capa:last-child').textContent.trim()`),
    pulsa: async (c) => { await abre(); return nav.ui.evalua(`(P.ficha(${canal(c)}).querySelector('.ac-pildora').click(), 1)`); },   // el botón de su aro: «Cambiar», «Traer aquí»…
    // Cada canal con cómo está, y la frase de abajo
    veo: () => nav.ui.evalua(`[...document.querySelectorAll('#loot-panel .ac-ficha:not(.se-va)')].map((f) => f.dataset.canal.replace(/^naviris-prueba-?/, '') + ' ' + f.dataset.estado).sort().join(', ') + ' | ' + document.querySelector('#loot-panel .ac-frase .ac-capa:last-child').innerText.replace(/\\s+/g, ' ')`)
  };
}

test('AutoClaim en un canal de Twitch', { timeout: 180000, skip: SALTA }, async (t) => {
  const vid = videos();
  const nav = await arranca();
  t.after(() => nav.cierra());
  const web = await nav.abre(CANAL, rutas(vid));
  const pestana = (expr) => nav.ui.evalua(`(() => { const t = tabs.find((x) => /twitch\\.tv/.test(x.url)); return ${expr}; })()`);
  const alto = () => web.evalua('document.querySelector("video").videoHeight');
  const registro = (que) => web.evalua(`window.__registro.filter((x) => x === ${JSON.stringify(que)}).length`);
  const reclamos = () => pestana('t.twitchClaims || 0');

  await hasta(async () => (await alto()) === 720, 10000);
  await pestana('(activateAutoLoot(t), 1)');

  // Silenciada y en la calidad mínima, sin dejar el 160p como calidad global
  assert.strictEqual(await pestana('t.muted && t.webview.isAudioMuted()'), true);
  await hasta(async () => (await alto()) === 160, 10000);
  await hasta(() => web.evalua('localStorage.getItem("video-quality") === null'), 5000);

  await hasta(() => web.evalua('document.getElementById("menu").hidden'), 3000);   // no deja el menú abierto

  // Cofre de puntos: un clic, un reclamo, con el saldo de puntos (no el de Bits)
  await web.evalua('window.__ponCofre()');
  await hasta(async () => (await reclamos()) === 1, 9000);
  await espera(2500);
  assert.strictEqual(await registro('cofre'), 1);
  assert.strictEqual(await reclamos(), 1);
  const ultimo = JSON.parse(await nav.ui.evalua('JSON.stringify(loot[0])'));
  assert.strictEqual(ultimo.kind, 'points');
  assert.strictEqual(ultimo.balance, 1250);
  assert.strictEqual(ultimo.channel, 'twitch.tv/naviris-prueba');

  // Drop: el botón se queda en pantalla y aun así se pulsa y se cuenta una vez
  await web.evalua('window.__ponDrop()');
  await hasta(async () => (await reclamos()) === 2, 9000);
  for (let i = 0; i < 3; i++) { await web.evalua('window.__toca()'); await espera(1200); }
  assert.strictEqual(await registro('drop'), 1);
  assert.strictEqual(await reclamos(), 2);

  // Otro canal sin recargar (raid): el stream nuevo llega en 720p y vuelve a bajar
  await web.evalua('window.__otroCanal()');
  await hasta(async () => (await alto()) === 720, 10000);
  await hasta(async () => (await alto()) === 160, 20000);
  assert.strictEqual(await pestana('t.autoLoot && t.muted'), true);

  // Recarga de la página: la cuenta de la pestaña no vuelve a empezar
  await pestana('(t.webview.reload(), 1)');
  await hasta(() => web.evalua('document.readyState === "complete" && typeof window.__ponCofre === "function" && window.__registro.length === 0'), 15000);
  await espera(1000);
  await web.evalua('window.__ponCofre()');
  await hasta(async () => (await reclamos()) === 3, 10000);

  // «Viéndolo» con el AutoClaim en marcha: vuelven la calidad y el sonido, y sigue reclamando
  const { modo } = await panelDe(nav);
  await modo('viendo');
  await hasta(async () => (await alto()) === 720, 12000);
  await hasta(() => pestana('t.autoLoot && !t.lowRes && !t.muted && !t.webview.isAudioMuted()'), 5000);
  await web.evalua('document.querySelector("video").pause()');
  await espera(17000);   // dos vueltas del reloj
  assert.strictEqual(await alto(), 720);
  assert.strictEqual(await web.evalua('document.querySelector("video").paused'), true, 'viéndolo, su pausa se respeta');
  await web.evalua('document.querySelector("video").play().then(() => 1)');
  // De vuelta a «De fondo»: baja y calla otra vez, sin apagarlo
  await modo('fondo');
  await hasta(async () => (await alto()) === 160, 20000);
  assert.strictEqual(await pestana('t.muted && t.autoLoot'), true);
  await espera(2000);
  // Sube la calidad a mano, con clics de verdad: se respeta y pasa solo a «Viéndolo»
  const pulsa = async (sel) => { const [x, y] = await hasta(() => web.evalua(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); const r = e && e.getBoundingClientRect(); return r && r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; })()`), 5000); await web.clic(x, y); };
  await pulsa('[data-a-target="player-settings-button"]');
  await pulsa('[data-a-target="player-settings-menu-item-quality"]');
  await pulsa('[data-a-target="player-settings-submenu-quality-option"]:nth-child(2) input');
  await hasta(() => pestana('t.autoLoot && !t.lowRes && !t.muted'), 5000);
  await espera(10000);
  assert.strictEqual(await alto(), 720);
  // Llega de otra ventana con el AutoClaim puesto: sigue contando y en su modo
  assert.strictEqual(await nav.ui.evalua(`(() => { const n = createTab('https://www.twitch.tv/naviris-otra'); retomaClaim(n, { viendo: false, n: 7, desde: 5 }); const r = [n.autoLoot, n.lowRes, n.muted, n.twitchClaims, n.lootStart, tabs.filter((x) => x.autoLoot).length].join(); closeTab(n.id); return r; })()`), 'true,true,true,7,5,2');
  // Con dos ya en marcha no se apaga ninguno por sorpresa: la que llega se queda sin él y lo dice
  assert.strictEqual(await nav.ui.evalua(`(() => { const n = ['a', 'b'].map((x) => createTab('https://www.twitch.tv/naviris-' + x)); for (const x of n) retomaClaim(x, { viendo: false, n: 7, desde: 5 });
    const r = [...n.map((x) => !!x.autoLoot), !!n[1].muted, tabs.filter((x) => x.autoLoot).length, els.toast.textContent].join(); n.forEach((x) => closeTab(x.id)); return r; })()`), 'true,false,false,2,AutoClaim ya está en dos canales de esta ventana: en este se ha apagadoCambiar');
});

// Dosa, 2026-12-25: «¿y si quiere ver un directo y tener otro con AutoClaim en otra pestaña?»
test('dos directos a la vez: reclaman los dos sin estorbarse, y el panel dice cuál es cuál', { timeout: 400000, skip: SALTA }, async (t) => {
  const vid = videos(), nav = await arranca();
  t.after(() => nav.cierra());
  // est: AutoClaim, de fondo, callada (según la interfaz y de verdad) y reclamos
  const abre = async (nombre) => {
    const web = await nav.abre(CANAL + nombre, rutas(vid)), id = await nav.ui.evalua('activeId');
    return { web, id, alto: () => web.evalua('document.querySelector("video").videoHeight'), cofres: () => web.evalua('window.__registro.filter((x) => x === "cofre").length'),
      est: () => nav.ui.evalua(`(() => { const t = tabs.find((x) => x.id === ${id}); return [!!t.autoLoot, !!t.lowRes, !!t.muted, t.webview.isAudioMuted(), t.twitchClaims || 0].join(); })()`) };
  };
  const llega = (fn, valor, ms = 12000) => hasta(async () => (await fn()) === valor, ms).catch(async () => assert.strictEqual(await fn(), valor));
  const panel = await panelDe(nav), { modo } = panel;

  const fondo = await abre('-fondo');
  await llega(fondo.alto, 720);
  await modo('fondo');   // «Dejarlo de fondo» ya lo enciende
  await llega(fondo.alto, 160);
  const visto = await abre('-visto');   // y este se queda delante
  await llega(visto.alto, 720);

  // Mientras no lo actives aquí, al que ves no se le toca nada, tampoco su cofre
  await fondo.web.evalua('window.__ponCofre()'); await visto.web.evalua('window.__ponCofre()');
  await llega(fondo.est, 'true,true,true,true,1');
  await espera(9000);   // otra vuelta del reloj
  assert.strictEqual(await visto.est(), 'false,false,false,false,0');
  assert.deepStrictEqual([await visto.alto(), await visto.cofres(), await fondo.alto()], [720, 0, 160]);

  // Desde el que ves se activa también aquí, y el de fondo sigue
  await panel.abre();
  assert.strictEqual(await panel.veo(), 'fondo fondo, visto espera | Caben los dos a la vez');
  await modo('viendo');
  await llega(visto.est, 'true,false,false,false,1');   // su cofre seguía ahí
  await espera(6000);
  await fondo.web.evalua('window.__ponCofre()'); await visto.web.evalua('window.__ponCofre()');
  await llega(fondo.est, 'true,true,true,true,2'); await llega(visto.est, 'true,false,false,false,2');
  assert.deepStrictEqual([await visto.alto(), await fondo.alto()], [720, 160]);
  assert.strictEqual(await nav.ui.evalua('loot.map((l) => l.channel.split("-").pop()).sort().join()'), 'fondo,fondo,visto,visto', 'cada cofre, en el historial de su canal');
  // Los dos en el panel, y el modo solo se cambia en el que tienes delante
  await panel.abre();
  assert.strictEqual(await panel.veo(), 'fondo fondo, visto viendo | Puntos en los dos, drops en uno a la vez');
  assert.deepStrictEqual([await panel.opciones('fondo'), await panel.opciones('visto')], ['ir,apagar', 'viendo,fondo,apagar']);

  await t.test('en pantalla dividida, cada uno con sus modos', async () => {
    await nav.ui.evalua(`dividirCon(tabs.find((x) => x.id === ${fondo.id})), 1`);
    assert.deepStrictEqual([await panel.opciones('fondo'), await panel.opciones('visto')], ['viendo,fondo,apagar', 'viendo,fondo,apagar']);
    await panel.opcion('fondo', 'viendo');   // el de fondo, que ahora está en la otra mitad
    await llega(fondo.est, 'true,false,false,false,2'); await llega(fondo.alto, 720);
    assert.strictEqual(await visto.est(), 'true,false,false,false,2');
    await panel.opcion('fondo', 'fondo'); await llega(fondo.alto, 160); await llega(fondo.est, 'true,true,true,true,2');
    await nav.ui.evalua('salirDivision(), 1');
  });

  // Un tercero: se elige a cuál sustituye, y al otro no se le toca
  const otro = await abre('-otro');
  await llega(otro.alto, 720); await panel.abre();
  assert.strictEqual(await panel.veo(), 'fondo fondo, otro bandeja, visto viendo | ');
  assert.match(await nav.ui.evalua('els.lootPanel.textContent'), /Solo caben dos. ¿Cuál cambias\?/);
  assert.deepStrictEqual([await panel.etiqueta('fondo'), await panel.etiqueta('visto')], ['Cambiar', 'Cambiar']);
  await panel.pulsa('fondo');
  await llega(otro.est, 'true,false,false,false,0');
  await espera(4000);
  assert.strictEqual(await fondo.est(), 'false,false,true,true,0', 'no se ve: sigue callado');
  assert.strictEqual(await visto.est(), 'true,false,false,false,2');
  assert.deepStrictEqual([await otro.alto(), await visto.alto(), await fondo.alto()], [720, 720, 160]);
  // Al abrirlo recupera su sonido y su calidad
  await nav.ui.evalua(`activateTab(${fondo.id}), 1`);
  await llega(fondo.est, 'false,false,false,false,0');
  await llega(fondo.alto, 720);
  assert.strictEqual(await otro.est(), 'true,false,false,false,0', 'y los otros siguen reclamando');

  // Volver a uno que está de fondo: el aviso dice por qué no se oye y lo devuelve todo con un clic
  await panel.pulsa('otro'); await modo('fondo');
  await llega(fondo.alto, 160);
  const aviso = () => nav.ui.evalua('els.toast.classList.contains("show") && els.toast.querySelector("button")?.textContent || ""');
  await nav.ui.evalua(`activateTab(${visto.id}), 1`); assert.strictEqual(await aviso(), '');
  await nav.ui.evalua(`activateTab(${fondo.id}), 1`); assert.strictEqual(await aviso(), 'Lo estoy viendo');
  await nav.ui.evalua(`activateTab(${visto.id}), 1`); assert.strictEqual(await aviso(), '', 'al irse de la pestaña, se va');
  await nav.ui.evalua(`activateTab(${fondo.id}), els.toast.querySelector('button').click(), 1`);
  await llega(fondo.est, 'true,false,false,false,0'); await llega(fondo.alto, 720);
  // Y darle al altavoz de la pestaña hace lo mismo
  await modo('fondo'); await llega(fondo.alto, 160); await espera(1500);
  await nav.ui.evalua('toggleMute(activeTab()), 1');
  await llega(fondo.est, 'true,false,false,false,0'); await llega(fondo.alto, 720);

  await t.test('cambian de calidad por turnos, y la mínima no se queda para los directos que abras después', async () => {
    await espera(2000);
    await nav.ui.evalua(`(() => { for (const id of [${fondo.id}, ${visto.id}]) enModoClaim(tabs.find((x) => x.id === id), 'fondo'); return 1; })()`);
    await llega(fondo.alto, 160, 20000); await llega(visto.alto, 160, 20000); await espera(2000);
    const horas = await Promise.all([fondo, visto].map((x) => x.web.evalua('window.__horas.at(-1)')));
    const [uno, dos] = horas.sort((x, y) => x[0] - y[0]);
    assert.ok(dos[0] - uno[1] >= 1400, 'el segundo abre su menú cuando el primero ha acabado: ' + (dos[0] - uno[1]) + ' ms');
    assert.strictEqual(await visto.web.evalua('localStorage.getItem("video-quality")'), null);
    await nav.ui.evalua(`activateTab(${visto.id}), enModoClaim(activeTab(), 'viendo'), 1`); await llega(visto.alto, 720, 20000);
    await nav.ui.evalua(`activateTab(${fondo.id}), enModoClaim(activeTab(), 'viendo'), 1`); await llega(fondo.alto, 720, 20000);
  });
  await t.test('el mismo canal en otra pestaña no cuenta como otro: se pasa a esta con lo que llevaba', async () => {
    const copia = await abre('-visto'); await llega(copia.alto, 720); await panel.abre();
    assert.strictEqual(await panel.veo(), 'fondo viendo, visto viendo | Lo tienes encendido en otra pestaña');
    assert.strictEqual(await panel.etiqueta('visto'), 'Traer aquí');
    await panel.pulsa('visto'); await llega(copia.est, 'true,false,false,false,2');
    assert.strictEqual(await visto.est(), 'false,false,false,false,0');
    // «Apagar» en su cara apaga ese y deja el otro
    await panel.opcion('visto', 'apagar');
    assert.strictEqual(await copia.est(), 'false,false,false,false,0');
    assert.strictEqual(await fondo.est(), 'true,false,false,false,0');
    await nav.ui.evalua(`closeTab(${copia.id}), activateTab(${fondo.id}), 1`);
  });
  await t.test('de radio: con sonido desde otra pestaña, el aviso no dice que está sin él', async () => {
    await modo('fondo'); await llega(fondo.alto, 160);
    await nav.ui.evalua(`activateTab(${visto.id}), toggleMute(tabs.find((x) => x.id === ${fondo.id})), 1`);
    assert.strictEqual(await fondo.est(), 'true,true,false,false,0', 'sigue de fondo, pero suena');
    await nav.ui.evalua(`activateTab(${fondo.id}), 1`);
    assert.doesNotMatch(await nav.ui.evalua('els.toast.textContent'), /sin sonido/);
  });
  await t.test('al cerrar su pestaña desde otra, el icono se apaga y el panel se entera', async () => {
    await nav.ui.evalua(`activateTab(${visto.id}), 1`); await espera(400);   // al coger el foco la página, el panel se cierra
    await panel.abre();
    assert.strictEqual(await panel.veo(), 'fondo fondo, visto espera | Caben los dos a la vez');
    await nav.ui.evalua(`closeTab(${fondo.id}), 1`);
    assert.strictEqual(await nav.ui.evalua('els.sbLoot.classList.contains("collecting")'), false);
    assert.strictEqual(await panel.veo(), 'visto espera | ');
  });
  await t.test('al sacarla a otra pantalla sigue, y allí el aviso dice por qué no se oye', async () => {
    await modo('fondo'); await visto.web.evalua('window.__ponCofre()'); await llega(visto.est, 'true,true,true,true,1');
    const ventanas = async () => (await lista()).filter((x) => x.type === 'page' && /index\.html/.test(x.url)), antes = (await ventanas()).map((x) => x.id);
    const [x, y] = await nav.ui.evalua(`(() => { const r = document.querySelector('#tabstrip .tab[data-tab-id="${visto.id}"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    const raton = (type, a, b) => nav.ui.envia('Input.dispatchMouseEvent', { type, x: a, y: b, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    await raton('mousePressed', x, y);
    for (let i = 1; i <= 12; i++) { await raton('mouseMoved', x + 4 * i, y + 20 * i); await espera(12); }
    await espera(200); await raton('mouseReleased', x + 48, y + 240);
    const nueva = await hasta(async () => (await ventanas()).find((v) => !antes.includes(v.id)), 15000), ui2 = await conecta(nueva.webSocketDebuggerUrl);
    t.after(() => ui2.cierra());
    const alli = await hasta(() => ui2.evalua('(() => { const x = typeof tabs !== "undefined" && tabs.find((q) => q.autoLoot); return x && x.webview ? [!!x.lowRes, !!x.muted, x.twitchClaims].join() : ""; })()'), 15000);
    assert.strictEqual(alli, 'true,true,1');
    assert.match(await ui2.evalua('els.toast.classList.contains("show") ? els.toast.textContent : ""'), /de fondo.*Lo estoy viendo/);
  });
});

test('un drop con dos canales de la misma cuenta: lo reclama una sola página oculta y se cuenta una vez', { timeout: 300000, skip: !!process.env.NAVIRIS_EXE && 'el gancho de Electron (-r) solo entra con el código, no con el programa compilado' }, async (t) => {
  const nav = await arranca([], ['-r', path.join(__dirname, 'drops-falsos.js')]); t.after(() => nav.cierra());
  const abre = async (n) => { const w = await nav.abre(CANAL + n, []); assert.strictEqual(await w.evalua('typeof window.__ponDrop'), 'function'); return w; };   // la sirve el gancho
  const a = await abre('-a');
  await a.evalua('document.cookie = "auth-token=abc123; path=/", 1');
  await nav.ui.evalua('activateAutoLoot(activeTab(), "fondo"), 1');
  const b = await abre('-b');
  await nav.ui.evalua('activateAutoLoot(activeTab(), "viendo"), 1');
  const api = async (que) => JSON.parse(await b.evalua(`fetch('https://gql.twitch.tv/${que}').then((r) => r.text())`));
  const drops = () => nav.ui.evalua('loot.filter((l) => l.kind === "drop").map((l) => l.channel + "|" + l.name).join()');
  const cuenta = () => nav.ui.evalua('tabs.reduce((n, t) => n + (t.twitchClaims || 0), 0)');

  await api('pon?drop=Casco%20de%20prueba');
  await hasta(async () => (await drops()) === 'twitch.tv|Casco de prueba', 60000);   // sin canal: no se sabe cuál lo ha dado
  await espera(30000);   // los dos vuelven a mirar el inventario, y ya no hay nada
  const e = await api('estado');
  assert.deepStrictEqual([await cuenta(), e.reclamados, e.inventarios], [1, ['Casco de prueba'], 1]);
  assert.strictEqual(await nav.ui.evalua('document.querySelectorAll("webview.agent-hidden").length'), 0, 'la página oculta se cierra sola');
  // El aviso del siguiente sale en los dos directos y cada página pulsa el suyo: es un drop, no dos
  await a.evalua('window.__ponDrop()'); await b.evalua('window.__ponDrop()');
  for (const x of [a, b]) await hasta(() => x.evalua('window.__registro.filter((y) => y === "drop").length === 1'), 12000);
  await espera(6000);
  assert.strictEqual(await cuenta(), 2);

  // Lo que Twitch rechaza no se cuenta como cobrado, y se dice (en la cuenta de Dosa los rechazaba todos)
  const aviso = () => nav.ui.evalua('els.toast.classList.contains("show") ? els.toast.textContent : ""');
  await api('pon?rechaza=1'); await b.evalua('window.__ponCofre()');
  await hasta(async () => /no ha dejado cobrar los puntos en naviris-prueba-b/.test(await aviso()), 20000);
  const panel = await panelDe(nav); await panel.abre();
  assert.strictEqual(await panel.veo(), 'a fondo, b viendo | Twitch no ha dejado cobrar el último cofre. Recarga la pestaña o cóbralo a mano.');
  assert.strictEqual(await panel.etiqueta('b'), 'Recargar');
  await nav.ui.evalua('vezDrops.clear(), 1'); await api('pon?drop=Escudo');
  await hasta(async () => /no ha dejado reclamar un drop.*Abrir inventario/.test(await aviso()), 70000);
  assert.deepStrictEqual([await cuenta(), (await api('estado')).reclamados], [2, ['Casco de prueba']]);
  // Y cuando vuelve a aceptarlos, se cuenta y se quita el aviso
  await api('pon?rechaza=0&drop='); await espera(3000); await b.evalua('window.__ponCofre()');
  await hasta(async () => (await cuenta()) === 3, 20000);
  assert.doesNotMatch(await panel.veo(), /no ha dejado/);
  assert.strictEqual(await nav.ui.evalua('loot[0].balance'), 1300, 'el saldo que dice Twitch');
});

test('AutoClaim devuelve TU calidad, también tras los anuncios y con cambios rápidos', { timeout: 280000, skip: SALTA }, async (t) => {
  const nav = await arranca(); t.after(() => nav.cierra());
  const web = await nav.abre(CANAL, rutas(videos()));
  const calidad = () => web.evalua('window.__calidad()'), est = () => nav.ui.evalua('(() => { const t = activeTab(); return [!!t.autoLoot, !!t.lowRes, !!t.muted].join(); })()');
  const llega = (fn, valor, ms = 12000) => hasta(async () => (await fn()) === valor, ms).catch(async () => assert.strictEqual(await fn(), valor));
  const { modo } = await panelDe(nav);
  // Elegir una calidad a mano, con clics de verdad
  const elige = async (n) => {
    for (const sel of ['[data-a-target="player-settings-button"]', '[data-a-target="player-settings-menu-item-quality"]', `[data-a-target="player-settings-submenu-quality-option"]:nth-child(${n}) input`]) {
      const [x, y] = await hasta(() => web.evalua(`(() => { const e = document.querySelector(${JSON.stringify(sel)}), r = e && e.getBoundingClientRect(); return r && r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; })()`), 5000);
      await web.clic(x, y);
    }
    await web.evalua('document.querySelector(\'[data-a-target="player-settings-button"]\').click(), 1');   // cierra el menú
  };
  await hasta(() => web.evalua('document.querySelector("video").videoHeight === 720'), 10000);

  await t.test('vuelve la que tenía puesta, no «Automática»', async () => {
    await elige(2); assert.strictEqual(await calidad(), '720p');
    await modo('fondo'); await llega(calidad, '160p'); await espera(2000);
    await modo('viendo'); await llega(calidad, '720p');
    await espera(2000);
  });
  await t.test('si pilla una pausa publicitaria larga, vuelve al acabar', async () => {
    await modo('fondo'); await llega(calidad, '160p'); await espera(2000);
    await web.evalua('window.__anuncio(22000), 1'); await modo('viendo');
    await llega(calidad, '720p', 40000); await espera(2000);
  });
  await t.test('si mientras tanto la elige la persona, se queda la suya', async () => {
    await modo('fondo'); await llega(calidad, '160p'); await espera(2000);
    await web.evalua('window.__anuncio(3000), 1'); await modo('viendo'); await espera(3300);
    await elige(1); assert.strictEqual(await calidad(), 'Automática');
    await espera(9000); assert.strictEqual(await calidad(), 'Automática');
  });
  await t.test('si al cambiar la calidad Twitch lo deja parado, vuelve a ponerlo en marcha; si lo para la persona, no', async () => {
    const parado = () => web.evalua('document.querySelector("video").paused'), atasca = () => web.evalua('window.__atasca(), 1');
    await espera(2000); await atasca(); await modo('fondo'); await llega(calidad, '160p'); assert.strictEqual(await parado(), true);
    await llega(parado, false, 30000); await espera(1500);
    await atasca(); await modo('viendo'); await llega(calidad, 'Automática'); assert.strictEqual(await parado(), true);
    await llega(parado, false, 20000);
    // Atascado otra vez, pero ahora la persona toca la página: se queda como está
    await modo('fondo'); await llega(calidad, '160p'); await espera(2500);
    await atasca(); await modo('viendo'); await llega(calidad, 'Automática'); await web.clic(400, 300);
    await espera(14000); assert.strictEqual(await parado(), true);
    await web.evalua('document.querySelector(\'[data-a-target="player-play-pause-button"]\').click(), 1');
  });
  await t.test('a clics rápidos acaba siempre como el último', async () => {
    await elige(2);
    for (const fin of ['viendo', 'fondo', 'viendo']) {
      for (const ms of [60, 700, 120, 1500, 90, 400, 2300, 50, 900]) { await modo('fondo'); await espera(ms); await modo('viendo'); await espera(ms / 2); }
      await modo(fin);
      await llega(calidad, fin === 'fondo' ? '160p' : '720p', 25000); await espera(6000);
      assert.deepStrictEqual([await calidad(), await est(), await web.evalua('document.getElementById("menu").hidden')], fin === 'fondo' ? ['160p', 'true,true,true', true] : ['720p', 'true,false,false', true], 'acabando en ' + fin);
    }
  });
});

test('la rueda cierra pestañas aunque la barra tenga scroll, y no las fijadas', { timeout: 90000 }, async (t) => {
  const nav = await arranca(); t.after(() => nav.cierra());
  await nav.ui.evalua('for (let i = 0; i < 4; i++) createTab(); setPinned(tabs[0], true); 1'); await espera(500);
  const rueda = async (sel) => {
    const [x, y] = await nav.ui.evalua(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await nav.ui.envia('Input.dispatchMouseEvent', { type, x, y, ...(type === 'mouseMoved' ? {} : { button: 'middle', clickCount: 1 }) });
    await espera(500);
    return nav.ui.evalua('tabs.length');
  };
  const n = await nav.ui.evalua('tabs.length');
  assert.strictEqual(await rueda('#tabstrip .tab:not(.pinned):not(.active)'), n - 1);
  assert.strictEqual(await rueda('#tabstrip .tab.active'), n - 2);
  assert.strictEqual(await rueda('#tabstrip .tab.pinned'), n - 2);
});
