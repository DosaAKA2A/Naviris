/* ===== La VPN en la interfaz (2026-12-24) =====
   Se entra y se sale de ella como de un espacio más (vpn-espacio.js cuenta cómo), y lo que la
   distingue, elegido por Dosa: el interruptor del menú, el globo con un punto en el sitio del
   icono de Espacios, y el marco de la ventana en el color del tema. Vale para las dos ventanas;
   lo que solo hay dentro de la VPN está en renderer/tor.js.

   Las animaciones gastan muy poco: duran un instante, se repiten cada varios segundos, solo
   mueven transform y opacity, y van a 60 imágenes por segundo y no a las del monitor, que en uno
   de 180 Hz es la tercera parte del trabajo (a 24 se veían a tirones). Con la ventana tapada o
   «reducir movimiento», ninguna. La barra de arriba no se mueve (Dosa, 2026-12-24). */
const VPN_DIBUJO = { globo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.4"/><path d="M3.6 12h16.8M12 3.6c2.6 2.4 3.9 5.2 3.9 8.4s-1.3 6-3.9 8.4c-2.6-2.4-3.9-5.2-3.9-8.4s1.3-6 3.9-8.4z"/></svg>' };
const vpnQuieto = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const vpnAnima = (x, cuadros, ms, curva = 'cubic-bezier(.45,0,.25,1)') => (x && !vpnQuieto() ? x.animate(cuadros.map((c) => ({ easing: curva, ...c })), { duration: ms, easing: `steps(${Math.round(ms / 1000 * 60)})` }) : null);
function vpnLate(hace, cada, ya) { const toca = () => { if (!document.hidden) hace(); }; setTimeout(toca, ya); setInterval(toca, cada * 1000); }

/* ===== El menú: el interruptor ===== */
let vpnEstado = null;      // en la ventana de siempre: null apagada, o { pais, listo, delante }
let vpnAbriendo = false, vpnEspacios = [];   // vpnEspacios: dentro de la VPN, los espacios de la otra
const vpnFila = document.getElementById('vpn-fila'), vpnBoton = document.getElementById('vpn-sw');
const vpnPais = () => { const p = IS_TOR ? torEstado.pais : vpnEstado && vpnEstado.pais; return p ? torPais(p) : ''; };
function pintaVPN() {
  const si = IS_TOR || vpnAbriendo || !!vpnEstado;
  vpnFila.classList.toggle('si', si); vpnBoton.setAttribute('aria-checked', String(si));
  // Encendida, solo protege su espacio: que nadie crea que lo está también aquí.
  document.getElementById('vpn-sub').textContent = IS_TOR ? (vpnPais() ? 'Sales por ' + vpnPais() : 'Encendida') : vpnAbriendo ? 'Encendiendo…' : vpnEstado ? 'Encendida, solo en su espacio' : 'Navega desde otro país';
  if (!IS_TOR) { let p = els.sbEspacios.querySelector('.vpn-viva'); if (vpnEstado && !p) { p = document.createElement('i'); p.className = 'vpn-viva'; els.sbEspacios.append(p); } else if (!vpnEstado && p) p.remove(); }
  pintaEspacios();
}
function apagaVPN() { window.navirisApp.tor.apaga(); }
/* El instante en que una ventana le deja el sitio a la otra (vpn-espacio.js): las dos enseñan lo
   mismo, el marco con el color de la VPN y la hoja vacía, y el cambio no se nota. El marco coge el
   color desde que se pulsa, para que se vea que ya está en ello. */
let vpnSuave = null;
const vpnClase = (c, si) => { const l = document.documentElement.classList; l.add('vpn-suave'); clearTimeout(vpnSuave); vpnSuave = setTimeout(() => l.remove('vpn-suave'), 600); l.toggle(c, si); };
const vpnTinte = (si) => { if (!IS_TOR) vpnClase('vpn-tinte', si); };
function vpnPaso(si) { vpnTinte(si); vpnClase('vpn-paso', si); }
// Entrar (y encenderla si hace falta). Dentro de ella, el mismo atajo vuelve al espacio de antes.
async function abreVPN() {
  if (IS_TOR) { window.navirisApp.tor.vuelve(); return; }
  if (vpnAbriendo) return;
  vpnAbriendo = true; pintaVPN(); vpnTinte(true);
  const tarda = setTimeout(() => { if (!vpnEstado) toast('Encendiendo la VPN…'); }, 1200);   // casi siempre está antes, y el marco ya dice que va
  const cuenta = (id) => tabs.filter((t) => (t.espacio || null) === id).length;
  const r = await window.navirisApp.tor.abre({ tema: temaActual(), espacios: [{ id: null, nombre: 'General' }, ...espacios].map((e) => ({ id: e.id, nombre: e.nombre, bloqueado: !!e.bloqueado, n: cuenta(e.id) })) }).catch(() => ({ ok: false }));
  vpnAbriendo = false; clearTimeout(tarda); pintaVPN();
  if (r && r.ok) return;
  vpnTinte(false);
  const porque = { 'sin-red': 'No se pudo bajar lo que necesita la VPN. Revisa tu conexión.', 'no-es': 'Lo que se bajó para la VPN no es lo oficial, así que no se ha usado.', borrado: 'Tu antivirus ha quitado el programa de la VPN.', sistema: 'Por ahora la VPN solo está en Windows.' };
  toast(porque[r && r.motivo] || 'No se pudo encender la VPN');
}
window.navirisApp.tor.alAvanzar((v) => { if (vpnAbriendo) toast(`Preparando la VPN: ${Math.round(v * 100)} % (solo esta vez)`); });
vpnFila.querySelector('.vpn-aro').insertAdjacentHTML('afterbegin', VPN_DIBUJO.globo);
vpnLate(() => { if (!els.menuPop.classList.contains('hidden')) vpnAnima(vpnFila.querySelector('.vpn-aro i'), [{ transform: 'scale(1)', opacity: .9 }, { transform: 'scale(1.5)', opacity: 0 }], 1300, 'cubic-bezier(.2,.7,.2,1)'); }, 4, 4000);

/* ===== La lista de Espacios ===== */
function vpnFilaEspacio({ nombre, dato, activo = false, icono = '', alPulsar }) {
  const x = document.createElement('div'); x.className = 'ep-fila' + (activo ? ' activo' : ''); x.tabIndex = 0; x.setAttribute('role', 'button');
  x.innerHTML = icono + '<span class="ep-n"></span><span class="ep-c"></span>'; x.children[icono ? 1 : 0].textContent = nombre; x.lastChild.textContent = dato;
  x.addEventListener('click', alPulsar); x.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alPulsar(); } });
  return x;
}
const VPN_GLOBO = `<span class="ep-vpn">${VPN_DIBUJO.globo}</span>`;
// En la ventana de siempre, la última fila de la lista (espacios.js).
const vpnEnEspacios = () => vpnFilaEspacio({ nombre: 'VPN', icono: VPN_GLOBO, dato: vpnEstado ? vpnPais() || 'Encendida' : 'Apagada', alPulsar: () => { alternaEspacios(); abreVPN(); } });
// Dentro de la VPN, los espacios de la otra: elegir uno es volver a ella.
function pintaEspaciosVPN() {
  const a = (id) => () => { alternaEspacios(); window.navirisApp.tor.vuelve(id); }, tit = document.createElement('div'), fin = document.createElement('button');
  tit.className = 'ep-tit'; tit.textContent = 'Espacios'; fin.className = 'ep-nuevo'; fin.type = 'button'; fin.textContent = 'Apagar la VPN'; fin.addEventListener('click', () => { alternaEspacios(); apagaVPN(); });
  els.espPop.replaceChildren(tit, ...(vpnEspacios.length ? vpnEspacios : [{ id: null, nombre: 'General', n: 0 }]).map((e) => vpnFilaEspacio({ nombre: e.nombre, dato: e.n, icono: e.bloqueado ? `<span class="ep-candado">${window.icon('lock-closed')}</span>` : '', alPulsar: a(e.id) })),
    vpnFilaEspacio({ nombre: 'VPN', icono: VPN_GLOBO, dato: vpnPais() || 'Encendida', activo: true, alPulsar: alternaEspacios }), fin);
}

/* ===== El icono, dentro de la VPN ===== */
function montaVPN() {
  const cuadros = els.sbEspacios.innerHTML;
  els.sbEspacios.innerHTML = `<span class="vpn-ico">${VPN_DIBUJO.globo}<i></i></span>`; els.sbEspacios.title = 'Espacios: ahora estás en la VPN';
  // El punto da una vuelta al globo y se queda donde estaba.
  const ico = els.sbEspacios.firstChild, gira = () => vpnAnima(ico.lastChild, [{ transform: 'rotate(38deg)' }, { transform: 'rotate(398deg)' }], 1900);
  vpnLate(gira, 12, 3000);
  // Al entrar, los cuatro cuadrados de siempre se convierten en el globo.
  return () => {
    if (vpnQuieto()) return;
    const q = document.createElement('span'); q.className = 'vpn-antes'; q.innerHTML = cuadros; els.sbEspacios.append(q);
    q.animate([{ transform: 'none', opacity: 1 }, { transform: 'rotate(90deg) scale(.45)', opacity: 0 }], { duration: 300, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'forwards' }).finished.finally(() => q.remove());
    ico.animate([{ transform: 'rotate(-90deg) scale(.4)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, delay: 130, easing: 'cubic-bezier(.3,1.35,.5,1)', fill: 'backwards' });
    setTimeout(gira, 700);
  };
}
let vpnEntra = () => {};
// El tema es uno solo: cambiarlo en la VPN lo cambia en los demás espacios, y al revés al entrar.
async function vpnTema(t) {
  if (!TEMAS.includes(t) || t === temaActual()) return;
  aplicaTema(t); els.optLight.checked = esTemaClaro(t); settings = await window.navirisApp.setSettings({ lightMode: esTemaClaro(t) });
}
/* Al irse a otro espacio, lo que suene en este se para, como en los demás (que se duermen): un
   sonido de una pestaña que no se ve no hay quien lo encuentre. */
function vpnCalla(si) {
  for (const t of tabs) {
    const w = t.webview; if (!w) continue;
    try {
      if (si && t.audible) { t.vpnCallada = true; w.setAudioMuted(true); w.executeJavaScript("document.querySelectorAll('video,audio').forEach((m) => m.pause())").catch(() => {}); }
      else if (!si && t.vpnCallada) { t.vpnCallada = false; w.setAudioMuted(!!t.muted); }
    } catch { /* aún no se ha montado */ }
  }
}
window.navirisApp.tor.alVPN((que, x) => {
  if (que === 'estado' && !IS_TOR) { vpnEstado = x; pintaVPN(); }
  else if (que === 'a-espacio') cambiaEspacio(x && espacioPorId(x) ? x : null);
  else if (que === 'caida') toast('La VPN se ha cerrado: estás navegando sin ella');
  else if (que === 'paso') vpnPaso(x);
  else if (que === 'tema') vpnTema(x);
  else if (que === 'entra') { document.documentElement.classList.add('vpn-paso'); vpnTema(x.tema); vpnEspacios = x.espacios || []; pintaEspacios(); }
  else if (que === 'escondida') vpnCalla(true);
  else if (que === 'visible') { vpnPaso(false); vpnCalla(false); vpnEntra(); }
});
if (!IS_TOR) window.navirisApp.tor.vpnEstado().then((x) => { vpnEstado = x; pintaVPN(); }).catch(() => {});
