// La luz de la web: un horizonte (portada) o un eclipse (cierre), calculados en la tarjeta gráfica.
window.Luz = (() => {
  const FR = `precision highp float;uniform vec2 r,m;uniform float t,p,e;
float h(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 u=(gl_FragCoord.xy-.5*r)/r.y;float an=max(1.,r.x/r.y);
 float po=step(r.x,r.y);float R=mix(1.7*an,mix(.335,.40*r.x/r.y,po),e);vec2 c=mix(vec2(0.,-.135-R+p*.50),vec2(0.,mix(.06,.12,po)),e);
 vec2 q=u-c;float d=length(q)-R;float a=atan(q.x,q.y);
 float a0=mix(.10*sin(t*.23)+m.x*.10,t*.22+m.x*.5,e);float dd=a-a0;dd=atan(sin(dd),cos(dd));
 float an2=mix(.30,.95,e);float hot=exp(-dd*dd/(an2*an2));float hot2=exp(-dd*dd/(an2*an2*.12));
 float o=step(0.,d);float k=mix(1.,1.9,e);
 float ha=exp(-max(d,0.)*4.2*k)*(.30+.85*hot)+exp(-max(d,0.)*15.*k)*(.25+1.1*hot);
 float co=exp(-max(d,0.)*26.*k)*(.12+1.15*hot2+.35*hot);
 float ri=exp(-abs(d)*230.)*(.30+1.3*hot);
 float de=exp(min(d,0.)*34.)*(.10+.75*hot);float de2=exp(min(d,0.)*7.)*.16*hot;
 vec3 b=vec3(.055,.15,.94),l=vec3(.36,.62,1.),w=vec3(.93,.97,1.);
 vec3 f=vec3(.014,.017,.028);
 f+=o*(b*ha*.92+l*co*.95)+(1.-o)*(b*de*.8+b*de2);f+=w*ri;
 f*=1.-.22*e*0.;f+=(h(gl_FragCoord.xy+fract(t))-.5)*.022;gl_FragColor=vec4(f,1.);}`;
  const lista = new Set(), quieto = matchMedia('(prefers-reduced-motion:reduce)').matches; let mx = 0, sx = 0, corre = false, t0 = performance.now();
  addEventListener('pointermove', e => mx = e.clientX / innerWidth * 2 - 1, { passive: true });
  function crea(cv, ecl) {
    const gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' }); if (!gl) return { p() {}, quita() {} };
    const sh = (k, s) => { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(x)); return x; }, pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}')); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FR)); gl.linkProgram(pr); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const l = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    const U = Object.fromEntries(['r', 'm', 't', 'p', 'e'].map(n => [n, gl.getUniformLocation(pr, n)])), o = { ve: true, pv: 0, pinta(t) { const e = innerWidth <= 820 ? .8 : innerWidth > 1800 ? .62 : .75, W = Math.round(cv.clientWidth * e), H = Math.round(cv.clientHeight * e); if (!W) return; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } gl.viewport(0, 0, W, H); gl.uniform2f(U.r, W, H); gl.uniform2f(U.m, sx, 0); gl.uniform1f(U.t, t); gl.uniform1f(U.p, o.pv); gl.uniform1f(U.e, ecl ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3); } };
    const io = new IntersectionObserver(([x]) => { o.ve = x.isIntersecting; if (o.ve && !corre) { corre = true; requestAnimationFrame(bucle); } }); io.observe(cv); lista.add(o); if (!corre) { corre = true; requestAnimationFrame(bucle); }
    return { p(v) { o.pv = v; }, quita() { io.disconnect(); lista.delete(o); gl.getExtension('WEBGL_lose_context')?.loseContext(); } };
  }
  function bucle(n) { if (![...lista].some(o => o.ve)) { corre = false; return; } sx += (mx - sx) * .04; const t = quieto ? 4 : (n - t0) / 1000; if (!document.hidden) for (const o of lista) if (o.ve && (o.pv !== o.up || n - (o.un || 0) > 45)) { o.up = o.pv; o.un = n; o.pinta(t); } requestAnimationFrame(bucle); }
  return { crea };
})();
