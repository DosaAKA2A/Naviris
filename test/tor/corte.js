// Tor se cae a mitad de una navegación: nada puede salir directo, y al volver sigue por Tor.
'use strict';
const {arranca,espera,hasta,CASA}=require('./base.js'); const lee=require('./netlog.js'); const fs=require('node:fs'); const {execFileSync}=require('node:child_process');
(async()=>{ const net=CASA+'/red-corte.json'; fs.rmSync(net,{force:true}); const n=await arranca({puerto:9471,nombre:'corte',extra:['--log-net-log='+net]});
 const w=await n.abre('https://check.torproject.org/api/ip'); await hasta(()=>w.evalua('document.body&&/IsTor/.test(document.body.innerText)'),40000); console.log('antes   :',await w.evalua('document.body.innerText'));
 await w.evalua(`window.bien=0,window.mal=0,window.ips=[],window.t=setInterval(()=>fetch('/api/ip?'+Math.random(),{cache:'no-store'}).then(r=>r.json()).then(j=>{bien++;ips.push(j.IsTor)},()=>mal++),150),0`); await espera(2000); const a=await w.evalua('JSON.stringify([bien,mal])');
 const pid=execFileSync('powershell.exe',['-NoProfile','-Command',`(Get-CimInstance Win32_Process -Filter "Name='tor.exe'" | Where-Object { $_.CommandLine -match 'naviris-tor-prueba.corte' }).ProcessId`]).toString().trim(); process.kill(Number(pid)); const t0=Date.now();
 const est=[]; for(let i=0;i<14;i++){ est.push(await n.ui.evalua('torEstado.estado')); await espera(120);} console.log('a los 2 s de peticiones',a,'| mato Tor (proceso',pid+') | estados:',[...new Set(est)].join(' → '));
 await hasta(()=>n.ui.evalua('torEstado.estado==="listo"'),30000); console.log('Tor vuelve solo a los',((Date.now()-t0)/1000).toFixed(1),'s'); await espera(3500);
 const f=JSON.parse(await w.evalua('clearInterval(t),JSON.stringify([bien,mal,ips.length>0&&ips.every(x=>x===true),ips.length])')); console.log('peticiones: bien',f[0],'| cortadas',f[1],'| TODAS las que llegaron iban por Tor:',f[2],'('+f[3]+')');
 await n.cierra(); const r=lee(net); const n1=r.tcp.filter(([x])=>!/^127\.0\.0\.1:/.test(x)).length; console.log('conexiones directas fuera:',n1,'| nombres resueltos aquí:',r.dns.length); const ok=!n1&&!r.dns.length&&f[2]&&f[1]>0; console.log(ok?'✔ Al caer Tor no sale nada':'✖ FALLO'); process.exit(ok?0:1);
})().catch(e=>{console.error('FALLO corte',e.message);process.exit(1)});
