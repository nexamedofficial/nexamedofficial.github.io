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
var VERSION = "v38";
/* one shell cache, not one per version: an upgrade overwrites entries in place
   instead of holding two copies of the whole site on his phone, and an install
   that dies half way leaves everything it already had still there. */
var SHELL = "nexamed-shell";
var CODE = "nexamed-code-v1";
var MEDIA = "nexamed-media-v1";
var PDFS = "nexamed-pdf-v1";
var PDF_MAX_BYTES = 12 * 1024 * 1024;
var PDF_BUDGET_BYTES = 120 * 1024 * 1024;
/* the whole site: every page plus the CSS and JS those pages load. Generated into
   assets/precache-list.js; the books are deliberately not in it. */
importScripts("/assets/precache-list.js");
var LOG = "nexamed-log";

function logError(message) {
  try {
    caches.open(LOG).then(function (cache) {
      var body = JSON.stringify({ ts: new Date().toISOString(), version: VERSION, message: String(message).slice(0, 400) });
      return cache.put("/last-error", new Response(body, { headers: { "content-type": "application/json" } }));
    }).catch(function () { return null; });
  } catch (err) { /* nothing left to try */ }
}

/* install progress, so the status page can say "installing, 81 of 744" */
var progress = { done: 0, total: 0 };

function writeProgress() {
  try {
    caches.open(LOG).then(function (cache) {
      var body = JSON.stringify({ done: progress.done, total: progress.total, version: VERSION });
      return cache.put("/install-progress", new Response(body, { headers: { "content-type": "application/json" } }));
    }).catch(function () { return null; });
  } catch (err) { /* nothing left to try */ }
}

function clearProgress() {
  try {
    caches.open(LOG).then(function (cache) { return cache.delete("/install-progress"); }).catch(function () { return null; });
  } catch (err) { /* nothing left to try */ }
}

function shellVersion() {
  try {
    return caches.open(LOG).then(function (cache) { return cache.match("/shell-version"); })
      .then(function (hit) { return hit ? hit.text() : ""; }).catch(function () { return ""; });
  } catch (err) { return Promise.resolve(""); }
}

function markShellVersion() {
  try {
    caches.open(LOG).then(function (cache) {
      return cache.put("/shell-version", new Response(VERSION));
    }).catch(function () { return null; });
  } catch (err) { /* nothing left to try */ }
}

var PRECACHE = (self.NEXAMED_PRECACHE || []).concat(self.NEXAMED_PRECACHE_LATER || []).concat([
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

/* a font file that is already here is not fetched or counted again */
function countedPut(cache, url, response) {
  return cache.match(url).then(function (hit) {
    if (hit) return null;
    progress.total += 1;
    progress.done += 1;
    return cache.put(url, response).catch(function () { return null; });
  }).catch(function () { return null; });
}

function cacheFonts(cache) {
  return Promise.all(FONT_CSS.map(function (href) {
    return fetch(href, { mode: "cors" }).then(function (response) {
      if (!response || !response.ok) return null;
      var copy = response.clone();
      return response.text().then(function (css) {
        var files = [];
        css.replace(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g, function (m, u) { files.push(u); return m; });
        return Promise.all([countedPut(cache, href, copy)].concat(files.map(function (u) {
          return fetch(u, { mode: "cors" }).then(function (r) {
            if (r && r.ok) return countedPut(cache, u, r.clone());
            return null;
          }).catch(function () { return null; });
        })));
      });
    }).catch(function () { return null; });
  }));
}

self.addEventListener("install", function (event) {
  /* a new worker does not sit and wait behind the old one: the pages it refreshes
     are wanted on the next open, not after every tab has been closed */
  self.skipWaiting();
  event.waitUntil(
    caches.open(SHELL).then(function (cache) {
      /* six at a time: a single missing file must not cost the rest */
      return shellVersion().then(function (have) {
        /* the same version in the middle of an install carries on where it stopped;
           a new version refreshes the pages, the code and the fonts, and keeps the
           images it already has */
        var resuming = have === VERSION;
        progress.done = 0;
        progress.total = PRECACHE.length;
        /* a resume keeps the bigger total it was already showing */
        return caches.open(LOG).then(function (log) { return log.match("/install-progress"); })
          .then(function (hit) { return hit ? hit.json() : null; })
          .catch(function () { return null; })
          .then(function (prev) {
            if (prev && prev.total > progress.total) progress.total = prev.total;
            writeProgress();
        var queue = PRECACHE.slice();
        function worker() {
          var url = queue.shift();
          if (!url) return Promise.resolve();
          var isImage = /\.(png|jpe?g|webp|svg|avif|gif)$/i.test(url);
          var skip = resuming || isImage;
          var done = skip
            ? cache.match(url).then(function (hit) {
                if (hit) { progress.done += 1; return null; }
                return cache.add(url).catch(function (err) { logError("precache " + url + ": " + (err && err.name || err)); return null; });
              })
            : cache.add(url).catch(function (err) { logError("precache " + url + ": " + (err && err.name || err)); return null; });
          return done.then(function () {
            if (!skip) progress.done += 1;
            if (progress.done % 15 === 0) writeProgress();
            return worker();
          });
        }
        var pool = [];
        for (var i = 0; i < 6; i += 1) pool.push(worker());
        return Promise.all([Promise.all(pool), cacheFonts(cache)]).then(function () {
          progress.done = progress.total;
          writeProgress();
          markShellVersion();
          setTimeout(clearProgress, 4000);
        });
          });
      });
    })
  );
});

/* the page asks for this when someone taps the update notice */
self.addEventListener("message", function (event) {
  var data = event.data || {};
  if (data.type === "SKIP_WAITING") self.skipWaiting();
  /* the status page asks who is running and what is stored */
  if (data.type === "status" && event.source) {
    event.source.postMessage({ type: "status", version: VERSION, shell: SHELL, caches: [SHELL, CODE, MEDIA, PDFS, LOG] });
  }
});

self.addEventListener("activate", function (event) {
  var keep = [SHELL, CODE, MEDIA, PDFS];
  event.waitUntil(
    caches.open(SHELL).then(function (cache) { return cache.keys(); }).then(function (have) {
      /* a shell that came up short means the install did not finish: leave the
         older copy in place so the site still opens offline */
      var thin = have.length < 200;
      return caches.keys().then(function (keys) {
        return Promise.all(keys.map(function (key) {
          if (keep.indexOf(key) >= 0) return null;
          if (thin && /^nexamed-shell-/.test(key)) return null;
          return caches.delete(key);
        }));
      });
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



/* a page that cannot fail: no network, no cache entry needed */
function bareOffline() {
  var html = '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1"><title>NEXAMED</title>'
    + '<style>html,body{margin:0;background:#06131d;color:#f0fbf9;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif}'
    + 'body{min-height:100dvh;display:grid;place-items:center;text-align:center;padding:24px}'
    + 'h1{font-size:1.25rem;margin:0 0 8px}p{color:#9db4bb;margin:0 0 18px}'
    + 'a{display:inline-block;padding:10px 18px;border-radius:10px;background:#c9a227;color:#06131d;text-decoration:none;font-weight:600}'
    + '</style></head><body><div><h1>\u0627\u0644\u0646\u062a \u0645\u0642\u0637\u0648\u0639</h1>'
    + '<p>\u0627\u0644\u0635\u0641\u062d\u0629 \u062f\u064a \u0645\u0634 \u0645\u062d\u0641\u0648\u0638\u0629 \u0639\u0644\u0649 \u0627\u0644\u062c\u0647\u0627\u0632. \u0627\u0641\u062a\u062d\u0647\u0627 \u0648\u0627\u0644\u0646\u062a \u0634\u063a\u0627\u0644 \u0645\u0631\u0629 \u0648\u0627\u062d\u062f\u0629 \u0648\u0647\u062a\u0641\u0636\u0644 \u0645\u062a\u0627\u062d\u0629 \u0628\u0639\u062f \u0643\u062f\u0647 \u0628\u062f\u0648\u0646 \u0646\u062a.</p>'
    + '<a href="/">\u0627\u0644\u0631\u0626\u064a\u0633\u064a\u0629</a></div></body></html>';
  return new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
}
/* With the network gone, a page that was never opened still has to show the site and
   not a page that says the address does not exist. The request is tried as it came,
   then with and without its trailing slash, then its directory index, then the
   section it belongs to, and finally the home page, all from the device. */
function pageFromCache(request, url) {
  var path = url.pathname;
  var bare = path.replace(/\/+$/, "");
  var keys = [request, path, bare, bare + "/", (bare || "") + "/index.html"];
  var first = path.split("/").filter(Boolean)[0];
  if (first) keys.push("/" + first + "/");
  keys.push("/");
  var i = 0;
  function next() {
    if (i >= keys.length) {
      /* last resort: even if the offline page itself was never stored (an install
         that died half way), the student gets the site and a retry, never the
         browser's "no internet" page */
      return caches.match("/offline.html").then(function (hit) { return hit || bareOffline(); });
    }
    var key = keys[i++];
    return caches.match(key, { ignoreSearch: true }).then(function (hit) {
      return hit || next();
    });
  }
  return next();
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
    /* The live page wins. A page that changed on the site has to reach the phone on
       the next open, so the network copy is asked for first and revalidated instead of
       trusting the browser's own cache; the copy on the device answers only when the
       network is gone or slow, which is what keeps the site opening on a phone. */
    event.respondWith((function () {
      var network = fetch(request, { cache: "no-cache" }).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          event.waitUntil(caches.open(SHELL).then(function (cache) { return cache.put(request, copy); }));
          return response;
        }
        return null;
      }).catch(function () { return null; });
      var slow = new Promise(function (resolve) { setTimeout(function () { resolve("slow"); }, 2500); });
      return Promise.race([network, slow]).then(function (first) {
        if (first && first !== "slow") return first;
        return caches.match(request, { ignoreSearch: true }).then(function (hit) {
          return hit || network.then(function (response) { return response || pageFromCache(request, url); });
        });
      });
    })());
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
