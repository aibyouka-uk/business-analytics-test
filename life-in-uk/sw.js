/* Life in the UK Test Prep - offline cache for the GitHub Pages copy under life-in-uk/ only.
   VERSION is a hash of the app shell files; change any of them and rebuild sw.js so browsers
   detect a new service worker, which re-downloads the shell and replaces the old cache. */
"use strict";
var VERSION = "b56df5fd3d6a";
var PREFIX = "liuk-offline-";
var CACHE = PREFIX + VERSION;
var SHELL = ["./index.html", "./manifest.webmanifest", "./apple-touch-icon.png", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png"];
var INDEX = new URL("./index.html", self.location.href).href;

function isShellAsset(url) {
  for (var i = 0; i < SHELL.length; i++) {
    if (url.href === new URL(SHELL[i], self.location.href).href) return true;
  }
  return false;
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      // cache: "reload" bypasses the HTTP cache (GitHub Pages sends max-age=600) so the new version is fetched fresh.
      return Promise.all(SHELL.map(function (path) {
        var url = new URL(path, self.location.href).href;
        return fetch(new Request(url, { cache: "reload", credentials: "same-origin" })).then(function (res) {
          if (!res || !res.ok) throw new Error("Precache failed: " + path);
          return cache.put(url, res);
        });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        // Only delete this app's own old caches.
        if (k.indexOf(PREFIX) === 0 && k !== CACHE) return caches.delete(k);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function offlineFallback() {
  return caches.open(CACHE).then(function (cache) { return cache.match(INDEX); }).then(function (hit) {
    return hit || new Response("Offline and the app is not cached yet. Connect once to load it.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  });
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  var scope = new URL(self.registration.scope);
  // Never touch other origins or anything outside this service worker's folder.
  if (url.origin !== scope.origin || url.origin !== self.location.origin) return;
  if (url.pathname.indexOf(scope.pathname) !== 0) return;

  if (req.mode === "navigate") {
    // Serve the cached app straight away (works offline); when online, refresh the cached copy in the background.
    event.respondWith(
      caches.open(CACHE).then(function (cache) {
        return cache.match(INDEX).then(function (hit) {
          var refresh = fetch(new Request(INDEX, { cache: "no-cache", credentials: "same-origin" })).then(function (res) {
            if (res && res.ok && res.type === "basic") {
              var copy = res.clone();
              return cache.put(INDEX, copy).then(function () { return res; });
            }
            return res;
          });
          if (hit) {
            event.waitUntil(refresh.catch(function () { }));
            return hit;
          }
          return refresh.catch(function () { return offlineFallback(); });
        });
      }).catch(function () { return offlineFallback(); })
    );
    return;
  }

  if (isShellAsset(url)) {
    event.respondWith(
      caches.open(CACHE).then(function (cache) {
        return cache.match(url.href).then(function (hit) {
          return hit || fetch(req);
        });
      }).catch(function () { return fetch(req); })
    );
  }
});
