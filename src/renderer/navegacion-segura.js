/* Enlaces limpios (el ajuste y lo que se copia desde la interfaz sin parámetros de rastreo) y HTTPS primero (el ajuste y el aviso). */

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

// HTTPS primero: lo decide main antes de pedir la página (src/https-primero.js).
const optHttps = document.getElementById('opt-https');
optHttps.addEventListener('change', async () => {
  settings = await window.navirisApp.setSettings({ httpsPrimero: optHttps.checked });
  toast(optHttps.checked ? 'Las webs se abren por conexión segura siempre que se pueda' : 'Las direcciones http:// se abren tal cual');
});
window.navirisApp.onHttpsVuelta((host) => toast(String(host).replace(/^www\./, '') + ' no tiene conexión segura: no escribas contraseñas aquí'));
function pintaAjustesNavegacion() {
  optLimpios.checked = settings.limpiaEnlaces !== false;
  optHttps.checked = settings.httpsPrimero !== false;
}
