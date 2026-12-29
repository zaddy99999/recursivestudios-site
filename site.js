/* Light motion only: sections rise in once, clips play while on screen. The page works without this file. */
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const videos = document.querySelectorAll('video:not(.strip video):not(.mtrack video)');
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
const spiralOk = !!window.Spiral?.init(cv);
const place = () => { const phone = innerWidth <= 820; Object.assign(Spiral.state, { poleX: phone ? .5 : .7, poleY: phone ? .3 : .5, z: .5, stage: 0, lite: phone, flow: calm ? 0 : 1 }); Spiral.resize(); if (calm) Spiral.frame(3); };
if (spiralOk) place(); let lw = innerWidth, lh = innerHeight;
addEventListener('resize', () => { if (!spiralOk) return; if (innerWidth === lw && innerWidth <= 820 && Math.abs(innerHeight - lh) < 120) return; lw = innerWidth; lh = innerHeight; place(); });
if (spiralOk && !calm) requestAnimationFrame(function draw(t) { Spiral.state.z = .5 + t / 1000 * .02; Spiral.frame(t / 1000); requestAnimationFrame(draw); });


/* moving bands: the rows move by themselves in CSS. This only plays the films that are on the screen, over the stills that are already there */
const bands = [...document.querySelectorAll('.band')];
if (bands.length) {
  document.querySelectorAll('.band video').forEach(v => { v.muted = true; v.playsInline = true; const on = () => v.classList.add('on'); v.addEventListener('playing', on); v.addEventListener('timeupdate', on); });
  const look = () => { const vw = innerWidth, vh = innerHeight; bands.forEach(d => { const r = d.getBoundingClientRect(); if (r.top > vh * 1.6 || r.bottom < -vh * .4) { d.querySelectorAll('video').forEach(v => v.paused || v.pause()); return; }
    d.querySelectorAll('figure').forEach(f => { const b = f.getBoundingClientRect(), near = b.left < vw * 1.2 && b.right > -vw * .1, v = f.querySelector('video'), i = f.querySelector('img');
      if (near && i.dataset.sharp) { const s = new Image(); s.onload = () => { i.src = s.src; }; s.src = i.dataset.sharp; delete i.dataset.sharp; }
      if (v && !calm) { if (near) { if (v.preload !== 'auto') v.preload = 'auto'; if (v.paused) v.play().catch(() => {}); } else if (!v.paused) v.pause(); } }); }); };
  look(); setInterval(look, 300); addEventListener('scroll', look, { passive: true });
}


/* contact form: compose an email, no address displayed on the page */
const contact=document.getElementById('contact');
if(contact)contact.addEventListener('submit',e=>{e.preventDefault();const d=new FormData(contact);
const body=`Interested in: ${d.get('interest')||''}\nName: ${d.get('name')}\nEmail: ${d.get('email')}\nBusiness / website: ${d.get('business')||''}\n\n${d.get('message')}`;
location.href='mailto:will@recursivestudios.io?subject='+encodeURIComponent('Consultation')+'&body='+encodeURIComponent(body);});

/* ads loop: duplicate the set once for a seamless marquee */
document.querySelectorAll('.clone-track').forEach(t => { t.innerHTML += t.innerHTML; });

/* contact: collapsed prompt expands into the form */
const contactOpen = document.getElementById('contact-open');
if (contactOpen) contactOpen.addEventListener('click', () => {
  const card = document.getElementById('contact-card'), form = document.getElementById('contact');
  const open = form.hidden;
  form.hidden = !open;
  card.classList.toggle('open', open);
  contactOpen.setAttribute('aria-expanded', String(open));
  if (open) form.querySelector('input[name=name]').focus({ preventScroll: true });
});
