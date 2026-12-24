/* Paleta de comandos (Ctrl+K): una caja que busca a la vez en pestañas, marcadores, historial y acciones de Naviris. */

/* Cómo se busca y se ordena vive en src/paleta.js. Aquí está de dónde sale cada
   cosa, qué hace cada acción y la caja. La lista se arma al abrir (todo está ya
   en memoria) y al escribir solo se filtra, sin esperar a nada.
   Ctrl+K lo ve antes la página (Google Docs, Slack…); Ctrl+Mayús+K es siempre
   de Naviris. Sin animación: es una tecla que se pulsa muchas veces al día. */
const paletaEls = { caja: document.getElementById('paleta'), campo: document.getElementById('paleta-campo'), lista: document.getElementById('paleta-lista') };
let paletaDatos = [], paletaVista = [], paletaSel = 0, paletaFoco = null;
const paletaAbierta = () => !paletaEls.caja.classList.contains('hidden');

// Las acciones de Naviris. `si` dice si tiene sentido ofrecerla ahora mismo.
function accionesPaleta() {
  const tab = activeTab(), web = !!tab && tab.kind === 'web', vis = tabsVisibles();
  const otras = vis.filter((t) => t.id !== activeId && !t.pinned);
  const repetidas = pestanasDuplicadas(vis);
  const suenan = tabs.filter((t) => t.audible && !t.muted), calladas = tabs.filter((t) => t.muted);
  const porDormir = vis.filter((t) => t.kind === 'web' && t.id !== activeId && t.id !== divId && !t.asleep && t.webview && !noSeDuerme(t));
  const paraDividir = vis.filter((t) => t.kind === 'web' && t.id !== activeId).sort((a, b) => (b.lastActive || 0) - (a.lastActive || 0))[0];
  const cuantas = (n) => n + (n === 1 ? ' pestaña' : ' pestañas');
  const cierra = (lista) => { lista.forEach((t) => closeTab(t.id)); toast(cuantas(lista.length) + (lista.length === 1 ? ' cerrada' : ' cerradas')); };
  const a = (titulo, icono, haz, op = {}) => ({ tipo: 'accion', titulo, icono, haz, ...op });
  const acciones = [
    a('Nueva pestaña', 'plus', () => createTab(), { kbd: 'Ctrl+T', claves: 'abrir' }),
    a('Nueva ventana', 'app-window', () => window.navirisApp.newWindow(), { kbd: 'Ctrl+N' }),
    a('Nueva ventana privada', 'venetian-mask', () => window.navirisApp.newPrivateWindow(), { si: !IS_TOR, kbd: 'Ctrl+Mayús+N', claves: 'incógnito' }),
    a(IS_TOR ? 'Volver al espacio de antes' : 'VPN: navegar desde otro país', IS_TOR ? 'squares-2x2' : 'eye-slash', abreVPN, { kbd: 'Alt+Mayús+N', claves: 'ip pais vpn espacio' }),
    a('Apagar la VPN', 'x-mark', apagaVPN, { si: IS_TOR || !!vpnEstado, claves: 'cerrar vpn' }),
    a('Reabrir la última pestaña cerrada', 'rotate-ccw', reabrirCerrada, { si: cerradas.length > 0, kbd: 'Ctrl+Mayús+T', claves: 'recuperar' }),
    a('Dividir la pantalla con «' + ((paraDividir && paraDividir.title) || '').slice(0, 40) + '»', 'columns-2', () => dividirCon(paraDividir), { si: web && !divId && !!paraDividir, claves: 'pantalla dividida dos páginas' }),
    a('Salir de la pantalla dividida', 'columns-2', salirDivision, { si: !!divId }),
    a('Dormir las demás pestañas', 'moon-zzz', () => { porDormir.forEach(duermePestana); renderTabs(); toast(cuantas(porDormir.length) + (porDormir.length === 1 ? ' dormida' : ' dormidas')); }, { si: porDormir.length > 0, claves: 'memoria liberar ram suspender' }),
    a('Cerrar las pestañas duplicadas', 'x-mark', () => cierra(repetidas), { si: repetidas.length > 0, claves: 'repetidas' }),
    a('Cerrar las demás pestañas', 'x-mark', () => cierra(otras), { si: otras.length > 0, claves: 'otras' }),
    a('Cerrar esta pestaña', 'x-mark', () => closeTab(activeId), { si: web, kbd: tab && tab.pinned ? '' : 'Ctrl+W' }),
    a('Silenciar todas las pestañas', 'speaker-x-mark', () => { suenan.forEach(toggleMute); toast('Pestañas silenciadas'); }, { si: suenan.length > 0, claves: 'todo mute sonido callar' }),
    a('Devolver el sonido a las pestañas', 'speaker-wave', () => calladas.forEach(toggleMute), { si: calladas.length > 0, claves: 'activar todo mute' }),
    a('Duplicar esta pestaña', 'square-2-stack', () => duplicarTab(tab), { si: web, claves: 'copia' }),
    a(tab && tab.pinned ? 'Soltar esta pestaña' : 'Fijar esta pestaña', 'pin', () => setPinned(tab, !tab.pinned), { si: web, claves: 'anclar pin' }),
    a('Copiar la dirección de esta página', 'link', () => copiarDireccion(tab), { si: web, claves: 'enlace url link' }),
    a('Guardar en marcadores', 'folder-plus', () => els.navStar.click(), { si: web && !IS_TOR, kbd: 'Ctrl+D', claves: 'favorito estrella' }),
    a('Modo lectura', 'book-open', alternaLector, { si: web && (!!tab.articulo || !!tab.lector), kbd: 'F9', claves: 'leer artículo voz alta limpio' }),
    a('Buscar en esta página', 'magnifying-glass', abrirBuscar, { si: web, kbd: 'Ctrl+F' }),
    a('Recargar', 'arrow-path', () => recargar(false), { si: web, kbd: 'F5', claves: 'actualizar refrescar' }),
    a('Recargar sin caché', 'arrow-path', () => recargar(true), { si: web, kbd: 'Ctrl+Mayús+R', claves: 'forzar limpiar' }),
    a('Imprimir o guardar como PDF', 'printer', () => ejecutaComando('print'), { si: web, kbd: 'Ctrl+P' }),
    a('Guardar la página', 'download', () => ejecutaComando('save-page'), { si: web, kbd: 'Ctrl+S' }),
    a('Sacar el video a una ventanita', 'pip', miniReproductor, { si: web, kbd: 'Alt+P', claves: 'minireproductor pip picture' }),
    a('Zoom al 100 %', 'magnifying-glass', () => zoom(0), { si: web, kbd: 'Ctrl+0', claves: 'tamaño normal' }),
    a('Ver el código fuente', 'code', () => ejecutaComando('view-source'), { si: web, kbd: 'Ctrl+U', claves: 'html' }),
    a('Herramientas de desarrollo', 'code', alternarDevtools, { si: web, kbd: 'F12', claves: 'devtools consola inspeccionar' }),
    a('Descargas', 'download', () => toggleDownloadsPage(), { kbd: 'Ctrl+J', claves: 'archivos bajados' }),
    a('Historial', 'clock', () => toggleHistory(true), { si: !IS_TOR, kbd: 'Ctrl+H' }),
    a('Marcadores', 'bookmark', () => showBookmarkPage(), { si: !IS_TOR, claves: 'favoritos' }),
    a('Contraseñas', 'key', () => els.sbPasswords.click(), { si: !IS_TOR, claves: 'claves tarjetas direcciones' }),
    a('Rendimiento de las pestañas', 'gauge', () => togglePerf(true), { claves: 'memoria ram cpu gasto' }),
    ...(IS_PRIVATE ? [] : [a('Mis aparatos', 'monitor-smartphone', () => toggleEnlace(true), { claves: 'movil telefono conectar enlazar qr enviar mando' })]),
    a('Centro de rendimiento', 'gauge', abreCentro, { si: !IS_TOR, claves: 'pruebas medir velocidad' }),
    a('Rat Tool: descargar video o audio', 'mouse', () => els.sbRat.click(), { si: !IS_TOR, claves: 'bajar mp3 mp4' }),
    a('Addons', 'puzzle-piece', () => document.getElementById('hub-addons').click(), { si: !IS_TOR, claves: 'extensiones complementos' }),
    a('Permisos de sitios', 'lock-closed', () => showPermManager(), { si: !IS_TOR, claves: 'ajustes cámara micrófono ubicación notificaciones' }),
    a('Olvidar este sitio', 'trash', pideOlvidar, { si: web, claves: 'borrar cookies datos permisos cerrar sesión' }),
    a('Borrar datos de navegación', 'trash', abreBorrarDatos, { kbd: 'Ctrl+Mayús+Supr', claves: 'limpiar cookies caché historial' }),
    a('Pantalla completa', 'arrows-pointing-out', () => window.navirisApp.toggleFullscreen(), { kbd: 'F11' }),
    a('Acerca de Naviris', 'swatch', showAbout, { claves: 'versión actualizar' })
  ];
  for (const t of TEMAS) if (t !== temaActual()) acciones.push(a('Tema ' + NOMBRES[t], esTemaClaro(t) ? 'sun' : 'moon', () => document.querySelector(`.tema-op[data-tema="${t}"]`).click(), { claves: 'cambiar color aspecto ' + (esTemaClaro(t) ? 'claro' : 'oscuro') }));
  for (const [id, b] of window.naviBuscadores.lista(IS_TOR)) if (id !== settings.buscador) acciones.push(a('Buscar siempre con ' + b.nombre, 'magnifying-glass', () => { els.optBuscador.value = id; els.optBuscador.dispatchEvent(new Event('change')); }, { claves: 'ajustes buscador motor' }));
  if (espacioActivo) acciones.push(a('Ir al espacio General', 'squares-2x2', () => cambiaEspacio(null), { claves: 'cambiar' }));
  for (const e of espacios) if (e.id !== espacioActivo) acciones.push(a('Ir al espacio ' + e.nombre, 'squares-2x2', () => cambiaEspacio(e.id), { claves: 'cambiar' }));
  return acciones.filter((x) => x.si !== false).concat(ajustesPaleta());
}
/* Los interruptores del menú salen del propio menú: uno nuevo aparece aquí solo,
   con su nombre y su explicación. Los que reinician Naviris no se cambian desde
   la paleta con un Intro: se abre el menú por ellos. */
const AJUSTES_REINICIAN = ['opt-gpu', 'opt-agent'];
function ajustesPaleta() {
  // Con Tor, solo los que se ven en su menú: los avanzados ahí no cambian nada o dirían algo falso.
  return [...els.menuPop.querySelectorAll((IS_TOR ? '#menu-vista-principal ' : '') + '.menu-toggle input[type=checkbox]')].map((casilla) => {
    const span = casilla.closest('label').querySelector('span');
    const nombre = [...span.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    const claves = 'ajustes ' + (span.querySelector('small')?.textContent || '');
    if (AJUSTES_REINICIAN.includes(casilla.id)) return { tipo: 'accion', titulo: nombre, icono: 'cog-6-tooth', claves, detalle: 'Abrir en Ajustes', haz: () => abreAjusteEn(casilla) };
    return { tipo: 'accion', titulo: nombre, icono: 'cog-6-tooth', claves, detalle: casilla.checked ? 'Ajuste activado' : 'Ajuste desactivado', haz: () => casilla.click() };
  });
}
function abreAjusteEn(casilla) {
  els.menuPop.style.left = els.menuPop.style.top = els.menuPop.style.bottom = '';
  els.menuPop.classList.remove('hidden');
  vistaMenu($('#menu-vista-avanzado').contains(casilla));
  casilla.closest('label').scrollIntoView({ block: 'center' });
  casilla.focus({ preventScroll: true });
}

// Todo lo que se puede encontrar, en el momento de abrir.
function datosPaleta() {
  const datos = [];
  for (const t of tabs) {
    // De un espacio protegido sin abrir en esta sesión no se enseña nada.
    const esp = espacioDeTab(t);
    if (t.id === activeId || (esp && esp.bloqueado && !espDesbloqueados.has(esp.id))) continue;
    datos.push({ tipo: 'pestana', id: t.id, titulo: t.title || t.url, url: t.kind === 'web' ? (t.sleptUrl || t.url) : '', favicon: t.favicon, icono: t.kind === 'web' ? '' : 'home', cuando: t.lastActive || 0,
      detalle: (esp ? esp.nombre + ' · ' : '') + (t.asleep ? 'Dormida' : 'Abierta') });
  }
  datos.push(...accionesPaleta());
  for (const b of bookmarksFlat()) if (b.url) datos.push({ tipo: 'marcador', titulo: b.title || b.url, url: b.url, detalle: 'Marcador' });
  const ahora = Date.now();
  for (const h of history) datos.push({ tipo: 'historial', titulo: h.title || h.url, url: h.url, detalle: 'Historial', extra: Math.min(8, h.visits || 0) + Math.max(0, 4 - (ahora - h.ts) / 864e5) });
  return datos.map(window.naviPaleta.prepara);
}

function abrePaleta() {
  if (paletaAbierta()) { cierraPaleta(); return; }
  closeCtxMenu(false); cerrarPopsHerramientas(); hideSuggest();
  paletaFoco = document.activeElement !== document.body ? document.activeElement : null;
  paletaDatos = datosPaleta();
  paletaEls.campo.value = '';
  paletaEls.caja.classList.remove('hidden');
  paletaEls.campo.focus();
  filtraPaleta();
}
// `devuelve`: el foco vuelve a donde estaba (al salir con Esc, no al elegir algo).
function cierraPaleta(devuelve = true) {
  if (!paletaAbierta()) return false;
  const foco = paletaFoco; paletaFoco = null;
  paletaEls.caja.classList.add('hidden');
  paletaDatos = []; paletaVista = []; paletaEls.lista.replaceChildren();
  if (devuelve && foco?.isConnected) foco.focus({ preventScroll: true });
  return true;
}
function filtraPaleta() {
  const q = paletaEls.campo.value.trim();
  if (q) {
    paletaVista = window.naviPaleta.busca(paletaDatos, q);
    // Lo escrito siempre lleva a algún sitio: abrir la dirección o buscarla.
    const url = toUrl(q), esBusqueda = window.naviBuscadores.esBusqueda(settings.buscador, url);
    const ir = { it: { tipo: 'ir', titulo: esBusqueda ? 'Buscar «' + q + '»' : 'Ir a ' + q, url, icono: esBusqueda ? 'magnifying-glass' : 'arrow-up-right', detalle: esBusqueda ? window.naviBuscadores.buscador(settings.buscador).nombre : '' }, marcas: [] };
    if (esBusqueda) paletaVista.push(ir); else paletaVista.unshift(ir);
  } else {
    // Sin escribir nada: las últimas pestañas usadas y lo que más se hace.
    const suyas = paletaDatos.map((d) => d.it);
    paletaVista = [...suyas.filter((i) => i.tipo === 'pestana').sort((a, b) => b.cuando - a.cuando).slice(0, 6), ...suyas.filter((i) => i.tipo === 'accion').slice(0, 6)].map((it) => ({ it, marcas: [] }));
  }
  paletaSel = 0;
  pintaPaleta();
}
function pintaPaleta() {
  const filas = paletaVista.map(({ it, marcas }, i) => {
    const fila = document.createElement('div');
    fila.className = 'pal-fila'; fila.id = 'pal-' + i; fila.setAttribute('role', 'option');
    const ic = document.createElement('span'); ic.className = 'pal-ic';
    // El icono de un sitio sale de la caché: no se piden iconos a internet por cada letra.
    const favicon = it.favicon || (it.url && it.tipo !== 'ir' && tileCache[hostOf(it.url)]?.icon);
    if (favicon) { const im = document.createElement('img'); im.alt = ''; im.src = favicon; im.addEventListener('error', () => { ic.innerHTML = window.icon('clock'); }); ic.append(im); }
    else ic.innerHTML = window.icon(it.icono || { pestana: 'app-window', marcador: 'bookmark' }[it.tipo] || 'clock');
    const tx = document.createElement('span'); tx.className = 'pal-tx';
    const tit = document.createElement('span'); tit.className = 'pal-tit';
    const t = String(it.titulo).normalize('NFC'); let fin = 0;
    for (const [a, b] of marcas) { const m = document.createElement('b'); m.textContent = t.slice(a, b); tit.append(t.slice(fin, a), m); fin = b; }
    tit.append(t.slice(fin));
    tx.append(tit);
    if (it.url && it.tipo !== 'ir') { const h = document.createElement('span'); h.className = 'pal-sitio'; h.textContent = hostOf(it.url); tx.append(h); }
    fila.append(ic, tx);
    if (it.kbd) { const k = document.createElement('kbd'); k.textContent = it.kbd; fila.append(k); }
    else if (it.detalle) { const d = document.createElement('span'); d.className = 'pal-det'; d.textContent = it.detalle; fila.append(d); }
    fila.addEventListener('mousemove', () => { if (paletaSel !== i) { paletaSel = i; marcaPaleta(false); } });
    fila.addEventListener('mousedown', (e) => e.preventDefault());   // el foco se queda en el campo
    fila.addEventListener('click', () => eligePaleta(i));
    return fila;
  });
  paletaEls.lista.replaceChildren(...filas);
  marcaPaleta(true);
}
function marcaPaleta(aLaVista) {
  [...paletaEls.lista.children].forEach((f, i) => { f.classList.toggle('sel', i === paletaSel); f.setAttribute('aria-selected', String(i === paletaSel)); });
  const f = paletaEls.lista.children[paletaSel];
  if (f) paletaEls.campo.setAttribute('aria-activedescendant', f.id); else paletaEls.campo.removeAttribute('aria-activedescendant');
  if (aLaVista && f) f.scrollIntoView({ block: 'nearest' });
}
function eligePaleta(i) {
  const r = paletaVista[i]; if (!r) return;
  const it = r.it;
  // El foco vuelve antes de actuar: así la acción puede ponerlo donde quiera.
  cierraPaleta(it.tipo === 'accion');
  if (it.tipo === 'pestana') { if (tabs.some((t) => t.id === it.id)) activateTab(it.id); }
  else if (it.tipo === 'accion') it.haz();
  // Una página se abre aparte para no perder la que se está viendo; desde el inicio, ahí mismo.
  else if (activeTab()?.kind === 'hub') navigateActive(it.url);
  else createTab(it.url);
}
paletaEls.campo.addEventListener('input', filtraPaleta);
paletaEls.campo.addEventListener('keydown', (e) => {
  const n = paletaVista.length;
  const ve = (i) => { e.preventDefault(); e.stopPropagation(); if (n) { paletaSel = (i + n) % n; marcaPaleta(true); } };
  if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey)) ve(paletaSel + 1);
  else if (e.key === 'ArrowUp' || (e.key === 'Tab' && !e.ctrlKey)) ve(paletaSel - 1);
  else if (e.key === 'PageDown' && !e.ctrlKey) ve(Math.min(n - 1, paletaSel + 6));
  else if (e.key === 'PageUp' && !e.ctrlKey) ve(Math.max(0, paletaSel - 6));
  else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); eligePaleta(paletaSel); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cierraPaleta(); }
  else if (e.key === 'Delete' && e.shiftKey && !e.ctrlKey && paletaVista[paletaSel]?.it.tipo === 'pestana') {
    // Mayús+Supr cierra la pestaña marcada sin salir de la paleta.
    e.preventDefault(); e.stopPropagation();
    const { id } = paletaVista[paletaSel].it, sel = paletaSel;
    closeTab(id);
    paletaDatos = datosPaleta(); filtraPaleta();
    paletaSel = Math.max(0, Math.min(sel, paletaVista.length - 1)); marcaPaleta(true);
  }
});
paletaEls.caja.addEventListener('mousedown', (e) => { if (e.target === paletaEls.caja) cierraPaleta(); });
