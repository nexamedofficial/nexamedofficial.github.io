/* NEXAMED service worker.
   Two jobs now: keep the site installable, and make the question banks work with
   the network gone after a first visit.
   Rules, deliberately narrow so a deploy can never be served stale while online:
     - navigations: network first; the cached copy is only the offline fallback.
     - code (JS, CSS): network first, cache as the offline fallback. Online always
       gets the deployed file; offline gets the last one this device saw.
     - images, fonts, the manifest: cache first, they are content-addressed or
       change rarely.
     - the book PDFs: never precached. They are up to 24 MB each. A PDF is kept
       only when the student actually opens it, only if that one file is 6 MB or
       under, and the whole PDF cache is held to 40 MB with the oldest dropped
       first. Range requests are passed straight through.
     - recordings (m4a/mp4/mp3) keep their own on-demand cache.
     - the Worker API and anything cross-origin: untouched.
   Bump VERSION when the rules change; old caches are dropped on activate. */
var VERSION = "v11";
var SHELL = "nexamed-shell-" + VERSION;
var CODE = "nexamed-code-v1";
var MEDIA = "nexamed-media-v1";
var PDFS = "nexamed-pdf-v1";
var PDF_MAX_BYTES = 6 * 1024 * 1024;
var PDF_BUDGET_BYTES = 40 * 1024 * 1024;
var PRECACHE = [
  "/", "/offline.html", "/manifest.webmanifest",
  "/icons/icon-192.png", "/icons/icon-512.png",
  "/icons/icon-maskable-192.png", "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
  /* the question bank's own shell, so the first visit is enough to study offline.
     About 800 KB of code and text; the books are not here and never will be. */
  "/id1-quiz/",
  "/assets/style.css?v=27",
  "/assets/foundation-quiz.js?v=48",
  "/assets/id1-questions.js?v=5",
  "/assets/theme.js", "/assets/gate.js?v=4", "/assets/nexamed.js",
  "/assets/back.js", "/assets/page-fade.js", "/assets/install.js?v=1"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(SHELL).then(function (cache) {
      /* one at a time: a single missing file must not cost us the rest */
      return Promise.all(PRECACHE.map(function (url) {
        return cache.add(url).catch(function () { return null; });
      }));
    })
  );
});

/* the page asks for this when someone taps the update notice */
self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  var keep = [SHELL, CODE, MEDIA, PDFS];
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return keep.indexOf(key) >= 0 ? null : caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); }).then(function () {
      return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
        list.forEach(function (client) {
          try { client.postMessage({ type: "NEXAMED_UPDATED" }); } catch (err) { /* nothing to tell */ }
        });
      });
    })
  );
});

function isAsset(url) {
  return /\.(png|jpe?g|svg|webp|ico|woff2?|ttf|otf)$/i.test(url.pathname);
}
function isCode(url) {
  return /\.(js|css)$/i.test(url.pathname);
}

/* keep the PDF cache under budget: oldest entries go first */
function trimPdfs(cache) {
  return cache.keys().then(function (keys) {
    var total = 0, sizes = [];
    return keys.reduce(function (chain, req) {
      return chain.then(function () {
        return cache.match(req).then(function (res) {
          var len = res ? Number(res.headers.get("content-length") || 0) : 0;
          if (!len && res) { return res.clone().blob().then(function (b) { sizes.push([req, b.size]); total += b.size; }); }
          sizes.push([req, len]); total += len;
        });
      });
    }, Promise.resolve()).then(function () {
      var chain = Promise.resolve();
      sizes.forEach(function (pair) {
        if (total <= PDF_BUDGET_BYTES) return;
        chain = chain.then(function () { total -= pair[1]; return cache.delete(pair[0]); });
      });
      return chain;
    });
  });
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;

  var url;
  try { url = new URL(request.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;   /* fonts from Google, YouTube embeds: leave alone */

  /* range requests (the PDF viewer asks for slices) go straight to the network */
  if (request.headers.get("range")) return;

  /* saved recordings: only ever the ones the student chose */
  if (/\.(m4a|mp4|mp3)$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(MEDIA).then(function (cache) {
        return cache.match(request).then(function (hit) { return hit || fetch(request); });
      })
    );
    return;
  }

  /* books: on demand only, small ones only, under a budget */
  if (/\.pdf$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(PDFS).then(function (cache) {
        return cache.match(request).then(function (hit) {
          if (hit) return hit;
          return fetch(request).then(function (response) {
            var len = Number(response.headers.get("content-length") || 0);
            if (response && response.ok && len && len <= PDF_MAX_BYTES) {
              var copy = response.clone();
              event.waitUntil(cache.put(request, copy).then(function () { return trimPdfs(cache); }));
            }
            return response;
          });
        });
      })
    );
    return;
  }

  if (isCode(url)) {
    event.respondWith(
      fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          event.waitUntil(caches.open(CODE).then(function (cache) { return cache.put(request, copy); }));
        }
        return response;
      }).catch(function () {
        return caches.match(request).then(function (hit) { return hit || Response.error(); });
      })
    );
    return;
  }

  if (isAsset(url) || /\.webmanifest$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(function (hit) {
        return hit || fetch(request).then(function (response) {
          if (response && response.ok) {
            var copy = response.clone();
            event.waitUntil(caches.open(SHELL).then(function (cache) { return cache.put(request, copy); }));
          }
          return response;
        });
      })
    );
    return;
  }

  if (request.mode === "navigate" || /\.html$/.test(url.pathname)) {
    event.respondWith(
      fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          event.waitUntil(caches.open(SHELL).then(function (cache) { return cache.put(request, copy); }));
        }
        return response;
      }).catch(function () {
        return caches.match(request).then(function (hit) {
          return hit || caches.match("/offline.html") || caches.match("/");
        });
      })
    );
  }
});

/* ---------- push ---------- */
self.addEventListener("push", function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (err) { data = { body: event.data ? event.data.text() : "" }; }
  var title = data.title || "NEXAMED";
  var body = data.body || "\u0641\u064A\u0647 \u062C\u062F\u064A\u062F \u0639\u0644\u0649 NEXAMED";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      dir: "rtl",
      lang: "ar",
      tag: "nexamed",
      data: { url: data.url || "/" }
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var target = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i += 1) {
        if (list[i].url.indexOf(target) >= 0 && list[i].focus) return list[i].focus();
      }
      return self.clients.openWindow(target);
    })
  );
});
