// El icono de la app de Android, con el mismo logo que el del escritorio (build/iconos-svg.js).
// Deja las capas del icono adaptable y, para Android 7, el icono entero.
// Uso: npx electron build/render-icon-android.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const { SIMBOLO, ANCHO_ANDROID, capaAndroid } = require('./iconos-svg');

const RES = path.join(__dirname, '..', 'mobile', 'app', 'src', 'main', 'res');
const DENSIDADES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 300, height: 300, show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html;charset=utf-8,<!DOCTYPE html><html><body></body></html>');
  const guarda = async (dibujo, px, archivo) => {
    const dataUrl = await win.webContents.executeJavaScript(`new Promise((ok, mal) => {
      const img = new Image();
      img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = ${px};
        c.getContext('2d').drawImage(img, 0, 0, ${px}, ${px}); ok(c.toDataURL('image/png')); };
      img.onerror = () => mal(new Error('svg'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(dibujo)});
    })`);
    fs.writeFileSync(archivo, Buffer.from(dataUrl.split(',')[1], 'base64'));
  };
  for (const [d, x] of Object.entries(DENSIDADES)) {
    const en = (n) => path.join(RES, 'mipmap-' + d, n + '.png');
    await guarda(capaAndroid('entero', 48 * x), 48 * x, en('ic_launcher'));
    await guarda(capaAndroid('fondo', 108 * x), 108 * x, en('ic_launcher_fondo'));
    await guarda(capaAndroid('logo', 108 * x), 108 * x, en('ic_launcher_logo'));
  }
  // De un solo color, para los iconos que Android tiñe con el fondo de pantalla
  const lado = ANCHO_ANDROID * 108 / 1536, e = lado / 364, m = (108 - lado) / 2;
  fs.writeFileSync(path.join(RES, 'drawable', 'ic_launcher_mono.xml'), `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <group android:translateX="${m.toFixed(4)}" android:translateY="${m.toFixed(4)}" android:scaleX="${e.toFixed(6)}" android:scaleY="${e.toFixed(6)}">
        <path android:fillColor="#FFFFFFFF" android:fillType="evenOdd" android:pathData="${SIMBOLO}" />
    </group>
</vector>
`);
  console.log('Icono de Android generado');
  app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });
