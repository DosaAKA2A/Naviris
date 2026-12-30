/* Barra de pestañas: arrastre, pintado, movimiento, pantalla dividida y pestañas en vertical. */

/* ===== Arrastrar pestañas =====
   Con eventos de PUNTERO, no con el arrastre de HTML5, que no dice dónde se
   soltó si fue fuera de la ventana.

   La pestaña VIAJA con el ratón y las demás se apartan para dejarle el hueco
   donde caería (Dosa, 2026-12-20: «que se vea si queda delante o detrás»). El
   orden de verdad no cambia hasta soltar: mientras, todo es transform, así la
   barra no se rehace a cada paso. Si se rehace por otra cosa (una pestaña que
   se cierra sola, una que empieza a sonar), colocaArrastre() lo vuelve a poner.

   Al alejarla de la barra se despega: se cierra su hueco y la lleva el ratón
   como una tarjeta, que es una ventanita de main (fantasma-pestana.js) porque
   tiene que verse también fuera de esta ventana. */
let arrastre = null;
const UMBRAL_ARRASTRE = 5;    // px antes de considerarlo arrastre y no un clic
const UMBRAL_SACAR = 30;      // px fuera de la barra para despegarla

function empiezaArrastre(e, tab) {
  if (e.button !== 0) return;
  // Los botones de dentro (cerrar, silenciar) hacen lo suyo.
  if (e.target.closest('.t-close, .t-mute')) return;
  /* La pestaña se abre al APRETAR, como en Chrome, y no al soltar. Con el
     clic había que apretar y soltar sobre el MISMO elemento, y la barra se
     rehace cuando cambia algo que se ve (al cerrar, al dormirse, al sonar):
     si eso caía entre apretar y soltar, el clic se perdía y había que dar
     otro (Dosa, 2026-12-15, «a veces tengo que dar doble click»). Medido:
     rehaciendo la barra a mitad de clic, 0 de 6 clics cambiaban de pestaña. */
  /* Si esta misma pulsación es la que la abre, su clic no la sube al inicio
     (eso es para un clic sobre la que ya estabas viendo, ver makeTabEl). */
  tab.abiertaAlApretar = tab.id !== activeId;
  if (tab.abiertaAlApretar) activateTab(tab.id);
  const esp = espacioDeTab(tab);
  arrastre = {
    id: tab.id, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, puntero: e.pointerId,
    movido: false, fuera: false,
    // Una fijada no se despega, ni la de un espacio protegido: fuera de él saldría con otra sesión.
    sacable: !tab.pinned && !(esp && esp.bloqueado)
  };
}

const enVertical = () => document.documentElement.classList.contains('vtabs');
/* Mide las pestañas de su mismo bloque (fijadas y sueltas no se mezclan) con
   offsetLeft/offsetTop, que no cuentan los transform ni las animaciones. */
function mideArrastre(a) {
  const v = enVertical(), fijada = !!tabs.find((t) => t.id === a.id)?.pinned;
  a.vertical = v;
  a.orden = tabsVisibles().filter((t) => !!t.pinned === fijada).map((t) => {
    const n = els.tabstrip.querySelector('.tab[data-tab-id="' + t.id + '"]:not(.ida)');
    return n && { id: t.id, n, ini: v ? n.offsetTop : n.offsetLeft, tam: v ? n.offsetHeight : n.offsetWidth };
  }).filter(Boolean);
  a.desde = a.hasta = a.orden.findIndex((c) => c.id === a.id);
  return a.desde >= 0;
}
function colocaArrastre(deNuevo) {
  const a = arrastre;
  if (!a || !a.movido) return;
  if (deNuevo) {
    const ini = a.orden?.[a.desde]?.ini;
    if (!mideArrastre(a)) { cancelaArrastrePestana(); return; }
    // Si se movió de sitio (se cerró una de delante), el ratón sigue cogiéndola por el mismo punto.
    if (ini != null) { const d = a.orden[a.desde].ini - ini; if (a.vertical) a.y0 += d; else a.x0 += d; }
  }
  const { orden, desde } = a, yo = orden[desde], ult = orden[orden.length - 1];
  const mueve = a.vertical ? a.y - a.y0 : a.x - a.x0;
  const d = Math.max(orden[0].ini - yo.ini, Math.min(mueve, ult.ini + ult.tam - yo.ini - yo.tam));
  // Cede el sitio la que ya tiene la mitad tapada.
  let hasta = desde;
  if (!a.fuera) orden.forEach((c, i) => {
    const medio = c.ini + c.tam / 2;
    if (i > desde && yo.ini + d + yo.tam > medio) hasta = i;
    if (i < desde && yo.ini + d < medio && i < hasta) hasta = i;
  });
  a.hasta = hasta;
  const eje = a.vertical ? 'translateY(' : 'translateX(', paso = yo.tam + HUECO_PESTANA;
  orden.forEach((c, i) => {
    if (i === desde) return;
    const s = a.fuera ? (i > desde ? -paso : 0) : i > desde && i <= hasta ? -paso : i < desde && i >= hasta ? paso : 0;
    c.n.style.transform = s ? eje + s + 'px)' : '';
  });
  yo.n.classList.add('dragging');
  yo.n.classList.toggle('despegada', a.fuera);
  yo.n.style.transform = eje + d + 'px)';
}
function quitaArrastre() {
  const a = arrastre; arrastre = null;
  document.body.classList.remove('arrastrando-pestana', 'sacando-pestana');
  try { if (a) els.tabstrip.releasePointerCapture(a.puntero); } catch { /* ya suelto */ }
  return a;
}
// La barra se rehace desde donde se ve todo ahora: cada pestaña vuelve deslizándose a su sitio.
function cancelaArrastrePestana() {
  const a = quitaArrastre(); if (!a) return;
  if (a.fuera) window.navirisApp.arrastreCancela();
  if (a.movido) renderTabs(true);
}

function mueveA(fromId, toId, antes) {
  const from = tabs.findIndex((t) => t.id === fromId);
  const to = tabs.findIndex((t) => t.id === toId);
  if (from === -1 || to === -1) return false;
  if (!!tabs[from].pinned !== !!tabs[to].pinned) return false;
  const [moved] = tabs.splice(from, 1);
  // El indice de destino se vuelve a buscar DESPUES de sacarla: si no, al
  // mover hacia la derecha se cuela una posicion de menos.
  const j = tabs.findIndex((t) => t.id === toId);
  if (j === -1) { tabs.splice(from, 0, moved); return false; }
  tabs.splice(antes ? j : j + 1, 0, moved);
  return true;
}

// A cuánto está el punto de la barra (la columna, en vertical); 0 = encima.
function lejosDeLaBarra(x, y) {
  const r = (enVertical() ? els.vtabsCol : document.getElementById('titlebar')).getBoundingClientRect();
  return Math.max(r.left - x, x - r.right, r.top - y, y - r.bottom, 0);
}
window.addEventListener('pointermove', (e) => {
  const a = arrastre;
  if (!a || e.pointerId !== a.puntero) return;
  a.x = e.clientX; a.y = e.clientY;
  const empieza = !a.movido;
  if (empieza) {
    if (Math.abs(a.x - a.x0) < UMBRAL_ARRASTRE && Math.abs(a.y - a.y0) < UMBRAL_ARRASTRE) return;
    a.movido = true;
    document.body.classList.add('arrastrando-pestana');
    try { els.tabstrip.setPointerCapture(a.puntero); } catch { /* puntero ya suelto */ }
  }
  const tab = tabs.find((t) => t.id === a.id);
  if (!tab) { cancelaArrastrePestana(); return; }
  // Para volver a pegarla basta acercarse; para despegarla hay que alejarse de verdad.
  const lejos = lejosDeLaBarra(a.x, a.y);
  const fuera = a.sacable && (a.fuera ? lejos > 4 : lejos > UMBRAL_SACAR);
  if (fuera !== a.fuera) {
    a.fuera = fuera;
    document.body.classList.toggle('sacando-pestana', fuera);
    if (fuera) {
      let wc = null;
      try { wc = tab.webview && !tab.asleep ? tab.webview.getWebContentsId() : null; } catch { /* aún sin montar */ }
      const z = els.content.getBoundingClientRect();
      window.navirisApp.arrastreEmpieza({
        zona: { x: z.left, y: z.top, width: z.width, height: z.height },
        url: tab.kind === 'web' ? (tab.sleptUrl || tab.url) : null, contenedor: tab.contenedor ? tab.contenedor.id : null,
        titulo: tab.title, icono: tab.favicon || '', wc, historial: tab.asleep ? tab.historial || null : null, sola: tabs.length < 2,
        claim: tab.autoLoot ? { viendo: !tab.lowRes, n: tab.twitchClaims || 0, drops: tab.twitchDrops || 0, desde: tab.lootStart } : null
      });
    } else window.navirisApp.arrastreCancela();
  }
  if (fuera) window.navirisApp.arrastreMueve(e.screenX, e.screenY);
  colocaArrastre(empieza);
});

window.addEventListener('pointerup', async (e) => {
  if (!arrastre || e.pointerId !== arrastre.puntero) return;
  if (!arrastre.movido) { quitaArrastre(); return; }   // fue un clic, ya lo trata el click
  const a = quitaArrastre();
  /* El clic llega DESPUES del pointerup. Sin esta marca, soltar una pestaña
     encima de otra activaba esa otra. */
  document.body.classList.add('acaba-de-arrastrar');
  setTimeout(() => document.body.classList.remove('acaba-de-arrastrar'), 0);
  if (a.fuera) {
    const r = await window.navirisApp.arrastreSuelta().catch(() => null);
    const tab = tabs.find((x) => x.id === a.id);
    if (r && tab) {
      // Era la única: una ventana sacada se va con ella, la principal se queda con el hub.
      if (tabs.length === 1 && SACADA) { window.navirisApp.close(); return; }
      closeTab(tab.id, true);
      renderTabs(true);
      return;
    }
  } else if (a.hasta !== a.desde) mueveA(a.id, a.orden[a.hasta].id, a.hasta < a.desde);
  renderTabs(true); saveSession();
});
// Si el puntero se pierde (alt-tab, la ventana deja de tener el foco) no se
// queda un arrastre colgado para siempre. Esc la devuelve a su sitio.
window.addEventListener('pointercancel', cancelaArrastrePestana);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && arrastre && arrastre.movido) { e.preventDefault(); e.stopImmediatePropagation(); cancelaArrastrePestana(); }
}, true);

/* ===== Una pestaña que llega de OTRA ventana =====
   main dice por dónde pasa el ratón. Si está en la barra se abre un hueco donde
   caería; al soltar, la pestaña entra justo ahí. */
const huecoPestana = document.createElement('div'); huecoPestana.className = 'tab-hueco';
let huecoDelante = null;   // id de la pestaña que quedaría detrás; null = al final
function cierraHueco() { if (huecoPestana.isConnected) { huecoPestana.remove(); ajustaPestanas(); } }
window.navirisApp.onArrastre((que, d) => {
  if (que === 'fuera') { cierraHueco(); return; }
  if (que === 'encima') {
    // En un espacio protegido no entra nada de fuera: cambiaría de sesión.
    const dentro = lejosDeLaBarra(d.x, d.y) <= 10 && !espacioProtegidoActivo();
    window.navirisApp.arrastreDentro(dentro);
    if (!dentro) { cierraHueco(); return; }
    const v = enVertical(), r = els.tabstrip.getBoundingClientRect();
    const p = v ? d.y - r.top + els.tabstrip.scrollTop : d.x - r.left + els.tabstrip.scrollLeft;
    const sig = [...els.tabstrip.querySelectorAll('.tab:not(.ida):not(.pinned)')]
      .find((n) => p < (v ? n.offsetTop + n.offsetHeight / 2 : n.offsetLeft + n.offsetWidth / 2)) || null;
    huecoDelante = sig ? Number(sig.dataset.tabId) : null;
    if (!huecoPestana.isConnected || huecoPestana.nextElementSibling !== sig) {
      els.tabstrip.insertBefore(huecoPestana, sig);
      ajustaPestanas();
    }
    return;
  }
  cierraHueco();
  const cont = d.contenedor ? contenedores.find((c) => c.id === d.contenedor) || null : null;
  const tab = createTab(d.url, true, cont);
  retomaClaim(tab, d.claim);
  if (huecoDelante !== null && mueveA(tab.id, huecoDelante, true)) renderTabs(true);
  huecoDelante = null;
  saveSession();
});
// Firma del estado visible de las pestañas: si no cambia, no se repinta. Antes
// se recreaba la barra entera en CADA evento (título, favicon, media-started,
// media-paused...), y en páginas con vídeo eso llegaba varias veces por segundo:
// las pestañas parecían temblar porque el navegador rehacía el layout sin parar.
/* Dos firmas: la de la FORMA de la barra (qué pestañas hay, en qué orden y en
   qué estado) y la completa, que suma lo que cambia sin parar al cargar una
   página: el título y el icono. */
function firmaForma() {
  return tabs.map((t) => [t.id, t.id === activeId, !!t.asleep,
    !!t.autoLoot, !!t.audible, !!t.muted, !!t.agentControlled, !!t.pinned,
    t.espacio || '', t.contenedor ? t.contenedor.id : ''].join('\u0001')).join('\u0002') + '|' + (espacioActivo || '');
}
function firmaTabs() {
  return firmaForma() + '|' + tabs.map((t) => t.title + '\u0001' + (t.favicon || '')).join('\u0002');
}
/* Si solo cambiaron títulos o iconos, se cambian en su sitio en vez de rehacer
   la barra. Rehacerla destruía la pestaña que estaba bajo el ratón, y un clic
   a medias (en la X, con la rueda) se perdía. Al abrir una página es cuando
   más pasa: el título y el icono llegan varias veces en el primer segundo.
   Devuelve false si falta alguna pestaña: entonces se rehace entera. */
function actualizaEnSitio() {
  const vis = tabsVisibles();
  const nodos = vis.map((t) => els.tabstrip.querySelector('.tab[data-tab-id="' + t.id + '"]:not(.ida)'));
  if (nodos.some((n) => !n)) return false;
  vis.forEach((tab, i) => refrescaTabEl(nodos[i], tab));
  return true;
}
function refrescaTabEl(el, tab) {
  const emergente = textoEmergente(tab);
  if (el.title !== emergente) el.title = emergente;
  const tit = el.querySelector('.t-title');
  if (tit && tit.textContent !== tab.title) tit.textContent = tab.title;
  const fav = el.querySelector('.t-fav');
  const icono = tab.kind !== 'web' ? 'hub' : (tab.favicon || '');
  if (fav && fav.dataset.icono !== icono) pintaIconoPestana(fav, tab);
}
/* Pone la barra al día aprovechando el elemento de cada pestaña que ya estaba
   (2026-12-21). Antes se vaciaba y se creaban todas en cada cambio de pestaña:
   con 50 abiertas, en un equipo lento eran unos 20 ms de JavaScript por clic
   (medido con benchmark/interfaz.cjs). Lo que ya no toca (cerradas, fantasmas,
   lengüeta, hueco) se quita, como hacía el vaciado. */
let animsBarra = [];   // animaciones de sitio de la última tanda, por si hay que cortarlas
function ponPestanas(vis) {
  const strip = els.tabstrip, enMano = !!(arrastre && arrastre.movido);
  const habia = new Map();
  for (const n of [...strip.children]) {
    if (n.deTab && !n.classList.contains('ida')) habia.set(n.deTab, n); else n.remove();
  }
  /* Su animación a medias se corta: la foto (fotoPestanas) ya guardó dónde se
     veía cada una, y la nueva sale de ahí. */
  for (const a of animsBarra) a.cancel();
  animsBarra = [];
  const nodos = vis.map((tab) => {
    const n = habia.get(tab);
    if (!n || n.piezas !== piezasTab(tab)) return makeTabEl(tab);
    habia.delete(tab);
    const clase = claseTab(tab);
    if (n.className !== clase) n.className = clase;
    if (!enMano && n.style.length) n.style.cssText = '';   // lo que dejó un arrastre; con una en la mano lo recoloca colocaArrastre
    refrescaTabEl(n, tab);
    return n;
  });
  for (const n of habia.values()) n.remove();
  // De atrás adelante, solo se mueve la que no está en su sitio.
  for (let i = nodos.length - 1, sig = null; i >= 0; sig = nodos[i--]) {
    if (nodos[i].parentNode !== strip || nodos[i].nextSibling !== sig) strip.insertBefore(nodos[i], sig);
  }
}
let ultimaFirmaTabs = null, ultimaFormaTabs = null;
function renderTabs(forzar) {
  // AutoClaim se tiñe del morado de Twitch cuando la pestaña activa es un
  // canal (antes del early-return: es barato y depende de la pestaña activa)
  els.sbLoot.classList.toggle('on-twitch', activeIsTwitch());
  const f = firmaTabs();
  if (!forzar && f === ultimaFirmaTabs) return;
  const forma = firmaForma();
  if (!forzar && forma === ultimaFormaTabs && actualizaEnSitio()) { ultimaFirmaTabs = f; mandaPestanasEnlace(); return; }
  ultimaFirmaTabs = f; ultimaFormaTabs = forma; mandaPestanasEnlace();
  // Con una pestaña en la mano no hay viaje: la barra se rehace debajo de ella.
  const antes = arrastre && arrastre.movido ? null : fotoPestanas();
  // AutoClaim: sin grupo de pestañas acopladas; las que reclaman (dos como mucho)
  // se quedan en su sitio con su indicador (.farming)
  els.tabstrip.classList.remove('deslizando');
  ponPestanas(tabsVisibles());
  ajustaPestanas();
  if (antes) animaPestanas(antes);
  pestanaPintadaActiva = activeId;
  colocaArrastre(true);
}
/* ===== Movimiento de la barra de pestañas (Naviris 3) =====
   La sección «Movimiento» de las propuestas, en la barra de verdad. Solo
   transform y opacity, con la API de animaciones del navegador: cada una sale
   de donde está lo que se ve, así que una interrumpida no salta.
   - Pestaña nueva: entra en 240 ms (frena). La que se cierra se va en 160 ms
     (acelera) y las vecinas ocupan su sitio deslizándose (FLIP, 200 ms).
   - Cambiar de pestaña con el ratón: la lengüeta de la hoja viaja de la que se
     deja a la nueva en 220 ms (frena).
   Lo que se hace con el teclado (Ctrl+T, Ctrl+W, Ctrl+Tab, Ctrl+1…) no se
   anima, ni las pestañas en vertical, ni una tanda grande (restaurar sesión).
   Con «reducir movimiento» solo quedan los fundidos. */
let movTeclado = false, pestanaPintadaActiva = null;
const movReducido = matchMedia('(prefers-reduced-motion: reduce)');
function fotoPestanas() {
  const strip = els.tabstrip;
  if (movTeclado || document.documentElement.classList.contains('vtabs') || !strip.isConnected || !strip.offsetWidth) return null;
  const cajas = new Map();
  for (const n of strip.children) if (n.classList.contains('tab') && !n.classList.contains('ida')) cajas.set(Number(n.dataset.tabId), { n, r: n.getBoundingClientRect() });
  // Una lengüeta a medio viaje: la siguiente sale de donde se ve ahora.
  const leng = strip.querySelector('#tab-lengueta');
  return { cajas, leng: leng ? leng.getBoundingClientRect() : null, strip: strip.getBoundingClientRect() };
}
function animaPestanas(antes) {
  const strip = els.tabstrip, reducido = movReducido.matches;
  const ahora = new Map([...strip.querySelectorAll('.tab:not(.ida)')].map((n) => [Number(n.dataset.tabId), n]));
  const nuevas = [...ahora.keys()].filter((id) => !antes.cajas.has(id));
  const idas = [...antes.cajas.keys()].filter((id) => !ahora.has(id));
  if (nuevas.length > 2 || idas.length > 3) return;   // restaurar sesión, cerrar otras…
  for (const id of nuevas) {
    animsBarra.push(ahora.get(id).animate(reducido ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }],
      { duration: 240, easing: 'cubic-bezier(.16,1,.3,1)' }));
  }
  // La que se cierra: un fantasma en su sitio que se apaga.
  for (const id of idas) {
    const { n, r } = antes.cajas.get(id);
    n.classList.remove('active'); n.classList.add('ida'); n.inert = true;
    n.style.cssText = `position:absolute;bottom:0;left:${r.left - antes.strip.left + strip.scrollLeft}px;width:${r.width}px;pointer-events:none`;
    strip.appendChild(n);
    n.animate(reducido ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.92)' }],
      { duration: 160, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' }).onfinish = () => n.remove();
  }
  if (reducido) return;
  // Las que se mueven de sitio (al abrir, cerrar o reordenar), de su sitio de antes al nuevo.
  for (const [id, n] of ahora) {
    const a = antes.cajas.get(id); if (!a) continue;
    const dx = a.r.left - n.getBoundingClientRect().left;
    if (Math.abs(dx) > .5) animsBarra.push(n.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.16,1,.3,1)' }));
  }
  deslizaLengueta(antes, ahora);
}
function deslizaLengueta(antes, ahora) {
  const strip = els.tabstrip, n = ahora.get(activeId);
  const desde = antes.leng || (pestanaPintadaActiva !== activeId ? antes.cajas.get(pestanaPintadaActiva)?.r : null);
  if (!n || !desde || !antes.cajas.has(activeId)) return;   // una pestaña nueva ya entra con su propio fundido
  const r = n.getBoundingClientRect();
  if (Math.abs(desde.left - r.left) < .5) return;
  const leng = document.createElement('span'); leng.id = 'tab-lengueta';
  leng.style.cssText = `left:${n.offsetLeft}px;width:${r.width}px`;
  strip.prepend(leng);
  strip.classList.add('deslizando');
  leng.animate([{ transform: `translateX(${desde.left - r.left}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.16,1,.3,1)' })
    .onfinish = () => { if (leng.isConnected) { leng.remove(); strip.classList.remove('deslizando'); } };
}
/* ===== Pantalla dividida =====
   Dos pestañas visibles a la vez. No se crea nada nuevo: los webviews que ya
   existen dejan de ocupar el ancho entero y se reparten el hueco, así que la de
   la derecha sigue siendo una pestaña de verdad (su historial, su sonido, su
   sitio en la barra). El acompañante se marca con `divId`; la izquierda es
   siempre la pestaña activa. */
function aplicaDivision() {
  const compa = tabs.find((t) => t.id === divId);
  if (!compa || compa.kind !== 'web' || compa.id === activeId || !enEspacio(compa)) divId = null;
  els.content.classList.toggle('dividido', !!divId);
  els.divBarra.classList.toggle('hidden', !divId);
  for (const t of tabs) {
    if (!t.webview) continue;
    t.webview.classList.remove('izq', 'der');
    if (!divId) continue;
    if (t.id === activeId) t.webview.classList.add('izq');
    else if (t.id === divId) { t.webview.classList.add('der'); t.webview.classList.add('active'); }
  }
}

function dividirCon(tab) {
  if (!tab || tab.kind !== 'web') { toast('Solo se puede dividir con una pestaña web'); return; }
  if (tab.id === activeId) { toast('Elige una pestaña distinta de la que estás viendo'); return; }
  if (tab.asleep) despiertaPestana(tab);
  tab.lastActive = Date.now();   // se está viendo: el ahorro de energía no la cuenta como olvidada
  divId = tab.id;
  aplicaDivision();
  if (tab.claimEspera) claimDevuelve(tab);
  renderTabs();
  toast('Pantalla dividida — el botón del centro la deshace');
}

function salirDivision() {
  if (divId === null) return;
  divId = null;
  aplicaDivision();
  activateTab(activeId);   // devuelve el ancho entero a la que queda
  renderTabs();
}

/* ===== Pestañas en vertical =====
   El #tabstrip es UNO solo y se muda de sitio: al titlebar o a la columna de la
   izquierda. Así renderTabs, el arrastre, los menús de pestaña y las mini de
   AutoLoot siguen funcionando sin tocarlos, y no hay dos listas que puedan
   contar cosas distintas. */
function aplicaVerticales(on) {
  const strip = els.tabstrip;
  if (!strip || !els.vtabsCol) return;
  document.documentElement.classList.toggle('vtabs', !!on);
  els.vtabsCol.classList.toggle('hidden', !on);
  if (on) els.vtabsSlot.appendChild(strip);
  else els.newtabBtn.parentNode.insertBefore(strip, els.newtabBtn);
  ajustaPestanas();
}

/* Lo que mide una pestaña con sitio de sobra y el hueco entre dos. Tienen que
   ir a la par con `.tab { max-width }` y `#tabstrip { gap }` del CSS. */
const ANCHO_PESTANA = 240, HUECO_PESTANA = 2;
/* Cuánto le toca a cada pestaña con el ancho que hay: por debajo de cierto
   tamaño se les quita primero la X y luego el título, hasta quedarse en el
   favicon. Lo decide JS porque el CSS no puede medir a sus hermanas. */
function ajustaPestanas() {
  const strip = els.tabstrip;
  // Con la primera activa, su lado sigue recto por el de la hoja (ver #tabstrip en el CSS)
  document.documentElement.classList.toggle('primera-activa', !!strip.querySelector('.tab:not(.ida)')?.classList.contains('active'));
  // En vertical cada pestaña ocupa el ancho entero: no hay nada que repartir, y
  // los modos compacto/mínimo esconderían el título teniendo sitio de sobra.
  if (document.documentElement.classList.contains('vtabs')) {
    strip.classList.remove('compacto', 'minimo'); strip.style.flexBasis = ''; return;
  }
  const sueltas = strip.querySelectorAll('.tab:not(.pinned):not(.ida), .tab-hueco').length;
  if (!sueltas) { strip.classList.remove('compacto', 'minimo'); strip.style.flexBasis = ''; return; }
  let fijas = 0;
  strip.querySelectorAll('.tab.pinned:not(.ida)').forEach((t) => { fijas += t.offsetWidth + HUECO_PESTANA; });
  /* EL ANCHO QUE PIDE LA BARRA. Sin esto se quedaba en la mitad de la ventana
     y las pestañas salian estrechas con hueco vacio al lado (medido el
     2026-08-30: 503 px de 1260). Se pide lo que ocuparian todas a su ancho
     completo; si no cabe, el `flex-shrink` las encoge como siempre. */
  const cs = getComputedStyle(strip), relleno = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  strip.style.flexBasis = (relleno + fijas + sueltas * (ANCHO_PESTANA + HUECO_PESTANA)) + 'px';
  const cada = (strip.clientWidth - relleno - fijas) / sueltas - HUECO_PESTANA;
  strip.classList.toggle('compacto', cada < 108);
  strip.classList.toggle('minimo', cada < 66);
}
window.addEventListener('resize', ajustaPestanas);
function toggleMute(tab) {
  tab.claimMudo = false;   // lo ha tocado la persona: AutoClaim ya no decide su sonido
  tab.muted = !tab.muted;
  try { tab.webview?.setAudioMuted(tab.muted); } catch {}
  // Devolverle el sonido teniéndolo delante es ponerse a verlo: vuelve también la calidad.
  if (!tab.muted && tab.autoLoot && tab.lowRes && tabALaVista(tab)) enModoClaim(tab, 'viendo');
  renderTabs();
}
