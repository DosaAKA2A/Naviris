'use strict';
/* Las marcas del navegador en los client hints (la cabecera Sec-CH-UA y navigator.userAgentData), calculadas igual
   que Chromium (user_agent_utils.cc): la marca de relleno, su versión y el orden de las tres cambian con cada
   versión mayor.

   Estaban escritas a mano con las de Chromium 148. Al pasar a Electron 45 (Chromium 156, 2026-11-11) Naviris decía
   ser una versión y firmaba como otra, y eso es lo que hace un navegador falseado: Twitch contestaba «failed
   integrity check», la lista de campañas de drops salía vacía y los cofres de puntos se pulsaban y no se cobraban.
   Medido el 2026-12-26 con perfil nuevo y sin cuenta: con las viejas, rechazado siempre; con estas, aceptado, como
   Chrome. Cloudflare, Amazon, el inicio de sesión de Google y YouTube van igual con unas que con otras. */
const SIGNOS = [' ', '(', ':', '-', '.', '/', ')', ';', '=', '?', '_'];
const VERSIONES = ['8', '99', '24'];
const ORDENES = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];   // sitio del relleno, de Chromium y de Chrome

// version: la completa de Chromium («156.0.8078.75»)
function marcasDe(version) {
  const n = parseInt(version, 10) || 0;
  const relleno = 'Not' + SIGNOS[n % 11] + 'A' + SIGNOS[(n + 1) % 11] + 'Brand', deRelleno = VERSIONES[n % 3];
  const lista = (vRelleno, v) => {
    const [r, c, g] = ORDENES[n % 6], l = [];
    l[r] = { brand: relleno, version: vRelleno };
    l[c] = { brand: 'Chromium', version: v };
    l[g] = { brand: 'Google Chrome', version: v };
    return l;
  };
  const texto = (l) => l.map((m) => `"${m.brand}";v="${m.version}"`).join(', ');
  const corta = lista(deRelleno, String(n)), completa = lista(deRelleno + '.0.0.0', version);
  return { lista: corta, listaCompleta: completa, marcas: texto(corta), marcasCompletas: texto(completa) };
}
module.exports = { marcasDe };
