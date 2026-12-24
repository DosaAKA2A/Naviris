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
/* Con Tor, lo que se copia de la propia interfaz pasa por main, que lo marca para que no entre en
   ningún historial (ver cierraElectron en tor/modo.js). Lo que copia una web ya va marcado. */
if (IS_TOR) for (const que of ['copy', 'cut']) document.addEventListener(que, (e) => {
  const a = document.activeElement, campo = a && a.selectionStart != null ? a : null;
  const t = campo ? campo.value.slice(campo.selectionStart, campo.selectionEnd) : String(getSelection());
  if (!t) return;
  e.preventDefault(); e.stopImmediatePropagation();
  window.navirisApp.clipWrite(campo === els.urlbar && t === campo.value ? enlaceParaCopiar(t) : t);
  if (que === 'cut' && campo && !campo.readOnly) { campo.setRangeText('', campo.selectionStart, campo.selectionEnd, 'end'); campo.dispatchEvent(new Event('input', { bubbles: true })); }
}, true);
const copiaTexto = (t) => (IS_TOR ? window.navirisApp.clipWrite(t).then((ok) => { if (!ok) throw new Error('no'); }) : navigator.clipboard.writeText(t));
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
