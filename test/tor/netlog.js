// Lee el registro de red de Chromium: a qué direcciones se ha conectado el proceso y qué nombres ha preguntado.
const fs=require('node:fs');
module.exports=function lee(f){ let t=fs.readFileSync(f,'utf8'); let j; try{ j=JSON.parse(t); }catch{ j=JSON.parse(t.replace(/,\s*$/,'')+']}'); }
 const T=Object.fromEntries(Object.entries(j.constants.logEventTypes).map(([k,v])=>[v,k])); const S=Object.fromEntries(Object.entries(j.constants.logSourceType).map(([k,v])=>[v,k]));
 const tcp=new Map(),udp=new Map(),nombres=new Map(),dns=new Map(),quic=new Set(); const mas=(m,k)=>m.set(k,(m.get(k)||0)+1);
 for(const e of j.events){ const n=T[e.type]||'', p=e.params||{};
  if(/^TCP_CONNECT(_ATTEMPT)?$/.test(n)&&p.address) mas(tcp,p.address); if(n==='TCP_CONNECT'&&Array.isArray(p.address_list)) for(const a of p.address_list) mas(tcp,a);
  if(/^UDP_(CONNECT|BYTES_SENT|LOCAL_ADDRESS|SOCKET_ALIVE)/.test(n)||(/UDP/.test(S[e.source.type]||'')&&p.address)) mas(udp,n+' '+(p.address||''));
  if(/^HOST_RESOLVER_(SYSTEM_TASK|DNS_TASK|MANAGER_JOB|MANAGER_JOB_ATTACH|MANAGER_CREATE_JOB|MDNS_TASK)/.test(n)&&p.host) mas(dns,n.replace('HOST_RESOLVER_','')+' '+p.host);
  if(/^HOST_RESOLVER_MANAGER_REQUEST$/.test(n)&&p.host) mas(nombres,p.host);
  if(/^QUIC_SESSION$/.test(n)&&p.host) quic.add(p.host); }
 return {sucesos:j.events.length,tcp:[...tcp],udp:[...udp],dns:[...dns],nombres:[...nombres],quic:[...quic]}; };
