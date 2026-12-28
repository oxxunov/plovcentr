// Плов Центр · Домодедово · GitHub Pages
const $ = id => document.getElementById(id);
const BUILD = Number(document.querySelector('meta[name="pc-build"]').content);
const scope = new URL('./',location.href);
const sessionKey = name => 'plov:' + scope.pathname + ':' + name;
const readSession = key => { try { return sessionStorage.getItem(sessionKey(key)); } catch { return null; } };
const remember = (key,value) => { try { sessionStorage.setItem(sessionKey(key),value); } catch {} };

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

let categories = [];
let dishes = [];
let sectionEls = [];   // [{ id, el }]
let tabEls = new Map(); // catId → button
let cardEls = [];      // [{ el, hay, catId }]
let activeId = null;
let rendered = false;
let info = null;      // settings/contacts
let style = 'cards';  // cards — карточки блюд; pages — меню-картинки
let pcats = [];
let pages = [];
const tabCats = () => (style === 'pages' ? pcats : categories);

/* ═════════ Розетка с ляганa ═════════ */
function rosette() {
  const P = 'pathLength="1"';
  let petals = '', dots = '';
  for (let k = 0; k < 12; k++) {
    petals += `<path ${P} transform="rotate(${k * 30})" d="M0-82C14-66 14-46 0-34C-14-46-14-66 0-82Z"/>`;
    dots += `<circle class="r-dot" r="2.6" cx="0" cy="-74" transform="rotate(${k * 30 + 15})"/>`;
  }
  return `<svg class="rosette" viewBox="-100 -100 200 200" aria-hidden="true">
    <circle ${P} r="95"/><circle ${P} r="86"/>${petals}
    <path ${P} d="M0-30L30 0 0 30-30 0Z"/><path ${P} transform="rotate(45)" d="M0-30L30 0 0 30-30 0Z"/>
    <circle class="r-core" ${P} r="12"/>${dots}</svg>`;
}
const ROSETTE = rosette();
document.querySelectorAll('[data-rosette]').forEach((n) => { n.innerHTML = ROSETTE; });

// Сохраняем фирменное приветствие только при первом входе за сеанс.
(function welcome() {
  const box = $('welcome');
  if (reduceMotion || readSession('welcome') || location.hash || document.readyState === 'complete' || performance.now() > 2000) {
    box.remove();
    return;
  }
  remember('welcome','1');
  box.hidden = false;
  document.body.classList.add('is-locked');
  const close = () => {
    if (box.classList.contains('out')) return;
    clearTimeout(timer);
    box.classList.add('out');
    document.body.classList.remove('is-locked');
    document.removeEventListener('keydown',close);
    window.removeEventListener('wheel',close);
    setTimeout(() => box.remove(),350);
  };
  const timer = setTimeout(close,1600);
  box.addEventListener('click',close,{once:true});
  box.addEventListener('touchstart',close,{passive:true,once:true});
  document.addEventListener('keydown',close);
  window.addEventListener('wheel',close,{passive:true});
})();
$('logo').addEventListener('click', e => {
  e.preventDefault();
  window.scrollTo({top:0,behavior:reduceMotion ? 'auto' : 'smooth'});
  setActive(tabCats()[0]?.id);
});

/* ═════════ Высота липкой шапки ═════════ */
let stickyH = 104;
function measureSticky() {
  const h = $('header').offsetHeight;
  if (h && h !== stickyH) {
    stickyH = h;
    document.documentElement.style.setProperty('--sticky-h', h + 'px');
    if (rendered) watchSections();
  }
}
if ('ResizeObserver' in window) new ResizeObserver(measureSticky).observe($('header'));
else window.addEventListener('resize',measureSticky);
measureSticky();

/* ═════════ Утилиты ═════════ */
const norm = (s) => String(s ?? '').toLowerCase().replace(/ё/g, 'е');
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 10 || h >= 20) ? b : c; };
const fmtPrice = (n) => Number(n || 0).toLocaleString('ru-RU');

/* ═════════ Фото: base64 → Blob-URL, лениво, с декодированием вне кадра ═════════
   Раньше все base64-фото (мегабайты) вставлялись строкой в HTML и браузер разбирал их
   разом. Теперь картинка получает адрес только когда подъезжает к экрану. */
const blobUrls = new Map(); // строка фото → Promise<objectURL>
function photoSrc(photo) {
  if (!photo.startsWith('data:')) return Promise.resolve(photo);
  let p = blobUrls.get(photo);
  if (!p) {
    // fetch(data:) раскодирует картинку вне главного потока — прокрутка не дёргается
    p = fetch(photo).then((r) => r.blob()).then((b) => URL.createObjectURL(b)).catch(() => photo);
    blobUrls.set(photo, p);
  }
  return p;
}

const imgIO = new IntersectionObserver((entries) => {
  for (const en of entries) {
    if (!en.isIntersecting) continue;
    const img = en.target;
    imgIO.unobserve(img);
    const src = img._photo;
    if (!src) continue;
    img._photo = null;
    photoSrc(src).then((u) => {
      img.src = u;
      const show = () => {
        img.classList.add('ready');
        img.parentElement?.classList.add('has-photo');
        img.parentElement?.classList.remove('unavailable');
      };
      if (img.decode) img.decode().then(show, () => { img.complete && img.naturalWidth ? show() : fail(img); });
      else { img.onload = show; img.onerror = () => fail(img); }
    });
  }
}, { rootMargin: '380px 0px' });

function fail(img) {
  const wrap = img.parentNode;
  if (wrap?.classList.contains('pg')) {
    wrap.classList.remove('has-photo');
    wrap.classList.add('unavailable');
    img.classList.remove('ready');
    img._photo = img.getAttribute('src');
    img.removeAttribute('src');
    return;
  }
  img.remove();
  if (wrap && !wrap.querySelector('.ph')) { const ph = el('div', 'ph'); ph.innerHTML = ROSETTE; wrap.prepend(ph); }
}

/* ═════════ Карточка ═════════ */
function buildCard(d, catName, animate, idx) {
  const off = !!d.unavailable;
  const card = el('article', 'card' + (off ? ' off' : ''));
  if (animate && idx < 12 && !reduceMotion) {
    card.classList.add('enter');
    card.style.animationDelay = (idx * 0.04).toFixed(2) + 's';
  }

  const photo = el('div', 'card-photo');
  if (d.photo) {
    const img = new Image();
    img.alt = d.name || '';
    img.decoding = 'async';
    img._photo = d.photo;
    photo.append(img);
    imgIO.observe(img);
  } else {
    { const ph = el('div', 'ph'); ph.innerHTML = ROSETTE; photo.append(ph); }
  }

  if (d.isHit || off) {
    card.classList.add('has-badge');
    const b = el('div', 'badges');
    if (d.isHit) { const hb = el('span', 'b-hit'); hb.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"/></svg>Хит'; b.append(hb); }
    if (off) b.append(el('span', 'b-off', 'Нет в наличии'));
    photo.append(b);
  }

  const ingredients = Array.isArray(d.ingredients) ? d.ingredients.filter(Boolean) : [];
  card.append(photo);

  const body = el('div', 'card-body');
  body.append(el('h3', 'card-name', d.name || ''));
  body.append(el('p', 'card-desc', d.description || ''));
  const foot = el('div', 'card-foot');
  const price = el('div', 'price', fmtPrice(d.price) + ' ');
  price.append(el('small', null, '₽'));
  foot.append(price);
  if (d.weight != null && d.weight !== '') foot.append(el('span', 'weight', d.weight + ' г'));
  body.append(foot);
  if (ingredients.length) {
    const ing = el('div', 'ingr');
    ingredients.forEach((n) => ing.append(el('span', null, n)));
    body.append(ing);
  }
  card.append(body);

  return { el: card, hay: norm([d.name, d.description, catName, ingredients.join(' ')].join(' ')) };
}

const sortDishes = (arr) => arr
  .map((d, i) => [d, i])
  .sort((a, b) => (!!a[0].unavailable - !!b[0].unavailable) || (a[1] - b[1]))
  .map((x) => x[0]);

/* ═════════ Меню-картинки: одна готовая картинка на позицию ═════════ */
const pageAlt = (p) => p.variants ? p.variants.map(pageAlt).join(' • ') : [p.title, p.weight, p.price].filter(Boolean).join(', ');
function buildPage(p, list, i) {
  const b = el('button', 'pg');
  b.type = 'button';
  b.setAttribute('aria-label', pageAlt(p) || 'Открыть блюдо');
  b.setAttribute('aria-haspopup','dialog');
  const label = el('span','fallback',pageAlt(p));
  label.setAttribute('aria-hidden','true');
  b.append(label);
  if (p.w && p.h) b.style.aspectRatio = `${p.w} / ${p.h}`;
  const img = new Image();
  img.alt = pageAlt(p);
  img.decoding = 'async';
  if (p.w && p.h) { img.width = p.w; img.height = p.h; }
  img._photo = p.photo;
  img.setAttribute('aria-hidden','true');
  b.append(img);
  imgIO.observe(img);
  b.addEventListener('click', () => openViewer(list, i, b));
  return b;
}

/* ═════════ Отрисовка ═════════ */
function render() {
  document.body.classList.toggle('pages-mode', style === 'pages');
  if (style === 'pages') { renderPages(); return; }
  const animate = !rendered;
  const wrap = $('sections');
  const used = new Set();
  imgIO.disconnect();
  cardEls = [];
  sectionEls = [];

  const frag = document.createDocumentFragment();
  let idx = 0;
  const groups = categories.length
    ? categories.map((c) => ({ id: c.id, name: c.name, items: sortDishes(dishes.filter((d) => d.category === c.id)) }))
    : [{ id: 'all', name: '', items: sortDishes(dishes) }];

  groups.forEach((g, gi) => {
    const sec = el('section', 'cat-section');
    sec.id = 'section-' + g.id;
    sec.dataset.cat = g.id;
    if (gi === groups.length - 1) sec.classList.add('is-last');
    if (g.name) sec.append(el('h2', 'cat-title', g.name));
    const grid = el('div', 'cat-grid');
    if (!g.items.length) grid.append(el('p', 'cat-empty', 'Нет блюд в этой категории'));
    g.items.forEach((d) => {
      if (d.photo) used.add(d.photo);
      const c = buildCard(d, g.name, animate, idx++);
      c.catId = g.id;
      cardEls.push(c);
      grid.append(c.el);
    });
    sec.append(grid);
    frag.append(sec);
    sectionEls.push({ id: g.id, el: sec });
  });

  wrap.replaceChildren(frag);
  // освобождаем фото, которых больше нет в меню
  for (const [k, p] of blobUrls) if (!used.has(k)) { p.then((url) => { if (url.startsWith('blob:')) URL.revokeObjectURL(url); }); blobUrls.delete(k); }

  renderTabs();
  rendered = true;
  $('load-error').hidden = true;
  watchSections();
  if ($('search').value.trim()) applySearch();
}

function renderPages() {
  if (searchInp.value) { searchInp.value = ''; $('search-clear').classList.remove('on'); applySearch(); }
  const wrap = $('sections');
  imgIO.disconnect();
  cardEls = [];
  sectionEls = [];
  const frag = document.createDocumentFragment();
  pcats.forEach((c, gi) => {
    const list = pages.filter((p) => p.pcat === c.id);
    const sec = el('section', 'cat-section');
    sec.id = 'section-' + c.id;
    sec.dataset.cat = c.id;
    if (gi === pcats.length - 1) sec.classList.add('is-last');
    sec.append(el('h2', 'cat-title', c.name));
    const grid = el('div', 'pg-grid');
    if (!list.length) grid.append(el('p', 'cat-empty', 'Скоро здесь появится меню'));
    list.forEach((p, i) => grid.append(buildPage(p, list, i)));
    sec.append(grid);
    frag.append(sec);
    sectionEls.push({ id: c.id, el: sec });
  });
  wrap.replaceChildren(frag);
  renderTabs();
  rendered = true;
  $('load-error').hidden = true;
  watchSections();
  revealPages();
}

/* Карточки проявляются при прокрутке в обе стороны: уходят с экрана — прячутся */
let pgIO = null;
function revealPages() {
  if (pgIO) pgIO.disconnect();
  if (reduceMotion || !('IntersectionObserver' in window)) return;
  pgIO = new IntersectionObserver((ents) => {
    for (const e of ents) {
      const t = e.target;
      if (e.isIntersecting) {
        if (t.classList.contains('rv-off') || t.classList.contains('rv-up')) {
          t.style.transitionDelay = (t._col || 0) * 70 + 'ms';
          clearTimeout(t._dl); t._dl = setTimeout(() => { t.style.transitionDelay = ''; }, 700);
        }
        t.classList.remove('rv-off', 'rv-up');
      }
      else { const above = e.boundingClientRect.top < 0; t.classList.toggle('rv-up', above); t.classList.toggle('rv-off', !above); }
    }
  }, { threshold: 0.08 });
  document.querySelectorAll('#sections .pg').forEach((p, i) => { p._col = i % 3; pgIO.observe(p); });
}

/* ═════════ Просмотр картинки на весь экран ═════════ */
let vList = [], vI = 0, vOpen = false, opener = null, closeTimer = 0;
const viewer = $('viewer');
function vShow() {
  const p = vList[vI];
  const img = $('v-img');
  img.hidden = false;
  img.onerror = () => { img.hidden = true; };
  img.src = p.photo;
  img.alt = pageAlt(p);
  // текст блюда под фото: название, вес, цена, состав
  $('v-name').textContent = p.title || '';
  const chips = $('v-chips');
  chips.replaceChildren();
  if (p.weight) chips.append(el('span', 'v-chip', p.weight));
  if (p.price) chips.append(el('span', 'v-chip v-price', p.price));
  chips.hidden = !chips.children.length;
  const d = $('v-desc');
  d.replaceChildren();
  if (p.variants) {
    for (const variant of p.variants) d.append(el('span','v-variant',pageAlt(variant)));
  }
  if (p.desc) { const b = el('b', '', 'Состав: '); d.append(b, p.desc); }
  d.hidden = !p.desc && !p.variants;
  $('v-info').hidden = !p.title;
  $('v-stage').scrollTop = 0;
  $('v-count').textContent = `${vI + 1} из ${vList.length}`;
  $('v-prev').hidden = $('v-next').hidden = vList.length < 2;
  // соседние картинки — заранее, чтобы листалось без ожидания
  if (limitedConnection() || vList.length < 2) return;
  for (const d of [1, -1]) { const n = vList[(vI + d + vList.length) % vList.length]; if (n) { const im = new Image(); im.src = n.photo; } }
}
function openViewer(list, i, trigger) {
  clearTimeout(closeTimer);
  opener = trigger;
  vList = list; vI = i; vOpen = true;
  vShow();
  viewer.hidden = false;
  document.body.classList.add('is-locked');
  for (const node of document.querySelectorAll('header,main,footer,.skip-menu')) node.inert = true;
  $('v-close').focus({preventScroll:true});
  requestAnimationFrame(() => { if (vOpen) viewer.classList.add('on'); });
  history.pushState({ pcViewer: 1 }, '');
}
function closeViewer(fromHistory) {
  if (!vOpen) return;
  vOpen = false;
  viewer.classList.remove('on');
  document.body.classList.remove('is-locked');
  for (const node of document.querySelectorAll('header,main,footer,.skip-menu')) node.inert = false;
  if (opener?.isConnected) opener.focus({preventScroll:true});
  closeTimer = setTimeout(() => { viewer.hidden = true; $('v-img').removeAttribute('src'); }, reduceMotion ? 0 : 220);
  if (!fromHistory && history.state && history.state.pcViewer) history.back();
}
const vStep = (d) => { vI = (vI + d + vList.length) % vList.length; vShow(); };
// кнопка «Назад» на телефоне закрывает картинку, а не уходит с сайта
window.addEventListener('popstate', () => {
  closeViewer(true);
  if (nextBuild) applyUpdate(nextBuild);
});
$('v-close').addEventListener('click', () => closeViewer());
$('v-prev').addEventListener('click', () => vStep(-1));
$('v-next').addEventListener('click', () => vStep(1));
$('v-stage').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeViewer(); });
document.addEventListener('keydown', (e) => {
  if (!vOpen) return;
  if (['ArrowDown','ArrowUp','PageDown','PageUp','Home','End'].includes(e.key)) {
    const stage = $('v-stage');
    const page = stage.clientHeight * 0.75;
    const distance = {ArrowDown:65,ArrowUp:-65,PageDown:page,PageUp:-page,Home:-stage.scrollHeight,End:stage.scrollHeight};
    e.preventDefault();
    stage.scrollTop += distance[e.key];
    return;
  }
  if (e.key === 'Tab') {
    const buttons = [...viewer.querySelectorAll('button:not([hidden])')];
    const index = buttons.indexOf(document.activeElement);
    e.preventDefault();
    buttons[(index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus({preventScroll:true});
  }
  if (e.key === 'Escape') closeViewer();
  else if (e.key === 'ArrowLeft') vStep(-1);
  else if (e.key === 'ArrowRight') vStep(1);
});
const isZoomed = () => (window.visualViewport?.scale || 1) > 1.05;
let vX = null, vY = null, startTop = 0;
$('v-stage').addEventListener('touchstart', (e) => { if (e.touches.length === 1) { startTop = $('v-stage').scrollTop; vX = e.touches[0].clientX; vY = e.touches[0].clientY; } else vX = null; }, { passive: true });
$('v-stage').addEventListener('touchend', (e) => {
  if (vX === null) return;
  const dx = e.changedTouches[0].clientX - vX, dy = e.changedTouches[0].clientY - vY;
  vX = null;
  if (!isZoomed() && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) vStep(dx < 0 ? 1 : -1);
  else if (!isZoomed() && startTop === 0 && $('v-stage').scrollTop === 0 && dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) closeViewer(); // смахнуть вниз — закрыть
}, { passive: true });

/* ═════════ Вкладки ═════════ */
function renderTabs() {
  const inner = $('tabs-inner');
  const ink = $('tab-ink');
  tabEls = new Map();
  const frag = document.createDocumentFragment();
  const cats = tabCats();
  cats.forEach((c) => {
    const b = el('button', 'tab', c.name);
    b.type = 'button';
    b.dataset.cat = c.id;
    b.setAttribute('aria-controls','section-' + c.id);
    b.addEventListener('click', () => goTo(c.id));
    tabEls.set(c.id, b);
    frag.append(b);
  });
  inner.replaceChildren(ink, frag);
  $('tabs').hidden = !cats.length;
  activeId = null;
  if (cats.length) setActive(cats[0].id, false);
}

/* ═════════ Своя плавная прокрутка ═════════
   Встроенная smooth-прокрутка Chrome на телефоне обрывается, когда одновременно
   крутится полоса вкладок или прячется адресная строка. Поэтому и страницу,
   и полосу вкладок анимируем сами через requestAnimationFrame. */
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

let tabsAnim = 0;
function scrollTabsTo(left, animate) {
  const sc = $('tabs-scroll');
  cancelAnimationFrame(tabsAnim);
  tabsAnim = 0;
  const to = Math.max(0, Math.min(sc.scrollWidth - sc.clientWidth, left));
  const from = sc.scrollLeft;
  if (!animate || reduceMotion || Math.abs(to - from) < 2) { sc.scrollLeft = to; return; }
  const t0 = performance.now(), dur = 380;
  const step = (now) => {
    const t = Math.min(1, (now - t0) / dur);
    sc.scrollLeft = from + (to - from) * easeOut(t);
    tabsAnim = t < 1 ? requestAnimationFrame(step) : 0;
  };
  tabsAnim = requestAnimationFrame(step);
}
// палец на полосе вкладок — сразу отдаём её пальцу
$('tabs-scroll').addEventListener('touchstart', () => { cancelAnimationFrame(tabsAnim); tabsAnim = 0; }, { passive: true });

let inkFrame = 0;
function setActive(id, animate = true) {
  if (!id || id === activeId) return;
  const prev = tabEls.get(activeId);
  const tab = tabEls.get(id);
  activeId = id;
  if (!tab) return;
  prev?.classList.remove('on');
  prev?.removeAttribute('aria-current');
  tab.setAttribute('aria-current','true');
  tab.classList.add('on');
  const ink = $('tab-ink');
  cancelAnimationFrame(inkFrame);
  inkFrame = requestAnimationFrame(() => {
    ink.classList.toggle('no-anim', !animate || !ink.classList.contains('ready'));
    ink.style.transform = `translateX(${tab.offsetLeft}px)`;
    ink.style.width = tab.offsetWidth + 'px';
    ink.classList.add('ready');
    const sc = $('tabs-scroll');
    scrollTabsTo(tab.offsetLeft - (sc.clientWidth - tab.offsetWidth) / 2, animate);
  });
}
// Пересчёт только при смене ширины (поворот экрана). Адресная строка меняет лишь высоту.
function updateTabSize() {
  const id = activeId;
  activeId = null;
  setActive(id,false);
}
if ('ResizeObserver' in window) new ResizeObserver(updateTabSize).observe($('tabs-inner'));
document.fonts?.ready.then(updateTabSize);
let lastW = innerWidth;
window.addEventListener('resize', () => {
  if (innerWidth === lastW) return;
  lastW = innerWidth;
  updateTabSize();
}, { passive: true });

/* Активная секция — через IntersectionObserver на тонкой линии под шапкой.
   Никаких замеров при каждом событии скролла. */
let secIO = null;
let lockScroll = false;
let pendingId = null;
function watchSections() {
  secIO && secIO.disconnect();
  if (!sectionEls.length || !tabCats().length) return;
  const below = Math.max(0, innerHeight - stickyH - 2);
  secIO = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.isIntersecting) {
        pendingId = en.target.dataset.cat;
        if (!lockScroll) setActive(pendingId);
      }
    }
  }, { rootMargin: `-${stickyH + 1}px 0px -${below}px 0px` });
  sectionEls.forEach((s) => secIO.observe(s.el));
  // Блок контактов/отзывов под меню держит активной последнюю категорию
  const infoEl = $('info');
  if (!infoEl.hidden && sectionEls.length) {
    infoEl.dataset.cat = sectionEls[sectionEls.length - 1].id;
    secIO.observe(infoEl);
  }
}
let lastH = innerHeight;
window.addEventListener('resize', () => {
  if (Math.abs(innerHeight - lastH) > 80) { lastH = innerHeight; watchSections(); }
}, { passive: true });

let pageAnim = 0;
let navTarget = null;
let releaseT = 0;
function finishNav(completed) {
  const id = navTarget;
  navTarget = null;
  if (completed && id) { pendingId = id; setActive(id); }
  // держим блокировку ещё два кадра, чтобы запоздалые сигналы о промежуточных
  // категориях не перехватили подсветку
  cancelAnimationFrame(releaseT);
  releaseT = requestAnimationFrame(() => {
    releaseT = requestAnimationFrame(() => {
      lockScroll = false;
      if (!completed && pendingId) setActive(pendingId);
    });
  });
}
function stopPageAnim() {
  if (!pageAnim) return;
  cancelAnimationFrame(pageAnim);
  pageAnim = 0;
  finishNav(false);
}
// Посетитель сам взялся за экран — сразу отдаём прокрутку ему
for (const ev of ['touchstart', 'wheel', 'keydown']) {
  window.addEventListener(ev, (e) => {
    if (pageAnim && !(e.target && e.target.closest && e.target.closest('#tabs'))) stopPageAnim();
  }, { passive: true });
}

function goTo(id) {
  if (document.body.classList.contains('searching')) clearSearch(false);
  const s = sectionEls.find((x) => x.id === id);
  if (!s) return;
  cancelAnimationFrame(pageAnim);
  cancelAnimationFrame(releaseT);
  pageAnim = 0;
  setActive(id);
  lockScroll = true;
  navTarget = id;
  const maxY = () => document.documentElement.scrollHeight - innerHeight;
  const targetY = () => Math.max(0, Math.min(maxY(), s.el.getBoundingClientRect().top + scrollY - stickyH + 1));
  let to = targetY();
  let from = scrollY;
  if (reduceMotion || Math.abs(to - from) < 2) { window.scrollTo(0, to); finishNav(true); return; }
  // Далеко — мгновенно подходим ближе и плавно доезжаем последние ~1,2 экрана:
  // не нужно на лету рисовать десятки карточек между категориями
  const near = innerHeight * 1.2;
  if (Math.abs(to - from) > near) {
    from = to - Math.sign(to - from) * near;
    window.scrollTo(0, from);
  }
  const dur = Math.min(560, 260 + Math.abs(to - from) * 0.3);
  const t0 = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - t0) / dur);
    to = targetY(); // если высота страницы изменилась по ходу — цель уточняется
    window.scrollTo(0, from + (to - from) * easeInOut(t));
    if (t < 1) pageAnim = requestAnimationFrame(step);
    else { pageAnim = 0; finishNav(true); }
  };
  pageAnim = requestAnimationFrame(step);
}

/* ═════════ Поиск: фильтр на месте ═════════ */
const searchInp = $('search');
let searchT = 0;
searchInp.addEventListener('input', () => {
  $('search-clear').classList.toggle('on', !!searchInp.value);
  clearTimeout(searchT);
  searchT = setTimeout(applySearch, 110);
});
searchInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') searchInp.blur(); if (e.key === 'Escape') clearSearch(); });
$('search-clear').addEventListener('click', () => {
  if (!searchInp.value && headerEl.classList.contains('search-on')) { headerEl.classList.remove('search-on'); return; }
  clearSearch(true);
});

const headerEl = $('header');
$('search-open').addEventListener('click', () => {
  headerEl.classList.add('search-on');
  searchInp.focus();
});
searchInp.addEventListener('blur', () => {
  setTimeout(() => { if (!searchInp.value && document.activeElement !== searchInp) headerEl.classList.remove('search-on'); }, 120);
});

function applySearch() {
  const raw = searchInp.value.trim();
  const q = norm(raw);
  const body = document.body;
  if (!q) {
    if (body.classList.contains('searching')) {
      body.classList.remove('searching');
      cardEls.forEach((c) => c.el.classList.remove('miss'));
      sectionEls.forEach((s) => s.el.classList.remove('miss'));
      $('search-bar').hidden = true;
      $('search-empty').hidden = true;
    }
    return;
  }
  const wasSearching = body.classList.contains('searching');
  body.classList.add('searching');
  const words = q.split(/\s+/);
  const hitBySec = new Map();
  let total = 0;
  for (const c of cardEls) {
    const ok = words.every((w) => c.hay.includes(w));
    c.el.classList.toggle('miss', !ok);
    if (ok) { total++; hitBySec.set(c.catId, true); }
  }
  sectionEls.forEach((s) => s.el.classList.toggle('miss', !hitBySec.get(s.id)));
  $('search-term').textContent = raw;
  $('search-count').textContent = total ? `${total} ${plural(total, 'блюдо', 'блюда', 'блюд')}` : 'Ничего';
  $('search-bar').hidden = false;
  $('search-empty').hidden = total > 0;
  if (!wasSearching) window.scrollTo({ top: 0 });
}
function clearSearch(focus) {
  searchInp.value = '';
  $('search-clear').classList.remove('on');
  applySearch();
  if (focus) searchInp.focus();
}


/* ═════════ Как нас найти · Отзывы ═════════ */
function yandexSrc(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/src\s*=\s*["']([^"']+)["']/i);
  let u = (m ? m[1] : s).replace(/&amp;/g, '&');
  if (u.startsWith('//')) u = 'https:' + u;
  try {
    const url = new URL(u);
    if (url.protocol !== 'https:' || !/(^|\.)yandex\.(ru|com|by|kz|uz|net)$/.test(url.hostname)) return '';
    return url.href;
  } catch { return ''; }
}
const yaLink = (u) => (/^https:\/\/([a-z0-9-]+\.)*yandex\.(ru|com|by|kz|uz)\//i.test(u || '') ? u : '');

// Карта и отзывы Яндекса грузятся только после нажатия посетителя (условия Яндекс Карт, п. 8.1).
// Согласие запоминается в этом браузере — при следующих заходах виджеты грузятся сами, когда до них долистали.
const YA_OK = 'pc_ya_consent';
let yaConsent = false;
try { yaConsent = localStorage.getItem(YA_OK) === '1'; } catch {}

function loadFrame(box) {
  const src = box.dataset.src;
  if (!src || box.querySelector('iframe')) return;
  const f = document.createElement('iframe');
  f.src = src;
  f.title = box.id === 'map-box' ? 'Плов Центр на карте' : 'Отзывы о Плов Центре';
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  f.allowFullscreen = box.id === 'map-box';
  f.addEventListener('load', () => { f.classList.add('ready'); box.classList.add('loaded'); });
  box.insertBefore(f, box.querySelector('.map-shield'));
}

const frameIO = new IntersectionObserver((entries) => {
  for (const en of entries) {
    if (!en.isIntersecting || !yaConsent) continue;
    frameIO.unobserve(en.target);
    loadFrame(en.target);
  }
}, { rootMargin: '600px 0px' });

document.querySelectorAll('[data-ya-load]').forEach((btn) => btn.addEventListener('click', () => {
  yaConsent = true;
  try { localStorage.setItem(YA_OK, '1'); } catch {}
  const box = btn.closest('.map-box, .rev-box');
  btn.disabled = true;
  btn.textContent = 'Загружается…';
  loadFrame(box);
}));

function setFrame(box, src) {
  box.hidden = !src;
  if (!src || box.dataset.src === src) return;
  box.dataset.src = src;
  const old = box.querySelector('iframe');
  if (old) old.remove();
  box.classList.remove('loaded');
  const btn = box.querySelector('[data-ya-load]');
  if (btn) { btn.disabled = false; btn.textContent = box.id === 'map-box' ? 'Показать карту' : 'Показать отзывы'; }
  frameIO.observe(box);
}

function renderInfo() {
  const c = info || {};
  const showC = !!c.showContacts;
  const showR = !!c.showReviews;
  const wasHidden = $('info').hidden;
  $('backup-contact').hidden = true;
  $('info').hidden = !(showC || showR);
  document.body.classList.toggle('has-info', showC || showR);
  if (wasHidden !== $('info').hidden && rendered) watchSections();

  // Контакты
  $('info-contacts').hidden = !showC;
  if (showC) {
    const addr = (c.address || '').trim();
    $('i-addr').textContent = addr;
    $('i-addr-row').hidden = !addr;

    const hw = (c.hoursWeek || '').trim(), he = (c.hoursWeekend || '').trim();
    const hrs = $('i-hours');
    hrs.replaceChildren();
    if (hw && he && hw.toLowerCase() !== he.toLowerCase()) {
      hrs.append(`Пн–Пт: ${hw}`, document.createElement('br'), `Сб–Вс: ${he}`);
    } else hrs.textContent = hw || he;
    $('i-hours-row').hidden = !(hw || he);

    const phone = (c.phone || '').trim();
    const digits = phone.replace(/\D/g, '').replace(/^8(?=\d{10}$)/, '7');
    $('i-phone').textContent = phone;
    $('i-phone-row').hidden = !phone;
    $('i-call').hidden = !digits;
    if (digits) $('i-call').href = 'tel:+' + digits;
    $('i-wa').hidden = !(digits && c.whatsapp);
    if (digits) $('i-wa').href = 'https://wa.me/' + digits;

    const yaUrl = yaLink(c.yandexUrl);
    const route = yaUrl || (addr ? 'https://yandex.ru/maps/?text=' + encodeURIComponent('Плов Центр, ' + addr) : '');
    $('i-route').hidden = !route;
    if (route) $('i-route').href = route;

    const mapSrc = yandexSrc(c.mapsEmbed);
    setFrame($('map-box'), mapSrc);
    $('map-box').parentNode.classList.toggle('solo', !mapSrc);
  }

  // Отзывы
  $('info-reviews').hidden = !showR;
  if (showR) {
    const yaUrl = yaLink(c.yandexUrl);
    setFrame($('rev-box'), yandexSrc(c.reviewsEmbed));
    $('i-rev-all').hidden = !yaUrl;
    if (yaUrl) $('i-rev-all').href = yaUrl;
  }
}

// Карта на телефоне: сначала тап, потом можно двигать — иначе палец «застревает» в карте при прокрутке меню
$('map-shield').addEventListener('click', (e) => { e.currentTarget.remove(); });

// Встроенная текстовая версия остаётся на экране, если JSON не пришёл.
let registration = null, requesting = false, checking = false;
let nextBuild = 0, reloading = false, lastCheck = 0, keepTimer;
const limitedConnection = () => {
  const network = navigator.connection;
  return !!network && (network.saveData || ['slow-2g','2g'].includes(network.effectiveType));
};
async function requestJSON(path, fresh = false) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(),fresh ? 7000 : 15000);
  try {
    const response = await fetch(path,{signal:ctl.signal,cache:fresh ? 'no-store' : 'default'});
    if (!response.ok) throw Error('HTTP ' + response.status);
    return await response.json();
  } finally { clearTimeout(timer); }
}
async function load() {
  if (requesting) return;
  requesting = true;
  try {
    const data = await requestJSON('menu.json?v=' + BUILD);
    if (data.build > BUILD) { checkVersion(true); throw Error("Другая версия"); }
    if (data.build !== BUILD || !data.ok || !data.pcats?.length || !data.pages?.length) throw Error('Нет меню');
    info = data.info;
    style = data.style;
    pages = data.pages;
    pcats = data.pcats;
    render();
    renderInfo();
    $('load-error').hidden = true;
    const target = readSession('resume-' + BUILD);
    if (target) {
      remember('resume-' + BUILD,'');
      requestAnimationFrame(() => goTo(target));
    }
    keepOffline();
  } catch {
    $('load-error').hidden = false;
  } finally { requesting = false; }
}
$('retry').addEventListener('click',load);

// Кэш хранится в браузере в пределах свободного места. Экономия трафика — только просмотренные фото.
function keepOffline() {
  clearTimeout(keepTimer);
  if (!rendered || !navigator.onLine || !registration?.active) return;
  keepTimer = setTimeout(() => {
    if (document.hidden) return;
    const viewed = [...document.querySelectorAll('button.pg img.ready')].map(img => img.src);
    registration.active?.postMessage({type:'keep',build:BUILD,download:!limitedConnection(),viewed});
  },3000);
}

// Активный обработчик подтверждает готовность именно этой сборки.
// Перезагрузка одна, с возвратом в раздел. Чтение состава блюда не прерываем.
function applyUpdate(build) {
  if (!Number.isSafeInteger(build) || build <= BUILD || reloading) return;
  nextBuild = build;
  if (vOpen || document.hidden) return;
  if (readSession('reload') === String(build) || Number(new URL(location.href).searchParams.get('pc')) >= build) return;
  reloading = true;
  remember('reload',String(build));
  if (activeId && scrollY > 50) remember('resume-' + build,activeId);
  const target = new URL(location.href);
  target.searchParams.set('pc',build);
  location.replace(target);
}
function askController() {
  navigator.serviceWorker?.controller?.postMessage({type:'build'});
}
async function checkVersion(force = false) {
  if (document.hidden || !navigator.onLine || checking || (!force && Date.now()-lastCheck < 60000)) return;
  checking = true;
  lastCheck = Date.now();
  try {
    const version = await requestJSON('version.json?check=' + Math.floor(lastCheck/60000),true);
    if (version.build <= BUILD) return;
    if (registration) {
      await registration.update();
      askController();
    } else if (!navigator.serviceWorker?.controller) {
      // Без Service Worker не уходим со старой страницы при неполной публикации.
      const response = await fetch('./?pc=' + version.build,{cache:'no-store'});
      if (response.ok && (await response.text()).includes('name="pc-build" content="' + version.build + '"')) applyUpdate(version.build);
    }
  } catch { /* Нет сети — продолжаем показывать сохранённое меню. */ }
  finally { checking = false; }
}
if ('serviceWorker' in navigator && window.isSecureContext) {
  const sw = navigator.serviceWorker;
  sw.addEventListener('message',e => {
    if (e.source === sw.controller && e.data?.type === 'build') applyUpdate(e.data.build);
  });
  sw.addEventListener('controllerchange',() => {
    askController();
    keepOffline();
  });
  sw.register('sw.js',{scope:'./',updateViaCache:'none'}).then(reg => {
    registration = reg;
    askController();
    return sw.ready;
  }).then(keepOffline).catch(() => {});
}
const pageUrl = new URL(location.href);
if (Number(pageUrl.searchParams.get('pc')) === BUILD) {
  pageUrl.searchParams.delete('pc');
  history.replaceState(history.state,'',pageUrl);
}
function resume() {
  if (document.hidden) return;
  if (nextBuild) applyUpdate(nextBuild);
  checkVersion();
  keepOffline();
}
window.addEventListener('pageshow',e => { if (e.persisted) resume(); });
document.addEventListener('visibilitychange',resume);
window.addEventListener('online',() => {
  if (!rendered) load();
  document.querySelectorAll('.pg.unavailable img').forEach(img => imgIO.observe(img));
  if (vOpen && $('v-img').hidden) vShow();
  checkVersion(true);
  keepOffline();
});
setTimeout(checkVersion,1000);
setInterval(checkVersion,300000);


// первый экран: плашки и цифры проявляются при прокрутке в обе стороны
(function revealHero() {
  const els = [...document.querySelectorAll('.rv-h')];
  if (!els.length || !('IntersectionObserver' in window)) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // счётчики: 0 → значение, повторяются каждый раз при возвращении к блоку
  const countUp = (n, delay) => {
    const to = parseFloat(n.dataset.count), dec = +(n.dataset.dec || 0), dur = 1300;
    const fmt = (v) => v.toLocaleString('ru-RU', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    cancelAnimationFrame(n._raf); n.textContent = fmt(0);
    const t0 = performance.now() + delay;
    const step = (t) => {
      const k = Math.min(Math.max((t - t0) / dur, 0), 1);
      n.textContent = fmt(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) n._raf = requestAnimationFrame(step);
    };
    n._raf = requestAnimationFrame(step);
  };
  els.forEach((el, i) => { el._i = i; el.classList.add('rv-off'); });
  const io = new IntersectionObserver((list) => {
    list.forEach((e) => {
      const el = e.target;
      if (e.isIntersecting) {
        el.style.transitionDelay = (Math.min(el._i, 4) * 70) + 'ms';
        el.classList.remove('rv-off', 'rv-up');
        setTimeout(() => { el.style.transitionDelay = ''; }, 700);
        const n = el.querySelector('[data-count]');
        if (n) countUp(n, Math.min(el._i, 4) * 70);
      } else {
        el.classList.add(e.boundingClientRect.top < 0 ? 'rv-up' : 'rv-off');
      }
    });
  }, { threshold: 0.08 });
  els.forEach((el) => io.observe(el));
})();

load();
/* pc-build 37 */
