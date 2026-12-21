/* ===== HTTPS PRIMERO (2026-12-21) =====
   Una dirección http:// se intenta antes por https://. Chromium lleva algo
   parecido (HttpsUpgrades), pero vive en la parte de Chrome que Electron no
   trae: el interruptor estaba puesto y no hacía nada (medido en la prueba e2e).

   No se prueba con la página misma: si fallara, se vería la página de error un
   instante. Antes de pedirla se pregunta al sitio por https con un HEAD sin
   cookies, y según lo que conteste se sigue por https o por http:
     · contesta                         → https, y se recuerda un rato
     · no contesta, tarda, certificado malo, error del servidor
                                        → http con aviso, y se recuerda hasta cerrar
     · te devuelve a http él mismo      → http sin aviso: lo ha elegido la web
     · «no existe» (404 o 410)          → http solo para esa dirección
     · el nombre no existe o no hay red → http, que dará su error de siempre

   BUCLES. Si una web en https te manda a http (por una redirección o por
   JavaScript), subirla otra vez no acabaría nunca. La redirección se reconoce
   por el salto anterior; lo de JavaScript, porque la misma pestaña pide lo
   mismo por http tres veces en diez segundos. En los dos casos, a http.

   Sin Electron: quién pregunta y quién avisa llega de fuera (test/https-primero.test.js). */
'use strict';

const RATO = 10 * 60 * 1000;     // lo que se recuerda que un sitio va por https
const VENTANA = 10000, REPES = 2;

/* ¿Se puede intentar? Fuera lo que casi nunca tiene https: el propio equipo, la
   red de casa, los nombres sin punto, cualquier IP y lo que lleva un puerto a mano. */
function seIntenta(url) {
  let u; try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'http:' || u.port || u.username || u.password) return false;
  const h = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!h.includes('.') || h.startsWith('[') || /^[\d.]+$/.test(h)) return false;
  return !/\.(localhost|local|lan|internal|intranet|home|corp|private|home\.arpa|onion)$/.test(h);
}
const enHttps = (url) => url.replace(/^http:/i, 'https:');
const hostDe = (url) => { try { return new URL(url).hostname.toLowerCase(); } catch { return ''; } };

/* `pregunta(urlHttps)` → 'bien' | 'mal' | 'baja' | 'no-esta' | 'sin-red'.
   `avisa(pestana, host)`: se ha vuelto a http y hay que decirlo. */
function creaHttpsPrimero({ pregunta, avisa = () => {} }) {
  const sitios = new Map();     // host -> { https: bool, ts }
  const enCurso = new Map();    // host -> promesa: dos pestañas del mismo sitio preguntan una vez
  const repes = new Map();      // pestaña -> { url, n, ts }

  const recuerda = (host, https, ahora) => { sitios.set(host, { https, ts: ahora }); if (sitios.size > 2000) sitios.delete(sitios.keys().next().value); };
  // Lo que se sabe del sitio: true, false o null (hay que preguntar).
  function sabido(host, ahora) {
    const s = sitios.get(host);
    if (!s) return null;
    if (!s.https) return false;
    return ahora - s.ts < RATO ? true : null;
  }
  function daVueltas(pestana, url, ahora) {
    const r = repes.get(pestana);
    if (!r || r.url !== url || ahora - r.ts > VENTANA) { repes.delete(pestana); repes.set(pestana, { url, n: 1, ts: ahora }); if (repes.size > 200) repes.delete(repes.keys().next().value); return false; }
    return ++r.n > REPES;
  }

  /* La dirección por la que hay que ir: la https, o null para seguir por http.
     Si ya se sabe contesta al momento; si no, devuelve una promesa.
     `salto` = { de, a }: la última redirección de esa pestaña. */
  function sube(url, { pestana = 0, salto = null, pedida = url, ahora = Date.now() } = {}) {
    if (!seIntenta(url)) return null;
    const host = hostDe(url);
    if (salto && salto.a === pedida && /^https:/i.test(salto.de) && hostDe(salto.de) === host) { recuerda(host, false, ahora); return null; }
    const s = sabido(host, ahora);
    if (s === false) return null;
    if (daVueltas(pestana, url, ahora)) { recuerda(host, false, ahora); return null; }
    if (s) return enHttps(url);
    if (!enCurso.has(host)) enCurso.set(host, Promise.resolve().then(() => pregunta(enHttps(url))).catch(() => 'mal').finally(() => enCurso.delete(host)));
    return enCurso.get(host).then((r) => {
      if (r === 'bien') { recuerda(host, true, ahora); return enHttps(url); }
      if (r === 'baja' || r === 'mal') {
        const nuevo = sabido(host, ahora) !== false;
        recuerda(host, false, ahora);
        if (r === 'mal' && nuevo) avisa(pestana, host);
      }
      return null;
    });
  }
  return { sube };
}

/* La pregunta de verdad, con `net` de Electron y la sesión de la pestaña (mismo
   proxy, mismos bloqueos). HEAD y sin cookies: no gasta enlaces de un solo uso
   ni cierra sesiones, y no se baja la página dos veces. */
function creaPregunta(net, espera = 3000) {
  return (ses, url) => new Promise((acaba) => {
    let req;
    const fin = (r) => { clearTimeout(reloj); acaba(r); try { req.abort(); } catch { /* ya terminó */ } };
    const reloj = setTimeout(() => fin('mal'), espera);
    try {
      req = net.request({ url, method: 'HEAD', session: ses, redirect: 'manual', credentials: 'omit' });
      req.on('redirect', (_c, _m, a) => fin(/^http:/i.test(a) && hostDe(a) === hostDe(url) ? 'baja' : 'bien'));
      req.on('response', (r) => fin(r.statusCode >= 500 && r.statusCode !== 501 ? 'mal' : r.statusCode === 404 || r.statusCode === 410 ? 'no-esta' : 'bien'));
      req.on('error', (e) => fin(/NAME_NOT_RESOLVED|INTERNET_DISCONNECTED|NETWORK_CHANGED|BLOCKED_BY_CLIENT/.test(e.message) ? 'sin-red' : 'mal'));
      req.end();
    } catch { fin('mal'); }
  });
}

module.exports = { creaHttpsPrimero, creaPregunta, seIntenta, RATO };
