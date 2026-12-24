/* ===== La ventana con Tor es OTRO Naviris (2026-12-24) =====
   Dosa: «NADA se nos puede escapar». Brave mete Tor en el mismo navegador porque
   toca Chromium por dentro; en Electron no se puede, y desde fuera se escapan cosas:
   un <link rel="dns-prefetch"> resuelve el nombre por el DNS de casa aunque la sesión
   tenga proxy, por ejemplo. Así que esta ventana es una instancia aparte de Naviris:
   otro proceso, otra carpeta de perfil (se borra al cerrar) y TODO CERRADO DE FÁBRICA.
   Lo que se olvide no sale: falla.

   Las capas, de fuera a dentro. Cada una bastaría por sí sola para lo suyo:
     1. El proxy de TODO el proceso es una dirección en la que no hay nadie (AGUJERO).
        Solo las sesiones de las pestañas apuntan al puente de Tor (sesiones.js), y se
        comprueba antes de usarlas. Una petición de Naviris hecha por otro lado
        (iconos, tiempo, actualizaciones, listas…) se queda sin salida.
     2. No hay DNS: cualquier nombre falla dentro del equipo (host-resolver-rules). A
        Tor le llega el nombre sin resolver y lo resuelve la salida.
     3. Nada de UDP: ni QUIC, ni WebTransport, ni WebRTC (también en sesiones.js).
     4. Node no se conecta a ningún sitio que no sea Tor, no pregunta al DNS y no
        lanza más programa que tor.exe (cierraNode).
   Se comprueba mirando el equipo desde fuera: test/tor-fugas.js. */
'use strict';
const path = require('node:path');

const ARG = '--ventana-tor';
const AGUJERO = 'socks5://127.0.0.1:1';

/* Lo que manda quien la abre (lanza.js). Solo se miran las opciones de verdad: lo que
   va detrás de --single-argument es un enlace, y no puede encender ni apagar esto. */
function leeModo(opciones) {
  if (!opciones.includes(ARG)) return null;
  const valor = (n) => { const a = opciones.find((x) => x.startsWith(n + '=')); return a ? a.slice(n.length + 1) : ''; };
  const tema = valor('--tor-tema');
  return { base: valor('--tor-base'), tema: /^[a-z]{1,12}$/.test(tema) ? tema : '' };
}

// Va lo primero, antes de que Electron esté listo. Los `enable-features` y
// `disable-features` los junta main.js con los suyos (RASGOS).
const RASGOS = {
  // Sin cookies de terceros (un rastreador metido en dos webs no las une) y sin
  // compartir conexiones entre webs distintas.
  enciende: ['ForceThirdPartyCookieBlockingEnabled', 'PartitionConnectionsByNetworkIsolationKey'],
  apaga: ['WebRtcAllowInputVolumeAdjustment', 'AsyncDns', 'DnsOverHttpsUpgrade', 'MediaRouter', 'OptimizationHints', 'SpeculationRulesPrefetchFuture',
    // Sin esto Windows enseña a cualquier programa el título de lo que suena aquí (centro multimedia).
    'HardwareMediaKeyHandling']
};
function cierraChromium(app) {
  const pon = (n, v) => (v === undefined ? app.commandLine.appendSwitch(n) : app.commandLine.appendSwitch(n, v));
  pon('proxy-server', AGUJERO);
  pon('proxy-bypass-list', '<-loopback>');                       // ni localhost se libra
  pon('host-resolver-rules', 'MAP * ~NOTFOUND , EXCLUDE 127.0.0.1');
  pon('disable-quic');
  pon('no-pings');
  for (const n of ['disable-background-networking', 'disable-component-update', 'disable-domain-reliability', 'disable-breakpad', 'disable-sync', 'no-default-browser-check']) pon(n);
}

/* Node (el proceso principal) solo puede hablar con Tor y con el propio puente: los
   puertos los dan de alta ellos con `permite`. Se cierra en la raíz (Socket.connect,
   por donde pasan http, https, tls y fetch) y en los nombres. */
function cierraNode({ programa }) {
  const net = require('node:net'), dns = require('node:dns'), dgram = require('node:dgram'), hijos = require('node:child_process');
  const puertos = new Set();
  const niega = (que) => { const e = new Error('Cerrado en la ventana con Tor: ' + que); e.code = 'ECERRADO'; return e; };
  const cortados = [];
  const apunta = (que) => { cortados.push(que); if (cortados.length > 200) cortados.shift(); return niega(que); };

  const conecta = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    // connect(opciones) | connect(puerto[, host]) | connect(ruta), y la forma ya normalizada [opciones, cb]
    const a = Array.isArray(args[0]) ? args[0] : args;
    const o = a[0] !== null && typeof a[0] === 'object' ? a[0] : typeof a[0] === 'string' && !/^\d+$/.test(a[0]) ? { path: a[0] } : { port: a[0], host: typeof a[1] === 'string' ? a[1] : undefined };
    const ok = !o.path && o.host === '127.0.0.1' && puertos.has(Number(o.port));
    if (!ok) { const e = apunta('conexión a ' + (o.path || (o.host || 'localhost') + ':' + o.port)); process.nextTick(() => this.destroy(e)); return this; }
    return conecta.apply(this, args);
  };

  const mira = dns.lookup;
  const nombre = (h) => h === '127.0.0.1';
  dns.lookup = function (host, op, cb) { const f = typeof op === 'function' ? op : cb; if (nombre(host)) return mira.apply(dns, arguments); const e = apunta('nombre ' + host); process.nextTick(() => f && f(e)); return {}; };
  const miraP = dns.promises.lookup;
  dns.promises.lookup = (host, op) => (nombre(host) ? miraP.call(dns.promises, host, op) : Promise.reject(apunta('nombre ' + host)));
  for (const n of Object.keys(dns)) if (/^(resolve|reverse|lookupService)/.test(n)) dns[n] = (...a) => { const f = a.find((x) => typeof x === 'function'), e = apunta('nombre ' + a[0]); process.nextTick(() => f && f(e)); return {}; };
  for (const n of Object.keys(dns.promises)) if (/^(resolve|reverse|lookupService)/.test(n)) dns.promises[n] = (h) => Promise.reject(apunta('nombre ' + h));
  for (const C of [dns.Resolver, dns.promises.Resolver]) for (const n of Object.getOwnPropertyNames(C.prototype)) if (/^(resolve|reverse)/.test(n)) C.prototype[n] = (h) => { throw apunta('nombre ' + h); };

  dgram.createSocket = () => { throw apunta('UDP'); };
  dgram.Socket.prototype.bind = dgram.Socket.prototype.send = dgram.Socket.prototype.connect = () => { throw apunta('UDP'); };

  /* Programas: solo tor.exe, y solo el de su carpeta. Los demás (yt-dlp, PowerShell…)
     se conectarían por su cuenta, sin pasar por nada de lo de arriba. */
  const permitido = programa ? path.resolve(programa).toLowerCase() : null;
  const esTor = (f) => !!permitido && path.resolve(String(f)).toLowerCase() === permitido;
  const lanza = hijos.spawn;
  hijos.spawn = function (f, ...r) { if (!esTor(f)) throw apunta('programa ' + path.basename(String(f))); return lanza.call(hijos, f, ...r); };
  for (const n of ['exec', 'execFile', 'execSync', 'execFileSync', 'spawnSync', 'fork']) hijos[n] = (f) => { throw apunta('programa ' + path.basename(String(f).split(' ')[0])); };

  return { permite: (p) => { puertos.add(Number(p)); }, quita: (p) => { puertos.delete(Number(p)); }, cortados };
}

/* Lo de Electron que abre otros programas: un enlace mailto:, magnet: o de otra
   aplicación, o un documento descargado, se conectaría con la IP de verdad. */
function cierraElectron({ shell, net, clipboard, ClipboardItem }) {
  /* Lo que se copia aquí va marcado para que no entre en ningún historial: ni el de Windows (Win+V)
     ni su nube, ni el widget Portapapeles del Naviris de siempre, que dejaba la dirección en el disco. */
  if (clipboard && ClipboardItem) {
    const w = (f) => `electron application/osclipboard;format="${f}"`, cero = () => new Blob([new Uint8Array(4)]);
    clipboard.writeText = (t) => clipboard.write([new ClipboardItem({ 'text/plain': String(t), [w('ExcludeClipboardContentFromMonitorProcessing')]: cero(), [w('CanIncludeInClipboardHistory')]: cero(), [w('CanUploadToCloudClipboard')]: cero() })]);
  }
  const no = (que) => () => { console.warn('[Naviris] Ventana con Tor: no se abre', que); return Promise.reject(new Error('Cerrado en la ventana con Tor: ' + que)); };
  shell.openExternal = no('otro programa');
  shell.openPath = () => Promise.resolve('Cerrado en la ventana con Tor');
  shell.writeShortcutLink = () => false;
  // Las peticiones sueltas de Naviris: ya no saldrían (capa 1); así ni se intentan, y se ve cuál era.
  const cortadas = [];
  net.fetch = (u) => { cortadas.push(String((u && u.url) || u)); return Promise.reject(new Error('Cerrado en la ventana con Tor')); };
  return { cortadas };
}

module.exports = { ARG, AGUJERO, RASGOS, leeModo, cierraChromium, cierraNode, cierraElectron };
