/* ===== Las sesiones de la ventana con Tor (2026-12-24) =====
   Cada pestaña nueva nace en una sesión propia, solo en memoria y con su canal en el
   puente (puente.js): otras cookies, otra caché y otra IP. Las que se abren DESDE una
   pestaña se quedan en la suya, para que un inicio de sesión siga funcionando.

   Una sesión no se da por buena hasta comprobar que Chromium la manda al puente para
   cualquier dirección, también localhost. Y las pestañas solo se montan en sesiones de
   esta lista (will-attach-webview en main.js): una partición cualquiera se quedaría con
   el proxy de fábrica, que no lleva a ningún sitio.

   Al cerrar su última pestaña se vacía. El nombre no se repite nunca. */
'use strict';
const path = require('node:path');

const FORMA = /^tor-[a-z0-9]{16}$/;
const PRUEBAS = ['https://example.com/', 'http://example.com/', 'wss://example.com/', 'https://localhost/', 'http://127.0.0.1/', 'https://192.168.1.1/', 'ftp://example.com/', 'https://[::1]/'];

function creaSesiones({ session, puente, monta, permite = () => {}, quita = () => {} }) {
  const listas = new Map();     // partición -> { ses, puerto }
  const enCurso = new Map();
  const paginas = new Map();    // partición -> la última página que se vio en ella
  let averias = 0;

  /* Manda la sesión al puente y no vuelve hasta que Chromium lo confirma para cualquier dirección.
     setProxy contesta antes de que el servicio de red lo aplique (a veces, unos ms), y si ese
     servicio se acaba de caer la orden se pierde: se repite cada medio segundo. Si en 6 s las
     pruebas no dicen TODAS que va al puente, la sesión no se usa. */
  async function dirige(ses, puerto) {
    const debe = 'SOCKS5 127.0.0.1:' + puerto;
    let mal = '';
    for (let i = 0; i < 120; i++) {
      if (i % 10 === 0) await ses.setProxy({ mode: 'fixed_servers', proxyRules: 'socks5://127.0.0.1:' + puerto, proxyBypassRules: '<-loopback>' });
      mal = '';
      for (const u of PRUEBAS) { const r = await ses.resolveProxy(u); if (r !== debe) { mal = u + ' → ' + r; break; } }
      if (!mal) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('la sesión no va por Tor: ' + mal);
  }
  async function _prepara(particion) {
    const ses = session.fromPartition(particion);
    if (ses.isPersistent()) throw new Error('la sesión no es de memoria');
    const puerto = await puente.canal(particion), antes = averias;
    permite(puerto);
    await dirige(ses, puerto);
    monta(ses, particion);
    ses.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'pagina-preload.js') });
    // Ni cámara, ni ubicación, ni notificaciones, ni abrir otros programas, ni contenido con DRM.
    const DEJA = new Set(['fullscreen', 'pointerLock', 'clipboard-sanitized-write']);
    ses.setPermissionRequestHandler((_wc, permiso, contesta) => contesta(DEJA.has(permiso)));
    ses.setPermissionCheckHandler((_wc, permiso) => DEJA.has(permiso));
    ses.setDevicePermissionHandler(() => false);
    ses.setSpellCheckerEnabled(false);
    if (averias !== antes) await dirige(ses, puerto);   // la red se cayó mientras se preparaba
    listas.set(particion, { ses, puerto });
    return true;
  }
  function prepara(particion) {
    if (!FORMA.test(particion)) return Promise.reject(new Error('partición no válida'));
    if (listas.has(particion)) return Promise.resolve(true);
    if (!enCurso.has(particion)) enCurso.set(particion, _prepara(particion).catch((e) => { puente.cierraCanal(particion); throw e; }).finally(() => enCurso.delete(particion)));
    return enCurso.get(particion);
  }

  /* Se ha caído el servicio de red de Chromium: al volver, las sesiones llevan el proxy de fábrica,
     que no va a ningún sitio. Se les pone otra vez el suyo. Devuelve cuántas no se han podido. */
  async function repara() {
    averias++;
    let mal = 0;
    await Promise.all([...listas.values()].map((x) => dirige(x.ses, x.puerto).catch((e) => { mal++; console.warn('[Naviris] Sesión con Tor sin reparar:', e.message); })));
    return mal;
  }

  async function cierra(particion) {
    const x = listas.get(particion);
    if (!x) return;
    paginas.delete(particion); listas.delete(particion); quita(x.puerto); puente.cierraCanal(particion);
    const { ses } = x;
    for (const f of ['closeAllConnections', 'clearStorageData', 'clearCache', 'clearAuthCache', 'clearHostResolverCache', 'clearSharedDictionaryCache']) await ses[f]().catch(() => { /* ya no hay nada */ });
    await ses.clearCodeCaches({}).catch(() => { /* nada */ });
  }

  const particionDe = (ses) => { for (const [p, x] of listas) if (x.ses === ses) return p; return null; };
  const enPagina = (ses, url) => { const p = particionDe(ses); if (p && /^https?:/i.test(url)) paginas.set(p, url); };
  return { prepara, cierra, repara, enPagina, pagina: (p) => paginas.get(p) || '', lista: (p) => listas.has(p), particionDe, todas: () => [...listas.keys()], sesion: (p) => (listas.get(p) || {}).ses || null };
}

/* Lo que se mira de cada petición antes de dejarla salir. Devuelve la respuesta para
   onBeforeRequest, o null para que siga (ya apuntada en el puente).
   http:// no existe aquí: la página se pide por https y, si no la hay, no se abre. */
const DENTRO = /^(data|blob|about|devtools|chrome-extension|chrome):/i;
// `pagina`: la que se ve en esa pestaña, para lo que llega sin decir de quién es (un trabajador compartido).
function filtra({ puente, dominioDe, dentro = DENTRO, pagina = '' }, particion, details) {
  let u; try { u = new URL(details.url); } catch { return { cancel: true }; }
  if (dentro.test(details.url)) return null;
  const onion = /\.onion$/i.test(u.hostname);
  if (u.protocol === 'http:' || u.protocol === 'ws:') {
    if (!onion) {
      if (details.resourceType !== 'mainFrame' && details.resourceType !== 'subFrame') return { cancel: true };
      u.protocol = 'https:'; if (u.port === '80') u.port = '';
      return { redirectURL: u.href };
    }
  } else if (u.protocol !== 'https:' && u.protocol !== 'wss:') return { cancel: true };
  let arriba = details.url;
  if (details.resourceType !== 'mainFrame') { try { arriba = (details.webContents && !details.webContents.isDestroyed() && details.webContents.getURL()) || details.referrer || pagina || details.url; } catch { /* la pestaña se cierra */ } }
  let web = ''; try { web = dominioDe(new URL(arriba).hostname); } catch { /* sin página */ }
  puente.apunta(particion, u.hostname.replace(/^\[|\]$/g, ''), Number(u.port) || (/^(http|ws):$/.test(u.protocol) ? 80 : 443), web || dominioDe(u.hostname));
  return null;
}

module.exports = { creaSesiones, filtra, FORMA };
