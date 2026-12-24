/* La VPN como un espacio más: el Naviris de siempre y el de la VPN, de verdad y contra la red
   de verdad, turnándose el mismo sitio de la pantalla. Oculto y mudo. Parte de npm run test:tor.
   Con un texto como argumento, solo los casos que lo lleven en el nombre. */
'use strict';
process.env.NAVIRIS_E2E_PUERTO ||= '9751';
process.env.NAVIRIS_VPN_PUERTO ||= String(Number(process.env.NAVIRIS_E2E_PUERTO) + 1);
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), assert = require('node:assert/strict'), { spawn, execFileSync } = require('node:child_process');
const { MUDO } = require('../e2e/callado.js');   // sin ventana a la vista y sin sonido
const { arranca, conecta, hasta, espera } = require('../e2e/naviris.js');
const { R, CASA } = require('./base.js');
const inst = require(R + '/src/tor/instala.js'), VPN = process.env.NAVIRIS_VPN_PUERTO, EXE = process.env.NAVIRIS_EXE || require('electron'), PUNTO = process.env.NAVIRIS_EXE ? [] : ['.'];

const casos = [], caso = (n, f) => casos.push([n, f]);
const lista = async () => (await fetch('http://127.0.0.1:' + VPN + '/json/list')).json();
const muerta = () => lista().then(() => false, () => true);
const donde = (x) => x.evalua('JSON.stringify({x:screenX,y:screenY,w:outerWidth,h:outerHeight,oculta:document.hidden})').then(JSON.parse);
const mismoSitio = (a, b) => { for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(a[k] - b[k]) <= 2, k + ': ' + JSON.stringify([a, b])); };
async function entra(n) {
  const t0 = Date.now();
  await n.ui.evalua("els.menuPop.classList.remove('hidden');document.querySelector('[data-action=vpn]').click()");
  const t = await hasta(async () => (await lista()).find((x) => x.type === 'page' && /index\.html/.test(x.url)), 40000, 60), v = await conecta(t.webSocketDebuggerUrl);
  await hasta(() => v.evalua('!document.hidden'), 20000, 40); await hasta(() => n.ui.evalua('document.hidden'), 5000, 40);
  return { v, ms: Date.now() - t0 };
}
const vuelta = (n) => hasta(() => n.ui.evalua('!document.hidden'), 8000, 40);

caso('entrar: la VPN sale justo donde estaba la ventana, y la otra se esconde', async (n) => {
  const antes = await donde(n.ui), { v, ms } = await entra(n), ahora = await donde(v);
  mismoSitio(antes, ahora); assert.equal(await n.ui.evalua('document.hidden'), true);
  assert.equal(await v.evalua('IS_TOR && document.title'), 'Naviris'); assert.equal(await v.evalua('temaActual()'), await n.ui.evalua('temaActual()'));
  n.v = v; return ms + ' ms la primera vez, el cursor en ' + await v.evalua("document.activeElement.id||document.activeElement.parentNode.className||document.activeElement.tagName");
});
caso('al acabar el cambio, las dos ventanas quedan con todo a la vista', async (n) => {
  await espera(700); assert.equal(await n.v.evalua("document.documentElement.classList.contains('vpn-paso')"), false); assert.equal(await n.v.evalua("getComputedStyle(document.getElementById('main-col').children[0]).opacity"), '1');
  assert.equal(await n.ui.evalua("document.documentElement.classList.contains('vpn-paso')&&document.documentElement.classList.contains('vpn-tinte')"), true, 'la de siempre espera vacía y con el color de la VPN');
  await n.v.evalua("ejecutaComando('new-tor')"); await vuelta(n); await espera(900); assert.equal(await n.ui.evalua("/vpn-(paso|tinte|suave)/.test(document.documentElement.className)"), false); await entra(n);
});
caso('la barra del inicio responde de borde a borde', async (n) => {
  const r = JSON.parse(await n.v.evalua("JSON.stringify((({x,y,width,height})=>({x,y,width,height}))(document.querySelector('.tor-caja').getBoundingClientRect()))"));
  for (const [x, y] of [[r.width * .5, 2], [r.width * .5, r.height - 2], [r.width * .3, 3], [r.width - 5, r.height / 2]]) { await n.v.evalua('document.activeElement.blur(),1'); await n.v.clic(Math.round(r.x + x), Math.round(r.y + y)); assert.ok(await n.v.evalua('document.activeElement===torEls.busca'), JSON.stringify([x, y])); }
});
caso('la lista de Espacios es la misma, con la VPN marcada', async (n) => {
  await n.v.evalua('els.sbEspacios.click()');
  assert.equal(await n.v.evalua("[...els.espPop.querySelectorAll('.ep-fila')].map(f=>f.querySelector('.ep-n').textContent+(f.classList.contains('activo')?'*':'')).join()"), 'General,Trabajo,VPN*');
});
caso('navegando en ella, ni una conexión fuera de la VPN', async (n) => {
  const b = await conecta((await (await fetch('http://127.0.0.1:' + VPN + '/json/version')).json()).webSocketDebuggerUrl), v = new Set(); let miradas = 0, sigue = true;
  const mira = (async () => { while (sigue) { const pids = (await b.envia('SystemInfo.getProcessInfo')).processInfo.map((p) => p.id); const t = execFileSync('powershell.exe', ['-NoProfile', '-Command', `Get-NetTCPConnection -OwningProcess ${pids.join(',')} -ErrorAction SilentlyContinue | ? { $_.RemoteAddress -notin '127.0.0.1','::1','0.0.0.0','::' } | % { $_.RemoteAddress + ':' + $_.RemotePort }; exit 0`], { windowsHide: true }).toString().trim(); miradas++; if (t) t.split(/\s+/).forEach((x) => v.add(x)); await espera(150); } })();
  for (const u of ['https://check.torproject.org/api/ip', 'https://es.wikipedia.org/wiki/Faro', 'https://www.elpais.com/']) { await n.v.evalua(`createTab(${JSON.stringify(u)}),1`); await espera(400); }
  const w = await conecta((await hasta(async () => (await lista()).find((x) => x.type === 'webview' && /api\/ip/.test(x.url)), 30000)).webSocketDebuggerUrl), r = JSON.parse(await hasta(() => w.evalua('document.body.innerText'), 30000)); await espera(9000);
  sigue = false; await mira; b.cierra(); assert.equal(r.IsTor, true); assert.deepEqual([...v], []); assert.ok(miradas > 6, miradas + ' miradas');
  await n.v.evalua('tabs.filter(t=>t.kind==="web").forEach(t=>closeTab(t.id,true)),1'); return miradas + ' miradas, 0 conexiones';
});
caso('elegir otro espacio vuelve a él, y la VPN sigue viva detrás', async (n) => {
  await n.v.evalua('createTab("https://example.com/"),1'); await hasta(() => n.v.evalua('activeTab().title==="Example Domain"'), 40000);
  await n.v.evalua("els.espPop.classList.contains('hidden')&&els.sbEspacios.click();[...els.espPop.querySelectorAll('.ep-fila')][1].click()"); await vuelta(n);
  await hasta(() => n.ui.evalua("espacioPorId(espacioActivo)?.nombre==='Trabajo'")); await hasta(() => n.v.evalua('document.hidden'));
  assert.equal(await n.v.evalua('tabs.length'), 2);
  await n.ui.evalua("els.menuPop.classList.remove('hidden')"); assert.equal(await n.ui.evalua("document.getElementById('vpn-sub').textContent+'|'+document.getElementById('vpn-sw').getAttribute('aria-checked')+'|'+!!document.querySelector('.vpn-viva')"), 'Encendida, solo en su espacio|true|true');
});
caso('volver a entrar es al momento y con sus pestañas', async (n) => {
  const { ms } = await entra(n); assert.ok(ms < 900, ms + ' ms'); assert.equal(await n.v.evalua('activeTab().title'), 'Example Domain'); return ms + ' ms';
});
caso('Alt+Mayús+N desde la VPN vuelve al espacio en el que se estaba', async (n) => {
  await n.v.evalua("ejecutaComando('new-tor')"); await vuelta(n); assert.equal(await n.ui.evalua('espacioPorId(espacioActivo)?.nombre'), 'Trabajo'); await entra(n);
});
caso('el tema es el mismo en los dos lados', async (n) => {
  const antes = await n.ui.evalua('temaActual()'); await n.v.evalua("aplicaTema('rosa')"); await hasta(() => n.ui.evalua("temaActual()==='rosa' && document.documentElement.classList.contains('rosa')"), 4000);
  await n.v.evalua("ejecutaComando('new-tor')"); await vuelta(n); await n.ui.evalua(`aplicaTema('${antes}')`); await entra(n); await hasta(() => n.v.evalua(`temaActual()==='${antes}'`), 4000);
});
caso('lo que suena en la VPN se calla al irse a otro espacio', async (n) => {
  const hz = 8000, b = Buffer.alloc(44 + hz * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + hz * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(hz, 24); b.writeUInt32LE(hz * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(hz * 2, 40);
  for (let i = 0; i < hz; i++) b.writeInt16LE(Math.round(9000 * Math.sin(i * 2 * Math.PI * 440 / hz)), 44 + i * 2);
  const antes = new Set((await lista()).map((x) => x.id)); await n.v.evalua('createTab("https://example.com/?suena"),1'); const w = await conecta((await hasta(async () => (await lista()).find((x) => x.type === 'webview' && !antes.has(x.id)), 20000)).webSocketDebuggerUrl);
  await hasta(() => w.evalua('document.readyState==="complete" && /suena/.test(location.href)'), 40000);
  await w.envia('Runtime.evaluate', { userGesture: true, awaitPromise: true, expression: `window.a=document.createElement('audio');a.loop=true;a.src='data:audio/wav;base64,${b.toString('base64')}';document.body.append(a);a.play()` });
  await hasta(() => n.v.evalua('activeTab().audible'), 8000); await n.v.evalua("ejecutaComando('new-tor')"); await vuelta(n); await hasta(() => w.evalua('a.paused'), 4000);
  await entra(n); await hasta(() => n.v.evalua('!activeTab().webview.isAudioMuted()'), 4000); await n.v.evalua('closeTab(activeId,true),1');
});
caso('entrar y salir a toda prisa no esconde las dos', async (n) => {
  for (let i = 0; i < 6; i++) { n.ui.evalua("abreVPN(),1"); await espera(15 * i); n.v.evalua("window.navirisApp.tor.vuelve(),1"); await espera(70 - 10 * i); }
  await espera(5000); const [a, b] = [await n.ui.evalua('document.hidden'), await n.v.evalua('document.hidden')]; assert.notEqual(a, b, JSON.stringify([a, b])); if (b) await entra(n);
});
caso('si la de siempre se asoma sola, la VPN se aparta', async (n) => {
  await n.ui.evalua('window.navirisApp.tor.apaga ? 1 : 0'); const p = spawn(EXE, [...PUNTO, MUDO, '--user-data-dir=' + n.perfil], { cwd: R, stdio: 'ignore', env: process.env }); await new Promise((r) => p.once('exit', r)); await espera(400);
  assert.equal(await n.v.evalua('document.hidden'), false, 'abrir Naviris otra vez trae la VPN, que es lo que se estaba viendo'); assert.equal(await n.ui.evalua('document.hidden'), true);
});
caso('«Abrir sin VPN» abre esa web en el Naviris de siempre', async (n) => {
  await n.v.evalua("torCierraPaso(activeTab(),'https://example.com/?fuera')"); assert.match(await n.v.evalua('els.toast.textContent'), /example\.com ha cerrado el paso.*Abrir sin VPN/);
  await n.v.evalua("els.toast.querySelector('button').click()"); await vuelta(n); await hasta(() => n.ui.evalua("tabs.some(t=>/\\?fuera$/.test(t.url))")); assert.equal(await n.v.evalua("tabs.some(t=>/fuera/.test(t.url))"), false); await entra(n);
});
caso('un enlace de otro programa no entra en la VPN', async (n) => {
  const p = spawn(EXE, [...PUNTO, MUDO, '--user-data-dir=' + n.perfil, 'https://example.com/?deotro'], { cwd: R, stdio: 'ignore', env: process.env }); await new Promise((r) => p.once('exit', r));
  await vuelta(n); await hasta(() => n.ui.evalua("tabs.some(t=>/deotro$/.test(t.url))")); assert.equal(await n.v.evalua("tabs.some(t=>/deotro/.test(t.url))"), false); await entra(n);
});
caso('nueva ventana desde la VPN es una normal', async (n) => {
  const cuantas = async () => (await (await fetch('http://127.0.0.1:' + process.env.NAVIRIS_E2E_PUERTO + '/json/list')).json()).filter((x) => x.type === 'page' && /index\.html/.test(x.url)).length, antes = await cuantas();
  await n.v.evalua('window.navirisApp.newWindow()'); await hasta(async () => (await cuantas()) === antes + 1); assert.equal(await n.v.evalua('document.hidden'), false);
});
caso('apagarla desde el menú: vuelve la de siempre y no queda nada en el disco', async (n) => {
  await n.v.evalua("document.getElementById('vpn-sw').click()"); await vuelta(n); await hasta(muerta, 9000);
  await hasta(() => n.ui.evalua('vpnEstado===null')); await hasta(() => !fs.existsSync(path.join(n.perfil, 'tor', 'perfil')), 9000);
  assert.equal(await n.ui.evalua("document.getElementById('vpn-sub').textContent"), 'Navega desde otro país');
});
caso('si la VPN se cae, vuelve la de siempre y lo dice', async (n) => {
  const { v } = await entra(n); n.v = v; const pid = (await conecta((await (await fetch('http://127.0.0.1:' + VPN + '/json/version')).json()).webSocketDebuggerUrl).then((b) => b.envia('SystemInfo.getProcessInfo'))).processInfo.find((p) => p.type === 'browser').id;
  process.kill(pid); await vuelta(n); await hasta(() => n.ui.evalua("/se ha cerrado/.test(els.toast.textContent)")); await hasta(() => !fs.existsSync(path.join(n.perfil, 'tor', 'perfil')), 12000);
});
caso('la X desde la VPN cierra Naviris entero', async (n) => {
  const { v } = await entra(n); n.v = v; const otras = await n.ui.evalua('1'); assert.equal(otras, 1);
  await n.cierraOtras(); await v.evalua('els.winClose ? els.winClose.click() : document.getElementById("win-close").click()').catch(() => {});
  await hasta(muerta, 12000); await hasta(() => fetch('http://127.0.0.1:' + process.env.NAVIRIS_E2E_PUERTO + '/json/version').then(() => false, () => true), 15000); await hasta(() => !fs.existsSync(path.join(n.perfil, 'tor', 'perfil')), 12000).catch(async () => { throw new Error('queda el perfil: ' + fs.readdirSync(path.join(n.perfil, 'tor', 'perfil')).slice(0, 5)); });
});

(async () => {
  await inst.prepara({ base: CASA, descarga: async (u, f, avisa) => { const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); avisa(1); } });
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'naviris-vpn-')), prog = inst.carpetaDe(perfil); fs.mkdirSync(prog, { recursive: true });
  for (const f of ['tor.exe', 'geoip', 'geoip6']) fs.copyFileSync(path.join(inst.carpetaDe(CASA), f), path.join(prog, f));
  const n = await arranca([], [], perfil); n.perfil = perfil;
  n.cierraOtras = async () => { for (const t of (await (await fetch('http://127.0.0.1:' + process.env.NAVIRIS_E2E_PUERTO + '/json/list')).json()).filter((x) => x.type === 'page' && /index\.html/.test(x.url))) { const w = await conecta(t.webSocketDebuggerUrl); if (!(await w.evalua('window.esLaDeLaPrueba===1'))) await w.evalua('window.navirisApp.winClose ? window.navirisApp.winClose() : document.getElementById("win-close").click()').catch(() => {}); } };
  await hasta(() => n.ui.evalua('tabs.length>0')); await espera(600);   // que acabe de arrancar: lee los espacios guardados
  await n.ui.evalua("window.esLaDeLaPrueba=1;creaEspacio('Trabajo');1");
  let mal = 0; const solo = process.argv[2];
  for (const [nombre, f] of casos) {
    if (solo && !nombre.includes(solo) && casos[0][0] !== nombre) continue;
    const t = Date.now();
    try { const x = await f(n); console.log('✔', nombre, x ? '· ' + x : '', `(${((Date.now() - t) / 1000).toFixed(1)} s)`); } catch (e) { mal++; console.log('✖', nombre, '\n   ', String(e.stack || e).split('\n').slice(0, 3).join('\n    ')); }
  }
  console.log(mal ? `FALLO: ${mal} de ${casos.length}` : `bien: ${casos.length} de ${casos.length}`);
  await Promise.race([n.cierra().catch(() => {}), espera(9000)]); fs.rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  process.exit(mal ? 1 : 0);
})().catch((e) => { console.error('FALLO', e.stack); process.exit(1); });
