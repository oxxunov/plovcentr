// Один номер выпуска у index.html, menu.json, ресурсов и рабочего кэша.
const BUILD = 37;
const ROOT = self.registration.scope;
const url = path => new URL(path, ROOT).href;
const PREFIX = 'plov:' + ROOT + ':shell:';
const SHELL = PREFIX + BUILD;
const IMAGES = 'plov:' + ROOT + ':photos';
const MENU = 'menu.json?v=' + BUILD;
const files = [
  './', MENU, 'assets/menu.css?v=' + BUILD, 'assets/menu.js?v=' + BUILD,
  'assets/ny.js?v=' + BUILD, 'assets/fonts/onest.woff', 'assets/fonts/unbounded.woff',
  'assets/img/hero-plov.jpg', 'assets/img/mark.svg'
];
const shellUrls = new Set(files.map(url));
const photoUrl = value => value.startsWith(url('uploads/')) && /\.(jpg|jpeg|png|svg|webp)$/i.test(value);
const validPhoto = response => response.ok && /^image\//i.test(response.headers.get('content-type') || '');

async function shellResource(file, refresh) {
  const request = new Request(url(file), {cache: refresh ? 'reload' : 'default'});
  const response = await fetch(request);
  if (!response.ok || response.redirected) throw Error('Не загружен ' + file);
  const type = response.headers.get('content-type') || '';
  if (file === './') {
    const html = await response.clone().text();
    if (!html.includes('name="pc-build" content="' + BUILD + '"') || !html.includes('</html>')) throw Error('Другая версия страницы');
  } else if (file === MENU) {
    const data = await response.clone().json();
    if (data.build !== BUILD || !data.ok || !data.pages?.length || !data.pcats?.length ||
        !data.pages.every(p => photoUrl(url(p.photo)))) throw Error('Не совпадает меню');
  } else if (file.includes('assets/img/') && !validPhoto(response)) {
    throw Error('Нет изображения');
  } else if (file.includes('assets/fonts/')) {
    if ((await response.clone().arrayBuffer()).byteLength < 1000 || type.includes('html')) throw Error('Нет шрифта');
  } else if (file.includes('?v=')) {
    if (type.includes('html') || !(await response.clone().text()).trimEnd().endsWith('/* pc-build ' + BUILD + ' */')) throw Error('Ресурс другого выпуска');
  }
  return response;
}
async function installShell() {
  // Новая сборка проверяется целиком до переключения. Прежняя продолжает работать при сбое.
  const upgrading = !!self.registration.active;
  const responses = await Promise.all(files.map(file => shellResource(file, upgrading)));
  const cache = await caches.open(SHELL);
  await Promise.all(files.map((file,i) => cache.put(url(file), responses[i])));
  await self.skipWaiting();
}
self.addEventListener('install', event => event.waitUntil(installShell()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  await self.clients.claim();
  for (const key of await caches.keys()) {
    if (key.startsWith(PREFIX) && key !== SHELL) await caches.delete(key);
    if (new URL(ROOT).pathname === '/' && /^pc-shell-b\d+$/.test(key)) await caches.delete(key);
  }
})()));
async function cachedResource(key) {
  const cache = await caches.open(SHELL);
  const hit = await cache.match(key);
  if (hit) return hit;
  const response = await shellResource(files.find(f => url(f) === key), true);
  await cache.put(key, response.clone()).catch(() => {});
  return response;
}

// В каждой выдаче у новой фотографии новый путь. Сохраняем исходные байты.
const pending = new Map();
async function savePhoto(key, background) {
  const cache = await caches.open(IMAGES).catch(() => null);
  if (!cache && background) throw Error('Нет места для кэша');
  const hit = cache && await cache.match(key);
  if (hit) return hit;
  if (pending.has(key)) return (await pending.get(key)).clone();
  const task = (async () => {
    const response = await fetch(key, {priority:background ? 'low' : 'auto'});
    if (cache && validPhoto(response)) {
      try { await cache.put(key, response.clone()); }
      catch (err) { if (background) throw err; }
    }
    return response;
  })();
  pending.set(key, task);
  try { return (await task).clone(); } finally { pending.delete(key); }
}
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(ROOT)) return;
  const key = req.url.split('?')[0];
  if (req.mode === 'navigate' && (key === ROOT || key === url('index.html'))) {
    event.respondWith(cachedResource(ROOT).catch(() => fetch(req)));
  } else if (shellUrls.has(req.url)) {
    event.respondWith(cachedResource(req.url).catch(() => fetch(req)));
  } else if (photoUrl(key)) {
    event.respondWith(savePhoto(key, false));
  }
});

let running;
async function syncPhotos(allowDownload,viewed) {
  const shell = await caches.open(SHELL);
  const menu = await (await shell.match(url(MENU))).json();
  const want = new Set(menu.pages.map(p => url(p.photo)));
  const cache = await caches.open(IMAGES);
  // Копируем прежний кэш Домодедово без повторного скачивания.
  if (new URL(ROOT).pathname === '/' && await caches.has('pc-img-v1')) {
    const old = await caches.open('pc-img-v1');
    for (const key of await old.keys()) {
      if (!key.url.startsWith(url('uploads/'))) continue;
      if (want.has(key.url) && !await cache.match(key)) {
        const response = await old.match(key);
        if (response && validPhoto(response)) await cache.put(key, response);
      }
      await old.delete(key);
    }
    if (!(await old.keys()).length) await caches.delete('pc-img-v1');
  }
  const have = new Set();
  for (const key of await cache.keys()) {
    if (want.has(key.url)) have.add(key.url);
    else await cache.delete(key);
  }
  const todo = [...want].filter(key => !have.has(key) && (allowDownload || viewed.has(key)));
  let next = 0, failures = 0;
  async function worker() {
    while (next < todo.length && failures < 3) {
      const key = todo[next++];
      try {
        const response = await savePhoto(key, true);
        failures = validPhoto(response) ? 0 : failures + 1;
      } catch (e) {
        failures = e.name === 'QuotaExceededError' ? Infinity : failures + 1;
      }
    }
  }
  await Promise.all([worker(),worker()]);
}
self.addEventListener('message', event => {
  const data = event.data || {};
  if (data.type === 'build') event.source?.postMessage({type:'build',build:BUILD});
  if (data.type !== 'keep' || data.build !== BUILD) return;
  if (!running) running = syncPhotos(data.download,new Set(data.viewed || [])).finally(() => {running = null;});
  event.waitUntil(running.catch(() => {}));
});
