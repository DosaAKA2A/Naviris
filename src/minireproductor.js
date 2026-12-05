/* ===== MINIREPRODUCTOR EN TODOS LOS MARCOS (2026-12-05) =====
   El minireproductor (Alt+P, «Ver en miniatura» y el addon) buscaba el <video>
   solo en el documento principal de la pestaña. Muchas webs de series y anime
   lo meten en un iframe: en JKAnime el reproductor es
   jkanime.net/jkplayer/um?e=… y la página de arriba no tiene ningún <video>,
   así que salía «No hay ningún video en esta página» con el capítulo a la vista.

   Ahora se mira en todos los marcos de la pestaña (webContents.mainFrame
   .framesInSubtree), también los de otro dominio, y dentro de shadow DOM
   abiertos. Cada marco dice cuánto se ve su video más grande, RECORTADO a su
   propia ventana: un iframe oculto o de 0×0 no gana aunque su video sea grande.
   El que gana lo pide en ese mismo marco, con gesto de usuario (sin él Chromium
   contesta NotAllowedError).

   Sin Electron: recibe el webContents y se prueba con marcos de mentira en
   test/minireproductor.test.js. */
'use strict';

// Los <video> del documento, también los que viven en shadow DOM abiertos.
const VIDEOS = `const videos = () => {
    const out = [];
    const mira = (raiz) => {
      for (const v of raiz.querySelectorAll('video')) out.push(v);
      for (const el of raiz.querySelectorAll('*')) if (el.shadowRoot) mira(el.shadowRoot);
    };
    mira(document);
    return out;
  };
  const visible = (v) => {
    const r = v.getBoundingClientRect();
    const an = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    const al = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    return an * al;
  };
  const mejor = () => videos()
    .filter((v) => v.readyState !== 0 && !v.disablePictureInPicture)
    .map((v) => ({ v, a: visible(v) }))
    .sort((x, y) => y.a - x.a)[0] || null;`;

// Lo que cuenta cada marco: si tiene el video flotando y cuánto se ve su mejor video.
const MIDE = `(() => { ${VIDEOS}
  const m = mejor();
  return { flotando: !!document.pictureInPictureElement, hay: !!m, area: m ? m.a : 0 };
})()`;

const SACA = `(() => { ${VIDEOS}
  const m = mejor();
  if (!m) return 'sin-video';
  return m.v.requestPictureInPicture().then(() => 'ok').catch((e) => 'error:' + e.message);
})()`;

const DEVUELVE = `(document.pictureInPictureElement ? document.exitPictureInPicture().then(() => 'salido') : Promise.resolve('nada'))`;
const LEE_VOLUMEN = `(() => { const v = document.pictureInPictureElement; return v ? Math.round((v.muted ? 0 : v.volume) * 100) : null; })()`;
const ponVolumen = (pct) => `(() => { const v = document.pictureInPictureElement; if (!v) return false; v.volume = ${pct} / 100; v.muted = ${pct} === 0; return true; })()`;

// Un marco colgado o que navega a medias no puede dejar la pulsación esperando.
const PLAZO = 1500;
function enMarco(marco, codigo, gesto = false) {
  let t;
  return Promise.race([
    Promise.resolve().then(() => marco.executeJavaScript(codigo, gesto)),
    new Promise((res) => { t = setTimeout(() => res(undefined), PLAZO); })
  ]).catch(() => undefined).finally(() => clearTimeout(t));
}

function marcosDe(contents) {
  try { return contents.mainFrame.framesInSubtree.filter((f) => !f.detached); } catch { return []; }
}

async function mideTodos(contents) {
  const marcos = marcosDe(contents);
  const medidas = await Promise.all(marcos.map((f) => enMarco(f, MIDE)));
  return marcos.map((f, i) => ({ f, m: medidas[i] })).filter((x) => x.m && typeof x.m === 'object');
}

async function flotante(contents) {
  return (await mideTodos(contents)).find((x) => x.m.flotando)?.f || null;
}

/* accion: 'alternar' (lo saca o, si ya flota uno de esta pestaña, lo devuelve),
   'activo', 'devolver', 'volumen' (sin valor lo lee; con 0-100 lo pone).
   Devuelve lo mismo que devolvía el código de antes ('ok', 'salido',
   'sin-video', 'error:…') para que la interfaz y el addon no cambien. */
async function accion(contents, que, valor) {
  if (!contents || contents.isDestroyed?.()) return 'sin-video';
  if (que === 'activo') return !!(await flotante(contents));
  if (que === 'devolver') {
    const f = await flotante(contents);
    return f ? ((await enMarco(f, DEVUELVE, true)) || 'salido') : 'nada';
  }
  if (que === 'volumen') {
    const f = await flotante(contents);
    if (!f) return null;
    if (valor === undefined || valor === null) return (await enMarco(f, LEE_VOLUMEN)) ?? null;
    const pct = Math.max(0, Math.min(100, Math.round(Number(valor) || 0)));
    return !!(await enMarco(f, ponVolumen(pct)));
  }
  // alternar
  const todos = await mideTodos(contents);
  const dentro = todos.find((x) => x.m.flotando);
  if (dentro) return (await enMarco(dentro.f, DEVUELVE, true)) || 'salido';
  const gana = todos.filter((x) => x.m.hay).sort((a, b) => b.m.area - a.m.area)[0];
  if (!gana) return 'sin-video';
  const r = await enMarco(gana.f, SACA, true);
  return r === undefined ? 'error:sin respuesta' : r;
}

module.exports = { accion, MIDE, SACA };
