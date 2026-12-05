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

   Cualquier video, no solo los que ya suenan (medido el 05/12 en 12 webs):
   · Dailymotion y archive.org tienen el <video> pero sin cargar hasta darle a
     play (readyState 0), y Chromium no lo saca así («metadata not loaded»).
     Se le da a play y se espera a que cargue (hasta 4 s).
   · disablePictureInPicture lo pone la web para quitar el botón; la persona lo
     está pidiendo a propósito, así que se quita, como hacen las extensiones de
     minireproductor de Chrome.
   · Dailymotion, archive.org, AnimeFLV o TioAnime no cargan (o ni siquiera
     crean) el <video> hasta que se pulsa el play de SU reproductor, y desde
     fuera no hay forma fiable de pulsarlo. Ahí el minireproductor se queda
     «armado»: vigila la pestaña y, en cuanto un video empieza a sonar (en
     cualquier marco, también uno que aparezca después), lo saca. Se suelta al
     conseguirlo, al minuto, al navegar, al cerrar la pestaña o al volver a
     pulsar el atajo.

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
  // Antes los que ya han cargado; entre ellos, el que más se ve.
  const mejor = () => videos()
    .map((v) => ({ v, a: visible(v), listo: v.readyState > 0 }))
    .filter((x) => x.listo || x.a > 0)
    .sort((x, y) => (y.listo - x.listo) || (y.a - x.a))[0] || null;`;

// Lo que cuenta cada marco: si tiene el video flotando y cuánto se ve su mejor video.
const MIDE = `(() => { ${VIDEOS}
  const m = mejor();
  return { flotando: !!document.pictureInPictureElement, hay: !!m, listo: !!(m && m.listo), suena: !!(m && m.listo && !m.v.paused && !m.v.ended), area: m ? m.a : 0 };
})()`;

const SACA = `(() => { ${VIDEOS}
  const m = mejor();
  if (!m) return 'sin-video';
  const v = m.v;
  if (v.disablePictureInPicture) { v.disablePictureInPicture = false; v.removeAttribute('disablepictureinpicture'); }
  const carga = v.readyState > 0 ? Promise.resolve() : new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('sin-cargar')), 2500);
    v.addEventListener('loadedmetadata', () => { clearTimeout(t); res(); }, { once: true });
    try { const p = v.play(); if (p) p.catch(() => {}); } catch { /* sin fuente todavía */ }
  });
  return carga.then(() => v.requestPictureInPicture())
    .then(() => 'ok')
    .catch((e) => (e && e.message === 'sin-cargar') ? 'sin-cargar' : 'error:' + (e && e.message));
})()`;

const DEVUELVE = `(document.pictureInPictureElement ? document.exitPictureInPicture().then(() => 'salido') : Promise.resolve('nada'))`;
const LEE_VOLUMEN = `(() => { const v = document.pictureInPictureElement; return v ? Math.round((v.muted ? 0 : v.volume) * 100) : null; })()`;
const ponVolumen = (pct) => `(() => { const v = document.pictureInPictureElement; if (!v) return false; v.volume = ${pct} / 100; v.muted = ${pct} === 0; return true; })()`;

// Un marco colgado o que navega a medias no puede dejar la pulsación esperando.
// Sacar el video lleva más: puede esperar a que cargue (2,5 s, ver SACA).
const PLAZO = 1500;
const PLAZO_SACA = 6000;
function enMarco(marco, codigo, gesto = false, plazo = PLAZO) {
  let t;
  return Promise.race([
    Promise.resolve().then(() => marco.executeJavaScript(codigo, gesto)),
    new Promise((res) => { t = setTimeout(() => res(undefined), plazo); })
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

/* Armado: la pestaña espera a que suene un video para sacarlo (ver arriba).
   Una vuelta cada CADA ms mide todos los marcos; es lo mismo que una pulsación
   de Alt+P y dura como mucho ESPERA_MAX. */
const ESPERA_MAX = 60000;
const CADA = 700;
const armados = new Map();   // id del webContents -> función que lo suelta

function desarma(contents) {
  const suelta = armados.get(contents.id);
  if (!suelta) return false;
  suelta();
  return true;
}

function arma(contents) {
  desarma(contents);
  const id = contents.id, t0 = Date.now();
  let vivo = true, timer = null;
  const suelta = () => {
    if (!vivo) return;
    vivo = false;
    clearTimeout(timer);
    if (armados.get(id) === suelta) armados.delete(id);
    try { contents.removeListener('did-navigate', suelta); contents.removeListener('destroyed', suelta); } catch { /* ya no está */ }
  };
  try { contents.once('did-navigate', suelta); contents.once('destroyed', suelta); } catch { /* marcos de prueba */ }
  const vuelta = async () => {
    if (!vivo) return;
    if (contents.isDestroyed?.() || Date.now() - t0 > ESPERA_MAX) { suelta(); return; }
    const todos = await mideTodos(contents);
    if (!vivo) return;
    if (todos.some((x) => x.m.flotando)) { suelta(); return; }   // ya flota: lo sacó otro camino
    const gana = todos.filter((x) => x.m.suena && x.m.area > 0).sort((a, b) => b.m.area - a.m.area)[0];
    if (gana) { suelta(); await enMarco(gana.f, SACA, true, PLAZO_SACA); return; }
    timer = setTimeout(vuelta, CADA);
  };
  armados.set(id, suelta);
  timer = setTimeout(vuelta, CADA);
}

/* accion: 'alternar' (lo saca o, si ya flota uno de esta pestaña, lo devuelve),
   'activo', 'devolver', 'volumen' (sin valor lo lee; con 0-100 lo pone).
   Devuelve lo mismo que devolvía el código de antes ('ok', 'salido',
   'error:…') para que la interfaz y el addon no cambien, más 'armado' (no hay
   video listo: se espera a que la persona le dé a reproducir) y 'desarmado'
   (se pulsó otra vez mientras esperaba). */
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
  if (desarma(contents)) return 'desarmado';
  const todos = await mideTodos(contents);
  const dentro = todos.find((x) => x.m.flotando);
  if (dentro) return (await enMarco(dentro.f, DEVUELVE, true)) || 'salido';
  const gana = todos.filter((x) => x.m.hay).sort((a, b) => (Number(!!b.m.listo) - Number(!!a.m.listo)) || (b.m.area - a.m.area))[0];
  const r = gana ? await enMarco(gana.f, SACA, true, PLAZO_SACA) : 'sin-video';
  if (r === 'sin-video' || r === 'sin-cargar') { arma(contents); return 'armado'; }
  return r === undefined ? 'error:sin respuesta' : r;
}

module.exports = { accion, MIDE, SACA, ESPERA_MAX, armados };
