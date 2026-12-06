/* ===== LA FOTO O EL VIDEO BAJO EL CLIC DERECHO (2026-12-06) =====
   Instagram, Facebook, Threads o Pinterest ponen una capa transparente encima
   de cada foto y cada video: el clic derecho cae en esa capa, Chromium no ve
   ninguna imagen ni video y el menú no ofrecía guardarlos ni Rat Tool. Aquí se
   busca en la página lo que hay DEBAJO del punto del clic, aunque algo lo tape:
   · imagen: su versión más grande (srcset: Instagram trae ahí la de 1080 px;
     currentSrc sería la del tamaño de la pantalla).
   · video: casi siempre blob: (no se puede bajar el archivo tal cual), así
     que lo que sirve a Rat Tool es el ENLACE de la publicación. En el feed la
     página es instagram.com/ y no dice qué video es: se busca, subiendo desde
     el video, el primer enlace con forma de publicación (/p/…, /reel/…,
     /videos/…, /posts/…, /status/…).
   Sin Electron: devuelve el código que se ejecuta en el marco y se prueba en
   test/medio-bajo-clic.test.js con un DOM de mentira. */
'use strict';

const MINIMO = 48;   // iconos y avatares diminutos no cuentan
const RX_PUBLICACION = '/(p|reels?|tv|videos?|posts|watch|status|photo(s|\\.php)?|share/[rv])(/|\\?|$)';

function codigo(x, y) {
  return `(() => {
  const X = ${Number(x) || 0}, Y = ${Number(y) || 0};
  const RX = new RegExp(${JSON.stringify(RX_PUBLICACION)}, 'i');
  const dentro = (el) => { const r = el.getBoundingClientRect(); return r.width >= ${MINIMO} && r.height >= ${MINIMO} && X >= r.left && X <= r.right && Y >= r.top && Y <= r.bottom; };
  const abs = (u) => { try { return new URL(u, location.href).href; } catch { return null; } };
  const mayor = (img) => {
    let mejor = img.currentSrc || img.src, ancho = 0;
    for (const c of String(img.getAttribute('srcset') || '').split(/,\s+/)) {
      const [u, d] = c.trim().split(/\s+/);
      const n = parseFloat(d || '') * (/x$/.test(d || '') ? 1000 : 1);
      if (u && n > ancho) { ancho = n; mejor = u; }
    }
    return abs(mejor);
  };
  // Subiendo desde la foto o el video, el primer contenedor que tenga enlaces
  // de publicación; si hay varios (la fecha, «me gusta», comentarios…) gana la
  // publicación que más se repite, que es la suya.
  const enlaceDe = (el) => {
    for (let a = el, n = 0; a && a !== document.documentElement && n < 30; a = a.parentElement, n++) {
      const cuenta = new Map();
      for (const l of [a.closest('a[href]'), ...a.querySelectorAll('a[href]')]) {
        if (!l) continue;
        let u; try { u = new URL(l.href, location.href); } catch { continue; }
        if (u.origin !== location.origin || !RX.test(u.pathname + u.search)) continue;
        const clave = u.pathname.split('/').filter(Boolean).slice(0, 2).join('/') + (/[?&](v|fbid|story_fbid)=/.test(u.search) ? u.search : '');
        const c = cuenta.get(clave) || { n: 0, href: u.href.split('#')[0] };
        c.n++; cuenta.set(clave, c);
      }
      if (cuenta.size) return [...cuenta.values()].sort((x, y) => y.n - x.n)[0].href;
      if (a.tagName === 'ARTICLE') break;
    }
    return null;
  };
  const es = (el) => (el.tagName === 'IMG' || el.tagName === 'VIDEO') && dentro(el);
  const pila = document.elementsFromPoint(X, Y);
  // Un video gana a su póster o a la miniatura que tenga debajo.
  let m = pila.find((el) => el.tagName === 'VIDEO' && dentro(el)) || pila.find(es);
  if (!m) for (const el of pila.slice(0, 6)) {
    const hay = [...el.querySelectorAll('video, img')].filter(dentro);
    m = hay.find((x) => x.tagName === 'VIDEO') || hay[0];
    if (m) break;
  }
  if (!m) return null;
  if (m.tagName === 'VIDEO') {
    const src = m.currentSrc || m.src || '';
    return { tipo: 'video', src: /^https?:/i.test(src) ? src : '', enlace: enlaceDe(m) };
  }
  const src = mayor(m);
  return src && /^(https?|data):/i.test(src) ? { tipo: 'imagen', src, enlace: enlaceDe(m) } : null;
})()`;
}

// Lo que hay bajo el clic ({ tipo, src, enlace }) o null. Nunca tarda más de `plazo` ms.
async function buscar(marco, x, y, plazo = 400) {
  if (!marco || marco.detached) return null;
  let t;
  const r = await Promise.race([
    Promise.resolve().then(() => marco.executeJavaScript(codigo(x, y))),
    new Promise((res) => { t = setTimeout(() => res(null), plazo); })
  ]).catch(() => null).finally(() => clearTimeout(t));
  return r && typeof r === 'object' && (r.tipo === 'imagen' || r.tipo === 'video') ? r : null;
}

module.exports = { buscar, codigo };
