// El actualizador en la app de verdad: siempre la última versión, sin escalones.
// GitHub se sirve desde la propia app (sin internet) y ni se baja ni se instala
// nada: se apunta qué versión se habría bajado y cuál se habría instalado.
// NAVIRIS_E2E_PUERTO=9412 node --test test/e2e/actualizador.e2e.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { arranca, conecta, hasta, RAIZ, PUERTO } = require('./naviris');

const PUERTO_MAIN = PUERTO + 100;
let app, principal;
const enMain = async (expr) => {
  const r = await principal.envia('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true, includeCommandLineAPI: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const ui = (js) => app.ui.evalua(js);
const cuenta = () => enMain('return { bajadas: globalThis.__bajadas, instalada: globalThis.__instalada };');
const busca = () => ui('window.navirisApp.setSettings({ updatesAuto: true }).then(() => 1)');   // mira ya, como el reloj

const BASE = 'https://github.com/DosaAKA2A/Naviris/releases';
const feed = (v) => `version: ${v}\nfiles:\n  - url: Naviris-Setup-${v}.exe\n    sha512: AAAA\n    size: 1\npath: Naviris-Setup-${v}.exe\nsha512: AAAA\nreleaseDate: '2026-12-21T00:00:00.000Z'\n`;
// `lista`, en el orden en que la da GitHub; `sinFeed`, tags cuyos archivos aún no se han subido
const publica = (lista, sinFeed = []) => {
  const rutas = { [BASE + '.atom']: `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">${lista.map((v) => `<entry><link rel="alternate" type="text/html" href="${BASE}/tag/v${v}"/><title>v${v}</title><content>n</content></entry>`).join('')}</feed>` };
  for (const v of lista) if (!sinFeed.includes(v)) rutas[`${BASE}/download/v${v}/dev.yml`] = feed(v);
  return enMain(`globalThis.__rutas = ${JSON.stringify(rutas)}; return 1;`);
};

test.before(async () => {
  app = await arranca([`--inspect=${PUERTO_MAIN}`]);
  const dbg = (await (await fetch(`http://127.0.0.1:${PUERTO_MAIN}/json/list`)).json())[0];
  principal = await conecta(dbg.webSocketDebuggerUrl);
  await principal.envia('Runtime.enable');
  await enMain(`
    const { session, net, app } = require('electron');
    globalThis.__rutas = {}; globalThis.__bajadas = []; globalThis.__instalada = null;
    for (const s of [session.defaultSession, session.fromPartition('electron-updater', { cache: false })]) {
      s.protocol.handle('https', (req) => {
        const r = globalThis.__rutas[req.url.split('?')[0]];
        if (r !== undefined) return new Response(r, { status: 200 });
        if (/^https:\\/\\/(naviris\\.site|github\\.com|api\\.github\\.com)\\//.test(req.url)) return new Response('no está', { status: 404 });
        return net.fetch(req, { bypassCustomProtocolHandlers: true });
      });
    }
    // Como en una instalación, y con la firma dada por buena (la comprueba firmas.e2e.js)
    Object.defineProperty(app, 'isPackaged', { value: true, configurable: true });
    require(${JSON.stringify(path.join(RAIZ, 'src', 'firmas.js'))}).compruebaActualizacion = async () => null;
    const { autoUpdater } = require('electron-updater');
    autoUpdater.isUpdaterActive = () => true;
    autoUpdater.downloadUpdate = async () => {
      const { info } = autoUpdater.updateInfoAndProvider;
      if (globalThis.__falla) throw new Error('red');
      globalThis.__alCerrar = autoUpdater.autoInstallOnAppQuit;
      globalThis.__bajadas.push(info.version);
      autoUpdater.emit('update-downloaded', info);
      return [];
    };
    autoUpdater.quitAndInstall = () => { globalThis.__instalada = globalThis.__bajadas.at(-1); };
    return 1;`);
  await ui('window.navirisApp.setSettings({ devUpdates: true }).then(() => 1)');
});
test.after(async () => { principal?.cierra(); await app?.cierra(); });

test('con varias versiones por delante baja solo la más alta, aunque GitHub las dé desordenadas', async () => {
  await publica(['9.0.0-dev.2', '9.0.0-dev.1', '9.0.0-dev.10', '9.0.0-dev.9', '3.0.1']);
  await busca();
  await hasta(async () => (await cuenta()).bajadas.length > 0);
  assert.deepEqual((await cuenta()).bajadas, ['9.0.0-dev.10']);
  await hasta(() => ui(`document.getElementById('menu-update').textContent === 'Reiniciar e instalar la 9.0.0-dev.10'`));
});

test('con una ya bajada: si sale otra la sustituye, y si no hay nada nuevo no vuelve a bajar', async () => {
  await busca(); await busca();
  await new Promise((r) => setTimeout(r, 800));
  assert.equal((await cuenta()).bajadas.length, 1, 'la misma no se baja dos veces');
  await publica(['9.0.0-dev.11', '9.0.0-dev.10']);
  await busca();
  await hasta(async () => (await cuenta()).bajadas.length > 1);
  assert.deepEqual((await cuenta()).bajadas, ['9.0.0-dev.10', '9.0.0-dev.11']);
  assert.equal(await enMain('return globalThis.__alCerrar;'), false, 'si se cierra mientras baja, no se instala la vieja');
  assert.equal(await enMain(`return require('electron-updater').autoUpdater.autoInstallOnAppQuit;`), true);
  await hasta(() => ui(`document.getElementById('menu-update').textContent === 'Reiniciar e instalar la 9.0.0-dev.11'`));
});

test('una versión a medio subir no estorba: se queda con la anterior', async () => {
  await publica(['9.0.0-dev.12', '9.0.0-dev.11'], ['9.0.0-dev.12']);
  await busca();
  await new Promise((r) => setTimeout(r, 800));
  assert.equal((await cuenta()).bajadas.at(-1), '9.0.0-dev.11');
});

test('«Reiniciar e instalar» mira antes: si acaba de salir otra, instala esa; si no se puede bajar, no instala la vieja', async () => {
  await publica(['9.0.0-dev.13', '9.0.0-dev.12', '9.0.0-dev.11']);
  await enMain('globalThis.__falla = true; return 1;');
  await ui('window.navirisApp.updateInstall(); 1');
  await hasta(() => ui(`document.getElementById('menu-update').classList.contains('hidden')`));
  assert.equal((await cuenta()).instalada, null);
  await enMain('globalThis.__falla = false; return 1;');
  await busca();
  await hasta(async () => (await cuenta()).bajadas.at(-1) === '9.0.0-dev.13');
  await hasta(() => ui(`document.getElementById('menu-update').textContent === 'Reiniciar e instalar la 9.0.0-dev.13'`));
  await publica(['9.0.0-dev.14', '9.0.0-dev.13']);
  await ui('window.navirisApp.updateInstall(); 1');
  await hasta(async () => !!(await cuenta()).instalada);
  assert.equal((await cuenta()).instalada, '9.0.0-dev.14');
});

test('sin red, «Reiniciar e instalar» instala la que ya está bajada', async () => {
  await enMain('globalThis.__rutas = {}; globalThis.__instalada = null; return 1;');
  await ui('window.navirisApp.updateInstall(); 1');
  await hasta(async () => !!(await cuenta()).instalada, 20000);
  assert.equal((await cuenta()).instalada, '9.0.0-dev.14');
});
