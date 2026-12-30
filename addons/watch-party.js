/* Naviris addon: Watch Party v2.10.0
   Ver video a la vez con amigos en Crunchyroll, Netflix, HBO Max, Disney+, YouTube y
   MOOVIN (moovin.live).
   NO transmite video: cada quien reproduce su propia copia con su propia
   cuenta; solo se sincronizan las señales de control (play/pausa/seek) y un
   chat, vía el relay de Cloudflare.

   Arquitectura: herramienta del sidebar (kind "tool", corre en el renderer).
   El botón se ilumina con el color del sitio de la pestaña activa y abre un
   panel lateral acoplado (estilo Teleparty) con sala, chat y estado. En la
   página solo se inyecta un agente mínimo que controla el <video> y avisa de
   los eventos por console-message. En YouTube se usa su API de reproductor
   (playVideo/pauseVideo/seekTo) y los anuncios se detectan para no
   sincronizar con el tiempo del anuncio.

   Anfitrión-autoritativo: quien crea la sala late con su tiempo cada 2 s; los
   demás corrigen si se desvían más de 1,5 s. El invitado navega solo al video
   del anfitrión; el chat narra cada acción; y el anfitrión decide quién
   controla la reproducción y quién puede cambiar el video.

   Habla el MISMO protocolo que el Watch Party integrado en MOOVIN (join / ev /
   beat / chat): una sala creada allí y una creada aquí son intercambiables.
   La identidad de un video de MOOVIN es su ?v= (iris:<url>); la página vacía
   es iris:moovin. Esos identificadores son protocolo compartido: no cambiar.

   v2.10.0 (2026-12-28): panel nuevo (Dosa eligió la D, «Entrada»): el código en
   una tarjeta en el color del tema que se recoge alrededor del botón de cerrar, las caras de
   quien está en la sala, los permisos en dos botones y tus mensajes a la
   derecha. El protocolo no cambia: la lista de personas se arma con lo que ya
   llegaba (quién entra, sale o manda algo) y, si falta alguien, se dice cuántos.
   Se añade HBO Max (hbomax.com/video/watch/<id>; max.com redirige ahí).
   Varios saltos seguidos del invitado llegan todos (antes contaba solo el
   primero y volvías a él), y lo que haces no se deshace un momento por un
   latido del anfitrión que venía de camino.
   v2.9.1 (2026-12-25): si pausabas justo después de una orden del otro (o de
   un ajuste automático), tu pausa se tomaba por eco: no salía de tu equipo y
   el video volvía a arrancar solo.
   v2.9.0 (2026-11-11): el anfitrión lo decide el relay, no el addon: antes
   cualquiera con el código podía entrar diciendo ser el anfitrión y mover a
   toda la sala. Quien crea la sala recibe una clave (solo él) y con ella
   vuelve a ser el anfitrión si recarga y entra con el código. Con el control
   exclusivo o el cambio de video cerrados, el anfitrión tampoco obedece las
   órdenes de los invitados. El dominio viejo de IRIS (caducado) ya no cuenta como MOOVIN.
   Con el relay anterior funciona como la 2.8.3.
   v2.8.3 (2026-11-03): una conexión muerta en silencio (suspensión, cambio
   de red) ya no deja la sala en "En la sala" sin sincronizar: ping/pong con
   el relay y reconexión sola. Aplicar una pausa remota ya no salta si no hay
   desvío (el salto de más volvía a la sala como eco).
   v2.8.1 (2026-09-19): el chat se ve a pantalla completa. El panel vive en
   el hub y el video en pantalla completa lo tapa todo, así que lo que decía
   la sala se perdía hasta salir. Ahora el agente pinta cada mensaje y cada
   acción como aviso flotante DENTRO del elemento en pantalla completa de la
   página (con capa propia, o el video lo tapa) mientras dure.
   v2.8.0 (2026-09-09): revisión completa tras "no le carga nada".
   - Se puede entrar a una sala DESDE CUALQUIER PESTAÑA, el hub incluido: el
     addon abre solo el video del anfitrión (antes el botón de unirse estaba
     apagado si no estabas ya en un sitio soportado, así que un invitado que
     entraba desde el hub con el código de una sala de MOOVIN no iba a ningún
     lado). Crear una sala sigue pidiendo tener el video delante.
   - Se navega UNA vez por destino. Si la pestaña no aterriza en el video
     (Netflix sin sesión manda a /title/, perfil sin elegir, título que no
     existe en tu país) antes se volvía a cargar cada 15 s, sin tregua: no
     había forma de iniciar sesión ni de elegir perfil. Ahora avisa y deja un
     botón para volver a intentarlo cuando estés listo.
   - Play, pausa y salto solo se aplican si estás en el MISMO video que el
     anfitrión; antes el latido tocaba cualquier <video> de la página (el
     tráiler del catálogo, la previsualización de YouTube).
   - Las URL que viajan son canónicas (Netflix sin trackId/tctx del anfitrión)
     y NINGUNA URL que llega de la sala se carga sin comprobar que es https y
     de un sitio soportado: el relay reenvía lo que le manden.
   - Sesión (`sid`) en el join: al reconectar, el relay cierra el socket viejo
     en silencio, y el chat dice "volvió a conectarse" en vez de "se unió",
     sin el "3 personas" con dos en la sala ni el "salió" fantasma después.
   - En MOOVIN, cambiar de capítulo ya no recarga la página del invitado: se
     le pide a la propia página (__moovinAbre) y solo si no está se recarga.
   - Corregido: tras seguir un cambio de video remoto, el siguiente cambio
     propio se tragaba (un flag que se quedaba puesto).
   v2.7.x: MOOVIN con dominio propio; caras en la sala (avatar del elenco y
   foto de la cuenta de Naviris, que viaja una vez al entrar); el relay marca
   `host` al reenviar para que el candado de video funcione; reconexión con
   espera creciente.
   Requiere Naviris 2.8.0+ (unirse desde el hub usa naviris.abrePestana, de la
   2.7.6-dev.5; el CSP anterior a 2.7.3-dev.12 vetaba la conexión).
*/
(function () {
  var SERVER = localStorage.__navPartyServer || 'wss://naviris-party.studio-iris2026.workers.dev';
  var DRIFT = 1.5;      // segundos de desvío tolerado antes de re-seek
  var ECHO_MS = 900;    // ventana ignorando eventos locales tras aplicar un remoto
  var MIO_MS = 1500;    // y al revés: lo que tarda en llegar al anfitrión lo que acabas de hacer
  var ID = 'watch-party';
  var BTN_ID = 'adt-' + ID;

  /* ---------- Agente que se inyecta en la página (mundo de la página) ---------- */
  var AGENT = '(function(){' +
    'if(window.__navPartyAgent)return;window.__navPartyAgent=1;var mute=0,gesto=0,propio=0,cola=0;' +
    // Lo que haces con el ratón o el teclado es tuyo aunque caiga en la ventana
    // anti-eco: sin esto, pausar justo después de una orden remota se perdía.
    '["pointerdown","pointerup","keydown"].forEach(function(t){document.addEventListener(t,function(e){if(e.isTrusted)gesto=Date.now()},true)});' +
    // YouTube tiene varios <video> (miniaturas, previsualizaciones): el bueno es
    // el del reproductor principal. Se prefiere ese y se cae al primero que haya.
    'function vid(){var v=document.querySelector("#movie_player video, .html5-video-player video");' +
    'if(v)return v;var all=document.querySelectorAll("video");' +
    'for(var i=0;i<all.length;i++){var r=all[i].getBoundingClientRect();if(r.width>200&&r.height>100)return all[i]}' +
    'return all[0]||null}' +
    'var isNf=/netflix\\./.test(location.hostname),nfP=null;' +
    'var isYt=/youtube\\.|youtu\\.be/.test(location.hostname);' +
    // En YouTube manda la API del reproductor: play/pause/seek por el <video> a
    // secas se pelean con su controlador y a veces no "prenden".
    'function yt(){try{var p=document.getElementById("movie_player");return p&&p.playVideo?p:null}catch(e){return null}}' +
    // Los anuncios de YouTube corren en el MISMO <video>: si sincronizas durante
    // uno, el tiempo no es el del video real. Se detecta y se ignora el latido.
    'function ytAnuncio(){try{var p=document.querySelector(".html5-video-player");return !!(p&&p.classList.contains("ad-showing"))}catch(e){return false}}' +
    'function nf(){try{if(nfP)return nfP;var api=window.netflix&&netflix.appContext&&netflix.appContext.state.playerApp.getAPI().videoPlayer;if(!api)return null;var ids=api.getAllPlayerSessionIds()||[];var sid=null;for(var i=0;i<ids.length;i++)if(/watch/.test(ids[i]))sid=ids[i];sid=sid||ids[0];nfP=sid?api.getVideoPlayerBySessionId(sid):null;return nfP}catch(e){return null}}' +
    'function doPlay(){if(isNf){var p=nf();if(p){try{p.play();return}catch(e){}}}' +
    'if(isYt){var y=yt();if(y){try{y.playVideo();return}catch(e){}}}' +
    'var v=vid();if(v)v.play().catch(function(){})}' +
    'function doPause(){if(isNf){var p=nf();if(p){try{p.pause();return}catch(e){}}}' +
    'if(isYt){var y=yt();if(y){try{y.pauseVideo();return}catch(e){}}}' +
    'var v=vid();if(v)v.pause()}' +
    'function doSeek(t){if(isNf){var p=nf();if(p){try{p.seek(Math.round(t*1000));return}catch(e){}}}' +
    'if(isYt){var y=yt();if(y){try{y.seekTo(t,true);return}catch(e){}}}' +
    'var v=vid();if(v)v.currentTime=t}' +
    // has:false durante un anuncio de YouTube (nadie se sincroniza con el tiempo
    // del anuncio) y también con un <video> SIN fuente (MOOVIN antes de elegir
    // película): un latido con tiempo 0 de un reproductor vacío pausaba a todos.
    'window.__navPartyState=function(){var v=vid();var ad=isYt&&ytAnuncio();var src=!!v&&(v.readyState>0||!!v.currentSrc);' +
    'return{time:v?v.currentTime:0,paused:v?v.paused:true,has:src&&!ad,ad:!!ad}};' +
    'window.__navPartyApply=function(m){mute=Date.now()+' + ECHO_MS + ';propio=0;clearTimeout(cola);cola=0;var st=window.__navPartyState();' +
    'if(m.kind==="seek")doSeek(m.time);' +
    'else if(m.kind==="play"){if(typeof m.time==="number"&&Math.abs(st.time-m.time)>' + DRIFT + ')doSeek(m.time);doPlay()}' +
    // La pausa solo salta si hay desvío: un salto de más dispara "seeking" y, si
    // el reproductor lo resuelve pasada la ventana anti-eco, vuelve a la sala.
    'else if(m.kind==="pause"){doPause();if(typeof m.time==="number"&&Math.abs(st.time-m.time)>' + DRIFT + ')doSeek(m.time)}};' +
    // Un latido que el anfitrión mandó ANTES de enterarse de lo tuyo te devolvía
    // atrás un momento (saltabas y volvías; pausabas y arrancaba): se espera al siguiente.
    'window.__navPartyBeat=function(m){if(Date.now()<mute||Date.now()<propio)return;var st=window.__navPartyState();if(!st.has)return;' +
    'if(m.paused&&!st.paused){mute=Date.now()+' + ECHO_MS + ';doPause()}' +
    'else if(!m.paused&&st.paused){mute=Date.now()+' + ECHO_MS + ';doPlay()}' +
    'if(typeof m.time==="number"&&Math.abs(st.time-m.time)>' + DRIFT + '){mute=Date.now()+' + ECHO_MS + ';doSeek(m.time)}};' +
    // MOOVIN: cambiar de película sin recargar la página. Devuelve true si la
    // página ofrece el gancho (__moovinAbre, desde 2026-09-09) y se usó.
    'window.__navPartyAbre=function(v){try{if(typeof window.__moovinAbre==="function"){window.__moovinAbre(v);return true}}catch(e){}return false};' +
    // A pantalla completa el panel del hub queda tapado por el video: los
    // mensajes se pintan aquí, dentro del propio elemento en pantalla completa.
    // translateZ(0) no es adorno: sin capa propia el video (capa de hardware)
    // los tapa igual. position:fixed va contra la ventana, que a pantalla
    // completa es el propio elemento.
    'var fsBox=null;window.__navPartyAviso=function(who,text){var fe=document.fullscreenElement;if(!fe)return false;' +
    'if(!fsBox||fsBox.parentNode!==fe){if(fsBox)fsBox.remove();fsBox=document.createElement("div");' +
    'fsBox.style.cssText="position:fixed;left:24px;bottom:96px;z-index:2147483647;display:flex;flex-direction:column;gap:6px;pointer-events:none;max-width:min(420px,60vw);font:13px/1.45 system-ui,sans-serif;transform:translateZ(0);will-change:transform";fe.appendChild(fsBox)}' +
    'var l=document.createElement("div");l.style.cssText="background:rgba(10,10,14,.82);color:#ececef;border-radius:10px;padding:8px 12px;overflow-wrap:anywhere";' +
    'if(who){var b=document.createElement("b");b.textContent=who+" ";l.appendChild(b)}l.appendChild(document.createTextNode(text));fsBox.appendChild(l);' +
    'while(fsBox.children.length>4)fsBox.firstChild.remove();setTimeout(function(){l.remove()},6000);return true};' +
    'document.addEventListener("fullscreenchange",function(){if(!document.fullscreenElement&&fsBox){fsBox.remove();fsBox=null}});' +
    'var wired=null,last={k:"",at:0};' +
    'function manda(kind){last={k:kind,at:Date.now()};console.log("NAVPARTY|"+JSON.stringify({kind:kind,time:(vid()||{currentTime:0}).currentTime}))}' +
    'function emit(kind){return function(){if(Date.now()<mute&&Date.now()-gesto>400)return;' +
    'if(isYt&&ytAnuncio())return;' + // los play/pause del anuncio no son tuyos: no difundir
    'var now=Date.now();propio=now+' + MIO_MS + ';' +
    // Eventos repetidos (stalls del player): uno. Pero varios saltos seguidos (la flecha
    // del teclado, arrastrar la barra) son tuyos: se manda también dónde has acabado.
    'if(last.k===kind&&now-last.at<1200){if(kind==="seek"&&!cola)cola=setTimeout(function(){cola=0;manda("seek")},1200-(now-last.at));return}manda(kind)}}' +
    // "seeking" y no "seeked": es inmediato (los saltos remotos caen SIEMPRE dentro
    // del mute, sin eco aunque el buffering DRM tarde) y Crunchyroll no dispara
    // "seeked" de forma fiable en saltos programáticos.
    'function wire(){var v=vid();if(!v||v===wired)return;wired=v;v.addEventListener("play",emit("play"));v.addEventListener("pause",emit("pause"));v.addEventListener("seeking",emit("seek"))}' +
    'var iv=setInterval(wire,1500);wire();' +
    'window.__navPartyStop=function(){clearInterval(iv);clearTimeout(cola);wired=null;window.__navPartyAgent=0;if(fsBox){fsBox.remove();fsBox=null}};' +
    '})();';

  /* ---------- Estilos (panel propio acoplado; tokens del core con fallback) ---------- */
  var css = document.createElement('style');
  css.id = 'nvp-style';
  css.textContent = [
    /* Botón del sidebar: SOLO cambia de color por sitio reconocido */
    '#' + BTN_ID + '.nvp-netflix{color:#e50914}',
    '#' + BTN_ID + '.nvp-crunchy{color:#f47521}',
    '#' + BTN_ID + '.nvp-disney{color:#3aa0ff}',
    '#' + BTN_ID + '.nvp-hbo{color:#a78bfa}',
    '#' + BTN_ID + '.nvp-youtube{color:#ff4444}',
    '#' + BTN_ID + '.nvp-iris{color:#dc402a}',
    '#' + BTN_ID + '{position:relative}',
    '#' + BTN_ID + '.nvp-live::after{content:"";position:absolute;top:5px;right:5px;width:7px;height:7px;border-radius:50%;background:var(--realce, #9ee2b8)}',
    '#' + BTN_ID + '.nvp-live:not(.nvp-netflix):not(.nvp-crunchy):not(.nvp-disney):not(.nvp-hbo):not(.nvp-youtube):not(.nvp-iris){color:var(--realce, #9ee2b8)}',
    /* Panel: columna acoplada al borde derecho, altura completa (el contenido
       se encoge; nada queda tapado) */
    '#nvp-panel{position:relative;flex:0 0 320px;width:320px;min-width:0;display:flex;flex-direction:column;min-height:0;background:var(--bg-2,#121217);border-left:1px solid var(--line,#26262d);overflow:hidden}',
    '#nvp-panel.hidden{display:none!important}',
    '.nvp-x{position:absolute;z-index:2;right:10px;top:10px;width:38px;height:38px;border:none;border-radius:50%;background:var(--nvp-boton);color:var(--text,#ececef);cursor:pointer;display:grid;place-items:center;transition:background .12s}',
    '#nvp-panel{--nvp-boton:color-mix(in srgb,var(--text,#ececef) 11%,transparent);' +
      /* El acento del tema elegido, en los tonos que da Naviris desde la 3.0.2; antes, el degradado que ya tenía cada tema */
      '--nvp-luz:var(--luz,var(--grad-realce,radial-gradient(75% 130% at 100% 20%,#a9c8ff,#3f74ff 42%,#3f74ff00 78%) #1226e6));--nvp-sobre:var(--sobre-acento,var(--grad-fg,#fff));' +
      '--nvp-pil:var(--acento-pildora,var(--nvp-sobre));--nvp-tinta:var(--acento-tinta,var(--realce,#0b1a8c));--nvp-lleno:var(--acento-boton,var(--realce,#1226e6));--nvp-en-lleno:var(--sobre-boton,var(--accent-fg,#fff));--nvp-fuerte:var(--fuerte,var(--text,#ececef));--nvp-en-fuerte:var(--sobre-fuerte,var(--bg-2,#121217))}',
    '.nvp-x:hover{background:color-mix(in srgb,var(--text,#ececef) 20%,transparent)}',
    '.nvp-x svg{width:16px;height:16px}',
    '#nvp-body{flex:1;display:flex;flex-direction:column;min-height:0}',
    '#nvp-panel button:focus-visible,#nvp-panel label:focus-within{outline:2px solid var(--text,#ececef);outline-offset:2px}',
    /* La tarjeta: el mismo gesto de los widgets del inicio, con la esquina recogida
       alrededor del botón redondo. Ancho fijo: lo pide el recorte. */
    '.nvp-carta{flex:none;box-sizing:border-box;width:300px;height:128px;margin:10px 9px 0 10px;padding:14px 14px 14px 17px;display:flex;flex-direction:column;justify-content:space-between;color:var(--nvp-sobre);background:var(--nvp-luz);clip-path:path("M18 0H241a13 13 0 0 1 13 13V26a20 20 0 0 0 20 20H287a13 13 0 0 1 13 13V110a18 18 0 0 1 -18 18H18a18 18 0 0 1 -18 -18V18a18 18 0 0 1 18 -18Z")}',
    '.nvp-marca{display:flex;align-items:center;gap:9px;font-size:14.5px;font-weight:600}',
    '.nvp-marca svg{width:22px;height:22px}',
    '.nvp-fila{display:flex;align-items:center;justify-content:space-between;gap:10px}',
    '.nvp-code{min-width:0;padding:0;border:none;background:none;color:inherit;cursor:pointer;font-family:Manrope,var(--font,system-ui),sans-serif;font-size:39px;font-weight:600;letter-spacing:-.02em;line-height:1.05;white-space:nowrap}',
    '.nvp-code.largo{font-size:22px}',
    '.nvp-pild{flex:none;display:flex;align-items:center;gap:7px;height:38px;padding:0 15px;border:none;border-radius:19px;background:var(--nvp-pil);color:var(--nvp-tinta);font-size:13px;font-weight:700;cursor:pointer;transition:background .12s}',
    '.nvp-pild:hover{background:color-mix(in srgb,var(--nvp-pil) 86%,var(--nvp-tinta))}.nvp-pild:disabled{background:color-mix(in srgb,var(--nvp-sobre) 24%,transparent);color:color-mix(in srgb,var(--nvp-sobre) 78%,transparent);cursor:default}',
    '.nvp-pild svg{width:16px;height:16px}',
    '.nvp-carta .t{font-size:27px;font-weight:600;letter-spacing:-.04em;line-height:1.05}',
    /* Quién está en la sala */
    '.nvp-gente{display:flex;flex-wrap:wrap;gap:12px 0;max-height:176px;overflow-y:auto;flex:none;padding:16px 10px 4px}',
    '.nvp-p{box-sizing:border-box;width:25%;padding:0 3px;border:none;background:none;display:flex;flex-direction:column;align-items:center;font:inherit;font-size:11px;line-height:1.35;color:var(--muted,#8b8d94)}',
    '.nvp-p b{max-width:100%;margin-top:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;font-weight:600;color:var(--text,#ececef)}',
    '.nvp-p .nvp-av,.nvp-mas{width:46px;height:46px;font-size:17px}',
    '.nvp-mas{border-radius:50%;display:grid;place-items:center;background:var(--nvp-boton);color:var(--text,#ececef);font-weight:600;transition:background .12s}',
    'button.nvp-p{cursor:pointer}button.nvp-p:hover .nvp-mas{background:color-mix(in srgb,var(--text,#ececef) 20%,transparent)}',
    '.nvp-mas svg{width:20px;height:20px}',
    /* Estado, permisos y salir */
    '.nvp-room{flex:none;padding:0 14px 10px;border-bottom:1px solid var(--line,#26262d)}',
    '.nvp-status{margin-top:8px;text-align:center;font-size:11.5px;color:var(--muted,#8b8d94)}',
    '.nvp-status.err{color:var(--danger, #e6a9b4)}',
    '.nvp-watch{margin-top:2px;text-align:center;font-size:11.5px;color:var(--muted,#8b8d94);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.nvp-ops{display:flex;gap:7px;margin-top:11px}',
    '.nvp-lock,.nvp-leave{box-sizing:border-box;position:relative;min-width:0;height:44px;border:none;border-radius:15px;background:var(--nvp-boton);color:var(--muted,#8b8d94);cursor:pointer;user-select:none;transition:background .12s}',
    '.nvp-lock{flex:1;display:flex;flex-direction:column;justify-content:center;padding:0 12px;font-size:10.5px;line-height:1.3}',
    '.nvp-lock b{font-size:12.5px;font-weight:600;color:var(--text,#ececef);white-space:nowrap}',
    '.nvp-lock input{position:absolute;inset:0;margin:0;opacity:0;cursor:pointer}',
    '.nvp-lock:has(input:checked){background:var(--nvp-fuerte);color:color-mix(in srgb,var(--nvp-en-fuerte) 76%,var(--nvp-fuerte))}',
    '.nvp-lock:has(input:checked) b{color:var(--nvp-en-fuerte)}',
    '.nvp-leave{flex:none;padding:0 15px;color:var(--danger, #e6a9b4);font-size:12.5px;font-weight:700}',
    '.nvp-leave.solo{flex:1}',
    '.nvp-leave:hover{background:color-mix(in srgb, var(--danger, #e6a9b4) 16%, transparent)}',
    /* Fuera de sintonía: el invitado no está en el video del anfitrión */
    '.nvp-ir{display:none;width:100%;margin-top:10px;height:40px;border:none;border-radius:20px;background:var(--nvp-lleno);color:var(--nvp-en-lleno);font-size:12.5px;font-weight:700;cursor:pointer;transition:background .12s}',
    '.nvp-ir:hover{background:color-mix(in srgb,var(--nvp-lleno) 88%,var(--nvp-en-lleno))}',
    '.nvp-ir.visible{display:block}',
    /* Formulario (fuera de sala) */
    '.nvp-setup{padding:0 0 18px;overflow-y:auto}',
    '.nvp-campos{padding:4px 14px 0}',
    '.nvp-lbl{margin:16px 4px 7px;font-size:12.5px;font-weight:600;color:var(--text,#ececef)}',
    '.nvp-hint{font-size:12.5px;color:var(--muted,#8b8d94);line-height:1.55;margin:18px 4px 0}',
    '.nvp-row{display:flex;gap:8px;align-items:center}',
    '.nvp-in{box-sizing:border-box;flex:1;min-width:0;height:44px;background:var(--nvp-boton);color:var(--text,#ececef);border:1px solid transparent;border-radius:22px;padding:0 18px;font:inherit;font-size:13px;outline:none;transition:border-color .12s}',
    '.nvp-in:focus{border-color:color-mix(in srgb,var(--text,#ececef) 55%,transparent)}',
    '.nvp-in::placeholder{color:var(--muted,#8b8d94);letter-spacing:0;font-weight:400;text-transform:none}',
    '.nvp-in.code{text-transform:uppercase;letter-spacing:.12em;font-weight:700}',
    '.nvp-btn{flex:none;height:44px;border:none;border-radius:22px;padding:0 18px;font-size:13px;font-weight:700;cursor:pointer;background:var(--nvp-fuerte);color:var(--nvp-en-fuerte)}',
    '.nvp-btn:hover{opacity:.88}',
    /* Chat: los demás a la izquierda con su cara, lo tuyo a la derecha y lo que
       pasa en la sala, centrado */
    '.nvp-chat,.nvp-gente{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--text,#ececef) 26%,transparent) transparent}',
    '.nvp-chat{flex:1;min-height:0;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:11px}',
    '.nvp-chat>:first-child{margin-top:auto}',
    '.nvp-msg{display:flex;gap:9px;align-items:flex-start}',
    '.nvp-av{width:30px;height:30px;border-radius:50%;flex:none;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:rgba(10,10,14,.78);overflow:hidden}',
    '.nvp-av img{width:100%;height:100%;object-fit:cover;display:block}',
    '.nvp-mb{min-width:0;flex:1}',
    '.nvp-who{font-size:11.5px;font-weight:600;color:var(--muted,#8b8d94);line-height:1.4}',
    '.nvp-tx{font-size:13px;color:var(--text,#ececef);line-height:1.5;overflow-wrap:anywhere}',
    '.nvp-yo .nvp-mb{display:flex;flex-direction:column;align-items:flex-end;gap:4px;padding-left:44px}',
    '.nvp-yo .nvp-tx{padding:7px 13px;border-radius:16px 16px 5px 16px;background:var(--nvp-fuerte);color:var(--nvp-en-fuerte)}',
    '.nvp-sys{color:var(--muted,#8b8d94);font-size:11.5px;line-height:1.5;text-align:center;padding:0 14px}',
    '.nvp-empty{margin:auto;text-align:center;color:var(--muted,#8b8d94);font-size:12.5px;line-height:1.7;padding:0 18px;white-space:pre-line}',
    /* Entrada de mensaje fija abajo */
    '.nvp-compose{flex:none;position:relative;padding:0 12px 12px}',
    '.nvp-compose .nvp-in{width:100%;height:48px;border-radius:24px;padding-right:56px}',
    '.nvp-send{position:absolute;right:17px;top:5px;width:38px;height:38px;border:none;border-radius:50%;cursor:pointer;background:var(--nvp-fuerte);color:var(--nvp-en-fuerte);display:grid;place-items:center}',
    '.nvp-send:hover{opacity:.88}',
    '.nvp-send svg{width:17px;height:17px}'
  ].join('\n');
  document.head.appendChild(css);

  /* ---------- Caras de la sala ----------
     Avatares del elenco de MOOVIN: la página manda el suyo en el campo `av`
     de cada mensaje. La lista es CERRADA a propósito: el `av` viene de otra
     persona de la sala, y con una lista fija nunca se compone una URL con un
     valor ajeno. Los SVG son públicos (moovin.live/avatares/<id>.svg). */
  var AVATARES = ['aria', 'pj1', 'pj2', 'pj3', 'pj4', 'pj5', 'pj6', 'pj7', 'pj8', 'pj9', 'pj10', 'pj11'];
  var avs = {};     // nombre -> id de avatar del elenco
  var fotos = {};   // nombre -> foto propia, la que manda cada quien al entrar

  /* La foto y el nombre de TU cuenta de Naviris. Los addons de herramienta
     corren dentro del hub, así que se leen de su localStorage tal cual: la
     foto ya está reducida a 128x128 y guardada como data URI. Desde la 3.0
     las claves empiezan por "naviris."; la 2.x usa el nombre viejo y este
     addon sirve a las dos, así que se mira cuál es por el puente de la 3.0. */
  var CLAVES = window.navirisApp ? 'naviris.' : 'cobalt.';
  function miCuenta() {
    try {
      var foto = JSON.parse(localStorage.getItem(CLAVES + 'account.foto') || 'null');
      var nombre = JSON.parse(localStorage.getItem(CLAVES + 'account.nombre') || 'null');
      return { foto: fotoValida(foto) ? foto : '', nombre: (nombre || '').trim() };
    } catch (e) { return { foto: '', nombre: '' }; }
  }
  /* Una foto que llega de OTRA persona solo se pinta si es un mapa de bits en
     data URI. Nada de SVG (puede traer script) ni de URLs de fuera, y con
     tope de tamaño. */
  function fotoValida(f) {
    return typeof f === 'string' && f.length < 200000
      && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(f);
  }
  function apuntaFoto(who, f) { if (who && fotoValida(f)) fotos[who] = f; }
  function apuntaAv(who, av) { if (who && AVATARES.indexOf(av) !== -1) avs[who] = av; }
  /* Quién está en la sala. El relay dice cuántos son y quién entra o sale, pero
     no manda la lista: se va armando con cada nombre que llega. Quien ya estaba
     y aún no ha dicho nada sale contado en el «+N». */
  function apuntaGente(who, manda) {
    if (!party || !who) return;
    if (manda) party.manda = who;
    if (who !== party.name && party.gente.indexOf(who) === -1) party.gente.push(who);
  }
  function quitaGente(who) {
    if (!party) return;
    party.gente = party.gente.filter(function (x) { return x !== who; });
    if (party.manda === who) party.manda = '';
  }
  function nameColor(name) {
    var h = 0; for (var i = 0; i < (name || '?').length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return 'hsl(' + (h % 360) + ', 55%, 72%)';
  }

  /* ---------- Panel acoplado (columna propia en #app-row) ---------- */
  var panel = document.createElement('aside');
  panel.id = 'nvp-panel';
  panel.className = 'hidden';
  panel.innerHTML =
    '<button id="nvp-close" class="nvp-x" title="Cerrar" aria-label="Cerrar"></button>' +
    '<div id="nvp-body"></div>';
  var appRow = document.getElementById('app-row');
  if (appRow) appRow.appendChild(panel);
  else { panel.style.cssText = 'position:fixed;right:0;top:0;bottom:0;z-index:500'; document.body.appendChild(panel); }

  // Iconos propios inline para no depender del core.
  var ICON_EYE = '<svg viewBox="0 0 16 16" fill="none"><path fill-rule="evenodd" clip-rule="evenodd" d="M0 8L3.07945 4.30466C4.29638 2.84434 6.09909 2 8 2C9.90091 2 11.7036 2.84434 12.9206 4.30466L16 8L12.9206 11.6953C11.7036 13.1557 9.90091 14 8 14C6.09909 14 4.29638 13.1557 3.07945 11.6953L0 8ZM8 11C9.65685 11 11 9.65685 11 8C11 6.34315 9.65685 5 8 5C6.34315 5 5 6.34315 5 8C5 9.65685 6.34315 11 8 11Z" fill="currentColor"/></svg>';
  var ICON_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6L18 18"/></svg>';
  var LINEA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">';
  var ICON_COPY = LINEA + '<rect x="8" y="8" width="14" height="14" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>';
  var ICON_MAS = LINEA + '<path d="M5 12h14M12 5v14"/></svg>';
  var ICON_SEND = LINEA + '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/></svg>';
  panel.querySelector('#nvp-close').innerHTML = ICON_X;

  /* ---------- Sitios e identidad del video ---------- */
  var SITIOS = { netflix: 'Netflix', crunchy: 'Crunchyroll', disney: 'Disney+', hbo: 'HBO Max', youtube: 'YouTube', iris: 'MOOVIN' };
  var LISTA_SITIOS = 'Crunchyroll, Netflix, HBO Max, Disney+, YouTube o MOOVIN';
  function siteOf(url) {
    var h = ''; try { h = new URL(url).hostname; } catch (e) { return null; }
    if (/(^|\.)netflix\.com$/.test(h)) return 'netflix';
    if (/(^|\.)crunchyroll\.com$/.test(h)) return 'crunchy';
    if (/(^|\.)disneyplus\.com$/.test(h)) return 'disney';
    if (/(^|\.)(hbomax|max)\.com$/.test(h)) return 'hbo';
    if (/(^|\.)(youtube\.com|youtu\.be)$/.test(h)) return 'youtube';
    // MOOVIN: solo moovin.live. El dominio viejo de IRIS caducó y hoy es un aparcado: lo
    // que llegue de la sala apuntando ahí no se abre.
    if (/(^|\.)moovin\.live$/.test(h)) return 'iris';
    return null;
  }
  // Identidad del episodio (para saber si dos URLs son "el mismo capítulo"
  // aunque cambien locale, slug o parámetros de seguimiento).
  function epIdOf(url) {
    var m = /crunchyroll\.com\/(?:[a-z-]+\/)?watch\/([A-Z0-9]+)/i.exec(url || '');
    if (m) return 'cr:' + m[1].toUpperCase();
    m = /netflix\.com\/watch\/(\d+)/i.exec(url || '');
    if (m) return 'nf:' + m[1];
    // Disney+: /video/<uuid> (y /play/<uuid> en algunos flujos)
    m = /disneyplus\.com\/(?:[a-z-]+\/)?(?:video|play)\/([a-f0-9-]{8,})/i.exec(url || '');
    if (m) return 'dp:' + m[1].toLowerCase();
    // HBO Max: /video/watch/<id>[/<edición>], con o sin país e idioma delante
    m = /(?:\/\/|\.)(?:hbomax|max)\.com\/(?:[a-z-]+\/){0,2}video\/watch\/([\w-]{8,})/i.exec(url || '');
    if (m) return 'hb:' + m[1].toLowerCase();
    // YouTube: watch?v=ID, youtu.be/ID, /live/ID, /embed/ID, /shorts/ID
    m = /[?&]v=([\w-]{6,})/.exec(url || '');
    if (m && /youtube\.com|youtu\.be/.test(url)) return 'yt:' + m[1];
    m = /(?:youtu\.be|youtube\.com\/(?:live|embed|shorts))\/([\w-]{6,})/i.exec(url || '');
    if (m) return 'yt:' + m[1];
    // MOOVIN: la película es el parámetro ?v= (URL del video). Sin él, la
    // página vacía cuenta como "el mismo sitio" para no forzar navegación
    // cuando el anfitrión reproduce un archivo local.
    m = /moovin\.live[^#]*[?&]v=([^&#]+)/i.exec(url || '');
    if (m) { try { return 'iris:' + decodeURIComponent(m[1]); } catch (e) { return 'iris:' + m[1]; } }
    if (/moovin\.live(\/|$|\?)/i.test(url || '')) return 'iris:moovin';
    return null;
  }
  /* La URL que se manda a la sala, limpia. La de Netflix lleva trackId y tctx
     (el contexto de navegación del anfitrión) y la de YouTube la lista o el
     origen; nada de eso es el video, y al invitado solo le sirve el video. */
  function canonUrl(url) {
    var ep = epIdOf(url); if (!ep) return url;
    var id = ep.slice(3);
    if (ep.indexOf('nf:') === 0) return 'https://www.netflix.com/watch/' + id;
    if (ep.indexOf('yt:') === 0) return 'https://www.youtube.com/watch?v=' + id;
    if (ep.indexOf('cr:') === 0 || ep.indexOf('dp:') === 0 || ep.indexOf('hb:') === 0) return url.split(/[?#]/)[0];
    return url;   // MOOVIN: origen + ruta + ?v= ya es la forma canónica
  }
  /* Lo que llega de la sala lo ha mandado otra persona y el relay lo reenvía
     tal cual: solo se carga una URL https de un sitio soportado. */
  function urlSegura(u) {
    try { return typeof u === 'string' && new URL(u).protocol === 'https:' && !!siteOf(u); } catch (e) { return false; }
  }
  function tituloLimpio(t) { return String(t || '').replace(/ - Crunchyroll.*$| - Netflix.*$| - YouTube$| — MOOVIN$| [•|·-] (?:HBO )?Max$/i, ''); }
  function fmtT(s) {
    if (typeof s !== 'number' || !isFinite(s)) return '';
    s = Math.max(0, Math.round(s));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = String(s % 60);
    if (ss.length < 2) ss = '0' + ss;
    if (h) { var mm = String(m); if (mm.length < 2) mm = '0' + mm; return h + ':' + mm + ':' + ss; }
    return m + ':' + ss;
  }
  function activeSite() {
    var wv = naviris.activeWebview(); if (!wv) return null;
    try { return siteOf(wv.getURL()); } catch (e) { return null; }
  }

  /* ---------- Estado ---------- */
  var party = null;      // ver start()
  var beatTimer = null;

  function wvUrl() { try { return party && party.wv ? party.wv.getURL() : ''; } catch (e) { return ''; } }
  function wvTitulo() { try { return party && party.wv ? (party.wv.getTitle() || '') : ''; } catch (e) { return ''; } }
  /* ¿Estás en el mismo video que el anfitrión? Mientras no lo estés, su play,
     pausa y salto no se aplican: antes le llegaban a cualquier <video> de la
     página (el tráiler del catálogo, la previsualización de YouTube). El
     anfitrión siempre está en sintonía consigo mismo. */
  function enSintonia() {
    if (!party || party.host) return true;
    var want = epIdOf(party.hostUrl); if (!want) return true;
    return epIdOf(wvUrl()) === want;
  }
  function send(obj) { try { if (party && party.ws && party.ws.readyState === 1) party.ws.send(JSON.stringify(obj)); } catch (e) { /* nada */ } }
  // La foto de tu cuenta para los demás de la sala (el relay no reenvía el join).
  function mandaPerfil() { var f = miCuenta().foto; if (f) send({ t: 'perfil', foto: f }); }
  function pushMsg(m) { if (!party) return; party.msgs.push(m); if (party.msgs.length > 200) { party.msgs.shift(); ui.pintados = Math.max(0, (ui.pintados || 0) - 1); } render(); avisaFs(m); }
  // Copia del mensaje para la página: solo la pinta si está a pantalla completa
  // (ver __navPartyAviso en el agente). Los avisos de sala (sys) van sin nombre.
  function avisaFs(m) {
    if (!party || !party.wv) return;
    var who = m.sys ? '' : String(m.who || ''), text = String(m.text || '');
    try { party.wv.executeJavaScript('window.__navPartyAviso&&__navPartyAviso(' + JSON.stringify(who) + ',' + JSON.stringify(text) + ')').catch(function () {}); } catch (e) { /* nada */ }
  }
  // Aviso de sala (línea divisoria, sin persona): estados, permisos…
  function logSys(text) { pushMsg({ text: text, sys: true, t: Date.now() }); }
  // Acción de una persona (en gris junto a su avatar): "puso play", "se unió"…
  function logAct(who, text) { pushMsg({ who: who || '?', text: text, act: true, t: Date.now() }); }
  function logChat(who, text) { pushMsg({ who: who, text: text, t: Date.now() }); }
  // Narración filtrada: sin duplicados seguidos y sin los pausa/play espurios
  // que el reproductor dispara al bufferizar justo después de un salto.
  var narr = { kind: '', at: 0 };
  function narrate(kind, who, time) {
    var now = Date.now();
    if ((kind === 'play' || kind === 'pause') && narr.kind === 'seek' && now - narr.at < 2500) return;
    if (narr.kind === kind && now - narr.at < 1500) return;
    narr = { kind: kind, at: now };
    logAct(who, kind === 'play' ? 'puso play' : kind === 'pause' ? 'pausó en ' + fmtT(time) : 'saltó a ' + fmtT(time));
  }
  function inject(wv) { try { wv.executeJavaScript(AGENT).catch(function () {}); } catch (e) { /* nada */ } }

  /* ---------- La pestaña de la sala ----------
     El invitado puede entrar sin pestaña (desde el hub): la sala se ata a la
     pestaña en cuanto hay que abrir el video del anfitrión. */
  function enlaza(wv) {
    if (!party || !wv || party.wv === wv) return;
    desenlaza();
    party.wv = wv;
    wv.addEventListener('console-message', onConsole);
    wv.addEventListener('did-navigate', onRenav);
    wv.addEventListener('did-navigate-in-page', onRenav);
    wv.addEventListener('dom-ready', onRenav);
    wv.addEventListener('destroyed', onGone);
    party.ultimoEp = epIdOf(wvUrl());
    inject(wv);
  }
  function desenlaza() {
    var wv = party && party.wv; if (!wv) return;
    try {
      wv.removeEventListener('console-message', onConsole);
      wv.removeEventListener('did-navigate', onRenav);
      wv.removeEventListener('did-navigate-in-page', onRenav);
      wv.removeEventListener('dom-ready', onRenav);
      wv.removeEventListener('destroyed', onGone);
    } catch (e) { /* nada */ }
    try { wv.executeJavaScript('window.__navPartyStop&&__navPartyStop()').catch(function () {}); } catch (e) { /* nada */ }
    party.wv = null;
  }
  /* Abre una URL de la sala en la pestaña de la sala; si no hay (se entró
     desde el hub), en una pestaña nueva que pasa a ser la de la sala. */
  function irA(url) {
    if (!party || !urlSegura(url)) return;
    if (party.wv) {
      // En MOOVIN se le pide a la propia página que cambie de película: sin
      // recargar, sin volver a pedir el pase ni el catálogo. Si la página no
      // trae el gancho (versión anterior), se recarga como siempre.
      var v = epIdOf(url), aqui = siteOf(wvUrl());
      if (aqui === 'iris' && v && v.indexOf('iris:') === 0 && v !== 'iris:moovin') {
        var wv = party.wv;
        try {
          wv.executeJavaScript('window.__navPartyAbre?__navPartyAbre(' + JSON.stringify(v.slice(5)) + '):false')
            .then(function (ok) { if (!ok && party && party.wv === wv) wv.loadURL(url); })
            .catch(function () { try { if (party && party.wv === wv) wv.loadURL(url); } catch (e) { /* nada */ } });
          return;
        } catch (e) { /* cae a loadURL */ }
      }
      try { party.wv.loadURL(url); } catch (e) { /* nada */ }
      return;
    }
    naviris.abrePestana(url, true);
    var intentos = 0;
    (function busca() {
      if (!party || party.wv) return;
      var wv = naviris.activeWebview();
      if (wv) { enlaza(wv); render(); glow(); return; }
      if (intentos++ < 20) setTimeout(busca, 100);
    })();
  }

  function onConsole(e) {
    if (!party || typeof e.message !== 'string' || e.message.indexOf('NAVPARTY|') !== 0) return;
    var m; try { m = JSON.parse(e.message.slice(9)); } catch (x) { return; }
    // Lo que hagas en OTRO video (mientras la pestaña no está en el del
    // anfitrión) es cosa tuya: no se difunde ni se narra.
    if (!enSintonia()) return;
    // Control exclusivo: las acciones de los invitados no se difunden (y el
    // siguiente latido del anfitrión las revierte). Aviso sin spamear.
    if (party.lock && !party.host) {
      if (Date.now() - (party.lockWarned || 0) > 5000) { party.lockWarned = Date.now(); logSys('Solo el anfitrión controla la reproducción'); }
      return;
    }
    send({ t: 'ev', kind: m.kind, time: m.time, at: Date.now() });
    narrate(m.kind, party.name, m.time);
  }
  function onRenav() {
    if (!party || !party.wv) return;
    inject(party.wv);
    // Cambio de video: si el anfitrión lo permite (o eres tú el anfitrión), al
    // abrir otro video se lleva a toda la sala. Con navLock activo, solo el
    // anfitrión puede; a los invitados el latido les devuelve al suyo.
    // `ultimoEp` ya se pone al SEGUIR un cambio remoto, así que ese no se
    // vuelve a difundir (antes había además un flag que se quedaba puesto y
    // se tragaba el siguiente cambio propio).
    var url = wvUrl();
    var ep = epIdOf(url);
    if (!ep || ep === party.ultimoEp) return;
    party.ultimoEp = ep;
    if (party.host || !party.navLock) {
      send({ t: 'ev', kind: 'nav', url: canonUrl(url), at: Date.now() });
      logAct(party.name, 'cambió el video de la sala');
    }
  }
  function onGone() { if (party) { leave(true); naviris.toast('Watch Party terminada: se cerró la pestaña'); } }

  function applyRemote(m) {
    if (!party) return;
    var who = m.from || 'Alguien';
    if (m.kind === 'nav') {
      // Sala cerrada: solo se sigue al anfitrión, y el anfitrión tampoco sigue a
      // nadie (el relay le pasa lo que no permite a los invitados para que
      // decida él). `m.host` lo pone el servidor al reenviar, así que es de fiar.
      if (party.navLock && !m.host) return;
      if (!urlSegura(m.url)) return;
      var want = epIdOf(m.url); if (!want) return;
      if (epIdOf(wvUrl()) === want) return;
      logAct(who, 'cambió el video de la sala');
      party.ultimoEp = want; party.objetivo = want; party.intento = Date.now(); marcaDesync(false);
      irA(m.url);
      return;
    }
    if (m.kind !== 'play' && m.kind !== 'pause' && m.kind !== 'seek') return;   // órdenes de otros clientes (el mando de MOOVIN)
    if (party.lock && !m.host) return;   // control exclusivo: solo cuenta el anfitrión
    narrate(m.kind, who, m.time);
    if (!party.wv || !enSintonia()) return;
    try { party.wv.executeJavaScript('window.__navPartyApply&&__navPartyApply(' + JSON.stringify({ kind: m.kind, time: m.time }) + ')').catch(function () {}); } catch (e) { /* nada */ }
  }
  /* Invitados: seguir el video del anfitrión (su URL viaja en el latido).
     Se navega UNA vez por destino. Si la pestaña no aterriza en él (Netflix
     sin sesión manda a /title/, un perfil sin elegir, un título que no existe
     en tu país), se avisa y queda el botón para reintentar: antes se volvía a
     cargar cada 15 s y no había forma de iniciar sesión ni de elegir perfil. */
  function syncEpisode(url) {
    if (!party || party.host || !urlSegura(url)) return;
    var want = epIdOf(url); if (!want) return;
    if (epIdOf(wvUrl()) === want) { party.objetivo = want; marcaDesync(false); return; }
    if (party.objetivo === want) {
      if (!party.desync && Date.now() - (party.intento || 0) > 12000) {
        marcaDesync(true);
        logSys('No se pudo abrir el video del anfitrión. Inicia sesión o elige tu perfil y toca «Ir al video del anfitrión»');
      }
      return;
    }
    party.objetivo = want; party.intento = Date.now(); marcaDesync(false);
    logSys('Abriendo el video del anfitrión…');
    irA(url);
  }
  function marcaDesync(v) { if (party && party.desync !== v) { party.desync = v; render(); } }
  function applyBeat(m) {
    if (!party || !party.wv || !enSintonia()) return;
    try { party.wv.executeJavaScript('window.__navPartyBeat&&__navPartyBeat(' + JSON.stringify({ time: m.time, paused: !!m.paused }) + ')').catch(function () {}); } catch (e) { /* nada */ }
  }
  function beatStart() {
    beatStop();
    var tick = function () {
      if (!party || !party.wv) return;
      // La URL se lee FUERA del executeJavaScript: al cambiar de episodio el
      // mundo JS de la página se destruye y la promesa se rompe, que es
      // justo el latido que llevaba la URL nueva. Se manda igual, con el
      // tiempo si se pudo consultar y sin él si no.
      var base = { t: 'beat', url: canonUrl(wvUrl()), tit: tituloLimpio(wvTitulo()).slice(0, 120), lock: !!party.lock, nlock: !!party.navLock, at: Date.now() };
      var mandado = false;
      var manda = function (st) {
        if (mandado || !party) return;
        mandado = true;
        if (st && st.has) { base.time = st.time; base.paused = st.paused; }
        base.at = Date.now();
        send(base);
      };
      try {
        party.wv.executeJavaScript('window.__navPartyState?__navPartyState():null')
          .then(manda).catch(function () { manda(null); });
      } catch (e) { manda(null); }
    };
    tick();
    beatTimer = setInterval(tick, 2000);
  }
  function beatStop() { if (beatTimer) { clearInterval(beatTimer); beatTimer = null; } }
  function randomCode() { var A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '', i; for (i = 0; i < 6; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
  // Identificador de ESTA sesión en la sala: al reconectar, el relay cierra el
  // socket viejo con el mismo sid en silencio (sin "salió" fantasma ni contar
  // dos veces a la misma persona).
  function nuevoSid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }
  /* Quién es el anfitrión lo decide el relay: al que crea la sala le da una
     clave que no ve nadie más, y con ella se vuelve a ser el anfitrión tras
     recargar (entrando con el código). Se guarda la de la última sala creada. */
  function claveDe(code) {
    try { var g = JSON.parse(localStorage.__navPartyClave || 'null'); return g && g.code === code && typeof g.clave === 'string' ? g.clave : ''; } catch (e) { return ''; }
  }
  function guardaClave(code, clave) { try { localStorage.__navPartyClave = JSON.stringify({ code: code, clave: clave }); } catch (e) { /* sin guardar */ } }
  // El papel que da el relay manda sobre el pedido: el anfitrión late y tiene
  // los permisos en el panel; si cambia, el panel se rehace al pintarse.
  function ponRol(host) {
    if (party.host !== host) { party.host = host; modoActual = null; }
    if (host) beatStart(); else beatStop();
  }

  function start(code, asHost) {
    var wv = naviris.activeWebview();
    // Crear una sala pide tener el video delante: es lo que va a ver la sala.
    // Unirse no: el video lo pone el anfitrión y se abre solo.
    if (asHost && (!wv || !activeSite())) { naviris.toast('Abre el video en ' + LISTA_SITIOS + ' y vuelve a intentarlo'); return; }
    leave(true);
    /* El nombre lo propone tu cuenta de Naviris, que es el que ya elegiste en
       el hub. Lo escrito a mano sigue mandando. */
    var name = (localStorage.__navPartyName || miCuenta().nombre
      || (asHost ? 'Anfitrión' : 'Invitado')).slice(0, 32);
    party = {
      code: code, host: asHost, wv: null, ws: null, sid: nuevoSid(),
      n: 1, gente: [], manda: '', status: 'Conectando…', ok: false, everOk: false, msgs: [], name: name,
      lock: false, navLock: true,          // por defecto SOLO el anfitrión cambia el video
      site: activeSite(), ultimoEp: null,
      hostUrl: '', hostTit: '',            // lo que ve el anfitrión (del latido)
      objetivo: null, intento: 0, desync: false,
      ultimoMsg: 0, conPong: false         // vigía de la conexión (ver abajo)
    };
    // El invitado se ata a la pestaña activa si es una página (aunque no sea
    // un sitio soportado: es la que va a navegar al video). Desde el hub no
    // hay pestaña: se abre una al llegar el primer latido.
    if (wv) enlaza(wv);

    /* El socket se abre aquí dentro para poder repetirlo: si se cae (el Durable
       Object se redespliega, el portátil se suspende, un bache de red) antes se
       quedaba la sala pintada con su código mientras ya no se sincronizaba
       nada, que por fuera se ve igual que "no me cambia el episodio". */
    var reintento = 0, reTimer = null;
    var miParty = party;
    /* Una conexión puede morir sin avisar (el portátil se suspende, cambia la
       wifi): el socket sigue "abierto", la sala dice "En la sala" y no se
       sincroniza nada. Cada VIVO_MS se manda un `ping`; el relay contesta
       `pong`. Si el relay ya contestó alguna vez y lleva MUERTO_MS sin llegar
       nada, se da el socket por muerto y se vuelve a entrar. Contra un relay
       que no contesta `pong` (el desplegado antes de noviembre de 2026) no se
       vigila: nunca se reconecta sin motivo. */
    var VIVO_MS = 15000, MUERTO_MS = 40000;
    var vigia = setInterval(function () {
      if (party !== miParty) { clearInterval(vigia); return; }
      var ws = party.ws;
      if (!ws || reTimer) return;
      if (ws.readyState >= 2) { reconecta(ws); return; }          // el onclose no llegó
      if (ws.readyState !== 1) return;
      if (party.conPong && Date.now() - party.ultimoMsg > MUERTO_MS) { reconecta(ws); return; }
      send({ t: 'ping' });
    }, VIVO_MS);
    /* Corte de una conexión que ya funcionó: se suelta ese socket y se vuelve
       a entrar sola con espera creciente. Si NUNCA llegó a conectar no se
       reintenta: se avisa y se vuelve a entrar a mano (el addon ya exige
       2.8.0, así que no es el CSP viejo: es la red o el relay). */
    function reconecta(ws) {
      if (!party || party.ws !== ws) return;
      party.ws = null; party.ok = false; beatStop();
      try { ws.close(); } catch (e) { /* ya cerrado */ }
      if (!party.everOk) { party.status = 'No se pudo conectar con la sala. Revisa tu conexión y vuelve a intentarlo.'; render(); return; }
      reintento++;
      var espera = Math.min(30000, 1000 * Math.pow(2, reintento - 1));
      party.status = 'Reconectando…';
      if (reTimer) clearTimeout(reTimer);
      reTimer = setTimeout(function () { reTimer = null; abreSocket(); }, espera);
      render();
    }
    function abreSocket() {
      if (party !== miParty) return;
      var ws;
      try { ws = new WebSocket(SERVER); } catch (e) {
        // El CSP del renderer puede vetar la conexión (Naviris < 2.7.3-dev.12).
        party.status = 'Sin conexión con el servidor. Actualiza Naviris.';
        naviris.toast('Watch Party no puede conectar: actualiza Naviris');
        render(); glow(); return;
      }
      party.ws = ws;
      ws.onopen = function () {
        party.ultimoMsg = Date.now();
        var volvia = reintento > 0;
        reintento = 0;
        /* La foto va UNA vez al entrar, nunca en cada mensaje (serían
           kilobytes por latido). El relay no reenvía el join: a los demás les
           llega por el `perfil` que se manda al recibir `joined`. */
        var yo = miCuenta();
        var clave = claveDe(code);
        var join = { t: 'join', room: code, name: name, host: asHost || !!clave, sid: party.sid };
        if (clave) join.clave = clave;
        if (volvia) join.again = true;
        if (yo.foto) join.foto = yo.foto;
        send(join);
      };
      ws.onmessage = function (ev) {
        if (!party || party.ws !== ws) return;
        party.ultimoMsg = Date.now();
        var m; try { m = JSON.parse(ev.data); } catch (x) { return; }
        if (m.t === 'pong') { party.conPong = true; return; }
        // El avatar viaja en TODO mensaje (join/ev/beat/chat), así que se
        // aprende de cualquiera de ellos; la foto, del `perfil` que manda cada
        // quien al entrar (pesa). Quién lo manda lo dice `from`, que pone el
        // relay: un `who` escrito por otro cliente no vale (solo en `peers`,
        // que lo arma el relay).
        var quien = m.t === 'peers' ? m.who : m.from;
        if (quien && m.av) apuntaAv(quien, m.av);
        if (quien && m.foto) apuntaFoto(quien, m.foto);
        if (m.from) apuntaGente(m.from, m.host === true);
        if (m.t === 'perfil' && quien && fotos[quien]) repintaCara(quien);
        if (m.t === 'joined') {
          party.gente = [];   // al volver tras un corte, la lista vieja ya no vale
          var volvia = party.everOk;
          party.ok = true; party.everOk = true; party.n = m.n; party.status = 'En la sala';
          // Un relay anterior a la clave no la manda y repite el `host` pedido.
          if (m.host && typeof m.clave === 'string' && m.clave) guardaClave(code, m.clave);
          if (volvia) logSys('Conexión recuperada');
          else if (asHost && m.host) {
            logAct(party.name, 'creó la sala');
            logSys('Toca el código para copiarlo y compartirlo');
          } else {
            logAct(party.name, 'se unió a la sala');
            logSys(m.host ? 'Vuelves a ser el anfitrión de esta sala'
              : asHost ? 'Esta sala ya tiene anfitrión: entras como invitado' : 'El anfitrión marca el ritmo');
          }
          ponRol(!!m.host);
          mandaPerfil();
        }
        else if (m.t === 'rol' && !m.host && party.host) {
          // Volviste como anfitrión desde otro sitio con la clave: aquí ya no lo eres.
          ponRol(false);
          logSys('Volviste a la sala como anfitrión desde otro sitio: aquí sigues como invitado');
        }
        else if (m.t === 'peers') {
          party.n = m.n;
          // Al que acaba de entrar le llega la foto de los que ya estaban.
          if (m.joined && m.who) { apuntaGente(m.who); logAct(m.who, m.again ? 'volvió a conectarse' : 'se unió a la sala'); mandaPerfil(); }
          else if (m.left && m.who) { quitaGente(m.who); logAct(m.who, 'salió de la sala'); }
        }
        else if (m.t === 'ev') applyRemote(m);
        else if (m.t === 'beat') {
          // El latido solo vale del anfitrión: `host` lo pone el relay, así que
          // otro invitado no puede mandar uno falso (pausar o mover a todos).
          if (!party.host && m.host) {
            var hadLock = !!party.lock; party.lock = !!m.lock;
            if (party.lock !== hadLock) logSys(party.lock ? 'El anfitrión activó el control exclusivo' : 'El anfitrión desactivó el control exclusivo');
            var hadNav = !!party.navLock; party.navLock = m.nlock !== false;
            if (party.navLock !== hadNav) logSys(party.navLock ? 'Ahora solo el anfitrión puede cambiar el video' : 'Ahora cualquiera puede cambiar el video');
            if (urlSegura(m.url)) party.hostUrl = m.url;
            party.hostTit = typeof m.tit === 'string' ? m.tit.slice(0, 120) : '';
            // Al entrar se va SIEMPRE a lo que ve el anfitrión. Después, con la
            // sala cerrada el latido te devuelve a su video; abierta, el video
            // lo manda quien lo haya cambiado (llega como `nav`).
            if (party.navLock || !party.objetivo) syncEpisode(m.url);
            if (typeof m.time === 'number') applyBeat(m);
          }
        }
        else if (m.t === 'chat') logChat(m.from || '?', String(m.msg || ''));
        else if (m.t === 'error') party.status = 'Error: ' + m.msg;
        render(); glow();
      };
      ws.onclose = function () { reconecta(ws); };
      ws.onerror = function () { if (party && party.ws === ws) { party.ok = false; party.status = party.everOk ? 'Sin conexión con el servidor' : 'No se pudo conectar con la sala. Revisa tu conexión y vuelve a intentarlo.'; render(); } };
      render(); glow();
    }
    party.paraReconexion = function () { clearInterval(vigia); if (reTimer) { clearTimeout(reTimer); reTimer = null; } };
    abreSocket();
  }
  function leave(silent) {
    if (!party) return;
    beatStop();
    try { party.paraReconexion && party.paraReconexion(); } catch (e) { /* nada */ }
    desenlaza();
    try { party.ws && party.ws.close(); } catch (e) { /* nada */ }
    party = null;
    if (!silent) naviris.toast('Saliste de la sala');
    render(); glow();
  }

  /* ---------- Render del panel ----------
     La estructura se construye SOLO al cambiar de modo (dentro/fuera de sala)
     y lo demás se actualiza en su sitio, sin recrear inputs ni botones (si se
     recrean, el chat pierde el foco y los clics a medias se pierden). */
  var body = panel.querySelector('#nvp-body');
  var ui = {}, modoActual = null;

  function render(force) {
    if (panel.classList.contains('hidden')) return;
    var modo = party ? 'dentro' : 'fuera';
    if (modo === modoActual && !force) { actualizar(); return; }
    modoActual = modo; ui = {};
    construir();
    actualizar();
  }
  // Refresca solo los datos: nada de recrear inputs ni botones.
  function actualizar() {
    var site = activeSite();
    if (modoActual === 'fuera') {
      if (ui.hint) ui.hint.textContent = site
        ? 'La sala usará ' + (SITIOS[site] || '') + ' en esta pestaña.'
        : 'Para crear una sala, abre antes el video en ' + LISTA_SITIOS + '. Para unirte basta el código: el video se abre solo.';
      if (ui.crear) ui.crear.disabled = !site;
      return;
    }
    if (!party) return;
    pintaGente();
    if (ui.estado) {
      ui.estado.className = 'nvp-status' + (party.ok ? '' : ' err');
      ui.estado.textContent = party.n + (party.n === 1 ? ' persona' : ' personas')
        + ' · ' + (party.host ? 'eres el anfitrión' : 'invitado') + ' · ' + party.status;
    }
    if (ui.viendo) {
      var texto = '';
      if (party.wv && enSintonia()) { var t = tituloLimpio(wvTitulo() || wvUrl()); if (t) texto = 'Viendo: ' + t; }
      else if (party.hostTit || party.hostUrl) texto = 'El anfitrión ve: ' + (party.hostTit || party.hostUrl);
      ui.viendo.textContent = texto;
      ui.viendo.style.display = texto ? '' : 'none';
    }
    if (ui.ir) ui.ir.classList.toggle('visible', !!party.desync && !!party.hostUrl);
    if (ui.lock) ponPermiso(ui.lock, party.lock);
    if (ui.navLock) ponPermiso(ui.navLock, party.navLock);
    pintarChat();
  }
  function ponPermiso(cb, si) { cb.checked = !!si; cb.parentNode.querySelector('b').textContent = si ? 'Solo tú' : 'Todos'; }
  function copia(texto, aviso) { navigator.clipboard.writeText(texto).then(function () { naviris.toast(aviso); }).catch(function () {}); }
  function pintaGente() {
    if (!ui.gente) return;
    var lista = [party.name].concat(party.gente), faltan = Math.max(0, party.n - lista.length);
    var firma = JSON.stringify([lista, faltan, party.host, party.manda, lista.map(function (w) { return avs[w] || (fotos[w] || '').length; })]);
    if (firma === ui.firmaGente) return;   // nada de rehacer botones bajo el ratón
    ui.firmaGente = firma;
    var ficha = function (cara, nombre, pie, tag) {
      var p = document.createElement(tag || 'div'); p.className = 'nvp-p';
      var b = document.createElement('b'); b.textContent = nombre;
      p.appendChild(cara); p.appendChild(b); p.appendChild(document.createTextNode(pie));
      return p;
    };
    var redondo = function (texto, icono) {
      var s = document.createElement('span'); s.className = 'nvp-mas';
      if (icono) s.innerHTML = icono; else s.textContent = texto;
      return s;
    };
    var todos = lista.map(function (w, i) {
      var manda = i ? !party.host && w === party.manda : party.host;
      var p = ficha(avatar(w), i ? w : 'Tú', manda ? 'Anfitrión' : 'Invitado'); p.title = w; return p;
    });
    if (faltan) todos.push(ficha(redondo('+' + faltan), 'Más', 'En la sala'));
    var inv = ficha(redondo('', ICON_MAS), 'Invitar', '', 'button'); inv.type = 'button'; inv.title = 'Copiar una invitación con el código';
    inv.addEventListener('click', function () { copia('Vamos a ver algo a la vez en Naviris. Abre Watch Party y únete con el código ' + party.code, 'Invitación copiada: pégala en el chat que quieras'); });
    todos.push(inv);
    ui.gente.replaceChildren.apply(ui.gente, todos);
  }
  function avatar(who) {
    var av = document.createElement('span'); av.className = 'nvp-av'; av.dataset.who = who || '';
    /* La foto manda: la tuya sale de tu cuenta de Naviris y la de los demás
       de lo que mandaron al entrar. Después el avatar del elenco de MOOVIN,
       y en último lugar la inicial de siempre. */
    var foto = (party && who === party.name) ? miCuenta().foto : fotos[who];
    if (fotoValida(foto)) {
      var f = document.createElement('img');
      f.src = foto; f.alt = '';
      f.addEventListener('error', function () { av.innerHTML = ''; pintaInicial(av, who); });
      av.appendChild(f);
      return av;
    }
    var id = avs[who];
    if (id && AVATARES.indexOf(id) !== -1) {
      var img = document.createElement('img');
      img.src = 'https://moovin.live/avatares/' + id + '.svg';
      img.alt = '';
      // Si no carga (sin red, o el archivo ya no está) se cae a la inicial.
      img.addEventListener('error', function () { av.innerHTML = ''; pintaInicial(av, who); });
      av.appendChild(img);
      return av;
    }
    pintaInicial(av, who);
    return av;
  }
  function pintaInicial(av, who) {
    av.style.background = nameColor(who);
    av.textContent = (who || '?').trim().charAt(0).toUpperCase() || '?';
  }
  // La foto llega justo después del "se unió", que ya se pintó con la inicial:
  // se cambian las caras de esa persona que ya están en el chat.
  function repintaCara(who) {
    if (!ui.chat) return;
    panel.querySelectorAll('.nvp-av').forEach(function (el) { if (el.dataset.who === who) el.replaceWith(avatar(who)); });
  }
  // Chat incremental: solo añade lo nuevo (no se rehace, así no se pierde el
  // scroll ni el foco mientras escribes). Mensajes seguidos de la misma
  // persona se agrupan bajo su avatar.
  function pintarChat() {
    if (!ui.chat || !party) return;
    if (ui.pintados > party.msgs.length) { ui.chat.innerHTML = ''; ui.pintados = 0; ui.grp = null; ui.lastWho = null; }
    if (!party.msgs.length) {
      if (!ui.vacio) {
        ui.vacio = document.createElement('div'); ui.vacio.className = 'nvp-empty';
        ui.vacio.textContent = 'Aún no hay mensajes.' + String.fromCharCode(10) + 'Saluda a la sala.';
        ui.chat.appendChild(ui.vacio);
      }
      return;
    }
    if (ui.vacio) { ui.vacio.remove(); ui.vacio = null; }
    var pegado = ui.chat.scrollHeight - ui.chat.scrollTop - ui.chat.clientHeight < 40;
    for (var i = ui.pintados || 0; i < party.msgs.length; i++) {
      var m = party.msgs[i];
      // Lo que pasa en la sala (entró, pausó…) va centrado, sin cara.
      if (m.sys || m.act) {
        ui.grp = null; ui.lastWho = null;
        var sysLine = document.createElement('div'); sysLine.className = 'nvp-sys';
        var sp = document.createElement('span'); sp.textContent = m.act ? m.who + ' ' + m.text : m.text; sysLine.appendChild(sp);
        ui.chat.appendChild(sysLine);
        continue;
      }
      var nuevoGrupo = !ui.grp || m.who !== ui.lastWho || (m.t || 0) - (ui.lastT || 0) > 180000;
      if (nuevoGrupo) {
        var mio = m.who === party.name;
        var msg = document.createElement('div'); msg.className = 'nvp-msg' + (mio ? ' nvp-yo' : '');
        if (!mio) msg.appendChild(avatar(m.who));
        var mb = document.createElement('div'); mb.className = 'nvp-mb';
        var who = document.createElement('div'); who.className = 'nvp-who'; who.textContent = m.who;
        if (!mio) mb.appendChild(who);
        msg.appendChild(mb);
        ui.chat.appendChild(msg);
        ui.grp = mb;
      }
      var tx = document.createElement('div'); tx.className = 'nvp-tx'; tx.textContent = m.text;
      ui.grp.appendChild(tx);
      ui.lastWho = m.who; ui.lastT = m.t || 0;
    }
    ui.pintados = party.msgs.length;
    if (pegado) ui.chat.scrollTop = ui.chat.scrollHeight;
  }

  function nodo(tag, clase, texto) { var e = document.createElement(tag); if (clase) e.className = clase; if (texto) e.textContent = texto; return e; }
  function carta(izq, der) {
    var c = nodo('div', 'nvp-carta'), m = nodo('div', 'nvp-marca'), f = nodo('div', 'nvp-fila');
    m.innerHTML = ICON_EYE; m.appendChild(document.createTextNode('Watch Party'));
    f.appendChild(izq); f.appendChild(der); c.appendChild(m); c.appendChild(f);
    return c;
  }
  // Un permiso del anfitrión: un botón de dos posiciones («Todos» / «Solo tú»).
  function permiso(nombre, titulo, si, alCambiar) {
    var l = nodo('label', 'nvp-lock', nombre), cb = document.createElement('input'); l.title = titulo;
    cb.type = 'checkbox'; cb.setAttribute('aria-label', titulo);
    l.appendChild(nodo('b')); l.appendChild(cb); ponPermiso(cb, si);
    cb.addEventListener('change', function () { ponPermiso(cb, cb.checked); alCambiar(cb.checked); });
    return cb;
  }
  function construir() {
    body.innerHTML = '';
    var site = activeSite();
    if (!party) {
      var setup = nodo('div', 'nvp-setup'), campos = nodo('div', 'nvp-campos');
      var nameIn = nodo('input', 'nvp-in'); nameIn.id = 'nvp-name'; nameIn.maxLength = 32;
      nameIn.placeholder = 'Cómo te verán en la sala'; nameIn.value = localStorage.__navPartyName || '';
      nameIn.addEventListener('change', function () { localStorage.__navPartyName = nameIn.value.trim(); });
      var go = nodo('button', 'nvp-pild nvp-cta', 'Crear sala'); go.disabled = !site;
      go.addEventListener('click', function () { localStorage.__navPartyName = nameIn.value.trim(); start(randomCode(), true); });
      ui.crear = go; setup.appendChild(carta(nodo('div', 't', 'Ver juntos'), go));
      campos.appendChild(nodo('div', 'nvp-lbl', 'Tu nombre'));
      var nameRow = nodo('div', 'nvp-row'); nameRow.appendChild(nameIn); campos.appendChild(nameRow);
      campos.appendChild(nodo('div', 'nvp-lbl', '¿Te pasaron un código?'));
      var joinRow = nodo('div', 'nvp-row');
      var codeIn = nodo('input', 'nvp-in code'); codeIn.id = 'nvp-codein'; codeIn.maxLength = 12; codeIn.placeholder = 'Código de la sala';
      var joinBtn = nodo('button', 'nvp-btn', 'Unirse'); ui.unirse = joinBtn;
      var doJoin = function () {
        var c = codeIn.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!c) return;
        localStorage.__navPartyName = nameIn.value.trim(); start(c, false);
      };
      joinBtn.addEventListener('click', doJoin);
      codeIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') doJoin(); });
      joinRow.appendChild(codeIn); joinRow.appendChild(joinBtn); campos.appendChild(joinRow);
      ui.hint = nodo('div', 'nvp-hint'); campos.appendChild(ui.hint);
      setup.appendChild(campos); body.appendChild(setup);
    } else {
      // La tarjeta con el código; debajo, la gente, el estado y los permisos.
      var copiaCodigo = function () { copia(party.code, 'Código copiado: ' + party.code); };
      var code = nodo('button', 'nvp-code' + (party.code.length > 7 ? ' largo' : ''), party.code); code.title = 'Copiar el código de la sala';
      code.addEventListener('click', copiaCodigo);
      var cp = nodo('button', 'nvp-pild'); cp.innerHTML = ICON_COPY; cp.appendChild(document.createTextNode('Copiar'));
      cp.addEventListener('click', copiaCodigo);
      body.appendChild(carta(code, cp));
      ui.gente = nodo('div', 'nvp-gente'); body.appendChild(ui.gente);
      var room = nodo('div', 'nvp-room');
      ui.estado = nodo('div', 'nvp-status'); room.appendChild(ui.estado);
      ui.viendo = nodo('div', 'nvp-watch'); room.appendChild(ui.viendo);
      var ops = nodo('div', 'nvp-ops');
      if (!party.host) {
        // Solo sale cuando la pestaña no llegó al video del anfitrión.
        var ir = nodo('button', 'nvp-ir', 'Ir al video del anfitrión');
        ir.addEventListener('click', function () {
          if (!party || !party.hostUrl) return;
          party.objetivo = epIdOf(party.hostUrl); party.intento = Date.now(); marcaDesync(false);
          logSys('Abriendo el video del anfitrión…');
          irA(party.hostUrl);
        });
        room.appendChild(ir); ui.ir = ir;
      } else {
        // Dos permisos distintos: quién controla la reproducción y quién puede
        // cambiar el video que ve la sala.
        ui.lock = permiso('Play y pausa', 'Que solo tú puedas dar play, pausar y saltar', party.lock, function (si) {
          party.lock = si; logSys(si ? 'Control exclusivo: solo tú puedes dar play, pausar y saltar' : 'Control exclusivo desactivado: todos pueden controlar');
        });
        ui.navLock = permiso('Cambiar video', 'Que solo tú puedas cambiar el video de la sala', party.navLock, function (si) {
          party.navLock = si; logSys(si ? 'Solo tú puedes cambiar el video de la sala' : 'Cualquiera puede cambiar el video de la sala');
        });
        ops.appendChild(ui.lock.parentNode); ops.appendChild(ui.navLock.parentNode);
      }
      var lv = nodo('button', 'nvp-leave' + (party.host ? '' : ' solo'), 'Salir');
      lv.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); leave(false); });
      ops.appendChild(lv); room.appendChild(ops);
      body.appendChild(room);
      // Chat a toda altura + entrada fija abajo.
      var chat = document.createElement('div'); chat.className = 'nvp-chat';
      body.appendChild(chat);
      ui.chat = chat; ui.pintados = 0; ui.grp = null; ui.lastWho = null; ui.lastT = 0;
      var compose = document.createElement('div'); compose.className = 'nvp-compose';
      var chatIn = document.createElement('input'); chatIn.id = 'nvp-chatin'; chatIn.className = 'nvp-in'; chatIn.maxLength = 300; chatIn.placeholder = 'Escribe a la sala';
      var sendBtn = document.createElement('button'); sendBtn.className = 'nvp-send'; sendBtn.title = 'Enviar';
      sendBtn.innerHTML = ICON_SEND;
      // Se vacía el campo ANTES de registrar el mensaje: logChat dispara el
      // repintado del chat y con el orden inverso el texto se quedaba escrito.
      var doChat = function () {
        var msg = chatIn.value.trim(); if (!msg || !party) return;
        // Sin conexión, send() lo tiraría: el texto se queda en el campo.
        if (!party.ok) { logSys('Sin conexión: el mensaje no se envió'); return; }
        chatIn.value = '';
        send({ t: 'chat', msg: msg });
        logChat(party.name, msg);
        chatIn.focus();
      };
      sendBtn.addEventListener('click', doChat);
      chatIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); doChat(); } });
      compose.appendChild(chatIn); compose.appendChild(sendBtn); body.appendChild(compose);
    }
  }

  /* ---------- Botón del sidebar + color por sitio ---------- */
  naviris.registerTool({
    id: ID,
    label: 'Watch Party — ver a la vez con amigos',
    icon: 'eye-fill',
    onClick: function () { togglePanel(); }
  });
  var btn = document.getElementById(BTN_ID);
  if (btn) btn.innerHTML = ICON_EYE;

  function glow() {
    var b = document.getElementById(BTN_ID); if (!b) return;
    // El botón mantiene SIEMPRE el color de la plataforma; con sala activa se
    // añade un punto con el realce del tema en la esquina en vez de teñirlo todo.
    var site = activeSite() || (party && party.site) || null;
    b.classList.toggle('nvp-live', !!party);
    b.classList.toggle('nvp-netflix', site === 'netflix');
    b.classList.toggle('nvp-crunchy', site === 'crunchy');
    b.classList.toggle('nvp-disney', site === 'disney');
    b.classList.toggle('nvp-hbo', site === 'hbo');
    b.classList.toggle('nvp-youtube', site === 'youtube');
    b.classList.toggle('nvp-iris', site === 'iris');
  }
  // Sondeo ligero (2 s): la API de addons no expone eventos de navegación. Si el
  // addon se quita/pausa (botón fuera del DOM), se limpia todo solo.
  var glowTimer = setInterval(function () {
    if (!document.getElementById(BTN_ID)) {
      clearInterval(glowTimer); leave(true);
      panel.remove(); css.remove();
      return;
    }
    glow();
    if (!panel.classList.contains('hidden')) render();
  }, 2000);

  // Panel acoplado: se abre y se cierra solo desde su botón o la X (nada de
  // cerrarse al hacer clic fuera: el chat convive con el video, como Teleparty).
  // Abre y cierra de golpe: animar el ancho remaquetaba la página del video en
  // cada fotograma.
  function togglePanel(force) {
    var open = force !== undefined ? force : panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !open);
    if (open) render(true);
  }
  panel.querySelector('#nvp-close').addEventListener('click', function () { togglePanel(false); });

  glow();
})();
