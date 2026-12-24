/* ===== Bajar el programa de Tor (2026-12-24) =====
   Naviris no lo lleva dentro: la primera vez se baja el paquete oficial de la web del
   Proyecto Tor (24 MB) y se queda solo con lo que hace falta: tor.exe y las dos listas
   de países. Nada se ejecuta si no es, byte a byte, lo que se revisó: la huella del
   paquete y la de tor.exe están escritas aquí, y la de tor.exe se vuelve a mirar cada
   vez que se abre la ventana.

   AL CAMBIAR DE VERSIÓN: bajar el .tar.gz y su .asc de dist.torproject.org, comprobar
   la firma (Tor Browser Developers, EF6E 286D DA85 EA2A 4BA7 DE68 4E2C 6E87 9329 8290)
   y poner aquí las huellas nuevas. dist.torproject.org solo tiene la última versión;
   la que ya no está allí sigue en archive.torproject.org, que es la segunda dirección.

   Sin Electron: quién descarga llega de fuera (test/tor-instala.test.js). */
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const VERSION = '16.0.4';
const PAQUETE = {
  archivo: `tor-expert-bundle-windows-x86_64-${VERSION}.tar.gz`,
  huella: 'a604c095282582fb7a466a47c945715f0ea148cbe8bbfe71a070970c702dbbd9',
  de: [`https://dist.torproject.org/torbrowser/${VERSION}/`, `https://archive.torproject.org/tor-package-archive/torbrowser/${VERSION}/`]
};
// Lo que se saca del paquete: ruta dentro -> [nombre, huella]
const PIEZAS = {
  'tor/tor.exe': ['tor.exe', '67a4e82af0ff88e04d0cda06d185ce9f140001f182d485295f6e0442925abf43'],
  'data/geoip': ['geoip', '7a86edc26ee017a58775a5370b0d27274203288c860134aae23b7fc6ca35801b'],
  'data/geoip6': ['geoip6', 'f0ebeade3ff4859d5508654417be7dfd6e93c6570f9aa491399a95c46199e263']
};

const huellaDe = (f) => new Promise((bien, mal) => {
  const h = crypto.createHash('sha256');
  fs.createReadStream(f).on('error', mal).on('data', (d) => h.update(d)).on('end', () => bien(h.digest('hex')));
});

/* Saca de un .tar.gz los archivos de `quiero` ({ ruta: destino }), sin pasar el
   paquete entero por la memoria. Lo demás se salta; no se crea ninguna otra ruta. */
async function sacaDeTar(archivo, quiero) {
  const flujo = fs.createReadStream(archivo).pipe(zlib.createGunzip());
  let buf = Buffer.alloc(0), falta = 0, relleno = 0, salida = null;
  const hechos = [];
  for await (const trozo of flujo) {
    buf = buf.length ? Buffer.concat([buf, trozo]) : trozo;
    while (buf.length) {
      if (falta) {
        const d = buf.subarray(0, falta);
        if (salida) await salida.write(d);
        falta -= d.length; buf = buf.subarray(d.length);
        if (!falta && salida) { await salida.close(); salida = null; }
        continue;
      }
      if (relleno) { const n = Math.min(relleno, buf.length); relleno -= n; buf = buf.subarray(n); continue; }
      if (buf.length < 512) break;
      const cab = buf.subarray(0, 512); buf = buf.subarray(512);
      if (cab.every((x) => x === 0)) continue;
      const texto = (i, n) => cab.toString('latin1', i, i + n).replace(/\0.*$/s, '');
      const nombre = ((texto(345, 155) ? texto(345, 155) + '/' : '') + texto(0, 100)).replace(/^\.\//, '');
      falta = parseInt(texto(124, 12).trim() || '0', 8);
      if (!Number.isFinite(falta)) throw new Error('paquete ilegible');
      relleno = (512 - (falta % 512)) % 512;
      const tipo = texto(156, 1);
      if ((tipo === '0' || tipo === '') && Object.hasOwn(quiero, nombre)) { salida = await fs.promises.open(quiero[nombre], 'w'); hechos.push(nombre); if (!falta) { await salida.close(); salida = null; } }
    }
  }
  if (falta || salida) throw new Error('paquete incompleto');
  return hechos;
}

const carpetaDe = (base) => path.join(base, 'tor', 'programa-' + VERSION);

// ¿Está entero y es el que tiene que ser? tor.exe por su huella; las listas, con que estén.
async function estaBien(carpeta) {
  try {
    for (const [nombre] of Object.values(PIEZAS)) if (!(await fs.promises.stat(path.join(carpeta, nombre))).size) return false;
    return (await huellaDe(path.join(carpeta, 'tor.exe'))) === PIEZAS['tor/tor.exe'][1];
  } catch { return false; }
}

/* Devuelve la carpeta con tor.exe listo para usar. `descarga(url, destino, avance)` baja
   un archivo; `avisa(0…1)` dice cuánto va. Errores: 'sin-red' (no se pudo bajar),
   'no-es' (lo bajado no es lo que tenía que ser), 'borrado' (lo quita el antivirus). */
async function prepara({ base, descarga, avisa = () => {} }) {
  const carpeta = carpetaDe(base);
  if (await estaBien(carpeta)) return carpeta;
  const fallo = (motivo, texto) => Object.assign(new Error(texto), { motivo });
  const obra = path.join(base, 'tor', 'obra');
  await fs.promises.rm(obra, { recursive: true, force: true });
  await fs.promises.mkdir(obra, { recursive: true });
  try {
    const paquete = path.join(obra, PAQUETE.archivo);
    let ultimo = null, bajado = false;
    for (const de of PAQUETE.de) {
      try {
        await descarga(de + PAQUETE.archivo, paquete, avisa);
        if ((await huellaDe(paquete)) !== PAQUETE.huella) { ultimo = fallo('no-es', 'El programa de Tor descargado no es el oficial'); continue; }
        bajado = true; break;
      } catch (e) { ultimo = ultimo && ultimo.motivo === 'no-es' ? ultimo : fallo('sin-red', 'No se pudo bajar Tor: ' + e.message); }
    }
    if (!bajado) throw ultimo;
    const nueva = path.join(obra, 'programa');
    await fs.promises.mkdir(nueva);
    await sacaDeTar(paquete, Object.fromEntries(Object.entries(PIEZAS).map(([r, [n]]) => [r, path.join(nueva, n)])));
    for (const [nombre, huella] of Object.values(PIEZAS)) {
      const h = await huellaDe(path.join(nueva, nombre)).catch(() => null);
      if (h === null) throw fallo('borrado', 'Falta ' + nombre + ' después de bajarlo: puede haberlo quitado el antivirus');
      if (h !== huella) throw fallo('no-es', nombre + ' no es el oficial');
    }
    await fs.promises.rm(carpeta, { recursive: true, force: true });
    await fs.promises.rename(nueva, carpeta);
    // Las versiones de antes ya no hacen falta.
    for (const d of await fs.promises.readdir(path.join(base, 'tor'))) if (/^programa-/.test(d) && d !== path.basename(carpeta)) await fs.promises.rm(path.join(base, 'tor', d), { recursive: true, force: true }).catch(() => { /* en uso: la próxima vez */ });
  } finally { await fs.promises.rm(obra, { recursive: true, force: true }).catch(() => { /* se borra la próxima vez */ }); }
  if (!(await estaBien(carpeta))) throw fallo('borrado', 'tor.exe ha desaparecido: puede haberlo quitado el antivirus');
  return carpeta;
}

module.exports = { VERSION, PAQUETE, PIEZAS, carpetaDe, estaBien, prepara, sacaDeTar, huellaDe };
