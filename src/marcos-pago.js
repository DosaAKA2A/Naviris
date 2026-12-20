// Tarjetas dentro de un marco de pago (Stripe, Redsys, Adyen…). El formulario
// vive en un <iframe> de otro sitio, donde el preload de las pestañas no corre, y
// por eso ahí nunca se ofrecía la tarjeta. Aquí main vigila esos marcos: cuando
// el foco entra en un campo de tarjeta dice a la interfaz dónde está, y cuando la
// persona la elige (y pasa Windows Hello) la escribe SOLO en los marcos de ese
// mismo origen. La página de fuera nunca ve el número.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Las funciones que reconocen, leen y rellenan el formulario son las del preload:
// un solo sitio para las dos cosas.
const FUNCIONES = (() => {
  const s = fs.readFileSync(path.join(__dirname, 'webview-preload.js'), 'utf8');
  return s.slice(s.indexOf('/* TARJETA: INICIO */'), s.indexOf('/* TARJETA: FIN */'));
})();
const conFunciones = (codigo) => `(() => { ${FUNCIONES}\n return ${codigo}; })()`;

const VIGILA = conFunciones(`new Promise((ok) => {
  const mira = () => {
    const a = document.activeElement;
    if (!a || !esCampoTarjeta(document, a)) return false;
    document.removeEventListener('focusin', mira, true);
    const r = a.getBoundingClientRect(); ok([r.left, r.top, r.width, r.height]); return true;
  };
  if (!(document.hasFocus() && mira())) document.addEventListener('focusin', mira, true);
})`);
const SALE = `new Promise((ok) => { const f = () => { for (const t of ['focusout', 'input', 'scroll']) document.removeEventListener(t, f, true); ok(true); }; for (const t of ['focusout', 'input', 'scroll']) document.addEventListener(t, f, true); })`;
const DEJA = `new Promise((ok) => document.addEventListener('focusout', () => setTimeout(() => ok(true), 60), { once: true, capture: true }))`;
const HIJO = `(() => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
  if (!a || a.tagName !== 'IFRAME') return null; const r = a.getBoundingClientRect(); return [r.left + a.clientLeft, r.top + a.clientTop, innerWidth]; })()`;

const numeros = (v, n) => Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x));
function origenSeguro(url) {
  try { const u = new URL(url); return u.protocol === 'https:' || (u.protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname)) ? u.origin : null; } catch { return null; }
}

function creaMarcosPago({ webFrameMain, avisa }) {
  const marcos = new Map();   // ficha -> { contents, frame, origen }
  let n = 0;
  const vivo = (f) => { try { return !!f && !f.isDestroyed() && !f.detached; } catch { return false; } };
  // Dónde cae el campo dentro de la página: se suma el sitio de cada marco hasta arriba.
  async function sitio(frame, caja) {
    let [x, y] = caja, ancho = 0;
    for (let f = frame.parent; f; f = f.parent) {
      let p = null;
      // El foco tarda un instante en verse desde el marco de fuera.
      for (let i = 0; i < 6 && !p; i++) { p = await f.executeJavaScript(HIJO); if (!p) await new Promise((ok) => setTimeout(ok, 25)); }
      if (!numeros(p, 3)) return null;
      x += p[0]; y += p[1]; ancho = p[2];
    }
    return { x, y, w: caja[2], h: caja[3], ancho };
  }
  const hermanos = (contents, origen) => contents.mainFrame.framesInSubtree.filter((f) => f !== contents.mainFrame && origenSeguro(f.url) === origen);
  async function lee(contents, origen) {
    const t = {};
    for (const f of hermanos(contents, origen)) {
      const p = await f.executeJavaScript(conFunciones('leeTarjeta(document)')).catch(() => null);
      if (p) for (const k of ['number', 'holder', 'expMonth', 'expYear']) if (!t[k] && p[k]) t[k] = p[k];
    }
    return /^\d{12,19}$/.test(String(t.number)) && Number.isInteger(t.expMonth) && Number.isInteger(t.expYear)
      ? { number: t.number, holder: String(t.holder || '').slice(0, 80), expMonth: t.expMonth, expYear: t.expYear } : null;
  }
  async function vigila(contents, frame) {
    const origen = origenSeguro(frame.url);
    if (!origen) return;
    const ficha = 'm' + (++n);
    try {
      while (vivo(frame) && !contents.isDestroyed()) {
        const caja = await frame.executeJavaScript(VIGILA);
        if (!numeros(caja, 4)) return;
        const deja = frame.executeJavaScript(DEJA);
        const s = await sitio(frame, caja);
        if (s) {
          marcos.set(ficha, { contents, frame, origen });
          avisa(contents, 'campo', { marco: ficha, tipo: 'tarjeta', url: frame.url, ...s });
          frame.executeJavaScript(SALE).then(() => avisa(contents, 'fin', { marco: ficha }), () => {});
        }
        await deja;
        const t = await lee(contents, origen);
        if (t) avisa(contents, 'nueva', { marco: ficha, tarjeta: t });
      }
    } catch { /* el marco ya no está */ } finally {
      marcos.delete(ficha);
      if (!contents.isDestroyed()) avisa(contents, 'fin', { marco: ficha });
    }
  }
  return {
    engancha(contents) {
      contents.on('did-frame-finish-load', (_e, principal, proceso, ruta) => {
        if (principal) return;
        let f = null; try { f = webFrameMain.fromId(proceso, ruta); } catch { /* ya no está */ }
        if (f) vigila(contents, f);
      });
    },
    // ¿Sigue ahí el mismo marco, en el mismo sitio y en una pestaña de esta interfaz?
    sigue(ficha, ui) {
      const m = marcos.get(ficha);
      return !!m && vivo(m.frame) && !m.contents.isDestroyed() && m.contents.hostWebContents?.id === ui.id && origenSeguro(m.frame.url) === m.origen ? m : null;
    },
    async rellena(m, tarjeta) {
      let puestos = 0;
      for (const f of hermanos(m.contents, m.origen)) {
        puestos += Number(await f.executeJavaScript(conFunciones(`rellenaTarjeta(document, ${JSON.stringify(tarjeta)})`)).catch(() => 0)) || 0;
      }
      return puestos > 0;
    }
  };
}
module.exports = { creaMarcosPago, origenSeguro, FUNCIONES };
