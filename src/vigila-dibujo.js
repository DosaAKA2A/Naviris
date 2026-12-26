/* ===== LA VENTANA SE QUEDA CONGELADA (2026-12-26) =====
   A Dosa se le congeló Naviris entero más de un minuto con dos directos abiertos. Las páginas y la interfaz
   contestaban al instante, pero no salía ni un cuadro: el proceso de la gráfica de Chromium se había atascado.
   Medido parándolo a propósito: no vuelve solo ni en 60 s. Al cerrarlo, Chromium abre otro, en medio segundo se
   dibuja todo y el video sigue donde estaba.
   La interfaz pide un cuadro cada pocos segundos (renderer/dibujo.js). Si no llega, aquí se decide si toca
   reiniciar ese proceso. Al tercer cierre en poco rato Chromium deja de usar la gráfica hasta reabrir Naviris
   (también medido): sigue dibujando, más despacio, y eso se dice. */
'use strict';

const ENTRE = 20000;           // lo que se le da al nuevo antes de probar otra vez
const TRAS_DESPERTAR = 45000;  // al volver de suspender o de la pantalla de bloqueo la gráfica tarda en estar
const AUSENTE = 120000;        // sin ratón ni teclado: puede que solo sea la pantalla apagada

/* Sin nadie delante se hace una sola vez: con AutoClaim en marcha hay que recuperarse igual (con la gráfica
   atascada el directo no avanza y no suma), pero si fuera una falsa alarma no puede repetirse toda la noche. */
function toca({ ahora, ultimo = 0, desperto = 0, inactivo = 0, visible, minimizada, bloqueada }) {
  if (!visible || minimizada || bloqueada) return false;
  if (ahora - ultimo < ENTRE || ahora - desperto < TRAS_DESPERTAR) return false;
  return inactivo < AUSENTE || ultimo < ahora - inactivo;
}

function monta({ app, ipcMain, soloUI, winOf, powerMonitor, conGrafica, avisa, cierra = (pid) => process.kill(pid), reloj = Date.now, luego = setTimeout }) {
  let ultimo = 0, desperto = 0, nuestro = false;
  for (const s of ['resume', 'unlock-screen']) powerMonitor.on(s, () => { desperto = reloj(); });
  ipcMain.on('ui:sin-dibujar', soloUI((e) => {
    const w = winOf(e);
    if (!w || w.isDestroyed()) return;
    if (!toca({ ahora: reloj(), ultimo, desperto, inactivo: powerMonitor.getSystemIdleTime() * 1000, visible: w.isVisible(), minimizada: w.isMinimized(), bloqueada: powerMonitor.getSystemIdleState(60) === 'locked' })) return;
    const g = app.getAppMetrics().find((m) => m.type === 'GPU');
    if (!g) return;
    ultimo = reloj(); nuestro = true;
    console.log('[Naviris] La ventana no se dibujaba: se reinicia el proceso de la gráfica (' + g.pid + ')');
    try { cierra(g.pid); } catch (x) { nuestro = false; console.log('[Naviris] No se pudo reiniciar:', x.message); }
  }));
  // También cuando se cae por su cuenta: si Chromium se ha quedado sin la gráfica, hay que decirlo.
  app.on('child-process-gone', (_e, d) => {
    if (d.type !== 'GPU') return;
    const fueNuestro = nuestro; nuestro = false;
    luego(() => {
      const sinGrafica = conGrafica() && !/^enabled/.test(app.getGPUFeatureStatus().gpu_compositing || '');
      if (fueNuestro || sinGrafica) avisa('dibujo:vuelve', { sinGrafica });
    }, 1500);
  });
}

module.exports = { monta, toca, ENTRE, TRAS_DESPERTAR, AUSENTE };
