/* ===== ¿Desde qué país te ven? (2026-12-24) =====
   Tor sabe dónde está REGISTRADA la IP de cada servidor, que no siempre es donde la ven
   las webs: con los de Italia, las webs veían Estados Unidos. El mapa no puede mentir.
   Al elegir un país se abren varios caminos, se pregunta por cada uno a una web que
   dice desde dónde llegas, y se usan solo las salidas que de verdad se ven allí.

   Va por Tor como todo lo demás, por caminos propios que no comparten nada con las
   pestañas, y sin decir quién pregunta. Node solo puede hablar con Tor (cierraNode). */
'use strict';
const net = require('node:net');
const tls = require('node:tls');

const SERVICIOS = [
  { host: 'ifconfig.co', ruta: '/country-iso' },
  { host: 'www.iplocate.io', ruta: '/api/lookup/' }
];

// El código de país de la respuesta: «JP» a secas o "country_code":"JP".
function paisDe(respuesta) {
  const i = respuesta.indexOf('\r\n\r\n');
  if (i < 0 || !/^HTTP\/1\.[01] 200/.test(respuesta)) return null;
  const cuerpo = respuesta.slice(i + 4), m = cuerpo.match(/"country_code"\s*:\s*"([A-Z]{2})"/) || cuerpo.match(/^\s*(?:[0-9a-f]+\r\n)?([A-Z]{2})\s/);
  return m ? m[1].toLowerCase() : null;
}

function pregunta({ puerto, usuario, clave, servicio, plazo = 5000 }) {
  return new Promise((contesta) => {
    const s = net.connect({ port: puerto, host: '127.0.0.1', noDelay: true });
    let reloj = null, t = null;
    const fin = (v) => { clearTimeout(reloj); if (t) t.destroy(); s.destroy(); contesta(v); };
    reloj = setTimeout(() => fin(null), plazo);
    s.on('error', () => fin(null)); s.on('close', () => fin(null));
    const u = Buffer.from(usuario, 'latin1'), c = Buffer.from(clave, 'latin1'), h = Buffer.from(servicio.host, 'latin1');
    let buf = Buffer.alloc(0), paso = 0;
    const lee = (d) => {
      buf = Buffer.concat([buf, d]);
      if (paso === 0 && buf.length >= 2) { if (buf[1] !== 2) return fin(null); buf = buf.subarray(2); paso = 1; s.write(Buffer.concat([Buffer.from([1, u.length]), u, Buffer.from([c.length]), c])); }
      if (paso === 1 && buf.length >= 2) { if (buf[1] !== 0) return fin(null); buf = buf.subarray(2); paso = 2; s.write(Buffer.concat([Buffer.from([5, 1, 0, 3, h.length]), h, Buffer.from([1, 187])])); }
      if (paso === 2 && buf.length >= 10) {
        if (buf[1] !== 0) return fin(null);
        s.off('data', lee);
        // Con el certificado comprobado: la salida no puede contestar por la web.
        t = tls.connect({ socket: s, servername: servicio.host }, () => t.write(`GET ${servicio.ruta} HTTP/1.1\r\nHost: ${servicio.host}\r\nUser-Agent: Mozilla/5.0\r\nAccept: */*\r\nConnection: close\r\n\r\n`));
        let r = '';
        t.on('error', () => fin(null)); t.on('data', (x) => { r += x.toString('latin1'); if (r.length > 20000) fin(null); }); t.on('end', () => fin(paisDe(r)));
      }
    };
    s.on('data', lee);
    s.write(Buffer.from([5, 1, 2]));
  });
}

// Primero un servicio; si no contesta, el otro (por el mismo camino: mismo usuario).
async function desdeDonde(puerto, usuario, clave = 'x') {
  for (const servicio of SERVICIOS) { const p = await pregunta({ puerto, usuario, clave, servicio }); if (p) return p; }
  return null;
}

/* Qué hacer con lo que han contestado: [{ salida, ve }] pidiendo `pais`.
   'estas'   las comprobadas (`buenas`): se usan esas y ninguna más. Dar por buenas las
             demás del país cuando la muestra salía limpia no bastaba: con Estados Unidos
             (1.200 servidores) alguna conexión se seguía viendo desde Australia
   'no'      ninguna; `ven` es donde se ven casi todas
   'nadie'   no contestó casi ninguna (España, con dos servidores, 1 de cada 8 veces):
             puesto así, casi todas las webs darían error */
const BASTANTES = 3;
function decide(pais, muestras) {
  const bien = new Set(), mal = new Set(), cuenta = new Map(); let respuestas = 0;
  for (const { salida, ve } of muestras) {
    if (!ve || !salida) continue;
    (ve === pais ? bien : mal).add(salida); if (ve === pais) respuestas++;
    if (ve !== pais) cuenta.set(ve, (cuenta.get(ve) || 0) + 1);
  }
  const buenas = [...bien].filter((x) => !mal.has(x));
  if (!bien.size && !mal.size) return { que: 'nadie' };
  if (buenas.length) return respuestas < BASTANTES ? { que: 'nadie' } : { que: 'estas', buenas };
  return { que: 'no', ven: ([...cuenta].sort((a, b) => b[1] - a[1])[0] || [''])[0] };
}

module.exports = { desdeDonde, decide, paisDe, SERVICIOS };
