/* Keeps the app working with no signal: fresh copy when online, saved copy when not. */
var CACHE = 'tsiyud-5';
var FILES = ['./', 'index.html', 'style.css', 'seed.js', 'logic.js', 'app.js', 'manifest.json', 'icon.svg'];
var WAIT_MS = 3000;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function saved(req) {
  return caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || caches.match('index.html'); });
}

/* The network answer wins if it is good and arrives within WAIT_MS.
   A server error, no signal or a slow signal all fall back to the saved copy. */
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  var fresh = fetch(req, { cache: 'no-cache' }).then(function (res) {
    if (!res || !res.ok) throw new Error('bad answer');
    var copy = res.clone();
    caches.open(CACHE).then(function (c) { c.put(req, copy); });
    return res;
  });

  var slow = new Promise(function (resolve, reject) { setTimeout(reject, WAIT_MS); });

  e.respondWith(
    Promise.race([fresh, slow]).catch(function () {
      return saved(req).then(function (hit) { return hit || fresh; });
    })
  );
  e.waitUntil(fresh.catch(function () {}));
});
