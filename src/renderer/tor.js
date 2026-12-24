/* La VPN por dentro, en la interfaz: el inicio con la ruta, el país y la sesión propia de cada
   pestaña. Entrar y salir de ella: renderer/vpn.js. El mapa: renderer/tor-ruta.js. Qué se
   cierra y por qué: tor/modo.js, tor/puente.js y tor/sesiones.js.
   En la interfaz se llama VPN (Dosa); que por dentro es la red Tor lo dice «Qué protege». */
let torEstado = { estado: 'arrancando', progreso: 0, motivo: null, pais: null };
let torLibre = null;      // la sesión ya preparada para la próxima pestaña
let torPaises = [];
let torSalida = null;     // { pais, ip } de la pestaña que se ve
const NOMBRE_PAIS = new Intl.DisplayNames(['es'], { type: 'region' });
const torPais = (c) => { try { return NOMBRE_PAIS.of(c.toUpperCase()); } catch { return c; } };

const torPide = () => window.navirisApp.tor.nueva().then((p) => { torLibre = p; }, () => { torLibre = null; });
/* Le da a la pestaña su sesión. Devuelve true si ya la tiene; si hay que esperar, la
   pestaña carga sola en cuanto llegue (nunca antes: sin sesión propia no se monta). */
function torDaSesion(tab, url) {
  if (tab.particionTor) return true;
  if (torLibre) { tab.particionTor = torLibre; torLibre = null; torPide(); return true; }
  tab.kind = 'web'; tab.url = url;
  const primera = !tab.torPendiente; tab.torPendiente = url;
  if (primera) window.navirisApp.tor.nueva().then((p) => {
    const u = tab.torPendiente; tab.torPendiente = null;
    if (!tabs.includes(tab)) { window.navirisApp.tor.suelta(p); return; }
    tab.particionTor = p; attachWebview(tab, u); if (tab.id === activeId) activateTab(tab.id);
  }, () => { tab.torPendiente = null; toast('No se pudo preparar la pestaña'); });
  return false;
}
// La sesión se vacía cuando ya no queda ninguna pestaña en ella.
function torSueltaSesion(tab) {
  const p = tab.particionTor;
  if (p && !tabs.some((t) => t !== tab && t.particionTor === p)) setTimeout(() => window.navirisApp.tor.suelta(p), 300);
}

// Solo webs: un archivo del equipo o un mailto: dejaban la pestaña en «Cargando…» para siempre.
const TOR_NO_ABRE = 'Desde la VPN no se abren archivos: podrían conectarse con tu IP de verdad';
function torSeAbre(url) {
  if (/^(https?|about|blob|data|javascript):/i.test(url) || /^view-source:https?:/i.test(url)) return true;
  toast(/^file:/i.test(url) ? TOR_NO_ABRE : 'Esa dirección no se abre en la VPN');
  return false;
}
const torSinRed = () => !navigator.onLine || !!torEstado.sinRed;
const torSinSalida = () => torEstado.estado !== 'listo' || torSinRed();
/* «Reintentar» en la página de error. Si Tor está parado se levanta, y la página se abre sola en
   cuanto conecte (torRecargaCaidas); si está bien, se prueba por otro camino. true: no hay que recargar ahora. */
function torReintenta(tab) {
  if (torEstado.estado !== 'listo') { tab.fallo.sinTor = true; if (torEstado.estado === 'error') window.navirisApp.tor.reintenta(); pintaFallo(); return true; }
  window.navirisApp.tor.otroCamino(tab.particionTor, tab.fallo.url);
  return false;
}
// Las que no se abrieron porque no había salida, al volver: solo esas.
function torRecargaCaidas() { for (const t of tabs) if (t.fallo && t.fallo.sinTor && t.webview) { t.fallo.sinTor = false; recargaWv(t.webview); } }

// Por qué no se abrió una página, dicho para esta ventana.
function torMotivo(h, c) {
  if (!navigator.onLine) return ['No hay conexión a internet', 'Revisa tu wifi o tu cable. La página se abrirá sola cuando vuelva.'];
  if (torEstado.estado === 'arrancando') return ['Conectando…', 'Está tardando más de lo normal. La página se abrirá sola en cuanto conecte.'];
  if (torEstado.estado !== 'listo') return ['La VPN se ha parado', 'Mientras no vuelva, aquí no sale nada. Tus otros espacios siguen igual. «Reintentar» la levanta.'];
  if (torEstado.sinRed) return ['La VPN no consigue salir', 'Parece que no hay internet. La página se abrirá sola cuando vuelva.'];
  if (/\.onion$/i.test(h)) return ['Esta dirección .onion no contesta', 'Puede estar apagada. Muchas solo funcionan a ratos.'];
  if (c <= -200 && c > -300) return ['La conexión no es segura', 'El certificado de ' + h + ' no es válido, así que Naviris no abrió la página.'];
  if (c === -310) return ['No se puede abrir por la VPN', 'Puede que ' + h + ' no tenga conexión cifrada, y aquí nada se abre sin cifrar.'];
  if (c <= -100 && c > -200) return ['No se pudo abrir de forma segura', h + ' no contesta, no deja entrar por la VPN o no tiene conexión cifrada. Revisa que la dirección esté bien escrita. «Reintentar» prueba por otro camino' + (torEstado.pais ? '; si sigue igual, prueba con otro país.' : '.')];
  return ['No se puede acceder a este sitio', 'La página no se pudo cargar. «Reintentar» prueba por otro camino.'];
}

/* ===== La ruta que se enseña ===== */
let torCamino = null, torFaltan = 0;   // { id, saltos } de un camino abierto ahora mismo
async function torPideRuta() {
  if (torSinSalida() || torCambiando) return;
  const r = await window.navirisApp.tor.ruta().catch(() => null);
  if (r) { torCamino = r; torFaltan = 0; } else { torCamino = null; if (torFaltan++ < 12) setTimeout(torPideRuta, 1200); }   // al arrancar tarda un poco en haber uno
  pintaTor();
}

let torCambiando = false;
async function torElige(pais) {
  if (torCambiando || torEstado.estado !== 'listo' || (pais || null) === (torEstado.pais || null)) return;
  torCambiando = true; torCamino = null; torEstado = { ...torEstado, pais: pais || null }; pintaTor();
  let fallo = null;
  try { ({ fallo, ...torEstado } = await window.navirisApp.tor.ponPais(pais || null)); }
  catch { fallo = { motivo: 'fallo' }; torEstado = await window.navirisApp.tor.estado().catch(() => torEstado); }
  torCambiando = false;
  if (fallo) {
    const n = torPais(pais || ''), porque = { 'no-coincide': `Los servidores de ${n} se ven desde ${torPais(fallo.ven || '')}, así que no te lo pongo`, 'no-contesta': `Ahora mismo los servidores de ${n} casi no contestan, así que no te lo pongo` };
    toast(porque[fallo.motivo] || 'No se pudo cambiar de país');
    torCargaPaises();
  }
  torFaltan = 0; torPideRuta(); pintaTor();
}

const torEls = {};
const TOR_HTML = `<div class="tor-mundo" aria-hidden="true"><canvas class="tor-puntos"></canvas><canvas class="tor-puntos"></canvas><canvas></canvas></div>
  <div class="tor-titulo"><h1 aria-live="polite"></h1><p class="tor-texto"></p><button type="button" class="tor-boton hidden">Reintentar</button></div>
  <div class="tor-saltos" role="list" aria-label="El camino de tu conexión">${[['Tú', 'Tu ordenador'], ['', 'Primer salto'], ['', 'Segundo salto'], ['', 'Lo que ve la web']].map(([a, b], i) => `<div class="tor-et${i === 3 ? ' on' : ''}" role="listitem" hidden><b>${a}</b><span>${b}</span></div>`).join('')}</div>
  <form class="tor-barra"><div class="tor-caja"><button type="button" class="tor-pais" aria-haspopup="menu"><i></i><span></span></button>
    <input type="text" placeholder="Busca o escribe una dirección" aria-label="Busca o escribe una dirección" spellcheck="false" autocomplete="off" maxlength="4000">
    <button type="button" class="tor-motor" aria-haspopup="menu" title="Buscador"><span></span></button></div><button class="tor-ir" aria-label="Buscar"></button></form>
  <button type="button" class="tor-que" aria-expanded="false">Qué protege</button>
  <div class="tor-nota hidden"><p>Las webs ven otra IP y tu operador no ve qué visitas. Al apagarla no queda nada.</p>
    <p>No te hace anónimo del todo: si entras en una cuenta, esa web sabrá quién eres.</p>
    <p class="fino">Por dentro usa la red Tor, y tu operador puede ver que la usas. Si te juegas algo serio, usa el navegador oficial de Tor. Tor es una marca de The Tor Project; Naviris no es un producto suyo ni cuenta con su respaldo.</p>
    <button type="button" class="tor-enlace">torproject.org</button></div><i class="tor-tinte"></i>`;
let torMapa = null;
function montaTor() {
  document.documentElement.classList.add('red-tor');
  const caja = torEls.caja = document.createElement('div'), $$ = (s) => caja.querySelector(s); caja.id = 'tor-inicio'; caja.innerHTML = TOR_HTML; els.hub.append(caja);
  Object.assign(torEls, { titulo: $$('h1'), texto: $$('.tor-texto'), reintenta: $$('.tor-boton'), pais: $$('.tor-pais'), motor: $$('.tor-motor'), barra: $$('.tor-barra'), busca: $$('input') });
  for (const b of [torEls.pais, torEls.motor]) b.insertAdjacentHTML('beforeend', window.icon('chevron-down')); $$('.tor-ir').innerHTML = window.icon('magnifying-glass');
  torEls.reintenta.addEventListener('click', () => window.navirisApp.tor.reintenta());
  barraEntera($$('.tor-caja'), torEls.busca);
  torEls.barra.addEventListener('submit', (e) => { e.preventDefault(); const t = torEls.busca.value.trim(); if (!t) { torEls.busca.focus(); return; } torEls.busca.value = ''; navigateActive(t); });
  // El país: Automático y todos los que hay ahora mismo, por orden alfabético.
  torEls.pais.addEventListener('click', () => {
    const r = torEls.pais.getBoundingClientRect(), elegido = torEstado.pais || '';
    const l = torPaises.map((p) => [torPais(p.pais), p.pais, p.pocos]).sort((a, b) => a[0].localeCompare(b[0], 'es')); l.unshift(['Automático', '', false]);
    showCtxMenu(r.left, r.top - 8, l.map(([n, p, pocos]) => ({ label: n, kbd: pocos ? 'Pocos' : '', icon: p === elegido ? 'check' : '', action: () => torElige(p) })), { titulo: 'País por el que sales', foco: torEls.pais, clase: 'tor-todos', filas: Math.ceil(l.length / 2) });
  });
  // El buscador: los que funcionan por aquí (buscadores.js). Se recuerda para la próxima vez.
  torEls.motor.addEventListener('click', () => {
    const r = torEls.motor.getBoundingClientRect();
    showCtxMenu(r.left, r.top - 8, window.naviBuscadores.lista(true).map(([id, b]) => ({ label: b.nombre + (b.nota ? ' · ' + b.nota : ''), icon: id === settings.buscador ? 'check' : '', action: () => ponBuscador(id) })), { titulo: 'Buscador', foco: torEls.motor });
  });
  const que = $$('.tor-que'), nota = $$('.tor-nota');
  const cierraNota = () => { nota.classList.add('hidden'); que.setAttribute('aria-expanded', 'false'); };
  que.addEventListener('click', () => { const abre = nota.classList.contains('hidden'); nota.classList.toggle('hidden', !abre); que.setAttribute('aria-expanded', String(abre)); });
  window.addEventListener('mousedown', (e) => { if (!nota.contains(e.target) && e.target !== que) cierraNota(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') cierraNota(); });
  $$('.tor-enlace').addEventListener('click', () => createTab('https://www.torproject.org/es/'));

  // El mapa solo se carga aquí dentro: la ventana de siempre no lo necesita.
  const pon = (src) => new Promise((bien, mal) => { const s = document.createElement('script'); s.src = src; s.onload = bien; s.onerror = mal; document.head.append(s); });
  Promise.all([pon('renderer/tor-mapa.js'), pon('ruta-vpn.js')]).then(() => pon('renderer/tor-ruta.js')).then(() => {
    const [puntos, marca, trazo] = caja.querySelectorAll('canvas'), rel = (x) => { const b = x.getBoundingClientRect(), c = caja.getBoundingClientRect(); return { x: b.left - c.left, y: b.top - c.top, w: b.width, h: b.height }; };
    const titulo = () => { const a = rel(torEls.titulo), b = rel(torEls.texto), c = rel(torEls.reintenta); return { x: a.x, y: a.y, w: Math.max(a.w, b.w), h: Math.max(b.y + b.h, c.y + c.h || 0) - a.y }; };
    torMapa = window.creaMapaVPN({ caja, puntos, marca, trazo, tinte: $$('.tor-tinte'), etiquetas: [...caja.querySelectorAll('.tor-et')], nombre: torPais, titulo: () => { const t = titulo(); return t.y + t.h; }, vetos: () => [titulo(), rel(torEls.barra), rel(que)] });
    pintaTor();
  }).catch(() => { /* sin mapa, el resto funciona igual */ });

  // El distintivo de arriba: por dónde sale esta pestaña, y qué se puede hacer.
  els.privateBadge.title = 'País por el que sale esta pestaña. Alguna web puede verte en otro'; els.privateBadge.setAttribute('role', 'button'); els.privateBadge.tabIndex = 0;
  const menu = () => {
    const b = els.privateBadge.getBoundingClientRect(), t = activeTab(), web = t && t.kind === 'web' && t.particionTor;
    showCtxMenu(b.left, b.bottom + 6, [
      { label: 'Otra IP para esta web', icon: 'arrow-path', disabled: !web || torEstado.estado !== 'listo', action: () => torOtraIP(t) },
      { label: 'Abrir esta web sin VPN', icon: 'external-link', disabled: !web || !/^https?:/i.test(t.url || ''), action: () => torAbreFuera(t.url) },
      { label: 'Cambiar de país…', icon: 'app-window', action: () => createTab() },
      { label: 'Apagar la VPN', icon: 'x-mark', action: apagaVPN }
    ], { titulo: 'VPN' });
  };
  els.privateBadge.addEventListener('click', menu);
  els.privateBadge.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); menu(); } });

  window.navirisApp.tor.alCambiar((e) => { if (torCambiando) return; const antes = torSinSalida(), estaba = torEstado.estado; torEstado = e; if (e.estado === 'listo' && estaba !== 'listo') torCargaPaises(); if (torSinSalida()) torCamino = null; else if (!torCamino) { torFaltan = 0; torPideRuta(); } pintaTor(); pintaFallo(); if (antes && !torSinSalida()) torRecargaCaidas(); });
  for (const que2 of ['online', 'offline']) window.addEventListener(que2, () => { pintaTor(); pintaFallo(); if (que2 === 'online' && !torSinSalida()) setTimeout(torRecargaCaidas, 1500); });
  window.navirisApp.tor.alSalir(() => torMiraSalida());
  window.navirisApp.tor.alCambiarRuta(() => { torFaltan = 0; torPideRuta(); });
  // Google no se fía de ningún servidor de los que se han probado: se puede resolver su prueba o buscar lo mismo en otro sitio.
  window.navirisApp.tor.alCaptcha(({ particion, url }) => {
    const t = activeTab(); if (!t || t.particionTor !== particion) return;
    let q = ''; try { q = new URL(new URL(url).searchParams.get('continue')).searchParams.get('q') || ''; } catch { /* no era una búsqueda */ }
    if (q) toast('Google pide comprobar que no eres un robot', { label: 'Buscar en DuckDuckGo', alPulsar: () => { if (activeTab() === t) navigateActive(window.naviBuscadores.urlDeBusqueda('duckduckgo', q)); } });
  });
  window.navirisApp.tor.alBloqueo(({ particion, url }) => { const t = tabs.find((x) => x.particionTor === particion); if (t) torCierraPaso(t, url); });
  window.navirisApp.tor.estado().then((e) => { torEstado = e; if (e.estado === 'listo') { torCargaPaises(); torPideRuta(); } pintaTor(); });
  vpnEntra = montaVPN(); torPide(); pintaTor();
}

/* ===== Webs que no dejan entrar por la VPN =====
   Lo cuenta el proceso principal (tor/bloqueo.js), y YouTube, aquí: la página abre bien y es el
   video el que dice que «confirmes que no eres un bot» (55 de 56 veces, medido en ocho países).
   Si la pestaña está detrás, se avisa al ir a ella. */
const torAbreFuera = (url) => window.navirisApp.tor.fuera(url);
function torCierraPaso(tab, url) { tab.torCerrada = url; if (tab.id === activeId) torAvisaCierre(tab); }
function torAvisaCierre(tab) {
  const url = tab && tab.torCerrada; if (!url) return; tab.torCerrada = null;
  let h = ''; try { h = new URL(url).hostname.replace(/^www\./, ''); } catch { return; }
  toast(/(^|\.)youtube\.com$/.test(h) ? 'YouTube no deja ver videos con VPN' : h + ' ha cerrado el paso. Suele pasar con una VPN', { label: 'Abrir sin VPN', alPulsar: () => torAbreFuera(url) });
}
function torMiraVideo(tab) {
  clearTimeout(tab.torVideo); const url = tab.url || ''; if (!/^https:\/\/(www\.|m\.)?youtube\.com\/(watch|shorts)/.test(url)) return;
  tab.torVideo = setTimeout(async () => {
    if (!tabs.includes(tab) || tab.url !== url || !tab.webview) return;
    const que = await tab.webview.executeJavaScript(`(() => { try { const p = document.getElementById('movie_player'), r = (p && p.getPlayerResponse && p.getPlayerResponse()) || window.ytInitialPlayerResponse; return r.playabilityStatus.status; } catch { return ''; } })()`).catch(() => '');
    if (que === 'LOGIN_REQUIRED' && tab.url === url) torCierraPaso(tab, url);
  }, 4500);
}
/* Otra IP para una web. Con pocos servidores puede tocar el mismo: se prueba una vez más y, si
   sigue igual, se dice, en vez de dejar a la persona pulsando sin que pase nada. */
async function torOtraIP(tab) {
  const tor = window.navirisApp.tor, u = tab.url, mira = () => tor.salida(tab.particionTor, u).catch(() => null), antes = await mira();
  for (let vez = 1; vez <= 2; vez++) {
    tor.otroCamino(tab.particionTor, u); torSalida = null; pintaTor(); if (tab.webview) recargaWv(tab.webview);
    let ahora = null; for (let i = 0; i < 20 && !ahora; i++) { await new Promise((r) => setTimeout(r, 400)); if (!tabs.includes(tab) || tab.url !== u) return; ahora = await mira(); }
    if (!ahora || !antes || ahora.ip !== antes.ip) return;
  }
  toast(torEstado.pais ? 'Hay pocos servidores en ' + torPais(torEstado.pais) + ' y ha tocado el mismo. Prueba otra vez o cambia de país' : 'Ha tocado el mismo servidor. Prueba otra vez');
}
function torPintaBuscador() { if (torEls.motor) torEls.motor.firstElementChild.textContent = window.naviBuscadores.buscador(settings.buscador).nombre; }
async function torCargaPaises() { torPaises = await window.navirisApp.tor.paises().catch(() => []); pintaTor(); }
async function torMiraSalida() {
  const t = activeTab(), u = t && t.kind === 'web' && t.particionTor ? t.url : null;
  const s = u ? await window.navirisApp.tor.salida(t.particionTor, u).catch(() => null) : null;
  if (activeTab() !== t) return;
  torSalida = s; pintaTor();
}
function pintaTor() {
  if (!torEls.titulo) return;
  const e = torEstado, corte = torSinRed(), listo = e.estado === 'listo' && !corte, mal = e.estado === 'error' || (corte && e.estado === 'listo'), nombre = e.pais ? torPais(e.pais) : '';
  const fallos = { 'sin-red': 'No consigue conectar. Puede que tu red no deje usarla.', caido: 'Se ha cerrado. No sale nada hasta que vuelva.', borrado: 'Falta su programa: puede haberlo quitado el antivirus. Apágala y enciéndela otra vez.' };
  const pocos = (torPaises.find((p) => p.pais === e.pais) || {}).pocos, saltos = 'Tu conexión da tres saltos y la web solo ve el último.';
  torEls.titulo.textContent = corte ? 'No hay internet' : mal ? 'La VPN se ha parado' : !listo ? 'Conectando…' : torCambiando ? (e.pais ? 'Probando ' + nombre : 'Cambiando…') : e.pais ? 'Sales por ' + nombre : 'VPN encendida';
  torEls.texto.textContent = corte ? 'En cuanto vuelva, la VPN sigue sola.' : mal ? (fallos[e.motivo] || 'No arranca.') : !listo ? 'Puedes escribir ya: la página se abrirá en cuanto conecte.' : torCambiando ? (e.pais ? 'Comprobando que las webs te ven ahí…' : 'Volviendo a automático.')
    : e.pais ? (e.comprobado === false ? 'No se ha podido comprobar desde dónde te ven.' : pocos ? saltos + ' Aquí hay pocos servidores: puede ir más lento.' : saltos) : saltos + ' Cada web sale por un sitio distinto.';
  torEls.reintenta.classList.toggle('hidden', corte || !mal || e.motivo === 'borrado');
  torEls.pais.querySelector('span').textContent = nombre || 'Automático'; torEls.pais.disabled = !listo || torCambiando || !torPaises.length;
  if (torMapa) torMapa.pon({ tu: e.tu || '', ...(mal ? { modo: 'nada' } : !listo ? { modo: 'conecta', avance: Math.max(.02, Math.min(.98, e.progreso / 100)) } : torCamino && !torCambiando ? { modo: 'ruta', saltos: torCamino.saltos } : e.pais ? { modo: 'pais', pais: e.pais } : { modo: 'conecta', avance: 1 }) });
  els.privateBadge.innerHTML = '<u></u><span></span>';
  els.privateBadge.lastChild.textContent = 'VPN' + (!listo ? (mal ? ' · Sin conexión' : ' · Conectando') : torSalida && torSalida.pais ? ' · ' + torPais(torSalida.pais) : e.pais ? ' · ' + nombre : '');
  pintaVPN();
}
