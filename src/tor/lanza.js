/* ===== Abrir la ventana con Tor desde el Naviris de siempre (2026-12-24) =====
   Prepara el programa de Tor (la primera vez lo baja), le hace un perfil de usar y tirar
   y arranca otro Naviris en modo Tor (modo.js). Si ya hay uno abierto, es él quien abre
   otra ventana: la cerradura de «una sola instancia» va por carpeta de perfil.

   Al perfil nuevo solo le llegan unos pocos ajustes de gusto (AJUSTES). Ni historial, ni
   marcadores, ni contraseñas, ni cuenta: no es que se escondan, es que no están. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const instala = require('./instala');
const { ARG } = require('./modo');
const { limpiaEstado } = require('./proceso');
const { CON_TOR } = require('../buscadores');

const AJUSTES = ['hardwareAcceleration', 'lightMode', 'temaIcono', 'adblockEnabled', 'atajos', 'mouseNav', 'tabsVerticales', 'sonidos', 'powerSaver', 'dormirTras', 'limiteMemoria', 'traducirA'];
const FIJOS = { buscador: 'google', restoreSession: false, updatesAuto: false, smartSearch: false, httpsPrimero: true, limpiaEnlaces: true, avisoPeligros: true, blockPasskeys: true, agentMode: false, adblockWhitelist: [], permissions: {}, addons: {} };

/* Lo único de esa ventana que se recuerda de una vez a otra: qué buscador se eligió. */
const recordado = (base) => path.join(base, 'tor', 'ajustes.json');
function leeRecordado(base) {
  try { const { buscador } = JSON.parse(fs.readFileSync(recordado(base), 'utf8')); return CON_TOR.includes(buscador) ? { buscador } : {}; } catch { return {}; }
}
function recuerda(base, { buscador }) {
  if (!CON_TOR.includes(buscador)) return;
  try { fs.writeFileSync(recordado(base), JSON.stringify({ buscador })); } catch (e) { console.warn('[Naviris] Buscador sin guardar:', e.message); }
}

const perfilDe = (base) => path.join(base, 'tor', 'perfil');

// Chromium deja `lockfile` abierto mientras corre: si no se puede borrar, está en marcha.
function enMarcha(perfil) {
  const f = path.join(perfil, 'lockfile');
  if (!fs.existsSync(f)) return false;
  try { fs.unlinkSync(f); return false; } catch { return true; }
}
async function limpiaPerfil(base) {
  const p = perfilDe(base);
  if (enMarcha(p)) return false;
  await limpiaEstado(path.join(base, 'tor', 'datos'));   // tras un cierre de golpe Tor deja escrito a qué hora se usó
  await fs.promises.rm(p, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch(() => { /* la próxima vez */ });
  return true;
}

// Al abrir Naviris: si la VPN de antes sigue viva se espera a que acabe, mirando cada minuto.
async function limpiaRestos(base, cada = 60000) {
  if (!fs.existsSync(perfilDe(base)) || await limpiaPerfil(base)) return;
  setTimeout(() => limpiaRestos(base, cada), cada).unref();
}

/* `ejecutable` y `delante`: cómo se arranca Naviris (en desarrollo lleva la carpeta de
   la app). `ajustesArchivo`: el nombre del archivo de ajustes de un perfil. */
async function abre({ base, ajustes, tema, version, ajustesArchivo, ejecutable, delante = [], detras = [], descarga, avisa, entorno = process.env, alCerrar = () => {}, canal = false }) {
  await instala.prepara({ base, descarga, avisa });
  const perfil = perfilDe(base);
  if (!enMarcha(perfil)) {
    await limpiaPerfil(base);
    await fs.promises.mkdir(perfil, { recursive: true });
    const a = { ...FIJOS, ...leeRecordado(base), appVersion: version, versionVista: version };
    for (const k of AJUSTES) if (ajustes[k] !== undefined) a[k] = ajustes[k];
    await fs.promises.writeFile(path.join(perfil, ajustesArchivo), JSON.stringify(a, null, 2));
  }
  // La hora de las webs es la universal: la de aquí dice en qué país se está.
  const env = { ...entorno, TZ: 'UTC' };
  // Ni un proxy del equipo, ni el archivo donde Chromium apuntaría las claves de cada conexión.
  for (const k of Object.keys(env)) if (/^((https?|all|no|ftp|socks)_proxy|SSLKEYLOGFILE)$/i.test(k)) delete env[k];
  const hijo = spawn(ejecutable, [...delante, ARG, '--tor-base=' + base, '--tor-tema=' + (tema || ''), '--user-data-dir=' + perfil, ...detras], canal ? { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], env, windowsHide: false } : { detached: true, stdio: 'ignore', env, windowsHide: false });   // con `canal`, ver vpn-espacio.js
  await new Promise((bien, mal) => { hijo.once('spawn', bien); hijo.once('error', mal); });
  hijo.limpio = new Promise((r) => hijo.once('exit', () => { limpiaPerfil(base).catch(() => {}).then(() => { r(); alCerrar(); }); }));   // cuando ya no queda nada suyo en el disco
  if (!canal) hijo.unref();
  return hijo;
}

module.exports = { abre, recuerda, leeRecordado, limpiaPerfil, limpiaRestos, perfilDe, enMarcha, AJUSTES, FIJOS };
