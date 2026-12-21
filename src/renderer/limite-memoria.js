/* Límite de memoria (Ajustes) y las pestañas por consumo del Centro de rendimiento. */

/* ===== Límite de memoria (2026-12-21) =====
   Al estilo del GX Control de Opera, pero sin congelar el navegador: al pasar
   del límite se duermen las pestañas que hace más que no usas, una a una,
   midiendo entre una y otra, hasta bajar. Quién no se duerme nunca lo decide
   lo mismo que en el ahorro de energía (sePuedeDormir, en pestanas.js), y
   funciona aunque el ahorro esté apagado.
   Coste: sin límite, nada (no hay temporizador). Con él, una lectura de los
   procesos cada 15 s (menos de 1 ms). */
const LIM_CADA_MS = 15000;
const LIM_TREGUA_MS = 30000;   // la pestaña que acabas de dejar no se duerme: puede que vuelvas
const LIM_REPOSO_MS = 1200;    // lo que tarda Windows en recuperar la memoria del proceso que se va
let limTimer = null, limOcupado = false;
const optLimite = $('#opt-limite');
const limiteMb = () => Math.max(0, Number(settings.limiteMemoria) || 0);
// Lo que necesita main para cruzar cada pestaña con su proceso (ver 'perf:tabs').
function tabsConProceso() {
  return tabs.filter((t) => t.kind === 'web' && !t.asleep && t.webview).map((t) => {
    let wcId = null; try { wcId = t.webview.getWebContentsId(); } catch { /* aún sin montar */ }
    return { id: t.id, wcId };
  });
}

// Devuelve cuántas durmió. `limite` en MB.
async function aplicaLimite(limite = limiteMb(), tregua = LIM_TREGUA_MS) {
  if (!limite || limOcupado) return 0;
  limOcupado = true;
  let n = 0;
  try {
    for (;;) {
      const d = await window.navirisApp.perfTabs([]).catch(() => null);
      if (!d || d.totalMb <= limite) break;
      const ahora = Date.now();
      const id = cr.siguienteADormir(tabs.filter((t) => sePuedeDormir(t) && ahora - t.lastActive > tregua));
      const tab = tabs.find((t) => t.id === id);
      if (!tab) break;   // no queda ninguna que se pueda dormir
      duermePestana(tab); renderTabs(); n++;
      await new Promise((r) => setTimeout(r, LIM_REPOSO_MS));
    }
  } finally { limOcupado = false; }
  return n;
}
function vigilaLimite() {
  clearInterval(limTimer); limTimer = null;
  if (!limiteMb()) return;
  limTimer = setInterval(() => aplicaLimite(), LIM_CADA_MS);
}

// Los valores dependen de la memoria del equipo. Lo llama el arranque, con los ajustes ya leídos.
async function montaLimite() {
  vigilaLimite();
  const s = await window.navirisApp.sysStats().catch(() => null);
  const valores = cr.valoresLimite(s && s.ramTotal), actual = limiteMb() / 1024;
  if (actual && !valores.includes(actual)) valores.push(actual);   // elegido en otro momento
  optLimite.replaceChildren(new Option('Sin límite', '0'), ...valores.sort((a, b) => a - b).map((g) => new Option(g + ' GB', String(g * 1024))));
  optLimite.value = String(limiteMb());
}
optLimite.addEventListener('change', async () => {
  settings = await window.navirisApp.setSettings({ limiteMemoria: Number(optLimite.value) || 0 });
  vigilaLimite();
  toast(limiteMb() ? 'Naviris dormirá pestañas al pasar de ' + optLimite.selectedOptions[0].text : 'Memoria sin límite');
  aplicaLimite();
});

/* ===== Pestañas por consumo (Centro de rendimiento) =====
   Las despiertas, de la que más memoria usa a la que menos, con Dormir y
   Cerrar. La refresca pintaVivo (centro.js) cada 2 s, solo con el Centro
   abierto. Las filas se reutilizan y no cambian de orden con el ratón encima:
   si no, el botón que ibas a pulsar pasa a ser el de otra pestaña. */
const crCaliente = $('#cr-calientes'), crCalienteNota = $('#cr-calientes-nota');
const crFilas = new Map();   // id de pestaña → su fila
function filaCaliente(t) {
  const fila = document.createElement('div');
  fila.className = 'perf-fila';
  fila.innerHTML = `<img class="perf-fav" alt="" />
    <div class="perf-info"><div class="perf-tit"></div><div class="perf-sub"></div></div>
    <div class="perf-num"><div class="perf-mb"></div><div class="perf-cpu"></div></div>
    <button class="ghost-btn cr-dormir">Dormir</button><button class="ghost-btn cr-cerrar">Cerrar</button>`;
  const img = fila.querySelector('.perf-fav');
  img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
  fila.addEventListener('click', (e) => {
    if (e.target.closest('.cr-dormir')) {
      if (!sePuedeDormir(t, true)) return;
      duermePestana(t); renderTabs(); pintaVivo();
    } else if (e.target.closest('.cr-cerrar')) { cierraSinSalir(t); pintaVivo(); }
    else activateTab(t.id);
  });
  return fila;
}
// Cerrar la activa desde la lista abre su vecina, que taparía el Centro: se vuelve a él.
function cierraSinSalir(t) {
  const activa = t.id === activeId;
  closeTab(t.id);
  if (activa) abreCentro();
}
async function pintaCalientes(nucleos) {
  const lista = tabsConProceso();
  const d = await window.navirisApp.perfTabs(lista).catch(() => null);
  if (!d || !crEls.page.classList.contains('active')) return;
  const dato = new Map(d.filas.map((f) => [f.id, f]));
  const vivas = tabs.filter((t) => dato.has(t.id) && t.webview);
  for (const [id, fila] of crFilas) if (!vivas.some((t) => t.id === id)) { fila.remove(); crFilas.delete(id); }
  vivas.sort((a, b) => (dato.get(b.id).mb || 0) - (dato.get(a.id).mb || 0));
  const quieta = crCaliente.matches(':hover') || crCaliente.contains(document.activeElement);
  vivas.forEach((t, i) => {
    const f = dato.get(t.id);
    let fila = crFilas.get(t.id);
    if (!fila) { fila = filaCaliente(t); crFilas.set(t.id, fila); crCaliente.append(fila); }
    if (!quieta && crCaliente.children[i] !== fila) crCaliente.insertBefore(fila, crCaliente.children[i] || null);
    // De un espacio protegido sin abrir no se enseña ni el título ni el dominio (como en el panel de Rendimiento).
    const e = espacioDeTab(t), cerrado = e && e.bloqueado && !espDesbloqueados.has(e.id) ? e : null;
    const host = cerrado ? '' : hostDeTab(t);
    fila.querySelector('.perf-tit').textContent = cerrado ? 'Pestaña en ' + cerrado.nombre : (t.title || host);
    fila.querySelector('.perf-sub').textContent = host + (f.comparten > 1 ? ` · comparte proceso con ${f.comparten - 1} más` : '');
    fila.querySelector('.perf-mb').textContent = f.mb == null ? '—' : cr.formatoMemoria(f.mb * 1024);
    fila.querySelector('.perf-cpu').textContent = f.cpu == null ? '' : cr.porcentajeCpu(f.cpu, nucleos).toFixed(1) + ' %';
    const dormir = fila.querySelector('.cr-dormir'), si = sePuedeDormir(t, true);
    dormir.disabled = !si;
    dormir.title = si ? '' : t.id === activeId || t.id === divId ? 'Es la que tienes abierta' : 'Usa la cámara o el micrófono, tiene algo a medio escribir o es la de AutoClaim';
    const img = fila.querySelector('.perf-fav'), fav = t.favicon && !cerrado ? t.favicon : '';
    if ((img.getAttribute('src') || '') !== fav) { img.style.visibility = ''; if (fav) img.src = fav; else img.removeAttribute('src'); }
  });
  const lim = limiteMb();
  crCalienteNota.textContent = (vivas.length ? '' : 'Ninguna pestaña está gastando memoria. ')
    + (lim ? `Límite de memoria: ${cr.formatoMemoria(lim * 1024)}. Al pasarlo se duermen las que hace más que no usas.` : 'Dormir una pestaña libera su memoria y la deja en la barra. Puedes poner un límite de memoria en Ajustes avanzados.');
}
