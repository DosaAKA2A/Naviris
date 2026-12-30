/* Herramientas del riel: anclaje de popovers, AutoClaim, Rat Tool, resoluciones, etiqueta de los botones, inicio y ajustes. */

/* Ancla un popover de herramienta JUNTO a su botón del sidebar. Antes iban
   clavados abajo por CSS (de cuando sus botones vivían abajo) y se abrían
   lejos del botón — queja del usuario 2026-08-11. */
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

/* ============ AutoClaim ============
   Aquí, qué reclama, cómo y lo que se ha ganado. El panel, en autoclaim.js. */
// Lo ganado, lo último primero: { t, kind: 'points' | 'drop', channel: 'twitch.tv/canal', name, balance }
let loot = store.get('naviris.loot', []);
function ponLoot(l) {
  loot = l.slice(0, 500);
  if (!IS_PRIVATE) store.set('naviris.loot', loot);   // la privada no deja en el disco qué canales se han visto
  updateLootUI();
}
function recordLoot(kind, channel, info) {
  info = info || {};
  ponLoot([{ t: Date.now(), kind: kind === 'drop' ? 'drop' : 'points', channel: channel || '', name: info.name || '', balance: (typeof info.balance === 'number' ? info.balance : null) }, ...loot]);
}

/* Dos modos (Ether, 2026-12-25), que deciden a la vez la calidad y el sonido:
     fondo  -> mudo y en la calidad mínima (tab.lowRes); lo de siempre.
     viendo -> la calidad y el sonido de la persona; solo reclama.
   Se cambia con el AutoClaim en marcha y al salir de «fondo» vuelve lo que había. El modo solo se cambia en
   el canal que tienes a la vista: con un directo de fondo y otro delante, «viéndolo» lo hacía sonar encima
   del que veías (Dosa, 2026-12-25). */
const tabALaVista = (t) => t.id === activeId || t.id === divId;
/* Hasta DOS canales a la vez (Dosa, 2026-12-25): uno que ves y otro de fondo, o como quieras. Medido en su cuenta
   el 2026-12-26: los dos suman puntos al ritmo normal y a los dos les sale el cofre. Los drops, según la ayuda de
   Twitch, avanzan en un canal a la vez. */
const MAX_CLAIM = 2;
const sesionesClaim = () => tabs.filter((t) => t.autoLoot).sort((a, b) => (a.lootStart || 0) - (b.lootStart || 0));   // la que empezó antes, primero
// «(2) RTAinJapan - Twitch» -> «RTAinJapan»
const canalClaim = (s) => (s.title || '').replace(/^\(\d+\)\s*/, '').replace(/\s+-\s+Twitch$/, '') || s.url;
/* El canal de una dirección de Twitch, en minúsculas, o '' si esa página no es de un canal: la portada, las
   categorías, el inventario de drops, un video suelto… */
const NO_SON_CANALES = new Set('directory drops inventory videos collections settings subscriptions wallet search prime turbo downloads jobs store following friends login signup team u p products payments checkout activate privacy legal annual-recap'.split(' '));
function canalTwitch(u) {
  let p = []; try { const x = new URL(u); if (/^((www|m)\.)?twitch\.tv$/.test(x.hostname)) p = x.pathname.toLowerCase().split('/').filter(Boolean); } catch { /* no es una dirección */ }
  if (/^(moderator|popout|embed)$/.test(p[0])) p.shift();
  return /^[\w-]{2,}$/.test(p[0] || '') && !NO_SON_CANALES.has(p[0]) ? p[0] : '';
}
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
  else { tab.lowRes = false; tab.claimRechazado = false; tab.twitchClaims = tab.twitchDrops = 0; delete tab.lootStart; claimDevuelve(tab); }
  renderTabs(); updateLootUI();
}
function enModoClaim(tab, modo) {
  tab.lowRes = modo === 'fondo';
  if (tab.lowRes) { claimCalla(tab); mandaClaim(tab); } else claimDevuelve(tab);
  renderTabs(); updateLootUI();
}
/* Al volver a un directo que está de fondo no se oye y se ve borroso, y el reproductor de Twitch enseña su
   volumen como siempre: se dice por qué, con la salida a mano. */
function claimAvisa(tab) {
  if (!tab.autoLoot || !tab.lowRes) return;
  toast('Este directo está de fondo: ' + (tab.muted ? 'sin sonido y ' : '') + 'en la calidad mínima', { label: 'Lo estoy viendo', tab: tab.id, alPulsar: () => { if (tab.autoLoot && tabs.includes(tab)) enModoClaim(tab, 'viendo'); } });
}
const mismoCanal = (a, b) => !!canalTwitch(a.url) && canalTwitch(a.url) === canalTwitch(b.url) && particionDeTab(a) === particionDeTab(b);
const cabeClaim = (tab) => tab.autoLoot || sesionesClaim().length < MAX_CLAIM;
// `enLugarDe`: con dos canales ya en marcha, el que deja su sitio.
function activateAutoLoot(tab, modo = 'fondo', enLugarDe = null) {
  if (!tab || tab.kind !== 'web') return;
  // El mismo canal en otra pestaña no suma: se pasa a esta con lo que llevaba.
  const repite = !tab.autoLoot && sesionesClaim().find((t) => mismoCanal(t, tab));
  if (repite) { tab.twitchClaims = repite.twitchClaims; tab.twitchDrops = repite.twitchDrops; tab.claimRechazado = repite.claimRechazado; tab.lootStart = repite.lootStart; setAutoLoot(repite, false); }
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
  tab.autoLoot = true; tab.twitchClaims = claim.n; tab.twitchDrops = claim.drops || 0; tab.lootStart = claim.desde;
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
  limpiaBajasRat(); anclarPop(els.ratPop, els.sbRat);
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
/* La descarga sale debajo del panel, con su avance (Dosa eligió la 2, «la descarga debajo», 2026-12-28): se ve
   cómo va sin cerrarlo ni abrir el de descargas. Las que ya han acabado se quitan la próxima vez que se abre. */
const ratFilas = new Map();   // id de la descarga -> su fila
function quitaBajaRat(id) { ratFilas.get(id)?.remove(); ratFilas.delete(id); }
function pintaBajaRat(m) { const fila = ratFilas.get(m.id); if (fila) pintaFilaDescarga(fila, m, () => quitaBajaRat(m.id)); }
function limpiaBajasRat() { for (const id of [...ratFilas.keys()]) if (dlMeta.get(id)?.state !== 'progressing') quitaBajaRat(id); }
let ratPreparando = false;
async function ratGrab(mode) {
  const url = els.ratUrl.value.trim();
  if (!/^https?:/.test(url)) { toast('Pega un enlace válido'); return; }
  if (ratPreparando) return;
  ratPreparando = true;
  const tarda = setTimeout(() => toast('Preparando el descargador…'), 900);   // la primera vez tiene que bajarlo
  let id = null;
  try { id = await window.navirisApp.ytDownload(url, mode, mode === 'video' ? els.ratQuality.value : ''); } catch { /* se dice abajo */ }
  clearTimeout(tarda); ratPreparando = false;
  const m = id && dlMeta.get(id);
  if (!m) { toast('No se pudo empezar la descarga'); return; }
  while (ratFilas.size > 2) quitaBajaRat(ratFilas.keys().next().value);   // tres a la vista como mucho; el resto sigue en Descargas
  const fila = filaDescarga(id); ratFilas.set(id, fila); els.ratBajas.prepend(fila); pintaBajaRat(m);
  if (!els.ratPop.classList.contains('hidden')) anclarPop(els.ratPop, els.sbRat);   // ha crecido
}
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
