/* A qué línea de actualizaciones escucha una instalación (lo aplica main.js en
   el autoUpdater). Las versiones con sufijo "-dev" (p. ej. 2.6.0-dev.1) siguen
   su PROPIO canal (dev.yml) y solo reciben otras dev; la estable (sin sufijo)
   sigue el canal por defecto (latest.yml). El ajuste "Actualizaciones dev"
   (devUpdates) deja que cualquier instalación se apunte al canal dev, o que una
   -dev vuelva a la estable, lo que exige permitir el "downgrade"
   (2.6.0-dev.1 → 2.5.10). test/actualizador.test.js lo pasa por el
   electron-updater de verdad contra una lista de releases simulada. */
const esDev = (version) => /-dev/i.test(String(version));
// El feed en el que se publica cada versión (y junto al que va su firma, ver firmas.js).
const feedDe = (version) => (esDev(version) ? 'dev.yml' : 'latest.yml');

function canalDeActualizacion(version, devUpdates) {
  const dev = esDev(version);
  const quiereDev = typeof devUpdates === 'boolean' ? devUpdates : dev;
  return { channel: quiereDev ? 'dev' : 'latest', allowPrerelease: quiereDev, allowDowngrade: !quiereDev && dev };
}

/* Comparador de versiones propio (2.7.5-dev.3 → [2,7,5,0,3]). El cuarto número
   pone la estable por delante de sus propias dev: 2.7.5 gana a 2.7.5-dev.9. */
function trozosVersion(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-[A-Za-z]+\.?(\d+))?$/.exec(String(v || ''));
  if (!m) return null;
  const pre = m[4] !== undefined;
  return [+m[1], +m[2], +m[3], pre ? 0 : 1, pre ? +m[4] : 0];
}
function esMasNueva(a, b) {
  const x = trozosVersion(a), y = trozosVersion(b);
  if (!x) return false;
  if (!y) return true;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/* Las dev publicadas, de la MÁS ALTA a la más baja, sacadas del atom de releases
   de GitHub. Ni la API ni el atom vienen ordenados por versión (la 3.0.2-dev.1
   salía por encima de la dev.2), y electron-updater se queda con la primera que
   encuentra: así se podía acabar en una versión intermedia. */
function devsPublicadas(atom) {
  const tags = [...String(atom).matchAll(/\/releases\/tag\/(v\d[^"\s<]*)"/g)].map((m) => m[1]);
  return [...new Set(tags)].filter((t) => esDev(t) && trozosVersion(t.slice(1)))
    .sort((a, b) => (esMasNueva(a.slice(1), b.slice(1)) ? -1 : 1));
}

module.exports = { esDev, feedDe, canalDeActualizacion, esMasNueva, devsPublicadas };
