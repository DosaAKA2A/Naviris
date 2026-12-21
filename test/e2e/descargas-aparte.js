// Gancho de Electron (-r): las descargas de la prueba van a una carpeta suya, no a la del usuario.
const { app } = require('electron');
app.whenReady().then(() => app.setPath('downloads', process.env.NAVIRIS_E2E_DESCARGAS));
