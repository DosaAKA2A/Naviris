/* Claves y tarjetas guardadas, ofrecidas en el propio campo de la página. */

/* ============ Menú del campo (Dosa, 2026-12-20: «como Chrome u Opera») ============
   Al entrar en un campo de usuario, contraseña o tarjeta sale debajo la lista de
   lo guardado para ese sitio. Antes se ofrecía UNA vez por página y solo lo
   primero, en una barra arriba; si la pestaña no estaba delante, nunca.
   - La página avisa de DÓNDE está el campo (webview-preload.js) o, en los marcos
     de pago de otro sitio, lo avisa main (marcos-pago.js). Nunca recibe la lista.
   - Con el ratón o con las flechas e Intro. Esc, escribir o salir lo cierran.
   - Contraseñas y tarjetas piden Windows Hello antes de escribirse. */
const rellenoPop = document.createElement('div');
rellenoPop.id = 'relleno-pop'; rellenoPop.className = 'hidden'; rellenoPop.setAttribute('role', 'listbox');
document.body.appendChild(rellenoPop);
let relleno = null;   // { wv, marco, ops, i }
let rellenoPide = 0;  // descarta una lista que llega cuando el campo ya se dejó

function cierraRelleno() {
  rellenoPide++;
  if (!relleno) return;
  const { wv, marco } = relleno; relleno = null;
  rellenoPop.classList.add('hidden');
  if (!marco) { try { wv.send('naviris-campo-lista', null); } catch { /* ya cerrado */ } }
}
const seVe = (wv) => { const t = tabs.find((x) => x.webview === wv); return !!t && (t.id === activeId || t.id === divId); };
// Una página sin cifrar la puede leer cualquiera de la red: ahí no se ofrecen tarjetas (como Chrome), salvo en el propio equipo.
const paginaSegura = (u) => { try { const x = new URL(u); return x.protocol === 'https:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(x.hostname); } catch { return false; } };

async function abreRelleno(wv, d, marco = null) {
  const pide = ++rellenoPide;
  if (!seVe(wv)) return;
  const url = marco ? d.url : wv.getURL(), host = hostOf(url);
  if (!host) return;
  let ops = [];
  if (d.tipo === 'tarjeta') {
    if (!paginaSegura(url)) return;
    ops = (await window.navirisApp.cardsList()).map((c) => ({
      icono: 'credit-card', titulo: `${c.apodo || c.brand} •••• ${c.last4}`, sub: [`${String(c.expMonth).padStart(2, '0')}/${String(c.expYear).slice(-2)}`, c.holder].filter(Boolean).join(' · '),
      usa: () => (marco ? rellenaMarco(wv, marco, c) : doFillCard(wv, c, host))
    }));
  } else if (d.tipo === 'direccion') {
    // La principal primero; un clic rellena todo el formulario (o su sección).
    const dirs = (await window.navirisApp.dirsList()).sort((a, b) => (b.principal ? 1 : 0) - (a.principal ? 1 : 0));
    ops = dirs.map((x) => ({
      icono: 'home', titulo: x.etiqueta || 'Dirección',
      sub: [[x.nombre, x.apellidos].filter(Boolean).join(' '), [x.direccion, x.ciudad].filter(Boolean).join(', ')].filter(Boolean).join(' · '),
      usa: () => { if (!sigueEnSitio(wv, host)) { toast('La página cambió; vuelve a intentarlo'); return; } try { wv.send('naviris-fill-dir', x, host); } catch { toast('No se pudo rellenar'); } }
    }));
  } else {
    const esquema = esquemaDe(url);
    ops = (await window.navirisApp.pwForHost(host, esquema)).map((c) => ({
      icono: 'key', titulo: c.username || 'Sin usuario', sub: d.soloUsuario ? c.site : '••••••••', fav: 'https://' + c.site,
      // En un acceso de dos pasos aquí solo va el usuario: no hay nada secreto que verificar.
      usa: () => (d.soloUsuario ? ponUsuario(wv, c, host) : doFillPw(wv, c, host, esquema))
    }));
  }
  if (pide !== rellenoPide || !ops.length || !seVe(wv)) return;
  const GESTIONA = { tarjeta: ['credit-card', 'Gestionar tarjetas'], direccion: ['home', 'Gestionar direcciones'], clave: ['key', 'Gestionar contraseñas'] }[d.tipo] || ['key', 'Gestionar contraseñas'];
  const gestiona = { icono: GESTIONA[0], titulo: GESTIONA[1], pie: true, usa: () => { if (els.pwPanel.classList.contains('hidden')) togglePwPanel(true); switchPwTab(d.tipo === 'tarjeta' ? 'cards' : d.tipo === 'direccion' ? 'dirs' : 'pw'); } };
  relleno = { wv, marco, ops: [...ops, gestiona], i: -1 };
  rellenoPop.innerHTML = '';
  rellenoPop.setAttribute('aria-label', d.tipo === 'tarjeta' ? 'Tarjetas guardadas' : d.tipo === 'direccion' ? 'Direcciones guardadas' : 'Contraseñas guardadas');
  relleno.ops.forEach((o, i) => {
    const b = document.createElement('div'); b.className = 'rel-op' + (o.pie ? ' rel-pie' : ''); b.setAttribute('role', 'option');
    const ic = document.createElement('span'); ic.className = 'rel-ic'; ic.innerHTML = window.icon(o.icono); if (o.fav) ponFavicon(ic, o.fav);
    const tx = document.createElement('span'); tx.className = 'rel-tx';
    tx.innerHTML = `<span class="rel-t">${escapeHtml(o.titulo)}</span>` + (o.sub ? `<span class="rel-s">${escapeHtml(o.sub)}</span>` : '');
    b.append(ic, tx);
    // Al apretar y sin quitarle el foco al campo: al soltar, la página ya habría avisado de que se salió.
    b.addEventListener('mousedown', (e) => { e.preventDefault(); if (e.button === 0) eligeRelleno(i); });
    b.addEventListener('mousemove', () => marcaRelleno(i));
    rellenoPop.appendChild(b);
  });
  // Bajo el campo; si no cabe, encima. La página mide en sus píxeles: se pasan a los de la ventana (zoom).
  const r = wv.getBoundingClientRect(), k = d.ancho ? r.width / d.ancho : 1;
  rellenoPop.classList.remove('hidden');
  rellenoPop.style.width = Math.round(Math.max(236, Math.min(d.w * k, 380))) + 'px';
  const alto = rellenoPop.offsetHeight, arriba = r.top + d.y * k, abajo = arriba + d.h * k;
  rellenoPop.style.left = Math.round(Math.max(8, Math.min(r.left + d.x * k, innerWidth - rellenoPop.offsetWidth - 8))) + 'px';
  rellenoPop.style.top = Math.round(abajo + 4 + alto <= innerHeight - 8 ? abajo + 4 : Math.max(8, arriba - alto - 4)) + 'px';
  if (!marco) { try { wv.send('naviris-campo-lista', { marcada: false }); } catch { /* ya cerrado */ } }
}
function marcaRelleno(i) {
  if (!relleno || relleno.i === i) return;
  relleno.i = i;
  [...rellenoPop.children].forEach((n, j) => { n.classList.toggle('on', j === i); n.setAttribute('aria-selected', String(j === i)); if (j === i) n.scrollIntoView({ block: 'nearest' }); });
  if (!relleno.marco) { try { relleno.wv.send('naviris-campo-lista', { marcada: i >= 0 }); } catch { /* ya cerrado */ } }
}
function eligeRelleno(i) { const o = relleno && relleno.ops[i]; cierraRelleno(); if (o) o.usa(); }
function teclaRelleno(k) {
  if (!relleno) return;
  const n = relleno.ops.length;
  if (k === 'ArrowDown') marcaRelleno((relleno.i + 1) % n);
  else if (k === 'ArrowUp') marcaRelleno((relleno.i <= 0 ? n : relleno.i) - 1);
  else if (k === 'Enter' && relleno.i >= 0) eligeRelleno(relleno.i);
  else if (k === 'Escape') cierraRelleno();
}
window.addEventListener('mousedown', (e) => { if (relleno && !rellenoPop.contains(e.target)) cierraRelleno(); }, true);
window.addEventListener('resize', cierraRelleno);

function ponUsuario(wv, cred, host) {
  if (!sigueEnSitio(wv, host)) { toast('La página cambió; vuelve a intentarlo'); return; }
  try { wv.send('naviris-fill', { username: cred.username, soloHttps: cred.esquema === 'https' }, host); } catch { toast('No se pudo rellenar'); }
}
async function rellenaMarco(wv, marco, card) {
  const r = await window.navirisApp.cardsFillMarco(card.id, marco);
  // El marco de pago es de otro sitio; la facturación está en la página.
  if (r.ok && r.direccion) { try { wv.send('naviris-fill-billing', r.direccion, hostOf(wv.getURL())); } catch { /* ya cerrada */ } }
  toast(r.ok ? 'Tarjeta rellenada (falta el CVC)' : r.error === 'verificacion cancelada' ? 'Verificación cancelada' : 'No se pudo rellenar');
}

/* Una tarjeta escrita a mano que aún no está guardada: se pregunta, como Chrome.
   El número no se guarda hasta decir que sí, y el CVC ni se lee. */
const tarjetasPreguntadas = new Set();
async function ofreceGuardarTarjeta(wv, t) {
  if (IS_PRIVATE || !seVe(wv) || !t || !/^\d{12,19}$/.test(t.number || '')) return;
  const last4 = t.number.slice(-4), clave = last4 + t.expMonth + t.expYear;
  if (tarjetasPreguntadas.has(clave)) return;
  const ya = (await window.navirisApp.cardsList()).find((c) => c.last4 === last4);
  if (ya && ya.expMonth === t.expMonth && ya.expYear === t.expYear) return;
  tarjetasPreguntadas.add(clave);
  showPwBar(`¿${ya ? 'Actualizar' : 'Guardar'} la tarjeta <b>•••• ${escapeHtml(last4)}</b> en Naviris? El CVC no se guarda.`, ya ? 'Actualizar' : 'Guardar', async () => {
    const r = await window.navirisApp.cardsAdd(t);
    toast(r.ok ? (r.updated ? 'Tarjeta actualizada' : 'Tarjeta guardada y cifrada') : (r.error || 'No se pudo guardar'));
  });
}
window.navirisApp.onMarcoPago((que, d) => {
  const t = pestanaDeWebContents(d.wc); if (!t) return;
  if (que === 'campo') abreRelleno(t.webview, d, d.marco);
  else if (que === 'nueva') ofreceGuardarTarjeta(t.webview, d.tarjeta);
  else if (relleno && relleno.marco === d.marco) cierraRelleno();
});
