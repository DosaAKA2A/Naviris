// e2e: el panel de AutoClaim («dos asientos») con ratón, arrastre y teclado de verdad. Las pestañas son de
// mentira (sin página detrás): aquí se prueba el panel; que reclame de verdad, en autoclaim.test.js.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { arranca, espera } = require('./naviris');

const TECLAS = { Tab: 9, Enter: 13, Escape: 27, ' ': 32, ArrowDown: 40, Delete: 46 };

test('el panel de AutoClaim, a mano', { timeout: 240000 }, async (t) => {
  const nav = await arranca(); t.after(() => nav.cierra());
  const { evalua, envia } = nav.ui, fallos = [];
  nav.ui.en((m) => { if (m.method === 'Runtime.exceptionThrown') fallos.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); });
  await envia('Runtime.enable'); await envia('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  // Escenas: qué pestañas hay, cuál está delante (la última) y qué se ha ganado
  await evalua(`(() => {
    const base = tabs.slice(), T = (id, canal, x) => ({ id, kind: 'web', title: canal ? canal + ' - Twitch' : 'Una web', url: canal ? 'https://www.twitch.tv/' + canal : 'https://example.com/', lastActive: Date.now(), ...x });
    const claim = (n, drops, min, fondo) => ({ autoLoot: true, twitchClaims: n, twitchDrops: drops, lootStart: Date.now() - min * 60000 - 900, lowRes: !!fondo, muted: !!fondo });
    const nora = (x) => T(902, 'nora_juega', x), leo = (x) => T(903, 'leoenvivo', x), web = () => T(901), mesa = () => T(904, 'la_sobremesa');
    const escenas = { fuera: () => [web()], libre: () => [web(), nora()], viendo: () => [web(), nora(claim(10, 1, 134))], fondo: () => [nora(claim(10, 1, 134, true)), web()], segundo: () => [leo(claim(3, 0, 48, true)), nora()],
      dos: () => [leo(claim(3, 0, 48, true)), nora(claim(10, 1, 134))], lleno: () => [nora(claim(10, 1, 134, true)), leo(claim(3, 0, 48, true)), mesa()], repetido: () => [nora(claim(10, 1, 134)), { ...nora(), id: 905 }],
      rechazo: () => [web(), nora({ ...claim(10, 1, 134), claimRechazado: true })] };
    window.escena = (k, ganado = true) => {
      toggleLootPanel(false); const l = escenas[k](); tabs = [...base, ...l]; activeId = l.at(-1).id;
      loot = ganado ? [{ t: Date.now(), kind: 'points', channel: 'twitch.tv/nora_juega', name: '', balance: 48250 }, { t: Date.now() - 1000, kind: 'drop', channel: 'twitch.tv/nora_juega', name: 'Mochila', balance: null }, { t: Date.now() - 864e5, kind: 'points', channel: 'twitch.tv/leoenvivo', name: '', balance: 12900 }] : [];
      renderTabs(); toggleLootPanel(true); els.lootPanel.tabIndex = -1; els.lootPanel.focus({ preventScroll: true }); return 1;
    };
    window.reclaman = () => sesionesClaim().map((s) => canalTwitch(s.url) + ' ' + (s.lowRes ? 'fondo' : 'viendo')).join();
    window.textos = () => { const w = document.createTreeWalker(document.querySelector('.ac-tapa'), 4), l = []; for (let n; (n = w.nextNode());) { if (!n.data.trim() || n.parentElement.closest('.ac-lente')) continue; let ok = true; for (let e = n.parentElement; e && e !== document.body; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.5) { ok = false; break; } } const r = document.createRange(); r.selectNodeContents(n); const q = r.getBoundingClientRect(); if (ok && q.width) l.push([n.data.trim(), q.left, q.top, q.right, q.bottom]); } return l; };
    return 1;
  })()`);
  const nora = '[data-canal=nora_juega] ', leo = '[data-canal=leoenvivo] ', mesa = '[data-canal=la_sobremesa] ';
  const escena = async (k, ganado = true) => { await evalua(`escena('${k}', ${ganado})`); await espera(700); };
  const reclaman = () => evalua('reclaman()'), abierto = () => evalua('!els.lootPanel.classList.contains("hidden")');
  const lee = async () => (await evalua('textos()')).map((x) => x[0]).join(' ').replace(/\s+/g, ' ');
  const centro = async (sel) => { const c = await evalua(`(() => { const e = document.querySelector('#loot-panel ' + ${JSON.stringify(sel)}), r = e && e.getBoundingClientRect(); return r && r.width ? [r.x + r.width / 2, r.y + r.height / 2] : null; })()`); assert.ok(c, 'no está: ' + sel); return c; };
  const raton = (type, x, y, n = 1) => envia('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: n });
  const clic = async (sel, ms = 600) => { const c = await centro(sel); await nav.ui.clic(...c); await espera(ms); };
  const arrastra = async (sel, dx, dy, pasos = 14) => { const [x, y] = await centro(sel); await raton('mousePressed', x, y); for (let i = 1; i <= pasos; i++) { await raton('mouseMoved', x + dx * i / pasos, y + dy * i / pasos); await espera(16); } return async () => { await raton('mouseReleased', x + dx, y + dy); await espera(700); }; };
  const tecla = async (k) => { const b = { key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: TECLAS[k] }; await envia('Input.dispatchKeyEvent', { type: 'keyDown', ...b, ...(k === 'Enter' ? { text: '\r' } : k === ' ' ? { text: ' ' } : {}) }); await envia('Input.dispatchKeyEvent', { type: 'keyUp', ...b }); await espera(120); };
  const tabHasta = async (sel) => { for (let i = 0; i < 25; i++) { await tecla('Tab'); if (await evalua(`!!document.activeElement.closest(${JSON.stringify('#loot-panel ' + sel)})`)) return; } assert.fail('con Tab no se llega a ' + sel); };

  await t.test('encender: tocando la cara, su botón, con el teclado o soltándola en su asiento', async () => {
    await escena('libre'); assert.match(await lee(), /Encender nora_juega Dejarlo de fondo/);
    await clic(nora + '.ac-plato'); assert.strictEqual(await reclaman(), 'nora_juega viendo');
    await escena('libre'); await clic(nora + '.ac-pildora'); assert.strictEqual(await reclaman(), 'nora_juega viendo');
    await escena('libre'); await tabHasta('.ac-plato'); await tecla('Enter'); assert.strictEqual(await reclaman(), 'nora_juega viendo');
    await escena('libre'); await clic(nora + '.ac-aparte'); assert.strictEqual(await reclaman(), 'nora_juega fondo');
    await escena('libre'); let suelta = await arrastra(nora + '.ac-cara', 100, 0); assert.match(await lee(), /Suelta aquí para encender/); await suelta(); assert.strictEqual(await reclaman(), '', 'lejos de su asiento vuelve, apagada');
    suelta = await arrastra(nora + '.ac-cara', 34, 12); await suelta(); assert.strictEqual(await reclaman(), 'nora_juega viendo');
  });
  await t.test('en marcha: cambiar de modo, y apagar con su botón, sacándola de su asiento o con Supr', async () => {
    await escena('dos'); assert.match(await lee(), /9 cofres 1 drop/); assert.match(await lee(), /3 cofres/);
    await clic(nora + '.ac-plato'); assert.match(await lee(), /Desde hace 2 h 14 min con tu sonido y calidad/);
    await clic('.ac-opciones [data-op=fondo]'); assert.strictEqual(await reclaman(), 'nora_juega fondo,leoenvivo fondo'); assert.match(await lee(), /sin sonido, calidad baja/);
    await clic('.ac-opciones [data-op=viendo]'); assert.strictEqual(await reclaman(), 'nora_juega viendo,leoenvivo fondo');
    await clic('.ac-opciones [data-op=apagar]'); assert.strictEqual(await reclaman(), 'leoenvivo fondo');
    await escena('viendo'); await tabHasta('.ac-plato'); await tecla('Enter'); await espera(400); await tecla('ArrowDown'); assert.strictEqual(await reclaman(), 'nora_juega fondo', 'con la flecha');
    await escena('viendo'); const suelta = await arrastra(nora + '.ac-cara', 96, -18); assert.match(await lee(), /Suelta para apagar/); await suelta(); assert.strictEqual(await reclaman(), '');
    await escena('viendo'); await (await arrastra(nora + '.ac-cara', 30, 10))(); assert.strictEqual(await reclaman(), 'nora_juega viendo', 'cerca no se apaga: vuelve');
    const [a, b] = [await centro(nora + '.ac-cara'), await centro(nora + '.ac-plato')]; assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.6, 'y a su sitio exacto');
    await escena('dos'); await tabHasta(leo + '.ac-plato'); await tecla('Delete'); assert.strictEqual(await reclaman(), 'nora_juega viendo');
  });
  await t.test('un segundo canal, y un tercero en lugar de uno', async () => {
    await escena('segundo'); assert.match(await lee(), /Caben los dos a la vez/); await clic(nora + '.ac-plato'); assert.strictEqual(await reclaman(), 'leoenvivo fondo,nora_juega viendo');
    await escena('lleno'); assert.match(await lee(), /Solo caben dos\. ¿Cuál cambias\?/); await clic(leo + '.ac-pildora'); assert.strictEqual(await reclaman(), 'nora_juega fondo,la_sobremesa viendo');
    await escena('lleno'); await (await arrastra(mesa + '.ac-cara', -78, -188, 18))(); assert.strictEqual(await reclaman(), 'leoenvivo fondo,la_sobremesa viendo', 'soltándola encima');
    await escena('lleno'); await (await arrastra(mesa + '.ac-cara', 60, 20))(); assert.strictEqual(await reclaman(), 'nora_juega fondo,leoenvivo fondo', 'en otro sitio no cambia nada');
    await escena('repetido'); assert.match(await lee(), /Traer aquí.*Lo tienes encendido en otra pestaña/); await clic(nora + '.ac-pildora');
    assert.deepStrictEqual(await evalua('sesionesClaim().map((s) => [s.id, s.twitchClaims])'), [[905, 10]], 'con lo que llevaba');
    await escena('fondo'); await clic(nora + '.ac-plato'); await clic('.ac-opciones [data-op=ir]'); assert.strictEqual(await evalua('activeId'), 902); assert.match(await lee(), /De fondo Apagar/, 'y su cara sigue abierta, ya con sus modos');
    // Con una cara abierta, al cambiar de pestaña manda la que tienes delante
    await evalua(`tabs.push({ id: 903, kind: 'web', title: 'leoenvivo - Twitch', url: 'https://www.twitch.tv/leoenvivo' }), activeId = 903, updateLootUI(), 1`); await espera(700); assert.match(await lee(), /Encender leoenvivo.*Caben los dos a la vez/);
  });
  await t.test('sin canal delante, o si Twitch no deja cobrar, dice qué hacer', async () => {
    await escena('fuera', false); assert.match(await lee(), /Todo por ganar.*Entra en un canal de Twitch.*Abrir Twitch/);
    await escena('fondo'); assert.match(await lee(), /Cabe otro canal\. Entra en él y saldrá aquí\./);
    await escena('rechazo'); assert.match(await lee(), /Recargar.*Twitch no ha dejado cobrar el último cofre\. Recarga la pestaña o cóbralo a mano\./);
  });
  await t.test('el historial, por canal; se vacía y se puede deshacer', async () => {
    await escena('dos'); assert.match(await lee(), /2 cofres y 1 drop/); await clic('.ac-total', 900);
    assert.match(await lee(), /nora_juega 1 cofre 48\.250 puntos Mochila hoy, .*leoenvivo 1 cofre 12\.900 puntos/);
    await evalua('apuntaReclamo(activeTab(), { kind: "points", balance: 48300 }), 1'); await espera(500); assert.match(await lee(), /48\.300/, 'y sigue contando mientras lo miras');
    await clic('[data-op=vaciar]'); assert.strictEqual(await evalua('loot.length'), 0); await clic('[data-op=deshacer]'); assert.strictEqual(await evalua('loot.length'), 4);
    await tecla('Escape'); await espera(600); assert.match(await lee(), /Viéndolo/, 'Escape vuelve a los asientos'); assert.strictEqual(await abierto(), true);
    await tecla('Escape'); assert.strictEqual(await abierto(), false, 'y otro cierra el panel');
  });
  await t.test('dos toques seguidos no pulsan lo que acaba de salir debajo', async () => {
    const dos = async (sel) => { const c = await centro(sel); for (const n of [1, 2]) { await raton('mousePressed', ...c, n); await raton('mouseReleased', ...c, n); await espera(45); } await espera(700); };
    await escena('libre'); await dos(nora + '.ac-plato'); assert.strictEqual(await reclaman(), 'nora_juega viendo');
    await escena('viendo'); await clic(nora + '.ac-plato'); await dos('.ac-opciones [data-op=apagar]'); assert.strictEqual(await reclaman(), '');
    await escena('lleno'); await dos(leo + '.ac-pildora'); assert.strictEqual(await reclaman(), 'nora_juega fondo,la_sobremesa viendo');
  });
  await t.test('ningún texto se pisa ni se sale del panel, y quieto no gasta nada', async () => {
    const mal = async (k) => evalua(`(() => { const P = els.lootPanel.getBoundingClientRect(), l = textos(), m = l.filter((x) => x[1] < P.left - 1 || x[3] > P.right + 1 || x[4] > P.bottom + 1).map((x) => 'se sale: ' + x[0]);
      l.forEach((a, i) => l.slice(i + 1).forEach((b) => { if (Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 2 && Math.min(a[4], b[4]) - Math.max(a[2], b[2]) > 4) m.push(a[0] + ' / ' + b[0]); })); return m.map((x) => '${k}: ' + x); })()`);
    const malos = [];
    for (const k of ['fuera', 'libre', 'viendo', 'fondo', 'segundo', 'dos', 'lleno', 'repetido', 'rechazo']) {
      await escena(k); malos.push(...await mal(k));
      if (/viendo|dos|lleno/.test(k)) { await clic(nora + '.ac-plato'); malos.push(...await mal(k + ', abierta')); }
    }
    await escena('dos'); await clic('.ac-total', 900); malos.push(...await mal('historial'));
    assert.deepStrictEqual(malos, []);
    await escena('dos'); await espera(600);
    assert.strictEqual(await evalua('document.getAnimations().filter((a) => a.playState === "running" && els.lootPanel.contains(a.effect.target)).length'), 0);
  });
  assert.deepStrictEqual(fallos, []);
});
