/* ===== Webs peligrosas: IP loggers, phishing y malware (2026-12-21) =====
   Idea de un usuario de Discord: avisar de los enlaces peligrosos, sobre todo de
   los IP loggers (Grabify, IPLogger…), que con solo abrirlos le dan tu IP y tu
   ciudad a quien te pasó el enlace.

   Cómo se decide: la dirección se compara EN EL EQUIPO con tres listas. No se
   manda a nadie qué webs visitas (Chrome, en cambio, consulta a Google):
     · ip-logger: IP_LOGGERS (abajo, mantenida aquí) + la lista pública de
       piperun/iploggerfilter.
     · phishing: phishing-filter de malware-filter (OpenPhish, PhishTank…).
     · malware:  urlhaus-filter de malware-filter (URLhaus de abuse.ch).
   Las de malware-filter ya excluyen los dominios populares (github.com,
   discord.com, google.com…); lo que traen de alojamientos compartidos es el
   subdominio concreto (algo.github.io), no el alojamiento entero.

   Las listas se bajan al arrancar si tienen más de un día y se guardan en
   <userData>/peligros. Sin red se usa lo último guardado, y los IP loggers de
   IP_LOGGERS funcionan siempre, también el primer día.

   Lo que se hace con el resultado vive en main.js (onBeforeRequest): la página
   peligrosa no llega a pedirse y la pestaña enseña el aviso. «Entrar
   igualmente» vale para ese dominio hasta cerrar Naviris.

   Las funciones de leer listas y buscar dominios no usan Electron: se prueban
   en test/peligros.test.js. */
'use strict';

const fs = require('fs');
const path = require('path');
const { domainToASCII } = require('url');

const TIPOS = ['ip-logger', 'phishing', 'malware'];

/* Los IP loggers conocidos, todos comprobados contra la lista pública
   (2026-12-21): aquí solo para que funcionen sin red y el primer día.
   Grabify e IPLogger venden dominios que se hacen pasar por otra cosa (yoütu.be, discörd.com, spottyfly.com…),
   así que la lista es larga. Los acentos se pasan a punycode al cargar. */
const IP_LOGGERS = [
  // Grabify
  'grabify.link', 'grabify.icu', 'bmwforum.co', 'leancoding.co', 'spottyfly.com', 'stopify.co',
  'yoütu.be', 'starbucksiswrong.com', 'starbucksisbadforyou.com', 'bucks.as', 'discörd.com',
  'minecräft.com', 'freegiftcards.co', 'disçordapp.com', 'särahah.eu', 'särahah.pl', 'xda-developers.us',
  'quickmessage.us', 'fortnight.space', 'fortnitechat.site', 'youshouldclick.us', 'joinmy.site',
  'foot.wiki', 'gaming-at-my.best', 'progaming.monster', 'screenshare.host', 'imageshare.best', 'screenshot.best',
  'gamingfun.me', 'catsnthing.com', 'catsnthings.fun', 'curiouscat.club', 'shrekis.life', 'otherhalf.life',
  'dateing.club', 'lovebird.guru', 'trulove.guru', 'headshot.monster', 'datasig.io', 'datauth.io',
  // IPLogger
  'iplogger.org', 'iplogger.com', 'iplogger.ru', 'iplogger.info',
  '2no.co', 'iplis.ru', 'ezstat.ru', 'yip.su', 'ipgrabber.ru',
  'ipgraber.ru', 'blasze.com', 'blasze.tk', 'ps3cfw.com',
  // Otros
  'ip-tracker.org'
];

/* Acortadores de enlaces de redirección simple (un 301/302 al destino): a
   estos se les puede preguntar a dónde llevan sin abrir ninguna página. Las
   pasarelas con anuncios y cuenta atrás (ouo.io, linkvertise…) no: esas las
   resuelve el addon Strainer. */
const ACORTADORES = [
  'bit.ly', 'bitly.com', 'j.mp', 'tinyurl.com', 't.co', 'is.gd', 'v.gd', 'cutt.ly', 'rebrand.ly', 'ow.ly',
  'buff.ly', 'shorturl.at', 'rb.gy', 'tiny.cc', 's.id', 'bit.do', 't.ly', 'lnkd.in', 'qrco.de', 'shorturl.gg',
  'short.gy', 'tiny.one', 'urlz.fr', 'acortar.link', 'shre.ink', 'goo.su', 'clck.ru', 'surl.li', 'bl.ink',
  'snip.ly', 'dub.sh', 'dub.co', 'tr.ee', 'lc.cx', 'x.gd', 'u.to', 'han.gl', 'link.ly'
];

const FUENTES = [
  { tipo: 'ip-logger', archivo: 'ip-logger.txt', url: 'https://raw.githubusercontent.com/piperun/iploggerfilter/master/filterlist' },
  { tipo: 'phishing', archivo: 'phishing.txt', url: 'https://malware-filter.gitlab.io/malware-filter/phishing-filter-domains.txt' },
  { tipo: 'malware', archivo: 'malware.txt', url: 'https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-domains.txt' }
];
// Dónde decir «es un error» según quién lo detectó.
const REPORTE = {
  'ip-logger': 'https://github.com/piperun/iploggerfilter/issues',
  phishing: 'https://gitlab.com/malware-filter/phishing-filter/-/issues',
  malware: 'https://gitlab.com/malware-filter/urlhaus-filter/-/issues'
};
const NOMBRE_FUENTE = { 'ip-logger': 'Lista de IP loggers', phishing: 'Lista de phishing', malware: 'Lista de malware (URLhaus)' };
const REFRESCO_MS = 24 * 3600 * 1000;

/* ---------- Leer listas (sin Electron) ---------- */

// Un dominio en minúsculas y en ASCII (punycode), o '' si no es un dominio.
function normaliza(host) {
  let h = String(host || '').trim().toLowerCase().replace(/\.$/, '');
  if (!h || h.length > 253) return '';
  if (/[^\x00-\x7f]/.test(h)) h = domainToASCII(h) || '';
  return /^[a-z0-9.-]+$/.test(h) && h.includes('.') ? h : '';
}

/* Una lista a un Set de dominios. Entiende los tres formatos que llegan:
   un dominio por línea, hosts («0.0.0.0 dominio») y reglas de red de
   AdBlock («||dominio^$opciones»). Las reglas con ruta o comodín se ignoran:
   aquí se juzga el dominio entero. */
const DOMINIO_LIMPIO = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
function leeLista(texto) {
  const set = new Set();
  for (let linea of String(texto || '').split(/\r?\n/)) {
    // Casi todas las líneas son ya un dominio en limpio: sin más cuentas (son decenas de miles).
    if (linea.length < 254 && DOMINIO_LIMPIO.test(linea)) { set.add(linea); continue; }
    linea = linea.trim();
    if (!linea || /^[!#[]/.test(linea)) continue;
    let h = linea;
    if (h.startsWith('||')) {
      const m = h.match(/^\|\|([^/^$*|]+)\^?(\$.*)?$/);
      if (!m) continue;
      h = m[1];
    } else {
      const partes = h.split(/\s+/);
      h = /^(0\.0\.0\.0|127\.0\.0\.1)$/.test(partes[0]) && partes[1] ? partes[1] : partes[0];
    }
    const n = normaliza(h);
    if (n && n !== 'localhost') set.add(n);
  }
  return set;
}

// El tipo de peligro de un host (o de alguno de sus dominios padre), o null.
function tipoDe(host, listas) {
  let h = normaliza(host);
  while (h && h.includes('.')) {
    for (const tipo of TIPOS) if (listas[tipo] && listas[tipo].has(h)) return tipo;
    h = h.slice(h.indexOf('.') + 1);
  }
  return null;
}

function hostDe(url) {
  try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname : ''; } catch { return ''; }
}

const SET_ACORTADORES = new Set(ACORTADORES);
function esAcortador(url) {
  const h = normaliza(hostDe(url));
  return !!h && (SET_ACORTADORES.has(h) || SET_ACORTADORES.has(h.replace(/^www\./, '')));
}

/* ---------- Estado del proceso principal ---------- */

const listas = { 'ip-logger': new Set(IP_LOGGERS.map(normaliza).filter(Boolean)), phishing: new Set(), malware: new Set() };
const permitidos = new Set();   // dominios con «Entrar igualmente», hasta cerrar Naviris
const bloqueados = new Map();   // url -> { tipo, host, origen }, para la página de aviso
let carpeta = null;

function revisa(url) {
  const host = hostDe(url);
  if (!host) return null;
  const tipo = tipoDe(host, listas);
  if (!tipo) return null;
  for (const p of permitidos) if (host === p || host.endsWith('.' + p)) return null;
  return { tipo, host };
}

// Lo que la pestaña necesita para pintar el aviso de una dirección cortada.
function apunta(url, info, origen) {
  bloqueados.set(url, { ...info, origen: origen || null, fuente: NOMBRE_FUENTE[info.tipo], reporte: REPORTE[info.tipo] });
  if (bloqueados.size > 50) bloqueados.delete(bloqueados.keys().next().value);
}
const infoDe = (url) => bloqueados.get(url) || null;

function permite(host) {
  const h = normaliza(host);
  if (h) permitidos.add(h);
  return !!h;
}

function cargaDeDisco() {
  for (const f of FUENTES) {
    try {
      const set = leeLista(fs.readFileSync(path.join(carpeta, f.archivo), 'utf8'));
      if (f.tipo === 'ip-logger') for (const h of listas['ip-logger']) set.add(h);
      if (set.size) listas[f.tipo] = set;
    } catch { /* aún no bajada */ }
  }
}

async function baja(fetchTexto) {
  let ok = 0;
  for (const f of FUENTES) {
    try {
      const texto = await fetchTexto(f.url);
      const set = leeLista(texto);
      if (set.size < 5) continue;   // una respuesta rara no vacía la lista buena
      fs.mkdirSync(carpeta, { recursive: true });
      fs.writeFileSync(path.join(carpeta, f.archivo), texto, 'utf8');
      if (f.tipo === 'ip-logger') for (const h of IP_LOGGERS) { const n = normaliza(h); if (n) set.add(n); }
      listas[f.tipo] = set; ok++;
    } catch (e) { console.log('[Naviris] No se pudo bajar la lista de ' + f.tipo + ':', e.message); }
  }
  if (ok) { try { fs.writeFileSync(path.join(carpeta, 'meta.json'), JSON.stringify({ actualizado: Date.now() }), 'utf8'); } catch { /* nada */ } }
}

// Al arrancar: lo guardado al momento y, si tiene más de un día, se baja de nuevo.
function init(dirUsuario, fetchTexto) {
  carpeta = path.join(dirUsuario, 'peligros');
  cargaDeDisco();
  let actualizado = 0;
  try { actualizado = JSON.parse(fs.readFileSync(path.join(carpeta, 'meta.json'), 'utf8')).actualizado || 0; } catch { /* nunca */ }
  const toca = () => baja(fetchTexto).catch(() => {});
  // Las pruebas automáticas no bajan nada de internet (lo pone test/e2e/naviris.js).
  if (process.env.NAVIRIS_SIN_LISTAS === '1') return;
  if (Date.now() - actualizado > REFRESCO_MS) setTimeout(toca, 8000);   // no compite con el arranque
  setInterval(toca, REFRESCO_MS).unref?.();
}

const cuantos = () => Object.fromEntries(TIPOS.map((t) => [t, listas[t].size]));

module.exports = { init, revisa, apunta, infoDe, permite, esAcortador, cuantos, leeLista, tipoDe, normaliza, hostDe, IP_LOGGERS, ACORTADORES, REPORTE };
