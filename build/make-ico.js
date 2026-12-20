// Junta los PNG de build/icon-sizes/<icono>/ (los deja render-icon.js) en un .ico
// multi-resolución por icono: src/iconos/<icono>.ico, que la app pone según el
// tema, y build/icon.ico (el base) para el ejecutable y el instalador NSIS.
// Los .ico con PNG embebido los soporta Windows Vista+.
const fs = require('fs');
const path = require('path');
const { NOMBRES, BASE, TAMANOS } = require('./iconos-svg');

function ico(nombre) {
  const imgs = TAMANOS.map((s) => ({ s, buf: fs.readFileSync(path.join(__dirname, 'icon-sizes', nombre, s + '.png')) }));
  const cabecera = Buffer.alloc(6);
  cabecera.writeUInt16LE(1, 2); // tipo = icono
  cabecera.writeUInt16LE(imgs.length, 4);
  const entradas = Buffer.alloc(16 * imgs.length);
  let offset = 6 + entradas.length;
  imgs.forEach(({ s, buf }, i) => {
    const b = i * 16, lado = s >= 256 ? 0 : s; // 0 significa 256 en el formato ICO
    entradas.writeUInt8(lado, b);
    entradas.writeUInt8(lado, b + 1);
    entradas.writeUInt16LE(1, b + 4);  // planos
    entradas.writeUInt16LE(32, b + 6); // bits por píxel
    entradas.writeUInt32LE(buf.length, b + 8);
    entradas.writeUInt32LE(offset, b + 12);
    offset += buf.length;
  });
  return Buffer.concat([cabecera, entradas, ...imgs.map((im) => im.buf)]);
}

const destino = path.join(__dirname, '..', 'src', 'iconos');
fs.mkdirSync(destino, { recursive: true });
for (const nombre of NOMBRES) {
  const datos = ico(nombre);
  fs.writeFileSync(path.join(destino, nombre + '.ico'), datos);
  if (nombre === BASE) fs.writeFileSync(path.join(__dirname, 'icon.ico'), datos);
}
console.log('Iconos .ico generados:', NOMBRES.join(', '));
