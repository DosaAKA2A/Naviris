/* ===== MOTOR DE BÚSQUEDA ELEGIBLE (2026-11-03) =====
   Hasta ahora Google iba fijo en la barra. Dosa aprobó dejar elegir entre los
   cuatro de siempre, con Google por defecto. Lo usan la barra de direcciones,
   «Buscar … en una pestaña nueva» del clic derecho y el widget del clima.
   Sin DOM, para poder probarlo (test/buscadores.test.js). */
(function (raiz) {
  const BUSCADORES = {
    google: { nombre: 'Google', url: 'https://www.google.com/search?q=' },
    duckduckgo: { nombre: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
    bing: { nombre: 'Bing', url: 'https://www.bing.com/search?q=' },
    brave: { nombre: 'Brave Search', url: 'https://search.brave.com/search?q=' }
  };
  const POR_DEFECTO = 'google';
  /* En la ventana con Tor no sirven los mismos. Medido el 2026-12-24 con la misma
     búsqueda desde varias salidas: DuckDuckGo y Startpage contestan siempre, Brave casi
     nunca y Bing dice que no hay resultados. Google, que es el de fábrica (Dosa), frena
     a muchas salidas y por eso va por donde menos lo hace (tor/google.js). */
  const OTROS = { startpage: { nombre: 'Startpage', url: 'https://www.startpage.com/sp/search?query=', nota: 'resultados de Google' } };
  const CON_TOR = ['google', 'duckduckgo', 'startpage'];
  const lista = (tor) => (tor ? CON_TOR.map((id) => [id, BUSCADORES[id] || OTROS[id]]) : Object.entries(BUSCADORES));

  const buscador = (id) => BUSCADORES[id] || OTROS[id] || BUSCADORES[POR_DEFECTO];
  /* `pais`: el elegido en la ventana con Tor. Google decide por su cuenta dónde está cada
     servidor de Tor (a casi todos los pone en Irán): con `gl` da los resultados de ese país. */
  const urlDeBusqueda = (id, texto, pais) => buscador(id).url + encodeURIComponent(texto) + (pais && buscador(id) === BUSCADORES.google ? '&gl=' + pais : '');
  // ¿Esta dirección es una búsqueda del motor elegido? (la sugerencia «Buscar» de la barra)
  const esBusqueda = (id, url) => typeof url === 'string' && url.startsWith(buscador(id).url);

  const api = { BUSCADORES, POR_DEFECTO, CON_TOR, lista, buscador, urlDeBusqueda, esBusqueda };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.naviBuscadores = api;
})(typeof window !== 'undefined' ? window : globalThis);
