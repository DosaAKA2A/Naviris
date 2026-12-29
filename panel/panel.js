/* Panel de naviris.site. La web se ve en el marco (../?editar) y aquí se cambia lo que lleva: textos, imágenes y videos.
   Todo lo que se toca se guarda solo como borrador; la web de verdad solo cambia al publicar. */
(() => {
'use strict';
if (top !== self) { document.body.textContent = ''; return; }   // nadie puede meter el panel dentro de otra página
const NUBE = 'https://naviris-web.studio-iris2026.workers.dev';
const $ = (s, r = document) => r.querySelector(s), v = $('#v'), movil = matchMedia('(max-width:820px)');
let C, BASE = null, publicado = '', rev = 0, marca = '', pasado = [], futuro = [], abierta = 'portada', bibRuta = null, medios = [], deSerie = [], versiones = null;
const lee = (r, o = C) => r.split('.').reduce((a, k) => a?.[k], o);
const pon = (r, x) => { const p = r.split('.'), u = p.pop(); p.reduce((a, k) => a[k], C)[u] = x; };
const nueva = (src = '') => ({ src, x: 50, y: 50, zoom: 100, oscuro: 0, blur: 0, gris: false });
const el = (t, a = {}, ...h) => { const e = document.createElement(t); for (const k in a) k.startsWith('on') ? e.addEventListener(k.slice(2), a[k]) : k in e ? e[k] = a[k] : e.setAttribute(k, a[k]); e.append(...h.filter(x => x != null)); return e; };
const guardaEn = (k, x) => { try { x == null ? localStorage.removeItem(k) : localStorage.setItem(k, x); } catch { /* sin sitio o en privado */ } }, deAqui = k => { try { return localStorage.getItem(k); } catch { return null; } };
// El aviso va por encima de todo, también de las ventanas abiertas
let av; const aviso = (t, ms = 3200, enlace) => { const a = $('#aviso'); a.replaceChildren(t); if (enlace) a.append(' ', enlace); if (a.matches(':popover-open')) a.hidePopover(); a.showPopover(); void a.offsetWidth; a.classList.add('si'); clearTimeout(av); av = setTimeout(() => { a.classList.remove('si'); av = setTimeout(() => a.hidePopover(), 240); }, ms); };

/* ---- hablar con el servicio ---- */
let sesion = deAqui('naviris.panel') || '';
async function api(ruta, { metodo = 'GET', datos, cuerpo, deprisa = false } = {}) {
  let r, j;
  try {
    r = await fetch(`${NUBE}/api/${ruta}`, { method: metodo, headers: { ...(sesion ? { authorization: 'Bearer ' + sesion } : {}), ...(datos ? { 'content-type': 'application/json' } : {}) }, body: datos ? JSON.stringify(datos) : cuerpo, credentials: 'omit', keepalive: deprisa, signal: AbortSignal.timeout?.(cuerpo ? 3e5 : 3e4) });
    j = await r.json().catch(e => { if (r.ok) throw e; return {}; });
  } catch { throw Object.assign(Error('No hay conexión'), { red: true }); }   // también si se queda colgada o se corta a medio contestar
  if (r.ok) return j;
  if (r.status === 401 && sesion) { sesion = ''; guardaEn('naviris.panel'); puerta('entrar', 'Hay que volver a entrar. Lo que tenías a medias sigue aquí.'); }
  throw Object.assign(Error(j.error || 'No se ha podido. Prueba otra vez.'), { estado: r.status, datos: j });
}
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''), bytes = h => Uint8Array.from(h.match(/../g), x => parseInt(x, 16)), azar = n => hex(crypto.getRandomValues(new Uint8Array(n)));
// La contraseña no sale de aquí: se manda lo que queda al estirarla
async function estira(clave, sal, vueltas) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(sal), iterations: vueltas }, k, 256));
}
// Las que se prueban primero: casi todo repetido, solo números, o lo de siempre (la web, «contraseña», seguidas del teclado, un año) con poca cosa más
const floja = c => { const x = c.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, ''); return new Set(x).size < 5 || !/[a-z]/.test(x) || x.replace(/naviris|dosa|aka2a|panel|admin|passw[o0]rd|contrasena|clave|qwerty(uiop)?|asdf(ghjkl)?|zxcv(bnm)?|1q2w3e(4r5t)?|q1w2e3(r4t5)?|1qaz(2wsx)?|abcd(efgh)?|(19|20)\d\d|\d*(123|321|000|111)\d*/g, '').length < 6; };
const FLOJA = 'Esa se adivina enseguida. Prueba con tres o cuatro palabras sueltas.';
async function claveNueva(clave, vueltas) { const sal = azar(16); return { sal, vueltas, k: await estira(clave, sal, vueltas) }; }

/* ---- la entrada ---- */
let modo = 'entrar', invitacion = '';
function puerta(cual, texto = '') {
  modo = cual; const nueva = cual === 'estrenar', cerrada = cual === 'cerrada', c = $('#clave'); document.body.dataset.pantalla = 'puerta'; document.querySelectorAll('dialog[open]').forEach(d => d.close());
  $('#p-tit').textContent = nueva ? 'Crea tu contraseña' : 'Panel de la web'; $('#p-txt').textContent = texto || (nueva ? 'La usarás para entrar aquí desde el ordenador o el móvil. Que tenga 10 caracteres o más.' : 'Entra para cambiar los textos, las imágenes y los videos de naviris.site.');
  $('#p-campo').hidden = $('#p-ok').hidden = cerrada; $('#p-nom').textContent = nueva ? 'Contraseña nueva' : 'Contraseña'; $('#p-ok').textContent = nueva ? 'Crear y entrar' : 'Entrar'; $('#p-mal').textContent = ''; c.value = ''; c.autocomplete = nueva ? 'new-password' : 'current-password'; if (!cerrada && !movil.matches) c.focus();
}
$('#ojo').onclick = () => { const c = $('#clave'), ve = c.type === 'password'; c.type = ve ? 'text' : 'password'; $('#ojo').textContent = ve ? 'Ocultar' : 'Ver'; $('#ojo').setAttribute('aria-pressed', ve); c.focus(); };
$('#puerta').onsubmit = async e => {
  e.preventDefault(); const c = $('#clave').value, b = $('#p-ok'), di = t => { $('#p-mal').textContent = t; }; if (b.disabled) return;
  if (!c) return di('Escribe la contraseña'); if (modo === 'estrenar' && c.trim().length < 10) return di('Que tenga 10 caracteres o más'); if (modo === 'estrenar' && floja(c)) return di(FLOJA);
  di(''); b.disabled = true; b.textContent = 'Un momento…';
  try {
    const s = await api('estado', { metodo: 'POST', datos: { invitacion } });
    if (modo === 'estrenar') { sesion = (await api('estrenar', { metodo: 'POST', datos: { invitacion, ...await claveNueva(c, s.vueltas) } })).sesion; invitacion = ''; }
    else { if (!s.estrenado) throw Error('Todavía no hay contraseña. Abre primero tu enlace de invitación.'); sesion = (await api('entrar', { metodo: 'POST', datos: { k: await estira(c, s.sal, s.vueltas) } })).sesion; }
    guardaEn('naviris.panel', sesion); $('#clave').value = ''; await taller();
  } catch (x) {
    if (document.body.dataset.pantalla !== 'puerta') aviso(x.message, 6000);
    else if (modo === 'estrenar' && x.estado === 403) { invitacion = ''; puerta('entrar', x.message); }
    else { di(x.red ? 'No hay conexión. Comprueba internet y prueba otra vez.' : x.message); $('#clave').select(); }
  } finally { b.disabled = false; b.textContent = modo === 'estrenar' ? 'Crear y entrar' : 'Entrar'; }
};

/* ---- qué se puede tocar en cada parte ---- */
const T = (r, n, l) => ({ t: 'texto', r, n, l }), L = (r, n) => ({ t: 'enlace', r, n }), I = (r, n) => ({ t: 'img', r, n }), G = (n, r) => ({ t: 'grupo', n, r }), NOTA = n => ({ t: 'nota', n });
const SITIOS = [['#descargar', 'A las descargas'], ['#funciones', 'A las funciones'], ['#android', 'A la parte del móvil']];
const SEC = {
  portada: ['Portada', () => [T('portada.titular', 'Titular', 2), T('portada.texto', 'Texto', 3), T('portada.boton1', 'Botón'), L('portada.enlace1', 'A dónde lleva el botón'), I('portada.inicio', 'Fondo de la ventana de Naviris'), I('portada.fondo', 'Fondo de la portada (sin imagen: el horizonte de luz)')]],
  frase: ['Frase', () => [T('frase.texto', 'Frase', 3), I('frase.fondo', 'Fondo (sin imagen: el degradado)')]],
  tablero: ['Tablero', () => [T('tablero.titular', 'Titular', 2), ...C.tablero.lista.flatMap((x, i) => { const n = ['Símbolo', 'Música', 'Huella', 'Cifra', 'Calendario', 'Palabra', 'Accesos'][i] || 'Casilla ' + (i + 1), g = i === 3 || i === 5; return [G(n), ...(g ? [T(`tablero.lista.${i}.n`, 'Cifra o palabra grande')] : []), T(`tablero.lista.${i}.t`, 'Texto'), I(`tablero.lista.${i}.fondo`, g ? 'Fondo (sin imagen: el color de serie)' : 'Fondo')]; })]],
  funciones: ['Funciones', () => [...C.funciones.grupos.map((_, i) => T(`funciones.grupos.${i}`, `Titular ${i + 1}`)), ...C.funciones.lista.flatMap((x, i) => [G(x.titulo || `Función ${i + 1}`, `funciones.lista.${i}.titulo`), T(`funciones.lista.${i}.titulo`, 'Título'), T(`funciones.lista.${i}.texto`, 'Texto', 2), I(`funciones.lista.${i}.fondo`, i === 4 ? 'Fondo, detrás del mapa' : 'Fondo')]), G('La sala de Watch Party'), I('funciones.video', 'Imagen o video que están viendo'), ...C.funciones.caras.flatMap((_, i) => [T(`funciones.caras.${i}.nombre`, `Persona ${i + 1}`), I(`funciones.caras.${i}.foto`, `Foto de la persona ${i + 1}${i ? ' (sale también en AutoClaim)' : ''}`)]), ...C.funciones.chat.map((_, i) => T(`funciones.chat.${i}`, `Mensaje ${i + 1} (${C.funciones.caras[[2, 0, 1, 0][i]]?.nombre || 'sin nombre'})`)), G('La cinta de abajo'), ...C.funciones.tambien.map((_, i) => T(`funciones.tambien.${i}`, `Texto ${i + 1}`))]],
  temas: ['Siete temas', () => [T('temas.titular', 'Titular', 2), T('temas.texto', 'Texto', 2), ...C.temas.fondos.map((_, i) => I(`temas.fondos.${i}`, 'Fondo de ' + (['Naviris', 'Rojo carbón', 'Azul carbón', 'Rosa carbón', 'Nature', 'Claro', 'Rosa'][i] || i + 1)))]],
  escena: ['Todo a la vista', () => [{ t: 'foto' }, I('escena.inicio', 'Fondo de la pantalla'), T('escena.titular', 'Titular'), T('escena.texto', 'Texto', 3)]],
  movil: ['Móvil', () => [T('movil.titular', 'Titular', 2), T('movil.texto', 'Texto', 2), T('movil.boton1', 'Botón'), L('movil.enlace1', 'A dónde lleva el botón'), ...C.movil.notas.map((_, i) => T(`movil.notas.${i}`, `Nota ${i + 1}`)), I('movil.captura', 'Pantalla de los dos móviles'), I('movil.captura2', 'Pantalla que se desliza encima'), I('movil.fondo', 'Fondo detrás de los móviles (sin imagen: el degradado)')]],
  cierre: ['Cierre', () => [T('cierre.titular', 'Titular', 2), T('cierre.texto', 'Texto', 2), T('cierre.boton1', 'Botón principal'), L('cierre.enlace1', 'A dónde lleva'), T('cierre.boton2', 'Segundo botón (vacío: no sale)'), L('cierre.enlace2', 'A dónde lleva el segundo'), I('cierre.fondo', 'Fondo (sin imagen: el eclipse)')]],
  descargar: ['Descargas', () => [T('descargar.titular', 'Titular', 2), ...[['windows', 'Windows'], ['dev', 'Versión Dev'], ['android', 'Android']].flatMap(([k, n]) => [G(n), T(`descargar.${k}.n`, 'Nombre'), T(`descargar.${k}.t`, 'Texto', 2), T(`descargar.${k}.boton`, 'Botón')]), G('Portable'), T('descargar.portable.n', 'Nombre'), T('descargar.portable.t', 'Texto', 2), T('descargar.portable.pronto', 'Aviso')]],
  ajustes: ['Ajustes de la web', () => [T('ajustes.titulo', 'Título de la pestaña', 2), T('ajustes.pie', 'Pie de página'), T('ajustes.creditos', 'Créditos de las imágenes', 2), G('Google y enlaces compartidos'), NOTA('Lo de este apartado se guarda al publicar, pero no se ve hasta que se vuelve a subir la web entera.'), T('ajustes.descripcion', 'Descripción', 3), I('ajustes.compartir', 'Imagen al compartir el enlace')]],
};

/* ---- cambios, deshacer, borrador y publicar ---- */
let ultRuta = '', ultT = 0;
const N = () => v.contentWindow?.Naviris;
function anota(r) { const t = Date.now(); if (r && r === ultRuta && t - ultT < 900) { ultT = t; return; } ultRuta = r; ultT = t; pasado.push(JSON.stringify(C)); if (pasado.length > 80) pasado.shift(); futuro = []; }
function cambia(r, x, base = r) { if (lee(r) === x) return; anota(r); pon(r, x); N()?.cambia(C, base); const s = $(`[data-nom="${r}"]`); if (s) s.textContent = x || 'Sin título'; toca(); }
function estructura(f) { anota(''); f(); repinta(); panel(); toca(); }
function repinta() { N()?.pinta(C, true); }
function salta(de, a) { if (!de.length) return; a.push(JSON.stringify(C)); C = JSON.parse(de.pop()); ultRuta = ''; repinta(); panel(); toca(); }
// La forma la pone la web: si trae alguna parte nueva que un contenido guardado antes no tenía, se completa con la de serie
const completa = (base, x) => { if (base == null) return x; if (x == null || typeof x !== typeof base || Array.isArray(x) !== Array.isArray(base)) return base; if (Array.isArray(base)) return [...base.map((b, i) => completa(b, x[i])), ...x.slice(base.length)]; if (typeof base !== 'object') return x; const o = { ...x }; for (const k in base) o[k] = completa(base[k], x[k]); return o; };
const marcaDe = d => d.borrador ? d.borrador.marca : 'p' + d.publicado.rev;
function recibe(d) { d.publicado.c = completa(BASE, d.publicado.c); if (d.borrador) d.borrador.c = completa(BASE, d.borrador.c); publicado = JSON.stringify(d.publicado.c); rev = d.publicado.rev; marca = marcaDe(d); if (d.medios) medios = d.medios; versiones = d.versiones || null; return (d.borrador || d.publicado).c; }

/* Se guarda solo, al poco de dejar de tocar, y de uno en uno. Si no hay red, queda en este aparato y se vuelve a intentar.
   comun: lo último que este aparato y el servicio tenían igual. mios: lo mandado que no se sabe si llegó, porque se cortó antes de que contestara.
   Con eso, si otro aparato guarda entre medias, se junta campo a campo y solo se pregunta cuando los dos han tocado lo mismo. */
let espera = 0, guardando = null, sucio = false, sinRed = false, ocupado = false, visto = 0, comun = '', mios = [], ajeno = false;
function estado() {
  const igual = JSON.stringify(C) === publicado, b = $('#publicar');
  $('#estado').textContent = sinRed ? 'Sin conexión' : ocupado ? '' : sucio || guardando ? 'Guardando…' : igual ? 'Todo publicado' : 'Borrador guardado';
  b.disabled = ocupado || igual; b.textContent = ocupado ? 'Publicando…' : 'Publicar'; $('#des').disabled = !pasado.length; $('#reh').disabled = !futuro.length;
}
const apunta = () => guardaEn('naviris.panel.pendiente', JSON.stringify({ marca, comun, mios, c: C }));
function toca() { sucio = true; apunta(); clearTimeout(espera); espera = setTimeout(guarda, 1000); estado(); }
// Lo que se manda, por si se pierde la respuesta. El primero no se tira: es el que más fácil ha podido llegar.
function mando() { const x = JSON.stringify(C); if (!mios.includes(x)) mios.push(x); if (mios.length > 6) mios.splice(1, 1); apunta(); return x; }
// El servicio tiene ya esto: si aquí hay algo distinto, sigue pendiente
function llego(x) { comun = x; mios = []; sinRed = false; visto = Date.now(); sucio = JSON.stringify(C) !== x; if (sucio) apunta(); else guardaEn('naviris.panel.pendiente'); }
// Devuelve true si el borrador ha quedado guardado en el servicio. No falla nunca: lo que pase se dice en pantalla.
function guarda(deprisa) {
  clearTimeout(espera); if (guardando) return guardando.then(() => sucio ? guarda() : true); if (!sucio) return Promise.resolve(true); if (!sesion || ocupado) return Promise.resolve(false);
  const envio = mando(); let luego = 1200; sucio = false;
  guardando = api('borrador', { metodo: 'POST', datos: { base: marca, c: C }, deprisa: deprisa === true })
    .then(r => { marca = r.marca; llego(envio); return true; })
    .catch(async e => { sucio = true; sinRed = !!e.red; if (e.red) luego = 6000; else if (e.estado === 409) { if (await choque(e.datos)) luego = 50; } else if (e.estado !== 401) { luego = 15000; aviso(e.message, 5200); } return false; })
    .finally(() => { guardando = null; if (sucio && sesion) espera = setTimeout(guarda, luego); estado(); });
  estado(); return guardando;
}
// b: lo que era igual en los dos; m: lo de aquí; s: lo del servicio. En ch quedan las rutas que han tocado los dos, con lo de aquí puesto
function mezcla(b, m, s, ch, r = '') {
  const J = JSON.stringify; if (J(m) === J(s) || J(m) === J(b)) return s; if (J(s) === J(b)) return m;
  if (!m || !s || typeof m !== 'object' || typeof s !== 'object' || Array.isArray(m) !== Array.isArray(s)) { ch.push(r); return m; }
  const o = Array.isArray(s) ? [] : {}; for (const k of new Set([...Object.keys(s), ...Object.keys(m)])) o[k] = mezcla(b?.[k], m[k], s[k], ch, r ? r + '.' + k : k); return o;
}
/* Otro aparato ha guardado algo entre medias. Devuelve 'igual' si al juntarlo no cambia lo que hay en pantalla, 'junto' si cambia,
   o nada si se cierra la pregunta sin elegir: entonces no se ha tocado nada y se volverá a preguntar. */
function choque(d) {
  const suyo = completa(BASE, (d.borrador || d.publicado).c), J = JSON.stringify(suyo), base = !comun || mios.includes(J) ? suyo : JSON.parse(comun);
  const junta = q => {
    const ch = [], f = mezcla(base, C, suyo, ch); if (ch.length && !q) return ''; if (q === 'otro') for (const r of ch) { const p = r.split('.'), u = p.pop(); p.reduce((a, k) => a[k], f)[u] = lee(r, suyo); }
    const cambia = JSON.stringify(f) !== JSON.stringify(C); recibe(d); if (cambia) { anota(''); C = f; ajeno = true; } llego(J); if (cambia) { repinta(); panel(); } return cambia ? 'junto' : 'igual';
  };
  const ya = junta(); if (ya === 'junto') aviso('Se ha juntado con lo que cambiaste desde otro aparato', 5000); if (ya) return Promise.resolve(ya);
  return new Promise(ok => {
    const c = $('#cho'); if (c.open) return ok(''); let q = ''; c.onclose = () => ok(q);
    c.onclick = e => { const b = e.target.closest('[data-elige]')?.dataset.elige; if (!b) return; q = junta(b); c.close(); };
    c.showModal();
  });
}
async function publica() {
  if ($('#publicar').disabled) return; ocupado = true; ajeno = false; estado();
  const hecho = tarda => { guardaEn('naviris.web', JSON.stringify({ rev, c: JSON.parse(publicado) })); aviso(tarda ? 'Publicado, pero la web tardará en enseñarlo a los demás. Se vuelve a intentar solo.' : 'Publicado. En un minuto lo ve todo el mundo.', 7000, el('a', { href: '../?rev=' + rev, target: '_blank', rel: 'noopener' }, 'Ver la web')); };
  try {
    if (guardando) await guardando; clearTimeout(espera);
    for (let i = 0; i < 4 && !ajeno; i++) {   // si otro aparato ha cambiado algo que aquí no se había visto, no se publica sin que se vea
      if (JSON.stringify(C) === publicado) return hecho();   // ya había llegado: solo se había perdido la respuesta
      const envio = mando();
      try { const r = await api('publicar', { metodo: 'POST', datos: { base: marca, c: C } }); marca = r.marca; rev = r.rev; publicado = envio; versiones = null; llego(envio); return hecho(r.tarda); }
      catch (e) { if (e.estado !== 409) throw e; if (!await choque(e.datos)) break; }
    }
    aviso(ajeno ? 'No se ha publicado todavía: había cambios de otro aparato. Mira cómo ha quedado y pulsa Publicar otra vez.' : 'No se ha publicado.', 7000);
  } catch (e) { sucio = true; if (e.estado !== 401) aviso(e.red ? 'No hay conexión. Cuando vuelva, se comprueba si ha llegado a publicarse.' : 'No se ha publicado. ' + e.message, 6000); if (e.datos?.campo) muestra(e.datos.campo); }
  finally { ocupado = false; if (sucio && sesion) espera = setTimeout(guarda, 1500); estado(); }
}
/* Al irse se guarda sin esperar; al volver, o al recuperar la red, si desde otro aparato se ha cambiado algo, se pone al día. */
async function alDia() {
  if (!C || !sesion) return; if (document.hidden) { if (sucio) guarda(true); return; }
  if (sucio || guardando || ocupado || Date.now() - visto < 15000) return; const antes = visto; visto = Date.now();
  try { const d = await api('datos'); if (sucio || guardando || ocupado || marcaDe(d) === marca) return; C = recibe(d); llego(JSON.stringify(C)); pasado = []; futuro = []; repinta(); panel(); estado(); aviso('Puesto al día con lo último que cambiaste'); }
  catch (e) { visto = antes; if (e.red) setTimeout(alDia, 4000); }
}
document.addEventListener('visibilitychange', alDia);

/* ---- la lista de partes ---- */
const abiertos = new Set();
// La que se toca no se mueve de debajo del dedo al cerrarse la de antes; después sube a su sitio
function abre(k, b) {
  const y = b.getBoundingClientRect().top; abierta = abierta === k ? '' : k; panel(); const s = $(`.sec[data-k="${k}"]`); $('#panel').scrollTop += s.getBoundingClientRect().top - y;
  if (abierta) { s.scrollIntoView({ block: 'start', behavior: 'smooth' }); ve(k); }
}
function panel() {
  const y = $('#panel').scrollTop, toque = matchMedia('(hover:hover)').matches ? 'Pulsa cualquier texto o imagen de la web para cambiarlo. Con doble clic, escribes encima.' : 'Toca cualquier texto o imagen de la web para cambiarlo.';
  $('#panel').replaceChildren(el('p', { className: 'pista' }, toque), ...Object.entries(SEC).filter(([k]) => C[k]).map(([k, [n, campos]]) => {
    const oculta = C[k].visible === false, si = abierta === k;
    return el('section', { className: 'sec' + (oculta ? ' oculta' : ''), 'data-k': k },
      el('div', { className: 't' }, el('button', { 'aria-expanded': si, onclick: e => abre(k, e.currentTarget) }, n),
        k === 'ajustes' ? null : el('button', { className: 'ojo', 'aria-label': (oculta ? 'Mostrar ' : 'Ocultar ') + n, onclick: () => estructura(() => C[k].visible = oculta) }, oculta ? 'Mostrar' : 'Ocultar')),
      si ? el('div', { className: 'c' }, ...grupos(k, campos())) : null);
  }));
  $('#panel').scrollTop = y; $('#tirador span').textContent = abierta ? SEC[abierta][0] : 'Partes de la web';
}
// Lo que va detrás de un grupo se pliega dentro de él
function grupos(k, campos) {
  const sale = []; let g = null;
  campos.forEach((c, i) => {
    if (c.t !== 'grupo') return g ? g.append(campo(c)) : sale.push(campo(c)); const id = k + i; g = el('div');
    sale.push(el('details', { className: 'grupo', open: abiertos.has(id), ontoggle: e => abiertos[e.target.open ? 'add' : 'delete'](id) }, el('summary', {}, el('span', c.r ? { 'data-nom': c.r } : {}, c.n)), g));
  });
  return sale;
}
function campo(c) {
  if (c.t === 'texto') {
    const id = 'c-' + c.r, i = el(c.l ? 'textarea' : 'input', { id, ...(c.l ? { rows: c.l } : { type: 'text' }), maxLength: 4000, value: lee(c.r) ?? '' });
    const bot = /^(\w+)\.boton(\d)$/.exec(c.r), va = bot && `${bot[1]}.enlace${bot[2]}`;
    i.addEventListener('input', () => { const habia = bot && (!lee(c.r) || !i.value); cambia(c.r, i.value); if (va && i.value && lee(va) === '') pon(va, '#descargar'); if (habia) repinta(); }); i.addEventListener('focus', () => acerca(c.r));
    return el('div', { className: 'campo', 'data-r': c.r }, el('label', { htmlFor: id }, c.n), i);
  }
  if (c.t === 'enlace') {
    const id = 'c-' + c.r, ya = lee(c.r) || '#descargar', otro = !SITIOS.some(([x]) => x === ya), i = el('input', { type: 'text', maxLength: 4000, value: otro ? ya : '', placeholder: 'https://', hidden: !otro, 'aria-label': 'Dirección' });
    const s = el('select', { id, onchange: () => { i.hidden = s.value !== 'otro'; if (i.hidden) cambia(c.r, s.value); else i.focus(); } }, ...SITIOS.map(([x, n]) => el('option', { value: x }, n)), el('option', { value: 'otro' }, 'A otra dirección')); s.value = otro ? 'otro' : ya;
    i.addEventListener('input', () => cambia(c.r, i.value.trim() || '#descargar'));
    i.addEventListener('change', () => { const x = i.value.trim(); if (x) cambia(c.r, i.value = /^(https:|mailto:|#|\/)/i.test(x) ? x : 'https://' + x.replace(/^http:\/\//i, '')); });
    return el('div', { className: 'campo', 'data-r': c.r }, el('label', { htmlFor: id }, c.n), s, i);
  }
  if (c.t === 'img') return campoImg(c);
  if (c.t === 'nota') return el('p', { className: 'nota' }, c.n);
  return el('div', { className: 'campo' }, el('span', {}, 'Foto'), el('div', { className: 'formas' }, ...[['azul', 'Portátil blanco'], ['clara', 'Monitor claro']].map(([k, n]) => el('button', { className: C.escena.foto === k ? 'si' : '', 'aria-pressed': C.escena.foto === k, onclick: () => { if (C.escena.foto !== k) estructura(() => C.escena.foto = k); } }, n))));
}
const donde = src => (src.startsWith('m/') ? NUBE + '/' : '../web/') + src;
const vista = src => /\.(mp4|webm)$/i.test(src) ? el('video', { src: donde(src) + '#t=0.1', muted: true, playsInline: true, preload: 'metadata' }) : el('img', { loading: 'lazy', decoding: 'async', alt: '', src: donde(src) });
function campoImg(c) {
  const m = lee(c.r) || nueva(), caja = el('button', { className: 'img', 'aria-label': (m.src ? 'Cambiar: ' : 'Elegir: ') + c.n, onclick: () => biblioteca(c.r) }, m.src ? vista(m.src) : movil.matches ? 'Toca para poner una imagen o un video' : 'Arrastra aquí una imagen o un video, o pulsa para elegir'); soltar(caja, () => c.r);
  const d = (k, n, a, b, u) => { const o = el('output', {}, m[k] + u); return el('label', { className: 'des' }, n, el('input', { type: 'range', min: a, max: b, value: m[k], oninput: e => { o.textContent = e.target.value + u; cambia(`${c.r}.${k}`, +e.target.value, c.r); } }), o); };
  return el('div', { className: 'campo', 'data-r': c.r }, el('span', {}, c.n), caja, m.src ? el('div', { className: 'fila' }, el('button', { onclick: () => biblioteca(c.r) }, 'Cambiar'), el('button', { onclick: () => usa(c.r, '') }, 'Quitar')) : null,
    m.src && c.r !== 'ajustes.compartir' ? el('details', { className: 'ajuste', open: abiertos.has(c.r), ontoggle: e => abiertos[e.target.open ? 'add' : 'delete'](c.r) }, el('summary', {}, 'Ajustar'), d('x', 'Horizontal', 0, 100, '%'), d('y', 'Vertical', 0, 100, '%'), d('zoom', 'Zoom', 100, 300, '%'), d('oscuro', 'Oscurecer', 0, 90, '%'), d('blur', 'Desenfoque', 0, 40, ''),
      el('label', { className: 'chk' }, el('input', { type: 'checkbox', checked: m.gris, onchange: e => cambia(c.r + '.gris', e.target.checked, c.r) }), 'Blanco y negro')) : null);
}
// al cambiar de imagen se conserva el oscurecido, pero no el encuadre de la anterior
function usa(r, src) {
  anota(''); const a = lee(r) || nueva(); pon(r, { ...nueva(src), oscuro: a.oscuro, gris: a.gris });
  /^(portada|cierre)\.fondo$|^temas\./.test(r) ? repinta() : N()?.cambia(C, r);
  const c = $(`.campo[data-r="${r}"]`); if (c) c.replaceWith(campo(SEC[r.split('.')[0]][1]().find(x => x.r === r)));   // solo ese campo: rehacer la lista quitaría el cursor de donde se esté escribiendo
  toca();
}

/* ---- imágenes: se suben ya reducidas, una grande y otra para móviles. Ni ellas ni los videos llevan los datos de la cámara ---- */
async function reduce(b, max, q, soloWebp) {
  const k = Math.min(1, max / Math.max(b.width, b.height * .8)), a = Math.max(1, Math.round(b.width * k)), h = Math.max(1, Math.round(b.height * k)), c = el('canvas', { width: a, height: h }), x = c.getContext('2d'), sale = t => new Promise(ok => c.toBlob(ok, t, q)); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, a, h);
  const w = await sale('image/webp'); if (w?.type === 'image/webp') return w; if (soloWebp) return null; const j = await sale('image/jpeg'); if (!j) throw Error('No se ha podido preparar la imagen'); return j;
}
// El video se sube tal cual, pero sin dónde ni con qué se grabó: esas cajas del MP4 se dejan en blanco, sin mover nada
async function sinDatos(f) {
  const b = new Uint8Array(await f.arrayBuffer()), d = new DataView(b.buffer);
  const pasa = (i, fin) => {
    while (i + 8 <= fin) {
      let t = d.getUint32(i), c = 8; if (t === 1 && i + 16 <= fin) { t = Number(d.getBigUint64(i + 8)); c = 16; } else if (!t) t = fin - i; if (t < c || i + t > fin) return;
      const n = String.fromCharCode(...b.subarray(i + 4, i + 8));
      if (/^(udta|meta|uuid)$/.test(n)) { b.set([102, 114, 101, 101], i + 4); b.fill(0, i + c, i + t); }   // «free»: hueco sin nada
      else if (/^(moov|trak)$/.test(n)) pasa(i + c, i + t);
      i += t;
    }
  };
  pasa(0, b.length); return new Blob([b], { type: f.type });
}
const EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm' };
async function sube1(f) {
  const tipo = f.type || EXT[f.name.split('.').pop().toLowerCase()] || '', manda = (q, cuerpo) => api('medio?' + new URLSearchParams(q), { metodo: 'PUT', cuerpo }).then(r => r.src);
  if (/^(image\/gif|video\/(mp4|webm))$/.test(tipo)) { if (f.size > 20 * 1048576) throw Error('Pesa demasiado: como mucho, 20 MB. Recorta el video o bájale la calidad.'); return manda({ nombre: f.name }, tipo === 'video/mp4' ? await sinDatos(f) : f); }
  if (!/^image\/(jpeg|png|webp|avif)$/.test(tipo)) throw Error('Ese formato no vale. Usa JPG, PNG, WebP, AVIF, GIF, MP4 o WebM.');
  const b = await createImageBitmap(f).catch(() => { throw Error('No se puede leer esa imagen'); }), src = await manda({ nombre: f.name }, await reduce(b, 2560, .88));
  if (src.endsWith('.webp')) { const m = await reduce(b, 1000, .82, true); if (m) await manda({ de: src.slice(2) }, m).catch(() => { /* sin ella, el móvil usa la grande */ }); }
  b.close(); return src;
}
async function sube(f, r) { if (!f || !r) return; aviso('Subiendo…', 6e5); try { const s = await sube1(f); medios.unshift({ nombre: s.slice(2) }); usa(r, s); aviso('Puesta. Publica cuando te guste.'); } catch (e) { aviso(e.red ? 'No hay conexión. No se ha subido.' : e.message, 5200); } }
function soltar(e, ruta) {
  e.addEventListener('dragover', x => { x.preventDefault(); x.stopPropagation(); });
  e.addEventListener('drop', x => { x.preventDefault(); x.stopPropagation(); const r = ruta(x); if (r) { muestra(r); sube(x.dataTransfer.files[0], r); } });
}
function biblioteca(r) {
  bibRuta = r; const pone = src => { $('#bib').close(); usa(r, src); };
  const mia = m => { const nom = m.nombre.replace(/-[0-9a-f]{8}\.\w+$/, ''); return el('div', { className: 'mi' }, el('button', { 'aria-label': 'Poner ' + nom, onclick: () => pone('m/' + m.nombre) }, vista('m/' + m.nombre)), el('span', {}, el('em', {}, nom), el('button', { 'aria-label': 'Borrar ' + nom, onclick: e => borra(m, e.currentTarget) }, 'Borrar'))); };
  $('#rej').replaceChildren(...(medios.length ? [el('h2', {}, 'Las que has subido'), ...medios.map(mia)] : []), el('h2', {}, 'Las de la web'), ...deSerie.map(s => el('div', { className: 'mi' }, el('button', { 'aria-label': 'Poner ' + s.replace(/^.*\/|\.\w+$/g, ''), onclick: () => pone(s) }, vista(s))))); if (!$('#bib').open) { $('#bib').showModal(); $('#rej').scrollTop = 0; }
}
async function borra(m, b) {
  if (!b.dataset.seguro) { b.dataset.seguro = 1; b.textContent = '¿Seguro?'; setTimeout(() => { delete b.dataset.seguro; b.textContent = 'Borrar'; }, 3500); return; }
  b.disabled = true; try { await api('quitar', { metodo: 'POST', datos: { nombre: m.nombre } }); medios = medios.filter(x => x !== m); b.closest('.mi').remove(); } catch (e) { b.disabled = false; aviso(e.message, 5200); }
}
$('#subirb').onclick = () => $('#file').click();
$('#file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; $('#bib').close(); await sube(f, bibRuta); };

/* ---- tocar directamente sobre la web ---- */
const alto = () => movil.matches ? $('#hoja').getBoundingClientRect().top - $('#lienzo').getBoundingClientRect().top : $('#lienzo').clientHeight / k0;   // lo que se ve de la web, sin lo que tapa la hoja
function ve(k) { v.contentDocument?.querySelector(`[data-sec="${k}"]`)?.scrollIntoView({ behavior: 'smooth' }); }
function acerca(r) {
  const e = v.contentDocument?.querySelector(`[data-txt="${r}"],[data-img="${r}"]`); if (!e) return; const q = e.getBoundingClientRect(), a = alto(); if (!q.width || (q.top >= 50 && q.top + Math.min(q.height, a / 2) <= a)) return;
  v.contentWindow.scrollBy({ top: q.top - Math.max(70, (a - q.height) / 2), behavior: 'smooth' });
}
function hoja(a) { const h = $('#hoja'); h.style.height = ''; h.dataset.alto = a; $('#tirador').setAttribute('aria-expanded', a !== 'bajo'); portada(); }
// En el móvil la portada ocupa la pantalla entera y su texto va abajo del todo: se sube lo que tapa la hoja, para que se vea lo que se escribe
function portada() { const d = v.contentDocument?.documentElement; if (d && movil.matches) d.style.setProperty('--sube', ($('#hoja').dataset.alto === 'bajo' ? 58 : Math.max(290, (altoM + 56) * .46)) + 'px'); }
function muestra(r) {
  const k = r.split('.')[0], sube = movil.matches && $('#hoja').dataset.alto === 'bajo'; if (!SEC[k]) return; if (abierta !== k) { abierta = k; panel(); } if (sube) hoja('medio');
  const c = $(`[data-r="${r}"]`); if (!c) return; const g = c.closest('.grupo'); if (g) g.open = true;
  setTimeout(() => { c.scrollIntoView({ block: 'center', behavior: 'smooth' }); c.classList.remove('sel'); void c.offsetWidth; c.classList.add('sel'); acerca(r); }, sube ? 340 : 30);
}
// lo que hay bajo el dedo: el texto o la imagen de más arriba, aunque tenga encima algo transparente
const textoEn = x => { for (const e of v.contentDocument.elementsFromPoint(x.clientX, x.clientY)) { const t = e.closest('[data-txt]'); if (t) return t; if (e.closest('.vent,.ini,[data-img]')) return null; } return null; };
const rutaEn = x => { const l = v.contentDocument.elementsFromPoint(x.clientX, x.clientY), soltando = x.type === 'drop';
  for (const e of l) { const t = e.closest('[data-txt]'); if (t && !soltando) return t.dataset.txt; if (e.closest('.vent')) return e.closest('.lap') ? 'escena.inicio' : 'portada.inicio'; const i = e.closest('[data-img]') || e.closest('.ca,.bl,.lado,.ti')?.querySelector(':scope>[data-img]'); if (i) return i.dataset.img; }
  const s = l[0]?.closest('[data-sec]')?.dataset.sec; return { portada: 'portada.fondo', frase: 'frase.fondo', escena: 'escena.inicio', movil: 'movil.fondo', cierre: 'cierre.fondo' }[s] || null; };
function prepara() {
  const d = v.contentDocument;
  d.head.append(Object.assign(d.createElement('style'), { textContent: '.quieto .por *{animation:none!important}[data-txt]{cursor:text}[data-img]{cursor:pointer}@media(hover:hover){[data-txt]:hover{outline:1px dashed #8fb0ff;outline-offset:6px}[data-img]:hover{box-shadow:inset 0 0 0 2px #8fb0ff}}[data-txt][contenteditable]{outline:2px solid #3f74ff;outline-offset:6px;opacity:1!important}' + (movil.matches ? 'body{padding-bottom:60vh}.por{margin-bottom:calc(var(--sube)*-1)}.por .fijo{translate:0 calc(var(--sube)*-1)}' : '') }));
  d.addEventListener('click', e => { if (e.target.isContentEditable) return; const a = e.target.closest('a'); e.preventDefault(); if (a && !a.dataset.txt) { const h = a.getAttribute('href') || ''; if (h === '#') v.contentWindow.scrollTo({ top: 0, behavior: 'smooth' }); else if (h[0] === '#') d.querySelector(h)?.scrollIntoView({ behavior: 'smooth' }); return; } const r = rutaEn(e); if (r) muestra(r); });
  d.addEventListener('dblclick', e => {
    const t = e.target.isContentEditable ? null : textoEn(e); if (!t || movil.matches) return; const r = t.dataset.txt;
    t.textContent = lee(r); t.contentEditable = 'plaintext-only'; t.focus(); d.getSelection().selectAllChildren(t);
    t.oninput = () => cambia(r, t.innerText.replace(/\u00a0/g, ' ').trim());
    t.addEventListener('blur', () => { t.oninput(); t.removeAttribute('contenteditable'); N()?.cambia(C, r); const i = document.getElementById('c-' + r); if (i) i.value = lee(r); }, { once: true });
    t.onkeydown = k => { k.stopPropagation(); if (k.key === 'Escape' || (k.key === 'Enter' && !k.shiftKey)) { k.preventDefault(); t.blur(); } };
  });
  soltar(d, rutaEn); d.addEventListener('keydown', teclas); portada();
}
let ancho = 1440, k0 = 1, altoM = 0;
function escala() {
  const l = $('#lienzo'), w = l.clientWidth, h = l.clientHeight; if (!w || !h) return;
  if (movil.matches && ancho !== w) { ancho = w; altoM = 0; }   // en el móvil, la web a su tamaño de verdad
  const real = ancho === 1440 ? Math.max(1440, w) : ancho; k0 = Math.min(1, w / real); altoM = Math.max(altoM, h);   // y sin recolocarse al salir el teclado
  v.style.width = real + 'px'; v.style.height = (movil.matches ? altoM : h / k0) + 'px'; v.style.transform = `scale(${k0}) translateX(-50%)`;
}
/* La web se compone distinta en grande y en pequeño: al cambiar de tamaño se carga otra vez, y se vuelve a la parte en la que estabas. */
let cargas = 0;
async function carga(w) {
  const n = ++cargas, parte = v.contentDocument && [...v.contentDocument.querySelectorAll('[data-sec]')].filter(e => e.getBoundingClientRect().top < 200).pop()?.dataset.sec;
  ancho = w; for (const b of document.querySelectorAll('#vista button')) { b.classList.toggle('si', +b.dataset.w === w); b.setAttribute('aria-pressed', +b.dataset.w === w); } escala();
  await new Promise(ok => { v.addEventListener('load', ok, { once: true }); v.contentWindow.location.replace(new URL('../?editar&t=' + n, location.href)); });
  for (let i = 0; i < 200 && !N(); i++) await new Promise(r => setTimeout(r, 40));
  if (n !== cargas) return; if (!N()) throw Error('La vista previa no ha cargado. Recarga la página.');
  repinta(); prepara(); escala(); if (parte && parte !== 'portada') v.contentDocument.querySelector(`[data-sec="${parte}"]`)?.scrollIntoView({ behavior: 'instant' });
}
$('#vista').onclick = e => { const b = e.target.closest('button'); if (b && +b.dataset.w !== ancho) carga(+b.dataset.w).catch(x => aviso(x.message)); };
new ResizeObserver(escala).observe($('#lienzo')); movil.addEventListener('change', () => { if (C) { panel(); carga(movil.matches ? $('#lienzo').clientWidth : 1440).catch(x => aviso(x.message)); } });

/* ---- la hoja del móvil: se arrastra o se toca ---- */
{ const t = $('#tirador'), h = $('#hoja'); let a = null, arrastrada = false;
  t.addEventListener('pointerdown', e => { if (a) return; a = { id: e.pointerId, y: e.clientY, h: h.offsetHeight, t: e.timeStamp, u: e.clientY, v: 0, m: false }; arrastrada = false; t.setPointerCapture(e.pointerId); });
  t.addEventListener('pointermove', e => { if (!a || e.pointerId !== a.id) return; if (!a.m && Math.abs(e.clientY - a.y) < 7) return; a.m = true; h.classList.add('lleva'); a.v = .6 * a.v + .4 * (e.clientY - a.u) / Math.max(1, e.timeStamp - a.t); a.u = e.clientY; a.t = e.timeStamp; h.style.height = Math.max(58, Math.min(innerHeight - 72, a.h + a.y - e.clientY)) + 'px'; });
  const fin = e => { if (!a || e.pointerId !== a.id) return; if (a.m) { const f = h.offsetHeight - a.v * 220, p = [['bajo', 58], ['medio', innerHeight * .46], ['alto', innerHeight - 72]]; void h.offsetHeight; h.classList.remove('lleva'); hoja(p.sort((x, y) => Math.abs(x[1] - f) - Math.abs(y[1] - f))[0][0]); arrastrada = true; } a = null; };
  t.addEventListener('pointerup', fin); t.addEventListener('pointercancel', fin);
  t.addEventListener('click', () => { if (arrastrada) { arrastrada = false; return; } hoja({ bajo: 'medio', medio: 'alto', alto: 'bajo' }[h.dataset.alto]); });
}

/* ---- menú y ventanas ---- */
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target.closest('[data-cierra]') || (e.target === d && d.id !== 'cho')) d.close(); });
const fecha = t => { const s = new Date(t).toLocaleString('es', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); return s[0].toUpperCase() + s.slice(1); };
const HACE = {
  ver: () => window.open('../?rev=' + rev, '_blank', 'noopener'),
  anim: () => { hoja('bajo'); v.contentWindow.scrollTo({ top: 0, behavior: 'instant' }); N().pinta(C, false); },
  async versiones() {
    const l = $('#vers'); l.replaceChildren(el('p', {}, 'Cargando…')); $('#ver').showModal();
    try {
      if (!versiones) versiones = (await api('datos')).versiones;
      l.replaceChildren(...(versiones.length ? versiones.map(x => el('button', { onclick: async () => { try { const d = await api('version?id=' + x.id); if (!$('#ver').open) return; $('#ver').close(); estructura(() => C = completa(BASE, d.c)); aviso('Puesta como borrador. Publícala si es la que quieres.', 5000); } catch (e) { aviso(e.message); } } }, fecha(x.t))) : [el('p', {}, 'Todavía no hay ninguna. Irán saliendo aquí cuando publiques cambios.')]));
    } catch (e) { l.replaceChildren(el('p', {}, e.message)); }
  },
  descartar: () => { if (JSON.stringify(C) === publicado) return aviso('No hay nada que descartar'); estructura(() => C = JSON.parse(publicado)); aviso('Borrador descartado. Con Deshacer lo recuperas.', 4500); },
  clave: () => { $('#cam-f').reset(); $('#c-mal').textContent = ''; $('#cam').showModal(); },
  async salir() { await guarda(); await api('salir', { metodo: 'POST' }).catch(() => {}); sesion = ''; guardaEn('naviris.panel'); location.reload(); }
};
$('#menu').onclick = e => { const b = e.target.closest('[data-hace]'); if (b) { $('#menu').hidePopover(); HACE[b.dataset.hace](); } };
$('#cam-f').onsubmit = async e => {
  e.preventDefault(); const di = t => { $('#c-mal').textContent = t; }, b = $('#cam-f .pri'), nu = $('#c-nueva').value; if (nu.trim().length < 10) return di('La nueva tiene que tener 10 caracteres o más'); if (floja(nu)) return di(FLOJA); b.disabled = true; di('');
  try { const s = await api('estado', { metodo: 'POST', datos: {} }); await api('clave', { metodo: 'POST', datos: { antes: await estira($('#c-antes').value, s.sal, s.vueltas), ...await claveNueva(nu, s.vueltas) } }); $('#cam').close(); aviso('Contraseña cambiada. En los demás aparatos hay que entrar otra vez.', 5000); }
  catch (x) { di(x.message); } finally { b.disabled = false; }
};
$('#des').onclick = () => salta(pasado, futuro); $('#reh').onclick = () => salta(futuro, pasado); $('#publicar').onclick = publica;
function teclas(e) {
  if (!(e.ctrlKey || e.metaKey) || !C) return; const k = e.key.toLowerCase();
  if (k === 's') { e.preventDefault(); guarda().then(ok => ok && aviso('Borrador guardado. Para que salga en la web, publícalo.')); }
  else if (!/INPUT|TEXTAREA/.test(e.target.tagName) || e.target.type === 'range') { if (k === 'z' && !e.shiftKey) { e.preventDefault(); salta(pasado, futuro); } else if (k === 'y' || k === 'z') { e.preventDefault(); salta(futuro, pasado); } }
}
document.addEventListener('keydown', teclas); document.addEventListener('dragover', e => e.preventDefault()); document.addEventListener('drop', e => e.preventDefault());
addEventListener('online', () => { if (sucio) guarda(); else alDia(); });

/* ---- arrancar ---- */
async function taller() {
  if (!BASE) { const [b, i] = await Promise.all([fetch('../web/contenido.js').then(r => r.text()), fetch('imagenes.json').then(r => r.json()).catch(() => [])]); BASE = JSON.parse(b.slice(b.indexOf('{'), b.lastIndexOf('}') + 1)); deSerie = i; }
  const d = await api('datos'); let mio = null; try { mio = JSON.parse(deAqui('naviris.panel.pendiente') || 'null'); } catch { /* no vale */ }
  C = recibe(d); comun = JSON.stringify(C); mios = []; pasado = []; futuro = []; sucio = false; visto = Date.now();
  // Se quedó algo sin guardar en este aparato: se recupera, y si otro ha guardado después, se junta al guardar
  if (mio?.c) { C = completa(BASE, mio.c); if (JSON.stringify(C) === comun) guardaEn('naviris.panel.pendiente'); else { sucio = true; marca = mio.marca; comun = mio.comun || comun; mios = mio.mios || []; } }
  document.body.dataset.pantalla = 'taller'; hoja('medio'); panel(); estado(); await carga(movil.matches ? $('#lienzo').clientWidth : 1440); document.body.dataset.listo = 1; if (sucio) guarda();
}
(async () => {
  const m = /^#invitacion=([0-9a-f]{64})$/.exec(location.hash); if (m) { invitacion = m[1]; history.replaceState(null, '', location.pathname); }
  // La invitación, antes que la sesión: quien la abre viene a poner otra contraseña
  if (invitacion) try { const s = await api('estado', { metodo: 'POST', datos: { invitacion } }); if (s.invita) return puerta('estrenar'); } catch { /* se entra como siempre */ }
  if (sesion) try { return await taller(); } catch (e) { if (e.red) return puerta('cerrada', 'No hay conexión con el panel. Comprueba internet y recarga la página.'); if (e.estado !== 401) return document.body.dataset.pantalla === 'taller' ? aviso(e.message, 8000) : puerta('cerrada', e.message); }
  puerta('entrar');
})();
})();
