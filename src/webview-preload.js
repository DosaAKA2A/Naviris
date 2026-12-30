// Preload que corre dentro de cada webview (sitio). Detecta formularios de login
// para capturar contraseñas al iniciar sesión y para autorrellenarlas después.
// Se comunica con la interfaz de Naviris (host) mediante ipcRenderer.sendToHost.
const { ipcRenderer, contextBridge, webFrame } = require('electron');
// En la ventana con Tor los preload corren también en los marcos (tor/pagina-preload.js).
// Este es solo de la página: en un marco se para aquí.
if (typeof process === 'object' && process.isMainFrame === false) throw new Error('preload de la página: en los marcos no corre');

// Los permisos que la página puede consultar, con el nombre que usa la web y el
// que usa Electron (ver el repaso de piezas de Chromium más abajo).
const PERMISOS_WEB = {
  'notifications': 'notifications',
  'geolocation': 'geolocation',
  'camera': 'media',
  'microphone': 'media',
  'midi': 'midi',
  'clipboard-read': 'clipboard-read',
  'clipboard-write': 'clipboard-sanitized-write',
  'background-sync': 'background-sync',
  'idle-detection': 'idle-detection',
  'screen-wake-lock': 'wake-lock'
};
// Todo lo que este preload necesita de main al arrancar llega en UNA llamada
// síncrona: client hints, idiomas, estado de esos permisos y passkeys
// (NAV-IB-18; eran trece y cada una frena la carga de la página).
let ARRANQUE = {};
try { ARRANQUE = ipcRenderer.sendSync('preload:arranque', Object.values(PERMISOS_WEB)) || {}; } catch (e) { /* nada */ }

// --- Scriptlets del bloqueador (`##+js(...)` de las listas), lo primero ---
// Van antes que nada porque json-prune, set o trusted-replace-xhr-response
// tienen que estar puestos antes del primer script de la página (uBlock los
// pone en document_start) y porque así capturan las funciones nativas sin que
// nadie las haya tocado todavía. main ya los manda envueltos y solo si el
// adblock está encendido y el sitio no está en la lista blanca.
// UNA sola vez por documento: este preload corre una vez por cada documento
// nuevo, y las navegaciones internas de YouTube (SPA) no crean documento, así
// que no se repiten. Inyectarlos dos veces encadena sus parches (varios tocan
// JSON.stringify) y dispara la CPU.
// Por webFrame.executeJavaScript y no por contextBridge.executeInMainWorld: el
// segundo solo acepta una función, y convertir el texto en función exigiría
// eval aquí, que la CSP de muchas webs prohíbe (y en YouTube, además, Trusted
// Types). executeJavaScript lo compila Electron directamente en el mundo
// principal, sin pasar por la CSP de la página, y lo ejecuta en el acto:
// medido en YouTube y en marca.com, cuando corre aún no existe ni el <html> ni
// ningún script de la página.
if (ARRANQUE.scriptlets) {
  try { webFrame.executeJavaScript(ARRANQUE.scriptlets).catch(() => {}); } catch (e) { /* nada */ }
}

// --- alert, confirm y prompt con el diálogo de Naviris (2026-11-03) ---
// Los nativos están apagados (disableDialogs) porque congelaban la ventana
// entera. Estos preguntan a main con una llamada síncrona: la página espera la
// respuesta como con los de verdad, pero solo se para ESTA pestaña (ver
// 'wv:dialogo' en main.js). La función se pasa como argumento y no como global
// para no dejar nada nuevo en window. Van como Proxy de la función original:
// conservan su nombre y su longitud, y toString sigue diciendo [native code].
try {
  const pregunta = (tipo, texto, valor) => {
    try { return ipcRenderer.sendSync('wv:dialogo', { tipo, texto, valor }) || { ok: false }; } catch (e) { return { ok: false }; }
  };
  contextBridge.executeInMainWorld({
    args: [pregunta],
    func: function (pregunta) {
      var texto = function (v) { return v === undefined ? '' : String(v); };
      var cambia = function (nombre, fn) {
        var original = window[nombre];
        if (typeof original !== 'function') return;
        window[nombre] = new Proxy(original, { apply: function (_f, _esto, args) { return fn(args); } });
      };
      cambia('alert', function (a) { pregunta('alert', texto(a[0])); });
      cambia('confirm', function (a) { return !!pregunta('confirm', texto(a[0])).ok; });
      cambia('prompt', function (a) {
        var r = pregunta('prompt', texto(a[0]), a.length > 1 ? texto(a[1]) : '');
        return r.ok ? String(r.valor == null ? '' : r.valor) : null;
      });
    }
  });
} catch (e) { /* nada */ }

// --- Ocultado genérico por clase e id (`##.anuncio`, ver genericosPara en adblock.js) ---
// Como uBlock y Brave: se apuntan las clases e ids que van apareciendo y se
// pregunta a main, en tandas de 100 ms y solo por los NUEVOS, qué reglas les
// tocan. Todo corre en el mundo aislado de este preload: la página no ve el
// observador ni nada nuevo en window. No se activa donde las listas lo apagan
// (`generichide`, YouTube incluido) ni con el sitio en la lista blanca.
if (ARRANQUE.genericos) {
  try {
    const vistas = new Set();   // 'c' + clase / 'i' + id ya preguntados
    let clases = [], ids = [], tanda = 0;
    const apunta = (el) => {
      const id = el.id;
      if (id && typeof id === 'string' && !vistas.has('i' + id)) { vistas.add('i' + id); ids.push(id); }
      const cl = el.classList;
      if (cl) for (let i = 0; i < cl.length; i++) if (!vistas.has('c' + cl[i])) { vistas.add('c' + cl[i]); clases.push(cl[i]); }
    };
    const recorre = (raiz) => {
      if (raiz.nodeType !== 1) return;
      apunta(raiz);
      const hijos = raiz.querySelectorAll('[id],[class]');
      for (let i = 0; i < hijos.length; i++) apunta(hijos[i]);
    };
    const envia = () => {
      tanda = 0;
      const c = clases, d = ids;
      clases = []; ids = [];
      ipcRenderer.invoke('adblock:genericos', c, d).then((sel) => {
        for (let i = 0; i < sel.length; i += 200) webFrame.insertCSS(sel.slice(i, i + 200).join(',') + '{display:none !important}');
      }).catch(() => {});
    };
    const programa = () => { if (!tanda && (clases.length || ids.length)) tanda = setTimeout(envia, 100); };
    const obs = new MutationObserver((cambios) => {
      for (const m of cambios) {
        if (m.type === 'attributes') apunta(m.target);
        else for (const n of m.addedNodes) recorre(n);
      }
      programa();
    });
    document.addEventListener('DOMContentLoaded', () => {
      recorre(document.documentElement);
      programa();
      obs.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'id'] });
    }, { once: true });
  } catch (e) { /* nada */ }
}

// --- Identidad coherente del navegador (client hints) ---
// main ya reescribe las cabeceras Sec-CH-UA, pero eso no basta: los antifraude
// leen TAMBIÉN navigator.userAgentData desde JavaScript, y ahí Chromium seguía
// anunciándose sin la marca "Google Chrome" mientras el UA decía ser Chrome. Esa
// contradicción es lo que dejaba el Turnstile de Cloudflare girando sin fin en
// cualquier web, sin poder completar ninguna verificación.
// Va en document_start y en TODOS los sitios a propósito: la incoherencia no era
// de una web concreta. Se mantiene el objeto original para todo lo demás
// (plataforma, móvil, arquitectura) y solo se corrigen las marcas.
try {
  const hints = ARRANQUE.hints;
  if (hints && hints.lista) {
    contextBridge.executeInMainWorld({
      func: function (h) {
        try {
          var d = navigator.userAgentData;
          if (!d) return;
          var alta = d.getHighEntropyValues.bind(d);
          var falso = {
            brands: h.lista,
            mobile: d.mobile,
            platform: d.platform,
            toJSON: function () { return { brands: h.lista, mobile: d.mobile, platform: d.platform }; },
            getHighEntropyValues: function (claves) {
              return alta(claves).then(function (v) {
                if (v.brands) v.brands = h.lista;
                if (v.fullVersionList) v.fullVersionList = h.listaCompleta;
                return v;
              });
            }
          };
          Object.defineProperty(navigator, 'userAgentData', {
            configurable: true, enumerable: true, get: function () { return falso; }
          });
        } catch (e) { /* si no se puede, se queda el original */ }
      },
      args: [hints]
    });
  }
} catch (e) { /* nada */ }

// --- window.chrome completo, SOLO en las páginas de inicio de sesión de Google ---
// Usuarios sin poder entrar en su cuenta de Google ni en YouTube: Google corta en
// accounts.google.com con "No se ha podido iniciar sesión — Es posible que este
// navegador o esta aplicación no sean seguros" (rrk=46 en la URL). Causa (la misma
// que encontraron otros navegadores Electron, Zenium PR #142): Electron da a las
// páginas un `window.chrome = {}` pelado, y un UA de Chrome con un `window.chrome`
// sin `app` / `csi` / `loadTimes` es la marca con la que Google reconoce un
// navegador incrustado.
// MEDIDO el 2026-09-26 (perfil nuevo, mismo correo inexistente en el paso del
// correo): sin este bloque -> /v3/signin/rejected?...&rrk=46; con él -> sigue el
// flujo normal ("No se ha podido encontrar esta cuenta", o sea, Google ya evalúa
// la cuenta en vez de vetar el navegador).
// Es el mismo objeto que se retiró el 2026-08-30 (puntos 1 y 6 de abajo) porque el
// WAF de Amazon (IMDb) lo tomaba por sospechoso y sacaba el captcha de imágenes.
// Por eso vuelve SOLO aquí: únicamente en los hosts del login de Google, donde
// sin él no se puede entrar, y en ninguna otra web. No ampliar la lista a otros
// sitios sin medirlo antes (lección de Amazon).
// Solo se rellena el `window.chrome` que ya trae Electron: si no existe, no se
// inventa. Orden de miembros como en Chrome: app, csi, loadTimes y luego lo que
// hubiera.
const HOSTS_LOGIN_GOOGLE = ['accounts.google.com', 'accounts.youtube.com'];
if (HOSTS_LOGIN_GOOGLE.indexOf(location.hostname) !== -1) {
  try {
    contextBridge.executeInMainWorld({
      func: function () {
        try {
          var c = window.chrome;
          if (!c || typeof c !== 'object' || c.app) return;
          // Tiempos de la navegación en el formato de Chrome, calculados al
          // llamarlas (en document_start aún no existen).
          var nav = function () {
            var e = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
            return e || {};
          };
          var origen = performance.timeOrigin || Date.now();
          var seg = function (ms) { return ms ? (origen + ms) / 1000 : 0; };
          var app = {
            isInstalled: false,
            InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
            RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
            getDetails: function getDetails() { return null; },
            getIsInstalled: function getIsInstalled() { return false; },
            installState: function installState(cb) {
              if (typeof cb === 'function') setTimeout(function () { cb('not_installed'); }, 0);
            },
            runningState: function runningState() { return 'cannot_run'; }
          };
          var csi = function csi() {
            var n = nav();
            return {
              startE: Math.round(origen),
              onloadT: n.loadEventEnd ? Math.round(origen + n.loadEventEnd) : 0,
              pageT: performance.now(),
              tran: 15
            };
          };
          var loadTimes = function loadTimes() {
            var n = nav();
            var proto = n.nextHopProtocol || '';
            var spdy = proto === 'h2' || proto === 'h3' || proto.indexOf('quic') === 0;
            var pintado = 0;
            try {
              var p = performance.getEntriesByName('first-paint')[0];
              if (p) pintado = seg(p.startTime);
            } catch (e) { /* nada */ }
            return {
              requestTime: seg(n.requestStart || 0.001),
              startLoadTime: seg(n.startTime || 0.001),
              commitLoadTime: seg(n.responseStart),
              finishDocumentLoadTime: seg(n.domContentLoadedEventEnd),
              finishLoadTime: seg(n.loadEventEnd),
              firstPaintTime: pintado,
              firstPaintAfterLoadTime: 0,
              navigationType: n.type === 'reload' ? 'Reload' : n.type === 'back_forward' ? 'BackForward' : 'Other',
              wasFetchedViaSpdy: spdy,
              wasNpnNegotiated: spdy,
              npnNegotiatedProtocol: spdy ? proto : 'unknown',
              wasAlternateProtocolAvailable: false,
              connectionInfo: proto || 'http/1.1'
            };
          };
          // Para dejar app/csi/loadTimes delante, se sacan los miembros que ya
          // hubiera y se vuelven a poner detrás, con sus descriptores.
          var previos = [];
          Object.getOwnPropertyNames(c).forEach(function (k) {
            var d = Object.getOwnPropertyDescriptor(c, k);
            if (d && d.configurable) { previos.push([k, d]); delete c[k]; }
          });
          var pon = function (k, v) {
            Object.defineProperty(c, k, { value: v, writable: true, enumerable: true, configurable: true });
          };
          pon('app', app);
          pon('csi', csi);
          pon('loadTimes', loadTimes);
          previos.forEach(function (p) { Object.defineProperty(c, p[0], p[1]); });
        } catch (e) { /* si no se puede, se queda el de Electron */ }
      },
      args: []
    });
  } catch (e) { /* nada */ }
}

// --- Piezas de Chromium que Electron no trae y que delatan al navegador ---
// Comparado señal a señal con el Chrome instalado en la misma máquina, quedaban
// cuatro diferencias. No son cosmética: un navegador que dice ser Chrome y no se
// comporta como tal falla en webs que husmean el entorno, y una de ellas era un
// fallo de verdad (lo de las notificaciones, abajo).
//   1. (RETIRADO el 2026-08-30) Aquí se fabricaba un window.chrome con app, csi
//      y loadTimes. Medido contra el WAF de Amazon: era JUSTO ESO lo que hacía
//      que IMDb mandara el captcha de imágenes en vez del reto silencioso. Ver
//      el comentario largo donde estaba el bloque. MATIZ (2026-09-26): vuelve
//      SOLO en accounts.google.com / accounts.youtube.com (bloque de arriba),
//      porque sin él Google no deja iniciar sesión; en el resto de webs sigue
//      sin existir.
//   2. screen.colorDepth daba 32; Chrome en Windows siempre dice 24.
//   3. navigator.languages iba al revés ("es,es-ES" en vez de "es-ES,es").
//   4. Notification.permission decía "denied" cuando en realidad estaba SIN
//      decidir: Naviris pregunta al usuario, pero la web leía "denegado" y ni
//      lo intentaba, así que el diálogo no salía nunca. Ahora dice la verdad
//      ('prompt' mientras no haya decisión guardada para ese sitio).
// Repaso del 2026-08-24, midiendo otra vez contra Chrome 151 y Opera GX 134 en
// la misma máquina (169 señales; quedaban 12 diferencias reales). Lo que se
// corrige aquí, además de lo de arriba:
//   5. permissions.query() decía "denied" para cámara, micrófono, ubicación,
//      portapapeles y MIDI cuando en realidad estaban SIN decidir. Es el mismo
//      fallo del punto 4, que solo se había arreglado para las notificaciones,
//      y tiene el mismo precio: la web ve "denegado" y ni pide el permiso, así
//      que el diálogo de Naviris no sale y no hay forma de concederlo.
//   6. (RETIRADO con el punto 1: iba de afinar el window.chrome inventado. Lo
//      que queda de él es el bloque solo-Google de arriba.)
//   7. storage.estimate() devolvía el hueco libre del disco entero (197 GB
//      aquí); Chrome y Opera GX topan en 10 GB. Además de ser una diferencia,
//      es una fuga de información del equipo.
// (PERMISOS_WEB está al principio del archivo: su estado llega con ARRANQUE.)
try {
  const idiomas = ARRANQUE.idiomas || [];
  const permisos = {};
  for (const nombreWeb of Object.keys(PERMISOS_WEB)) {
    const estado = (ARRANQUE.permisos || {})[PERMISOS_WEB[nombreWeb]];
    permisos[nombreWeb] = estado === 'allow' ? 'granted' : estado === 'block' ? 'denied' : 'prompt';
  }
  contextBridge.executeInMainWorld({
    func: function (permisos, idiomas) {
      try {
        var t0 = Date.now();
        var estadoNotif = permisos.notifications;
        /* AQUI HABIA UN `window.chrome` DE MENTIRA (loadTimes, csi, app) y se
           quito el 2026-08-30 porque hacia justo lo contrario de lo que
           pretendia. Se puso en agosto a ojo, para "parecer mas Chrome" ante el
           Turnstile de Cloudflare — que nunca llego a pasar por eso.

           MEDIDO contra el WAF de Amazon (IMDb), que responde con una cabecera
           `x-amzn-waf-action` y da un veredicto limpio sin gastar ningun reto:

             Naviris con este bloque  -> action=captcha   (HTTP 405) muro visual
             Naviris sin este bloque  -> action=challenge (HTTP 202) entra sola
             Chrome de verdad         -> action=challenge (HTTP 202) entra sola
             Electron pelado          -> sin accion, entra directo

           Dos rondas alternadas de cada, con perfil nuevo. O sea: el `chrome`
           fabricado a mano es lo que lo delataba. Tiene sentido: sus funciones
           no son codigo nativo y ese objeto es de lo primero que miran los
           antifraude. Un navegador que NO trae `window.chrome` es raro; uno que
           trae uno falso es sospechoso, que es peor.

           No volver a inventarlo AQUI (para todas las webs). Si algun dia hace
           falta en general, tendria que venir de Chromium, no de aqui.

           MATIZ del 2026-09-26: si hizo falta en un sitio concreto. Sin
           `app`/`csi`/`loadTimes`, Google rechaza el inicio de sesion ("este
           navegador o esta aplicacion no son seguros", rrk=46). Por eso hay un
           bloque aparte, al principio del archivo, que lo rellena SOLO en
           accounts.google.com y accounts.youtube.com. Fuera de esos hosts todo
           sigue como dice este comentario. */
        try {
          // Chrome topa la cuota que informa; Electron soltaba el disco real.
          var TOPE = 10 * 1024 * 1024 * 1024;
          if (navigator.storage && navigator.storage.estimate) {
            var estimar = navigator.storage.estimate.bind(navigator.storage);
            navigator.storage.estimate = function () {
              return estimar().then(function (r) {
                var o = {};
                for (var k in r) o[k] = r[k];
                if (typeof o.quota === 'number') o.quota = Math.min(o.quota, TOPE);
                return o;
              });
            };
          }
        } catch (e) { /* nada */ }
        try {
          Object.defineProperty(screen, 'colorDepth', { configurable: true, get: function () { return 24; } });
          Object.defineProperty(screen, 'pixelDepth', { configurable: true, get: function () { return 24; } });
        } catch (e) { /* nada */ }
        try {
          // Los idiomas los manda main, que es quien construye la cabecera
          // Accept-Language: así navigator.language, navigator.languages y la
          // cabecera cuentan los tres la misma historia. Antes language decía
          // "es" mientras languages decía "es-ES,es".
          var orden = (idiomas && idiomas.length) ? idiomas.slice() : (navigator.languages || []).slice();
          if (orden.length) {
            Object.defineProperty(navigator, 'languages', { configurable: true, get: function () { return Object.freeze(orden.slice()); } });
            Object.defineProperty(navigator, 'language', { configurable: true, get: function () { return orden[0]; } });
          }
        } catch (e) { /* nada */ }
        if (estadoNotif && typeof Notification !== 'undefined') {
          var real = estadoNotif === 'granted' ? 'granted' : estadoNotif === 'denied' ? 'denied' : 'default';
          try { Object.defineProperty(Notification, 'permission', { configurable: true, get: function () { return real; } }); } catch (e) { /* nada */ }
        }
        try {
          // Un PermissionStatus de verdad hereda de EventTarget: hay webs que
          // le enganchan onchange y explotarían con un objeto plano.
          // Con un Proxy, y no una función nuestra: su texto sigue siendo «[native code]».
          navigator.permissions.query = new Proxy(navigator.permissions.query, { apply: function (nativa, yo, args) {
            var nombre = args[0] && args[0].name;
            if (nombre && Object.prototype.hasOwnProperty.call(permisos, nombre)) {
              var et = new EventTarget();
              et.name = nombre;
              et.state = permisos[nombre];
              et.onchange = null;
              return Promise.resolve(et);
            }
            return Reflect.apply(nativa, navigator.permissions, args);
          } });
        } catch (e) { /* nada */ }
      } catch (e) { /* si algo falla, se queda como estaba */ }
    },
    args: [permisos, idiomas]
  });
} catch (e) { /* nada */ }



// --- X/Twitter: muro de verificación de edad ("contenido no apto para menores") ---
// X decide si taparlo con el interruptor rweb_age_assurance_flow_enabled, que viaja en
// el window.__INITIAL_STATE__ del HTML; su lector es `customOverrides[clave] ??
// user.config[clave].value`, así que basta fijar la clave en customOverrides ANTES de
// que corra el script inline de X (después, X ya ha borrado __INITIAL_STATE__).
// Aquí NO sirve el truco del <script> que usa YouTube más abajo: la CSP de x.com lleva
// nonce y lo rechaza. Y tampoco el depurador de Electron desde el proceso principal:
// con el Modo agente encendido el depurador es del agente externo y el parche se
// quedaba sin aplicar (era justo el fallo de v2.7.3-dev.9). executeInMainWorld evalúa
// en el mundo principal en document_start sin tocar la CSP ni el depurador: funciona
// siempre. La consulta del ajuste es síncrona a propósito — a document_start no hay
// tiempo para un ida y vuelta asíncrono — y solo ocurre en x.com/twitter.com.
if (/(^|\.)(x\.com|twitter\.com)$/.test(location.hostname)) {
  try {
    if (ipcRenderer.sendSync('x:age-gate-on')) {
      contextBridge.executeInMainWorld({
        func: function () {
          var v;
          try {
            Object.defineProperty(window, '__INITIAL_STATE__', {
              configurable: true,
              enumerable: true,
              get: function () { return v; },
              set: function (n) {
                try { n.featureSwitch.customOverrides['rweb_age_assurance_flow_enabled'] = false; } catch (e) {}
                v = n;
              }
            });
          } catch (e) { /* nada */ }
        }
      });
    }
  } catch (e) { /* nada */ }
  // --- Videos con tarjeta de sitio web: se reproducen aquí, sin abrir la web ---
  // En los anuncios y posts con "video website card" (tarjeta unificada
  // video_website), X tapa el video con un enlace a la web del anunciante: haces
  // clic para verlo y se te abre otra pestaña. Medido el 2026-11-03 en x.com
  // (cliente nuevo, sin sesión): el reproductor lleva encima un
  // <a href="https://…" target="_blank" class="absolute inset-0"> que ocupa todo el
  // video. Aquí ese clic se queda en el video: pausa o reanuda. Si el enlace envuelve
  // al reproductor en vez de taparlo (o va por t.co), vale igual. Las de app
  // (video_app) ya traen un reproductor normal y no se tocan. El título y el "De sitio.com" de debajo siguen abriendo la web, igual que
  // los enlaces normales, las tarjetas sin video y el clic con Ctrl o con la rueda.
  // Va por el DOM y no podando la tarjeta: en el cliente nuevo de X el enlace no sale
  // del componente "media" sino de la tarjeta entera (si falta, usa la URL del título),
  // así que quitárselo no sirve y quitarlas todas borra la tarjeta con su video.
  // Escucha en `window` en fase de captura, antes que X, desde el mundo aislado del
  // preload: la página no lo ve y no hace falta tocar ninguna función suya.
  window.addEventListener('click', function (e) {
    const v = videoTapadoPorEnlace(e);
    if (!v) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (v.paused) v.play().catch(() => {}); else v.pause();
  }, true);
}
// El <video> que tapa un enlace a otro sitio cuando el clic cae justo encima del
// video; si no es eso, null. El enlace puede envolver al reproductor o estar
// encima como hermano (lo que hace X hoy): se busca el único video del bloque.
function videoTapadoPorEnlace(e) {
  if (!e.isTrusted || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return null;
  const t = e.target;
  const a = t && t.closest && t.closest('a[href]');
  if (!a) return null;
  // Los controles del reproductor (silenciar, pantalla completa…) siguen a lo suyo
  const control = t.closest('button, [role="button"], [role="slider"], input');
  if (control && a.contains(control)) return null;
  let u;
  try { u = new URL(a.href, location.href); } catch (err) { return null; }
  if (!/^https?:$/.test(u.protocol) || /(^|\.)(x\.com|twitter\.com)$/.test(u.hostname)) return null;
  let v = a.querySelector('video');
  for (let p = a.parentElement, i = 0; !v && p && i < 4; p = p.parentElement, i++) {
    const vs = p.querySelectorAll('video');
    if (vs.length > 1) return null;
    if (vs.length === 1) v = vs[0];
  }
  if (!v) return null;
  const r = v.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return null;
  return v;
}
// --- Passkeys bloqueadas: la página no ve autenticador de plataforma ---
// Con el ajuste blockPasskeys, main.js registra un autenticador virtual (por
// el depurador interno) para que WebAuthn no invoque Windows Hello. Pero con
// el MODO AGENTE activo ese depurador lo usa el agente externo y el virtual
// no se registra: Chromium anunciaba Windows Hello de verdad y Microsoft
// arrancaba solo el inicio con clave de acceso, que aquí no se completa —
// "No pudimos iniciar su sesión… clave de acceso" (Dosa, 2026-09-19, con
// modo agente puesto). Esto no depende del depurador: se responde que no
// hay autenticador de plataforma ni relleno automático de passkeys, y los
// sitios ofrecen contraseña o código. En TODOS los sitios, como el ajuste.
try {
  if (ARRANQUE.passkeys) {
    contextBridge.executeInMainWorld({
      func: function (traeGesto) {
        try {
          var P = window.PublicKeyCredential; if (!P) return;
          var no = function () { return Promise.resolve(false); };
          P.isUserVerifyingPlatformAuthenticatorAvailable = no;
          P.isConditionalMediationAvailable = no;
          if (P.getClientCapabilities) P.getClientCapabilities = function () { return Promise.resolve({}); };
          /* Y si una web insiste SIN que hayas tocado nada, tampoco. X pedía la
             clave de paso de x.com por su cuenta, a menudo desde una pestaña
             de fondo, y el cuadro de Windows Hello salía una y otra vez encima
             de lo que estuvieras viendo (Dosa, 2026-12-15, «me tiene harto»).
             Justo después de un clic o una tecla en la página sigue pasando.
             Y UNA vez al cargar, si a la página has llegado tocando la
             anterior: Microsoft (Outlook) no la pide donde eliges «cara,
             huella o PIN», sino en la página siguiente, y sin esto se quedaba
             fuera (Dosa, 2026-12-25). X no: es la que la pedía sola. */
          var C = window.CredentialsContainer && window.CredentialsContainer.prototype;
          if (C && typeof C.get === 'function') {
            C.get = new Proxy(C.get, { apply: function (f, esto, args) {
              var o = args[0], ua = navigator.userActivation;
              if (o && o.publicKey && !(ua && ua.isActive)) {
                if (!traeGesto || o.mediation === 'conditional' || performance.now() > 15000) return Promise.reject(new DOMException('La página pidió una clave de paso sin que el usuario hiciera nada.', 'NotAllowedError'));
                traeGesto = false;
              }
              return Reflect.apply(f, esto, args);
            } });
          }
        } catch (e) { /* nada */ }
      },
      args: [!!ARRANQUE.gesto && !/(^|\.)(x|twitter)\.com$/.test(location.hostname)]
    });
  }
} catch (e) { /* nada */ }

// --- MOOVIN: pase de la biblioteca ---
// La biblioteca de MOOVIN es privada: su worker no suelta ni el catálogo
// ni un solo archivo sin pase. Naviris lo recuerda a nivel de navegador y lo pone
// ANTES de que corra la página (de ahí executeInMainWorld en document_start), así
// que aquí la pantalla del pase no llega a verse. Si la persona lo escribe a mano
// en la página, se guarda solo para las próximas veces, incluso si luego borra los
// datos del sitio. El pase no llega a ningún otro dominio: main.js solo lo entrega
// y solo lo acepta desde https://moovin.live.
// Solo moovin.live y por https: iris.it.com caducó y lo sirve un tercero, y por
// http la página la puede falsificar cualquiera en la misma red (ver esMoovin en main.js).
const enMoovin = location.protocol === 'https:' && /(^|\.)moovin\.live$/.test(location.hostname);
if (enMoovin) {
  try {
    /* DESDE 2.7.10-dev.4 Naviris YA NO ENTREGA EL PASE NI LA CLAVE DE LA APP.
       Las dos abrian la biblioteca a cualquiera que usara Naviris, que es
       justo lo que Dosa pidio quitar. En su lugar se ofrece una sola funcion
       que devuelve una prueba firmada de QUE CUENTA de Naviris es esta; MOOVIN
       la cambia por la sesion de la cuenta que este atada a ella, y si no hay
       ninguna enseña su pantalla de entrada de siempre.

       El token de la cuenta no pasa por aqui: la prueba la pide el main al
       worker y lo unico que llega al mundo de la pagina es la cadena firmada,
       que dura dos minutos y no dice ni el correo.

       Se expone con exposeInMainWorld y no con executeInMainWorld porque la
       funcion tiene que seguir hablando con ipcRenderer: executeInMainWorld
       serializa el cuerpo y alli dentro no existe. */
    contextBridge.exposeInMainWorld('__navMoovinIdentidad',
      () => ipcRenderer.invoke('moovin:identidad').catch(() => ''));
  } catch (e) { /* nada */ }
}

// --- YouTube: el muro anti-bloqueador, el arranque a 0:00 y la poda de respaldo ---
// Los anuncios del reproductor los quitan los scriptlets de las listas (arriba):
// json-prune, json-prune-fetch-response/xhr-response, trusted-replace-*-response
// y set ytInitialPlayerResponse.*, los mismos que usan uBlock y Brave. Este bloque
// ya NO poda por su cuenta cuando esos scriptlets llegan: lo hacía además de
// ellos, y eso era doble trabajo en cada JSON.parse de YouTube y, peor, una
// diferencia con uBlock que la página puede ver (Response.prototype.json dejaba
// de ser nativa; medido el 03/11/2026 con la batería e2e, prueba "huellas").
// La poda propia queda solo de RESPALDO, para cuando el motor aún no tiene
// scriptlets que dar (primer arranque, antes de bajar las listas). Cubre las tres
// vías por las que llega la respuesta del player:
//   1. ytInitialPlayerResponse embebido en el HTML (primera carga, con URL directa).
//   2. fetch(...).json()  -> Response.prototype.json.
//   3. XHR + JSON.parse   -> buena parte de /youtubei/v1/player viaja así.
// Se inyecta con contextBridge.executeInMainWorld, no con un <script> inline: el
// <script> dependía de que main.js borrase la CSP de YouTube entera (un debilitamiento
// real de seguridad) y aun así podía fallar en silencio. Ver el bloque de X arriba.
if (/(^|\.)youtube(-nocookie)?\.com$/.test(location.hostname)) {
  try {
    // El interruptor del adblock Y la lista blanca (ver 'preload:arranque').
    if (ARRANQUE.bloqueo) {
      // Nombre del evento con el que el mundo de la página avisa del muro: uno
      // nuevo por documento, porque la página también puede escuchar `document`
      // y un nombre fijo ("naviris-yt-muro") era una firma del navegador.
      const EVENTO_MURO = 'e' + Math.random().toString(36).slice(2, 10);
      contextBridge.executeInMainWorld({
        args: [EVENTO_MURO, !ARRANQUE.scriptlets],
        func: function (EVENTO_MURO, podar) {
          // Sin marca global (`window.__navYT`) para no inyectarse dos veces: el
          // preload corre una sola vez por documento, así que no hacía falta, y
          // una variable con ese nombre la puede leer cualquier script de YouTube.
          // Poda de respaldo, solo sin scriptlets (ver arriba).
          if (podar) (function () {
            // Qué se quita y dónde, alineado con lo que hace hoy uBlock Origin:
            // - En las respuestas de /youtubei/v1/player (fetch y XHR, o sea
            //   Response.json y JSON.parse), solo adPlacements y adSlots. uBlock dejó
            //   de podar playerAds ahí: lo desactivó el 24-jul-2025 y lo retiró de
            //   todas sus reglas de fetch/XHR el 6-nov-2025. Naviris lo seguía
            //   quitando, y con él adBreakHeartbeatParams y adParams, que uBlock
            //   tampoco toca. Cada campo que falta aquí y no falta con uBlock es una
            //   señal más con la que YouTube puede reconocer el bloqueador (la
            //   lección de Amazon: no inventar señales sin medirlas).
            // - En ytInitialPlayerResponse, la respuesta embebida en el HTML de la
            //   carga inicial, sí se anulan los tres, como hace uBlock con
            //   `set ytInitialPlayerResponse.playerAds undefined`.
            var AD_PLAYER = ['adPlacements', 'adSlots'];
            var AD_INICIAL = ['adPlacements', 'adSlots', 'playerAds'];
            // Poda acotada en profundidad. Antes solo miraba la raíz y un nivel
            // (o.playerResponse, y solo si era objeto), así que las respuestas donde
            // el player response viene anidado —o como CADENA JSON, que es como lo
            // sirven las rutas de Shorts— no se tocaban.
            function prune(o, prof, campos) {
              try {
                if (!o || typeof o !== 'object' || prof > 4) return o;
                for (var i = 0; i < campos.length; i++) if (campos[i] in o) delete o[campos[i]];
                if (typeof o.playerResponse === 'string' && (o.playerResponse.indexOf('adPlacements') !== -1 || o.playerResponse.indexOf('adSlots') !== -1)) {
                  try { o.playerResponse = JSON.stringify(prune(JSON.parse(o.playerResponse), prof + 1, campos)); } catch (e) { /* nada */ }
                }
                var claves = ['playerResponse', 'playerResponses', 'watchNextResponse', 'contents', 'onResponseReceivedEndpoints'];
                for (var k = 0; k < claves.length; k++) {
                  var v = o[claves[k]];
                  if (v && typeof v === 'object') {
                    if (Array.isArray(v)) { for (var j = 0; j < v.length; j++) prune(v[j], prof + 1, campos); }
                    else prune(v, prof + 1, campos);
                  }
                }
              } catch (e) { /* nada */ }
              return o;
            }
            // Huele a respuesta de player antes de gastar un JSON.parse/stringify.
            function sospechosa(s) {
              return typeof s === 'string' && s.length > 3000 &&
                (s.indexOf('adPlacements') !== -1 || s.indexOf('adSlots') !== -1);
            }
            // Se engancha la Response y no fetch, así que da igual cómo se pidió:
            // con una URL o con fetch(new Request(...)), que es como YouTube pide
            // /youtubei/v1/player en algunas cuentas desde agosto. Comprobado el
            // 2026-10-07 con un fetch(new Request(...)) real a /youtubei/v1/player.
            // Con Proxy y no con una función nuestra, como hace uBlock: así
            // JSON.parse.toString() sigue diciendo "[native code]" y conserva su
            // nombre y su length (2). Una función normal se distinguía a simple
            // vista, y cada diferencia con uBlock es algo con lo que YouTube puede
            // reconocer el bloqueador.
            try {
              Response.prototype.json = new Proxy(Response.prototype.json, {
                apply: function (fn, yo, args) {
                  return Reflect.apply(fn, yo, args).then(function (d) { return prune(d, 0, AD_PLAYER); });
                }
              });
            } catch (e) { /* nada */ }
            try {
              JSON.parse = new Proxy(JSON.parse, {
                apply: function (fn, yo, args) {
                  var r = Reflect.apply(fn, yo, args);
                  try { if (sospechosa(args[0])) return prune(r, 0, AD_PLAYER); } catch (e) { /* nada */ }
                  return r;
                }
              });
            } catch (e) { /* nada */ }
            // No hace falta hookear XMLHttpRequest: la vía XHR acaba en
            // JSON.parse(xhr.responseText), que ya está cubierto arriba. Parchear
            // además el propio XHR obligaría a registrar un listener en send(), que
            // corre DESPUÉS del onreadystatechange que la página haya asignado antes:
            // llegaríamos tarde justo en el caso que queríamos cubrir.
            // Respuesta embebida: se poda la que YA esté puesta (puede haberse asignado
            // antes que nosotros) y se deja el setter para la que venga.
            try {
              var _v;
              try { if (window.ytInitialPlayerResponse) _v = prune(window.ytInitialPlayerResponse, 0, AD_INICIAL); } catch (e) { /* nada */ }
              Object.defineProperty(window, 'ytInitialPlayerResponse', {
                configurable: true,
                get: function () { return _v; },
                set: function (n) { _v = prune(n, 0, AD_INICIAL); }
              });
            } catch (e) { /* nada */ }
          })();
          // Vídeos con anuncio cosido en el servidor (SSAP, `daiConfig`): al
          // podarles los campos de anuncio, el reproductor se queda en
          // "unstarted" (estado -1) esperando un anuncio que ya no está y el
          // video aparece cargado pero en pausa a 0:00 (Dosa, con cuenta,
          // 2026-09-19; playVideo() lo arranca y nadie lo vuelve a pausar).
          // Se vigila cada carga: si a los 1,5 s sigue sin arrancar y la
          // pestaña se ve, se le da al play UNA vez por video.
          try {
            var ultimo = '';
            function arranca() {
              try {
                var p = document.getElementById('movie_player');
                if (!p || !p.getPlayerState || document.visibilityState !== 'visible') return;
                var vid = (new URLSearchParams(location.search)).get('v') || location.pathname;
                if (vid === ultimo || location.pathname.indexOf('/watch') !== 0) return;
                if (p.getPlayerState() !== -1) { ultimo = vid; return; }
                var r = p.getPlayerResponse && p.getPlayerResponse();
                if (r && r.playabilityStatus && r.playabilityStatus.status !== 'OK') { ultimo = vid; return; }
                ultimo = vid; p.playVideo();
              } catch (e) { /* nada */ }
            }
            var vigila = function () { setTimeout(arranca, 1500); setTimeout(arranca, 4000); };
            window.addEventListener('yt-navigate-finish', vigila);
            if (document.readyState === 'complete') vigila(); else window.addEventListener('load', vigila);
          } catch (e) { /* nada */ }
          // El muro anti-bloqueador DENTRO del reproductor. A las cuentas que
          // YouTube marca por usar bloqueador les contesta el player, en una parte
          // de las peticiones, con playabilityStatus ERROR +
          // errorScreen.enforcementMessageViewModel: "Los bloqueadores de anuncios
          // no están permitidos en YouTube" se pinta en el hueco del video
          // (ytd-watch-flexy[player-unavailable], #error-screen) y debajo no hay
          // video. Como sale solo en una parte de las peticiones, se vuelve a pedir
          // el video UNA vez por video y pestaña, recargando la página. Recargar y
          // no navegar por dentro de YouTube (yt-navigate al mismo watch?v=): eso
          // no vuelve a pedir nada. Medido el 2026-10-07 con el búfer de resource
          // timing vacío: 0 peticiones a /youtubei/v1/player y a /next; YouTube
          // repone los datos que ya tenía, que con un muro de verdad son el muro.
          // Si el muro vuelve, se deja a la vista —borrarlo o taparlo deja una caja
          // negra, y YouTube lo detecta— y se avisa a la interfaz, que ofrece la
          // lista blanca.
          // Solo ese muro: UNPLAYABLE, un video privado o un player atascado no
          // son esto y no se tocan (lo atascado es cosa del scriptlet
          // serverContract de las listas).
          try {
            var CLAVE_MURO = '__navMuro';   // videos ya reintentados en esta pestaña: sobrevive a la recarga
            var esperaMuro = null, avisadoMuro = '', flexyMuro = null, saliendoMuro = false;
            var vidMuro = function () { return (new URLSearchParams(location.search)).get('v') || ''; };
            var reintentados = function () { try { return JSON.parse(sessionStorage.getItem(CLAVE_MURO) || '[]') || []; } catch (e) { return []; } };
            var hayMuro = function () {
              if (location.pathname.indexOf('/watch') !== 0) return false;
              var f = document.querySelector('ytd-watch-flexy');
              if (!f || !f.hasAttribute('player-unavailable')) return false;
              var ps = null;
              try { var pd = (f.polymerController && f.polymerController.playerData) || f.playerData; ps = pd && pd.playabilityStatus; } catch (e) { /* nada */ }
              if (ps) return ps.status === 'ERROR' && !!(ps.errorScreen && ps.errorScreen.enforcementMessageViewModel);
              // Sin los datos a mano vale el componente, que YouTube pinta justo a partir de ellos.
              var es = f.querySelector('#error-screen');
              return !!(es && !es.hidden && es.querySelector('ytd-enforcement-message-view-model'));
            };
            var avisaMuro = function (vid) {
              // Una página oculta (la ventana minimizada) no avisa: lo hará al
              // mostrarse (visibilitychange). Las pestañas de fondo las filtra la
              // interfaz, porque ahí visibilityState sigue diciendo "visible".
              if (avisadoMuro === vid || document.visibilityState !== 'visible') return;
              avisadoMuro = vid;
              document.dispatchEvent(new CustomEvent(EVENTO_MURO));
            };
            var revisaMuro = function () {
              try {
                // La página que se va no hace nada. Al descargarse dispara un
                // visibilitychange en el que visibilityState aún dice "visible"
                // (medido el 2026-10-07: justo tras el pagehide de la recarga del
                // reintento), y avisaba del muro con el video ya sonando en la
                // página nueva.
                if (saliendoMuro || !hayMuro()) return;
                var vid = vidMuro(); if (!vid) return;
                if (reintentados().indexOf(vid) !== -1) { avisaMuro(vid); return; }
                if (esperaMuro && esperaMuro.vid === vid) return;
                if (esperaMuro) clearTimeout(esperaMuro.t);
                // 2 s antes de recargar: el scriptlet de las listas puede estar
                // volviendo a pedir el video por su cuenta. Si en ese rato se va
                // player-unavailable (el observador de abajo), no se hace nada.
                esperaMuro = { vid: vid, t: setTimeout(function () {
                  esperaMuro = null;
                  if (vidMuro() !== vid || !hayMuro()) return;
                  var lista = reintentados();
                  if (lista.indexOf(vid) !== -1) { avisaMuro(vid); return; }
                  lista.push(vid);
                  try { sessionStorage.setItem(CLAVE_MURO, JSON.stringify(lista.slice(-50))); } catch (e) { /* nada */ }
                  // Sin poder apuntarlo, recargar sería un bucle: se deja el muro y se avisa.
                  if (reintentados().indexOf(vid) === -1) { avisaMuro(vid); return; }
                  saliendoMuro = true;
                  location.reload();
                }, 2000) };
              } catch (e) { /* nada */ }
            };
            // YouTube pone el atributo al recibir la respuesta. Se vigila solo ese
            // atributo de ese elemento, sin observar el árbol de la página.
            var obsMuro = new MutationObserver(function () {
              if (esperaMuro && flexyMuro && !flexyMuro.hasAttribute('player-unavailable')) { clearTimeout(esperaMuro.t); esperaMuro = null; }
              revisaMuro();
            });
            var enganchaMuro = function () {
              var f = document.querySelector('ytd-watch-flexy');
              if (f && f !== flexyMuro) { flexyMuro = f; obsMuro.disconnect(); obsMuro.observe(f, { attributes: true, attributeFilter: ['player-unavailable'] }); }
              revisaMuro(); setTimeout(revisaMuro, 1500); setTimeout(revisaMuro, 4000);
            };
            window.addEventListener('yt-navigate-finish', enganchaMuro);
            if (document.readyState === 'complete') enganchaMuro(); else window.addEventListener('load', enganchaMuro);
            document.addEventListener('visibilitychange', revisaMuro);
            window.addEventListener('pagehide', function () { saliendoMuro = true; });
            window.addEventListener('pageshow', function () { saliendoMuro = false; });   // vuelta desde la bfcache
          } catch (e) { /* nada */ }
        }
      });
      // El aviso del muro sale del mundo de la página, que es donde se ven los
      // datos del player, y llega aquí por un evento del DOM (lo comparten los dos
      // mundos). ipcRenderer solo existe de este lado.
      document.addEventListener(EVENTO_MURO, function () {
        try { ipcRenderer.sendToHost('naviris-yt-muro', { url: location.href }); } catch (e) { /* nada */ }
      });
    }
  } catch (e) { /* nada */ }
}

// Visible en pantalla: muchas webs llevan un segundo formulario de acceso escondido
// (Namecheap, 15/12: el desplegable «Sign in» de la cabecera va ANTES que el de la
// página, y se rellenaba ese, sin que se viera nada).
function esVisible(el) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
}
function findLogin() {
  const todas = Array.from(document.querySelectorAll('input[type="password"]:not([disabled])'));
  const pass = todas.find(esVisible) || todas[0];
  if (!pass) return null;
  const scope = pass.form || document;
  // De los campos de usuario, el visible que va antes que la contraseña; si no, el visible; si no, el primero
  const candidatosUser = Array.from(scope.querySelectorAll('input[autocomplete="username"], input[autocomplete="email"], input[type="email"], input[name*="user" i], input[name*="email" i], input[id*="user" i], input[id*="email" i]'));
  const antes = (t) => !!(pass.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_PRECEDING);
  let user = candidatosUser.filter((t) => esVisible(t) && antes(t)).pop() || candidatosUser.find(esVisible) || null;
  if (!user) user = scope.querySelector('input[autocomplete="username"], input[autocomplete="email"], input[type="email"], input[name*="user" i], input[name*="email" i], input[id*="user" i], input[id*="email" i]');
  if (!user) {
    // El input de texto que precede al campo de contraseña
    const texts = Array.from(scope.querySelectorAll('input[type="text"], input[type="email"], input[type="tel"], input:not([type])'));
    user = texts.filter((t) => pass.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_PRECEDING).pop() || texts[0] || null;
  }
  return { pass, user };
}

// --- Captura al enviar el formulario ---
// La contraseña que se está usando: en un cambio de clave (actual, nueva, repetir), la nueva.
function claveEscrita() {
  const c = Array.from(document.querySelectorAll('input[type="password"]')).filter((x) => x.value && esVisible(x));
  if (c.length < 2) return c[0] || null;
  return c.find((x) => /new-password/i.test(x.autocomplete || '')) || (c.length === 2 && c[0].value === c[1].value ? c[0] : c[1]);
}
function tryCapture() {
  try {
    const t = leeTarjeta(document);
    if (t && t.number && t.expMonth && t.expYear && segura()) ipcRenderer.sendToHost('naviris-tarjeta-nueva', t);
    const pass = claveEscrita();
    const l = findLogin();
    if (!pass) {
      // Primer paso de un acceso en dos pantallas: se recuerda el usuario para cuando llegue la contraseña.
      const u = campoUsuarioSuelto();
      if (u && u.value) ipcRenderer.sendToHost('naviris-usuario', { url: location.href, username: u.value });
      return;
    }
    ipcRenderer.sendToHost('naviris-capture', {
      url: location.href,
      username: (l && l.user && l.user !== pass && l.user.value) || '',
      password: pass.value
    });
  } catch (e) { /* nada */ }
}
document.addEventListener('submit', tryCapture, true);
// Muchos accesos no envían un formulario: cuenta también el botón y la tecla Intro.
// El ojo de «mostrar contraseña» o «la olvidé» no son iniciar sesión.
const NO_ENTRA = /mostrar|ocultar|show|hide|toggle|visib|olvid|forgot|reset|cancel|cerrar|close|idioma|language|men[uú]/i;
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('button, input[type="submit"], [role="button"]');
  if (!b || !e.isTrusted) return;
  const dice = [b.textContent, b.value, b.title, b.getAttribute('aria-label')].join(' ').trim();
  if (!dice || NO_ENTRA.test(dice)) return;
  setTimeout(tryCapture, 0);
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.isTrusted && e.target && e.target.tagName === 'INPUT') setTimeout(tryCapture, 0); }, true);

// --- Copia desde un campo de contraseña, de código o de número de tarjeta ---
// Se avisa a la interfaz para que el widget Portapapeles no lo apunte en su
// historial (onWebviewMessage, canal 'naviris-copia-sensible').
const AUTOCOMPLETE_SENSIBLE = ['current-password', 'new-password', 'one-time-code', 'cc-number'];
function avisaCopiaSensible() {
  try {
    const el = document.activeElement;
    if (!el || el.tagName !== 'INPUT') return;
    const ac = String(el.getAttribute('autocomplete') || '').trim().toLowerCase().split(/\s+/).pop();
    if (!AUTOCOMPLETE_SENSIBLE.includes(ac)) return;
    // Tipos como number no exponen la selección: entonces va el valor entero.
    const ini = el.selectionStart, fin = el.selectionEnd;
    const texto = ini != null && fin != null ? el.value.slice(ini, fin) : el.value;
    if (texto) ipcRenderer.sendToHost('naviris-copia-sensible', texto);
  } catch (e) { /* nada */ }
}
window.addEventListener('copy', avisaCopiaSensible, true);
window.addEventListener('cut', avisaCopiaSensible, true);

// --- Campo con algo guardado que ofrecer: usuario, contraseña o tarjeta ---
// La interfaz pinta la lista debajo (src/renderer/autorrelleno.js); de aquí solo
// sale dónde está el campo y de qué tipo es. La página no se entera de nada.
const segura = () => location.protocol === 'https:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
// El campo de usuario de una pantalla que aún no pide la contraseña (Google, Microsoft…).
function campoUsuarioSuelto() {
  return Array.from(document.querySelectorAll('input[autocomplete~="username"], input[type="email"], input[type="text"], input[type="tel"], input:not([type])')).filter(esVisible).find((el) => {
    const s = [el.name, el.id, el.autocomplete].join(' ');
    return /username/i.test(el.autocomplete || '') || (el.type === 'email' && !/newsletter|subscri|boletin/i.test(s)) || /(^|[^a-z])(user(name|id)?|login(fmt|id)?|identifier|usuario|e-?mail|correo)([^a-z]|$)/i.test(s);
  }) || null;
}
function tipoDeCampo(el) {
  if (!el || el.tagName !== 'INPUT' && el.tagName !== 'SELECT' || el.disabled || el.readOnly) return null;
  if (esCampoTarjeta(document, el)) return { tipo: 'tarjeta' };
  if (el.tagName !== 'INPUT' && !esCampoDireccion(el)) return null;
  if (el.tagName !== 'INPUT') return { tipo: 'direccion' };
  if (el.type === 'password') return /new-password/i.test(el.autocomplete || '') ? null : { tipo: 'clave' };
  const l = findLogin();
  if (l && esVisible(l.pass) && l.user === el) return { tipo: 'clave' };
  if (esCampoDireccion(el)) return { tipo: 'direccion' };
  if (l && esVisible(l.pass)) return null;
  return campoUsuarioSuelto() === el ? { tipo: 'clave', soloUsuario: true } : null;
}
let campoOfrecido = null, listaCampo = null;   // listaCampo: la lista abierta en la interfaz ({ marcada })
function dejaCampo() { if (!campoOfrecido) return; campoOfrecido = null; listaCampo = null; ipcRenderer.sendToHost('naviris-campo', null); }
function ofreceCampo(el) {
  const t = tipoDeCampo(el);
  if (!t || (el.value && t.tipo === 'clave' && el.type === 'password')) { dejaCampo(); return; }
  const r = el.getBoundingClientRect();
  campoOfrecido = el;
  ipcRenderer.sendToHost('naviris-campo', { ...t, x: r.left, y: r.top, w: r.width, h: r.height, ancho: window.innerWidth });
}
document.addEventListener('focusin', (e) => ofreceCampo(e.target), true);
// Un clic en el campo que ya tiene el foco vuelve a enseñarla.
document.addEventListener('click', (e) => { if (e.isTrusted && e.target === document.activeElement && !listaCampo) ofreceCampo(e.target); }, true);
document.addEventListener('focusout', dejaCampo, true);
document.addEventListener('input', (e) => { if (e.isTrusted) { if (e.target.value) dejaCampo(); else ofreceCampo(e.target); } }, true);
window.addEventListener('scroll', dejaCampo, { capture: true, passive: true });
ipcRenderer.on('naviris-campo-lista', (_e, d) => { listaCampo = d; });
document.addEventListener('keydown', (e) => {
  if (!listaCampo || !e.isTrusted) return;
  if (!['ArrowDown', 'ArrowUp', 'Escape'].includes(e.key) && !(e.key === 'Enter' && listaCampo.marcada)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  ipcRenderer.sendToHost('naviris-campo-tecla', e.key);
}, true);
// Un campo que nace con el foco puesto (autofocus), antes de que esto escuchara.
const miraFoco = () => { if (!campoOfrecido && document.hasFocus() && document.activeElement) ofreceCampo(document.activeElement); };
if (document.readyState !== 'loading') miraFoco();
document.addEventListener('DOMContentLoaded', miraFoco);
window.addEventListener('load', () => setTimeout(miraFoco, 150));

/* --- Aviso de casilla de codigo de un solo uso (2FA) ---
   El navegador ya guarda los TOTP; lo que faltaba era ofrecerlos donde se
   escriben. Se busca primero autocomplete="one-time-code", que es la senal
   estandar y la que usan las webs seria, y si no hay se cae a los nombres
   habituales. Se exige que la casilla este VISIBLE para no ofrecer nada en
   formularios ocultos. */
let otpAvisado = false;
function buscaOtp() {
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  let c = Array.from(document.querySelectorAll('input[autocomplete="one-time-code"]'));
  if (!c.length) {
    c = Array.from(document.querySelectorAll('input[type="text"], input[type="tel"], input[type="number"], input:not([type])'))
      .filter((el) => /otp|one.?time|2fa|mfa|totp|authenticator|verification|codigo|código|verificacion/i
        .test((el.name || '') + ' ' + (el.id || '') + ' ' + (el.placeholder || '') + ' ' + (el.getAttribute('aria-label') || '')));
  }
  const falsoPositivo = /promo|cupon|cup\u00f3n|descuento|discount|voucher|gift|referral|invit|postal|zip|iban|swift|pin|captcha/i;
  return c.filter(visible).filter((el) => !falsoPositivo.test((el.name || '') + ' ' + (el.id || '') + ' ' + (el.placeholder || '')))[0] || null;
}
function avisaOtp() {
  if (otpAvisado) return;
  if (buscaOtp()) { otpAvisado = true; ipcRenderer.sendToHost('naviris-otpform', { url: location.href }); }
}
if (document.readyState !== 'loading') avisaOtp();
document.addEventListener('DOMContentLoaded', avisaOtp);
[800, 2000, 4000].forEach((ms) => setTimeout(avisaOtp, ms));
// En los logins de una sola página la casilla del código (o el formulario)
// aparece mucho después de cargar: se vuelve a mirar cuando cambia el foco.
document.addEventListener('focusin', () => { avisaOtp(); }, true);

// Lo que se rellena llega con el sitio para el que se ofreció: si la página ya
// es otra (se navegó mientras se verificaba), no se pone nada.
const esElSitio = (host) => !!host && location.hostname.replace(/^www\./, '') === host;

// Relleno del codigo: lo pide el host cuando la persona acepta.
ipcRenderer.on('naviris-otp-fill', (_e, codigo, host) => {
  if (!esElSitio(host)) return;
  const el = buscaOtp();
  if (!el) return;
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(el, String(codigo));
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.focus();
});

// --- Formularios de pago: reconocer, leer y rellenar la tarjeta ---
// Lo de entre las dos marcas lo usa también marcos-pago.js dentro de los marcos de
// otro sitio: tienen que ser funciones sueltas, que no toquen nada de fuera.
/* TARJETA: INICIO */
function camposTarjeta(d) {
  const c = {};
  const reglas = [
    ['number', /^cc-number$/, /card-?_?\s?(number|num|no)\b|cardnumber|cardnum|cc-?_?(num|number|no)\b|ccnum|credit-?card|^pan$|n[uú]mero\s?(de\s)?(la\s)?tarjeta|num(ero)?_?-?tarjeta|^tarjeta$/i],
    ['cvc', /^cc-csc$/, /cvc|cvv|csc|security-?_?\s?code|c[oó]digo\s?(de\s)?seguridad/i],
    ['expMonth', /^cc-exp-month$/, /(exp|cad|venc)\w*[-_\s[.]*(month|mm|mes)|(month|mes)[-_\s]*(exp|cad|venc)|card-?_?month/i],
    ['expYear', /^cc-exp-year$/, /(exp|cad|venc)\w*[-_\s[.]*(year|yy|aa|a[nñ]o|anio)|(year|a[nñ]o)[-_\s]*(exp|cad|venc)|card-?_?year/i],
    ['exp', /^cc-exp$/, /exp(iry|iration|-?_?date|date)?\b|expir|caducidad|vencimiento|mm\s?\/\s?(yy|aa)/i],
    ['holder', /^cc-name$/, /card-?_?\s?holder|holder-?_?name|name-?_?on-?_?card|cc-?_?name|titular|nombre\s?(en|de)\s?la\s?tarjeta/i]
  ];
  for (const el of d.querySelectorAll('input, select')) {
    if (el.disabled || /^(hidden|checkbox|radio|submit|button|password|email|search|file)$/.test(el.type) && !(el.type === 'password' && /^cc-/.test(el.autocomplete || ''))) continue;
    const ac = String(el.getAttribute('autocomplete') || '').trim().toLowerCase().split(/\s+/).pop();
    let k = (reglas.find(([, a]) => a.test(ac)) || [])[0];
    if (!k && !/^(one-time-code|username|postal-code|tel|bday)/.test(ac)) {
      const et = (el.labels && el.labels[0] && el.labels[0].textContent.slice(0, 60)) || '';
      const s = [el.name, el.id, el.placeholder, el.getAttribute('aria-label'), et].filter(Boolean);
      k = (reglas.find(([, , re]) => s.some((t) => re.test(t))) || [])[0];
    }
    if (k && !c[k]) c[k] = el;
  }
  // «exp» suelto sale en muchos formularios: sin número ni autocomplete de tarjeta no es un pago.
  return c.number || Object.values(c).some((el) => /^cc-/.test(String(el.getAttribute('autocomplete') || '').trim().toLowerCase().split(/\s+/).pop())) ? c : null;
}
function esCampoTarjeta(d, el) {
  const c = camposTarjeta(d);
  return !!c && Object.keys(c).some((k) => k !== 'cvc' && c[k] === el);
}
function leeTarjeta(d) {
  const c = camposTarjeta(d); if (!c) return null;
  const v = (el) => (el ? String(el.value || '').trim() : '');
  const num = v(c.number).replace(/[\s-]/g, '');
  let s = 0; [...num].reverse().forEach((x, i) => { let n = +x; if (i % 2) { n *= 2; if (n > 9) n -= 9; } s += n; });
  let m = parseInt(v(c.expMonth), 10), a = parseInt(v(c.expYear), 10);
  const j = /^(\d{1,2})\s*[/.-]?\s*(\d{4}|\d{2})$/.exec(v(c.exp)); if (j) { m = +j[1]; a = +j[2]; }
  if (a < 100) a += 2000;
  return { number: /^\d{12,19}$/.test(num) && s % 10 === 0 ? num : '', holder: v(c.holder), expMonth: m >= 1 && m <= 12 ? m : null, expYear: a >= 2020 && a <= 2100 ? a : null };
}
function rellenaTarjeta(d, t) {
  const c = camposTarjeta(d); if (!c) return 0;
  let n = 0;
  const pon = (el, val) => {
    if (!el || val == null || val === '') return;
    const set = (Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value') || {}).set;
    try { set ? set.call(el, String(val)) : (el.value = String(val)); } catch (e) { el.value = String(val); }
    for (const ev of ['input', 'change']) el.dispatchEvent(new Event(ev, { bubbles: true }));
    n++;
  };
  const mm = String(t.expMonth).padStart(2, '0'), aaaa = String(t.expYear), aa = aaaa.slice(-2);
  // Un desplegable puede listar 3, 03 o «marzo», y 2027 o 27: se busca la opción que cuadre.
  const elige = (el, vals) => { if (!el || el.tagName !== 'SELECT') return false; const o = [...el.options].find((x) => vals.includes(x.value.trim())) || [...el.options].find((x) => vals.includes(x.textContent.trim().split(/\s/)[0])); if (o) pon(el, o.value); return true; };
  pon(c.number, t.number);
  pon(c.holder, t.holder);
  if (c.exp) pon(c.exp, mm + (c.exp.maxLength === 4 ? '' : '/') + (/aaaa|yyyy/i.test(c.exp.placeholder || '') ? aaaa : aa));
  if (c.expMonth && !elige(c.expMonth, [mm, String(t.expMonth)])) pon(c.expMonth, mm);
  if (c.expYear && !elige(c.expYear, [aaaa, aa])) pon(c.expYear, c.expYear.maxLength === 2 || /^(aa|yy)$/i.test(c.expYear.placeholder || '') ? aa : aaaa);
  return n;
}
/* TARJETA: FIN */

/* --- Direcciones: reconocer y rellenar envío y facturación (2026-12-21) ---
   Como Chrome: primero el autocomplete estándar (con sus secciones shipping y
   billing) y, si la web no lo pone, el nombre, el id, el placeholder o la
   etiqueta del campo. El orden de las reglas importa: «Dirección de correo» es
   el email, no la calle, y «Nombre de usuario» no es un nombre. */
const REGLAS_DIR = [
  ['email', /^email$/, /e-?mail|correo/i],
  ['tel', /^tel(-national)?$/, /phone|tel[eé]fono|m[oó]vil|celular|^tel$|mobile/i],
  ['cp', /^postal-code$/, /postal|zip|c[oó]digo\s?postal|^cp$|post-?_?code/i],
  ['pais', /^country(-name)?$/, /country|pa[ií]s/i],
  ['provincia', /^address-level1$/, /state|province|provincia|regi[oó]n|departamento|county/i],
  ['ciudad', /^address-level2$/, /city|ciudad|localidad|municipio|poblaci[oó]n|town/i],
  ['piso', /^address-line2$/, /address-?_?(line)?-?_?2|piso|puerta|apartamento|apartment|apt|suite|bloque|escalera/i],
  ['direccion', /^(street-address|address-line1)$/, /address-?_?(line)?-?_?1|street|calle|direcci[oó]n|domicilio|^address$/i],
  ['apellidos', /^family-name$/, /last-?_?name|surname|family-?_?name|lname|apellido/i],
  ['nombreCompleto', /^name$/, /full-?_?name|nombre\s?(y\s?apellidos|completo)|^name$/i],
  ['nombre', /^given-name$/, /first-?_?name|given-?_?name|fname|^nombre$|^name$/i]
];
const NO_ES_DIR = /user(name)?|usuario|login|password|contrase|empresa|company|cup[oó]n|coupon|promo|search|buscar|titular|holder|card|tarjeta/i;
function seccionDir(el) {
  const ac = String(el.getAttribute('autocomplete') || '').toLowerCase();
  const s = [el.name, el.id].join(' ');
  if (/\bbilling\b/.test(ac) || /billing|factura/i.test(s)) return 'billing';
  if (/\bshipping\b/.test(ac) || /shipping|env[ií]o|delivery/i.test(s)) return 'shipping';
  return '';
}
function campoDir(el) {
  if (el.disabled || el.readOnly || /^(hidden|checkbox|radio|submit|button|password|search|file|image|reset|range|color|date|number)$/.test(el.type)) return null;
  const ac = String(el.getAttribute('autocomplete') || '').trim().toLowerCase().split(/\s+/).pop();
  if (/^cc-/.test(ac) || /^(username|current-password|new-password|one-time-code|off|organization)$/.test(ac)) return null;
  let k = (REGLAS_DIR.find(([, a]) => a.test(ac)) || [])[0];
  if (!k) {
    const et = (el.labels && el.labels[0] && el.labels[0].textContent.trim().slice(0, 60)) || '';
    const textos = [el.name, el.id, el.placeholder, el.getAttribute('aria-label'), et].filter(Boolean);
    if (textos.some((t) => NO_ES_DIR.test(t))) return null;
    k = (REGLAS_DIR.find(([, , re]) => textos.some((t) => re.test(t.trim()))) || [])[0];
  }
  return k || null;
}
// Los campos de dirección de un formulario (o de la página), por sección.
// Un formulario de acceso o de boletín no cuenta: hace falta la calle o el
// código postal y al menos tres datos.
function camposDireccion(scope, seccion) {
  const tarjeta = camposTarjeta(document) || {};
  const deTarjeta = new Set(Object.values(tarjeta));
  const c = {};
  for (const el of scope.querySelectorAll('input, select, textarea')) {
    if (deTarjeta.has(el) || !esVisible(el) && el.tagName !== 'SELECT') continue;
    if (seccion != null && seccionDir(el) !== seccion) continue;
    const k = campoDir(el);
    if (k && !c[k]) c[k] = el;
  }
  return (c.direccion || c.cp) && Object.keys(c).length >= 3 ? c : null;
}
function esCampoDireccion(el) {
  const k = campoDir(el); if (!k) return false;
  const c = camposDireccion(el.form || document, seccionDir(el));
  return !!c && c[k] === el;
}
const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const CODIGOS_PAIS = { espana: 'ES', mexico: 'MX', argentina: 'AR', colombia: 'CO', chile: 'CL', peru: 'PE', venezuela: 'VE', ecuador: 'EC', uruguay: 'UY', paraguay: 'PY', bolivia: 'BO', 'estados unidos': 'US', 'reino unido': 'GB', portugal: 'PT', francia: 'FR', alemania: 'DE', italia: 'IT', andorra: 'AD', 'republica dominicana': 'DO', cuba: 'CU', guatemala: 'GT', honduras: 'HN', 'el salvador': 'SV', nicaragua: 'NI', 'costa rica': 'CR', panama: 'PA', 'puerto rico': 'PR', brasil: 'BR', canada: 'CA' };
function rellenaDireccion(scope, dir, { soloVacios = false, seccion = null } = {}) {
  const c = camposDireccion(scope, seccion); if (!c || !dir) return 0;
  let n = 0;
  const vals = {
    email: dir.email, tel: dir.tel, cp: dir.cp, pais: dir.pais, provincia: dir.provincia, ciudad: dir.ciudad,
    piso: dir.piso, apellidos: dir.apellidos,
    // Sin campo de piso, el piso va en la misma línea que la calle.
    direccion: c.piso ? dir.direccion : [dir.direccion, dir.piso].filter(Boolean).join(', '),
    // Con un solo campo de nombre (y sin apellidos aparte) va el nombre completo.
    nombre: c.apellidos ? dir.nombre : [dir.nombre, dir.apellidos].filter(Boolean).join(' '),
    nombreCompleto: c.apellidos && !c.nombre ? dir.nombre : [dir.nombre, dir.apellidos].filter(Boolean).join(' ')
  };
  for (const [k, el] of Object.entries(c)) {
    const val = vals[k];
    if (!val || (soloVacios && el.value && el.tagName !== 'SELECT')) continue;
    if (el.tagName === 'SELECT') {
      const buscado = [sinTildes(val), sinTildes(CODIGOS_PAIS[sinTildes(val)] || '')].filter(Boolean);
      const o = [...el.options].find((x) => buscado.includes(sinTildes(x.value)) || buscado.includes(sinTildes(x.textContent)))
        || [...el.options].find((x) => sinTildes(x.textContent).startsWith(buscado[0]));
      if (!o || (soloVacios && el.selectedIndex > 0)) continue;
      el.value = o.value;
    } else {
      const set = (Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value') || {}).set;
      try { set ? set.call(el, String(val)) : (el.value = String(val)); } catch (e) { el.value = String(val); }
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
    n++;
  }
  return n;
}
// La dirección elegida en la lista: el formulario y la sección del campo con el foco.
ipcRenderer.on('naviris-fill-dir', (_e, dir, host) => {
  if (!esElSitio(host)) return;
  const el = document.activeElement;
  const scope = (el && el.form) || document;
  const sec = el && el.tagName ? seccionDir(el) : '';
  rellenaDireccion(scope, dir, { seccion: camposDireccion(scope, sec) ? sec : null });
});
// La facturación de una tarjeta: la sección billing si la hay; si no, la del
// formulario de pago. Nunca pisa lo que ya está escrito.
function rellenaFacturacion(dir) {
  if (!dir) return;
  if (camposDireccion(document, 'billing')) { rellenaDireccion(document, dir, { soloVacios: true, seccion: 'billing' }); return; }
  const t = camposTarjeta(document), f = t && t.number && t.number.form;
  if (f) rellenaDireccion(f, dir, { soloVacios: true });
}
ipcRenderer.on('naviris-fill-card', (_e, card, host) => { if (esElSitio(host) && segura()) { rellenaTarjeta(document, card); rellenaFacturacion(card.direccion); } });
ipcRenderer.on('naviris-fill-billing', (_e, dir, host) => { if (esElSitio(host) && segura()) rellenaFacturacion(dir); });

// --- Twitch: AutoClaim por pestaña. Lo enciende y lo apaga la interfaz con 'naviris-autoloot'. ---
// Cada reclamo se avisa con un 'claim' y la cuenta de la sesión la lleva la interfaz.
// Antes viajaba también un contador propio de este preload, que volvía a cero al
// recargar la página y pisaba los drops que sumaba el webview oculto del inventario.
if (/(^|\.)twitch\.tv$/.test(location.hostname)) {
  let timer = null, obs = null, lastPoints = 0;
  // Texto EXACTO (anclado) de los botones de reclamar un drop, en inglés y en español:
  // así no se pulsa "claim your channel points" ni otros que solo contengan "claim".
  const RE_RECLAMAR = /^(claim( now| drop| your drop)?|reclamar( ahora| drop| recompensa)?)$/;
  // Un botón se pulsa (y se cuenta) una sola vez: si Twitch tarda en quitarlo, la
  // siguiente vuelta del reloj no lo cuenta de nuevo.
  const pulsados = new WeakSet();
  const limpio = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  // Visible según sus medidas: el aviso de drop es position:fixed y su offsetParent
  // es null, así que no sirve filtrar por offsetParent.
  function botonesDeReclamo() {
    return Array.from(document.querySelectorAll('button, [role="button"]')).filter((el) => {
      if (pulsados.has(el)) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 4 || r.height <= 4) return false;
      return RE_RECLAMAR.test(limpio(el.textContent)) || RE_RECLAMAR.test(limpio(el.getAttribute('aria-label')));
    });
  }
  // El cofre de bonificación de puntos. Aparece en el 2º hijo del resumen de puntos
  // (no depende del idioma) y lleva el icono .claimable-bonus__icon. Repasado el
  // 2026-11-03 con el DOM de Twitch de hoy y con las extensiones de reclamo al día,
  // que usan los mismos selectores.
  function botonCofre() {
    const sum = document.querySelector('.community-points-summary');
    const b = sum && (sum.querySelector(':scope > :nth-child(2) button') || sum.querySelector('button[aria-label="Claim Bonus"]'));
    if (b) return b;
    const icono = document.querySelector('.claimable-bonus__icon');
    return icono && icono.closest('button');
  }
  // Saldo de puntos del canal, para el historial. Antes se juntaban TODOS los dígitos
  // del resumen, que también enseña el saldo de Bits, y salía un número pegado
  // ("0" Bits + "1250" puntos = 01250). Twitch abrevia los saldos grandes ("12,3 mil",
  // "1.2K"): con abreviatura el número es aproximado.
  function saldoPuntos() {
    const el = document.querySelector('[data-test-selector="copo-balance-string"]');
    const m = el && limpio(el.textContent).replace(/\s/g, '').match(/^([\d.,]+)(k|mil|m|mill\.?)?$/);
    if (!m) return null;
    if (!m[2]) return parseInt(m[1].replace(/[.,]/g, ''), 10);
    return Math.round(parseFloat(m[1].replace(',', '.')) * (m[2] === 'k' || m[2] === 'mil' ? 1e3 : 1e6));
  }
  function reclamaCofre() {
    if (Date.now() - lastPoints < 5000) return; // el cofre tarda en irse: un solo reclamo por cofre
    const b = botonCofre();
    if (!b) return;
    b.click(); lastPoints = Date.now();
    confirmaCofre(canalDeRuta(), 1);
  }
  /* Pulsar no es cobrar: Twitch quita el cofre de la vista aunque luego lo rechace. En la cuenta de Dosa los
     rechazaba todos (2026-12-26, ver marcas-navegador.js) y AutoClaim los contaba como buenos. Ahora se le
     pregunta si sigue sin cobrar; si no se puede preguntar, se da por bueno. */
  function confirmaCofre(canal, vez) {
    setTimeout(function () {
      puntosDelCanal(canal).catch(function () { return null; }).then(function (p) {
        if (p && p.availableClaim && vez < 2) { confirmaCofre(canal, vez + 1); return; }
        const mal = !!(p && p.availableClaim);
        ipcRenderer.sendToHost('naviris-twitch', mal ? { type: 'rechazado', kind: 'points' } : { type: 'claim', kind: 'points', balance: p ? p.balance : saldoPuntos() });
      });
    }, 4000);
  }
  function reclamaDrops() {
    for (const el of botonesDeReclamo()) {
      pulsados.add(el); el.click();
      // Si queda alguno sin reclamar, no se cuenta: lo intenta la página oculta (checkPendingDrops)
      setTimeout(function () {
        fetchInventory().then(function (r) { return porReclamar(r).length; }, function () { return 0; }).then(function (quedan) {
          if (!quedan) ipcRenderer.sendToHost('naviris-twitch', { type: 'claim', kind: 'drop' });
        });
      }, 4000);
    }
  }
  // --- Detección de drops pendientes por la API de inventario de Twitch ---
  // OJO: el reclamo DIRECTO por GraphQL lo rechaza Twitch con "failed integrity check"
  // (la mutación exige la cabecera Client-Integrity que genera su script anti-bot Kasada
  // y una llamada cruda no puede producir). Verificado en vivo. Por eso aquí SOLO
  // detectamos si hay algún drop ganado sin reclamar (la LECTURA sí pasa sin integrity)
  // y avisamos al host. El reclamo real lo hace un webview OCULTO que carga
  // /drops/inventory y pulsa el botón propio de Twitch (ese sí viaja con integrity).
  var GQL_CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko';
  var GQL_HASH_INVENTORY = 'd86775d0ef16a63a33ad52e80eaff963b2d5b72fada7c991504a57496e1d8e4b';
  // Consulta cruda de respaldo por si el hash del inventario caduca.
  var GQL_INVENTORY_QUERY =
    'query Inventory($fetchRewardCampaigns: Boolean = false) {' +
    ' currentUser { inventory {' +
    ' dropCampaignsInProgress { timeBasedDrops { id self { dropInstanceID isClaimed } } } } } }';
  var lastDropCheck = 0, lastPendingPing = 0;
  // Con sesión iniciada, la cookie auth-token se lee con document.cookie y se manda como
  // Authorization: OAuth. NADA de credentials:'include' (gql responde ACAO:* y el
  // navegador prohíbe el comodín con credenciales -> rompe por CORS). Sin token no hay
  // sesión, así que no hay nada que mirar.
  function twitchToken() {
    try { var m = document.cookie.match(/(?:^|;\s*)auth-token=([a-z0-9]+)/i); return m ? m[1] : null; } catch (e) { return null; }
  }
  function gql(payload) {
    var tok = twitchToken();
    if (!tok) return Promise.reject(new Error('no-auth'));
    return fetch('https://gql.twitch.tv/gql', {
      method: 'POST',
      headers: { 'Client-Id': GQL_CLIENT_ID, 'Authorization': 'OAuth ' + tok },
      body: JSON.stringify(payload)
    }).then(function (r) { return r.json(); });
  }
  function fetchInventory() {
    return gql({
      operationName: 'Inventory',
      variables: { fetchRewardCampaigns: true },
      extensions: { persistedQuery: { version: 1, sha256Hash: GQL_HASH_INVENTORY } }
    }).then(function (res) {
      var stale = res && res.errors && res.errors.some(function (e) { return e && /PersistedQueryNotFound/i.test(e.message || ''); });
      if (stale) return gql({ operationName: 'Inventory', variables: { fetchRewardCampaigns: true }, query: GQL_INVENTORY_QUERY });
      return res;
    });
  }
  // Los drops ganados que siguen sin reclamar: [{ id, nombre }]
  function porReclamar(res) {
    var inv = res && res.data && res.data.currentUser && res.data.currentUser.inventory;
    var camps = (inv && inv.dropCampaignsInProgress) || [];
    var l = [];
    camps.forEach(function (c) { ((c && c.timeBasedDrops) || []).forEach(function (d) {
      var s = d && d.self, premio = d && d.benefitEdges && d.benefitEdges[0] && d.benefitEdges[0].benefit;
      if (s && s.dropInstanceID && !s.isClaimed) l.push({ id: s.dropInstanceID, nombre: String((premio && premio.name) || d.name || '').slice(0, 90) });
    }); });
    return l;
  }
  function canalDeRuta() { var m = location.pathname.match(/^\/(?:moderator\/|popout\/|embed\/)?([a-z0-9_]+)/i); return m ? m[1].toLowerCase() : ''; }
  // El saldo de un canal y si le queda un cofre por cobrar. Leer sí se puede sin el sello antirrobots.
  function puntosDelCanal(canal) {
    return gql({ query: 'query($c: String!) { channel(name: $c) { self { communityPoints { balance availableClaim { id } } } } }', variables: { c: canal } }).then(function (r) {
      return (r && r.data && r.data.channel && r.data.channel.self && r.data.channel.self.communityPoints) || null;
    });
  }
  /* El nombre y la foto de esos canales, para el panel de AutoClaim. Es público: se pregunta sin decir quién eres. */
  ipcRenderer.on('naviris-caras', function (_e, canales) {
    const l = (Array.isArray(canales) ? canales : []).filter(function (c) { return /^[\w-]{2,30}$/.test(c); }).slice(0, 90);
    if (!l.length) return;
    fetch('https://gql.twitch.tv/gql', { method: 'POST', headers: { 'Client-Id': GQL_CLIENT_ID }, body: JSON.stringify({ query: 'query($l: [String!]) { users(logins: $l) { login displayName profileImageURL(width: 300) } }', variables: { l: l } }) })
      .then(function (r) { return r.json(); }).then(function (r) {
        const u = (r && r.data && r.data.users) || [];
        ipcRenderer.sendToHost('naviris-twitch', { type: 'caras', lista: u.filter(Boolean).map(function (x) { return { canal: String(x.login || ''), nombre: String(x.displayName || ''), foto: String(x.profileImageURL || '') }; }) });
      }).catch(function () { /* sin foto: sale su inicial */ });
  });
  // Detección: si hay drops pendientes, avisa al host para que abra el webview-claimer.
  function checkPendingDrops(force) {
    if (!force && Date.now() - lastDropCheck < 20000) return; // cada ~20s (antes 60s): recorta la espera del reclamo
    lastDropCheck = Date.now();
    fetchInventory().then(function (res) {
      if (porReclamar(res).length && Date.now() - lastPendingPing > 30000) {
        lastPendingPing = Date.now();
        ipcRenderer.sendToHost('naviris-twitch', { type: 'drops-pending' });
      }
    }).catch(function () { /* sin sesión o red caída: nada */ });
  }
  // Rol "claimer": en /drops/inventory pulsa los botones "Reclamar/Claim" reales de la
  // página (van por la maquinaria de Twitch, que sí firma con Client-Integrity). Lo
  // dispara el host con 'naviris-claim-inventory' sobre el webview oculto.
  var claimerRan = false;
  function runInventoryClaimer() {
    if (claimerRan) return; claimerRan = true;
    ipcRenderer.send('wv:sin-freno', true);   // oculto, pero tiene que trabajar
    var tries = 0, nombres = [], antes = null;
    fetchInventory().then(function (r) { antes = porReclamar(r); }).catch(function () { /* se cuentan los pulsados */ });
    var iv = setInterval(function () {
      try {
        for (const el of botonesDeReclamo()) {
          pulsados.add(el);
          // Nombre de la recompensa: sube al contenedor-tarjeta y coge el texto más
          // destacado (heading). Best-effort; se afina con la prueba en dev.
          var name = '';
          try {
            var card = el.closest('.inventory-max-width, [data-test-selector*="DropsGrantedCard"], [class*="card" i]') || el.parentElement;
            var h = card && (card.querySelector('h3, h4, p[class*="bold" i], strong') || card.querySelector('p'));
            name = ((h && h.textContent) || '').replace(/\s+/g, ' ').trim().slice(0, 90);
          } catch (e) { /* nada */ }
          el.click(); nombres.push(name);
        }
      } catch (e) { /* nada */ }
      if (++tries >= 8) { clearInterval(iv); acaba(); }
    }, 1500); // ~12s: la SPA de inventario tarda en pintar los botones
    // Reclamados de verdad: los que estaban pendientes y ya no. Si no se puede preguntar, los pulsados.
    function acaba() {
      fetchInventory().then(porReclamar, function () { return null; }).then(function (quedan) {
        var hechos = !nombres.length ? [] : quedan && antes ? antes.filter(function (a) { return !quedan.some(function (q) { return q.id === a.id; }); }).map(function (a, i) { return a.nombre || nombres[i] || ''; })
          : nombres.slice(quedan ? quedan.length : 0);
        hechos.forEach(function (name) { ipcRenderer.sendToHost('naviris-twitch', { type: 'claim', kind: 'drop', name: name }); });
        ipcRenderer.sendToHost('naviris-twitch', { type: 'claim-done', quedan: quedan ? quedan.length : 0 });
      });
    }
  }
  ipcRenderer.on('naviris-claim-inventory', function () { runInventoryClaimer(); });
  // Mantiene el stream vivo en segundo plano: reanuda el vídeo y cierra el "¿sigues ahí?".
  let deFondo = true, parado = 0;
  // Lo vuelve a poner en marcha. A veces, si la calidad cambia en plena pausa publicitaria, Twitch deja el video
  // parado y corta el play() de fuera (visto en un directo real, 2026-12-25): a la segunda, con su propio botón.
  function reanuda(v, vez) {
    const b = vez > 1 && document.querySelector('[data-a-target="player-play-pause-button"][data-a-player-state="paused"]');
    if (b) b.click(); else v.play().catch(function () { /* nada */ });
  }
  /* El reproductor a veces se rinde («Error #3000. Haz clic aquí para recargar el reproductor») y se queda así: con
     AutoClaim no hay nadie para pulsarlo. Sale, por ejemplo, al reiniciarse la gráfica (2026-12-26, vigila-dibujo.js).
     Se pulsa su botón y, si a la tercera sigue igual o es de los que no traen botón (#4000), se pide a la interfaz que
     recargue la página. El aviso de contenido para adultos sale en el mismo sitio pero sin número de error: ese lo
     tiene que aceptar una persona. */
  let rendido = 0, otraVezEn = 0;
  function recargaReproductor() {
    const g = document.querySelector('[data-a-target="player-overlay-content-gate"]');
    if (!g || !/#\d{4}/.test(g.textContent || '')) return false;
    if (Date.now() < otraVezEn) return true;
    otraVezEn = Date.now() + 15000;
    const b = ((g.closest && g.closest('.content-overlay-gate')) || g).querySelector('button');
    if (b && ++rendido <= 3) b.click(); else ipcRenderer.sendToHost('naviris-twitch', { type: 'atascado' });
    return true;
  }
  function keepAlive() {
    try {
      if (recargaReproductor()) return;
      var v = document.querySelector('video');
      if (v && !v.paused && v.videoHeight) rendido = 0;
      // Solo de fondo: si lo está viendo y lo pausa, se queda en pausa.
      if (v && v.paused && deFondo) reanuda(v, ++parado); else parado = 0;
      document.querySelectorAll('button').forEach(function (el) {
        if (el.offsetParent === null) return;
        var t = (el.textContent || '').trim().toLowerCase();
        if (/(seguir viendo|continuar viendo|still watching|continue watching|sigo aqu|i'?m still here)/.test(t)) el.click();
      });
    } catch (e) { /* nada */ }
  }
  // Que Twitch no se entere de que no se le mira. Con la pestaña de fondo dentro de
  // Naviris la página sigue diciendo "visible" (el webview se pinta fuera de la
  // pantalla); solo con la ventana MINIMIZADA pasa a "hidden" y el reproductor sigue
  // igual (medido el 2026-11-03: 20 s minimizada, el directo no se para). Lo que sí
  // se puede hacer es cortar el aviso visibilitychange, en captura y antes que nadie:
  // los escuchadores son del DOM, así que desde este mundo aislado también le llegan
  // cortados a Twitch. Antes, además, se redefinían document.hidden y visibilityState,
  // pero en un webview esas dos las fija Electron como propiedades NO configurables
  // (siguen la visibilidad de la ventana) y ni aquí ni en el mundo de la página se
  // pueden cambiar: no hacían nada.
  let visibilidadCortada = false;
  function cortaVisibilidad() {
    if (visibilidadCortada) return; visibilidadCortada = true;
    const corta = (e) => e.stopImmediatePropagation();
    for (const t of ['visibilitychange', 'webkitvisibilitychange']) {
      document.addEventListener(t, corta, true);
      window.addEventListener(t, corta, true);
    }
  }
  // Elige la calidad desde el MENÚ del reproductor de Twitch: cambio EN VIVO (sin
  // recargar) y solo de ESTA pestaña. Asíncrono con esperas porque el menú de React
  // tarda en pintarse tras abrirlo; si consultas al instante, no encuentra las opciones.
  // `elige(opciones)` devuelve cuál. Llama cb(true) si llegó a pulsarla.
  function calidadPorMenu(elige, cb, otraVez) {
    // El menú no se ve mientras se usa: con el directo delante parecía abrirse solo.
    var tapa = document.createElement('style');
    tapa.textContent = '[data-a-target="player-settings-menu"]{opacity:0!important}';
    // Twitch deja el menú ABIERTO al elegir (medido en un directo real, 2026-12-25): sin cerrarlo se
    // quedaba a la vista y la vez siguiente el engranaje lo cerraba en vez de abrirlo.
    var abierto = function () { return document.querySelector('[data-a-target="player-settings-menu"]'); };
    var fin = function (ok) {
      setTimeout(function () {
        if (abierto()) { try { gear.click(); } catch (e) { /* nada */ } }
        setTimeout(function () { tapa.remove(); }, 400);
      }, 300);
      cb(ok);
    };
    try {
      var gear = document.querySelector('[data-a-target="player-settings-button"]');
      if (!gear) { cb(false); return; }
      // Si lo tiene abierto la persona, se cierra y se vuelve a empezar: podría estar en un submenú.
      if (abierto() && !otraVez) { gear.click(); setTimeout(function () { calidadPorMenu(elige, cb, true); }, 350); return; }
      document.documentElement.appendChild(tapa);
      gear.click();
      setTimeout(function () {
        var qItem = document.querySelector('[data-a-target="player-settings-menu-item-quality"]');
        if (!qItem) { fin(false); return; }
        qItem.click();
        setTimeout(function () {
          var opts = Array.from(document.querySelectorAll('[data-a-target="player-settings-submenu-quality-option"]'));
          if (!opts.length) { fin(false); return; }
          var o = elige(opts);
          try { (o.querySelector('input[type="radio"]') || o.querySelector('label') || o).click(); fin(true); }
          catch (e) { fin(false); }
        }, 450);
      }, 450);
    } catch (e) { fin(false); }
  }
  // Se mira en cada vuelta del reloj y no una vez por documento: al navegar dentro de
  // Twitch (entrar en otro canal, un raid) el reproductor carga el stream nuevo en
  // Automática y la pestaña volvía a 720p con el AutoClaim puesto (medido el
  // 2026-11-03). Elegir en el menú escribe video-quality en localStorage, que es
  // GLOBAL: se guarda antes y se repone después para que las pestañas y los streams
  // NUEVOS sigan en Automática. Hasta 5 elecciones por canal; si no baja, se deja.
  // Con el video parado no se toca: en un descanso publicitario el menú no trae las
  // calidades y cada vuelta gastaba un intento (medido el 2026-11-03).
  let bajaRes = false, bajando = false, rutaRes = '', intentosRes = 0;
  // bajada: la bajamos nosotros y hay que devolver calidadAntes. elegida: la persona acaba de poner una a mano.
  // sinVer: la pestaña no está a la vista; su calidad no se devuelve hasta que la abran.
  let bajada = false, calidadAntes = '', elegida = false, subeLuego = null, sinVer = false;
  const marcada = (o) => { const i = o.querySelector('input[type="radio"]'); return !!(i && i.checked); };
  /* Las pestañas de Twitch la cambian por turnos. Con dos directos a la vez, el segundo podía leer como buena
     la mínima que acababa de escribir el primero y dejarla puesta para todos los que abrieras después. Si el
     turno no llega (la otra se quedó colgada), sigue sin él. */
  function conTurno(hacer) {
    if (!navigator.locks) { hacer(function () { /* nada */ }); return; }
    let entro = false;
    navigator.locks.request('naviris-calidad', { signal: AbortSignal.timeout(8000) }, function () {
      entro = true;
      return new Promise(hacer);
    }).catch(function () { if (!entro) hacer(function () { /* nada */ }); });
  }
  // `sigue`: si mientras esperaba el turno ha cambiado de idea, no se toca nada.
  function ponCalidad(sigue, elige, listo) {
    bajando = true; elegida = false;
    conTurno(function (suelta) {
      const acaba = function (ok) { bajando = false; suelta(); listo(ok); };
      if (!sigue()) { acaba(false); return; }
      let guardada = null;
      try { guardada = localStorage.getItem('video-quality'); } catch (e) { /* nada */ }
      const repone = function () {
        if (elegida) return;   // la suya sí se guarda
        try { if (guardada == null) localStorage.removeItem('video-quality'); else if (localStorage.getItem('video-quality') !== guardada) localStorage.setItem('video-quality', guardada); } catch (e) { /* nada */ }
      };
      // Cada poco y no solo al final: es la misma para todas las pestañas, y otro directo que arrancara
      // justo entonces cogía la de este y se quedaba en 160p.
      calidadPorMenu(elige, function (ok) {
        const cada = setInterval(repone, 100);
        setTimeout(function () { clearInterval(cada); repone(); acaba(ok); }, 1500);
      });
    });
  }
  // De «De fondo» a «Lo estoy viendo», o al apagarlo: vuelve la calidad que había. En una pausa publicitaria
  // el menú no trae las calidades, así que insiste, cada vez más espaciado, unos cinco minutos.
  function subeCalidad(van) {
    clearTimeout(subeLuego);
    if (sinVer || bajaRes || !bajada || bajando) return;   // si está a medio bajar, la llama ella al acabar
    const luego = function () { if (van < 14) subeLuego = setTimeout(function () { subeCalidad(van + 1); }, Math.min(4000 * Math.pow(1.5, van), 30000)); };
    if (document.querySelector('[data-a-target="player-settings-menu"]')) { luego(); return; }   // lo está usando la persona
    let iba = false;   // el video estaba en marcha justo antes de tocarla
    ponCalidad(function () {
      const v = document.querySelector('video');
      iba = !!v && !v.paused; if (iba) tocada = false;
      return bajada && !bajaRes && !sinVer;
    }, function (opts) {
      return (elegida && opts.find(marcada)) || opts.find(function (o) { return limpio(o.textContent) === calidadAntes; }) || opts[0];
    }, function (ok) {
      if (iba) setTimeout(function () { vigilaPausa(1); }, 1600);
      if (ok) bajada = false; else luego();
      if (bajaRes) bajaCalidad();
    });
  }
  // Si se ha quedado parado al devolverle la calidad, la pausa es nuestra: se quita. En cuanto toca algo, manda ella.
  let tocada = false;
  for (const t of ['pointerdown', 'keydown']) document.addEventListener(t, function (e) { if (e.isTrusted) tocada = true; }, true);
  function vigilaPausa(vez) {
    const v = document.querySelector('video');
    if (!v || !v.paused || tocada || deFondo || vez > 24) return;
    reanuda(v, vez); setTimeout(function () { vigilaPausa(vez + 1); }, 5000);
  }
  // La elige la persona en el menú: manda la suya y ya no hay nada que devolver. Si estaba de fondo, es que lo está viendo.
  document.addEventListener('click', function (e) {
    if (!e.isTrusted || !e.target.closest || !e.target.closest('[data-a-target="player-settings-submenu-quality-option"]')) return;
    bajada = false; elegida = true;
    if (!bajaRes) return;
    bajaRes = false;
    ipcRenderer.sendToHost('naviris-twitch', { type: 'viendo' });
  }, true);
  function bajaCalidad() {
    if (!bajaRes || bajando) return;
    const v = document.querySelector('video');
    if (!v || v.paused || !v.videoHeight || v.videoHeight <= 200) return;
    if (rutaRes !== location.pathname) { rutaRes = location.pathname; intentosRes = 0; }
    if (intentosRes >= 5) return;
    ponCalidad(function () { return bajaRes; }, function (opts) {
      // Automática, 1080p, 720p… → la última es la más baja (160p)
      const o = opts.find(marcada);
      if (!bajada) calidadAntes = o ? limpio(o.textContent) : '';
      return opts[opts.length - 1];
    }, function (ok) {
      if (ok) { intentosRes++; bajada = !elegida; }
      if (!bajaRes) subeCalidad(0);
    });
  }
  function tick() { reclamaCofre(); reclamaDrops(); checkPendingDrops(false); keepAlive(); bajaCalidad(); }
  ipcRenderer.on('naviris-autoloot', function (_e, opt) {
    // De fondo sigue contando: sin el freno de las pestañas que no se ven.
    ipcRenderer.send('wv:sin-freno', !!(opt && opt.on));
    sinVer = !!(opt && opt.espera);
    if (opt && opt.on) {
      cortaVisibilidad();
      deFondo = !!opt.lowRes;
      if (deFondo && !bajaRes) intentosRes = 0;
      bajaRes = deFondo;
      if (bajaRes && timer) bajaCalidad();
      subeCalidad(0);
      if (timer) return;
      checkPendingDrops(true); // comprobación inmediata: si ya hay drops pendientes, dispara el claimer
      tick();
      timer = setInterval(tick, 8000);
      // Reacción inmediata: al aparecer el cofre o un botón de drop, reclama enseguida (con debounce)
      try {
        let deb = null;
        // Los cambios del chat (no para nunca) no traen ni cofres ni drops.
        obs = new MutationObserver(function (muts) {
          if (muts.every(function (m) { return m.target.closest && m.target.closest('.chat-scrollable-area__message-container'); })) return;
          if (deb) return; deb = setTimeout(function () { deb = null; reclamaCofre(); reclamaDrops(); }, 800);
        });
        obs.observe(document.body || document.documentElement, { childList: true, subtree: true });
      } catch (e) { /* nada */ }
    } else {
      bajaRes = deFondo = false; subeCalidad(0);
      if (timer) { clearInterval(timer); timer = null; }
      if (obs) { obs.disconnect(); obs = null; }
    }
  });
}

// --- Botones 4 y 5 del ratón dentro de la página ---
// Con el foco en la web, el mouseup lo recibe la página y la interfaz nunca se
// entera: por eso "atrás/adelante" del ratón no respondían navegando.
window.addEventListener('mouseup', function (e) {
  if (e.button === 3 || e.button === 4) {
    e.preventDefault();
    try { ipcRenderer.sendToHost('naviris-mouse-nav', e.button === 3 ? 'back' : 'forward'); } catch (err) { /* nada */ }
  }
}, true);
window.addEventListener('auxclick', function (e) { if (e.button === 3 || e.button === 4) e.preventDefault(); }, true);

// --- Atajos que la página no usa (2026-12-05) ---
// Los atajos sin reservar (src/atajos.js) los ve primero la web: Google Docs
// abre su buscador con Ctrl+F, Slack el suyo con Ctrl+K. Se suponía que si la
// web no los usaba el webview los pasaba a la interfaz, pero medido con teclado
// real no llegaba ninguno: con el foco en la página Ctrl+F, Ctrl+K o Ctrl+G no
// hacían nada. Aquí se mira, cuando la página ya ha tenido su turno, si alguien
// llamó a preventDefault; si no, la tecla va a la interfaz, que decide si es
// un atajo suyo.
if (window === window.top) {
  window.addEventListener('keydown', function (e) {
    if (!e.isTrusted || !(e.ctrlKey || e.altKey || /^F\d+$/.test(e.key))) return;
    setTimeout(function () {
      if (e.defaultPrevented) return;
      try { ipcRenderer.sendToHost('naviris-tecla', { key: e.key, control: e.ctrlKey, shift: e.shiftKey, alt: e.altKey }); } catch (err) { /* nada */ }
    }, 0);
  }, true);
}

// --- Texto seleccionado, para la burbuja «Traducir» de la interfaz ---
// Solo en el marco principal (en un iframe las coordenadas no serían las de la
// pestaña) y nunca dentro de campos de texto: ahí se escribe, no se lee. Al
// soltar el ratón o terminar de seleccionar con el teclado se manda el texto y
// dónde está; la interfaz decide si enseña la burbuja (ajuste traducirBurbuja).
// Nada sale del equipo hasta que el usuario pulsa «Traducir».
if (window.top === window) (function () {
  var hay = false;
  function quita() { if (!hay) return; hay = false; try { ipcRenderer.sendToHost('naviris-seleccion', null); } catch (e) { /* nada */ } }
  function informa() {
    try {
      var s = window.getSelection(), t = s ? String(s).trim() : '', a = document.activeElement;
      var enCampo = a && (a.isContentEditable || a.tagName === 'INPUT' || a.tagName === 'TEXTAREA');
      if (!t || t.length > 5000 || enCampo || !s.rangeCount) { quita(); return; }
      var r = s.getRangeAt(0).getBoundingClientRect();
      if (!r.width && !r.height) { quita(); return; }
      hay = true;
      ipcRenderer.sendToHost('naviris-seleccion', { texto: t, x: r.left, y: r.top, w: r.width, h: r.height, ancho: window.innerWidth });
    } catch (e) { /* nada */ }
  }
  window.addEventListener('mouseup', function (e) { if (e.button === 0) setTimeout(informa, 0); }, true);
  window.addEventListener('keyup', function (e) { if (e.key === 'Shift' || (e.shiftKey && /^(Arrow|Home|End)/.test(e.key)) || ((e.ctrlKey || e.metaKey) && e.key === 'a')) informa(); }, true);
  document.addEventListener('selectionchange', function () { if (hay && !String(window.getSelection() || '').trim()) quita(); });
  window.addEventListener('scroll', quita, { capture: true, passive: true });
})();

// --- Formulario a medias: el ahorro de energía no duerme la pestaña ---
// Al escribir en un campo (no en buscadores ni contraseñas) se avisa UNA vez;
// al enviar el formulario se quita. La interfaz lo olvida al cambiar de página.
(function () {
  var escribiendo = false;
  document.addEventListener('input', function (e) {
    if (escribiendo) return;
    var el = e.target;
    if (!el || !e.isTrusted) return;
    var campo = el.tagName === 'TEXTAREA' || el.isContentEditable || (el.tagName === 'INPUT' && /^(text|email|tel|number|url|date|datetime-local|month|week|time)$/i.test(el.type || 'text'));
    if (!campo || el.type === 'search' || el.getAttribute('role') === 'combobox') return;
    escribiendo = true;
    try { ipcRenderer.sendToHost('naviris-escribe', true); } catch (err) { /* nada */ }
  }, true);
  document.addEventListener('submit', function () {
    if (!escribiendo) return;
    escribiendo = false;
    try { ipcRenderer.sendToHost('naviris-escribe', false); } catch (err) { /* nada */ }
  }, true);
})();

// --- Clic en la pestaña que ya estás viendo: al inicio, y otro clic, de vuelta ---
// (Dosa, 2026-12-15: «otros navegadores regresan al inicio de la página y si se
// presiona de nuevo te devuelve a donde estabas»). Lo que se desplaza es la
// página o, si la página no se mueve (apps como Gmail o Discord), el bloque
// desplazable más grande que se ve. Dónde estabas se guarda aquí, en el mundo
// aislado: al navegar se pierde solo, con la página.
(function () {
  let vuelta = null;   // { el, y }
  const sePuedeMover = (el) => el.scrollHeight > el.clientHeight + 4;
  const objetivo = () => {
    const raiz = document.scrollingElement || document.documentElement;
    if (raiz && sePuedeMover(raiz)) return raiz;
    let mejor = null, area = 0;
    for (const c of document.querySelectorAll('body *')) {
      if (c.clientHeight < 80 || !sePuedeMover(c) || !/(auto|scroll|overlay)/.test(getComputedStyle(c).overflowY)) continue;
      const r = c.getBoundingClientRect();
      const a = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
      if (a > area) { area = a; mejor = c; }
    }
    return mejor;
  };
  ipcRenderer.on('naviris-subir', () => {
    const el = objetivo(); if (!el) return;
    const comportamiento = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    if (el.scrollTop > 0) { vuelta = { el, y: el.scrollTop }; el.scrollTo({ top: 0, behavior: comportamiento }); }
    else if (vuelta && vuelta.el === el && vuelta.el.isConnected) { const y = vuelta.y; vuelta = null; el.scrollTo({ top: y, behavior: comportamiento }); }
  });
})();

// --- Rellenar cuando el host lo pida (tras verificación de Windows) ---
ipcRenderer.on('naviris-fill', (_e, cred, host) => {
  // Una contraseña guardada en https nunca se escribe en una página http.
  if (!esElSitio(host) || (cred.soloHttps && location.protocol !== 'https:')) return;
  const l = cred.password == null ? { user: campoUsuarioSuelto() } : findLogin();
  if (!l) return;
  const set = (el, val) => {
    if (!el || val == null) return;
    const proto = Object.getPrototypeOf(el);
    const setter = Object.getOwnPropertyDescriptor(proto, 'value') && Object.getOwnPropertyDescriptor(proto, 'value').set;
    try { setter ? setter.call(el, val) : (el.value = val); } catch { el.value = val; }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  if (cred.username && l.user) set(l.user, cred.username);
  set(l.pass, cred.password);
  (l.pass || l.user)?.focus();
});

// --- Señal de "pestaña controlada por un agente" (indicador tipo Chrome) ---
// Un agente externo (p. ej. Claude por CDP) marca la pestaña que usa poniendo el
// atributo data-naviris-agent en <html>. El preload lo relee (corre en mundo aislado,
// pero el DOM se comparte entre mundos) y avisa a la interfaz para pintar el distintivo.
// Al quitar el atributo, se apaga. Así el usuario ve SIEMPRE qué pestañas mueve el agente.
(function () {
  function report() {
    try {
      var de = document.documentElement;
      var v = de ? de.getAttribute('data-naviris-agent') : null;
      var on = v != null && v !== '' && v !== '0' && v !== 'false';
      ipcRenderer.sendToHost('naviris-agent', { on: on, label: on ? v : '' });
    } catch (e) { /* nada */ }
  }
  try {
    // Observa 'document' (siempre existe en el preload) con subtree, para captar el
    // atributo en <html> aunque documentElement todavía no exista al arrancar el
    // preload. Observar directamente documentElement fallaba: era null en ese instante.
    new MutationObserver(report).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-naviris-agent'] });
  } catch (e) { /* nada */ }
  if (document.documentElement && document.documentElement.hasAttribute('data-naviris-agent')) report();
})();
