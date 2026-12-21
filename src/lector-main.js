/* La parte del modo lectura que hace el proceso principal: preguntarle a la
   página y bajar sus imágenes (lo demás está en lector.js).

   Todo corre en un mundo aislado de la página: sus scripts no ven el código ni
   pueden cambiar lo que devuelve. Las imágenes se piden con la sesión de la
   pestaña y le llegan a la interfaz ya como datos: así una ventana privada no
   deja nada en la caché de la interfaz, y las webs que solo dan sus fotos a sus
   propias páginas también funcionan. */
'use strict';
const lector = require('./lector');

const MUNDO = 1032;
const TOPE_IMAGEN = 12 * 1024 * 1024;
const enPagina = (contents, fn) => contents.executeJavaScriptInIsolatedWorld(MUNDO, [{ code: `(${fn})()` }]);

const mira = (contents) => enPagina(contents, lector.pareceArticulo).then((r) => r === true, () => false);
const extrae = (contents) => enPagina(contents, lector.extrae).catch(() => null);

// La imagen como data:, o '' si no es una imagen, pesa demasiado o no se deja.
async function imagen(contents, url) {
  let u, pagina; try { u = new URL(url); pagina = new URL(contents.getURL()); } catch { return ''; }
  // Lo mismo que podría cargar la página: https, o http si ella va por http.
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && pagina.protocol === 'http:')) return '';
  try {
    const r = await contents.session.fetch(u.href, { headers: { Referer: pagina.origin + '/' }, signal: AbortSignal.timeout(20000) });
    const tipo = String(r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!r.ok || !/^image\/[a-z0-9.+-]+$/.test(tipo) || Number(r.headers.get('content-length')) > TOPE_IMAGEN) return '';
    const trozos = []; let n = 0;
    for await (const t of r.body) { n += t.length; if (n > TOPE_IMAGEN) return ''; trozos.push(t); }
    return `data:${tipo};base64,${Buffer.concat(trozos).toString('base64')}`;
  } catch { return ''; }
}

module.exports = { mira, extrae, imagen, TOPE_IMAGEN };
