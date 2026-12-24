const version = 'precifica3d-v4';
const assets = ['./', './index.html', './style.css?v=4', './app.mjs?v=4', './pricing.mjs?v=4', './catalog.mjs?v=4',
  './firebase-config.mjs?v=4', './icon.svg', './icon-192.png', './icon-512.png', './app.webmanifest'];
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

