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
