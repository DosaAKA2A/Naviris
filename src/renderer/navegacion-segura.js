/* Enlaces limpios: el ajuste y lo que se copia desde la interfaz sin parámetros de rastreo. */

// Lo que se quita vive en src/enlaces-limpios.js; al navegar lo aplica main.
const enlaceParaCopiar = (url) => (settings.limpiaEnlaces === false ? url : window.naviEnlaces.limpia(url));
const optLimpios = document.getElementById('opt-limpios');
optLimpios.addEventListener('change', async () => {
  settings = await window.navirisApp.setSettings({ limpiaEnlaces: optLimpios.checked });
  toast(optLimpios.checked ? 'Los enlaces se abren y se copian sin rastreadores' : 'Los enlaces se dejan como vienen');
});
/* Copiar la barra (Ctrl+C o el menú): solo si se copia ENTERA. Un trozo elegido
   a mano es justo lo que se quería copiar. */
els.urlbar.addEventListener('copy', (e) => {
  const v = els.urlbar.value;
  if (els.urlbar.selectionStart !== 0 || els.urlbar.selectionEnd !== v.length) return;
  const limpio = enlaceParaCopiar(v);
  if (limpio === v) return;
  e.preventDefault(); e.clipboardData.setData('text/plain', limpio);
});
function pintaAjustesNavegacion() { optLimpios.checked = settings.limpiaEnlaces !== false; }
