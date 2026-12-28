/* Herramientas del riel: anclaje de popovers, AutoLoot, Rat Tool, resoluciones, etiqueta de los botones, inicio y ajustes. */

/* Ancla un popover de herramienta JUNTO a su botón del sidebar. Antes iban
   clavados abajo por CSS (de cuando sus botones vivían abajo) y se abrían
   lejos del botón — queja del usuario 2026-08-11. */
function anclarPanelIzq(panel, btn) {
  const r = btn.getBoundingClientRect();
  panel.style.top = '0px';
  const h = panel.offsetHeight;
  panel.style.top = Math.max(8, Math.min(Math.round(r.top - 8), window.innerHeight - h - 12)) + 'px';
  panel.style.left = Math.round(r.right + 12) + 'px';
}
function anclarPop(pop, btn) {
  const r = btn.getBoundingClientRect();
  pop.style.left = Math.round(r.right + 14) + 'px';
  pop.style.bottom = 'auto';
  pop.style.top = '0px'; // visible y medible antes de colocarlo
  const h = pop.offsetHeight;
  pop.style.top = Math.max(8, Math.min(Math.round(r.top), window.innerHeight - h - 12)) + 'px';
}
/* Cierra los popovers de herramientas: lo llama el clic fuera (UI) y el foco
   de cualquier webview (los clics DENTRO de la página no burbujean hasta
   aquí, así que sin esto los popovers se quedaban abiertos). */
function cerrarPopsHerramientas() {
  if (els.ratPop && !els.ratPop.classList.contains('hidden')) { els.ratPop.classList.add('hidden'); els.sbRat.classList.remove('open'); }
  if (els.resPop && !els.resPop.classList.contains('hidden')) { els.resPop.classList.add('hidden'); els.sbRes.classList.toggle('open', !!resMode); }
  if (!els.lootPanel.classList.contains('hidden')) toggleLootPanel(false);
  if (!els.shieldPop.classList.contains('hidden')) { els.shieldPop.classList.add('hidden'); els.navShield.classList.remove('open'); clearInterval(adblockPoll); adblockPoll = null; }
  cerrarSitePop(); cierraBmPop();
  els.menuPop.classList.add('hidden');
  closeFolderPop();
  if (!els.espPop.classList.contains('hidden')) alternaEspacios();
}

/* ============ Loot: registro de recompensas del auto-reclamo ============ */
let loot = store.get('naviris.loot', []);
function recordLoot(kind, channel, info) {
  info = info || {};
  loot.unshift({ t: Date.now(), kind: kind === 'drop' ? 'drop' : 'points', channel: channel || '', name: info.name || '', balance: (typeof info.balance === 'number' ? info.balance : null) });
  if (loot.length > 500) loot = loot.slice(0, 500);
  store.set('naviris.loot', loot);
  updateLootUI();
}

/* ============ Panel de AutoLoot (integrado en el core) ============ */
let lootView = 'ses'; // 'ses' | 'hist'
// Ilumina el botón del sidebar cuando hay sesiones recolectando y refresca el
// panel si está abierto.
function updateLootUI() {
  const active = tabs.some((t) => t.autoLoot);
  els.sbLoot.classList.toggle('collecting', active);
  if (!els.lootPanel.classList.contains('hidden')) renderLootPanel();
}
let lootTimer = null;
function fmtDur(ms) {
  if (!ms || ms < 0) return '0s';
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  if (h) return h + 'h ' + m + 'm';
  if (m) return m + 'm';
  return (s % 60) + 's';
}
function toggleLootPanel(force) {
  const open = force !== undefined ? force : els.lootPanel.classList.contains('hidden');
  if (open) {
    closeRightPanels(); els.lootPanel.classList.remove('hidden'); els.sbLoot.classList.add('open'); renderLootPanel();
    // Mientras el panel esté abierto, refresca el temporizador de cada sesión.
    if (!lootTimer) lootTimer = setInterval(() => {
      if (els.lootPanel.classList.contains('hidden')) { clearInterval(lootTimer); lootTimer = null; return; }
      if (lootView !== 'ses') return;
      // Solo cambian el tiempo y la cuenta: rehacer el panel entero se comía los clics en sus botones.
      const ss = sesionesClaim(), filas = [...els.lootBody.querySelectorAll('.loot-ses')];
      if (ss.map((s) => s.id).join() !== filas.map((r) => r.dataset.id).join()) { renderLootPanel(); return; }   // alguna empezó o acabó por otro lado
      ss.forEach((s, i) => ponFilaClaim(filas[i], s));
    }, 10000);
  } else {
    els.lootPanel.classList.add('hidden'); els.sbLoot.classList.remove('open');
    if (lootTimer) { clearInterval(lootTimer); lootTimer = null; }
  }
}
function renderLootPanel() {
  pintaLootPanel();
  anclarPanelIzq(els.lootPanel, els.sbLoot);   // pegado a SU botón, y si ha crecido, sin salirse por abajo
}
function pintaLootPanel() {
  els.lootTabSes.classList.toggle('active', lootView === 'ses');
  els.lootTabHist.classList.toggle('active', lootView === 'hist');
  const twitch = activeIsTwitch();
  const body = els.lootBody; body.innerHTML = '';
  if (lootView === 'ses') {
    const ss = sesionesClaim(), aqui = ss.some((s) => s.id === activeId);   // aqui: el canal de delante ya reclama
    const repite = !aqui && twitch && ss.find((s) => mismoCanal(s, activeTab()));
    if (ss.length) body.appendChild(lootLabel(ss.length > 1 ? 'RECLAMANDO EN DOS CANALES' : aqui ? 'RECLAMANDO EN ESTE CANAL' : 'RECLAMANDO EN OTRA PESTAÑA'));
    // Cada canal, con sus dos modos justo debajo si lo tienes a la vista (en pantalla dividida, los dos).
    for (const s of ss) { body.appendChild(filaClaim(s)); if (tabALaVista(s)) body.appendChild(selectorModoClaim(s, true)); }
    if (!aqui && !repite && twitch && ss.length >= MAX_CLAIM) {
      // Ya hay dos: se elige a cuál sustituye, y cada botón dice lo que pasa. Entra sin tocar lo que ves.
      body.appendChild(lootLabel('CAMBIAR A ESTE CANAL'));
      const caja = document.createElement('div'); caja.className = 'loot-modos';
      for (const s of ss) {
        const b = tarjetaClaim('gift', 'En lugar de ' + canalClaim(s), 'Ese canal deja de reclamar', () => activateAutoLoot(activeTab(), 'viendo', s));
        b.dataset.enLugarDe = s.id; caja.appendChild(b);
      }
      body.appendChild(caja);
    } else if (!aqui && (twitch || !ss.length)) {
      if (twitch) body.appendChild(lootLabel(repite ? 'PASARLO A ESTA PESTAÑA' : ss.length ? 'ACTIVAR TAMBIÉN EN ESTE CANAL' : 'ACTIVAR EN ESTE CANAL'));
      body.appendChild(selectorModoClaim(null, twitch));
    }
    const mal = ss.find((s) => s.claimRechazado);
    const nota = mal ? 'Twitch no ha dejado cobrar los últimos puntos en ' + canalClaim(mal) + '. Recarga su pestaña y, si sigue igual, cóbralos a mano.'
      : ss.length > 1 || (ss.length && twitch && !aqui && !repite) ? 'Los puntos cuentan en los dos canales. Los drops, en uno a la vez.'
      : ss.length ? '' : twitch ? 'Reclama los puntos y los drops por ti.' : 'Abre un canal de Twitch para activarlo.';
    if (nota) { const hint = document.createElement('div'); hint.className = 'loot-hint'; hint.textContent = nota; body.appendChild(hint); }
  } else {
    const pts = loot.filter((l) => l.kind === 'points').length, drops = loot.filter((l) => l.kind === 'drop').length;
    body.appendChild(lootLabel('LOOT OBTENIDO', pts + ' cofres · ' + drops + ' drops'));
    if (!loot.length) { const e = document.createElement('div'); e.className = 'loot-empty'; e.textContent = 'Aún no se ha reclamado nada.'; body.appendChild(e); }
    // Agrupado por canal: nº de cofres de puntos + saldo, y los drops con su nombre.
    const groups = new Map();
    for (const l of loot) { const k = (l.channel || 'Twitch').replace(/^www\./, ''); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(l); }
    const order = [...groups.entries()].sort((a, b) => b[1][0].t - a[1][0].t);
    for (const [chan, items] of order) {
      const ptsItems = items.filter((x) => x.kind === 'points');
      const dropItems = items.filter((x) => x.kind === 'drop');
      const bals = ptsItems.map((x) => x.balance).filter((x) => typeof x === 'number');
      const bal = bals.length ? Math.max(...bals) : null;
      const card = document.createElement('div'); card.className = 'loot-hgroup';
      const head = document.createElement('div'); head.className = 'lhg-head';
      const nm = document.createElement('span'); nm.className = 'lhg-name'; nm.textContent = chan;
      const sum = document.createElement('span'); sum.className = 'lhg-sum';
      sum.textContent = `${ptsItems.length} cofres` + (bal != null ? ` · ${bal.toLocaleString('es')} pts` : '') + (dropItems.length ? ` · ${dropItems.length} drops` : '');
      head.append(nm, sum); card.appendChild(head);
      for (const d of dropItems.slice(0, 40)) {
        const row = document.createElement('div'); row.className = 'lhg-drop';
        const ic = document.createElement('span'); ic.className = 'lh-ic'; ic.innerHTML = window.icon('gift');
        const dn = document.createElement('span'); dn.className = 'lh-name'; dn.textContent = d.name || 'Drop reclamado';
        const when = document.createElement('span'); when.className = 'lh-when';
        when.textContent = new Date(d.t).toLocaleString('es', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
        row.append(ic, dn, when); card.appendChild(row);
      }
      body.appendChild(card);
    }
    if (loot.length) { const c = document.createElement('button'); c.className = 'loot-clear-btn'; c.textContent = 'Vaciar historial'; c.addEventListener('click', () => { loot = []; store.set('naviris.loot', loot); renderLootPanel(); }); body.appendChild(c); }
  }
}
// Un canal que está reclamando: su nombre, lo que lleva y sus botones.
function ponFilaClaim(row, s) {
  row.querySelector('.ls-name').textContent = canalClaim(s);
  row.querySelector('.ls-time').textContent = resumenClaim(s);
}
function filaClaim(s) {
  const row = document.createElement('div'); row.className = 'loot-ses'; row.dataset.id = s.id;
  row.innerHTML = '<span class="ls-dot"></span><span class="ls-info"><span class="ls-name"></span><span class="ls-time"></span></span>';
  ponFilaClaim(row, s);
  const boton = (texto, clase, alPulsar) => { const b = document.createElement('button'); b.className = clase; b.textContent = texto; b.addEventListener('click', alPulsar); row.appendChild(b); };
  if (!tabALaVista(s)) boton('Ir', 'ls-btn', () => activateTab(s.id));
  boton('Apagar', 'ls-btn stop', () => setAutoLoot(s, false));
  return row;
}
function lootLabel(t, extra) {
  const d = document.createElement('div'); d.className = 'loot-lbl';
  d.innerHTML = '<span></span><span class="ll-x"></span>';
  d.firstChild.textContent = t; d.querySelector('.ll-x').textContent = extra || '';
  return d;
}
els.sbLoot.addEventListener('click', () => toggleLootPanel());
els.lootClose.addEventListener('click', () => toggleLootPanel(false));
els.lootTabSes.addEventListener('click', () => { lootView = 'ses'; renderLootPanel(); });
els.lootTabHist.addEventListener('click', () => { lootView = 'hist'; renderLootPanel(); });

/* ============ AutoLoot (por pestaña) ============ */
/* Dos modos (Ether, 2026-12-25), que deciden a la vez la calidad y el sonido:
     fondo  -> mudo y en la calidad mínima (tab.lowRes); lo de siempre.
     viendo -> la calidad y el sonido de la persona; solo reclama.
   Se cambia con el AutoClaim en marcha y al salir de «fondo» vuelve lo que había.
   Las tarjetas del panel son SIEMPRE de lo que tienes a la vista, y tocarlas lo pone en marcha o lo
   cambia. Con un directo de fondo y otro a la vista, «Lo estoy viendo» mandaba sobre el de
   fondo y lo hacía sonar encima del que veías (Dosa, 2026-12-25). */
const MODOS_CLAIM = [
  ['fondo', 'moon-zzz', 'De fondo', 'Sin sonido y en la calidad mínima'],
  ['viendo', 'eye', 'Lo estoy viendo', 'Con tu sonido y tu calidad']
];
const tabALaVista = (t) => t.id === activeId || t.id === divId;
/* Hasta DOS canales a la vez (Dosa, 2026-12-25): uno que ves y otro de fondo, o como quieras. Medido en su cuenta
   el 2026-12-26: los dos suman puntos al ritmo normal y a los dos les sale el cofre. Los drops, según la ayuda de
   Twitch, avanzan en un canal a la vez. */
const MAX_CLAIM = 2;
const sesionesClaim = () => tabs.filter((t) => t.autoLoot).sort((a, b) => (a.lootStart || 0) - (b.lootStart || 0));   // la que empezó antes, arriba
// «(2) RTAinJapan - Twitch» -> «RTAinJapan»
const canalClaim = (s) => (s.title || '').replace(/^\(\d+\)\s*/, '').replace(/\s+-\s+Twitch$/, '') || s.url;
const resumenClaim = (s) => { const n = s.twitchClaims || 0; return n + (n === 1 ? ' reclamado' : ' reclamados') + (s.lootStart ? ' · ' + fmtDur(Date.now() - s.lootStart) : ''); };
function mandaClaim(tab) { try { tab.webview?.send('naviris-autoloot', { on: !!tab.autoLoot, lowRes: !!tab.lowRes, espera: !!tab.claimEspera }); } catch { /* aún sin cargar: lo manda su dom-ready */ } }
function sonidoTab(tab, mudo) {
  tab.muted = mudo;
  const pon = () => { try { tab.webview.setAudioMuted(tab.muted); return true; } catch { return false; } };
  if (tab.webview && !pon()) tab.webview.addEventListener('dom-ready', pon, { once: true });
}
// claimMudo: la calló AutoClaim, así que él le devuelve el sonido. Si ya estaba callada, así se queda.
function claimCalla(tab) { tab.claimEspera = false; if (!tab.muted) { sonidoTab(tab, true); tab.claimMudo = true; } }
/* Vuelven el sonido y la calidad de la persona. Si la pestaña no se ve, esperan a que la abras
   (activateTab y dividirCon): si no, sonaría de golpe encima de lo que estás viendo. */
function claimDevuelve(tab) {
  tab.claimEspera = !tabALaVista(tab);
  if (!tab.claimEspera && tab.claimMudo) { sonidoTab(tab, false); tab.claimMudo = false; }
  mandaClaim(tab);
}

function setAutoLoot(tab, on) {
  if (!tab || tab.kind !== 'web') return;
  tab.autoLoot = !!on;
  if (on) { if (!tab.lootStart) tab.lootStart = Date.now(); mandaClaim(tab); } // marca de inicio para el temporizador
  else { tab.lowRes = false; tab.claimRechazado = false; tab.twitchClaims = 0; delete tab.lootStart; claimDevuelve(tab); }
  renderTabs(); updateLootUI();
}
function enModoClaim(tab, modo) {
  tab.lowRes = modo === 'fondo';
  if (tab.lowRes) { claimCalla(tab); mandaClaim(tab); } else claimDevuelve(tab);
  renderTabs(); updateLootUI();
}
function tarjetaClaim(icono, nombre, que, alPulsar) {
  const b = document.createElement('button'); b.className = 'loot-modo';
  b.innerHTML = window.icon(icono) + '<span><b></b><small></small></span>';
  b.querySelector('b').textContent = nombre; b.querySelector('small').textContent = que;
  b.addEventListener('click', alPulsar);
  return b;
}
// `s`: la sesión de delante; sin ella, tocar una tarjeta activa el AutoClaim aquí.
function selectorModoClaim(s, vale) {
  const caja = document.createElement('div'); caja.className = 'loot-modos';
  for (const [modo, icono, nombre, que] of MODOS_CLAIM) {
    const on = !!s && !!s.lowRes === (modo === 'fondo');
    const b = tarjetaClaim(icono, nombre, que, () => { if (s) enModoClaim(s, modo); else activateAutoLoot(activeTab(), modo); });
    b.classList.toggle('on', on); b.dataset.modo = modo; b.disabled = !vale; b.setAttribute('aria-pressed', on);
    caja.appendChild(b);
  }
  return caja;
}
/* Al volver a un directo que está de fondo no se oye y se ve borroso, y el reproductor de Twitch enseña su
   volumen como siempre: se dice por qué, con la salida a mano. */
function claimAvisa(tab) {
  if (!tab.autoLoot || !tab.lowRes) return;
  toast('Este directo está de fondo: ' + (tab.muted ? 'sin sonido y ' : '') + 'en la calidad mínima', { label: 'Lo estoy viendo', tab: tab.id, alPulsar: () => { if (tab.autoLoot && tabs.includes(tab)) enModoClaim(tab, 'viendo'); } });
}
const canalEnUrl = (u) => (String(u).split('twitch.tv/')[1] || '').split(/[/?#]/)[0];
const mismoCanal = (a, b) => !!canalEnUrl(a.url) && canalEnUrl(a.url).toLowerCase() === canalEnUrl(b.url).toLowerCase() && particionDeTab(a) === particionDeTab(b);
const cabeClaim = (tab) => tab.autoLoot || sesionesClaim().length < MAX_CLAIM;
// `enLugarDe`: con dos canales ya en marcha, el que deja su sitio.
function activateAutoLoot(tab, modo = 'fondo', enLugarDe = null) {
  if (!tab || tab.kind !== 'web') return;
  // El mismo canal en otra pestaña no suma: se pasa a esta con lo que llevaba.
  const repite = !tab.autoLoot && sesionesClaim().find((t) => mismoCanal(t, tab));
  if (repite) { tab.twitchClaims = repite.twitchClaims; tab.claimRechazado = repite.claimRechazado; tab.lootStart = repite.lootStart; setAutoLoot(repite, false); }
  if (enLugarDe && enLugarDe !== tab) setAutoLoot(enLugarDe, false);
  if (!cabeClaim(tab)) { toast('AutoClaim ya está en dos canales: apaga uno para activarlo aquí'); return; }
  tab.autoLoot = true;
  if (!tab.lootStart) tab.lootStart = Date.now(); // inicio del temporizador de trabajo
  enModoClaim(tab, modo);
  toast(tab.lowRes ? 'AutoClaim activo: sin sonido y en la calidad mínima' : 'AutoClaim activo: reclama por ti, sin tocar tu sonido ni tu calidad');
}
// La pestaña llega de otra ventana con el AutoClaim puesto: sigue donde iba. Antes se apagaba sin avisar.
function retomaClaim(tab, claim) {
  if (!claim || !tab || tab.kind !== 'web') return;
  if (!cabeClaim(tab)) { toast('AutoClaim ya está en dos canales de esta ventana: en este se ha apagado', { label: 'Cambiar', tab: tab.id, alPulsar: () => { if (tabs.includes(tab)) toggleLootPanel(true); } }); return; }
  tab.autoLoot = true; tab.twitchClaims = claim.n; tab.lootStart = claim.desde;
  enModoClaim(tab, claim.viendo ? 'viendo' : 'fondo');
  claimAvisa(tab);   // si se la lleva a otra pantalla para verla, que sepa por qué no se oye
}

/* ============ Rat Tool ============ */
// Plataformas y "¿es un video concreto?" viven en rat.js (window.ratTool): las
// mismas reglas que usa el proceso principal y que prueba test/rat.test.js.
// Extrae la URL del vídeo que se está viendo. En el feed de TikTok (/foryou) la
// barra no cambia, así que buscamos el vídeo concreto por varias vías.
function resolveMediaUrl() {
  const RX = /youtu\.be\/|\/(watch|shorts|video|status|reel|reels|clip|p|tv|embed)(\/|\?|$)/i;
  const ok = (u) => u && RX.test(u) ? u : null;
  // 1. Si la propia URL ya es de un vídeo, úsala
  if (ok(location.href)) return location.href;
  // 2. canonical / og:url (páginas de vídeo directas)
  const c = document.querySelector('link[rel="canonical"]'); if (ok(c && c.href)) return c.href;
  const og = document.querySelector('meta[property="og:url"]'); if (ok(og && og.content)) return og.content;
  // 3. Feeds (TikTok FYP, etc.): el enlace a /video/ más centrado en el viewport
  const cy = window.innerHeight / 2;
  let best = null, bestD = Infinity;
  document.querySelectorAll('a[href*="/video/"], a[href*="/status/"], a[href*="/reel/"]').forEach((a) => {
    if (!ok(a.href)) return;
    const r = a.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight || r.width < 30 || r.height < 30) return;
    const d = Math.abs((r.top + r.bottom) / 2 - cy);
    if (d < bestD) { bestD = d; best = a.href; }
  });
  if (best) return best;
  // 4. Último recurso: el vídeo en reproducción → ancestro con enlace a /video/
  const vids = [...document.querySelectorAll('video')];
  const playing = vids.find((v) => !v.paused && v.currentTime > 0) || vids[0];
  if (playing) { let el = playing; for (let i = 0; i < 10 && el; i++, el = el.parentElement) { const a = el.querySelector && el.querySelector('a[href*="/video/"], a[href*="/status/"]'); if (a && ok(a.href)) return a.href; } }
  return location.href;
}
// ¿La pestaña activa es Twitch?
function activeIsTwitch() { const t = activeTab(); return t?.kind === 'web' && /(^|\.)twitch\.tv$/.test(hostOf(t.url)); }

// El enlace que trae el clic derecho («Descargar el video con Rat Tool»): manda
// sobre lo que el panel detecta solo, que llega tarde (la página y el
// portapapeles se leen con await) y antes lo pisaba.
let ratPedida = null;
function abreRatCon(url) {
  ratPedida = url;
  if (els.ratPop.classList.contains('hidden')) { els.sbRat.click(); return; }
  ratPedida = null;
  els.ratUrl.value = url; updateRatPlat(); cargaFichaRat();
}
els.sbRat.addEventListener('click', async (e) => {
  e.stopPropagation();
  const open = els.ratPop.classList.contains('hidden'); els.ratPop.classList.toggle('hidden'); els.sbRat.classList.toggle('open', open);
  if (!open) return;
  anclarPop(els.ratPop, els.sbRat);
  const tab = activeTab();
  const pedida = ratPedida; ratPedida = null;
  let url = pedida || (tab?.kind === 'web' ? tab.url : '');
  if (!pedida) {
    // 1º: el vídeo de la PÁGINA ACTUAL (así, al pasar de TikTok a YouTube, detecta YouTube)
    if (tab?.kind === 'web' && tab.webview) { try { const real = await tab.webview.executeJavaScript(`(${resolveMediaUrl.toString()})()`); if (real) url = real; } catch {} }
    // 2º: solo si la página actual NO es un vídeo, usa el enlace copiado (útil en Instagram: copiar enlace → detectar)
    if (!window.ratTool.esVideo(url)) {
      try { const clip = (await window.navirisApp.readClipboard() || '').trim(); if (/^https?:\/\/\S+$/i.test(clip)) url = clip; } catch {}
    }
  }
  els.ratUrl.value = url; updateRatPlat();
  els.ratXcheck.checked = !!settings.xRevealSensitive;
  cargaFichaRat();
  const ok = await window.navirisApp.ytAvailable();
  els.ratNote.textContent = ok ? '' : 'No se pudo preparar el descargador. Reinicia Naviris e inténtalo de nuevo.';
});

let ratQualityToken = 0, ratQualityTimer = null;
function ponFotoRat(src) {
  els.ratImg.classList.toggle('hidden', !src); els.ratFoto.classList.toggle('con', !!src);
  if (src) els.ratImg.src = src; else els.ratImg.removeAttribute('src');
}
function updateRatPlat() {
  ratQualityToken++; // lo que venga de camino era de otro enlace
  const url = els.ratUrl.value.trim(); const p = window.ratTool.plataforma(url);
  const tab = activeTab(); const onSite = tab?.kind === 'web' && p && hostOf(tab.url) === hostOf(url);
  const looksVideo = window.ratTool.esVideo(url);
  const lista = window.ratTool.esLista(url), directo = window.ratTool.esDirecto(url), vale = /^https?:\/\/\S/.test(url);
  // Cabecera: lo que se sabe sin preguntar. El título y la imagen reales llegan
  // después (cargaFichaRat); mientras, el título de la pestaña si es ese video.
  const hay = vale && !lista && !directo && (looksVideo || !p);
  ponFotoRat(hay ? window.ratTool.imagenDe(url) : '');
  els.ratFoto.classList.toggle('vacia', !hay);
  els.ratLogo.innerHTML = hay ? (p?.marca ? window.brandIcon(p.marca) : window.icon('film')) : '';
  els.ratSitio.textContent = hay ? (p ? p.nombre : hostOf(url)) : '';
  const deTab = hay && tab?.url === url ? String(tab.title || '').replace(/^\(\d+\)\s*/, '').replace(/ [-–|] YouTube$/, '') : '';
  els.ratTit.textContent = hay ? (deTab || 'Leyendo el video…') : 'Descarga video o audio';
  els.ratFila.classList.toggle('hidden', !vale || lista || directo);
  // Toggle de sensibilidad solo en X
  const onX = p && p.id === 'x' && onSite;
  els.ratXtoggle.classList.toggle('hidden', !onX);
  if (window.ratTool.esLista(url)) els.ratPlat.innerHTML = `<b style="color:var(--danger)">Es una lista de reproducción</b>: abre uno de sus videos para descargarlo.`;
  else if (window.ratTool.esDirecto(url)) els.ratPlat.innerHTML = `<b style="color:var(--danger)">Es un directo</b>: cuando acabe, descarga el video desde la pestaña Videos del canal.`;
  else if (p && !looksVideo) els.ratPlat.innerHTML = `<b style="color:var(--danger)">Abre un video concreto</b> o pega su enlace (en el feed no se detecta).`;
  else els.ratPlat.textContent = '';
}
// Título, imagen y calidades del enlace (yt-dlp tarda unos segundos). Se puede
// descargar sin esperar: «Máxima» ya está puesta.
async function cargaFichaRat() {
  const url = els.ratUrl.value.trim();
  const token = ++ratQualityToken;
  els.ratQuality.innerHTML = '<option value="">Máxima</option>';
  if (!/^https?:\/\//.test(url)) return;
  let f = null;
  try { f = await window.navirisApp.ytFicha(url); } catch {}
  if (token !== ratQualityToken) return; // llegó otra petición más nueva
  pintaFichaRat(f || { titulo: '', imagen: '', calidades: [] });
}
function pintaFichaRat(f) {
  if (f.titulo) { els.ratFoto.classList.remove('vacia'); els.ratTit.textContent = f.titulo; }
  else if (els.ratTit.textContent === 'Leyendo el video…') els.ratTit.textContent = 'Video de ' + els.ratSitio.textContent;
  if (f.titulo && !els.ratSitio.textContent) els.ratSitio.textContent = hostOf(els.ratUrl.value.trim());
  if (f.imagen) ponFotoRat(f.imagen);
  const antes = els.ratQuality.value;
  f.calidades.forEach((h) => { const o = document.createElement('option'); o.value = String(h); o.textContent = h === 2160 ? '4K' : h === 4320 ? '8K' : h + 'p'; els.ratQuality.appendChild(o); });
  els.ratQuality.value = antes;
  if (!els.ratPop.classList.contains('hidden')) anclarPop(els.ratPop, els.sbRat); // pudo crecer
}
els.ratUrl.addEventListener('input', () => { updateRatPlat(); clearTimeout(ratQualityTimer); ratQualityTimer = setTimeout(cargaFichaRat, 700); });
els.ratUrl.addEventListener('focus', () => els.ratUrl.select());
els.ratClose.addEventListener('click', () => { els.ratPop.classList.add('hidden'); els.sbRat.classList.remove('open'); });
els.ratImg.addEventListener('error', () => ponFotoRat(''));
els.ratXcheck.addEventListener('change', async () => { settings = await window.navirisApp.setSettings({ xRevealSensitive: els.ratXcheck.checked }); const tab = activeTab(); if (tab?.kind === 'web' && /(^|\.)(x\.com|twitter\.com)$/.test(hostOf(tab.url))) tab.webview.reload(); toast(els.ratXcheck.checked ? 'Contenido sensible visible en X' : 'Sensibilidad de X restaurada'); });
async function ratGrab(mode) { const url = els.ratUrl.value.trim(); if (!/^https?:/.test(url)) { toast('Pega un enlace válido'); return; } const quality = mode === 'video' ? els.ratQuality.value : ''; els.ratPop.classList.add('hidden'); els.sbRat.classList.remove('open'); toggleDownloads(true); await window.navirisApp.ytDownload(url, mode, quality); toast(mode === 'audio' ? 'Extrayendo MP3…' : (quality ? `Descargando video (${quality}p)…` : 'Descargando video…')); }
els.ratVideo.addEventListener('click', () => ratGrab('video'));
els.ratAudio.addEventListener('click', () => ratGrab('audio'));

/* ============ Resoluciones ============ */
const RESOLUTIONS = [
  { w: 0, h: 0, label: 'Adaptable', note: 'nativa' }, { w: 1920, h: 1080, label: 'Full HD', note: 'la más usada' },
  { w: 1366, h: 768, label: 'HD portátil', note: 'muy común' }, { w: 1536, h: 864, label: 'FHD 125%', note: 'con escala' },
  { w: 1440, h: 900, label: 'WXGA+', note: '16:10' }, { w: 1600, h: 900, label: 'HD+', note: '' },
  { w: 1280, h: 800, label: 'WXGA', note: 'portátiles antiguos' }, { w: 1280, h: 720, label: 'HD 720p', note: '' },
  { w: 1360, h: 768, label: 'HD 1360', note: 'económicos' }, { w: 1024, h: 768, label: 'XGA', note: 'muy antiguos' },
  { w: 1280, h: 1024, label: 'SXGA', note: '5:4' }, { w: 800, h: 600, label: 'SVGA', note: 'mínima' },
  { w: 2560, h: 1440, label: 'QHD', note: '27"' }, { w: 3840, h: 2160, label: '4K UHD', note: '' }
];
let resMode = null;
function applyResponsive() {
  for (const t of tabs) if (t.webview) t.webview.style.cssText = '';
  const tab = activeTab();
  if (!resMode || !tab || tab.kind !== 'web' || !tab.webview) { els.content.classList.remove('res-mode'); els.resLabel.classList.add('hidden'); return; }
  els.content.classList.add('res-mode'); const rect = els.content.getBoundingClientRect();
  const k = Math.min((rect.width - 28) / resMode.w, (rect.height - 52) / resMode.h, 1); const wv = tab.webview;
  wv.style.width = resMode.w + 'px'; wv.style.height = resMode.h + 'px'; wv.style.left = '50%'; wv.style.top = '50%'; wv.style.transform = `translate(-50%,-50%) scale(${k})`;
  els.resLabel.textContent = `${resMode.label} · ${resMode.w}×${resMode.h}` + (k < 1 ? ` · ${Math.round(k * 100)}%` : ''); els.resLabel.classList.remove('hidden');
}
/* Resoluciones en REJILLA de fichas (2026-08-11): la lista larga se salía de
   la pantalla y era un muro de texto. Cada resolución es una ficha compacta
   con su nombre, medidas y proporción; la activa va en el realce. */
function renderResList() {
  els.resList.innerHTML = '';
  for (const r of RESOLUTIONS) {
    const sel = resMode ? resMode.w === r.w && resMode.h === r.h : r.w === 0;
    const b = document.createElement('button');
    b.className = 'rp-card' + (sel ? ' sel' : '');
    const prop = r.w ? (Math.abs(r.w / r.h - 16 / 9) < 0.02 ? '16:9' : Math.abs(r.w / r.h - 16 / 10) < 0.02 ? '16:10' : Math.abs(r.w / r.h - 4 / 3) < 0.02 ? '4:3' : '') : '';
    b.innerHTML = `<span class="rp-dim">${r.w ? r.w + '×' + r.h : 'Nativa'}</span>` +
      `<span class="rp-name">${escapeHtml(r.label)}</span>` +
      (prop ? `<span class="rp-prop">${prop}</span>` : '');
    b.title = r.note || r.label;
    b.addEventListener('click', () => { resMode = r.w ? r : null; applyResponsive(); renderResList(); });
    els.resList.appendChild(b);
  }
}
els.sbRes.addEventListener('click', (e) => { e.stopPropagation(); const open = els.resPop.classList.contains('hidden'); els.resPop.classList.toggle('hidden'); els.sbRes.classList.toggle('open', open); if (open) { renderResList(); anclarPop(els.resPop, els.sbRes); } });
window.addEventListener('resize', () => applyResponsive());

/* ============ Etiqueta del riel (estilo Opera GX) ============
   El tooltip del sistema tarda ~1 s y no sigue el tema. Aquí el texto se lee
   del propio title al entrar y se devuelve al salir: los botones que cambian
   su title en caliente (AutoClaim, los addons) siguen funcionando
   sin que haya que tocarlos. */
(() => {
  const tip = document.createElement('div'); tip.id = 'sb-tip'; document.body.appendChild(tip);
  let actual = null;
  const oculta = () => {
    if (actual && actual.dataset.tip != null) { actual.title = actual.dataset.tip; delete actual.dataset.tip; }
    actual = null; tip.classList.remove('on');
  };
  /* Al pulsar, la etiqueta se va y ese botón no la vuelve a sacar hasta que el
     puntero salga de él: tapaba la cabecera del panel recién abierto. Va en
     pointerdown porque varios botones cortan la propagación del click. */
  let pulsado = null;
  els.sidebar.addEventListener('pointerdown', (e) => { pulsado = e.target.closest('.sb-btn'); oculta(); });
  els.sidebar.addEventListener('mouseover', (e) => {
    if (pulsado && !pulsado.contains(e.target)) pulsado = null;
    const b = e.target.closest('.sb-btn'); if (!b || b === actual || b === pulsado) return;
    oculta();
    const txt = (b.title || '').trim(); if (!txt) return;
    actual = b; b.dataset.tip = b.title; b.title = '';   // sin title no sale el del sistema
    tip.textContent = txt; tip.classList.add('on');
    const r = b.getBoundingClientRect();
    tip.style.left = Math.round(r.right + 10) + 'px';
    tip.style.top = Math.round(Math.min(window.innerHeight - tip.offsetHeight - 8, Math.max(8, r.top + r.height / 2 - tip.offsetHeight / 2))) + 'px';
  });
  els.sidebar.addEventListener('mouseleave', () => { pulsado = null; oculta(); });
  // En captura: los botones que abren un popover paran la propagación del clic y la etiqueta se quedaba encima de él.
  els.sidebar.addEventListener('click', oculta, true);
})();

/* ============ Sidebar home + ajustes ============ */
// La pestaña de hub se busca en el espacio que se ve: la de otro espacio lo cambiaría (y su candado no se salta).
els.sbHome.addEventListener('click', () => { const h = tabsVisibles().find((t) => t.kind === 'hub'); if (h) activateTab(h.id); else createTab(); });
// El mismo menú que el ⋮ de la barra, pero pegado a su botón del riel (y desde arriba de la lista).
els.sbSettings.addEventListener('click', (e) => {
  e.stopPropagation(); els.menuPop.classList.toggle('hidden');
  if (!els.menuPop.classList.contains('hidden')) { vistaMenu(false); anclarPop(els.menuPop, els.sbSettings); }
});
