/* Olvidar este sitio: borra cookies, datos, caché y permisos del sitio que se ve, ahora o siempre al cerrar. */

const olv = { caja: document.getElementById('olvidar'), ya: document.getElementById('olvidar-ya'), siempre: document.getElementById('olvidar-siempre'), siempreIn: document.getElementById('olvidar-siempre-in') };
// El sitio de la pestaña activa: { dominio, url, particion, tab }, o null en el inicio y en páginas locales.
function sitioActivo() {
  const tab = activeTab(); if (!tab || tab.kind !== 'web') return null;
  const dominio = window.naviSitio.dominioDeUrl(tab.url);
  return dominio ? { dominio, url: tab.url, particion: particionDeTab(tab), tab } : null;
}
const espacioProtegido = (particion) => /^persist:esp-/.test(particion);
const pestanasDe = (s) => tabs.filter((t) => t.kind === 'web' && particionDeTab(t) === s.particion && window.naviSitio.urlEsDe(t.sleptUrl || t.url, s.dominio));
// Chromium guarda por origen y no dice cuáles hay: el historial y las pestañas saben qué subdominios se han visitado.
function direccionesDe(s) {
  const r = new Set();
  for (const x of [...pestanasDe(s), ...history]) { if (!window.naviSitio.urlEsDe(x.url, s.dominio)) continue; try { r.add(new URL(x.url).origin); } catch { /* nada */ } }
  return [...r];
}

// Lo llama refreshAdblockUI al abrir el panel del escudo.
function pintaOlvidar() {
  const s = sitioActivo();
  olv.caja.classList.toggle('hidden', !s);
  if (!s) return;
  olv.ya.textContent = 'Olvidar ' + s.dominio + '…';
  olv.siempre.classList.toggle('hidden', IS_PRIVATE || espacioProtegido(s.particion));   // la privada ya lo olvida todo al cerrar
  olv.siempreIn.checked = (settings.olvidarAlCerrar || []).some((x) => x.dominio === s.dominio && x.particion === s.particion);
}

function pideOlvidar() {
  const s = sitioActivo(); if (!s) { toast('Abre un sitio para olvidarlo'); return; }
  els.shieldPop.classList.add('hidden'); els.navShield.classList.remove('open');
  const n = pestanasDe(s).length;
  promptConfirm('¿Olvidar ' + s.dominio + '?', 'Se cierra tu sesión en él y se borran sus cookies, datos guardados, caché y permisos.' + (n > 1 ? ' Sus ' + n + ' pestañas se recargan.' : ' La página se recarga.') + ' Tus claves, marcadores e historial se quedan.', () => olvidaSitio(s), 'Olvidar');
}
async function olvidaSitio(s) {
  const urls = direccionesDe(s), suyas = pestanasDe(s);
  /* Dormidas mientras se limpia: una página viva volvería a escribir lo que se
     borra. Nacen de nuevo sin su lista de atrás, que guarda lo escrito en ella. */
  for (const t of suyas) { if (t.webview) duermePestana(t); t.historial = null; }
  const r = await window.navirisApp.sitioOlvida({ url: s.url, partition: s.particion, urls }).catch(() => ({ ok: false }));
  for (const t of suyas) if (t.autoLoot && t.asleep && tabs.includes(t)) { despiertaPestana(t); t.webview.classList.add('loot-live'); }
  // Solo se despiertan las que se ven; las demás, al entrar en ellas.
  const compa = suyas.find((t) => t.id === divId && t.asleep); if (compa) despiertaPestana(compa);
  const tab = activeTab(); if (tab && tab.asleep && suyas.includes(tab)) activateTab(tab.id);
  toast(r.ok ? s.dominio + ', olvidado' : 'No se pudo olvidar ' + s.dominio);
}
olv.ya.addEventListener('click', pideOlvidar);
olv.siempreIn.addEventListener('change', async () => {
  const s = sitioActivo(), si = olv.siempreIn.checked; if (!s) return;
  const r = await window.navirisApp.sitioSiempre({ url: s.url, partition: s.particion, si, urls: direccionesDe(s) });
  if (!r.ok) { olv.siempreIn.checked = !si; toast('No se pudo cambiar'); return; }
  settings.olvidarAlCerrar = r.lista;
  toast(si ? s.dominio + ' se olvidará cada vez que cierres Naviris' : s.dominio + ' ya no se olvida al cerrar');
});
