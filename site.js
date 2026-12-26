/* Light motion only: sections rise in once, clips play while on screen. The page works without this file. */
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const videos = document.querySelectorAll('video');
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
