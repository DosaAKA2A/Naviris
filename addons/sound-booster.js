/* Naviris addon: Sound Booster v1.1.0
   Amplifica el volumen de la pestaña activa por encima del 100% (hasta 500%)
   con la Web Audio API (GainNode). Un medidor de barras que se arrastra y
   niveles rápidos; el tramo del tope va en color de acento. */
(function () {
  let pop = null;
  let btnRef = null;
  // El nivel de la pestaña activa: cada pestaña lleva el suyo y se lee al abrir
  // el panel (un nivel global guardado enseñaba "300%" en una pestaña al 100%).
  let level = 100;

  // Colores del tema, con el valor de siempre de respaldo: el panel se ve como el
  // resto de Naviris en los temas claros y no mete lila en el monocromo.
  const T = { line2: 'var(--line-2, #2c2c32)', text: 'var(--text, #ececef)', muted: 'var(--muted, #8b8d94)', dim: 'var(--dim, #5c5e64)', realce: 'var(--realce, #b98cff)' };
  // El acento del rediseño (el mismo azul de Watch Party y Rat Tool). Pendiente: el del tema elegido.
  const ACENTO = '#3f74ff';
  const BARRAS = 33, TOPE = 5;   // barras del medidor y cuántas son "el tope"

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
    const tope = level >= 500, llenas = Math.round((level - 100) / 400 * (BARRAS - 1)) + 1;
    pop.style.setProperty('--nvb-c', tope ? ACENTO : T.text);
    pop.querySelector('#nvb-pct').firstChild.data = level;
    pop.querySelector('#nvb-est').textContent = tope ? 'Al máximo' : level > 100 ? 'Más alto de lo normal' : 'Volumen normal';
    pop.querySelectorAll('.nvb-b').forEach((b, k) => b.classList.toggle('si', k < llenas));
    pop.querySelectorAll('[data-nvb]').forEach((b) => b.classList.toggle('si', +b.dataset.nvb === level));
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

  const CSS = '#nvb-pop{position:fixed;z-index:99999;width:300px;padding:14px;box-sizing:border-box;border-radius:12px;background:var(--bg-3,#17171b);border:1px solid ' + T.line2 + ';box-shadow:0 16px 44px var(--shadow-pop,rgba(0,0,0,.55));color:' + T.text + ';--nvb-f:color-mix(in srgb,' + T.text + ' 9%,transparent)}' +
    '#nvb-pop .nvb-t{display:flex;align-items:center;gap:9px;font-size:14px;font-weight:650}#nvb-pop .nvb-t svg{width:17px;height:17px;display:block}' +
    '#nvb-pop .nvb-n{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:14px 0 10px}#nvb-pct{font-size:44px;line-height:1;font-weight:650;letter-spacing:-.045em;font-variant-numeric:tabular-nums;color:var(--nvb-c)}#nvb-pct small{font-size:20px;margin-left:4px;letter-spacing:0}#nvb-est{font-size:12px;color:' + T.muted + '}' +
    '#nvb-pop .nvb-m{position:relative;display:flex;align-items:flex-end;gap:3px;height:54px;border-radius:6px}#nvb-pop .nvb-b{flex:1;border-radius:2px;background:color-mix(in srgb,' + T.text + ' 17%,transparent)}#nvb-pop .nvb-b.si{background:' + T.text + '}#nvb-pop .nvb-b.top{background:color-mix(in srgb,' + ACENTO + ' 42%,transparent)}#nvb-pop .nvb-b.top.si{background:' + ACENTO + '}' +
    '#nvb-range{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:ew-resize}#nvb-pop .nvb-m:focus-within{outline:2px solid var(--focus,#4c4c4c);outline-offset:5px}' +
    '#nvb-pop .nvb-q{display:flex;gap:6px;margin-top:14px}#nvb-pop .nvb-q button{flex:1;height:36px;padding:0;border:0;border-radius:8px;background:var(--nvb-f);color:' + T.text + ';font:600 12.5px/1 inherit;font-family:inherit;cursor:pointer}#nvb-pop .nvb-q button:hover{background:color-mix(in srgb,' + T.text + ' 15%,transparent)}' +
    '#nvb-pop .nvb-q button.si{background:' + T.text + ';color:var(--bg,#0b0b0d)}#nvb-pop .nvb-q button.max{background:color-mix(in srgb,' + ACENTO + ' 24%,transparent)}#nvb-pop .nvb-q button.max.si{background:' + ACENTO + ';color:#fff}' +
    '#nvb-pop .nvb-p{margin-top:11px;font-size:11px;line-height:1.45;color:' + T.muted + '}';
  function render() {
    if (!pop) return;
    let barras = '';
    for (let k = 0; k < BARRAS; k++) barras += '<i class="nvb-b' + (k >= BARRAS - TOPE ? ' top' : '') + '" style="height:' + Math.round(16 + 84 * Math.pow(k / (BARRAS - 1), 1.35)) + '%"></i>';
    pop.innerHTML = '<style>' + CSS + '</style>' +
      '<div class="nvb-t">' + window.icon('speaker-wave') + 'Sound Booster</div>' +
      '<div class="nvb-n"><span id="nvb-pct">' + level + '<small>%</small></span><span id="nvb-est"></span></div>' +
      '<div class="nvb-m">' + barras + '<input id="nvb-range" type="range" min="100" max="500" step="10" value="' + level + '" aria-label="Volumen de esta pestaña"></div>' +
      '<div class="nvb-q">' + [100, 200, 300, 400, 500].map((q) => '<button data-nvb="' + q + '"' + (q === 500 ? ' class="max"' : '') + '>' + (q === 500 ? 'Máx.' : q + '%') + '</button>').join('') + '</div>' +
      '<div class="nvb-p">Solo cambia esta pestaña. Algunas webs protegen su audio y no lo permiten.</div>';
    pop.querySelector('#nvb-range').addEventListener('input', (e) => setLevel(+e.target.value, true));
    pop.querySelectorAll('[data-nvb]').forEach((b) => b.addEventListener('click', () => setLevel(+b.dataset.nvb)));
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
