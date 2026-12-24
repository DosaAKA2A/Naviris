/* ===== Google por Tor (Dosa, 2026-12-24: «pon Google por defecto») =====
   Google frena a muchas salidas de Tor. Medido con la misma búsqueda: en automático pidió
   captcha 7 de cada 12 veces; saliendo por Estados Unidos, 1 de 12. Así que en
   automático las pestañas que están en Google salen por allí, cada una por un servidor
   distinto (nada las une entre sí), y las demás webs siguen como siempre. Lo que otras
   webs lleven incrustado de Google va con esas webs, no por aquí.
   Con un país elegido se usan los servidores de ese país.

   Si aun así manda al captcha, se cambia de servidor y se repite la búsqueda, tres veces
   como mucho; después se enseña y lo resuelve la persona, o busca con DuckDuckGo. Es lo
   mismo que pulsar «Otra IP para esta web». Los que Google frena o no contestan se
   apuntan, solo en memoria, para no volver a ellos.

   Tor no deja elegir la salida de una conexión suelta, pero sí que un nombre inventado
   lleve a una web por un servidor concreto (MAPADDRESS). El nombre solo lo ven el puente
   y Tor: a la web le llega el suyo. */
'use strict';
const crypto = require('node:crypto');

const PAIS = 'us';
const INTENTOS = 3, VENTANA = 60000;
const ES_GOOGLE = /^google\.[a-z]{2,3}(\.[a-z]{2})?$/;

// ¿Es la página del captcha? Devuelve la búsqueda a la que quería ir, o null.
function captcha(url) {
  let u; try { u = new URL(url); } catch { return null; }
  if (!/^(www\.)?google\.[a-z.]+$/.test(u.hostname) || !u.pathname.startsWith('/sorry/')) return null;
  try { const v = new URL(u.searchParams.get('continue')); return v.protocol === 'https:' && /^(www\.)?google\.[a-z.]+$/.test(v.hostname) && !v.pathname.startsWith('/sorry/') ? v.href : null; } catch { return null; }
}

// Uno al azar, con más papeletas cuanto más capacidad (como elige Tor).
function alAzar(l, dado = Math.random) {
  if (!l.length) return null;
  let t = l.reduce((a, x) => a + x.peso, 0) * dado();
  for (const x of l) { t -= x.peso; if (t <= 0) return x.salida; }
  return l[l.length - 1].salida;
}

function creaGoogle({ tor }) {
  const pestanas = new Map();   // canal -> { salida, nombres: Map(host -> apodo), intentos, desde }
  const malas = new Set();
  const candidatas = async () => (tor.pais ? (tor.salidasPais || []).map((salida) => ({ salida, peso: 1 })) : await tor.salidasDe(PAIS)).filter((x) => !malas.has(x.salida));
  const descarta = (p) => { if (p.salida) malas.add(p.salida); p.salida = null; p.nombres.clear(); };
  const de = (canal) => { if (!pestanas.has(canal)) pestanas.set(canal, { salida: null, nombres: new Map(), intentos: 0, desde: 0 }); return pestanas.get(canal); };

  /* El nombre que hay que pedirle a Tor para llegar a `host` desde una pestaña que está
     en `web`. El propio host si no es Google o ya no quedan servidores que probar. */
  async function nombre(canal, web, host) {
    if (!ES_GOOGLE.test(web) || /\.onion$/i.test(host)) return host;
    const p = de(canal);
    if (!p.salida) { const s = alAzar(await candidatas()); if (!p.salida) { p.salida = s; p.nombres.clear(); } }
    if (!p.salida) return host;
    if (!p.nombres.has(host)) {
      const apodo = crypto.randomBytes(10).toString('hex') + '.salida.example';
      try { await tor.apoda(apodo, host, p.salida); } catch { return host; }
      p.nombres.set(host, apodo);
    }
    return p.nombres.get(host);
  }
  // Ha salido el captcha: ¿se prueba por otro servidor? Devuelve la dirección a la que volver, o null.
  async function reintenta(canal, url, ahora = Date.now()) {
    const vuelve = captcha(url);
    if (!vuelve) return null;
    const p = de(canal);
    if (ahora - p.desde > VENTANA) { p.desde = ahora; p.intentos = 0; }
    descarta(p);
    return ++p.intentos > INTENTOS ? null : vuelve;
  }
  // Ese servidor no contesta (puente.js): el siguiente intento irá por otro.
  function falla(canal, apodo) { const p = pestanas.get(canal); if (p && [...p.nombres.values()].includes(apodo)) descarta(p); }
  return { nombre, reintenta, falla, otra: (canal) => { const p = pestanas.get(canal); if (p) { p.salida = null; p.nombres.clear(); } }, olvida: (canal) => pestanas.delete(canal), todas: () => { for (const p of pestanas.values()) { p.salida = null; p.nombres.clear(); } } };
}

module.exports = { creaGoogle, captcha, alAzar, ES_GOOGLE, PAIS, INTENTOS };
