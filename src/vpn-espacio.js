/* ===== LA VPN, UN ESPACIO MÁS (2026-12-24) =====
   Dosa: que se abra como un espacio de trabajo de la misma ventana, para que nadie crea
   que tiene dos navegadores. Por seguridad SÍ son dos procesos (tor/modo.js cuenta por
   qué): la ventana de siempre y la de la VPN se turnan el mismo sitio de la pantalla. Al
   entrar, la de la VPN se pone encima con el mismo tamaño y la otra se esconde debajo; al
   volver, al revés. Nunca se ven las dos.

   Se hablan por el canal con el que nace el proceso (stdio 'ipc'): no abre puertos ni
   tuberías con nombre, y si este Naviris se cierra o se cae, el canal se corta y la VPN se
   apaga sola. Lo que cuenta por él es dónde ponerse, el tema, los nombres de los espacios
   y el país; nunca qué se visita, salvo la dirección que la persona pide abrir fuera.

   Lado de la VPN: tor/espacio.js. Sin Electron: se prueba en test/vpn-espacio.test.js. */
'use strict';
const LEJOS = -25000;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
// A veces, al pasar a una pantalla con otra escala, Windows no da el tamaño a la primera.
const pon = (w, c) => { for (let i = 0; i < 2; i++) { const b = w.getBounds(); if (['x', 'y', 'width', 'height'].every((k) => Math.abs(b[k] - c[k]) < 2)) return; w.setBounds(c); } };
const vale = (c) => !!c && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(c[k])) && c.width > 200 && c.height > 200;

/* Enseña una de las dos ventanas en `caja`, encima de la otra y ya pintada. Sin nada que se vea
   por el camino: Windows anima cada ventana que aparece, así que la normal se enseña lejos de la
   pantalla y luego se coloca, y la maximizada nace transparente. Se queda por encima de todas
   hasta `suelta`, que es cuando la otra ya se ha escondido: si no, al esconderse, Windows
   podía poner delante otro programa y quedarse él con el teclado. */
async function asoma(w, caja, maxima, pinta) {
  const c = vale(caja) ? caja : w.getNormalBounds();
  if (maxima) {
    w.setOpacity(0); if (!w.isMaximized()) w.setBounds(c);
    w.maximize(); if (!w.isVisible()) w.showInactive();
    await pinta(w); await espera(260); if (w.isDestroyed()) return; w.setOpacity(1);
  } else {
    if (w.isMaximized()) w.unmaximize();
    w.setBounds({ ...c, x: LEJOS, y: LEJOS }); w.showInactive(); await pinta(w); if (w.isDestroyed()) return; pon(w, c);
  }
  w.setAlwaysOnTop(true);
}
function suelta(w) { if (w.isDestroyed()) return; w.setAlwaysOnTop(false); w.focus(); w.webContents.focus(); }

/* `lanza(datos, avance)` → promesa con el proceso (tor/lanza.js). `avisa(canal, dato)`: a todas las
   ventanas. `pinta(win)`: cuando su interfaz ha pintado. `abre(url, win)`, `ventana(privada)`. */
function creaVPN({ lanza, avisa, pinta, abre, ventana, mata = (pid) => process.kill(pid), registra = console.warn }) {
  let hijo = null, casa = null, delante = false, estado = null, alEntrar = null, alEsconder = null, apagando = false, sacando = false, limpiando = null;
  const viva = (w) => !!w && !w.isDestroyed();
  const di = (m) => { try { if (hijo && hijo.connected) hijo.send(m); } catch (e) { registra('[Naviris] VPN:', e.message); } };
  const cuenta = () => avisa('vpn:estado', hijo ? { ...(estado || {}), delante } : null);
  // De uno en uno: entrar y salir muy seguido (dos veces el atajo) escondía las dos ventanas.
  let turno = Promise.resolve();
  const enTurno = (f) => { const r = turno.then(f); turno = r.catch(() => {}); return r; };

  const saca = async (w, caja, maxima) => { sacando = true; try { await asoma(w, caja, maxima, pinta); } finally { sacando = false; } };

  // `espacio`: su id, null para General, o nada para dejar el que estaba.
  async function _vuelve({ espacio, caja = null, maxima = false } = {}) {
    if (!delante) return false;
    delante = false;
    const w = casa;
    if (viva(w)) { await saca(w, caja, maxima); if (viva(w) && espacio !== undefined) w.webContents.send('vpn:a-espacio', espacio); }
    if (hijo) { const ya = new Promise((r) => { alEsconder = r; }); di({ que: 'esconde' }); await Promise.race([ya, espera(400)]); }
    if (viva(w)) suelta(w); else ventana(false);
    cuenta();
    return true;
  }
  const vuelve = (d) => enTurno(() => _vuelve(d));
  /* Si algo de Naviris enseña la ventana de siempre por su cuenta (una notificación, por
     ejemplo), la VPN se aparta: nunca se ven las dos. */
  function seAsoma(w) { if (!delante || casa !== w || sacando) return; delante = false; di({ que: 'esconde' }); cuenta(); }

  function recibe(m) {
    if (!m || typeof m !== 'object') return;
    const caja = vale(m.caja) ? m.caja : null, maxima = m.maxima === true;
    if (m.que === 'dentro') { if (alEntrar) alEntrar(); }
    else if (m.que === 'escondida') { if (alEsconder) alEsconder(); }
    else if (m.que === 'vuelve') { vuelve({ espacio: typeof m.espacio === 'string' && /^[a-z0-9]{1,24}$/.test(m.espacio) ? m.espacio : m.espacio === null ? null : undefined, caja, maxima }).then(() => { if (m.apaga === true) apaga(); }); }
    else if (m.que === 'cierra') { const w = casa; delante = false; apaga(); if (viva(w)) w.close(); }
    else if (m.que === 'fuera') { if (typeof m.url === 'string' && /^https?:\/\//i.test(m.url) && m.url.length < 8000) { const w = casa; vuelve({ caja, maxima }).then(() => abre(m.url, w)); } }
    else if (m.que === 'ventana') ventana(m.privada === true);
    else if (m.que === 'tema') { if (/^[a-z]{1,12}$/.test(m.tema || '')) avisa('vpn:tema', m.tema); }
    else if (m.que === 'estado') { estado = { pais: /^[a-z]{2}$/.test(m.pais || '') ? m.pais : null, listo: m.listo === true }; cuenta(); }
  }

  function seFue(p) {
    if (hijo !== p) return;
    const w = casa, estaba = delante, avisar = estaba && !apagando;
    hijo = null; estado = null; delante = false; apagando = false; casa = null; if (alEntrar) alEntrar(new Error('se cerró'));
    if (estaba && viva(w)) enTurno(async () => { if (!w.isVisible()) await saca(w, null, w.isMaximized()); if (viva(w)) { suelta(w); if (avisar) w.webContents.send('vpn:caida'); } });
    cuenta();
  }

  async function enciende(datos, avance) {
    const p = await lanza(datos, avance);
    hijo = p;
    p.on('message', recibe); p.once('exit', () => seFue(p));
    await new Promise((bien, mal) => {
      const reloj = setTimeout(() => { mal(new Error('no contesta')); apaga(500); }, 25000), oye = (m) => { if (m && m.que === 'lista') { clearTimeout(reloj); p.off('message', oye); bien(); } };
      p.on('message', oye); p.once('exit', () => { clearTimeout(reloj); mal(new Error('se cerró al arrancar')); });
    });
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
    const puesta = new Promise((bien, mal) => { const reloj = setTimeout(() => { alEntrar = null; mal(new Error('no se mostró')); }, 8000); alEntrar = (e) => { clearTimeout(reloj); alEntrar = null; if (e) mal(e); else bien(); }; });
    di({ que: 'entra', caja: w.getNormalBounds(), maxima: w.isMaximized(), tema: datos.tema, espacios: datos.espacios });
    await puesta;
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

module.exports = { creaVPN, asoma, suelta, LEJOS };
