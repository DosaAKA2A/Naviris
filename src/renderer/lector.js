/* Modo lectura: el botón de la barra, la vista limpia del artículo y leerlo en voz alta. */

/* Lo que llega de la página son datos y pasan por sanea() antes de pintarse
   (src/lector.js explica por qué). El artículo vive en su pestaña (tab.lector)
   y se cierra solo en cuanto esa pestaña va a otra dirección. */
const lec = Object.fromEntries(['boton:url-lector', 'caja:lector', 'cerrar:lec-cerrar', 'leer:lec-leer', 'leerTx:lec-leer-tx', 'parar:lec-parar', 'ajustes:lec-ajustes', 'pop:lec-pop', 'menos:lec-menos', 'mas:lec-mas', 'tam:lec-tam',
  'voces:lec-voces', 'ritmo:lec-ritmo', 'scroll:lec-scroll', 'hoja:lec-hoja', 'sitio:lec-sitio', 'tit:lec-tit', 'datos:lec-datos', 'cuerpo:lec-cuerpo'].map((x) => { const [k, id] = x.split(':'); return [k, document.getElementById(id)]; }));
const LETRAS_LECTOR = [15, 17, 19, 21, 24, 28, 32], ANCHOS_LECTOR = { estrecho: 34, medio: 42, amplio: 56 };   // ancho en letras (em)
// Sin tocar nada, el color acompaña al tema de Naviris.
const gustosLector = { letra: 19, ancho: 'medio', tema: '', voces: {}, ritmo: 1, ...store.get('naviris.lector', {}) };
let lectorDe = null;   // la pestaña que se ve ahora en modo lectura

/* ===== El botón ===== */
// Se mira cuando la página termina de cargar; las webs que cambian de artículo sin recargar, al cambiar la dirección.
function vigilaLector(tab, wv) {
  const mira = (espera) => { clearTimeout(tab.miraLector); tab.miraLector = setTimeout(() => compruebaArticulo(tab, wv), espera); };
  const cambia = (e) => {
    if (e.isMainFrame === false || tab.asleep) return;
    const url = String(e.url || '').split('#')[0];
    if (tab.lector && (tab.lector.url !== url || e.type === 'did-navigate')) { tab.lector = null; if (tab === lectorDe) pintaLector(); }
    if (tab.articuloUrl !== url) { tab.articulo = false; tab.articuloUrl = url; pintaBotonLector(); }
    mira(e.type === 'did-navigate' ? 1500 : 900);
  };
  wv.addEventListener('did-navigate', cambia);
  wv.addEventListener('did-navigate-in-page', cambia);
  wv.addEventListener('did-stop-loading', () => mira(250));
}
async function compruebaArticulo(tab, wv) {
  // Solo en la que se está viendo: en las demás se mira al entrar en ellas.
  if (tab.id !== activeId || tab.webview !== wv || tab.asleep || tab.fallo || !/^https?:/i.test(tab.url)) return;
  const url = tab.articuloUrl; let si = false;
  try { si = await window.navirisApp.lectorMira(wv.getWebContentsId()); } catch { /* aún sin montar */ }
  if (tab.articuloUrl !== url) return;
  tab.articulo = si === true; pintaBotonLector();
}
function pintaBotonLector() {
  const t = activeTab(), abierto = !!(t && t.lector);
  lec.boton.classList.toggle('hidden', !(t && t.kind === 'web' && !t.fallo && (t.articulo || abierto)));
  lec.boton.classList.toggle('puesto', abierto);
  lec.boton.setAttribute('aria-pressed', String(abierto));
  lec.boton.title = (abierto ? 'Salir del modo lectura' : 'Modo lectura') + ' (F9)';
}
lec.boton.addEventListener('click', (e) => { e.stopPropagation(); alternaLector(); });

/* ===== Abrir y cerrar ===== */
async function alternaLector() {
  const tab = activeTab();
  if (tab && tab.lector) { popLector(false); cierraLector(); return; }
  if (!tab || tab.kind !== 'web' || !tab.webview || tab.asleep || !/^https?:/i.test(tab.url)) { toast('Abre un artículo para leerlo aquí'); return; }
  const url = String(tab.url).split('#')[0];
  let datos = null;
  try { datos = window.naviLector.sanea(await window.navirisApp.lectorExtrae(tab.webview.getWebContentsId()), url); } catch { /* la página no contestó */ }
  if (String(tab.url).split('#')[0] !== url) return;   // se fue a otra mientras tanto
  if (!datos) { toast('Aquí no hay un artículo que leer'); return; }
  tab.lector = { url, datos, arriba: 0 };
  if (tab.id === activeId) { cerrarBuscar(); pintaLector(); lec.scroll.focus({ preventScroll: true }); }
}
// true si había algo que cerrar (Esc).
function cierraLector() {
  if (!lec.pop.classList.contains('hidden')) { popLector(false); return true; }
  const tab = lectorDe; if (!tab) return false;
  tab.lector = null; pintaLector();
  try { tab.webview?.focus(); } catch { /* nada */ }
  return true;
}
lec.cerrar.addEventListener('click', () => { popLector(false); cierraLector(); });

// Lo que toca enseñar según la pestaña activa (lo llama activateTab).
function pintaLector() {
  const tab = activeTab(), l = tab && tab.kind === 'web' ? tab.lector : null;
  pintaBotonLector();
  if (tab && tab.kind === 'web' && !l && !tab.articulo && tab.webview) compruebaArticulo(tab, tab.webview);
  if (l && lectorDe === tab && lec.scroll.lector === l) return;
  if (lectorDe && lectorDe.lector) lectorDe.lector.arriba = lec.scroll.scrollTop;   // por dónde iba, para cuando vuelva
  callaLector(); popLector(false);
  lectorDe = l ? tab : null; lec.scroll.lector = l;
  lec.caja.classList.toggle('hidden', !l);
  if (!l) { lec.cuerpo.replaceChildren(); return; }
  const d = l.datos, min = window.naviLector.minutos(d.palabras);
  lec.hoja.lang = d.idioma; lec.hoja.dir = d.rtl ? 'rtl' : 'auto';
  lec.sitio.textContent = d.sitio || hostOf(l.url);
  lec.tit.textContent = d.titulo;
  lec.datos.textContent = [d.autor, d.fecha && new Date(d.fecha).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }), min + (min === 1 ? ' minuto' : ' minutos') + ' de lectura'].filter(Boolean).join(' · ');
  lec.cuerpo.replaceChildren(...window.naviLector.construye(document, d, { alEnlace: abreDesdeLector }));
  traeImagenes(tab, l);
  aplicaGustos();
  lec.scroll.scrollTop = l.arriba;
}
function abreDesdeLector(url, e) {
  e.preventDefault();
  if (e.button === 1 || e.ctrlKey) { createTab(url, false, null, activeId); return; }
  navigateActive(url);
}
// Las imágenes, según se acercan a la vista. La que no se deja, desaparece.
function traeImagenes(tab, l) {
  const ojo = new IntersectionObserver((vistas) => {
    for (const v of vistas) {
      if (!v.isIntersecting) continue;
      ojo.unobserve(v.target);
      const im = v.target.querySelector('img'), quita = () => v.target.remove();
      let id; try { id = tab.webview.getWebContentsId(); } catch { quita(); continue; }
      window.navirisApp.lectorImagen(id, im.dataset.de).then((datos) => {
        if (tab.lector !== l) return;
        if (!/^data:image\//.test(datos || '')) { quita(); return; }
        im.addEventListener('error', quita, { once: true }); im.src = datos; im.classList.add('lista');
      }, quita);
    }
  }, { root: lec.scroll, rootMargin: '800px 0px' });
  for (const f of lec.cuerpo.querySelectorAll('figure')) ojo.observe(f);
}

/* ===== Letra, ancho y color ===== */
const temaLector = () => gustosLector.tema || (esTemaClaro(temaActual()) ? 'claro' : 'oscuro');
function aplicaGustos() {
  lec.caja.style.setProperty('--lec-letra', gustosLector.letra + 'px');
  lec.caja.style.setProperty('--lec-ancho', ANCHOS_LECTOR[gustosLector.ancho] + 'em');
  lec.caja.dataset.tema = temaLector();
  lec.tam.textContent = gustosLector.letra;
  lec.menos.disabled = gustosLector.letra <= LETRAS_LECTOR[0]; lec.mas.disabled = gustosLector.letra >= LETRAS_LECTOR[LETRAS_LECTOR.length - 1];
  lec.ritmo.value = String(gustosLector.ritmo);
  for (const seg of lec.pop.querySelectorAll('.lec-seg')) {
    const v = seg.dataset.que === 'tema' ? temaLector() : gustosLector.ancho;
    for (const b of seg.children) { b.setAttribute('aria-checked', String(b.dataset.v === v)); b.tabIndex = b.dataset.v === v ? 0 : -1; }
  }
}
function guardaGustos() { store.set('naviris.lector', gustosLector); aplicaGustos(); }
// Ctrl+'+' y Ctrl+'-' también valen aquí. Devuelve si le tocaba a esta vista.
function letraLector(paso) {
  if (!lectorDe) return false;
  const i = LETRAS_LECTOR.indexOf(gustosLector.letra);
  gustosLector.letra = !paso ? 19 : LETRAS_LECTOR[Math.max(0, Math.min(LETRAS_LECTOR.length - 1, (i === -1 ? 2 : i) + Math.sign(paso)))];
  guardaGustos();
  return true;
}
lec.menos.addEventListener('click', () => letraLector(-1));
lec.mas.addEventListener('click', () => letraLector(1));
for (const seg of lec.pop.querySelectorAll('.lec-seg')) {
  const elige = (b) => { gustosLector[seg.dataset.que] = b.dataset.v; guardaGustos(); };
  seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) elige(b); });
  seg.addEventListener('keydown', (e) => {
    const paso = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!paso) return;
    e.preventDefault(); const bs = [...seg.children], b = bs[(bs.indexOf(e.target) + paso + bs.length) % bs.length]; elige(b); b.focus();
  });
}
function popLector(abre) {
  lec.pop.classList.toggle('hidden', !abre);
  lec.ajustes.setAttribute('aria-expanded', String(!!abre));
  if (abre) { pintaVoces(); aplicaGustos(); }
}
lec.ajustes.addEventListener('click', () => popLector(lec.pop.classList.contains('hidden')));
lec.caja.addEventListener('mousedown', (e) => { if (!lec.pop.contains(e.target) && !lec.ajustes.contains(e.target)) popLector(false); });

/* ===== Leer en voz alta =====
   Con las voces de Windows (speechSynthesis): sin internet y sin mandar el texto
   a nadie. Se lee frase a frase y se marca el párrafo por el que va. */
let vozLector = null;   // { cola: [{ el, texto }], i, pausa }
const idiomaLector = () => ((lectorDe && lectorDe.lector && lectorDe.lector.datos.idioma) || navigator.language || 'es').toLowerCase();
function vocesLector() {
  // Solo las del equipo: una voz de internet mandaría el texto fuera.
  const corto = idiomaLector().split('-')[0], todas = speechSynthesis.getVoices().filter((v) => v.localService !== false);
  const suyas = todas.filter((v) => v.lang.toLowerCase().replace('_', '-').split('-')[0] === corto);
  return suyas.length ? suyas : todas;
}
const vozElegida = () => { const v = vocesLector(), n = gustosLector.voces[idiomaLector().split('-')[0]]; return v.find((x) => x.name === n) || v.find((x) => x.lang.toLowerCase() === idiomaLector()) || v[0] || null; };
function pintaVoces() {
  const v = vocesLector(), e = vozElegida();
  lec.voces.replaceChildren(...(v.length ? v.map((x) => new Option(x.name.replace(/^Microsoft /, '').replace(/ - .*$/, ''), x.name, false, x === e)) : [new Option('Sin voces en Windows', '')]));
  lec.voces.disabled = !v.length;
}
speechSynthesis.addEventListener('voiceschanged', () => { if (!lec.pop.classList.contains('hidden')) pintaVoces(); });
lec.voces.addEventListener('change', () => { gustosLector.voces[idiomaLector().split('-')[0]] = lec.voces.value; guardaGustos(); reanudaVoz(); });
lec.ritmo.addEventListener('change', () => { gustosLector.ritmo = Number(lec.ritmo.value) || 1; guardaGustos(); reanudaVoz(); });

function pintaVozLector() {
  const v = vozLector;
  lec.parar.classList.toggle('hidden', !v);
  lec.leerTx.textContent = !v ? 'Leer en voz alta' : v.pausa ? 'Seguir' : 'Pausar';
  lec.leer.querySelector('.lec-ic').innerHTML = window.icon(!v ? 'speaker-wave' : v.pausa ? 'play' : 'pause');
}
function marcaLeido(el) {
  const antes = lec.cuerpo.querySelector('.leyendo');
  if (antes === el) return;
  antes?.classList.remove('leyendo'); if (!el) return;
  el.classList.add('leyendo');
  const r = el.getBoundingClientRect(), c = lec.scroll.getBoundingClientRect();
  if (r.top < c.top + 20 || r.bottom > c.bottom - 40) el.scrollIntoView({ block: r.height > c.height * .6 ? 'start' : 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function diceSiguiente() {
  const v = vozLector; if (!v || v.pausa) return;
  const f = v.cola[v.i]; if (!f) { callaLector(); return; }
  const u = new SpeechSynthesisUtterance(f.texto), voz = vozElegida();
  if (voz) { u.voice = voz; u.lang = voz.lang; }
  u.rate = gustosLector.ritmo;
  // Cancelar también avisa por aquí: solo cuenta la frase que está sonando.
  const turno = v.turno = {};
  u.onend = () => { if (vozLector === v && v.turno === turno) { v.i++; diceSiguiente(); } };
  u.onerror = (e) => { if (vozLector !== v || v.turno !== turno || /interrupted|canceled/.test(e.error)) return; callaLector(); toast('No se pudo leer en voz alta'); };
  v.dicho = u;   // sin guardarla, Chromium puede perder el aviso de que ha terminado
  marcaLeido(f.el);
  speechSynthesis.speak(u);
}
function cortaVoz() { if (vozLector) vozLector.turno = null; speechSynthesis.cancel(); }
function reanudaVoz() { if (!vozLector || vozLector.pausa) return; cortaVoz(); diceSiguiente(); }
function callaLector() { if (!vozLector) return; cortaVoz(); vozLector = null; marcaLeido(null); pintaVozLector(); }
lec.leer.addEventListener('click', () => {
  if (!lectorDe) return;
  if (vozLector) { vozLector.pausa = !vozLector.pausa; if (vozLector.pausa) cortaVoz(); else diceSiguiente(); pintaVozLector(); return; }
  if (!vocesLector().length) { toast('Windows no tiene ninguna voz instalada'); return; }
  const { frases, textoDeBloque } = window.naviLector, d = lectorDe.lector.datos, cola = [];
  // Se empieza por lo que se está viendo; desde arriba del todo, también el título.
  const alto = lec.scroll.getBoundingClientRect().top + 10, delPrincipio = lec.scroll.scrollTop < 200;
  if (delPrincipio) for (const t of frases(d.titulo)) cola.push({ el: null, texto: t });
  // Cada bloque con su elemento, por orden. Las imágenes no cuentan: la que no cargó ya no está.
  const els2 = [...lec.cuerpo.children].filter((el) => el.tagName !== 'FIGURE');
  d.bloques.filter((b) => b.t !== 'img').forEach((b, i) => {
    if (!els2[i] || !delPrincipio && els2[i].getBoundingClientRect().bottom < alto) return;
    for (const t of frases(textoDeBloque(b))) cola.push({ el: els2[i], texto: t });
  });
  if (!cola.length) return;
  vozLector = { cola, i: 0, pausa: false, turno: null };
  pintaVozLector(); diceSiguiente();
});
lec.parar.addEventListener('click', callaLector);
window.addEventListener('pagehide', () => speechSynthesis.cancel());
aplicaGustos();
