const version = 'precifica3d-v6';
const assets = ['./', './index.html', './style.css?v=5', './app.mjs?v=6', './pricing.mjs?v=5', './catalog.mjs?v=5', './history.mjs?v=5',
  './firebase-config.mjs?v=5', './icon.svg', './icon-192.png', './icon-512.png', './app.webmanifest'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll(assets)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('precifica3d-') && key !== version).map(key => caches.delete(key))
  )));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || !assets.some(asset => new URL(asset, self.registration.scope).href === url.href)) return;
  event.respondWith(caches.open(version).then(async cache => {
    try {
      const response = await fetch(event.request);
      if (response.ok) await cache.put(event.request, response.clone());
      return response;
    } catch {
      return (await cache.match(event.request)) ?? Response.error();
    }
  }));
});


