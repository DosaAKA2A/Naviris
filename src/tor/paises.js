/* ===== Qué países se ofrecen en la ventana con Tor (2026-12-24) =====
   Tor sabe en qué país está REGISTRADA la IP de cada servidor, y no siempre es donde la
   ven las webs: pidiendo Hong Kong, las webs veían Lituania. El mapa no puede mentir,
   así que al elegir un país se comprueba en el momento (comprueba.js), y aquí van los
   que en la última revisión no tenían ni un servidor que se viera allí: ni se iluminan.

   Los que tienen pocos servidores sí salen, avisando: Japón tiene dos, y funciona. Con
   tan pocos va más lento, puede fallar, y todo el que lo elija sale por la misma IP.

   Para volver a comprobarlos: node test/tor/paises.js */
'use strict';

const NO_COINCIDEN = new Set(['sc', 'lt', 'rs', 'ba', 'vg', 'ee', 'nz', 'za', 'hk',   // se ven en otro país. 24/12/2026, dos pasadas
  'es']);   // sus dos servidores casi no contestan: elegirla eran 17 segundos para nada
const POCOS = 5;

// De [{ pais, salidas, parte }] (proceso.js), los que se enseñan, con `pocos` si toca avisar.
const ofrece = (lista) => lista.filter((p) => p.salidas >= 2 && !NO_COINCIDEN.has(p.pais)).map((p) => ({ ...p, pocos: p.salidas < POCOS || p.parte < 0.0005 }));

module.exports = { ofrece, NO_COINCIDEN, POCOS };
