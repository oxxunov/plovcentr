/* Новогоднее оформление.
   NY_MODE: 'auto' — само включается с 1 декабря по 14 января; 'on' — всегда; 'off' — выключено. */
const NY_MODE = 'auto';
(function () {
  const d = new Date(), m = d.getMonth(), day = d.getDate();
  const season = (m === 11) || (m === 0 && day <= 14);
  const on = NY_MODE === 'on' || (NY_MODE === 'auto' && season);
  if (!on) return;
  const root = document.documentElement;
  root.classList.add('ny');
  const year = m === 0 ? d.getFullYear() : d.getFullYear() + 1;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function ready(fn) { document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', fn) : fn(); }
  ready(() => {
    // гирлянда под шапкой
    const header = document.getElementById('header');
    if (header) {
      const g = document.createElement('div');
      g.className = 'ny-garland'; g.setAttribute('aria-hidden', 'true');
      const cols = ['#E11D48', '#F59E0B', '#16A34A', '#2563EB', '#F59E0B'];
      const build = () => {
        const n = Math.max(10, Math.round(innerWidth / 46));
        let h = '<svg class="ny-wire" viewBox="0 0 100 10" preserveAspectRatio="none"><path d="';
        for (let i = 0; i < n; i++) { const x0 = i * 100 / n, x1 = (i + 1) * 100 / n; h += (i ? '' : 'M0 1 ') + `Q${(x0 + x1) / 2} 9 ${x1} 1 `; }
        h += '"/></svg>';
        for (let i = 0; i < n; i++) {
          const x = (i + .5) * 100 / n;
          h += `<i style="left:${x}%;--c:${cols[i % cols.length]};--d:${(i % 5) * .35}s"></i>`;
        }
        g.innerHTML = h;
      };
      build(); addEventListener('resize', () => { clearTimeout(g._t); g._t = setTimeout(build, 200); });
      header.appendChild(g);
    }
    // приветствие на заставке
    const sub = document.querySelector('.welcome-sub');
    if (sub) { const p = document.createElement('p'); p.className = 'ny-hello'; p.textContent = `С Новым ${year} годом!`; sub.after(p); }
    // плашка на фото первого экрана
    const ph = document.querySelector('.hero-ph');
    if (ph) {
      const c = document.createElement('div'); c.className = 'hchip ny-chip';
      c.innerHTML = `<span>Встречаем</span><b>${year} вместе</b>`;
      ph.appendChild(c);
      const br = document.createElement('div'); br.className = 'ny-branch'; br.setAttribute('aria-hidden', 'true');
      // еловая ветка: ствол + густая хвоя двумя оттенками + два шара на нитках
      let needles = '';
      for (let i = 0; i < 34; i++) {
        const t = i / 33, x = 6 + t * 150, y = 14 + t * 34 + Math.sin(t * 2.6) * 5, L = 20 - t * 7;
        const a1 = -2.2 + Math.sin(i) * .15, a2 = 1.0 + Math.cos(i) * .15, a3 = -1.2, a4 = 2.1;
        needles += `<path d="M${x} ${y} l${(Math.cos(a1) * L).toFixed(1)} ${(Math.sin(a1) * L).toFixed(1)}M${x} ${y} l${(Math.cos(a2) * L).toFixed(1)} ${(Math.sin(a2) * L).toFixed(1)}" stroke="${i % 2 ? '#1F6B3A' : '#2E8B4E'}"/>`;
        needles += `<path d="M${x + 2} ${y} l${(Math.cos(a3) * L * .8).toFixed(1)} ${(Math.sin(a3) * L * .8).toFixed(1)}M${x + 2} ${y} l${(Math.cos(a4) * L * .8).toFixed(1)} ${(Math.sin(a4) * L * .8).toFixed(1)}" stroke="${i % 2 ? '#2E8B4E' : '#3FA35F'}"/>`;
      }
      const ball = (x, y, len, c) => `<path d="M${x} ${y} v${len}" stroke="#B08D57" stroke-width="1.2"/><circle cx="${x}" cy="${y + len + 9}" r="9" fill="${c}"/><rect x="${x - 3}" y="${y + len - 1}" width="6" height="4" rx="1" fill="#C9A86A"/><circle cx="${x - 3}" cy="${y + len + 6}" r="2.6" fill="#fff" opacity=".65"/>`;
      br.innerHTML = `<svg viewBox="0 0 170 110"><g fill="none" stroke-linecap="round" stroke-width="2.4">${needles}<path d="M2 12 C50 26 100 40 162 52" stroke="#6B4423" stroke-width="3.2"/></g>${ball(58, 28, 20, '#C2410C')}${ball(112, 40, 32, '#B91C1C')}</svg>`;
      ph.appendChild(br);
    }
    if (calm) return;
    // снег
    const cv = document.createElement('canvas'); cv.className = 'ny-snow'; cv.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cv);
    const ctx = cv.getContext('2d');
    let W, H, dpr, flakes = [];
    const resize = () => {
      dpr = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
      cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(70, Math.max(26, W * H / 16000)));
      flakes = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 1.2 + Math.random() * 2.6,
        v: .35 + Math.random() * .8, s: Math.random() * 6.28, w: .4 + Math.random() * .8 }));
    };
    resize(); addEventListener('resize', resize);
    let last = 0, run = true;
    document.addEventListener('visibilitychange', () => { run = !document.hidden; if (run) requestAnimationFrame(tick); });
    function tick(t) {
      if (!run) return;
      const dt = Math.min((t - last) / 16.7 || 1, 3); last = t;
      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) {
        f.y += f.v * dt; f.s += .012 * dt; f.x += Math.sin(f.s) * f.w * .5 * dt;
        if (f.y > H + 5) { f.y = -5; f.x = Math.random() * W; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283);
        ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.shadowColor = 'rgba(70,95,130,.45)'; ctx.shadowBlur = 3;
        ctx.fill();
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
})();
