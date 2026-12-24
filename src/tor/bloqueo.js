/* ===== Cuando una web no deja entrar por la VPN (2026-12-24) =====
   Muchas webs cierran el paso a los servidores de Tor, y lo que se ve es una página rara que
   parece un fallo de Naviris. Se mira lo que contesta la página principal y se avisa, con un
   botón para abrirla sin VPN (renderer/tor.js). Sin Electron: se prueba en test/bloqueo-vpn.test.js. */
'use strict';
const PLAZO = 15000;

// 'no': no deja entrar. 'reto': un «comprueba que no eres un robot», que casi siempre pasa solo.
function mira(codigo, cabeceras) {
  for (const [k, v] of Object.entries(cabeceras || {})) if (k.toLowerCase() === 'cf-mitigated' && /challenge/i.test(String(v))) return 'reto';
  return codigo === 403 || codigo === 429 || codigo === 451 ? 'no' : null;
}

// `avisa(particion, url)`: una vez por página. El reto solo si a los 15 segundos la pestaña no ha pasado de él.
function creaVigia({ avisa, plazo = PLAZO }) {
  const esperan = new Map();   // partición -> reloj
  const olvida = (p) => { clearTimeout(esperan.get(p)); esperan.delete(p); };
  return {
    olvida,
    respuesta(particion, { resourceType, statusCode, responseHeaders, url }) {
      if (resourceType !== 'mainFrame' || !/^https?:/i.test(url || '')) return;
      olvida(particion);
      const que = mira(statusCode, responseHeaders);
      if (que === 'no') avisa(particion, url);
      else if (que === 'reto') { const r = setTimeout(() => { esperan.delete(particion); avisa(particion, url); }, plazo); r.unref?.(); esperan.set(particion, r); }
    }
  };
}

module.exports = { mira, creaVigia };
