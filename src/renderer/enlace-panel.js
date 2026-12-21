/* «Mis aparatos»: el panel de Enlace. Vincular el móvil con un QR, ver sus
   pestañas, mandarle páginas, texto y archivos, controlar lo que suena en él y
   seguir un video en el otro aparato. La conexión vive en el proceso principal
   (src/enlace-escritorio.js); aquí solo se pinta y se pide. */

let enlaceDatos = null, enlaceSel = null, enlaceVista = 'lista', enlaceQr = null, enlaceQrReloj = null, enlaceTic = null;
const enlEls = { panel: $('#enlace-panel'), cuerpo: $('#enlace-cuerpo'), tit: $('#enlace-tit'), boton: $('#sb-enlace'), mas: $('#enlace-mas') };
const enlaceAbierto = () => !enlEls.panel.classList.contains('hidden');

/* ---------- Piezas ---------- */
function nodo(etiqueta, clase, texto) { const n = document.createElement(etiqueta); if (clase) n.className = clase; if (texto != null) n.textContent = texto; return n; }
function botonEnl(clase, icono, texto, alPulsar) {
  const b = nodo('button', clase); b.type = 'button';
  if (icono) b.innerHTML = window.icon(icono);
  if (texto) b.append(nodo('span', '', texto));
  b.addEventListener('click', alPulsar); return b;
}
const minSeg = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const haceCuanto = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 2 ? 'hace un momento' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };
const icoAparato = (a) => (a.tipo === 'movil' ? 'smartphone' : 'laptop');
const posDe = (a) => { const m = a.medio; if (!m) return 0; const p = m.pausa ? m.pos : m.pos + (Date.now() - a.ts) / 1000; return m.dur ? Math.min(m.dur, p) : p; };

/* ---------- Abrir y cerrar ---------- */
function toggleEnlace(forzar) {
  const abrir = forzar !== undefined ? forzar : !enlaceAbierto();
  if (!abrir) { cierraEnlace(); return; }
  closeRightPanels();
  enlEls.panel.classList.remove('hidden'); enlEls.boton.classList.add('open');
  window.navirisApp.enlace.reintenta();
  pintaEnlace();
}
function cierraEnlace() {
  if (!enlEls.panel) return;
  enlEls.panel.classList.add('hidden'); enlEls.boton.classList.remove('open');
  clearInterval(enlaceTic); enlaceTic = null; quitaQr(); enlaceVista = 'lista';
}
function quitaQr() { clearInterval(enlaceQrReloj); enlaceQrReloj = null; enlaceQr = null; }

/* ---------- Pantallas ---------- */
let enlacePintado = '';
function pintaEnlace(forzar = false) {
  if (!enlaceAbierto()) return;
  const d = enlaceDatos, conCuenta = !!(account && account.token);
  // Escribiendo un texto o moviendo una barra no se rehace nada debajo del ratón
  if (!forzar && (enlEls.cuerpo.querySelector('[data-tocando]') || enlEls.cuerpo.contains(document.activeElement) && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox')) return;
  const ap = d && d.aparatos.length ? (d.aparatos.find((a) => a.d === enlaceSel) || d.aparatos[0]) : null;
  const vista = !conCuenta ? 'cuenta' : enlaceVista !== 'lista' ? enlaceVista : !ap ? 'nada' : 'aparato';
  enlEls.mas.classList.toggle('hidden', vista !== 'aparato');
  enlEls.tit.textContent = vista === 'qr' ? 'Conectar un aparato' : vista === 'texto' ? 'Enviar texto' : vista === 'pegar' ? 'Escribir el código' : 'Mis aparatos';
  const firma = JSON.stringify([vista, vista === 'aparato' ? [ap.d, d] : enlaceQr && enlaceQr.texto]);
  if (!forzar && firma === enlacePintado) return;
  enlacePintado = firma;
  const alto = enlEls.cuerpo.scrollTop;
  const n = { cuenta: vistaCuenta, nada: vistaNada, qr: vistaQr, pegar: vistaPegar, texto: () => vistaTexto(ap), aparato: () => vistaAparato(d, ap) }[vista]();
  enlEls.cuerpo.replaceChildren(...n.filter(Boolean));
  if (vista === 'aparato') enlEls.cuerpo.scrollTop = alto;
  clearInterval(enlaceTic); enlaceTic = null;
  if (vista === 'aparato' && ap.medio && !ap.medio.pausa) enlaceTic = setInterval(() => pintaTiempo(ap), 500);
}

function portada(titulo, texto) {
  const p = nodo('div', 'enl-portada');
  const ico = nodo('div', 'enl-portada-ico'); ico.innerHTML = window.icon('monitor-smartphone');
  p.append(ico, nodo('h3', '', titulo), nodo('p', '', texto)); return p;
}
function vistaCuenta() {
  return [portada('Tu móvil y tu ordenador, juntos', 'Manda páginas y archivos de uno a otro, controla el video desde el sofá y síguelo en el móvil donde lo dejaste.'),
    botonEnl('primary-btn', null, 'Entrar en mi cuenta', () => { cierraEnlace(); showAccountModal(); })];
}
function vistaNada() {
  return [portada('Conecta tu móvil', 'Abre Naviris en el móvil y escanea un código. No hace falta escribir nada.'),
    botonEnl('primary-btn', 'qr-code', 'Mostrar el código', muestraQr),
    botonEnl('enl-suave', null, 'Conectar este ordenador a otro', () => ponVista('pegar'))];
}
function ponVista(v) { quitaQr(); enlaceVista = v; pintaEnlace(true); }

async function muestraQr() {
  enlaceVista = 'qr'; enlaceQr = null; pintaEnlace(true);
  const r = await window.navirisApp.enlace.vincula();
  if (enlaceVista !== 'qr' || !enlaceAbierto()) return;
  if (!r.ok) { toast(r.error || 'No se pudo crear el código'); ponVista('lista'); return; }
  enlaceQr = r; pintaEnlace(true);
  clearInterval(enlaceQrReloj);
  enlaceQrReloj = setInterval(() => {
    const s = Math.ceil((r.caduca - Date.now()) / 1000), n = enlEls.cuerpo.querySelector('.enl-caduca');
    if (s <= 0) { muestraQr(); return; }   // caducado: se cambia solo por otro
    if (n) n.textContent = 'Cambia en ' + minSeg(s);
  }, 1000);
}
function vistaQr() {
  const caja = nodo('div', 'enl-qr');
  if (enlaceQr) {
    const l = enlaceQr.qr, n = l.length, ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
    s.setAttribute('viewBox', `0 0 ${n} ${n}`); s.setAttribute('shape-rendering', 'crispEdges'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'Código QR para conectar el móvil');
    p.setAttribute('d', l.map((f, y) => [...f].map((c, x) => (c === '1' ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('')); s.append(p); caja.append(s);
  }
  const pasos = nodo('ol', 'enl-pasos');
  for (const t of ['Abre Naviris en el móvil', 'Entra en Menú → Mi ordenador', 'Apunta con la cámara a este código']) pasos.append(nodo('li', '', t));
  return [caja, nodo('div', 'enl-caduca', enlaceQr ? 'Cambia en ' + minSeg((enlaceQr.caduca - Date.now()) / 1000) : 'Creando el código…'), pasos,
    nodo('p', 'enl-nota', 'Quien escanee este código entra en tu cuenta. No lo enseñes en directos ni en capturas.'),
    botonEnl('enl-suave', 'clipboard', 'Copiar para otro ordenador', () => { if (enlaceQr) { window.navirisApp.clipWrite(enlaceQr.texto); toast('Código copiado. Pégalo en el otro Naviris antes de 3 minutos'); } }),
    botonEnl('enl-suave', null, 'Volver', () => ponVista('lista'))];
}
function vistaPegar() {
  const c = nodo('textarea', 'enl-area enl-codigo'); c.placeholder = 'naviris://vincular…'; c.spellcheck = false; c.rows = 4; c.setAttribute('aria-label', 'Código del otro ordenador');
  const va = async () => {
    const r = await window.navirisApp.enlace.canjea(c.value);
    if (!r.ok) { toast(r.error || 'Ese código no vale'); return; }
    await entraConToken(r.email, r.token);
    ponVista('lista'); toast('Este ordenador ya está conectado');
  };
  setTimeout(() => c.focus(), 30);
  return [nodo('p', 'enl-nota', 'En el otro ordenador abre Mis aparatos, pulsa «Copiar para otro ordenador» y pega aquí el código.'), c,
    botonEnl('primary-btn', null, 'Conectar', va), botonEnl('enl-suave', null, 'Volver', () => ponVista('lista'))];
}

/* ---------- Un aparato ---------- */
function vistaAparato(d, a) {
  const out = [];
  if (d.aparatos.length > 1) {
    const fila = nodo('div', 'enl-fichas');
    for (const x of d.aparatos) {
      const b = botonEnl('enl-ficha' + (x.d === a.d ? ' on' : ''), icoAparato(x), x.nombre, () => { enlaceSel = x.d; pintaEnlace(true); });
      b.classList.toggle('apagado', !x.online); fila.append(b);
    }
    out.push(fila);
  }
  const cab = nodo('div', 'enl-cab'), ico = nodo('div', 'enl-cab-ico'); ico.innerHTML = window.icon(icoAparato(a));
  const txt = nodo('div', 'enl-cab-tx'), est = nodo('span', a.online ? 'on' : '', a.online ? 'Conectado' : !d.conectado ? 'Sin conexión' : 'Visto ' + haceCuanto(a.visto));
  txt.append(nodo('b', '', a.nombre), est);
  const mas = botonEnl('enl-mini', 'ellipsis-vertical', null, (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    showCtxMenu(r.right, r.bottom + 4, [{ label: 'Quitar este aparato', icon: 'trash', danger: true, action: () => promptConfirm('¿Quitar ' + a.nombre + '?', 'Dejará de ver tus pestañas y saldrá de tu cuenta Naviris.', () => window.navirisApp.enlace.olvida(a.d), 'Quitar') }]);
  });
  mas.title = 'Más opciones'; mas.setAttribute('aria-label', 'Más opciones');
  cab.append(ico, txt, mas); out.push(cab);

  if (a.online && a.medio) out.push(tarjetaMedio(a));

  const acc = nodo('div', 'enl-acc');
  acc.append(
    botonEnl('enl-loseta', 'send', 'Esta página', () => mandaPagina(a, activeTab())),
    botonEnl('enl-loseta', 'message-square', 'Texto', () => ponVista('texto')),
    botonEnl('enl-loseta', 'file-up', 'Archivos', () => mandaArchivos(a))
  );
  if (!a.online) acc.lastChild.disabled = true;
  out.push(acc);
  for (const f of d.archivos.filter((x) => x.con === a.d)) {
    const n = nodo('div', 'enl-archivo'), b = nodo('div', 'enl-barra'), i = nodo('i'); i.style.transform = `scaleX(${f.tam ? f.hecho / f.tam : 0})`; b.append(i);
    const t = nodo('div', 'enl-archivo-tx'); t.append(nodo('b', '', f.nombre), nodo('span', '', `${f.entra ? 'Recibiendo' : 'Enviando'} · ${Math.round(f.hecho / f.tam * 100)} %`), b);
    const x = botonEnl('enl-mini', 'x-mark', null, () => window.navirisApp.enlace.cancela(f.aid)); x.setAttribute('aria-label', 'Cancelar');
    n.append(t, x); out.push(n);
  }

  if (a.pestanas.length) {
    out.push(nodo('h4', 'enl-h', `Abierto en ${a.nombre} · ${a.pestanas.length}`));
    const l = nodo('div', 'enl-lista');
    for (const p of a.pestanas) {
      const f = botonEnl('enl-pestana', null, null, () => createTab(p.u)); f.title = p.t + '\n' + p.u;
      const tx = nodo('span', 'enl-pestana-tx'); tx.append(nodo('b', '', p.t), nodo('span', '', hostOf(p.u)));
      const img = nodo('span', 'enl-fav', (hostOf(p.u)[0] || '·').toUpperCase());
      getTile(p.u).then((x) => { if (x?.icon) { const im = new Image(); im.src = x.icon; im.alt = ''; img.replaceChildren(im); } }).catch(() => {});
      f.append(img, tx);
      f.addEventListener('contextmenu', (e) => { e.preventDefault(); showCtxMenu(e.clientX, e.clientY, [
        { label: 'Abrir aquí', icon: 'arrow-up-right', action: () => createTab(p.u) },
        ...(a.online ? [{ label: 'Ver en ' + a.nombre, icon: icoAparato(a), action: () => ordenEnlace(a, 'activar', { tab: p.id }) }, { sep: true }, { label: 'Cerrar en ' + a.nombre, icon: 'x-mark', danger: true, action: () => ordenEnlace(a, 'cerrar', { tab: p.id }) }] : [])]); });
      l.append(f);
    }
    out.push(l);
  }
  if (d.recibidos.length) {
    const h = nodo('h4', 'enl-h', 'Recibido'), v = botonEnl('enl-vacia', null, 'Vaciar', () => window.navirisApp.enlace.vacia()); h.append(v); out.push(h);
    const l = nodo('div', 'enl-lista');
    for (const r of d.recibidos) {
      const f = botonEnl('enl-pestana', null, null, () => {
        if (r.k === 'enlace') createTab(r.u);
        else if (r.k === 'texto') { window.navirisApp.clipWrite(r.x); toast('Texto copiado'); }
        else window.navirisApp.revealDownloadFile(r.nombre);
      });
      const i = nodo('span', 'enl-fav'); i.innerHTML = window.icon({ enlace: 'link', texto: 'message-square', archivo: 'file-text' }[r.k]);
      const tx = nodo('span', 'enl-pestana-tx');
      tx.append(nodo('b', '', r.k === 'texto' ? r.x.slice(0, 160) : r.k === 'archivo' ? r.nombre : r.t), nodo('span', '', `${r.de.nombre} · ${haceCuanto(r.ts)}${r.k === 'texto' ? ' · clic para copiar' : ''}`));
      f.append(i, tx); l.append(f);
    }
    out.push(l);
  }
  const aj = nodo('label', 'enl-ajuste menu-toggle'), c = nodo('input'); c.type = 'checkbox'; c.checked = d.control;
  c.addEventListener('change', () => window.navirisApp.enlace.control(c.checked));
  const at = nodo('span', 'enl-pestana-tx'); at.append(nodo('b', '', 'Controlar este ordenador'), nodo('span', '', 'Deja que tus otros aparatos manejen el video y las pestañas'));
  aj.append(at, c); out.push(aj);
  out.push(nodo('p', 'enl-nota', 'Va cifrado de un aparato a otro: ni Naviris puede leerlo. Las ventanas privadas y los espacios con contraseña no se comparten.'));
  return out;
}

function tarjetaMedio(a) {
  const m = a.medio, t = nodo('section', 'enl-medio'); t.setAttribute('aria-label', 'Suena en ' + a.nombre);
  const orden = (o, v) => ordenEnlace(a, o, { tab: m.id, v });
  t.append(nodo('div', 'enl-medio-sitio', m.sitio || a.nombre), nodo('div', 'enl-medio-tit', m.tit || 'Video'));
  if (m.dur > 0) {
    const r = nodo('input', 'enl-tiempo'); r.type = 'range'; r.min = 0; r.max = Math.floor(m.dur); r.step = 1; r.value = Math.floor(posDe(a)); r.setAttribute('aria-label', 'Posición del video');
    r.style.setProperty('--p', posDe(a) / m.dur);
    r.addEventListener('input', () => { r.dataset.tocando = '1'; r.style.setProperty('--p', r.value / m.dur); t.querySelector('.enl-pos').textContent = minSeg(r.value); });
    r.addEventListener('change', () => { delete r.dataset.tocando; m.pos = Number(r.value); a.ts = Date.now(); orden('ir', m.pos); r.blur(); });
    const f = nodo('div', 'enl-tiempos'); f.append(nodo('span', 'enl-pos', minSeg(posDe(a))), nodo('span', '', minSeg(m.dur))); t.append(r, f);
  }
  const c = nodo('div', 'enl-mandos');
  const b = (ico, tit, fn, cl = 'enl-mando') => { const x = botonEnl(cl, ico, null, fn); x.title = tit; x.setAttribute('aria-label', tit); return x; };
  c.append(b(m.mudo ? 'speaker-x-mark' : 'speaker-wave', m.mudo ? 'Activar sonido' : 'Silenciar', () => orden('mudo', !m.mudo)),
    b('rotate-ccw', 'Atrás 10 segundos', () => orden('salta', -10), 'enl-mando diez'), b(m.pausa ? 'play' : 'pause', m.pausa ? 'Reproducir' : 'Pausar', () => orden(m.pausa ? 'play' : 'pausa'), 'enl-mando grande'), b('rotate-cw', 'Adelante 10 segundos', () => orden('salta', 10), 'enl-mando diez'),
    b('x-mark', 'Cerrar esa pestaña', () => orden('cerrar')));
  t.append(c, botonEnl('enl-seguir', null, 'Seguir viéndolo aquí', async () => { const r = await window.navirisApp.enlace.envia(a.d, { k: 'pide-seguir', tab: m.id }); if (r !== 'entregado') toast(a.nombre + ' no contesta'); }));
  return t;
}
function pintaTiempo(a) {
  const r = enlEls.cuerpo.querySelector('.enl-tiempo'), p = enlEls.cuerpo.querySelector('.enl-pos');
  if (!r || r.dataset.tocando || !a.medio) return;
  const s = posDe(a); r.value = Math.floor(s); r.style.setProperty('--p', s / a.medio.dur); p.textContent = minSeg(s);
}

function vistaTexto(a) {
  if (!a) { enlaceVista = 'lista'; return vistaNada(); }
  const c = nodo('textarea', 'enl-area'); c.rows = 7; c.maxLength = 20000; c.placeholder = 'Escribe o pega lo que quieras tener en ' + a.nombre; c.setAttribute('aria-label', 'Texto para enviar');
  const va = async () => {
    if (!c.value.trim()) { c.focus(); return; }
    avisaEnvio(a, await window.navirisApp.enlace.envia(a.d, { k: 'texto', x: c.value }), 'Texto enviado'); ponVista('lista');
  };
  c.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); va(); } });
  setTimeout(() => c.focus(), 30);
  return [c, botonEnl('primary-btn', 'send', 'Enviar a ' + a.nombre, va), botonEnl('enl-suave', null, 'Volver', () => ponVista('lista'))];
}

/* ---------- Enviar ---------- */
function avisaEnvio(a, r, texto) {
  toast(r === 'entregado' ? `${texto} a ${a.nombre}` : r === 'guardado' ? `${a.nombre} está desconectado: le llegará al abrir Naviris` : 'No se pudo enviar. Revisa la conexión');
}
async function mandaPagina(a, tab, u, t) {
  u = u || (tab && tab.kind === 'web' ? (tab.sleptUrl || tab.url) : ''); if (!/^https?:/i.test(u || '')) { toast('Abre una página para enviarla'); return; }
  avisaEnvio(a, await window.navirisApp.enlace.envia(a.d, { k: 'enlace', u, t: t || (tab && tab.title) || u }), 'Página enviada');
}
async function mandaArchivos(a, rutas) {
  const r = await window.navirisApp.enlace.archivos(a.d, rutas || []);
  if (!r.ok) toast(r.error || 'No se pudo enviar'); else if (!r.nada) toast('Archivo enviado a ' + a.nombre);
}
async function ordenEnlace(a, o, mas) { if (await window.navirisApp.enlace.envia(a.d, { k: 'orden', a: o, ...mas }) !== 'entregado') toast(a.nombre + ' no contesta'); }
// Para el menú de cada pestaña (pestanas.js)
function menuEnlace(tab) {
  if (IS_PRIVATE || !enlaceDatos || tab.kind !== 'web' || espacioDeTab(tab)?.bloqueado) return [];
  return enlaceDatos.aparatos.flatMap((a) => [
    { label: 'Enviar a ' + a.nombre, icon: icoAparato(a), action: () => mandaPagina(a, tab) },
    ...(tab.audible ? [{ label: 'Seguir viéndolo en ' + a.nombre, icon: 'play', action: async () => { const r = await window.navirisApp.enlace.sigueAlli(a.d, tab.id); toast(r.ok ? (r.guardado ? `Sigue en ${a.nombre} al abrir Naviris` : `Sigue en ${a.nombre}`) : r.error); } }] : [])
  ]);
}

/* ---------- Lo que llega ---------- */
async function abreYSigue(d) {
  const tab = createTab(d.u, true); if (!d.pos) return;
  for (let i = 0; i < 60; i++) {
    let wc = null; try { wc = tab.webview && tab.webview.getWebContentsId(); } catch { /* aún montándose */ }
    if (wc) { window.navirisApp.enlace.ponEn(wc, d.pos); return; }
    await new Promise((r) => setTimeout(r, 100));
  }
}
window.navirisApp.enlace.onLlega((d) => {
  if (d.k === 'ver') toggleEnlace(true);
  else if (d.k === 'manda') { const a = enlaceDatos && enlaceDatos.aparatos.find((x) => x.d === d.d); if (a) mandaPagina(a, null, d.u, d.t); }
  else if (d.k === 'enlace') { const t = createTab(d.u, !!d.ya); if (!d.ya) toast(`De ${d.de.nombre}: ${d.t}`, { label: 'Ver', alPulsar: () => activateTab(t.id) }); }
  else if (d.k === 'seguir') { abreYSigue(d); toast('Sigues donde lo dejaste en ' + d.de.nombre); }
  else if (d.k === 'texto') toast(`Texto de ${d.de.nombre}: ${d.x.slice(0, 80)}`, { label: 'Copiar', alPulsar: () => { window.navirisApp.clipWrite(d.x); toast('Texto copiado'); } });
  else if (d.k === 'archivo' && d.estado === 'recibido') toast('Recibido de ' + d.de.nombre + ': ' + d.nombre, { label: 'Ver', alPulsar: () => window.navirisApp.revealDownloadFile(d.nombre) });
  else if (d.k === 'archivo' && d.estado === 'cancelado' && d.entra) toast(d.nombre + ': ' + d.motivo);
  else if (d.k === 'nuevo') { toast(d.nombre + ' ya está conectado'); if (enlaceVista === 'qr') { enlaceSel = d.d; ponVista('lista'); } }
  else if (d.k === 'quitado') { sesionPerdida(); toast('Este ordenador se ha quitado desde otro aparato'); ponVista('lista'); }
});
window.navirisApp.enlace.onOrden((o) => {
  const t = tabs.find((x) => x.id === o.id); if (!t) return;
  if (o.a === 'activar') activateTab(t.id); else if (o.a === 'cerrar') closeTab(t.id);
});
window.navirisApp.enlace.onCambia((d) => { enlaceDatos = d; pintaEnlace(); mandaPestanasEnlace(); });

/* ---------- Mis pestañas, para los demás ----------
   Nunca las de una ventana privada ni las de un espacio con contraseña. Sin
   nada vinculado no se prepara ni se manda nada. */
let enlaceListaReloj = null, enlaceListaUltima = '';
function mandaPestanasEnlace() {
  if (IS_PRIVATE || !enlaceDatos || !enlaceDatos.vinculado || enlaceListaReloj) return;
  enlaceListaReloj = setTimeout(() => {
    enlaceListaReloj = null;
    const l = tabs.filter((t) => t.kind === 'web' && /^https?:/i.test(t.sleptUrl || t.url || '') && !espacioDeTab(t)?.bloqueado).map((t) => {
      let wc = null; try { wc = t.webview && !t.asleep ? t.webview.getWebContentsId() : null; } catch { /* aún montándose */ }
      return { id: t.id, wc, u: t.sleptUrl || t.url, t: t.title, act: t.id === activeId };
    });
    const f = JSON.stringify(l); if (f === enlaceListaUltima) return;
    enlaceListaUltima = f; window.navirisApp.enlace.pestanas(l);
  }, 700);
}

/* ---------- Arranque ---------- */
if (IS_PRIVATE) enlEls.boton.classList.add('hidden');
else {
  enlEls.boton.addEventListener('click', () => toggleEnlace());
  $('#enlace-close').addEventListener('click', () => cierraEnlace());
  enlEls.mas.addEventListener('click', muestraQr);
  window.navirisApp.enlace.estado().then((d) => { enlaceDatos = d; mandaPestanasEnlace(); });
  // Soltar archivos encima del panel los manda al aparato que se está viendo
  const zona = enlEls.panel;
  const aparatoVisible = () => enlaceVista === 'lista' && enlaceDatos && (enlaceDatos.aparatos.find((a) => a.d === enlaceSel) || enlaceDatos.aparatos[0]);
  zona.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files') && aparatoVisible()?.online) { e.preventDefault(); zona.classList.add('soltar'); } });
  zona.addEventListener('dragleave', (e) => { if (!zona.contains(e.relatedTarget)) zona.classList.remove('soltar'); });
  zona.addEventListener('drop', (e) => {
    zona.classList.remove('soltar'); const a = aparatoVisible(); if (!a?.online || !e.dataTransfer.files.length) return;
    e.preventDefault(); mandaArchivos(a, [...e.dataTransfer.files].map((f) => window.navirisApp.filePath(f)).filter(Boolean));
  });
}
