/* ===== EL CERTIFICADO PERSONAL (2026-12-24) =====
   Una web puede pedirle al navegador el certificado digital de la persona (FNMT, DNIe,
   el de su empresa), que lleva su nombre y casi siempre su DNI. Se pregunta cuál, como
   en Chrome (ver 'select-client-certificate' en main.js), y solo si lo pide la página
   a la que se va o la web en la que se está. A los demás (publicidad, marcos y llamadas
   a otros dominios, iconos, lo que Naviris pide por su cuenta) se les contesta que no
   hay ninguno. */
'use strict';
const { dominioDe } = require('./sitio');

// Electron da «servidor:puerto»; lo demás son direcciones enteras.
function hostDe(x) {
  const t = String(x || '');
  if (!t) return '';
  try { return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : 'https://' + t).hostname.toLowerCase(); } catch { return ''; }
}

// `pide`: el servidor que lo pide; `pedida`: la página que se está abriendo en esa pestaña; `abierta`: la que se ve.
function leToca({ pide, pedida, abierta }) {
  const h = hostDe(pide);
  if (!h) return false;
  if (hostDe(pedida) === h) return true;
  const a = hostDe(abierta);
  return !!a && dominioDe(a) === dominioDe(h);
}

// Lo que se enseña de cada uno para elegir. `i` es su sitio en la lista de Electron. Los caducados, al final.
function opciones(lista, ahora = Date.now()) {
  const limpio = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return lista.map((c, i) => ({
    i, nombre: limpio(c.subjectName || (c.subject && (c.subject.commonName || (c.subject.organizations || [])[0]))) || 'Certificado sin nombre',
    emisor: limpio(c.issuerName || (c.issuer && c.issuer.commonName)), hasta: (Number(c.validExpiry) || 0) * 1000
  })).map((o) => ({ ...o, caducado: !!o.hasta && o.hasta < ahora })).sort((a, b) => a.caducado - b.caducado).slice(0, 30);
}

module.exports = { leToca, opciones, hostDe };
