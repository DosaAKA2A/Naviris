/* ===== La ventana con Tor, por dentro (2026-12-24) =====
   Junta las piezas en el proceso principal del Naviris aparte (modo.js): el programa
   de Tor (proceso.js), el puente (puente.js) y las sesiones de las pestañas
   (sesiones.js), y contesta a la interfaz (renderer/tor.js).

   Tor arranca en cuanto arranca el proceso, a la vez que se monta la ventana. Lo que se
   pida mientras conecta espera en el puente: no hay que esperar para escribir. */
'use strict';
const crypto = require('node:crypto');
const path = require('node:path');
const { Tor } = require('./proceso');
const { Puente } = require('./puente');
const { creaSesiones, filtra } = require('./sesiones');
const instala = require('./instala');
const { ofrece, NO_COINCIDEN } = require('./paises');
const { creaVigia } = require('./bloqueo');
const { creaGoogle, captcha } = require('./google');
const { dominioDe } = require('../sitio');

const LETRAS = 'abcdefghijklmnopqrstuvwxyz0123456789';
const nombreNuevo = () => 'tor-' + [...crypto.randomBytes(16)].map((b) => LETRAS[b % 36]).join('');

function monta({ session, ipcMain, soloUI, base, cierre, montaSesion, avisa, tu = '', alPreparar = () => {}, alCerrar = () => {} }) {
  const programa = instala.carpetaDe(base);
  const tor = new Tor({ programa, datos: path.join(base, 'tor', 'datos'), permite: cierre.permite });
  const google = creaGoogle({ tor });
  const puente = new Puente({ webDe: dominioDe, puertoTor: () => tor.puerto(), nombre: google.nombre, alFallar: google.falla });
  const sesiones = creaSesiones({ session, puente, monta: montaSesion, permite: cierre.permite, quita: cierre.quita });

  let motivo = null;
  const estado = () => ({ estado: motivo ? 'error' : tor.estado, progreso: tor.progreso, motivo: motivo || tor.motivo, pais: tor.pais, comprobado: tor.comprobado, sinRed: tor.sinRed, tu });   // `tu`: el país de la configuración de Windows, para el mapa
  tor.on('estado', () => avisa('tor:estado', estado()));
  tor.on('salida', (quien) => avisa('tor:salida', quien));
  tor.on('ruta', () => avisa('tor:ruta-cambia'));
  const vigia = creaVigia({ avisa: (particion, url) => avisa('tor:bloqueo', { particion, url }) });
  // Si Tor se cae, las conexiones se cortan solas (el puente se queda sin a quién pasarlas). Se levanta una vez.
  let caidas = 0;
  tor.on('fin', () => { if (tor.motivo === 'caido' && caidas++ < 2) setTimeout(arranca, 500); });
  async function arranca() {
    motivo = null;
    if (!(await instala.estaBien(programa))) { motivo = 'borrado'; avisa('tor:estado', estado()); return; }
    tor.arranca().then(() => { caidas = 0; }, (e) => console.warn('[Naviris] Tor:', e.message));
  }
  arranca();

  /* Siempre hay una sesión preparada de más: la pestaña nueva la coge al momento. */
  let suelta = null;
  const otra = () => { const p = nombreNuevo(); return sesiones.prepara(p).then(() => { alPreparar(p, sesiones.sesion(p)); return p; }); };
  const repone = () => { suelta = otra(); suelta.catch((e) => console.error('[Naviris] Sesión con Tor:', e.message)); };
  async function nueva() { if (!suelta) repone(); const p = suelta; repone(); return p; }

  ipcMain.handle('tor:estado', soloUI(() => estado()));
  ipcMain.handle('tor:nueva', soloUI(() => nueva()));
  const suelta_ = (p) => { if (sesiones.lista(p)) { alCerrar(p); google.olvida(p); vigia.olvida(p); sesiones.cierra(p); } };
  ipcMain.on('tor:suelta', soloUI((_e, p) => suelta_(p)));
  ipcMain.on('tor:reintenta', soloUI(() => { if (tor.estado !== 'listo') arranca(); }));
  ipcMain.handle('tor:paises', soloUI(async () => { try { return ofrece(await tor.paises()).filter((p) => !descartados.has(p.pais)); } catch { return []; } }));
  // Cambiar de país: se cortan las conexiones de antes y, si el país no es lo que dice, se quita del mapa.
  const descartados = new Set();
  ipcMain.handle('tor:pon-pais', soloUI(async (_e, p) => {
    google.todas();
    const hecho = tor.ponPais(p || null); puente.nuevosCaminos(); avisa('tor:estado', estado());
    let fallo = null;
    try { await hecho; } catch (e) { fallo = { motivo: e.motivo || 'fallo', ven: e.ven || '' }; if (e.motivo) descartados.add(p); }
    puente.nuevosCaminos(); avisa('tor:estado', estado());
    return { ...estado(), fallo };
  }));
  ipcMain.handle('tor:salida', soloUI((_e, p, url) => { try { return tor.salidaDe(dominioDe(new URL(url).hostname) + '|' + p); } catch { return null; } }));
  ipcMain.on('tor:otro-camino', soloUI((_e, p, url) => { try { google.otra(p); puente.nuevoCamino(p, dominioDe(new URL(url).hostname)); } catch { /* no es una dirección */ } }));
  ipcMain.handle('tor:ruta', soloUI(() => tor.ruta(NO_COINCIDEN)));
  ipcMain.handle('tor:fallo', soloUI((_e, host) => puente.falloDe(host)));

  return {
    tor, puente, sesiones, respuesta: vigia.respuesta,
    // La respuesta para onBeforeRequest, null si sigue, o una promesa (Google mandó al captcha: por otro servidor).
    filtra: (particion, details) => {
      if (details.resourceType === 'mainFrame' && captcha(details.url)) {
        return google.reintenta(particion, details.url).then(async (vuelve) => {
          if (!vuelve) { avisa('tor:captcha', { particion, url: details.url }); return filtra({ puente, dominioDe, pagina: sesiones.pagina(particion) }, particion, details); }
          puente.nuevoCamino(particion, dominioDe(new URL(vuelve).hostname));
          await new Promise((r) => setTimeout(r, 60));   // que Chromium vea cerradas las conexiones de antes
          return { redirectURL: vuelve };
        });
      }
      return filtra({ puente, dominioDe, pagina: sesiones.pagina(particion) }, particion, details);
    },
    particionPara: async (nombre) => { await sesiones.prepara(nombre); return sesiones.sesion(nombre); },
    async para() { puente.cierra(); await tor.para(); }
  };
}

module.exports = { monta };
