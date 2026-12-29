/* Light motion only: sections rise in once, clips play while on screen. The page works without this file. */
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const videos = document.querySelectorAll('video:not(.strip video)');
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


/* moving bands: the rows move by themselves in CSS. This only plays the films that are on the screen, over the stills that are already there */
const bands = [...document.querySelectorAll('.band')];
if (bands.length) {
  document.querySelectorAll('.strip video').forEach(v => { v.muted = true; v.addEventListener('timeupdate', () => v.classList.add('on'), { once: true }); });
  const look = () => { const vw = innerWidth, vh = innerHeight; bands.forEach(d => { const r = d.getBoundingClientRect(); if (r.top > vh * 1.6 || r.bottom < -vh * .4) { d.querySelectorAll('video').forEach(v => v.paused || v.pause()); return; }
    d.querySelectorAll('figure').forEach(f => { const b = f.getBoundingClientRect(), near = b.left < vw * 1.2 && b.right > -vw * .1, v = f.querySelector('video'), i = f.querySelector('img');
      if (near && i.dataset.sharp) { const s = new Image(); s.onload = () => { i.src = s.src; }; s.src = i.dataset.sharp; delete i.dataset.sharp; }
      if (v && !calm) { if (near) { if (v.paused) v.play().catch(() => {}); } else if (!v.paused) v.pause(); } }); }); };
  look(); setInterval(look, 300); addEventListener('scroll', look, { passive: true });
}

/* the magnifier stays in place: a bigger copy of the two rows runs behind the glass in step with them, and the count nearest the middle is written whole inside it */
const v6 = document.querySelector('.views6');
if (v6 && !calm) {
  const mag = v6.querySelector('.mag'), glass = mag.firstElementChild, zoom = document.createElement('div'), big = document.createElement('b'), rows = [...v6.children].filter(e => e.classList.contains('strip'));
  zoom.className = 'zoom'; rows.forEach(r => { const c = r.cloneNode(true); c.querySelectorAll('.cnt,video').forEach(x => x.remove()); c.querySelectorAll('img').forEach(x => { x.alt = ''; }); zoom.append(c); }); glass.append(zoom, big);
  const cnts = [...rows[0].querySelectorAll('.cnt')]; let now = null, id = 0, R, cx, W;
  const step = () => [...zoom.children].forEach((c, i) => { const to = c.querySelectorAll('figure'); rows[i].querySelectorAll('figure').forEach((f, k) => { const a = f.getAnimations()[0], b = to[k].getAnimations()[0]; if (a && b && a.startTime !== null) b.startTime = a.startTime; }); });
  const size = () => { const o = v6.getBoundingClientRect(), g = mag.getBoundingClientRect(), m = +getComputedStyle(v6).getPropertyValue('--m'), c = cnts[0].getBoundingClientRect(); R = g.width / 2; cx = g.left + R; W = c.width;
    zoom.style.transform = `translate(${R - (cx - o.left) * m}px,${R - (c.top + c.height / 2 - o.top) * m}px) scale(${m})`; };
  const draw = () => {
    let best = null, d = 1e9, pitch = rows[0].querySelector('figure').offsetWidth + rows[0].offsetHeight * .035;
    const at = cnts.map(c => { const b = c.getBoundingClientRect(); return [c, b.left + b.width / 2 - cx, b.width / 2]; });
    at.forEach(([c, x, h]) => { if (Math.abs(x) < Math.abs(d)) { d = x; best = c; } const gap = Math.abs(x) - h - R - 13; c.style.opacity = Math.min(1, Math.max(0, gap / 14)); });
    if (best !== now) { now = best; big.innerHTML = best.innerHTML; }
    const k = Math.max(-1, Math.min(1, d / (pitch / 2))), room = Math.max(0, R * .9 - big.offsetWidth / 2); big.style.transform = `translate(-50%,-50%) translateX(${k * room}px)`;
    id = requestAnimationFrame(draw);
  };
  mag.classList.add('on'); size(); addEventListener('resize', size); document.fonts.ready.then(size);
  new IntersectionObserver(es => es.forEach(e => { cancelAnimationFrame(id); if (e.isIntersecting) { step(); size(); draw(); } })).observe(v6);
}

/* contact form: compose an email, no address displayed on the page */
const contact=document.getElementById('contact');
if(contact)contact.addEventListener('submit',e=>{e.preventDefault();const d=new FormData(contact);
const body=`Name: ${d.get('name')}\nEmail: ${d.get('email')}\nBusiness / website: ${d.get('business')||''}\n\n${d.get('message')}`;
location.href='mailto:will@recursivestudios.io?subject='+encodeURIComponent('Consultation')+'&body='+encodeURIComponent(body);});
