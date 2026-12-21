/* ===== ENLACES LIMPIOS (2026-12-21) =====
   Quita de una dirección lo que solo sirve para seguirte (utm_source, fbclid,
   gclid…) y deja lo demás como estaba, letra por letra: no se vuelve a montar
   la consulta, solo se saltan esos trozos, así que nada se recodifica.

   Se usa en dos sitios: al navegar (main.js, solo la página principal y solo
   GET: ni subrecursos ni formularios) y al copiar un enlace desde Naviris.

   Lo que NO se toca, aunque lleve alguno de esos parámetros:
     · inicios de sesión, pagos y bajas de listas de correo (NO_TOCAR)
     · enlaces firmados: si la firma cubre la consulta, quitarle algo la rompe
   Vale en main y en la interfaz. Sin Electron ni DOM (test/enlaces-limpios.test.js). */
(function (raiz) {
  // En cualquier web. Un nombre que acaba en * vale para todo lo que empiece así.
  const GENERALES = [
    'utm_*', 'gclid', 'gclsrc', 'gbraid', 'wbraid', 'dclid', 'gad_source', 'gad_campaignid', 'srsltid',   // Google
    'fbclid', 'igshid', 'igsh', 'mibextid',                                      // Meta
    'msclkid', 'yclid', 'ysclid', 'ttclid', 'twclid', 'li_fat_id', 'rdt_cid', 'epik', 'scclid',   // Bing, Yandex, TikTok, X, LinkedIn…
    'mc_cid', 'mc_eid', 'mkt_tok', '_hsenc', '_hsmi', '__hssc', '__hstc', '__hsfp', 'vero_id', 'vero_conv',
    'oly_anon_id', 'oly_enc_id', '_openstat', 'wickedid', 'ml_subscriber', 'ml_subscriber_hash', 'dm_i'   // boletines de correo
  ];
  // Solo en su sitio: en otra web ese nombre puede significar otra cosa.
  const POR_SITIO = [
    { sitios: ['youtube.com', 'youtu.be'], quita: ['si', 'feature'] },
    { sitios: ['spotify.com'], quita: ['si', '_branch_match_id', '_branch_referrer'] },
    { sitios: ['x.com', 'twitter.com'], quita: ['ref_src', 'ref_url', 'cn', 'cxt'] },
    { sitios: ['x.com', 'twitter.com'], ruta: /\/status\//, quita: ['s', 't'] },
    { sitios: ['instagram.com', 'threads.net', 'threads.com'], quita: ['img_index_ref', 'xmt', 'slof'] },
    { sitios: ['facebook.com'], quita: ['__tn__', '__cft__*', 'rdid', 'share_url', 'refsrc', 'paipv', 'eav'] },
    { sitios: ['tiktok.com'], quita: ['_r', '_t', 'is_from_webapp', 'is_copy_url', 'sender_device', 'share_app_id', 'share_link_id', 'tt_from', 'u_code'] },
    { sitios: ['reddit.com'], quita: ['share_id', 'rdt', 'ref_source', 'ref_campaign'] },
    { sitios: ['linkedin.com'], quita: ['trk', 'trackingId', 'lipi', 'refId'] },
    { sitios: ['aliexpress.com', 'aliexpress.us'], quita: ['spm', 'scm', 'aff_*', 'algo_pvid', 'algo_expid', 'pdp_npi', 'curPageLogUid'] },
    { marca: /(^|\.)amazon\.[a-z]{2,3}(\.[a-z]{2})?$/, quita: ['pd_rd_*', 'pf_rd_*', 'ref_', 'qid', 'sprefix', 'dib', 'dib_tag', 'content-id'] },
    { marca: /(^|\.)ebay\.[a-z]{2,3}(\.[a-z]{2})?$/, quita: ['_trkparms', '_trksid', 'amdata', 'mkevt', 'mkcid', 'mkrid'] }
  ];
  // Inicios de sesión, pagos y bajas: aquí un parámetro de más o de menos puede importar.
  const HOST_NO = /^(accounts?|login|signin|auth\d?|sso|idp?|oauth\d?|checkout|pay|payments?|secure|pagos?|tpv|3ds)\.|(^|\.)(paypal\.com|stripe\.com|redsys\.es|adyen\.com|klarna\.com|bizum\.es)$/i;
  const RUTA_NO = /\/(oauth2?|authorize|authorization|saml2?|sso|openid|callback|signin-|checkout|payment|pago|unsubscribe|optout|opt-out|baja|desuscribir|preferences)([/.?_-]|$)/i;
  const FIRMADO = /^(sig|sign|signature|hmac|hash|x-amz-.+|x-goog-.+|awsaccesskeyid|key-pair-id|policy|token|access_token|id_token|jwt|code|state|samlrequest|samlresponse|redirect_uri|oh|oe)$/i;

  const esDe = (host, sitio) => host === sitio || host.endsWith('.' + sitio);
  const casa = (nombre, regla) => (regla.endsWith('*') ? nombre.startsWith(regla.slice(0, -1)) : nombre === regla);
  function nombreDe(trozo) {
    const crudo = trozo.split('=')[0];
    try { return decodeURIComponent(crudo.replace(/\+/g, ' ')); } catch { return crudo; }
  }

  // La dirección sin rastreadores, o la misma si no hay nada que quitar.
  function limpia(url) {
    const texto = String(url || '');
    if (!/^https?:\/\//i.test(texto)) return texto;
    const alma = texto.indexOf('#'), sinAlma = alma === -1 ? texto : texto.slice(0, alma), resto = alma === -1 ? '' : texto.slice(alma);
    const q = sinAlma.indexOf('?');
    if (q === -1) return texto;
    let u; try { u = new URL(texto); } catch { return texto; }
    const host = u.hostname.toLowerCase();
    if (u.username || HOST_NO.test(host) || RUTA_NO.test(u.pathname)) return texto;
    const trozos = sinAlma.slice(q + 1).split('&');
    const nombres = trozos.map(nombreDe);
    if (nombres.some((n) => FIRMADO.test(n))) return texto;
    const reglas = [...GENERALES];
    for (const r of POR_SITIO) {
      if (!(r.marca ? r.marca.test(host) : r.sitios.some((s) => esDe(host, s)))) continue;
      if (!r.ruta || r.ruta.test(u.pathname)) reglas.push(...r.quita);
    }
    const quedan = trozos.filter((_t, i) => !reglas.some((r) => casa(nombres[i], r)));
    if (quedan.length === trozos.length) return texto;
    const consulta = quedan.filter(Boolean).join('&');
    return sinAlma.slice(0, q) + (consulta ? '?' + consulta : '') + resto;
  }

  /* Para la navegación: hay webs que, si les falta el parámetro, redirigen para
     volver a ponerlo. Limpiarlo otra vez sería un bucle, así que a la misma
     dirección limpia de la misma pestaña no se la limpia dos veces seguidas. */
  const PAUSA = 3000;
  function creaLimpiador() {
    const ultimas = new Map();   // id de la pestaña -> { url, ts }
    return function alNavegar(id, url, ahora = Date.now()) {
      const buena = limpia(url);
      if (buena === url) return null;
      const u = ultimas.get(id);
      if (u && u.url === buena && ahora - u.ts < PAUSA) return null;
      ultimas.set(id, { url: buena, ts: ahora });
      if (ultimas.size > 200) ultimas.delete(ultimas.keys().next().value);
      return buena;
    };
  }

  const api = { limpia, creaLimpiador, PAUSA };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.naviEnlaces = api;
})(typeof window !== 'undefined' ? window : globalThis);
