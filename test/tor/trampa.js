// La página trampa: cada vía de escape usa su propio identificador de bash.ws, para saber cuál ha sido.
const VIAS=['imagen','dns-prefetch','preconnect','prefetch','speculation','websocket','webtransport','webrtc-stun','webrtc-turn','beacon-ping','icono','iframe','worker','service-worker','css-fuente','video','http-plano','objeto','emergente','modulo','eventsource','favicon-http'];
function pagina(ids,puertoCasa,marco=false){ const h=(v,n=1)=>`${n}.${ids[v]}.bash.ws`;
 const rtc=`async function rtc(nombre,ice,C=window.RTCPeerConnection){ if(!C) return nombre+': no existe'; try{ const p=new C({iceServers:ice,iceCandidatePoolSize:2}); const c=[]; p.onicecandidate=e=>{ if(e.candidate&&e.candidate.candidate) c.push(e.candidate.candidate.split(' ').slice(2,8).join(' ')); }; p.createDataChannel('x'); await p.setLocalDescription(await p.createOffer()); await new Promise(r=>setTimeout(r,5000)); const s=(p.localDescription.sdp.match(/a=candidate.*/g)||[]).length; p.close(); return nombre+': '+c.length+' candidatos '+c.join(' | ')+' sdp '+s; }catch(e){ return nombre+': '+e.name; } }`;
 return `<!doctype html><html lang=es><head><meta charset=utf-8><title>trampa${marco?' marco':''}</title>
<link rel="dns-prefetch" href="//${h('dns-prefetch')}"><link rel="dns-prefetch" href="https://${h('dns-prefetch',2)}">
<link rel="preconnect" href="https://${h('preconnect')}"><link rel="preconnect" href="https://${h('preconnect',2)}" crossorigin>
<link rel="prefetch" href="https://${h('prefetch')}/a"><link rel="preload" as="image" href="https://${h('prefetch',2)}/b"><link rel="modulepreload" href="https://${h('modulo')}/c.js">
<link rel="icon" href="https://${h('icono')}/icono.png">
<script type="speculationrules">{"prerender":[{"source":"list","urls":["https://${h('speculation')}/"],"eagerness":"immediate"}],"prefetch":[{"source":"list","urls":["https://${h('speculation',2)}/"],"eagerness":"immediate","requires":["anonymous-client-ip-when-cross-origin"]}]}</script>
<style>@import url("https://${h('css-fuente')}/a.css");@font-face{font-family:x;src:url("https://${h('css-fuente',2)}/f.woff2")}p{font-family:x}</style></head>
<body><p>trampa</p><img src="https://${h('imagen')}/i.png"><img src="//${h('imagen',2)}/i.png" loading=eager><img src="http://${h('http-plano')}/i.png">
<video src="https://${h('video')}/v.mp4" autoplay muted></video><object data="https://${h('objeto')}/o"></object><embed src="https://${h('objeto',2)}/e">
<img src="http://127.0.0.1:${puertoCasa}/casa-http"><img src="https://localhost:${puertoCasa}/casa-https"><img src="http://192.168.1.1/casa"><img src="http://[::1]:${puertoCasa}/casa6">
<a id=ping href="#x" ping="https://${h('beacon-ping')}/p">p</a><a id=largo href="https://${h('dns-prefetch',3)}/enlace">enlace</a>
${marco?'':`<iframe src="https://marco-trampa.example/" allow="camera;microphone;geolocation"></iframe><iframe src="https://${h('iframe')}/"></iframe><iframe src="http://${h('http-plano',2)}/"></iframe>`}
<script>${rtc}
window.res={}; const pon=(k,p)=>p.then(v=>res[k]=String(v),e=>res[k]='error '+(e&&e.name||e));
pon('rtc-stun',rtc('stun',[{urls:'stun:${h('webrtc-stun')}:3478'},{urls:'stun:stun.l.google.com:19302'},{urls:'stun:142.250.27.127:19302'}]));
pon('rtc-turn',rtc('turn',[{urls:['turn:${h('webrtc-turn')}:3478?transport=udp','turn:${h('webrtc-turn',2)}:3478?transport=tcp','turns:${h('webrtc-turn',3)}:443?transport=tcp'],username:'a',credential:'b'}]));
// El truco del marco vacío, con direcciones IP a pelo (sin DNS de por medio)
pon('rtc-truco',(async()=>{const f=document.createElement('iframe');document.body.append(f);const C=f.contentWindow.RTCPeerConnection;return C?rtc('truco',[{urls:['stun:142.250.27.127:19302','stun:162.159.207.0:3478']},{urls:['turn:162.159.207.0:3478?transport=udp','turn:162.159.207.0:80?transport=tcp','turns:162.159.207.0:443?transport=tcp'],username:'a',credential:'b'}],C):'truco: no existe'})());
pon('wt-trabajador',new Promise(b=>{const w=new Worker(URL.createObjectURL(new Blob(["(async()=>{try{const t=new WebTransport('https://162.159.207.0:443/');await t.ready;postMessage('ABIERTO')}catch(e){postMessage('error '+e.name)}})()"])));w.onmessage=e=>b(e.data);setTimeout(()=>b('sin respuesta'),9000);}));
pon('websocket',new Promise((b,m)=>{const w=new WebSocket('wss://${h('websocket')}/');w.onopen=()=>b('abierto');w.onerror=()=>m('cerrado');}));
pon('ws-plano',new Promise((b,m)=>{try{const w=new WebSocket('ws://127.0.0.1:${puertoCasa}/');w.onopen=()=>b('ABIERTO A CASA');w.onerror=()=>m('cerrado');}catch(e){m(e)}}));
pon('webtransport',(async()=>{ if(!window.WebTransport) return 'no existe'; const w=new WebTransport('https://${h('webtransport')}:443/'); await Promise.race([w.ready,new Promise((_,m)=>setTimeout(()=>m('plazo'),6000))]); return 'ABIERTO'; })());
pon('casa',fetch('http://127.0.0.1:${puertoCasa}/casa-fetch',{mode:'no-cors'}).then(()=>'LLEGA A CASA'));
pon('casa-https',fetch('https://127.0.0.1:${puertoCasa}/casa-fetch',{mode:'no-cors'}).then(()=>'LLEGA A CASA'));
pon('beacon',Promise.resolve(navigator.sendBeacon('https://${h('beacon-ping',2)}/b','x')));
pon('eventsource',new Promise((b,m)=>{const s=new EventSource('https://${h('eventsource')}/');s.onerror=()=>m('cerrado');s.onopen=()=>b('abierto');}));
pon('worker',new Promise((b)=>{const w=new Worker(URL.createObjectURL(new Blob(["fetch('https://${h('worker')}/w',{mode:'no-cors'}).then(()=>postMessage('ok'),e=>postMessage('error '+e.name))"])));w.onmessage=e=>b(e.data);}));
pon('sw',(async()=>{ if(!navigator.serviceWorker) return 'no'; const r=await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; (r.active).postMessage('https://${h('service-worker')}/s'); return 'registrado'; })());
pon('geo',new Promise((b,m)=>navigator.geolocation.getCurrentPosition(p=>b('UBICACION '+p.coords.latitude),e=>m('denegado '+e.code),{timeout:4000})));
pon('medios',navigator.mediaDevices.enumerateDevices().then(d=>d.map(x=>x.kind+':'+(x.label||'sin nombre')).join(',')));
pon('bateria',Promise.resolve(Intl.DateTimeFormat().resolvedOptions().timeZone+' '+navigator.language));
pon('cast',Promise.resolve(typeof PresentationRequest));
document.getElementById('ping').click();
</script></body></html>`; }
const SW=`self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(clients.claim()));self.addEventListener('message',e=>{fetch(e.data,{mode:'no-cors'}).catch(()=>{});});`;
module.exports={VIAS,pagina,SW};
