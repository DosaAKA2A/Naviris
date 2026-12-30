const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('navirisApp', {
  minimize: () => ipcRenderer.send('win:minimize'),
  maximize: () => ipcRenderer.send('win:maximize'),
  close: () => ipcRenderer.send('win:close'),
  newPrivateWindow: () => ipcRenderer.send('win:new-private'),
  newWindow: () => ipcRenderer.send('win:nueva'),
  // La ventana con Tor: `abre` desde la de siempre; lo demás, dentro de ella (tor/ventana.js)
  tor: {
    abre: (d) => ipcRenderer.invoke('tor:abre', d),
    // La VPN como un espacio más (vpn-espacio.js): en la de siempre, cómo va; en la de la VPN, salir de ella
    vpnEstado: () => ipcRenderer.invoke('vpn:estado'),
    apaga: () => ipcRenderer.send('vpn:apaga'),
    vuelve: (espacio) => ipcRenderer.send('vpn:vuelve', espacio),
    fuera: (url) => ipcRenderer.send('vpn:fuera', url),
    alVPN: (cb) => { for (const que of ['estado', 'a-espacio', 'caida', 'entra', 'visible', 'escondida', 'tema', 'paso']) ipcRenderer.on('vpn:' + que, (_e, x) => cb(que, x)); },
    alBloqueo: (cb) => ipcRenderer.on('tor:bloqueo', (_e, x) => cb(x)),
    ruta: () => ipcRenderer.invoke('tor:ruta'),
    alCambiarRuta: (cb) => ipcRenderer.on('tor:ruta-cambia', () => cb()),
    alAvanzar: (cb) => ipcRenderer.on('tor:avance', (_e, v) => cb(v)),
    estado: () => ipcRenderer.invoke('tor:estado'),
    alCambiar: (cb) => ipcRenderer.on('tor:estado', (_e, x) => cb(x)),
    alSalir: (cb) => ipcRenderer.on('tor:salida', () => cb()),
    alCaptcha: (cb) => ipcRenderer.on('tor:captcha', (_e, x) => cb(x)),
    nueva: () => ipcRenderer.invoke('tor:nueva'),
    suelta: (p) => ipcRenderer.send('tor:suelta', p),
    reintenta: () => ipcRenderer.send('tor:reintenta'),
    paises: () => ipcRenderer.invoke('tor:paises'),
    ponPais: (p) => ipcRenderer.invoke('tor:pon-pais', p),
    salida: (p, url) => ipcRenderer.invoke('tor:salida', p, url),
    otroCamino: (p, url) => ipcRenderer.send('tor:otro-camino', p, url)
  },
  // Pestaña en la mano: sacarla a su ventana o llevarla a otra (ver 'arrastre:' en main.js)
  arrastreEmpieza: (d) => ipcRenderer.send('arrastre:empieza', d),
  arrastreMueve: (x, y) => ipcRenderer.send('arrastre:mueve', x, y),
  arrastreCancela: () => ipcRenderer.send('arrastre:cancela'),
  arrastreSuelta: () => ipcRenderer.invoke('arrastre:suelta'),
  arrastreDentro: (si) => ipcRenderer.send('arrastre:dentro', si),
  onArrastre: (cb) => { for (const c of ['encima', 'fuera', 'suelta']) ipcRenderer.on('arrastre:' + c, (_e, d) => cb(c, d)); },
  // Atrás y adelante de una pestaña que se duerme: se leen antes de quitar su
  // webview y se dejan apuntados al despertarla (NAV-VIVO-07). Son síncronos
  // para que lleguen antes de que se cree el webview nuevo.
  historialDe: (wcId) => ipcRenderer.sendSync('wv:historial', wcId),
  historialAlDespertar: (url, historial) => ipcRenderer.sendSync('wv:historial-pendiente', url, historial),
  onMaximized: (cb) => ipcRenderer.on('win:maximized', (_e, v) => cb(v)),

  /* El token de la cuenta de Naviris, para que el main pueda pedirle al
     worker la prueba de identidad que MOOVIN necesita. Se queda en memoria
     del main, no se guarda en ningun sitio. */
  cuentaToken: (t) => ipcRenderer.send('cuenta:token', t || ''),
  // Enlace con el móvil y otros ordenadores (enlace-escritorio.js)
  enlace: {
    cuenta: (t) => ipcRenderer.send('enlace:cuenta', t || ''),
    salir: () => ipcRenderer.send('enlace:salir'),
    pestanas: (l) => ipcRenderer.send('enlace:pestanas', l),
    estado: () => ipcRenderer.invoke('enlace:estado'),
    vincula: () => ipcRenderer.invoke('enlace:vincula'),
    canjea: (t) => ipcRenderer.invoke('enlace:canjea', t),
    envia: (d, o) => ipcRenderer.invoke('enlace:envia', d, o),
    sigueAlli: (d, id) => ipcRenderer.invoke('enlace:sigue-alli', d, id),
    ponEn: (wc, pos) => ipcRenderer.invoke('enlace:pon-en', wc, pos),
    archivos: (d, rutas) => ipcRenderer.invoke('enlace:archivos', d, rutas),
    cancela: (aid) => ipcRenderer.send('enlace:cancela', aid),
    olvida: (d) => ipcRenderer.send('enlace:olvida', d),
    control: (si) => ipcRenderer.send('enlace:control', si),
    vacia: () => ipcRenderer.send('enlace:vacia'),
    reintenta: () => ipcRenderer.send('enlace:reintenta'),
    onCambia: (cb) => ipcRenderer.on('enlace:cambia', (_e, d) => cb(d)),
    onLlega: (cb) => ipcRenderer.on('enlace:llega', (_e, d) => cb(d)),
    onOrden: (cb) => ipcRenderer.on('enlace:orden', (_e, d) => cb(d))
  },
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  restart: () => ipcRenderer.send('app:restart'),
  // Arranque: avisa de que la interfaz ya está montada, para que el main
  // enseñe la ventana y cierre el cuadrado de carga.
  uiLista: () => ipcRenderer.send('ui:listo'),
  // Novedades de la versión recién instalada (o null si no hay que enseñar nada)
  updateNovedades: () => ipcRenderer.invoke('update:novedades'),
  version: () => ipcRenderer.invoke('app:version'),
  gpuStatus: () => ipcRenderer.invoke('gpu:status'),
  peligroInfo: (url) => ipcRenderer.invoke('peligro:info', url),
  peligroPermite: (url) => ipcRenderer.invoke('peligro:permite', url),
  enlaceDestino: (url) => ipcRenderer.invoke('enlace:destino', url),
  // Navegador predeterminado: { registrado, predeterminado } y abrir su página de Configuración de Windows
  navegadorEstado: () => ipcRenderer.invoke('navegador:estado'),
  hacerPredeterminado: () => ipcRenderer.invoke('navegador:hacer-predeterminado'),

  adblockGet: () => ipcRenderer.invoke('adblock:get'),
  adblockSetEnabled: (v) => ipcRenderer.invoke('adblock:set-enabled', v),
  adblockWhitelist: (action, domain) => ipcRenderer.invoke('adblock:whitelist', { action, domain }),

  download: (url, isPrivate, particion) => ipcRenderer.send('download:url', { url, isPrivate, particion }),
  ytDownload: (url, mode, quality) => ipcRenderer.invoke('yt:download', { url, mode, quality }),
  ytFicha: (url) => ipcRenderer.invoke('yt:ficha', url),
  ytFormats: (url) => ipcRenderer.invoke('yt:formats', url),
  ytAvailable: () => ipcRenderer.invoke('yt:available'),
  importAvailable: () => ipcRenderer.invoke('import:available'),
  importBookmarks: (key) => ipcRenderer.invoke('import:bookmarks', key),
  cancelDownload: (id) => ipcRenderer.send('download:cancel', id),
  keepDownload: (id) => ipcRenderer.send('download:conservar', id),
  pauseDownload: (id) => ipcRenderer.send('download:pause', id),
  resumeDownload: (id) => ipcRenderer.send('download:resume', id),
  retryDownload: (id) => ipcRenderer.send('download:retry', id),
  openDownload: (id) => ipcRenderer.send('download:open', id),
  revealDownload: (id) => ipcRenderer.send('download:reveal', id),
  downloadPath: (id) => ipcRenderer.invoke('download:path', id),
  clearDownloads: () => ipcRenderer.send('download:clear'),
  listDownloadFiles: () => ipcRenderer.invoke('downloads:files'),
  openDownloadFile: (name) => ipcRenderer.send('downloads:open-file', name),
  revealDownloadFile: (name) => ipcRenderer.send('downloads:reveal-file', name),
  openDownloadsFolder: () => ipcRenderer.send('downloads:open-folder'),
  onDownloadNew: (cb) => ipcRenderer.on('download:new', (_e, m) => cb(m)),
  onDownloadUpdate: (cb) => ipcRenderer.on('download:update', (_e, m) => cb(m)),

  fetchFavicon: (pageUrl, iconUrl, particion) => ipcRenderer.invoke('favicon:fetch', pageUrl, iconUrl, particion),

  toggleFullscreen: () => ipcRenderer.send('win:fullscreen'),
  onShortcut: (cb) => ipcRenderer.on('ui:shortcut', (_e, cmd) => cb(cmd)),
  // Clic derecho en la zona de arrastre de la barra: el main lo intercepta
  // ('system-context-menu') y manda las coordenadas ya en píxeles de la página
  onTabstripMenu: (cb) => ipcRenderer.on('ui:tabstrip-menu', (_e, p) => cb(p)),

  updateChannels: () => ipcRenderer.invoke('update:channels'),
  updateChoose: (line) => ipcRenderer.invoke('update:choose', line),
  updateDownload: () => ipcRenderer.invoke('update:download'),
  updateInstall: () => ipcRenderer.send('update:install'),
  onUpdateStatus: (cb) => ipcRenderer.on('update:status', (_e, s) => cb(s)),

  onOpenUrl: (cb) => ipcRenderer.on('tab:open-url', (_e, payload) => cb(payload)),
  onBucle: (cb) => ipcRenderer.on('tab:bucle', (_e, p) => cb(p)),
  reintentaBucle: (id) => ipcRenderer.send('tab:reintenta-bucle', id),
  // Antes de cada recarga o navegación que pide el usuario: el freno de bucles
  // no la cuenta. Síncrono para que llegue antes que la navegación.
  navUsuario: (wcId) => { try { ipcRenderer.sendSync('tab:nav-usuario', wcId); } catch { /* nada */ } },
  // Diálogos de las páginas (alert/confirm/prompt) y de abrir con otra aplicación
  onDialogo: (cb) => ipcRenderer.on('tab:dialogo', (_e, d) => cb(d)),
  onDialogoFin: (cb) => ipcRenderer.on('tab:dialogo-fin', (_e, id) => cb(id)),
  respondeDialogo: (r) => ipcRenderer.send('tab:dialogo-respuesta', r),
  // Clic derecho en un campo de la interfaz y «Pegar e ir» de la barra
  menuCampo: (d) => ipcRenderer.send('ui:menu-campo', d),
  // Menús que arma el main (página y campos) y pinta la interfaz: abrir y elegir
  onMenu: (cb) => ipcRenderer.on('ctx:menu', (_e, m) => cb(m)),
  eligeMenu: (id, n) => ipcRenderer.send('ctx:elige', id, n),
  onPegarEIr: (cb) => ipcRenderer.on('ui:pegar-e-ir', (_e, t) => cb(t)),
  borraDatos: (opciones) => ipcRenderer.invoke('datos:borra', opciones),
  onColgada: (cb) => ipcRenderer.on('tab:colgada', (_e, p) => cb(p)),
  guardaPagina: (wcId) => ipcRenderer.send('tab:guardar', wcId),
  onEmergenteBloqueada: (cb) => ipcRenderer.on('tab:emergente-bloqueada', (_e, p) => cb(p)),
  permitirEmergentes: (origen, wc) => ipcRenderer.send('emergentes:permitir', origen, wc),
  onContextAction: (cb) => ipcRenderer.on('ctx:accion', (_e, m) => cb(m)),
  traducir: (texto, destino) => ipcRenderer.invoke('traducir', texto, destino),
  // Arranque sin splash: el sonido de abrir lo pone la interfaz (main.js, sonidoArranquePendiente)
  onSuenaArranque: (cb) => ipcRenderer.on('app:suena-arranque', () => cb()),
  onUsaMedia: (cb) => ipcRenderer.on('tab:usa-media', (_e, id) => cb(id)),
  onPeligroCortado: (cb) => ipcRenderer.on('peligro:cortado', (_e, id, url, info) => cb(id, url, info)),
  lectorMira: (wcId) => ipcRenderer.invoke('lector:mira', wcId),
  lectorExtrae: (wcId) => ipcRenderer.invoke('lector:extrae', wcId),
  lectorImagen: (wcId, url) => ipcRenderer.invoke('lector:imagen', wcId, url),
  onHttpsVuelta: (cb) => ipcRenderer.on('https:vuelta', (_e, host) => cb(host)),
  readClipboard: () => ipcRenderer.invoke('clipboard:read'),

  pwAvailable: () => ipcRenderer.invoke('pw:available'),
  pwList: () => ipcRenderer.invoke('pw:list'),
  pwAdd: (site, username, password, esquema) => ipcRenderer.invoke('pw:add', { site, username, password, esquema }),
  pwForHost: (host, esquema) => ipcRenderer.invoke('pw:for-host', host, esquema),
  pwIgual: (host, username, password, esquema) => ipcRenderer.invoke('pw:igual', { host, username, password, esquema }),
  pwDelete: (id) => ipcRenderer.invoke('pw:delete', id),
  pwImportCsv: () => ipcRenderer.invoke('pw:import-csv'),
  pwReveal: (id) => ipcRenderer.invoke('pw:reveal', id),

  cardsList: () => ipcRenderer.invoke('cards:list'),
  cardsAdd: (card) => ipcRenderer.invoke('cards:add', card),
  cardsDelete: (id) => ipcRenderer.invoke('cards:delete', id),
  cardsReveal: (id) => ipcRenderer.invoke('cards:reveal', id),
  cardsFill: (id) => ipcRenderer.invoke('cards:fill', id),
  cardsFillMarco: (id, marco) => ipcRenderer.invoke('cards:fill-marco', id, marco),
  dirsList: () => ipcRenderer.invoke('dirs:list'),
  dirsSave: (d) => ipcRenderer.invoke('dirs:save', d),
  dirsPrincipal: (id) => ipcRenderer.invoke('dirs:principal', id),
  dirsDelete: (id) => ipcRenderer.invoke('dirs:delete', id),
  onMarcoPago: (cb) => ipcRenderer.on('marco-pago', (_e, que, d) => cb(que, d)),

  // Códigos de verificación en dos pasos (TOTP). El secreto NO sale de main:
  // por aquí solo viajan los códigos ya calculados, y solo con la caja abierta.
  totpAvailable: () => ipcRenderer.invoke('totp:available'),
  totpUnlock: () => ipcRenderer.invoke('totp:unlock'),
  totpLock: () => ipcRenderer.invoke('totp:lock'),
  contPrepara: (part) => ipcRenderer.invoke('cont:prepara', part),
  espBloquea: (id, clave) => ipcRenderer.invoke('esp:bloquea', { id, clave }),
  espDesbloquea: (id, clave) => ipcRenderer.invoke('esp:desbloquea', { id, clave }),
  espDesbloqueados: () => ipcRenderer.invoke('esp:desbloqueados'),
  espDatos: (id) => ipcRenderer.invoke('esp:datos', id),
  espGuarda: (id, datos) => ipcRenderer.invoke('esp:guarda', { id, datos }),
  espBorra: (id, clave) => ipcRenderer.invoke('esp:borra', { id, clave }),
  totpList: () => ipcRenderer.invoke('totp:list'),
  totpAdd: (datos) => ipcRenderer.invoke('totp:add', datos),
  totpDelete: (id) => ipcRenderer.invoke('totp:delete', id),
  totpCodes: () => ipcRenderer.invoke('totp:codes'),
  totpReveal: (id) => ipcRenderer.invoke('totp:reveal', id),

  addonsCatalog: () => ipcRenderer.invoke('addons:catalog'),
  addonsList: () => ipcRenderer.invoke('addons:list'),
  addonsInstall: (meta) => ipcRenderer.invoke('addons:install', meta),
  addonsUninstall: (id) => ipcRenderer.invoke('addons:uninstall', id),
  addonsToggle: (id, on) => ipcRenderer.invoke('addons:toggle', { id, on }),
  savePng: (dataUrl, suggestedName) => ipcRenderer.invoke('file:save-png', { dataUrl, suggestedName }),
  // Fondo del hub a resolución completa: copia el archivo a userData.
  // filePath usa webUtils porque File.path se retiró en Electron 32+.
  filePath: (f) => { try { return webUtils.getPathForFile(f); } catch { return ''; } },
  pickWallpaper: (enUso) => ipcRenderer.invoke('hub:pick-wallpaper', enUso),
  // Imagen de un widget: se copia al perfil y vuelve su dirección naviris://app/datos/...
  imagenWidget: (ruta) => ipcRenderer.invoke('hub:imagen-widget', ruta),
  // Lo que la interfaz guardaba en file:// (ver migraOrigen en migra-claves.js). Síncrono:
  // tiene que llegar antes de que la interfaz lea su localStorage.
  almacenViejo: () => ipcRenderer.sendSync('ui:almacen-viejo'),
  almacenMigrado: (r) => ipcRenderer.send('ui:almacen-migrado', r),

  siteData: (url, partition) => ipcRenderer.invoke('site:data', { url, partition }),
  sitioOlvida: (d) => ipcRenderer.invoke('sitio:olvida', d),
  sitioSiempre: (d) => ipcRenderer.invoke('sitio:siempre', d),
  siteClear: (url, partition) => ipcRenderer.invoke('site:clear', { url, partition }),
  spotifyLogged: () => ipcRenderer.invoke('spotify:logged'),
  gmailFeed: () => ipcRenderer.invoke('gmail:feed'),
  lensImagen: (datos) => ipcRenderer.invoke('lens:imagen', datos),
  sysStats: () => ipcRenderer.invoke('sys:stats'),
  // La ventana no se dibuja (renderer/dibujo.js) y, después, cómo ha vuelto
  sinDibujar: () => ipcRenderer.send('ui:sin-dibujar'),
  onDibujoVuelve: (cb) => ipcRenderer.on('dibujo:vuelve', (_e, d) => cb(d)),
  tendenciasMundiales: () => ipcRenderer.invoke('tendencias:mundiales'),
  pip: (wcId, que, valor) => ipcRenderer.invoke('pip:accion', wcId, que, valor),
  perfTabs: (lista) => ipcRenderer.invoke('perf:tabs', lista),
  // Centro de rendimiento (Ajustes): en vivo, foto de la memoria, equipo y arranque,
  // y el servidor local de las páginas de prueba (true lo enciende, false lo apaga).
  centroVivo: () => ipcRenderer.invoke('centro:vivo'),
  centroMemoria: () => ipcRenderer.invoke('centro:memoria'),
  centroInfo: () => ipcRenderer.invoke('centro:info'),
  centroPaginas: (encender) => ipcRenderer.invoke('centro:paginas', !!encender),
  clipRead: () => ipcRenderer.invoke('clip:read'),
  clipWrite: (t) => ipcRenderer.invoke('clip:write', t),

  onPermAsk: (cb) => ipcRenderer.on('perm:ask', (_e, req) => cb(req)),
  permRespond: (id, decision, remember) => ipcRenderer.send('perm:respond', { id, decision, remember }),
  permList: () => ipcRenderer.invoke('perm:list'),
  permRemove: (key) => ipcRenderer.invoke('perm:remove', key),
  permClear: () => ipcRenderer.invoke('perm:clear'),
  secStatus: () => ipcRenderer.invoke('sec:status')
});
