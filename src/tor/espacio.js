/* ===== La VPN como un espacio más, por dentro (2026-12-24) =====
   El otro lado de vpn-espacio.js: esta ventana no se enseña sola, se pone donde estaba la
   de siempre cuando se lo piden, y al elegir otro espacio, cerrar o apagar se lo dice a
   ella. Sin canal (las pruebas de test/tor, que la arrancan suelta) se ve como siempre. */
'use strict';
const { asoma, suelta } = require('../vpn-espacio');

function monta({ app, win, proceso = process, avisa, pinta, lista }) {
  const di = (m) => { try { proceso.send(m); } catch { /* el otro ya no está */ } };
  const sitio = () => ({ caja: win.isDestroyed() ? null : win.getNormalBounds(), maxima: !win.isDestroyed() && win.isMaximized() });
  let sale = false;

  async function entra(m) {
    await lista;
    if (win.isDestroyed()) return;
    avisa('vpn:entra', { tema: m.tema, espacios: Array.isArray(m.espacios) ? m.espacios : [] });
    await asoma(win, m.caja, m.maxima === true, pinta);
    if (win.isDestroyed()) return;
    avisa('vpn:visible'); di({ que: 'dentro' });
  }

  proceso.on('message', (m) => {
    if (!m || typeof m !== 'object') return;
    if (m.que === 'entra') entra(m).catch((e) => console.warn('[Naviris] VPN sin mostrar:', e.message));
    else if (m.que === 'foco') suelta(win);   // la otra ya se ha escondido: el teclado, aquí
    else if (m.que === 'esconde') { if (!win.isDestroyed()) { win.setAlwaysOnTop(false); win.hide(); avisa('vpn:escondida'); } di({ que: 'escondida' }); }
    else if (m.que === 'alfrente') { if (!win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); } }
    else if (m.que === 'adios') { sale = true; app.quit(); }
  });
  // Si el otro Naviris se cierra o se cae, esta se va con él.
  proceso.on('disconnect', () => { sale = true; app.quit(); });
  // La X cierra «la ventana», que para la persona es una sola: decide la de siempre.
  win.on('close', (e) => { if (sale) return; e.preventDefault(); const s = sitio(); win.hide(); di({ que: 'cierra', ...s }); });
  app.on('before-quit', () => { sale = true; });
  lista.then(() => di({ que: 'lista' }));

  return {
    vuelve: (espacio, apaga = false) => di({ que: 'vuelve', espacio, apaga, ...sitio() }),
    fuera: (url) => di({ que: 'fuera', url, ...sitio() }),
    ventana: (privada) => di({ que: 'ventana', privada }),
    tema: (tema) => di({ que: 'tema', tema }),
    estado: (e) => di({ que: 'estado', pais: e.pais || null, listo: e.estado === 'listo' })
  };
}

module.exports = { monta };
