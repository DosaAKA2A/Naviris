/* ¿Se escapa algo de la ventana con Tor? Abre una página trampa con todas las formas
   conocidas de saltarse un proxy (trampa.js) y lo mira desde tres sitios a la vez: el
   registro de red de Chromium, las conexiones de Windows y un servicio externo (bash.ws)
   que dice quién preguntó por cada nombre. OBLIGATORIA antes de publicar:
     npm run test:tor              la ventana con Tor: no puede salir nada
     node test/tor/fugas.js normal el Naviris de siempre: tiene que salir todo (así se
                                   sabe que la trampa caza)
   Necesita internet. Sale con 1 si hay una sola fuga. */
'use strict';
const {arranca,espera,hasta,conecta,R,CASA}=require('./base.js'); const {VIAS,pagina,SW}=require('./trampa.js'); const lee=require('./netlog.js');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{spawn}=require('node:child_process');
const MODO=process.argv[2]||'tor', PUERTO=MODO==='tor'?9451:9452;
const id=async()=>{ for(let i=0;i<4;i++){ try{ const t=(await (await fetch('https://bash.ws/id',{signal:AbortSignal.timeout(8000)})).text()).trim(); if(/^[0-9a-f]{8,}$/i.test(t)) return t; }catch{} } throw new Error('sin id de bash.ws'); };
const quien=async i=>{ for(let k=0;k<3;k++) try{ return (await (await fetch('https://bash.ws/dnsleak/test/'+i+'?json',{signal:AbortSignal.timeout(8000)})).json().then(x=>Array.isArray(x)?x:[])).filter(x=>x.type==='dns').map(x=>(x.country_name||x.country)+' '+(x.asn||'').replace(/^AS\d+ /,'').slice(0,22)); }catch{} return ['(el servicio no contestó)']; };
fs.mkdirSync(CASA,{recursive:true});
(async()=>{
  const operador=((await (await fetch('https://ipinfo.io/json',{signal:AbortSignal.timeout(8000)})).json().catch(()=>({}))).org||'').replace(/^AS\d+ /,'').split(' ')[0];   // quién es el operador de aquí: no puede salir
  const ids=Object.fromEntries(await Promise.all(VIAS.map(async v=>[v,await id()])));
  const casa=[]; const srv=http.createServer((q,r)=>{casa.push(q.url);r.setHeader('Access-Control-Allow-Origin','*');r.end('casa');}); srv.on('upgrade',(q,s)=>{casa.push('ws '+q.url);s.destroy();}); await new Promise(r=>srv.listen(0,'0.0.0.0',r)).catch(()=>{}); const pc=srv.address().port;
  const net=path.join(CASA,'red-'+MODO+'.json'); fs.rmSync(net,{force:true}); const extra=['--log-net-log='+net,'--net-log-capture-mode=Default'];
  let n; if(MODO==='tor') n=await arranca({puerto:PUERTO,nombre:'fugas',extra});
  else { process.env.NAVIRIS_E2E_PUERTO=String(PUERTO); const h=require('../e2e/naviris.js'); const a=await h.arranca(extra); const lista=async()=>(await fetch('http://127.0.0.1:'+PUERTO+'/json/list')).json(); n={ui:a.ui,lista,hijo:null,cierra:async()=>{await a.cierra();return true;}}; }
  const pidDe=await (async()=>{ const o=await new Promise(r=>{ const p=spawn('powershell.exe',['-NoProfile','-Command',`(Get-NetTCPConnection -LocalPort ${PUERTO} -State Listen).OwningProcess`]); let s=''; p.stdout.on('data',d=>s+=d); p.once('exit',()=>r(s)); }); return Number(o.trim().split(/\s+/)[0]); })();
  const fin=path.join(CASA,'fin-'+MODO), vis=path.join(CASA,'vigila-'+MODO+'.json'); fs.rmSync(fin,{force:true}); fs.rmSync(vis,{force:true});
  const vig=spawn('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'vigila.ps1'),'-raiz',String(pidDe),'-sale',vis,'-para',fin],{windowsHide:true,stdio:'ignore'}); const vigFin=new Promise(r=>vig.once('exit',r)); await espera(1500);
  // La pestaña trampa, servida desde el propio navegador (sin red) como si fuera una web https
  const antes=new Set((await n.lista()).map(x=>x.id)); await n.ui.evalua('void createTab("about:blank")'); const wt=await hasta(async()=>(await n.lista()).find(x=>x.type==='webview'&&!antes.has(x.id)),30000); const w=await conecta(wt.webSocketDebuggerUrl);
  const sirve=async(s)=>{ await s.envia('Fetch.enable',{patterns:[{urlPattern:'https://pagina-trampa.example/*'},{urlPattern:'https://marco-trampa.example/*'}]}); s.en(m=>{ if(m.method!=='Fetch.requestPaused') return; const u=m.params.request.url; const [c,t]=/sw\.js/.test(u)?[SW,'text/javascript']:[pagina(ids,pc,/marco-/.test(u)),'text/html; charset=utf-8']; s.envia('Fetch.fulfillRequest',{requestId:m.params.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:t}],body:Buffer.from(c).toString('base64')}).catch(()=>{}); }); };
  await sirve(w); w.en(async m=>{ if(m.method==='Target.attachedToTarget'){} }); await w.envia('Page.enable'); await w.envia('Page.navigate',{url:'https://pagina-trampa.example/'}); await espera(14000);
  const res=await w.evalua('JSON.stringify(window.res||{})').catch(e=>'{"fallo":"'+e.message+'"}');
  // Emergente, enlace señalado con el ratón y traductor
  await w.evalua(`(()=>{const b=document.createElement('button');b.id='abre';b.style.cssText='position:fixed;left:0;top:0;width:300px;height:200px;z-index:99999';b.onclick=()=>window.open('https://1.${ids['emergente']}.bash.ws/','v','width=300,height=300');document.body.append(b)})()`); for(const type of ['mouseMoved','mousePressed','mouseReleased']) await w.envia('Input.dispatchMouseEvent',{type,x:100,y:100,button:'left',clickCount:1}); await espera(2500);
  await n.ui.evalua(`burbujaEnlace&&burbujaEnlace(activeTab(),'https://bit.ly/3xyzabc'),0`).catch(()=>{});
  const trad=await n.ui.evalua(`window.navirisApp.traducir('buenos días','en').then(r=>JSON.stringify(r).slice(0,90),e=>'error '+e.message)`).catch(e=>e.message);
  // Lo que Naviris hace por su cuenta, llamado a propósito
  const suyo=await n.ui.evalua(`(async()=>{const a=window.navirisApp,o={};const p=async(k,f)=>{try{const r=await Promise.race([Promise.resolve(f()),new Promise(r=>setTimeout(()=>r('(sin respuesta)'),4000))]);o[k]=JSON.stringify(r===undefined?null:r).slice(0,60)}catch(e){o[k]='cerrado: '+String(e.message).slice(0,50)}};
    await Promise.all([p('icono',()=>a.fetchFavicon('https://1.${ids['favicon-http']}.bash.ws/','https://2.${ids['favicon-http']}.bash.ws/f.png','')),p('tiempo',()=>fetch('https://api.open-meteo.com/v1/forecast?latitude=1&longitude=1').then(r=>r.status)),p('ip',()=>fetch('https://ipapi.co/json/').then(r=>r.status)),p('enlace',()=>a.enlaceDestino('https://bit.ly/3xyzabc')),p('lens',()=>a.lensImagen({src:'https://1.${ids['favicon-http']}.bash.ws/l.png'}))]);return JSON.stringify(o)})()`).catch(e=>e.message);
  // Google va por servidores elegidos (src/tor/google.js): lo que salga por ahí también se mira
  let google='';
  if(MODO==='tor'){ const g=[]; for(const q of ['pan','sal','uva']) g.push(await n.abre('https://www.google.com/search?q='+q)); await espera(9000); google=(await Promise.all(g.map(x=>x.evalua(`document.querySelectorAll('#rso h3,#search h3').length>2?'resultados':/sorry/.test(location.href)?'captcha':'nada'`).catch(()=>'nada')))).join(', '); }
  else await espera(4000);
  fs.writeFileSync(fin,''); await Promise.race([vigFin,espera(8000)]); const cerro=await n.cierra(); srv.close(); await espera(700);
  const envio=(()=>{const t=fs.readFileSync(net,'utf8');let j;try{j=JSON.parse(t)}catch{j=JSON.parse(t.replace(/,\s*$/,'')+']}')}const k=j.constants.logEventTypes.UDP_BYTES_SENT;return new Set(j.events.filter(e=>e.type===k).map(e=>e.source.id)).size;})(); const r=lee(net), v=(()=>{try{return JSON.parse(fs.readFileSync(vis,'utf8').replace(/^\ufeff/,''))}catch(e){return{error:e.message}}})();
  const preg=await Promise.all(VIAS.map(async x=>[x,await quien(ids[x])]));
  console.log('########',MODO==='tor'?'VENTANA CON TOR':'NAVIRIS NORMAL (control: aquí TIENE que salir todo)');
  console.log('· Quién preguntó por cada nombre (servicio externo):'); for(const [x,q] of preg) console.log('   ',x.padEnd(15),q.length?[...new Set(q)].slice(0,3).join(' | '):'nadie');
  const fuera=r.tcp.filter(([a])=>!/^127\.0\.0\.1:|^\[::1\]:/.test(a)); console.log('· Registro de red:',r.sucesos,'sucesos. Conexiones directas fuera:',fuera.length,fuera.slice(0,6).map(x=>x[0]).join(' '),'| nombres resueltos aquí:',r.dns.length,r.dns.slice(0,5).map(x=>x[0]).join(' ; '),'| sockets UDP que ENVIARON algo:',envio,'| QUIC:',r.quic.length);
  console.log('· Windows:',v.miradas,'miradas,',Object.keys(v.vistos||{}).length,'conexiones o UDP fuera:',Object.keys(v.vistos||{}).slice(0,8).join(' ; ')||'ninguna',v.error||'');
  console.log('· Servidor de casa tocado:',casa.length,[...new Set(casa)].slice(0,6).join(' ')||'nunca'); console.log('· En la página:',res); console.log('· Traductor:',trad); console.log('· Por su cuenta:',suyo); if(google) console.log('· Google:',google); console.log('· Cierra bien:',cerro);
  const suyas=preg.filter(([,q])=>operador&&q.some(y=>y.includes(operador))).map(([x])=>x); console.log('· Vías en las que aparece el operador de aquí:',suyas.join(' ')||'ninguna');
  const tcpFuera=Object.keys(v.vistos||{}).filter(k=>k.startsWith('TCP')); const contestaron=preg.filter(([,q])=>q.length&&!/no contestó/.test(q[0])).length;
  const mal=[fuera.length&&'conexiones directas',r.dns.length&&'nombres resueltos aquí',envio&&'UDP enviado',r.quic.length&&'QUIC',casa.length&&'red de casa',suyas.length&&'el operador ve nombres',tcpFuera.length&&'conexiones de Windows',v.error&&'sin vigilancia de Windows',contestaron<8&&'el servicio externo no contesta: no vale como prueba',!operador&&'no se sabe el operador: no vale como prueba',!cerro&&'no cierra'].filter(Boolean);
  if(MODO==='tor'){ console.log(mal.length?'✖ FUGA O PRUEBA NO VÁLIDA: '+mal.join(', '):'✔ No se escapa nada'); process.exit(mal.length?1:0); } process.exit(0);
})().catch(e=>{console.error('FALLO',MODO,e.stack);process.exit(1)});
