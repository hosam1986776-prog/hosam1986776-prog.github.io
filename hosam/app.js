(() => {
  const M = JSON.parse(document.getElementById('msg').textContent);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let still = reduce, bpm = 72, phase = 0;
  try { if (localStorage.getItem('still') === '1') still = true; } catch {}

  /* Waveforms. p = position inside one beat, 0..1; n = beats elapsed (breathing is slower than the heart). */
  const g = (x, m, w, a) => a * Math.exp(-((x - m) ** 2) / (2 * w * w));
  const pulse = (q, up, k) => q < up ? (1 - Math.cos(q / up * Math.PI)) / 2 : (Math.exp(-(q - up) * k) - Math.exp(-(1 - up) * k)) / (1 - Math.exp(-(1 - up) * k));
  const WAVE = {
    ecg: p => .24 + g(p, .17, .026, .1) + g(p, .285, .008, -.1) + g(p, .31, .011, .74) + g(p, .34, .012, -.2) + g(p, .56, .045, .18),
    art: p => { const q = (p - .4 + 1) % 1; return .1 + .8 * pulse(q, .12, 2.6) + g(q, .43, .035, .09) - g(q, .36, .02, .06); },
    spo2: p => { const q = (p - .52 + 1) % 1; return .12 + .74 * pulse(q, .2, 2.9) + g(q, .5, .06, .1); },
    resp: (p, n) => { const q = (n / 4.4) % 1; return .14 + .66 * (q < .4 ? (1 - Math.cos(q / .4 * Math.PI)) / 2 : q < .85 ? (1 + Math.cos((q - .4) / .45 * Math.PI)) / 2 : 0); }
  };
  const GAP = 26, speed = ch => ch.w < 320 ? 72 : 130;
  const chans = [...document.querySelectorAll('.ch canvas')].map(cv => ({ cv, c: cv.getContext('2d'), f: WAVE[cv.dataset.w], color: getComputedStyle(cv.parentElement).color, x: 0, buf: [] }));

  function size(ch) {
    const r = ch.cv.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    ch.w = Math.max(1, Math.round(r.width)); ch.h = r.height;
    ch.cv.width = ch.w * d; ch.cv.height = ch.h * d; ch.c.setTransform(d, 0, 0, d, 0, 0);
    const step = bpm / 60 / speed(ch);             // start with a full screen, as if the monitor was already on
    ch.x %= ch.w; ch.buf = [];
    for (let i = 0; i < ch.w; i++) { const back = (ch.x - i + ch.w) % ch.w, n = phase - back * step + 4400; ch.buf[i] = ch.f(((n % 1) + 1) % 1, n); }
    draw(ch);
  }
  function draw(ch) {
    const { c, w, h, buf } = ch, head = Math.floor(ch.x);
    c.clearRect(0, 0, w, h); c.strokeStyle = ch.color; c.lineWidth = 2.2; c.lineJoin = 'round'; c.beginPath();
    let pen = false;
    for (let i = 0; i < w; i++) {
      const ahead = (i - head + w) % w;
      if (!still && ahead > 0 && ahead < GAP) { pen = false; continue; }
      const y = h - 5 - buf[i] * (h - 12);
      pen ? c.lineTo(i, y) : c.moveTo(i, y); pen = true;
    }
    c.stroke();
    if (!still) { c.fillStyle = ch.color; c.beginPath(); c.arc(head, h - 5 - buf[head] * (h - 12), 3.4, 0, 7); c.fill(); }
  }

  const dot = document.querySelector('.beat');
  let last = 0, seen = true, lit = 0;
  function frame(t) {
    if (still) return;
    const dt = Math.max(0, Math.min(.05, (t - last) / 1000 || 0)); last = t;
    const p0 = phase; phase += dt * bpm / 60;
    if (Math.floor(phase - .31) > Math.floor(p0 - .31)) { dot.classList.add('on'); lit = t; }
    if (lit && t - lit > 110) { dot.classList.remove('on'); lit = 0; }
    if (seen) for (const ch of chans) {
      if (!ch.w) continue;                     // not measured yet
      const from = ch.x, to = from + speed(ch) * dt;
      for (let i = Math.floor(from) + 1; i <= Math.floor(to); i++) {
        const n = p0 + (phase - p0) * ((i - from) / (to - from)) + 4400;
        ch.buf[i % ch.w] = ch.f(n % 1, n);
      }
      ch.x = to % ch.w; draw(ch);
    }
    requestAnimationFrame(frame);
  }
  const mon = document.querySelector('.monitor');
  if (mon) {
    new IntersectionObserver(e => { const was = seen; seen = e[0].isIntersecting; if (seen && !was) chans.forEach(size); }).observe(mon);
    new ResizeObserver(() => chans.forEach(size)).observe(mon);
  }

  /* Motion switch and looping clips */
  const vids = [...document.querySelectorAll('video')], vis = new Set();
  const io = new IntersectionObserver(es => es.forEach(e => { e.isIntersecting ? vis.add(e.target) : vis.delete(e.target); sync(e.target); }), { threshold: .2 });
  const lite = navigator.connection?.saveData, small = matchMedia('(max-width:860px)').matches;
  const sync = v => {
    if (still || !vis.has(v)) { v.pause(); return; }
    if (v.dataset.d && !v.src) {               // hero clips: posters first, video only after the page has loaded
      if (lite || document.readyState !== 'complete') return;
      v.src = small ? v.dataset.m : v.dataset.d;
    }
    if (!v.ended) v.play().catch(() => {});    // the lion roars once and stays
  };
  addEventListener('load', () => setTimeout(() => vids.forEach(sync)));
  vids.forEach(v => io.observe(v));
  const sw = document.getElementById('still');
  function apply() {
    if (sw) sw.textContent = still ? M.play : M.stop;
    vids.forEach(sync); chans.forEach(ch => ch.w && draw(ch));
    if (!still) { last = performance.now(); requestAnimationFrame(frame); }
  }
  sw?.addEventListener('click', () => { still = !still; try { localStorage.setItem('still', still ? '1' : '0'); } catch {} apply(); });
  apply();

  /* Header turns solid once the page moves off the film */
  const bar = document.querySelector('.over .bar');
  if (bar) { const f = () => bar.classList.toggle('solid', scrollY > 80); addEventListener('scroll', f, { passive: true }); f(); }

  /* One cut-in for three pictures, once. Without this script, or with motion off, they are simply there. */
  if (!still) {
    const cut = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); cut.unobserve(e.target); } }), { threshold: .25 });
    document.querySelectorAll('.shot .pic,.wide .pic,.teacher .ph').forEach(n => { if (n.getBoundingClientRect().top > innerHeight) { n.classList.add('cut'); cut.observe(n); } });
  }

  /* YouTube loads only after a click */
  const dlg = document.querySelector('dialog');
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-yt]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || !dlg?.showModal) return;
    e.preventDefault();
    dlg.classList.toggle('v', 'v' in a.dataset);
    const f = document.createElement('iframe');
    f.src = `https://www.youtube-nocookie.com/embed/${a.dataset.yt}?autoplay=1&rel=0${a.dataset.s ? '&start=' + a.dataset.s : ''}`;
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.title = a.dataset.t;
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    dlg.querySelector('iframe')?.remove(); dlg.prepend(f);
    dlg.querySelector('a').href = a.href; dlg.showModal();
  });
  dlg?.addEventListener('close', () => dlg.querySelector('iframe')?.remove());
  dlg?.addEventListener('click', e => { if (e.target === dlg || e.target.closest('button')) dlg.close(); });
  /* Sign-up: posts to Google Forms. The answer is not readable, so the page says "sent", never "received"; a network failure is caught and reported.
     Without this script the form opens Google's own confirmation page. */
  const form = document.getElementById('join'), done = document.getElementById('done');
  if (form?.tagName === 'FORM' && done) {
    const $ = id => document.getElementById(id), b = form.querySelector('button[type=submit]'), label = b.textContent, born = Date.now();
    let sent = false;
    const unsure = () => { sent = false; b.disabled = false; b.textContent = label; $('fmsg').textContent = M.unsure; };
    const latin = v => v.replace(/[\u0660-\u0669]/g, d => d.charCodeAt(0) - 0x660).replace(/[\u06f0-\u06f9]/g, d => d.charCodeAt(0) - 0x6f0);
    const tel = () => latin($('f-tel').value).replace(/[\s().\-]/g, '');
    const show = () => { form.hidden = true; done.hidden = false; done.focus(); };
    $('f-tel').addEventListener('input', () => { $('wa').hidden = !$('f-tel').value.trim(); });
    const checks = [['name', () => $('f-name').value.trim().length > 1], ['mail', () => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test($('f-mail').value.trim())],
      ['part', () => !!form.querySelector('#f-part input:checked')], ['tel', () => !tel() || /^(\+|00)\d{8,15}$/.test(tel())], ['ok', () => $('f-ok').checked]];
    const mark = (k, good) => { $('e-' + k).hidden = good; $('f-' + k).toggleAttribute('data-bad', !good); if (k !== 'part') $('f-' + k).setAttribute('aria-invalid', String(!good)); return good; };
    form.addEventListener('input', () => checks.forEach(([k, f]) => { if (!$('e-' + k).hidden) mark(k, f()); }));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (sent) return;
      const bad = checks.filter(([k, f]) => !mark(k, f()));
      if (bad.length) { if (bad.some(([k]) => k === 'tel')) $('opt').open = true; const f = $('f-' + bad[0][0]); (f.matches('input') ? f : f.querySelector('input')).focus(); return; }
      if ($('hp').value || Date.now() - born < 2000) { unsure(); return; }
      $('f-name').value = $('f-name').value.trim(); $('f-mail').value = $('f-mail').value.trim(); $('f-tel').value = tel();
      const wa = $('wa').querySelector('input');                       // no tick, no number
      if (!$('f-tel').value) wa.checked = false; else if (!wa.checked) $('f-tel').value = '';
      sent = true; b.disabled = true; b.textContent = M.sending;
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20000);
      try { await fetch(form.action, { method: 'POST', mode: 'no-cors', body: new URLSearchParams(new FormData(form)), signal: stop.signal }); show(); }
      catch { unsure(); }
      clearTimeout(timer);
    });
    const priv = () => { if (location.hash === '#privacy') $('privacy').open = true; };
    addEventListener('hashchange', priv); priv();
  }

  /* Copy buttons */
  document.addEventListener('click', async e => {
    const b = e.target.closest('.copy'); if (!b) return;
    const pre = b.closest('.prompt').querySelector('pre');
    try { await navigator.clipboard.writeText(pre.textContent); b.textContent = 'نُسخ'; }
    catch { getSelection().selectAllChildren(pre); b.textContent = 'حُدّد النص'; }
    setTimeout(() => { b.textContent = 'انسخ'; }, 1800);
  });
})();
