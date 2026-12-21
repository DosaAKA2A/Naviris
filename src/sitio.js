/* A qué sitio pertenece una dirección (2026-12-21): foros.web.co.uk y www.web.co.uk
   son el mismo sitio, web.co.uk. Lo usa «Olvidar este sitio».

   La lista completa de sufijos (publicsuffix.org) tiene miles de líneas. Aquí van
   las formas que se repiten en todos los países y los alojamientos donde cada
   subdominio es de una persona distinta. Ante la duda se queda corto: es mejor
   olvidar solo parte de un sitio que borrar lo de otro. */
(function (raiz) {
  const SEGUNDO = new Set(['ac', 'co', 'com', 'edu', 'gob', 'gouv', 'gov', 'info', 'ltd', 'me', 'mil', 'ne', 'net', 'nic', 'nom', 'or', 'org', 'plc', 'sch', 'web', 'go', 'gen', 'asn', 'id', 'firm', 'ind', 'blog', 'art', 'adv', 'idv', 'geek', 'school', 'govt']);
  const ALOJAMIENTOS = ['github.io', 'gitlab.io', 'pages.dev', 'workers.dev', 'r2.dev', 'netlify.app', 'vercel.app', 'web.app', 'firebaseapp.com', 'herokuapp.com', 'onrender.com', 'fly.dev', 'deno.dev', 'glitch.me', 'repl.co', 'replit.app', 'surge.sh',
    'blogspot.com', 'wordpress.com', 'tumblr.com', 'neocities.org', 'itch.io', 'myshopify.com', 'azurewebsites.net', 'cloudfront.net', 's3.amazonaws.com', 'amazonaws.com', 'appspot.com', 'a.run.app', 'lovable.app', 'framer.app', 'framer.website', 'webflow.io', 'carrd.co', 'streamlit.app', 'hf.space', 'ngrok.io', 'ngrok-free.app', 'trycloudflare.com', 'eu.org', 'com.co'];

  function dominioDe(host) {
    const h = String(host || '').toLowerCase().replace(/\.$/, '');
    if (!h.includes('.') || h.startsWith('[') || /^[\d.]+$/.test(h)) return h;
    const p = h.split('.');
    const alojado = ALOJAMIENTOS.find((a) => h === a || h.endsWith('.' + a));
    const sufijo = alojado ? alojado.split('.').length : p[p.length - 1].length === 2 && SEGUNDO.has(p[p.length - 2]) ? 2 : 1;
    return p.slice(-(sufijo + 1)).join('.');
  }
  const dominioDeUrl = (url) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? dominioDe(u.hostname) : ''; } catch { return ''; } };
  // `host` (con o sin el punto de las cookies) es de ese sitio.
  const esDe = (host, dominio) => { const h = String(host || '').toLowerCase().replace(/^\./, ''); return !!dominio && (h === dominio || h.endsWith('.' + dominio) && dominioDe(h) === dominio); };
  const urlEsDe = (url, dominio) => { try { return esDe(new URL(url).hostname, dominio); } catch { return false; } };

  const api = { dominioDe, dominioDeUrl, esDe, urlEsDe };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.naviSitio = api;
})(typeof window !== 'undefined' ? window : globalThis);
