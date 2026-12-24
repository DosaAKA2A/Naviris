/* Lo común de las pruebas de la ventana con Tor contra la red de verdad (npm run test:tor).
   Arranca el Naviris aparte en una carpeta temporal, oculto y mudo, y habla con él por CDP.
   El programa de Tor se baja una vez, comprobado, a la carpeta temporal del sistema. */
'use strict';
require('../e2e/callado.js');
const path=require('node:path'),fs=require('node:fs'),cp=require('node:child_process');
// La salida del Naviris aparte, a un archivo por prueba
let REG=null; { const o=cp.spawn; cp.spawn=(f,a,op)=>{ if(REG&&op&&op.stdio==='ignore'&&op.detached){ const fd=fs.openSync(REG,'w'); op={...op,stdio:['ignore',fd,fd]}; } return o(f,a,op); }; }
const os = require('node:os');
const R = path.join(__dirname, '..', '..');
const CASA = path.join(os.tmpdir(), 'naviris-tor-prueba');
const inst=require(R+'/src/tor/instala.js'), lanza=require(R+'/src/tor/lanza.js');
const espera=ms=>new Promise(r=>setTimeout(r,ms));
async function hasta(f,ms=20000,cada=150){const t=Date.now();let u;while(Date.now()-t<ms){try{u=await f();if(u)return u;}catch(e){u=e;}await espera(cada);}throw new Error('no llegó: '+(u&&u.message||u)+' '+String(f).slice(0,90));}
async function conecta(url){const ws=new WebSocket(url);await new Promise((b,m)=>{ws.onopen=b;ws.onerror=()=>m(new Error('ws'));});let id=0;const p=new Map(),oy=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&p.has(m.id)){const q=p.get(m.id);p.delete(m.id);m.error?q[1](new Error(m.error.message)):q[0](m.result);}else for(const o of oy)o(m);};
  const envia=(method,params={})=>new Promise((b,m)=>{const i=++id;p.set(i,[b,m]);ws.send(JSON.stringify({id:i,method,params}));});
  const evalua=async x=>{const r=await envia('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};return{envia,evalua,en:f=>oy.push(f),cierra:()=>ws.close()};}
const baja = async (u, f, avisa) => { const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); avisa(1); };
// `gancho`: un archivo que Electron carga antes que Naviris (-r); en el empaquetado no se puede.
async function arranca({puerto=9441,nombre='uno',extra=[],ajustes={},gancho=null}={}){
  const base=path.join(CASA,nombre); await inst.prepara({base:CASA,descarga:baja});
  const prog = inst.carpetaDe(base); fs.mkdirSync(prog, { recursive: true }); for (const f of ['tor.exe', 'geoip', 'geoip6']) if (!fs.existsSync(path.join(prog, f))) fs.copyFileSync(path.join(inst.carpetaDe(CASA), f), path.join(prog, f));
  REG=path.join(CASA,'registro-'+puerto+'.txt'); const t0=Date.now(); const exe=process.env.NAVIRIS_EXE;   // para probar el empaquetado: NAVIRIS_EXE=…/win-unpacked/Naviris.exe npm run test:tor
  const electron=exe||require(R+'/node_modules/electron');
  const hijo=await lanza.abre({base,ajustes,tema:'mono',version:'3.0.2-dev.9',ajustesArchivo:'naviris-settings.json',ejecutable:electron,delante:exe?[]:[...(gancho?['-r',gancho]:[]),R],detras:['--remote-debugging-port='+puerto,'--mute-audio',...extra],descarga:baja,entorno:{...process.env,NAVIRIS_SEGUNDO_PLANO:'1'}});
  const lista=async()=>(await fetch('http://127.0.0.1:'+puerto+'/json/list')).json();
  const t=await hasta(async()=>(await lista()).find(x=>x.type==='page'&&/index\.html/.test(x.url)),30000); const ui=await conecta(t.webSocketDebuggerUrl); await hasta(()=>ui.evalua('typeof createTab==="function"&&typeof IS_TOR!=="undefined"&&IS_TOR&&tabs.length>0'));
  const interfaz=Date.now()-t0;
  const abre=async url=>{const antes=new Set((await lista()).map(x=>x.id));await ui.evalua('void createTab('+JSON.stringify(url)+')');const w=await hasta(async()=>(await lista()).find(x=>x.type==='webview'&&!antes.has(x.id)),12000).catch(async e=>{ console.log('ESTADO:',await ui.evalua('JSON.stringify({libre:torLibre,estado:torEstado,tabs:tabs.map(t=>[t.kind,t.url.slice(0,40),t.particionTor||null,!!t.webview,t.torPendiente||null]),toast:els.toast.textContent})').catch(x=>x.message)); console.log('REGISTRO:',fs.readFileSync(REG,'utf8').split('\n').filter(l=>/Naviris|rror/.test(l)).slice(-12).join('\n')); throw e; });return conecta(w.webSocketDebuggerUrl);};
  const cierra=async()=>{try{const v=await(await fetch('http://127.0.0.1:'+puerto+'/json/version')).json();const b=await conecta(v.webSocketDebuggerUrl);b.envia('Browser.close').catch(()=>{});}catch{}await Promise.race([new Promise(r=>hijo.once('exit',r)),espera(9000)]);const vivo=hijo.exitCode===null;if(vivo)hijo.kill();await espera(900);return !vivo;};
  process.on('exit',()=>{ if(hijo.exitCode===null) try{ process.kill(hijo.pid); }catch{} });   // si la prueba falla, no queda nada abierto
  return {ui,abre,lista,cierra,hijo,base,interfaz,t0};
}
module.exports={arranca,espera,hasta,conecta,R,CASA};
