/* La VPN usada como una persona, contra la red de verdad: lo que encontró la revisión del
   24/12/2026 y no se puede mirar sin abrir la app. Va dentro de npm run test:tor.
     node test/tor/ventana.js          todo
     node test/tor/ventana.js red      solo las que lleven «red» en el nombre
   Las descargas van a una carpeta suya, «enseñar en la carpeta» no abre nada y el portapapeles
   no se toca: es el de quien está usando el equipo. */
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process');
const { arranca, espera, hasta, conecta, CASA, R } = require('./base.js');
const { Tor } = require(R + '/src/tor/proceso.js'), instala = require(R + '/src/tor/instala.js');
const SOLO = process.argv[2] || '', PUERTO = 9461, EMPAQUETADO = !!process.env.NAVIRIS_EXE;
const BAJADAS = path.join(CASA, 'bajadas'), ENSENA = path.join(CASA, 'ensena.txt'), GANCHO = path.join(CASA, 'gancho.js');
fs.mkdirSync(CASA, { recursive: true }); fs.rmSync(BAJADAS, { recursive: true, force: true }); fs.mkdirSync(BAJADAS); fs.writeFileSync(ENSENA, '');
fs.writeFileSync(GANCHO, `const { app, shell } = require('electron'); app.whenReady().then(() => app.setPath('downloads', ${JSON.stringify(BAJADAS)})); shell.showItemInFolder = (p) => require('node:fs').appendFileSync(${JSON.stringify(ENSENA)}, p + '\\n');`);
const j = JSON.stringify, res = []; let n;
const ui = (x) => n.ui.evalua(x);
const caso = async (nombre, fn, { empaquetado = true } = {}) => { if (SOLO && !nombre.includes(SOLO)) return; if (EMPAQUETADO && !empaquetado) return; const t = Date.now(); try { const d = await fn(); res.push(true); console.log('✔', nombre, d ? '· ' + d : '', `(${((Date.now() - t) / 1000).toFixed(1)} s)`); } catch (e) { res.push(false); console.log('✖', nombre, '·', e.message); } };
const si = (v, m) => { if (!v) throw new Error(m); };
const abre = async (u) => { const w = await n.abre(u); await hasta(() => w.evalua('document.readyState==="complete"&&location.protocol==="https:"'), 45000); return w; };
const activa = () => ui('(()=>{const t=activeTab();return{titulo:t.title,url:t.url,fallo:!!t.fallo,tipo:t.kind}})()');
const pestanas = () => ui('tabs.length');

(async () => {
  n = await arranca({ puerto: PUERTO, nombre: 'ventana', gancho: GANCHO });
  await hasta(() => ui('torEstado.estado==="listo"&&torPaises.length>0'), 60000);

  await caso('ninguna web ve que esto es Naviris', async () => {
    const w = await abre('https://example.com/');
    const r = await w.evalua(`JSON.stringify({esquemas:['naviris','naviris-addon','naviris-sustituto','inventado'].map(x=>new URL(x+'://a/').origin),permisos:String(navigator.permissions.query),ua:navigator.userAgent+JSON.stringify(navigator.userAgentData.brands),suyo:Object.keys(window).filter(k=>/^navi(?!gat)|electron|^tor[A-Z]/i.test(k)&&!/navigator|navigation/i.test(k)),conexion:'connection' in navigator})`);
    const x = JSON.parse(r); si(x.esquemas.every((o) => o === 'null'), 'un esquema con nombre: ' + x.esquemas); si(/\[native code\]/.test(x.permisos), 'permissions.query enseña código'); si(!/naviris|electron/i.test(x.ua), x.ua); si(!x.suyo.length, 'en window: ' + x.suyo); si(x.conexion, 'falta connection, que un Chrome tiene');
  });

  await caso('el candado cuenta y borra las cookies de esta pestaña', async () => {
    const w = await abre('https://es.wikipedia.org/wiki/Teide'); await w.evalua('document.cookie="mia=1; path=/; max-age=999";localStorage.setItem("mia","1")');
    await ui('stp.lock.click()'); const t = await hasta(async () => { const x = await ui('stp.cookieN.textContent'); return /\d/.test(x) && x; }); si(!/^0 /.test(t), t);
    await ui('stp.clear.click()'); await hasta(async () => !/mia=1/.test(await w.evalua('document.cookie+(localStorage.getItem("mia")||"")')), 12000); return t;
  });

  await caso('el distintivo enseña el país de la pestaña que se ve', async () => {
    for (let i = 0; i < 4; i++) await abre('https://example.com/?' + i);
    const ids = await ui('tabs.filter(t=>t.kind==="web").map(t=>t.id)'), vistos = [];
    for (const id of ids) { await ui(`activateTab(${id})`); await espera(700); const [pone, es] = await ui(`(async()=>{const t=activeTab(),s=await window.navirisApp.tor.salida(t.particionTor,t.url);return[els.privateBadge.textContent.trim(),s&&s.pais?torPais(s.pais):null]})()`); if (es) { si(pone.endsWith(es), `pone «${pone}» y sale por ${es}`); vistos.push(es); } }
    si(vistos.length > 2, 'no se supo por dónde salían'); return vistos.join(', ');
  });

  await caso('archivos y mailto: se dice, sin dejar una pestaña colgada', async () => {
    const antes = await pestanas();
    for (const u of ['file:///C:/Windows/win.ini', 'mailto:a@example.com']) { await ui(`navigateActive(${j(u)})`); await espera(400); si(/VPN/.test(await ui('els.toast.textContent')), 'no avisa con ' + u); si(!/Cargando/.test((await activa()).titulo), 'pestaña colgada con ' + u); }
    await ui('void createTab("file:///C:/Windows/win.ini")'); si((await activa()).tipo === 'hub', 'abrió el archivo'); await ui('closeTab(activeId)'); si(await pestanas() === antes, 'quedaron pestañas');
  });

  await caso('lo que se baja sale en Descargas y se enseña en su carpeta', async () => {
    const w = await abre('https://example.com/');
    for (const [f, t] of [['nota.txt', 'text/plain'], ['cosa.zip', 'application/zip']]) { await w.evalua(`(()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['hola'],{type:'${t}'}));a.download='${f}';a.textContent='bajar';a.style.cssText='position:fixed;inset:0;font-size:90px;background:#fff;z-index:9';document.body.append(a)})()`); for (const type of ['mousePressed', 'mouseReleased']) await w.envia('Input.dispatchMouseEvent', { type, x: 120, y: 120, button: 'left', clickCount: 1 }); await hasta(() => ui(`[...dlMeta.values()].some(m=>m.name===${j(f)}&&m.state==='completed')`), 15000); await espera(1200); }
    const antes = await pestanas(), l = await ui('window.navirisApp.listDownloadFiles().then(l=>l.map(x=>x.name).sort().join())'); si(l === 'cosa.zip,nota.txt', 'la página de descargas dice: ' + (l || 'nada'));
    await ui('(async()=>{for(const m of [...dlMeta.values()])await openDownloadInBrowser(m.id);window.navirisApp.openDownloadsFolder&&window.navirisApp.openDownloadsFolder()})()'); await espera(500);
    si(await pestanas() === antes, 'abrió una pestaña'); const e = fs.readFileSync(ENSENA, 'utf8'); si(/nota\.txt/.test(e) && /cosa\.zip/.test(e), 'no los enseña en su carpeta');
  }, { empaquetado: false });

  await caso('la paleta y los atajos solo ofrecen lo que ahí existe', async () => {
    const t = await ui('accionesPaleta().map(a=>a.titulo)'), mal = t.filter((x) => /privada|marcador|historial|contraseñ|rat tool|addon|permisos|centro de rend|agente|gpu|actualizaciones auto|segura primero|aparatos/i.test(x)); si(!mal.length, 'ofrece: ' + mal.join(', '));
    await ui('ejecutaComando("history"),ejecutaComando("bookmark")'); si(await ui('els.historyPanel.classList.contains("hidden")&&els.bmPop.classList.contains("hidden")'), 'Ctrl+H o Ctrl+D abren algo');
  });

  await caso('el Modo agente no se puede encender', async () => {
    const s = await ui('window.navirisApp.setSettings({agentMode:true,hardwareAcceleration:false,updatesAuto:true}).then(s=>[s.agentMode,s.updatesAuto])'); si(!s[0] && !s[1], j(s));
    await ui('window.navirisApp.restart&&window.navirisApp.restart()'); await espera(1500); si(await ui('1') === 1, 'se reinició');
  });

  await caso('nada en el disco dice qué se visitó', async () => {
    await abre('https://es.wikipedia.org/wiki/Teide');
    await ui('(async()=>{await alternaNoDormir(activeTab());await window.navirisApp.adblockWhitelist("add","es.wikipedia.org");window.navirisApp.permitirEmergentes("https://es.wikipedia.org",0);store.set("naviris.nota","wikipedia Teide")})()'); await espera(2500);
    const mal = []; const mira = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { if (!/^programa-/.test(e.name)) mira(f); continue; } let b; try { b = fs.readFileSync(f); } catch { continue; } for (const q of ['wikipedia', 'Teide']) if (b.includes(q) || b.includes(Buffer.from(q, 'utf16le'))) mal.push(path.relative(n.base, f) + ' (' + q + ')'); } };
    mira(path.join(n.base, 'tor')); si(!mal.length, mal.join(', '));
  });

  await caso('si se cae el servicio de red, todo sigue por Tor', async () => {
    const w = await abre('https://check.torproject.org/api/ip'), hijo = Number(execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ParentProcessId=${n.hijo.pid}" | Where-Object { $_.CommandLine -match 'network.mojom.NetworkService' }).ProcessId`]).toString().trim()); si(hijo, 'no encuentro el proceso');
    process.kill(hijo); await espera(3500); await w.evalua('location.reload()').catch(() => {}); await hasta(() => w.evalua('/"IsTor":true/.test(document.body.innerText)'), 40000);
    for (let i = 0; i < 2; i++) { const x = await n.abre('https://check.torproject.org/api/ip?' + i); await hasta(() => x.evalua('/"IsTor":true/.test(document.body.innerText)'), 40000); }
  });

  await caso('dos países seguidos: se queda el último, y es el que dice', async () => {
    await ui('Promise.all([window.navirisApp.tor.ponPais("nl"),window.navirisApp.tor.ponPais("de")])'); const e = await ui('window.navirisApp.tor.estado()'); si(e.pais === 'de' && e.comprobado, j(e));
    const ven = await Promise.all([0, 1, 2].map(async (i) => { await espera(i * 700); const w = await n.abre('https://ifconfig.co/country-iso?' + i); return hasta(async () => (/^\s*([A-Z]{2})\s*$/.exec(await w.evalua('document.body.innerText')) || [])[1], 40000); })); si(ven.every((x) => x === 'DE'), 'se ve desde ' + ven); await ui('torElige("")'); await hasta(() => ui('!torCambiando&&!torEstado.pais'), 30000); return ven.join(' ');
  });

  await caso('sin internet lo dice, y al volver la página se abre sola', async () => {
    await n.ui.envia('Network.enable'); const pon = (offline) => n.ui.envia('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await pon(true); await hasta(() => ui('navigator.onLine===false')); await espera(300); si(/internet/i.test(await ui('torEls.titulo.textContent')), await ui('torEls.titulo.textContent')); await pon(false); await hasta(() => ui('navigator.onLine===true')); await espera(300); si(!/internet/i.test(await ui('torEls.titulo.textContent')), 'sigue diciendo que no hay');
  });

  await caso('con Tor parado, un solo «Reintentar» lo levanta y abre la página', async () => {
    await abre('https://example.com/?parado');
    const mata = () => { try { const p = execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "Name='tor.exe' AND ParentProcessId=${n.hijo.pid}").ProcessId`]).toString().trim(); if (p) process.kill(Number(p)); } catch { /* ya no está */ } };
    for (let i = 0; i < 12 && await ui('torEstado.estado') !== 'error'; i++) { mata(); await espera(900); } await espera(1500); si(await ui('torEstado.estado') === 'error', 'no quedó parado: ' + await ui('torEstado.estado'));
    await ui('recargaWv(activeTab().webview)'); await hasta(() => ui('!!activeTab().fallo'), 45000); const t = await ui('document.getElementById("fallo-tit").textContent'); await ui('document.getElementById("fallo-reintentar").click()');
    await hasta(() => ui('torEstado.estado==="listo"&&!activeTab().fallo&&/Example/.test(activeTab().title)'), 60000); return '«' + t + '»';
  });

  await caso('cada traducción sale por otro camino', async () => {
    const ips = []; for (const t of ['buenos días', 'hasta luego', 'muchas gracias']) { const r = await ui(`window.navirisApp.traducir(${j(t)},'en')`); si(r.ok, 'no tradujo «' + t + '»'); const s = await ui('window.navirisApp.tor.salida("tor-traductor0000000","https://translate.googleapis.com/")'); ips.push(s && s.ip); } si(new Set(ips).size > 1, 'siempre la misma IP'); return new Set(ips).size + ' IP distintas en 3';
  });

  await caso('cerrar con una descarga a medias no deja un archivo cortado', async () => {
    const w = await abre('https://example.com/'); fs.rmSync(BAJADAS, { recursive: true, force: true }); fs.mkdirSync(BAJADAS);
    await w.evalua('void(location.href="https://dist.torproject.org/torbrowser/16.0.4/tor-expert-bundle-windows-x86_64-16.0.4.tar.gz")'); await hasta(() => ui('[...dlMeta.values()].some(m=>m.state==="progressing"&&m.received>200000)'), 40000);
    const t = Date.now(); await n.cierra(); await espera(1500); const l = fs.readdirSync(BAJADAS); si(!l.length, 'quedó ' + l); return 'cerró en ' + ((Date.now() - t - 1500) / 1000).toFixed(1) + ' s';
  }, { empaquetado: false });

  if (n.hijo.exitCode === null) await n.cierra();
  await caso('Tor arranca con un usuario de Windows en ruso o japonés', async () => {
    const base = path.join(CASA, 'Дмитрий 田中'), prog = path.join(base, 'tor', 'programa'); fs.rmSync(base, { recursive: true, force: true }); fs.mkdirSync(prog, { recursive: true }); for (const f of ['tor.exe', 'geoip', 'geoip6']) fs.copyFileSync(path.join(instala.carpetaDe(CASA), f), path.join(prog, f));
    const t = new Tor({ programa: prog, datos: path.join(base, 'tor', 'datos') }); try { await t.arranca(); si((await t.paises()).length > 20, 'sin países'); } finally { await t.para(); } si(fs.existsSync(path.join(base, 'tor', 'datos', 'state')), 'los datos no están en su sitio'); fs.rmSync(base, { recursive: true, force: true });
  });

  const mal = res.filter((x) => !x).length; console.log(mal ? `✖ ${mal} de ${res.length} fallan` : `✔ Las ${res.length} bien`); process.exit(mal ? 1 : 0);
})().catch(async (e) => { console.error('FALLO ventana', e.stack); try { await n.cierra(); } catch { /* nada */ } process.exit(1); });
