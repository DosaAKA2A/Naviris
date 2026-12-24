/* ===== La VPN como un espacio más, por dentro (2026-12-24) =====
   El otro lado de vpn-espacio.js: esta ventana no se enseña sola, se pone donde estaba la
   de siempre cuando se lo piden, y al elegir otro espacio, cerrar o apagar se lo dice a
   ella. Sin canal (las pruebas de test/tor, que la arrancan suelta) se ve como siempre. */
'use strict';
const { debajo, suelta } = require('../vpn-espacio');

function monta({ app, win, proceso = process, avisa, pinta, lista }) {
  const di = (m) => { try { proceso.send(m); } catch { /* el otro ya no está */ } };
  let sale = false;

  // Lo que pide la otra ventana, y lo que se le contesta cuando está hecho.
  const HACE = {
    hola: async () => { await lista; return 'lista'; },
    entra: async (m) => {
      await lista;
      // La misma identidad que la otra: la barra de tareas las tiene por un solo programa.
      if (typeof m.identidad === 'string' && m.identidad) win.setAppDetails({ appId: m.identidad });
      avisa('vpn:entra', { tema: m.tema, espacios: Array.isArray(m.espacios) ? m.espacios : [] });
      await debajo(win, m.caja, m.maxima === true, pinta); return 'debajo';
    },
    sube: () => { win.setAlwaysOnTop(true); avisa('vpn:visible'); return 'arriba'; },
    foco: () => { suelta(win); },
    tapa: () => { avisa('vpn:paso', true); win.setAlwaysOnTop(true); return { que: 'tapada', caja: win.getNormalBounds(), maxima: win.isMaximized() }; },
    baja: () => { win.setAlwaysOnTop(false); return 'bajada'; },
    esconde: () => { win.setAlwaysOnTop(false); win.hide(); avisa('vpn:escondida'); return 'escondida'; },
    alfrente: () => { if (win.isMinimized()) win.restore(); win.focus(); }
  };
  proceso.on('message', async (m) => {
    if (!m || typeof m !== 'object') return;
    if (m.que === 'adios') { sale = true; app.quit(); return; }
    if (!Object.hasOwn(HACE, m.que) || win.isDestroyed()) return;
    try { const ya = await HACE[m.que](m); if (ya) di(typeof ya === 'string' ? { que: ya } : ya); } catch (e) { console.warn('[Naviris] VPN, ' + m.que + ':', e.message); }
  });
  // Si el otro Naviris se cierra o se cae, esta se va con él.
  proceso.on('disconnect', () => { sale = true; app.quit(); });
  // La X cierra «la ventana», que para la persona es una sola: decide la de siempre.
  win.on('close', (e) => { if (sale) return; e.preventDefault(); win.hide(); di({ que: 'cierra' }); });
  app.on('before-quit', () => { sale = true; });

  return {
    vuelve: (espacio, apaga = false) => { avisa('vpn:paso', true); di({ que: 'vuelve', espacio, apaga }); },
    fuera: (url) => { avisa('vpn:paso', true); di({ que: 'fuera', url }); },
    ventana: (privada) => di({ que: 'ventana', privada }),
    tema: (tema) => di({ que: 'tema', tema }),
    estado: (e) => di({ que: 'estado', pais: e.pais || null, listo: e.estado === 'listo' })
  };
}

module.exports = { monta };
