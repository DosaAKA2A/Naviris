/* ===== OLVIDAR UN SITIO (2026-12-21) =====
   Borra de una sesión todo lo que un sitio guardó en ella: cookies (también las
   particionadas), almacenamiento, bases de datos, service workers, caché, y sus
   permisos. No toca claves, marcadores ni historial, que son de la persona.

   El «Borrar cookies» del candado solo limpia el origen exacto que se ve; aquí va
   el sitio entero. Chromium guarda el almacenamiento por origen y no dice cuáles
   hay, así que se reúnen de donde se pueda: la dirección, las pestañas y el
   historial (los manda la interfaz), sus cookies y sus permisos.

   «Olvidar siempre al cerrar»: una lista en los ajustes, { dominio, particion,
   origenes }. Se limpia al salir y otra vez al arrancar, antes de abrir ninguna
   web: una página abierta puede escribir algo justo después de limpiar, y si
   Naviris se cierra de golpe no llega a hacerse lo de salir.

   Sin Electron: la sesión llega de fuera (test/olvidar-sitio.test.js). */
'use strict';
const { dominioDeUrl, esDe, urlEsDe } = require('./sitio');

const TIPOS = ['backgroundFetch', 'cache', 'cookies', 'fileSystems', 'indexedDB', 'localStorage', 'serviceWorkers', 'webSQL'];
const TOPE = 200;   // orígenes por sitio

// Los orígenes que hay que limpiar, siempre dentro del sitio. Los de https y http van juntos.
function origenesDe(dominio, urls, hosts = []) {
  const r = new Set();
  const pon = (u) => { if (u.port) { r.add(u.origin); return; } r.add('https://' + u.hostname); r.add('http://' + u.hostname); };
  for (const x of [...urls, ...['', 'www.'].map((p) => 'https://' + p + dominio), ...hosts.map((h) => 'https://' + String(h).replace(/^\./, ''))]) {
    if (r.size >= TOPE) break;
    try { const u = new URL(x); if (/^https?:$/.test(u.protocol) && esDe(u.hostname, dominio)) pon(u); } catch { /* no es una dirección */ }
  }
  return [...r];
}

async function limpia(ses, dominio, urls = []) {
  const cookies = (await ses.cookies.get({})).filter((c) => esDe(c.domain, dominio));
  const origenes = origenesDe(dominio, urls, cookies.map((c) => c.domain));
  for (const c of cookies) await ses.cookies.remove((c.secure ? 'https://' : 'http://') + c.domain.replace(/^\./, '') + (c.path || '/'), c.name).catch(() => { /* ya no estaba */ });
  await ses.clearData({ origins: origenes, dataTypes: TIPOS });
  // La memoria de la pestaña (sessionStorage) se va con ella; esto recoge lo que clearData no nombra.
  for (const origin of origenes) await ses.clearStorageData({ origin }).catch(() => { /* nada */ });
  await ses.cookies.flushStore().catch(() => { /* nada */ });
  return { cookies: cookies.length, origenes };
}

// Quita del objeto de permisos ('origen|permiso') los del sitio. Devuelve cuántos.
function quitaPermisos(permisos, dominio) {
  let n = 0;
  for (const k of Object.keys(permisos || {})) if (urlEsDe(k.split('|')[0], dominio)) { delete permisos[k]; n++; }
  return n;
}

/* La lista de «siempre al cerrar». `ajustes()` da el objeto de ajustes y
   `guarda()` lo escribe; `sesion(particion)` da la sesión, o null si ya no existe. */
function creaOlvido({ ajustes, guarda, sesion }) {
  const lista = () => (Array.isArray(ajustes().olvidarAlCerrar) ? ajustes().olvidarAlCerrar : []);
  const busca = (dominio, particion) => lista().find((s) => s.dominio === dominio && s.particion === particion);
  function siempre(dominio, particion, si, urls = []) {
    const resto = lista().filter((s) => !(s.dominio === dominio && s.particion === particion));
    ajustes().olvidarAlCerrar = si ? [...resto, { dominio, particion, origenes: origenesDe(dominio, urls) }] : resto;
    guarda();
    return ajustes().olvidarAlCerrar;
  }
  // Cada página que se abre: si es de un sitio de la lista, se apunta su origen.
  function apunta(particion, url) {
    if (!lista().length) return;
    const d = dominioDeUrl(url), s = d && busca(d, particion);
    if (!s) return;
    const nuevos = origenesDe(d, [url]).filter((o) => !(s.origenes || []).includes(o));
    if (!nuevos.length || (s.origenes || []).length >= TOPE) return;
    s.origenes = [...(s.origenes || []), ...nuevos]; guarda();
  }
  async function todos() {
    let hechos = 0;
    await Promise.all(lista().map(async (s) => {
      const ses = sesion(s.particion); if (!ses) return;
      try { await limpia(ses, s.dominio, s.origenes || []); hechos++; quitaPermisos(ajustes().permissions, s.dominio); }
      catch (e) { console.warn('[Naviris] No se pudo olvidar', s.dominio + ':', e.message); }
    }));
    if (hechos) guarda();
    return hechos;
  }
  return { siempre, apunta, todos, hay: () => lista().length > 0 };
}

module.exports = { limpia, quitaPermisos, origenesDe, creaOlvido };
