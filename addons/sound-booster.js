/* Naviris addon: Sound Booster v1.1.0
   Amplifica el volumen de la pestaña activa por encima del 100% (hasta 500%)
   con la Web Audio API (GainNode). Una sola línea: icono, barra que se
   arrastra y número; el tramo del tope va en color de acento. */
(function () {
  let pop = null;
  let btnRef = null;
  // El nivel de la pestaña activa: cada pestaña lleva el suyo y se lee al abrir
  // el panel (un nivel global guardado enseñaba "300%" en una pestaña al 100%).
  let level = 100;

  // Colores del tema, con el valor de siempre de respaldo: el panel se ve como el
  // resto de Naviris en los temas claros y no mete lila en el monocromo.
  const T = { line2: 'var(--line-2, #2c2c32)', text: 'var(--text, #ececef)', muted: 'var(--muted, #8b8d94)', dim: 'var(--dim, #5c5e64)', realce: 'var(--realce, #b98cff)' };
  // El tope, en el acento del tema; lo demás, en el color del texto (más apagado si el acento ya es blanco).
  // Los dos nombres son de la 3.0.2: en las versiones anteriores, el realce y el texto de siempre.
  const ACENTO = 'var(--acento-linea, var(--realce, #3f74ff))', BARRA = 'var(--junto-al-acento, ' + T.text + ')';
  const TOPE = 80;   // desde qué punto de la barra (en %) es "el tope"

  // Código que se inyecta en la página: crea un AudioContext con un GainNode y
  // encamina cada <video>/<audio> por él. gain 1 = 100%. createMediaElementSource
  // solo se puede llamar una vez por elemento (por eso el WeakSet).
  // Un medio de OTRO origen sin CORS no se engancha: Chromium lo pasaría a
  // Web Audio en silencio y no tiene vuelta atrás (solo recargando). Si no
  // queda ninguno que amplificar, se devuelve "unsupported" y sale el aviso.
  // Los medios que aparecen después se enganchan al dar play, con un solo
  // listener (antes un observer sobre todo el DOM, para siempre).
  function applyCode(gain) {
    return '(function(){try{' +
      'if(!window.__navBoost){var C=window.AudioContext||window.webkitAudioContext;if(!C)return "unsupported";' +
      'var ctx=new C();var g=ctx.createGain();g.connect(ctx.destination);' +
      'window.__navBoost={ctx:ctx,gain:g,seen:new WeakSet(),n:0,ajeno:false};' +
      'var sirve=function(el){if(el.srcObject)return true;var u=el.currentSrc;if(!u)return false;if(el.crossOrigin!=null||/^(blob|data):/.test(u))return true;' +
      'try{return new URL(u,location.href).origin===location.origin}catch(e){return false}};' +
      'var engancha=function(el){var B=window.__navBoost;if(!el||!/^(VIDEO|AUDIO)$/.test(el.tagName)||B.seen.has(el))return;' +
      'if(!sirve(el)){if(el.currentSrc)B.ajeno=true;return}' +
      'try{var s=B.ctx.createMediaElementSource(el);s.connect(B.gain);B.seen.add(el);B.n++}catch(e){}};' +
      'var hook=function(){document.querySelectorAll("video,audio").forEach(engancha)};' +
      'window.__navBoost.hook=hook;hook();' +
      'document.addEventListener("play",function(e){engancha(e.target)},true);}' +
      'var B=window.__navBoost;B.hook();' +
      'if(B.ctx.state==="suspended"){B.ctx.resume();}' +
      'if(!B.n&&B.ajeno){B.gain.gain.value=1;return "unsupported";}' +
      'B.gain.gain.value=' + (gain / 100) + ';' +
      'return "ok";}catch(e){return "error:"+e.message;}})()';
  }

  async function apply() {
    const wv = naviris.activeWebview();
    if (!wv) { naviris.toast('Abre una página con audio o video'); return; }
    try {
      const r = await wv.executeJavaScript(applyCode(level));
      // Sin nada que amplificar, la pestaña se queda al 100% y el panel lo dice.
      if (r === 'unsupported') { naviris.toast('Esta página no permite amplificar el audio'); level = 100; render(); pintaBoton(); }
    } catch (e) { /* nada */ }
  }

  // Desde el deslizador no se rehace el panel: sustituía el <input> a cada paso
  // y el arrastre (o el foco, con el teclado) se perdía. Se pinta en su sitio.
  function setLevel(v, desdeDeslizador) {
    level = Math.max(100, Math.min(500, Math.round(v)));
    apply();
    if (desdeDeslizador) pintaNivel(); else render();
    pintaBoton();
  }
  function pintaNivel() {
    if (!pop) return;
    const v = 8 + (level - 100) / 400 * 92;   // al 100 % queda un resto de barra: es volumen normal, no silencio
    pop.querySelector('.nvb-si').style.width = Math.min(v, TOPE) + '%';
    pop.querySelector('.nvb-top').style.setProperty('--v', Math.max(0, (v - TOPE) / (100 - TOPE) * 100) + '%');
    const p = pop.querySelector('#nvb-pct'); p.textContent = level + '%'; p.classList.toggle('max', level >= 500);
  }
  function pintaBoton() {
    const b = document.getElementById('adt-sound-booster');
    if (b) b.style.color = level > 100 ? T.realce : '';
  }
  async function nivelDeLaPestana() {
    const wv = naviris.activeWebview();
    if (!wv) return 100;
    try {
      const v = await wv.executeJavaScript('window.__navBoost ? Math.round(window.__navBoost.gain.gain.value * 100) : 100');
      return Math.max(100, Math.min(500, Math.round(+v) || 100));
    } catch (e) { return 100; }
  }

  function closePop() { if (pop) { pop.remove(); pop = null; document.removeEventListener('mousedown', onAway, true); } }
  function onAway(e) { if (pop && !pop.contains(e.target) && (!btnRef || !btnRef.contains(e.target))) closePop(); }

  const CSS = '#nvb-pop{position:fixed;z-index:99999;width:320px;box-sizing:border-box;display:flex;align-items:center;gap:13px;padding:16px;border-radius:12px;background:var(--bg-3,#17171b);border:1px solid ' + T.line2 + ';box-shadow:0 16px 44px var(--shadow-pop,rgba(0,0,0,.55));color:' + T.text + '}' +
    '#nvb-pop svg{width:22px;height:22px;display:block;flex:none}' +
    '#nvb-pop .nvb-m{position:relative;flex:1;height:36px;border-radius:9px;overflow:hidden;background:var(--acento-riel,color-mix(in srgb,' + T.text + ' 13%,transparent))}#nvb-pop .nvb-m:focus-within{outline:2px solid var(--focus,#4c4c4c);outline-offset:3px}' +
    '#nvb-pop .nvb-si{position:absolute;inset:0 auto 0 0;background:' + BARRA + '}' +
    '#nvb-pop .nvb-top{position:absolute;inset:0 0 0 ' + TOPE + '%;background:linear-gradient(90deg,' + ACENTO + ' var(--v),color-mix(in srgb,' + ACENTO + ' var(--acento-espera, 45%),transparent) var(--v))}' +
    '#nvb-range{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:ew-resize}' +
    '#nvb-pct{min-width:55px;text-align:right;font-size:18px;font-weight:650;letter-spacing:-.01em;font-variant-numeric:tabular-nums}#nvb-pct.max{color:' + ACENTO + '}';
  function render() {
    if (!pop) return;
    pop.innerHTML = '<style>' + CSS + '</style>' + window.icon('speaker-wave') +
      '<div class="nvb-m"><i class="nvb-si"></i><i class="nvb-top"></i><input id="nvb-range" type="range" min="100" max="500" step="10" value="' + level + '" aria-label="Volumen de esta pestaña"></div>' +
      '<span id="nvb-pct"></span>';
    pop.querySelector('#nvb-range').addEventListener('input', (e) => setLevel(+e.target.value, true));
    pintaNivel();
  }

  function openPop(btn) {
    if (pop) { closePop(); return; }
    btnRef = btn;
    const r = btn.getBoundingClientRect();
    pop = document.createElement('div');
    pop.id = 'nvb-pop';
    pop.style.left = Math.round(r.right + 10) + 'px';
    document.body.appendChild(pop);
    document.addEventListener('mousedown', onAway, true);
    render();
    pop.style.top = Math.round(Math.max(8, Math.min(r.top, innerHeight - pop.offsetHeight - 12))) + 'px';
  }

  naviris.registerTool({
    id: 'sound-booster',
    label: 'Sound Booster — amplifica el volumen de la pestaña',
    icon: 'speaker-wave',
    onClick: async (btn) => {
      if (!pop) { level = await nivelDeLaPestana(); pintaBoton(); }
      openPop(btn);
    }
  });
})();
