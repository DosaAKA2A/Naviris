// Renderiza los iconos de la app (build/iconos-svg.js), uno por tema. Cada tamaño
// del .ico se dibuja a su medida, no se reduce el de 256. Deja
// build/icon-sizes/<icono>/<n>.png, que make-ico.js junta en los .ico, y
// build/icon.png (256) con el icono base.
// Se ejecuta con Electron (offscreen) porque rasteriza SVG con fidelidad.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const { NOMBRES, BASE, TAMANOS, svg } = require('./iconos-svg');

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  // Una sola página rasteriza cada SVG en un canvas de su tamaño exacto
  const win = new BrowserWindow({ width: 300, height: 300, show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html;charset=utf-8,<!DOCTYPE html><html><body></body></html>');
  for (const nombre of NOMBRES) {
    const carpeta = path.join(__dirname, 'icon-sizes', nombre);
    fs.mkdirSync(carpeta, { recursive: true });
    for (const px of TAMANOS) {
      const dataUrl = await win.webContents.executeJavaScript(`new Promise((ok, mal) => {
        const img = new Image();
        img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = ${px};
          c.getContext('2d').drawImage(img, 0, 0, ${px}, ${px}); ok(c.toDataURL('image/png')); };
        img.onerror = () => mal(new Error('svg'));
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(svg(nombre, px))});
      })`);
      const png = Buffer.from(dataUrl.split(',')[1], 'base64');
      fs.writeFileSync(path.join(carpeta, px + '.png'), png);
      if (px === 256 && nombre === BASE) fs.writeFileSync(path.join(__dirname, 'icon.png'), png);
    }
  }
  console.log('Iconos generados:', NOMBRES.join(', '), '·', TAMANOS.join(', '));
  app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });
