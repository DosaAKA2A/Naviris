/* ¿Sigue dibujándose la ventana? Se pide un cuadro cada 3 s; si pasan tres turnos sin que llegue, con la ventana a la
   vista, se avisa al proceso principal (vigila-dibujo.js), que reinicia el de la gráfica. Se cuentan turnos y no
   tiempo: al volver de suspender el equipo el reloj da un salto y parecería que lleva horas sin dibujar. */
let dibujoPedido = false, dibujoFaltas = 0;
setInterval(() => {
  if (document.visibilityState !== 'visible') { dibujoPedido = false; dibujoFaltas = 0; return; }
  if (dibujoPedido) {
    if (++dibujoFaltas >= 3) { dibujoFaltas = 0; window.navirisApp.sinDibujar(); }
    return;
  }
  dibujoPedido = true;
  requestAnimationFrame(() => { dibujoPedido = false; dibujoFaltas = 0; });
}, 3000);
window.navirisApp.onDibujoVuelve((d) => {
  if (d.sinGrafica && IS_TOR) toast('La gráfica se ha atascado varias veces. La VPN irá más lenta hasta que la vuelvas a encender');
  else if (d.sinGrafica) toast('La gráfica se ha atascado varias veces. Naviris irá más lento hasta que lo reinicies', { label: 'Reiniciar', alPulsar: () => window.navirisApp.restart() });
  else toast('La gráfica se había atascado y Naviris la ha reiniciado');
});
