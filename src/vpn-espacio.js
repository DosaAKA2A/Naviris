/* ===== LA VPN, UN ESPACIO MÁS (2026-12-24) =====
   Dosa: que se abra como un espacio de trabajo de la misma ventana, para que nadie crea
   que tiene dos navegadores. Por seguridad SÍ son dos procesos (tor/modo.js cuenta por
   qué): la ventana de siempre y la de la VPN se turnan el mismo sitio de la pantalla. Al
   entrar, la de la VPN se pone encima con el mismo tamaño y la otra se esconde debajo; al
   volver, al revés. Nunca se ven las dos.

   QUE NO PAREZCA QUE NAVIRIS SE CIERRA (Dosa, 2026-12-24). Windows anima cada ventana que
   aparece o desaparece, y eso es lo que se veía. Así que ninguna aparece ni desaparece a la
   vista: la que entra se abre DEBAJO de la otra, que mientras tanto va por encima de todas, y
   cuando ya está quieta y pintada se intercambian, que no lleva animación. La que se va se
   esconde ya tapada. Y para que el intercambio no se note, en ese instante las dos enseñan lo
   mismo: el marco con el color de la VPN y la hoja vacía ('vpn:paso', renderer/vpn.js). No se
   pinta lejos y luego se trae: con pantallas de escalas distintas, al llegar se redibujaba
   entera. Ni se usa la transparencia de la ventana, que ya no se le quita nunca.

   Se hablan por el canal con el que nace el proceso (stdio 'ipc'): no abre puertos ni
   tuberías con nombre, y si este Naviris se cierra o se cae, el canal se corta y la VPN se
   apaga sola. Lo que cuenta por él es dónde ponerse, el tema, los nombres de los espacios
   y el país; nunca qué se visita, salvo la dirección que la persona pide abrir fuera.

   Lado de la VPN: tor/espacio.js. Sin Electron: se prueba en test/vpn-espacio.test.js. */
'use strict';
const ABRE = 260;   // lo que tarda Windows en acabar de abrir una ventana
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
// A veces, al pasar a una pantalla con otra escala, Windows no da el tamaño a la primera.
const igual = (a, b) => ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) < 2);
const pon = (w, c) => { for (let i = 0; i < 2 && !igual(w.getBounds(), c); i++) w.setBounds(c); };
const vale = (c) => !!c && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(c[k])) && c.width > 200 && c.height > 200;

// Abre `w` en `caja` por debajo de la otra, y no vuelve hasta que está quieta y pintada.
async function debajo(w, caja, maxima, pinta) {
  const c = vale(caja) ? caja : w.getNormalBounds(), t = Date.now();
  if (w.isMaximized() && !(maxima && igual(w.getNormalBounds(), c))) w.unmaximize();   // o estaba maximizada en otra pantalla
  if (!w.isMaximized()) pon(w, c);
  if (maxima) w.maximize(); else { if (!w.isVisible()) w.showInactive(); pon(w, c); }
  await pinta(w); await espera(Math.max(0, ABRE - (Date.now() - t)));
}
function suelta(w) { if (w.isDestroyed()) return; w.setAlwaysOnTop(false); w.focus(); w.webContents.focus(); }

/* `lanza(datos, avance)` → promesa con el proceso (tor/lanza.js). `avisa(canal, dato)`: a todas las
   ventanas. `pinta(win)`: cuando su interfaz ha pintado. `abre(url, win)`, `ventana(privada)`. */
function creaVPN({ lanza, avisa, pinta, abre, ventana, mata = (pid) => process.kill(pid), registra = console.warn }) {
  let hijo = null, casa = null, delante = false, estado = null, apagando = false, limpiando = null;
  const viva = (w) => !!w && !w.isDestroyed();
  const di = (m) => { try { if (hijo && hijo.connected) hijo.send(m); } catch (e) { registra('[Naviris] VPN:', e.message); } };
  const cuenta = () => avisa('vpn:estado', hijo ? { ...(estado || {}), delante } : null);
  const paso = (w, si) => { if (viva(w)) w.webContents.send('vpn:paso', si); };
  // De uno en uno: entrar y salir muy seguido (dos veces el atajo) escondía las dos ventanas.
  let turno = Promise.resolve();
  const enTurno = (f) => { const r = turno.then(f); turno = r.catch(() => {}); return r; };

  // Pedirle algo a la VPN y esperar a que diga que ya está: { que } → contesta { que: responde }.
  const pendientes = new Map();
  const pide = (que, responde, datos = {}, ms = 700) => new Promise((bien, mal) => {
    if (!hijo) return mal(new Error('se cerró'));
    const fin = (f, x) => { clearTimeout(reloj); pendientes.delete(responde); f(x); }, reloj = setTimeout(() => fin(mal, new Error('no contesta a ' + que)), ms);
    pendientes.set(responde, { bien: (m) => fin(bien, m), mal: (e) => fin(mal, e) }); di({ que, ...datos });
  });
  const quiza = (p) => p.catch((e) => { if (hijo) registra('[Naviris] VPN:', e.message); });   // lo que, si falla, no impide seguir

  // `espacio`: su id, null para General, o nada para dejar el que estaba.
  async function _vuelve({ espacio } = {}) {
    if (!delante) return false;
    delante = false;
    const w = casa;
    if (!viva(w)) { await quiza(pide('esconde', 'escondida')); ventana(false); cuenta(); return true; }
    if (espacio !== undefined) w.webContents.send('vpn:a-espacio', espacio);
    const donde = await quiza(pide('tapa', 'tapada')) || { maxima: w.isMaximized() };   // la de siempre sale donde esté ahora la VPN
    await debajo(w, donde.caja, donde.maxima === true, pinta);
    await quiza(pide('baja', 'bajada'));
    if (viva(w)) { w.setAlwaysOnTop(true); paso(w, false); }
    await quiza(pide('esconde', 'escondida'));
    if (viva(w)) suelta(w);
    cuenta();
    return true;
  }
  const vuelve = (d) => enTurno(() => _vuelve(d));
  /* Si algo de Naviris enseña la ventana de siempre por su cuenta (una notificación, por
     ejemplo), la VPN se aparta: nunca se ven las dos. */
  function seAsoma(w) { if (!delante || casa !== w) return; delante = false; paso(w, false); di({ que: 'esconde' }); cuenta(); }

  function recibe(m) {
    if (!m || typeof m !== 'object') return;
    if (pendientes.has(m.que)) pendientes.get(m.que).bien(m);
    else if (m.que === 'vuelve') { vuelve({ espacio: typeof m.espacio === 'string' && /^[a-z0-9]{1,24}$/.test(m.espacio) ? m.espacio : m.espacio === null ? null : undefined }).then(() => { if (m.apaga === true) apaga(); }); }
    else if (m.que === 'cierra') { const w = casa; delante = false; apaga(); if (viva(w)) w.close(); }
    else if (m.que === 'fuera') { if (typeof m.url === 'string' && /^https?:\/\//i.test(m.url) && m.url.length < 8000) { const w = casa; vuelve().then(() => abre(m.url, w)); } }
    else if (m.que === 'ventana') ventana(m.privada === true);
    else if (m.que === 'tema') { if (/^[a-z]{1,12}$/.test(m.tema || '')) avisa('vpn:tema', m.tema); }
    else if (m.que === 'estado') { estado = { pais: /^[a-z]{2}$/.test(m.pais || '') ? m.pais : null, listo: m.listo === true }; cuenta(); }
  }

  function seFue(p) {
    if (hijo !== p) return;
    const w = casa, estaba = delante, avisar = estaba && !apagando;
    hijo = null; estado = null; delante = false; apagando = false; casa = null; for (const x of [...pendientes.values()]) x.mal(new Error('se cerró'));
    if (estaba && viva(w)) enTurno(() => { if (!viva(w)) return; paso(w, false); if (w.isMaximized()) w.maximize(); else if (!w.isVisible()) w.showInactive(); w.setAlwaysOnTop(true); suelta(w); if (avisar) w.webContents.send('vpn:caida'); });
    cuenta();
  }

  async function enciende(datos, avance) {
    const p = await lanza(datos, avance);
    hijo = p;
    p.on('message', recibe); p.once('exit', () => seFue(p));
    // La VPN avisa sola cuando su interfaz está montada.
    await pide('hola', 'lista', {}, 25000).catch((e) => { if (hijo === p) apaga(500); throw e; });
  }

  /* Desde la ventana `w`. Si ya estaba encendida, solo se pone delante. Si estaba delante de otra
     ventana, esa vuelve a su sitio y la VPN pasa a esta. */
  const entra = (w, datos, avance = () => {}) => enTurno(async () => {
    if (delante && casa === w) return;
    if (!hijo) await enciende(datos, avance);
    if (delante) await _vuelve();
    if (!viva(w)) throw new Error('la ventana ya no está');
    if (casa !== w) { const asoma = () => seAsoma(w); w.on('show', asoma); w.once('closed', () => { if (casa === w) casa = null; }); }
    casa = w;
    paso(w, true); w.setAlwaysOnTop(true);
    try {
      await pide('entra', 'debajo', { caja: w.getNormalBounds(), maxima: w.isMaximized(), tema: datos.tema, espacios: datos.espacios, identidad: datos.identidad }, 8000);
      if (viva(w)) w.setAlwaysOnTop(false);
      await pide('sube', 'arriba', {}, 3000);
    } catch (e) { di({ que: 'esconde' }); if (viva(w)) { w.setAlwaysOnTop(false); paso(w, false); } throw e; }
    delante = true; if (viva(w)) w.hide();
    di({ que: 'foco' }); cuenta();
  });

  // Apagarla. Si en `ms` no se ha ido, se la termina: su perfil temporal se borra cuando acaba (lanza.js).
  async function apaga(ms = 6000) {
    const p = hijo;
    if (!p) { await Promise.race([limpiando, espera(4000)]); return; }
    apagando = true; limpiando = p.limpio;
    const fin = new Promise((r) => p.once('exit', r));
    di({ que: 'adios' });
    await Promise.race([fin, espera(ms)]);
    if (p.exitCode === null && p.signalCode === null) { try { mata(p.pid); } catch { /* ya no está */ } await Promise.race([fin, espera(1500)]); }
    await Promise.race([p.limpio, espera(4000)]);
  }

  return { entra, vuelve, apaga, alFrente: () => di({ que: 'alfrente' }), tapa: (w) => delante && casa === w, encendida: () => !!hijo, estado: () => (hijo ? { ...(estado || {}), delante } : null) };
}

module.exports = { creaVPN, debajo, suelta };
