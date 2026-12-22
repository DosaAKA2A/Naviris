// Las pruebas no se ven ni se oyen (Dosa, 2026-12-22: la de Watch Party abrió un video a
// todo volumen encima de lo que estaba haciendo). Lo carga toda prueba que abra Naviris:
// pone NAVIRIS_SEGUNDO_PLANO, que heredan los procesos que lance (ver src/main.js).
// Con NAVIRIS_E2E_VISIBLE=1 la ventana se ve, pero sigue muda.
'use strict';
process.env.NAVIRIS_SEGUNDO_PLANO = process.env.NAVIRIS_E2E_VISIBLE === '1' ? '' : '1';
module.exports = { MUDO: '--mute-audio' };
