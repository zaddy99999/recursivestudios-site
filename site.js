/* Light motion only: sections rise in once, clips play while on screen. The page works without this file. */
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const videos = document.querySelectorAll('video:not(#reel video)');
if (calm) videos.forEach(v => { v.autoplay = false; v.pause(); });
else {
  const rise = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); rise.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('main section:not(#hero)').forEach(s => { s.classList.add('rise'); rise.observe(s); });
  const play = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? e.target.play().catch(x => { if (x.name !== 'AbortError') console.error('Clip did not play', x); }) : e.target.pause()));
  videos.forEach(v => play.observe(v));
}

/* Numbers slab: once, when it comes into view, the wave draws in and the digits count up. The finished state is in the page itself. */
const slab = document.querySelector('.slab');
if (slab && !calm) {
  const ns = [...slab.querySelectorAll('.n i')].map(e => [e, +e.textContent]);
  slab.classList.add('arm'); ns.forEach(([el]) => { el.textContent = 0; });
  new IntersectionObserver((es, ob) => es.forEach(e => {
    if (!e.isIntersecting) return; ob.disconnect(); slab.classList.add('go');
    ns.forEach(([el, to], i) => { const t0 = performance.now() + i * 120;
      requestAnimationFrame(function step(t) { const k = Math.min(1, Math.max(0, (t - t0) / 900)); el.textContent = Math.round(to * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); }); });
  }), { threshold: .35 }).observe(slab);
}

/* The 12/19 galaxy (galaxy.js, unchanged) as one steady background: it stays put, drifts slowly, and stands still for reduced motion */
const cv = document.getElementById('spiral');
if (!window.Spiral?.init(cv)) throw new Error('The star background needs WebGL');
const place = () => { const phone = innerWidth <= 820; Object.assign(Spiral.state, { poleX: phone ? .5 : .7, poleY: phone ? .3 : .5, z: .5, stage: 0, lite: phone, flow: calm ? 0 : 1 }); Spiral.resize(); if (calm) Spiral.frame(3); };
place(); let lw = innerWidth, lh = innerHeight;
addEventListener('resize', () => { if (innerWidth === lw && innerWidth <= 820 && Math.abs(innerHeight - lh) < 120) return; lw = innerWidth; lh = innerHeight; place(); });
if (!calm) requestAnimationFrame(function draw(t) { Spiral.state.z = .5 + t / 1000 * .02; Spiral.frame(t / 1000); requestAnimationFrame(draw); });

/* the magnifier: glides from count to count. Glass and scene move by the same easing, so only transforms change (light on a phone); it rests when off screen */
const box = document.querySelector('.views5');
if (box && !calm) {
  const lens = box.querySelector('.lens'), scene = lens.querySelector('.wall'), wall = box.querySelector('.wall'); let runs = [], seen = false;
  const go = () => {
    runs.forEach(a => a.cancel()); const css = getComputedStyle(box), m = +css.getPropertyValue('--m'); lens.classList.add('on'); const r = lens.offsetWidth / 2, o = wall.getBoundingClientRect(), t = [...wall.children];
    scene.style.width = o.width + 'px';
    const big = t.findIndex(li => /M/.test(li.querySelector('b').textContent)), wide = innerWidth >= 700, stops = (wide ? [0, 2, big, 10, 4, 7] : [0, 4, big, 3, 7]).map(i => { const b = t[i].querySelector('b').getBoundingClientRect(); return [b.left - o.left + b.width / 2, b.top - o.top + b.height / 2]; });
    const hold = stops.map((_, i) => i === 2 ? 1900 : 750), move = 620, all = hold.reduce((a, b) => a + b + move, 0), L = [], S = []; let at = 0;
    const key = ([x, y], e) => { const k = { offset: Math.min(1, at / all), easing: e }; const lx = Math.min(Math.max(x, r), o.width - r), ly = Math.min(y, o.height - r * 1.7), dy = ly < y ? r * .4 : 0;   // glass and handle stay on the wall
      L.push({ ...k, transform: `translate(${lx - r}px,${ly - r}px)` }); S.push({ ...k, transform: `translate(${r - x * m}px,${r + dy - y * m}px) scale(${m})` }); };
    stops.forEach((p, i) => { key(p, 'linear'); at += hold[i]; key(p, 'cubic-bezier(.6,0,.3,1)'); at += move; }); at = all; key(stops[0], 'linear');
    runs = [lens.animate(L, { duration: all, iterations: Infinity }), scene.animate(S, { duration: all, iterations: Infinity })]; if (!seen) runs.forEach(a => a.pause());
  };
  go(); let w = innerWidth; addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; go(); } }); document.fonts.ready.then(go);
  new IntersectionObserver(es => es.forEach(e => { seen = e.isIntersecting; runs.forEach(a => seen ? a.play() : a.pause()); })).observe(box);
}

/* the app plays its scan while it is on screen */
document.querySelectorAll('.grail').forEach(p => new IntersectionObserver(es => es.forEach(e => p.classList.toggle('run', e.isIntersecting)), { threshold: .3 }).observe(p));

/* brands: the logos orbit like small suns, and the dust around them is lit by each logo's own colour and shape. Scrolling or dragging spins the system. */
const orb = document.querySelector('.orbit');
if (orb) {
  const cvs = orb.querySelector('canvas'), as = [...orb.querySelectorAll('a')], N = as.length;
  const LIGHT = [[1, .84, .5], [.86, 1, .08], [.27, 1, .62], [.42, .7, 1], [.12, .3, 1.5]];   // light cast by Grail, vibe/vibe, LiveFrame, Catalyst, IcyBox
  if (N !== LIGHT.length) throw new Error('Every brand needs its light colour');
  const gl = cvs.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('The brands section needs WebGL');
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, `precision highp float;
uniform vec2 uC,uR;uniform float uK,uT,uH,uSh,uSpin,uTop;uniform vec4 uB[5];uniform vec4 uD[5];uniform vec3 uL[5];uniform sampler2D uA;
float h1(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.13);}
vec2 h2(vec2 p){return vec2(h1(p),h1(p+17.7));}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
vec3 lit(vec2 p,float reach){vec3 c=vec3(0);for(int i=0;i<5;i++){float d=length((p-uB[i].xy)*vec2(1,1.25))/(reach*uB[i].z);c+=uL[i]*uD[i].z/(1.+d*d*d*3.);}return c;}
vec3 motes(vec2 q,float cells,float seed){
  float r=length(q),lr=log(r)*cells*.16,ring=floor(lr),a=atan(q.y,q.x)/6.2831853+.5,sp=(uSpin*.55+uT*.012*(1.+h1(vec2(ring,seed))))/6.2831853;
  float x=(a-sp)*cells;vec2 id=vec2(mod(floor(x),cells),ring),f=vec2(fract(x),fract(lr)),j=h2(id+seed);if(j.x>.62)return vec3(0);
  vec2 c=.22+.56*h2(id+seed+5.);float ca=((floor(x)+c.x)/cells+sp-.5)*6.2831853;vec2 d=(q-exp((ring+c.y)/(cells*.16))*vec2(cos(ca),sin(ca)))*uR;float s=.5+1.2*j.y*j.y*j.y;
  return vec3(exp(-dot(d,d)/(s*s))*(.4+.6*sin(uT*(.5+j.y)+j.x*40.)*.5+.3));}
void main(){
  vec2 p=vec2(gl_FragCoord.x/uK-uC.x,uH-gl_FragCoord.y/uK-uC.y);
  vec2 q=vec2(p.x,p.y-p.x*uSh)/uR;float r=length(q);
  float w=log(r+.22)*1.9-uSpin*.55-uT*.012;vec2 s=mat2(cos(w),sin(w),-sin(w),cos(w))*q;
  vec2 wp=vec2(fbm(s*1.7+4.),fbm(s*1.7+11.3+uT*.01));float n=fbm(s*2.3+wp*2.1),n2=fbm(s*5.2+wp*3.4+7.);
  float fil=pow(1.-abs(2.*n2-1.),4.);
  float gas=smoothstep(.34,.86,n)*(.4+1.5*fil);
  float band=exp(-pow((r-1.)/.42,2.))+.22*exp(-r*r*5.);
  vec3 L=lit(p,1.9);vec3 col=L*gas*band*1.6+vec3(.16,.05,.42)*gas*band*.35;
  for(int i=0;i<5;i++){
    vec2 qi=vec2(p.x/uD[i].x,(p.y-p.x*uSh)/uR.y);float ri=length(qi),df=mod(uB[i].w-atan(qi.y,qi.x),6.2831853);
    float wd=.012+.05*df,t=exp(-df*1.9)*smoothstep(0.,.16,df);
    float e=(ri-1.+(n2-.5)*.16*df)/wd;col+=uL[i]*t*(exp(-e*e)*(.3+.9*fil)*.8+exp(-e*e*.12)*.13);
    vec2 u=(p-uB[i].xy)/uD[i].y;
    if(max(abs(u.x),abs(u.y))<1.){
      float e2=length(u);vec2 dir=u/(e2+1e-4);
      float ry=vn(dir*5.+vec2(uT*.13+float(i)*9.,-uT*.09)),shaft=pow(ry,3.)*2.4;
      vec4 g=texture2D(uA,vec2((u.x*.5+.5+float(i))/5.,u.y*.5+.5));
      float win=smoothstep(1.,.3,e2);
      col*=1.-.8*smoothstep(.42,.85,g.a);
      col+=(1.-.85*smoothstep(.42,.85,g.a))*uD[i].z*win*(mix(g.rgb,uL[i]*g.a,.5)*(.55+.45*g.a)*.95+uL[i]*exp(-e2*4.2)*(.1+shaft*.5));
    }
  }
  vec3 mL=lit(p,2.6)*1.7+vec3(.22,.18,.4);float mb=exp(-pow((r-1.)/.5,2.));
  float open=1.;for(int i=0;i<5;i++)open*=smoothstep(.13,.3,length((p-uB[i].xy)/uD[i].y));
  col+=mL*(motes(q,64.,3.)*.6+motes(q,118.,9.))*mb*open;
  float y=gl_FragCoord.y/uK;col*=smoothstep(0.,90.,y)*smoothstep(0.,uTop,uH-y);
  col=1.-exp(-col*1.25);col+=(h1(gl_FragCoord.xy+fract(uT)*60.)-.5)/200.;col=max(col,0.);
  gl_FragColor=vec4(col,min(1.,max(col.r,max(col.g,col.b))));
}`));
  gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr)); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'p');
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(pr, n), u = Object.fromEntries(['uC', 'uR', 'uK', 'uT', 'uH', 'uSh', 'uSpin', 'uTop', 'uB', 'uD', 'uL', 'uA'].map(n => [n, U(n)]));

  /* the glow follows each logo's real shape and colours: the logo, blurred wide and soft, once at the start */
  const T = 64, REACH = 2.9, sheet = new Uint8Array(T * N * T * 4), one = Object.assign(document.createElement('canvas'), { width: T, height: T }).getContext('2d', { willReadFrequently: true });
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const up = () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, T * N, T, 0, gl.RGBA, gl.UNSIGNED_BYTE, sheet); up();
  const blur = (src, sig) => { const R = Math.ceil(sig * 3), w = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * sig * sig))); let a = src;
    for (const [dx, dy] of [[1, 0], [0, 1]]) { const o = new Float32Array(a.length); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) for (let i = -R; i <= R; i++) { const X = x + i * dx, Y = y + i * dy; if (X < 0 || Y < 0 || X >= T || Y >= T) continue; for (let c = 0; c < 4; c++) o[(y * T + x) * 4 + c] += a[(Y * T + X) * 4 + c] * w[i + R]; } a = o; }
    const m = a.reduce((p, v) => Math.max(p, v), 0); return a.map(v => v / m); };
  as.forEach((a, i) => {
    const v = a.querySelector('svg').cloneNode(true), b = a.querySelector('svg').viewBox.baseVal, m = Math.max(b.width, b.height), w = T / REACH * b.width / m, h = T / REACH * b.height / m;
    v.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); v.setAttribute('width', Math.round(w * 8)); v.setAttribute('height', Math.round(h * 8));
    const im = new Image(); im.onerror = () => { throw new Error('Logo light did not load: ' + a.href); };
    im.onload = () => { one.clearRect(0, 0, T, T); one.drawImage(im, (T - w) / 2, (T - h) / 2, w, h); const d = one.getImageData(0, 0, T, T).data, f = new Float32Array(d.length);
      for (let p = 0; p < d.length; p += 4) { const al = d[p + 3] / 255; for (let c = 0; c < 3; c++) f[p + c] = d[p + c] / 255 * al; f[p + 3] = al; }
      const near = blur(f, 2.6), far = blur(f, 7.5); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) for (let c = 0; c < 4; c++) { const p = (y * T + x) * 4 + c; sheet[(y * T * N + i * T + x) * 4 + c] = 255 * (near[p] * .5 + far[p] * .5); }
      up(); if (calm) draw(0); };
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(v));
  });

  orb.classList.add('on');
  let W, H, K, top, rx, ry, shear, phone, B, spin = 0, vel = 0, hot = -1, held = null, moved = 0;
  const TAU = Math.PI * 2, boost = Array(N).fill(1), START = 1.22;
  const size = () => {
    W = orb.clientWidth; H = orb.clientHeight; phone = innerWidth <= 820; const c = cvs.getBoundingClientRect(), o = orb.getBoundingClientRect(); top = o.top - c.top;
    K = phone ? Math.min(devicePixelRatio, 1.3) : 1; cvs.width = Math.round(c.width * K); cvs.height = Math.round(c.height * K); gl.viewport(0, 0, cvs.width, cvs.height);
    ry = phone ? H * .368 : H * .302; shear = phone ? -.1 : -.07;
    B = as.map(a => { const v = a.querySelector('svg'), w = v.getBoundingClientRect().width / (a.getBoundingClientRect().width / a.offsetWidth), h = v.getBoundingClientRect().height / (a.getBoundingClientRect().width / a.offsetWidth); a.style.transformOrigin = `50% ${h / 2}px`; return { a, w, h, full: a.offsetWidth, m: Math.max(w, h) }; });
    rx = phone ? W / 2 - 66 : Math.min(W * .375, 620); B.forEach(b => { b.rx = Math.min(rx, W / 2 - Math.max(b.full, b.w) / 2 * (phone ? .9 : .85) - 14); });
    gl.uniform2f(u.uC, W / 2, top + H / 2); gl.uniform2f(u.uR, rx, ry); gl.uniform1f(u.uK, K); gl.uniform1f(u.uH, c.height); gl.uniform1f(u.uSh, shear); gl.uniform1f(u.uTop, phone ? 120 : 90); gl.uniform3fv(u.uL, LIGHT.flat());
  };
  const draw = t => {
    const P = [], D = [];
    B.forEach((b, i) => {
      const g = START + spin + i * TAU / N, d = (Math.sin(g) + 1) / 2, k = phone ? .76 + .24 * d : .6 + .4 * d, x = Math.cos(g) * b.rx, y = Math.sin(g) * ry + x * shear - (phone ? 14 : 18);
      boost[i] += ((hot === i ? 1.9 : 1) - boost[i]) * .08;
      b.a.style.transform = `translate3d(${(x - b.a.offsetWidth / 2).toFixed(2)}px,${(y - b.h / 2).toFixed(2)}px,0) scale(${k.toFixed(4)})`; b.a.parentNode.style.zIndex = 1 + Math.round(d * 20);
      P.push(x, y, k * (phone ? 62 : 120), ((g % TAU) + TAU) % TAU); D.push(b.rx, b.m * k * REACH / 2, (.6 + .4 * d) * boost[i], 0);
    });
    gl.uniform4fv(u.uB, P); gl.uniform4fv(u.uD, D); gl.uniform1f(u.uT, t % 3600); gl.uniform1f(u.uSpin, spin); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  size(); draw(0); document.fonts.ready.then(() => { size(); draw(0); });
  let bw = innerWidth; addEventListener('resize', () => { if (innerWidth === bw && phone) return; bw = innerWidth; size(); draw(0); });
  if (!calm) {
    let on = false, last = 0, sy = scrollY, cruise = 1; const BASE = TAU / 48;
    const tick = t => { if (!on) return; const dt = Math.min(.05, (t - last) / 1000 || 0); last = t;
      if (!held) { const ds = scrollY - sy; vel = Math.max(-2.2, Math.min(2.2, vel + ds * .0011)); cruise += ((hot >= 0 ? .12 : 1) - cruise) * .06; spin += (BASE * cruise + vel) * dt; vel *= Math.exp(-dt * 1.7); }
      sy = scrollY; draw(t / 1000); requestAnimationFrame(tick); };
    new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting === on) return; on = e.isIntersecting; if (on) { sy = scrollY; last = performance.now(); requestAnimationFrame(tick); } }), { rootMargin: '60px' }).observe(orb);
    const ang = e => { const o = orb.getBoundingClientRect(); return Math.atan2((e.clientY - o.top - H / 2) / ry, (e.clientX - o.left - W / 2) / rx); };
    orb.addEventListener('pointerdown', e => { if (e.button) return; held = { a: ang(e), t: e.timeStamp, x: e.clientX, id: e.pointerId }; moved = 0; vel = 0; });
    addEventListener('pointermove', e => { if (!held || e.pointerId !== held.id) return; moved = Math.max(moved, Math.abs(e.clientX - held.x)); const a = ang(e); let d = a - held.a; d -= TAU * Math.round(d / TAU); spin += d; const dt = Math.max(8, e.timeStamp - held.t) / 1000; vel = Math.max(-3, Math.min(3, vel * .6 + d / dt * .4)); held.a = a; held.t = e.timeStamp; if (moved > 6) orb.classList.add('held'); });
    const drop = () => { held = null; orb.classList.remove('held'); }; addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
    orb.addEventListener('click', e => { if (moved > 8) { e.preventDefault(); moved = 0; } }, true); orb.addEventListener('dragstart', e => e.preventDefault());
  }
  as.forEach((a, i) => { a.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hot = i; }); a.addEventListener('pointerleave', () => { hot = -1; }); a.addEventListener('focus', () => { if (a.matches(':focus-visible')) hot = i; }); a.addEventListener('blur', () => { hot = -1; }); });
}

/* the video wall: every clip travels the whole row and re-enters at the far end while it is out of sight. Only clips on or near the screen load and play */
const reel = document.getElementById('reel');
if (reel) {
  const strips = [...reel.querySelectorAll('.strip')], poster = v => { if (!v.poster) v.poster = v.dataset.poster; }; let runs = [], near = false, tick = 0;
  const lay = () => {
    const at = runs.length ? runs[0].currentTime : 0; runs.forEach(a => a.cancel()); runs = [];
    strips.forEach((s, r) => {
      const figs = [...s.children], g = parseFloat(getComputedStyle(s).columnGap), w = figs.map(f => f.offsetWidth), all = w.reduce((a, b) => a + b + g, 0), pad = Math.max(...w) + g, time = all / (innerWidth < 700 ? 26 : 38) * 1000, left = r % 2 === 0; let x = -w[0] * .35;
      s.classList.add('on');
      figs.forEach((f, i) => { const a = f.animate([{ transform: `translate3d(${left ? all - pad : -pad}px,0,0)` }, { transform: `translate3d(${left ? -pad : all - pad}px,0,0)` }], { duration: time, iterations: Infinity });
        const k = ((x + pad) % all + all) % all / all; a.effect.updateTiming({ iterationStart: left ? (1 - k) % 1 : k }); a.currentTime = at; if (!near) a.pause(); runs.push(a); x += w[i] + g; });
    });
  };
  const look = () => { const vw = innerWidth, vh = innerHeight; reel.querySelectorAll('video').forEach(v => { const b = v.getBoundingClientRect(), x = b.left < vw * 1.25 && b.right > -vw * .25, y = b.top < vh + 80 && b.bottom > -80;
    if (x) poster(v); if (x && y) { if (v.paused) v.play().catch(e => { if (e.name !== 'AbortError') console.error('Clip did not play', e); }); } else if (!v.paused) v.pause(); }); };
  if (calm) reel.querySelectorAll('video').forEach(poster);
  else {
    lay(); let w = innerWidth; addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; strips.forEach(s => s.classList.remove('on')); lay(); } });
    new IntersectionObserver(es => es.forEach(e => { near = e.isIntersecting; reel.classList.toggle('run', near); runs.forEach(a => near ? a.play() : a.pause()); clearInterval(tick); look(); if (near) tick = setInterval(look, 300); }), { rootMargin: '300px 0px' }).observe(reel);
  }
}
