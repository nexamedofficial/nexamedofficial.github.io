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
var VERSION = "v15";
var SHELL = "nexamed-shell-" + VERSION;
var CODE = "nexamed-code-v1";
var MEDIA = "nexamed-media-v1";
var PDFS = "nexamed-pdf-v1";
var PDF_MAX_BYTES = 6 * 1024 * 1024;
var PDF_BUDGET_BYTES = 40 * 1024 * 1024;
/* the whole site: every page plus the CSS and JS those pages load. Generated into
   assets/precache-list.js; the books are deliberately not in it. */
importScripts("/assets/precache-list.js");
var PRECACHE = (self.NEXAMED_PRECACHE || []).concat([
  "/manifest.webmanifest", "/offline.html",
  "/icons/icon-192.png", "/icons/icon-512.png",
  "/icons/icon-maskable-192.png", "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png"
]).filter(function (url, i, all) { return all.indexOf(url) === i; });


/* the webfonts the pages ask for. Cross-origin, so the worker fetches them itself
   at install: first the Google CSS, then every font file that CSS points at. */
var FONT_HOSTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;
var FONT_CSS = [
  "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Orbitron:wght@500;600;700&family=Noto+Sans+Arabic:wght@400;600;700&display=swap",
  "https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;700;800&family=Noto+Sans+Arabic:wght@400;600;700&display=swap",
  "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Orbitron:wght@500;600;700&display=swap",
  "https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;800&display=swap"
];

function cacheFonts(cache) {
  return Promise.all(FONT_CSS.map(function (href) {
    return fetch(href, { mode: "cors" }).then(function (response) {
      if (!response || !response.ok) return null;
      var copy = response.clone();
      return response.text().then(function (css) {
        var files = [];
        css.replace(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g, function (m, u) { files.push(u); return m; });
        return Promise.all([cache.put(href, copy)].concat(files.map(function (u) {
          return fetch(u, { mode: "cors" }).then(function (r) {
            if (r && r.ok) return cache.put(u, r.clone());
            return null;
          }).catch(function () { return null; });
        })));
      });
    }).catch(function () { return null; });
  }));
}

/* The install carries the pages, the code, the fonts, the icons and the module
   card artwork: enough that the app opens at once. Everything else the site
   shows (question figures, practical spots) is filled in quietly afterwards,
   two at a time, and stops the moment the connection drops or the tab goes
   away. Progress is the cache itself, so a fill interrupted by a killed worker
   simply resumes next time. */
var FILL_LATER = self.NEXAMED_PRECACHE_LATER || [];
var FILL_RUNNING = false;
var FILL_STOP = false;
var FILL_GAP_MS = 400;

function fillMissing(cache) {
  return cache.keys().then(function (keys) {
    var have = {};
    keys.forEach(function (request) { have[request.url] = 1; });
    return FILL_LATER.filter(function (url) {
      return !have[new URL(url, self.location.origin).href];
    });
  });
}

function fillLater() {
  if (FILL_RUNNING || !FILL_LATER.length) return;
  FILL_RUNNING = true;
  FILL_STOP = false;
  caches.open(SHELL).then(function (cache) {
    return fillMissing(cache).then(function (queue) {
      function step() {
        if (FILL_STOP || !queue.length) return Promise.resolve();
        var batch = queue.splice(0, 2);
        return Promise.all(batch.map(function (url) {
          return fetch(url).then(function (response) {
            if (!response || !response.ok) { FILL_STOP = true; return null; }
            return cache.put(url, response.clone()).catch(function () { return null; });
          }).catch(function () { FILL_STOP = true; return null; });
        })).then(function () {
          return new Promise(function (done) { setTimeout(done, FILL_GAP_MS); });
        }).then(step);
      }
      return step();
    });
  }).then(function () { FILL_RUNNING = false; }, function () { FILL_RUNNING = false; });
}

self.addEventListener("message", function (event) {
  var data = event.data || {};
  if (data.type === "fill") {
    FILL_STOP = false;
    fillLater();
  } else if (data.type === "pause") {
    FILL_STOP = true;
  }
});

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(SHELL).then(function (cache) {
      /* six at a time: a single missing file must not cost us the rest */
      var queue = PRECACHE.slice();
      function worker() {
        var url = queue.shift();
        if (!url) return Promise.resolve();
        return cache.add(url).catch(function () { return null; }).then(worker);
      }
      var pool = [];
      for (var i = 0; i < 6; i += 1) pool.push(worker());
      return Promise.all([Promise.all(pool), cacheFonts(cache)]);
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
  /* the fill starts just after the new worker takes over, not during activation */
  event.waitUntil(new Promise(function (resolve) {
    setTimeout(function () { resolve(); fillLater(); }, 1500);
  }));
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
  /* webfonts: cache-first, because the site is unreadable without them offline */
  if (FONT_HOSTS.test(request.url)) {
    event.respondWith(
      caches.open(SHELL).then(function (cache) {
        return cache.match(request).then(function (hit) {
          return hit || fetch(request).then(function (response) {
            if (response && response.ok) {
              var copy = response.clone();
              event.waitUntil(cache.put(request, copy));
            }
            return response;
          });
        });
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;   /* YouTube embeds and the like: leave alone */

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
        return caches.match(request).then(function (hit) {
          /* the pages ask for style.css?v=27; the shell holds style.css */
          return hit || caches.match(request, { ignoreSearch: true });
        }).then(function (hit) { return hit || Response.error(); });
      })
    );
    return;
  }

  if (isAsset(url) || /\.webmanifest$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(function (hit) {
        return hit || caches.match(request, { ignoreSearch: true });
      }).then(function (hit) {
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
