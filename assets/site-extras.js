/* NEXAMED site extras: visit counter and the "new content" banner.
   Both are optional: if anything fails, nothing is shown. */
(function () {
  loadStats();

  "use strict";

  /* notifications: one card, once, loaded lazily so it never slows a page */
  try {
    var nxPush = document.createElement("script");
    nxPush.src = "/assets/push.js?v=3";
    nxPush.defer = true;
    document.head.appendChild(nxPush);
  } catch (errPush) { /* nothing to do */ }

  var DEVICE_KEY = "nexamed.device";
  var BANNER_KEY = "nexamed.banner.seen";
  var ID_RE = /^[A-Za-z0-9-]{8,64}$/;

  function makeId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === "function") {
        return window.crypto.randomUUID();
      }
    } catch (err) { /* fall through */ }
    var out = "";
    try {
      var bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      for (var i = 0; i < bytes.length; i += 1) {
        out += ("0" + bytes[i].toString(16)).slice(-2);
      }
    } catch (err2) {
      out = "";
    }
    return (out || "d") + "-" + Date.now().toString(16) + "-" + Math.random().toString(16).slice(2, 10);
  }

  var STATS_ENDPOINT = (typeof window.STATS_ENDPOINT === "string" && window.STATS_ENDPOINT)
    || "https://nexamed-cohort.nexamed.workers.dev";
  var STATS_KEY = "nexamed.stats.id";
  var STATS_RE = /^[a-z0-9]{8,40}$/;

  /* a random id for the counter alone: deliberately not the id used for answers,
     so the visit counts and the quiz answers cannot be joined to each other */
  function statsId() {
    try {
      var id = window.localStorage.getItem(STATS_KEY);
      if (id && STATS_RE.test(id)) return id;
      id = "";
      var bytes = new Uint8Array(12);
      window.crypto.getRandomValues(bytes);
      for (var i = 0; i < bytes.length; i += 1) id += ("0" + bytes[i].toString(16)).slice(-2);
      if (!STATS_RE.test(id)) return "";
      window.localStorage.setItem(STATS_KEY, id);
      return id;
    } catch (err) {
      return "";
    }
  }

  function deviceId() {
    try {
      var id = window.localStorage.getItem(DEVICE_KEY);
      if (!id || !ID_RE.test(id)) {
        id = makeId();
        if (!ID_RE.test(id)) return "";
        window.localStorage.setItem(DEVICE_KEY, id);
      }
      return id;
    } catch (err) {
      return "";
    }
  }

  function number(n) {
    try { return n.toLocaleString("en-US"); } catch (err) { return String(n); }
  }

  /* ---------- visit counter ---------- */

  function statsSlot() {
    var existing = document.getElementById("site-stats");
    if (existing) return existing;
    var footer = document.querySelector("footer.site-footer .wrap");
    if (!footer) return null;
    var el = document.createElement("span");
    el.id = "site-stats";
    el.className = "site-stats";
    el.hidden = true;
    footer.appendChild(el);
    return el;
  }

  var REDUCE_MOTION = false;
  try {
    REDUCE_MOTION = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch (err) { /* motion is fine */ }

  function figure(el, key, label, gold) {
    var pair = document.createElement("span");
    pair.className = "site-stats-pair";
    var num = document.createElement("span");
    num.className = "stat-num site-stats-num" + (gold ? " gold" : "");
    num.setAttribute("data-stat", key);
    num.textContent = "0";
    var cap = document.createElement("span");
    cap.className = "stat-label";
    cap.textContent = label;
    pair.append(num, cap);
    el.appendChild(pair);
    return num;
  }

  function setFigure(node, value) {
    if (!node || node.textContent === value) return;
    node.textContent = value;
    if (REDUCE_MOTION) return;
    node.classList.add("is-tick");
    window.setTimeout(function () { node.classList.remove("is-tick"); }, 240);
  }

  function setDeviceLabel(el, n) {
    var num = el.querySelector('[data-stat="devices"]');
    var cap = num && num.parentNode ? num.parentNode.querySelector(".stat-label") : null;
    if (!cap) return;
    var text = n === 1 ? "Device has visited" : "Devices have visited";
    if (cap.textContent !== text) cap.textContent = text;
  }

  function render(el, data) {
    if (!data || typeof data.online !== "number" || typeof data.devices !== "number") return;
    var online = el.querySelector('[data-stat="online"]');
    var devices = el.querySelector('[data-stat="devices"]');
    if (!online || !devices) {
      // first paint: the numbers land solid, no fade on arrival
      el.replaceChildren();
      online = figure(el, "online", "On the site now", true);
      devices = figure(el, "devices", "Devices have visited", false);
      var note = document.createElement("span");
      note.className = "site-stats-note";
      note.textContent = "Counted from a random id on this device. No IP address, no tracking.";
      el.appendChild(note);
      online.textContent = number(data.online);
      devices.textContent = number(data.devices);
      setDeviceLabel(el, data.devices);
      el.hidden = false;
      return;
    }
    // after that, a change fades rather than snaps
    setFigure(online, number(data.online));
    setFigure(devices, number(data.devices));
    setDeviceLabel(el, data.devices);
    el.hidden = false;
  }

  function beat(el, id, marked) {
    var req;
    var url = STATS_ENDPOINT.replace(/\/+$/, "") + "/stats" + (marked ? "?test=1" : "");
    try {
      req = window.fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: id }),
        cache: "no-store",
        keepalive: true
      });
    } catch (err) {
      return;
    }
    req.then(function (res) {
      if (!res || !res.ok) throw new Error("unavailable");
      return res.json();
    }).then(function (data) {
      render(el, data);
    }).catch(function () {
      /* backend unavailable: leave the figure hidden rather than guess */
    });
  }

  /* a screenshot, preview or test browser reads the figure without being counted */
  function automatedBrowser() {
    try {
      if (navigator.webdriver) return true;
    } catch (err) { /* a person's browser */ }
    return false;
  }

  /* our own checks: this browser is marked once and stays marked, so a QA,
     preview or screenshot visit is answered but can never be counted */
  var QA_KEY = "nexamed_qa";
  function qaMarked() {
    var marked = false;
    try {
      if (/[?&]test=1(&|$)/.test(window.location.search)) {
        marked = true;
        if (window.localStorage) window.localStorage.setItem(QA_KEY, "1");
      }
      if (window.localStorage && window.localStorage.getItem(QA_KEY) === "1") marked = true;
    } catch (err) { /* storage blocked: no marker, ordinary visitor */ }
    return marked;
  }

  function peek(el, marked) {
    var req;
    var url = STATS_ENDPOINT.replace(/\/+$/, "") + "/stats" + (marked ? "?test=1" : "");
    try {
      req = window.fetch(url, { cache: "no-store" });
    } catch (err) {
      return;
    }
    req.then(function (res) {
      if (!res || !res.ok) throw new Error("unavailable");
      return res.json();
    }).then(function (data) {
      render(el, data);
    }).catch(function () {
      /* backend unavailable: leave the figure hidden rather than guess */
    });
  }

  function startStats() {
    var el = statsSlot();
    if (!el) return;
    var marked = qaMarked();
    if (automatedBrowser()) {
      peek(el, true);
      return;
    }
    var id = statsId();
    if (!id) return;
    beat(el, id, marked);
    window.setInterval(function () {
      if (document.visibilityState === "visible") beat(el, id, marked);
    }, 60000);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") beat(el, id, marked);
    });
  }

  /* ---------- announcement banner ---------- */

  /* the dismiss is remembered per day and per item, so tomorrow's item shows
     even to a reader who closed today's banner */
  function bannerSeenKey(item) {
    return (item.date || "") + "|" + (item.id || "seen");
  }

  function showBanner(item, stats) {
    if (!item || !item.title) return;
    var seen = "";
    try { seen = window.localStorage.getItem(BANNER_KEY) || ""; } catch (err) { /* ignore */ }
    if (item.id && seen === bannerSeenKey(item)) return;

    var bar = document.createElement("div");
    bar.className = "news-banner";
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "What's new");

    var inner = document.createElement("div");
    inner.className = "news-banner-inner";

    var label = document.createElement("span");
    label.className = "news-banner-label";
    label.textContent = "New";

    var text = document.createElement("span");
    text.className = "news-banner-text";
    /* the total always comes from the data, never from the hand-written title,
       so it cannot go stale when a bank is added */
    var count = stats && typeof stats.questions === "number" ? stats.questions : null;
    var headline = count ? count.toLocaleString("en-US") + " questions live" : item.title;
    var line = item.text ? headline + " \u2014 " + item.text : headline;
    if (item.href) {
      var link = document.createElement("a");
      link.href = item.href;
      link.textContent = line;
      text.appendChild(link);
    } else {
      text.textContent = line;
    }

    var close = document.createElement("button");
    close.type = "button";
    close.className = "news-banner-close";
    close.setAttribute("aria-label", "Dismiss announcement");
    close.textContent = "\u00d7";
    close.addEventListener("click", function () {
      bar.parentNode && bar.parentNode.removeChild(bar);
      try { window.localStorage.setItem(BANNER_KEY, bannerSeenKey(item)); } catch (err) { /* ignore */ }
    });

    inner.appendChild(label);
    inner.appendChild(text);
    inner.appendChild(close);
    bar.appendChild(inner);
    document.body.insertBefore(bar, document.body.firstChild);
  }

  function newestFreshItem(items) {
    var now = Date.now();
    var best = null;
    (items || []).forEach(function (item) {
      if (!item || !item.title || !item.date) return;
      var when = Date.parse(item.date + "T00:00:00Z");
      if (isNaN(when)) return;
      var ageDays = (now - when) / 86400000;
      if (ageDays < -1 || ageDays > 7) return;
      if (!best || when > Date.parse(best.date + "T00:00:00Z")) best = item;
    });
    return best;
  }

  /* one request for the counts, shared by everything on the page that needs them:
     the banner and the counters were each asking for the same file, and both were
     asking in a way the browser is not allowed to reuse. */
  function statsPromise() {
    /* kept on the function itself: loadStats runs before this line is reached, so
       a var here would be reset after the first call and the file asked for twice */
    if (statsPromise.cached) return statsPromise.cached;
    try {
      statsPromise.cached = window.fetch("/assets/data/site-stats.json?t=" + Date.now(), { cache: "no-store" })
        .then(function (res) { return res && res.ok ? res.json() : null; })
        .catch(function () { return null; });
    } catch (err) { statsPromise.cached = null; }
    return statsPromise.cached;
  }

  function startBanner() {
    var stats = statsPromise();
    var req;
    try { req = window.fetch("/announcements.json?t=" + Date.now(), { cache: "no-store" }); } catch (err) { return; }
    req.then(function (res) {
      if (!res || !res.ok) throw new Error("no announcements");
      return res.json();
    }).then(function (data) {
      var item = newestFreshItem(data && data.items);
      if (!item) return;
      if (stats) stats.then(function (s) { showBanner(item, s); });
      else showBanner(item, null);
    }).catch(function () {
      /* no banner rather than a stale one */
    });
  }

  /* One place writes every question count on the site. Any element that carries
     data-stat="..." is filled from the generated stats file, so a hand-typed
     number cannot sit next to a live one and disagree with it. */
  function paintStats(stats) {
    if (!stats) return;
    var fmt = function (n) { return Number(n).toLocaleString("en-US"); };
    var direct = {
      questions: stats.questions, general: stats.general, foundation: stats.foundation,
      five: stats.five, tropical: stats.tropical, wagdy: stats.wagdy, end: stats.end,
      cns: stats.cns, concept2: stats.concept2, blocks: stats.blocks,
      id1: stats.id1, pastPapers: stats.pastPapers, banks: stats.banks,
      cardFoundation: (stats.cardTotals || {}).foundation, cardId1: (stats.cardTotals || {}).id1,
      cardTropical: (stats.cardTotals || {}).tropical, cardCns: (stats.cardTotals || {}).cns,
      cardConcept2: (stats.cardTotals || {}).concept2,
      modules: stats.modules, years: stats.years, tropicalTotal: stats.tropicalTotal
    };
    var nodes = document.querySelectorAll("[data-stat]");
    for (var i = 0; i < nodes.length; i += 1) {
      var key = nodes[i].getAttribute("data-stat") || "";
      var v = direct[key];
      if (v === undefined && key.indexOf("subject:") === 0 && stats.subjects) v = stats.subjects[key.slice(8)];
      if (typeof v === "number") nodes[i].textContent = fmt(v);
    }
    /* a subject page adds its own general bank to the past papers it loaded; the
       bank size comes from the same generated file, never from a typed constant */
    var fixSubject = function () {
      var subject = window.QUIZ_SUBJECT;
      if (!subject || !stats.subjects || typeof stats.subjects[subject] !== "number") return;
      var el = document.getElementById("totalCount");
      if (!el || el.getAttribute("data-subject-fixed") === "1") return;
      var current = parseInt(String(el.textContent).replace(/[^0-9]/g, ""), 10);
      var extra = Number(window.QUIZ_EXTRA_TOTAL) || 0;
      if (!isNaN(current)) {
        el.textContent = fmt(current - extra + stats.subjects[subject]);
        /* this runs twice (at once and again after the engine settles); without
           this guard the difference was added twice and the hero drifted */
        el.setAttribute("data-subject-fixed", "1");
      }
    };
    fixSubject();
    window.setTimeout(fixSubject, 800);

    /* the tab title and the share text carry the total too */
    if (typeof stats.questions === "number") {
      var total = fmt(stats.questions);
      document.title = document.title.replace(/\b\d{1,3}(?:,\d{3})+\b/, total);
    }
  }

  function loadStats() {
    try {
      return statsPromise()
        .then(function (s) { paintStats(s); return s; })
        .catch(function () { return null; });
    } catch (err) { return null; }
  }

  /* the sections bar: one button at the top left of the pill that opens a
     directory of every section on the site, at every width. The list is written
     here rather than copied from the nav, so a section that is not in the
     desktop nav is still one tap away. */
  var SECTIONS = [
    ["Years", "/#years"],
    ["Foundation", "/modules/foundation/"],
    ["Theory", "/theory/"],
    ["Mind maps", "/mind-maps/files/"],
    ["Questions", "/foundation-quiz/"],
    ["Materials", "/materials/"],
    ["Practical", "/practical/"],
    ["NEXAMED AI", "/materials/assistant/"]
  ];

  function startMenu() {
    var header = document.querySelector(".site-header");
    var inner = header && header.querySelector(".header-inner");
    if (!header || !inner) return;
    if (inner.querySelector(".nav-toggle")) return;

    var panel = document.createElement("div");
    panel.className = "nav-menu nav-menu--sections";
    panel.id = "site-menu";
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Menu");

    var list = document.createElement("nav");
    list.className = "nav-menu-list";
    list.setAttribute("aria-label", "Sections");
    for (var i = 0; i < SECTIONS.length; i += 1) {
      var a = document.createElement("a");
      a.href = SECTIONS[i][1];
      a.textContent = SECTIONS[i][0];
      a.addEventListener("click", close);
      list.appendChild(a);
    }
    panel.appendChild(list);

    /* the Offline block: is the site on this device, how much of it is stored,
       and one button to take it back off. Filled in when the menu opens, so the
       numbers are the ones the browser holds right now. */
    var offCSS = ".nav-offline{margin:10px 0 2px;padding:12px 4px 4px;border-top:1px solid rgba(157,180,187,.18)}"
      + ".nav-offline-title{margin:0 0 6px;font:600 11px/1 system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;"
      + "letter-spacing:.16em;text-transform:uppercase;color:currentColor;opacity:.55}"
      + ".nav-offline-line{margin:0 0 8px;font:400 12.5px/1.45 system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;color:currentColor;opacity:.8}"
      + ".nav-offline-clear{width:100%;margin:2px 0 4px;padding:9px 12px;border-radius:9px;"
      + "border:1px solid currentColor;background:none;color:currentColor;opacity:.9;"
      + "font:500 12.5px system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;cursor:pointer}"
      + ".nav-offline-clear:hover{border-color:#c9a227;color:#c9a227;opacity:1}";
    if (!document.getElementById("nx-offline-menu-css")) {
      var offStyle = document.createElement("style");
      offStyle.id = "nx-offline-menu-css"; offStyle.textContent = offCSS;
      (document.head || document.documentElement).appendChild(offStyle);
    }
    var offBox = document.createElement("div");
    offBox.className = "nav-offline";
    offBox.innerHTML = '<p class="nav-offline-title">Offline</p>'
      + '<p class="nav-offline-line" data-off="state">Checking this device\u2026</p>'
      + '<p class="nav-offline-line" data-off="count"></p>'
      + '<button type="button" class="nav-offline-clear" data-off="clear">Clear the saved copy</button>';
    panel.appendChild(offBox);

    function standalone() {
      try {
        if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true;
      } catch (err) { /* old browser */ }
      return window.navigator.standalone === true;
    }
    function paintOffline() {
      var stateEl = offBox.querySelector('[data-off="state"]');
      var countEl = offBox.querySelector('[data-off="count"]');
      if (!stateEl || !countEl) return;
      stateEl.textContent = standalone()
        ? "Installed on this device: it opens from your home screen."
        : "Opens in this browser. Add it to your home screen to keep it as an app.";
      if (!("caches" in window)) { countEl.textContent = ""; return; }
      countEl.textContent = "Counting what is saved\u2026";
      caches.keys().then(function (names) {
        var jobs = names.map(function (n) {
          return caches.open(n).then(function (c) { return c.keys(); }).then(function (ks) { return ks.length; }).catch(function () { return 0; });
        });
        return Promise.all(jobs);
      }).then(function (counts) {
        var total = counts.reduce(function (a, b) { return a + b; }, 0);
        countEl.textContent = total
          ? total + " pages and files are saved on this device."
          : "Nothing is saved yet. Open a page or a question bank while online and it stays.";
      }).catch(function () { countEl.textContent = ""; });
    }
    offBox.querySelector('[data-off="clear"]').addEventListener("click", function () {
      var stateEl = offBox.querySelector('[data-off="state"]');
      var countEl = offBox.querySelector('[data-off="count"]');
      if (!("caches" in window)) return;
      caches.keys().then(function (names) {
        return Promise.all(names.map(function (n) { return caches.delete(n); }));
      }).then(function () {
        try { localStorage.removeItem("nx-offline-ready-v1"); } catch (err) { /* private mode */ }
        if (countEl) countEl.textContent = "Cleared. The next visit saves it again.";
        if (stateEl) stateEl.textContent = standalone() ? "Installed on this device." : "Opens in this browser.";
      }).catch(function () {
        if (countEl) countEl.textContent = "Could not clear it in this browser.";
      });
    });

    var button = document.createElement("button");
    button.type = "button";
    button.className = "nav-toggle";
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", "site-menu");
    button.setAttribute("aria-label", "Menu");
    button.title = "Menu";
    button.innerHTML = '<span class="nav-toggle-bar"></span><span class="nav-toggle-bar"></span><span class="nav-toggle-bar"></span>';

    function close() {
      if (panel.hidden) return;
      panel.hidden = true;
      button.setAttribute("aria-expanded", "false");
      document.body.classList.remove("nav-open");
    }

    function open() {
      panel.hidden = false;
      try { paintOffline(); } catch (err) { /* the block is optional */ }
      button.setAttribute("aria-expanded", "true");
      document.body.classList.add("nav-open");
    }

    button.addEventListener("click", function (e) {
      e.stopPropagation();
      if (panel.hidden) open(); else close();
    });
    document.addEventListener("click", function (e) {
      if (panel.hidden) return;
      if (panel.contains(e.target) || button.contains(e.target)) return;
      close();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !panel.hidden) { close(); button.focus(); }
    });

    inner.insertBefore(button, inner.firstChild);
    header.appendChild(panel);
  }

  /* the site is installable: register the shell worker, quietly */
  function startWorker() {
    if (!("serviceWorker" in navigator)) return;
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/sw.js").then(function (reg) {
        watchForUpdate(reg);
        reg.update().catch(function () { /* offline: nothing to check */ });
        document.addEventListener("visibilitychange", function () {
          if (document.visibilityState === "visible") {
            reg.update().catch(function () { /* still offline */ });
          }
        });
      }).catch(function () {
        /* no worker, no install prompt; the site works exactly as before */
      });
    });
  }

  /* ---------------------------------------------------------------- update
     A deploy is picked up on the next open because pages are network-first.
     This is for the tab that is already open: it says a new version is here,
     and offers one clean reload. Ignored, it waits and applies on the next
     open; it never nags. */
  var HAD_CONTROLLER = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
  var UPD_DISMISSED = "nexamed.update.dismissed";
  var UPD_PLACE = "nexamed.update.place";
  var updNote = null;

  function dismissed() {
    try { return sessionStorage.getItem(UPD_DISMISSED) === "1"; } catch (err) { return false; }
  }

  function buildNote() {
    if (updNote) return updNote;
    var box = document.createElement("div");
    box.className = "update-note";
    box.id = "update-note";
    box.setAttribute("role", "status");
    box.innerHTML = '<span class="update-note-text">'
      + '<span>New version available</span>'
      + '<span class="update-note-en">A new version is available</span>'
      + '</span>'
      + '<button class="update-note-go" type="button">Update</button>'
      + '<button class="update-note-x" type="button" aria-label="Dismiss this notice">\u2715</button>';
    box.querySelector(".update-note-x").addEventListener("click", function () {
      box.classList.remove("is-shown");
      try { sessionStorage.setItem(UPD_DISMISSED, "1"); } catch (err) { /* it just may come back */ }
    });
    box.querySelector(".update-note-go").addEventListener("click", function () {
      box.classList.remove("is-shown");
      // keep the place across the reload
      try {
        sessionStorage.setItem(UPD_PLACE, JSON.stringify({
          href: location.pathname + location.search, y: window.scrollY || 0, at: Date.now()
        }));
      } catch (err) { /* nothing to restore */ }
      var reg = box._reg;
      var waiting = reg && reg.waiting;
      if (waiting) {
        var done = false;
        navigator.serviceWorker.addEventListener("controllerchange", function () {
          if (done) return;
          done = true;
          location.reload();
        });
        waiting.postMessage({ type: "SKIP_WAITING" });
        // if the handshake is slow, reload anyway: the new version is already installed
        setTimeout(function () { if (!done) { done = true; location.reload(); } }, 2500);
      } else {
        location.reload();
      }
    });
    document.body.appendChild(box);
    updNote = box;
    return box;
  }

  function showNote(reg) {
    if (dismissed()) return;
    var box = buildNote();
    box._reg = reg;
    requestAnimationFrame(function () { box.classList.add("is-shown"); });
  }

  function watchForUpdate(reg) {
    if (reg.waiting && HAD_CONTROLLER) showNote(reg);
    // the worker itself says when a new version has taken over
    navigator.serviceWorker.addEventListener("message", function (event) {
      if (event.data && event.data.type === "NEXAMED_UPDATED" && HAD_CONTROLLER) {
        showNote(reg);
      }
    });
    reg.addEventListener("updatefound", function () {
      var fresh = reg.installing;
      if (!fresh) return;
      fresh.addEventListener("statechange", function () {
        // a worker only means "new version" if one was already in charge
        if (fresh.state === "installed" && HAD_CONTROLLER) showNote(reg);
      });
    });
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (updNote && updNote.classList.contains("is-shown")) return; /* the reload path handles it */
    });
  }

  /* put them back where they were after an update reload */
  function restorePlace() {
    var raw = null;
    try { raw = sessionStorage.getItem(UPD_PLACE); } catch (err) { return; }
    if (!raw) return;
    var saved;
    try { saved = JSON.parse(raw); } catch (err) { return; }
    try { sessionStorage.removeItem(UPD_PLACE); } catch (err) { /* fine */ }
    if (!saved || saved.href !== location.pathname + location.search) return;
    if (Date.now() - saved.at > 120000) return;
    if (saved.y > 0) window.scrollTo(0, saved.y);
  }

  /* ---------- each lecture's summary file ---------- */

  /* One link per lecture row, to the summary file that covers that lecture and
     no other. Keyed by the row's video id, so a rebuilt chapter page keeps its
     links, and a lecture with no file simply has no entry and no link. */
  /* the one-line summary that sits under a lecture's title, keyed by the row's
     own video id: two doctors have lectures with similar names, so the id is the
     only safe key */
  var LECTURE_LINE = {
    "-_nCzaXhUKo": "Opens with the four basic tissues, the general features of epithelium and how it is classified, then simple squamous, cuboidal and columnar and the places each one lines.",
    "_hcnkrs9lDg": "The simple epithelium itself: squamous, cuboidal and columnar, the sites of each, and the general features that come before them.",
    "-XENuno86TU": "The layered epithelium and its four kinds, squamous keratinized and non-keratinized, cuboidal, columnar and transitional, with the sites of each.",
    "67J9zv_taWU": "Why one layer of crowded cells looks layered, and the two places it lines: the male genital tract and the respiratory system.",
    "5zQGVKyrLYI": "Glands and the six criteria the book sorts them by, with the example given for every class.",
    "j-hBrjCqaaM": "Glandular epithelium criterion by criterion: number of cells, ducts, mode of secretion, nature of the secretion, shape of the secretory portion, branching.",
    "6UdvjV1i7Lk": "The four basic tissues and the features of epithelium first, then the covering kinds one by one: simple squamous, cuboidal and columnar, the stratified kinds with their sites, pseudostratified ciliated and non-ciliated, and transitional at the bladder.",
    "PFdUm8rnE-E": "The glandular kind criterion by criterion, from the number of cells and the duct system to the mode and nature of secretion, the shape of the secretory portion and the branching, then the special types and the functions of epithelium.",
    "o_cZo1WyAeA": "Neuroepithelium, germinal epithelium and myoepithelial cells, then the functions of epithelium. The file stops at printed 158; the surfaces of the cell are in the Epithelial polarity lecture.",
    "jW7O92lf-No": "Cell polarity: the apical surface and what sits on it, microvilli, stereocilia, cilia and flagella, then the basal specializations and the basement membrane.",
    "nH-5a0XRNS0": "The lateral surface and the junctions between cells: the tight junction, the adhering junction, the desmosome and the gap junction, then the hemidesmosome that anchors the cell to the basement membrane.",
    "K-kgNLdWJ9A": "The three surfaces of the cell and what sits on each: microvilli and cilia on the apical surface, the basal surface, then the basement membrane and how the cell anchors to it. The lateral surface is left to the next lecture.",
    "1gqMiXc-CK8": "The nucleus from its envelope and pores through chromatin, the nucleosome and the two forms of chromatin, to karyotyping, the Barr body and the nucleolus.",
    "QfuMpNp2Mm0": "Opens the carbohydrate chapter: what a carbohydrate is and how it is classified, the kinds of monosaccharide with examples and importance, then the asymmetric carbon, optical activity, the D and L isomers, the aldose and ketose isomers, the epimers, the anomeric carbon and the ring forms. It stops before the derivatives.",
    "OcPO2pI0vyM": "The lipid chapter's first lecture: what a lipid is and how the chapter classifies them, then the simple lipids, glycerol and the fatty acids with their classification and their importance.",
    "3ik0Hz11fvQ": "The second lipid lecture: the complex lipids, the glycerophospholipids and the sphingophospholipids, then the derived lipids, the steroids and sterols, cholesterol, vitamin D and the bile acids. It closes the chapter.",
    "34YSpU2zd44": "Covers the introduction to histology and the cell membrane, and also transport and vesicular transport. The file is the closest single match, not the whole lecture.",
    "Cf-HakjUZrE": "Covers the organelles across several chapters. The file is the closest single match, not the whole lecture.",
    "NDQEn7cT53I": "Covers the cytoskeleton, the centrosome and the cytoplasmic inclusions. The file is the closest single match, not the whole lecture.",
    "tF63h4WHK3c": "The nucleus, one chapter and one file.",
    "itRE-8ssB7M": "The cell cycle and cell division, two chapters in one lecture. The file is the cell cycle.",
    "3pdGoH_OhJg": "Cell proliferation and differentiation, one chapter and one file.",
  /* what the file behind each of those rows covers */
    "UlwRZ8X9tWw": "His opening session on anatomical position, the planes and the terms of position; the file is that chapter.",
    "P8ttHjoglBU": "The skin and the fascia as layers of the body; the file is the layers chapter.",
    "YGoFNl7M67o": "A revision session on fascia and bones; the file is the bones chapter, not the revision.",
    "7tkctnpzO2Y": "The terms of movement; they sit in the position, planes and terms file, beside the terms of position.",
    "ohCy-_ljwcA": "Bones taken as exam questions; the file is the bones chapter.",
    "R7OWfgIH7oY": "Joints taken as exam questions; the file is the joints chapter.",
    "T7eNGzQ08QM": "The lymphatic system, one chapter and one file.",
    "cLOZ6e6PDmI": "The endoplasmic reticulum, rough and smooth, with the ribosomes on it; the file is the chapter on the ribosomes, the ER and the Golgi.",
    "GnZUKyPOf3k": "The Golgi apparatus; the same chapter file, which carries the ribosomes, the ER and the Golgi.",
    "AyuOSOyQzHs": "The mitochondrion; the file is the mitochondria and peroxisomes chapter.",
    "lO5lgPCKFNI": "The membrane's lipids and proteins; the file is the cell membrane chapter, which he takes over two lectures.",
    "VFF4mGBFLbI": "The membrane's carbohydrates; the same cell membrane chapter.",
    "pDdc50ROeVw": "Vesicular transport, one chapter and one file.",
    "oD0q2Scir-M": "The ribosomes; the file carries the ribosomes, the ER and the Golgi.",
    "-Ejq674xbSA": "The endoplasmic reticulum; the same chapter file.",
    "NwqNIuSI5kg": "The cytoskeleton, part 1; the file is the cytoskeleton and centrosome chapter.",
    "r3rb9eT6iuY": "The centrosome and the cytoplasmic inclusions; two chapters, two files.",
    "5RshA2OVkig": "The nucleus, one chapter and one file.",
    "SJTKxLf8ovg": "Cell polarity; the file is the polarity lecture, the apical and basal surfaces.",
    "393RMkC0zOI": "Vesicular transport; the file is the histology transport chapter.",
    "dQS7g3M8wV4": "The introduction to the autonomic nervous system; the file is the nervous system chapter that it opens.",
    "bvbMMwxydC0": "The sympathetic and the parasympathetic divisions, a chapter each, two files.",
    "CfIe6MF8A2U": "Autonomic control and tone; the file is the chemical transmission chapter.",
  /* what the junctions file covers, row by row */
    "nH-5a0XRNS0": "Her fourth epithelium lecture, the lateral surface and the junctions between cells; the file is the junctions chapter, the tight junction, the zonula adherens, the desmosome, the gap junction and the hemidesmosome.",
    "5PraXRNvCJ8": "The lateral surface and what holds one cell to the next; the file is the intercellular junctions chapter.",
    "GRlfphFQfnA": "The junctions, part 1: the occluding tight junction and the anchoring junctions, as the book names them.",
    "4lzg_gdqYtg": "The gap junction and the hemidesmosome; the file carries both, with the desmosome between them.",
    "mKCyq9JF09g": "Her animated walk through all five junctions; the file is the same ground in the book's own words.",
  /* what the vertebral column file covers */
    "gDjv8ypZDhg": "The vertebral column and the sacrum and coccyx, with the book's own figures; the file is that section, cut out of the bones chapter.",
  };

  /* rows we cannot point at a file, and why, in the page's own voice */
  /* every row that used to carry a "no file yet" note now has its file; the map stays
     here for the next lecture that arrives without one */
  var LECTURE_NOTE = {
  };

  var LECTURE_SUMMARY = {
    "Lb-Of1GQwbA": "/assets/materials/biochem/pdf/NEXAMED-Carbohydrate-Lecture-01-Introduction.pdf",
    "x3QNUR_xZb8": "/assets/materials/biochem/pdf/NEXAMED-Carbohydrate-Lecture-02-Monosaccharides.pdf",
    "TR4vCZunkCw": "/assets/materials/biochem/pdf/NEXAMED-Carbohydrate-Lecture-03-Disaccharides.pdf",
    "4dxdrpV4Jhw": "/assets/materials/biochem/pdf/NEXAMED-Carbohydrate-Lecture-04-Polysaccharides.pdf",
    /* El-Agha's CHO Chemistry 1 Smart Board recording: his own CHO 1 lecture */
    "tFNRGD3oWSQ": "/assets/materials/biochem/pdf/NEXAMED-Agha-Carbohydrate-1-Introduction-and-Isomerism.pdf",
    "NkxfEgESwzI": "/assets/materials/biochem/pdf/NEXAMED-Lipid-Lecture-01-Simple-Lipids.pdf",
    "iHTGUIulICg": "/assets/materials/biochem/pdf/NEXAMED-Lipid-Lecture-02-Complex-Lipids.pdf",
    "Y86TR9pvgPg": "/assets/materials/biochem/pdf/NEXAMED-Lipid-Lecture-03-Derived-Lipids.pdf",
    /* epithelium: the section files, one per section of the book */
    "-_nCzaXhUKo": "/assets/materials/histology/pdf/NEXAMED-Histology-Simple-epithelium.pdf",
    "_hcnkrs9lDg": "/assets/materials/histology/pdf/NEXAMED-Histology-Simple-epithelium.pdf",
    "-XENuno86TU": "/assets/materials/histology/pdf/NEXAMED-Histology-Stratified-epithelium.pdf",
    "67J9zv_taWU": "/assets/materials/histology/pdf/NEXAMED-Histology-Pseudostratified-columnar-epithelium.pdf",
    "5zQGVKyrLYI": "/assets/materials/histology/pdf/NEXAMED-Histology-Glandular-epithelium.pdf",
    "j-hBrjCqaaM": "/assets/materials/histology/pdf/NEXAMED-Histology-Glandular-epithelium.pdf",
    "o_cZo1WyAeA": "/assets/materials/histology/pdf/NEXAMED-Histology-Special-types-of-epithelium.pdf",
    /* 6UdvjV1i7Lk: Nada takes the three covering sections in one sitting, simple then
       stratified then pseudostratified, so the row carries the three files in that order */
    "6UdvjV1i7Lk": ["/assets/materials/histology/pdf/NEXAMED-Histology-Simple-epithelium.pdf", "/assets/materials/histology/pdf/NEXAMED-Histology-Stratified-epithelium.pdf", "/assets/materials/histology/pdf/NEXAMED-Histology-Pseudostratified-columnar-epithelium.pdf"],
    /* PFdUm8rnE-E: the glandular kind first, then the special types and the functions */
    "PFdUm8rnE-E": ["/assets/materials/histology/pdf/NEXAMED-Histology-Glandular-epithelium.pdf", "/assets/materials/histology/pdf/NEXAMED-Histology-Special-types-of-epithelium.pdf"],
    /* the polarity lecture is the file behind Nada's Epithelium 3, the apical and basal surfaces */
    "jW7O92lf-No": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-06-Epithelial-polarity.pdf",
    /* Sami's own Epithelial Polarity row, and his The Nucleus lecture */
    "K-kgNLdWJ9A": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-06-Epithelial-polarity.pdf",
    "1gqMiXc-CK8": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-05-The-nucleus.pdf",
    /* chapter 11 protein, split into its four lecture topics */
    "Zt6NNhCnScw": "/assets/materials/biochem/pdf/NEXAMED-Protein-Lecture-01-Amino-acids.pdf",
    "dC1lF_hvFUA": "/assets/materials/biochem/pdf/NEXAMED-Protein-Lecture-01-Amino-acids.pdf",
    "ox4tN81UJ2A": "/assets/materials/biochem/pdf/NEXAMED-Protein-Lecture-02-Properties-and-peptides.pdf",
    "XZxpxZIwZu0": "/assets/materials/biochem/pdf/NEXAMED-Protein-Lecture-02-Properties-and-peptides.pdf",
    "3aPESKT47_8": "/assets/materials/biochem/pdf/NEXAMED-Protein-Lecture-03-Structure.pdf",
    /* IEvToNuvoME: Dr Salama's part 3 is classification and collagen, not structure */
    "IEvToNuvoME": "/assets/materials/biochem/pdf/NEXAMED-Salama-Protein-Part-3-Classification-and-Collagen.pdf",
    "UNf1Bm-brfs": "/assets/materials/biochem/pdf/NEXAMED-Protein-Lecture-04-Denaturation-classification-collagen.pdf",
    /* chapter 12 enzymes, lecture 01 and lecture 02 */
    "1r4Oirp4ASU": "/assets/materials/biochem/pdf/NEXAMED-Enzymes-Lecture-01-Definition-specificity-mechanism.pdf",
    "dvtd6BoNXrk": "/assets/materials/biochem/pdf/NEXAMED-Enzymes-Lecture-01-Definition-specificity-mechanism.pdf",
    "DlNp-tiXYcc": "/assets/materials/biochem/pdf/NEXAMED-Enzymes-Lecture-02-Factors-affecting-the-rate.pdf",
    "wRiN04oXDPw": "/assets/materials/biochem/pdf/NEXAMED-Enzymes-Lecture-03-Control-and-Isoenzymes.pdf",
    "DtJEzdOv_DY": "/assets/materials/biochem/pdf/NEXAMED-Enzymes-Lecture-03-Control-and-Isoenzymes.pdf",
    "3YNdktztDRI": "/assets/materials/biochem/pdf/NEXAMED-Enzymes-Lecture-04-Clinical-importance-classification-coenzymes.pdf",
    /* chapter 15, an inferred placement: the row already carries its own note */
    "ZagKIql4w0I": "/assets/materials/biochem/pdf/NEXAMED-Molecular-Biology-Lecture-02-Nucleic-acid-structure.pdf",
    "ggXTjVe62_M": "/assets/materials/biochem/pdf/NEXAMED-Molecular-Biology-Lecture-03-DNA-replication.pdf",
    "aDCGkBDea1w": "/assets/materials/biochem/pdf/NEXAMED-Molecular-Biology-Lecture-05-Transcription.pdf",
    /* s0-EU427jUQ: Dr Salama's part 2, trimmed to what he teaches: from anomers
       on, then disaccharides, then the homo polysaccharides */
    "s0-EU427jUQ": "/assets/materials/biochem/pdf/NEXAMED-Salama-Carbohydrate-Part-2-Monosaccharides-and-Polysaccharides.pdf",
    /* VvVlLDLIqp4: Dr Salama's part 3, the heteropolysaccharides only */
    "VvVlLDLIqp4": "/assets/materials/biochem/pdf/NEXAMED-Salama-Carbohydrate-Part-3-Heteropolysaccharides.pdf",
    /* rgniz_XC2MA: a lecture that spans 2 of our files, in reading order */
    "rgniz_XC2MA": ["/assets/materials/biochem/pdf/NEXAMED-Molecular-Biology-Lecture-01-Nucleotide-chemistry.pdf", "/assets/materials/biochem/pdf/NEXAMED-Molecular-Biology-Lecture-02-Nucleic-acid-structure.pdf"],
    /* 4iJqTuABWtk: a lecture that spans 1 of our files, in reading order */
    "4iJqTuABWtk": ["/assets/materials/biochem/pdf/NEXAMED-Molecular-Biology-Lecture-03-DNA-replication.pdf"],
    /* 1YtZZsCfh5w: a lecture that spans 2 of our files, in reading order */
    "1YtZZsCfh5w": ["/assets/materials/biochem/pdf/NEXAMED-Molecular-Biology-Lecture-05-Transcription.pdf", "/assets/materials/biochem/pdf/NEXAMED-Molecular-Biology-Lecture-06-Protein-biosynthesis.pdf"],
    /* vUa7irfzpic: Dr Salama's part 4, without the post-transcriptional,
       post-translational and grades-of-missense material he does not teach */
    "vUa7irfzpic": "/assets/materials/biochem/pdf/NEXAMED-Salama-DNA-Part-4-Regulation-and-Mutations.pdf",
    /* chapter 13 cell signaling: Dr Mohamed Salama's one lecture */
    "dqTnbY4WITI": "/assets/materials/biochem/pdf/NEXAMED-Molecular-Biology-Lecture-09-Cell-signaling.pdf",
    "ObNJdMSJeog": "/assets/materials/biochem/pdf/NEXAMED-Enzymes-Lecture-02-Factors-affecting-the-rate.pdf",
    /* anatomy 08 and embryology 07, the two files that arrived last */
    "wm15RyYwLrU": "/assets/materials/anatomy/pdf/NEXAMED-Anatomy-Lecture-08-Layers-of-the-body.pdf",
    "fy3RVxoA6QM": "/assets/materials/anatomy/pdf/NEXAMED-Anatomy-Bones.pdf",
    "XcgLBLFrlO4": "/assets/materials/anatomy/pdf/NEXAMED-Anatomy-Joints.pdf",
    "xjbdJNtlNEo": "/assets/materials/anatomy/pdf/NEXAMED-Anatomy-Muscles.pdf",
    "tHBlVBm6D9s": "/assets/materials/anatomy/pdf/NEXAMED-Anatomy-Lymphatic.pdf",
    "UWReiJ53vGU": "/assets/materials/histology/pdf/NEXAMED-Histology-The-cell-cycle.pdf",
    "eQKEHlgd2fc": "/assets/materials/histology/pdf/NEXAMED-Histology-Cell-division.pdf",
    "fVbhaRuXEbM": "/assets/materials/histology/pdf/NEXAMED-Histology-Cell-proliferation-and-differentiation.pdf",
    "Wl5lQoFvUhQ": "/assets/materials/embryology/pdf/NEXAMED-Embryology-Lecture-07-Cleavage.pdf",
    "-ZqOoCBLgJQ": "/assets/materials/embryology/pdf/NEXAMED-Embryology-Fertilization.pdf",
    "cOAA5hEUiIc": "/assets/materials/embryology/pdf/NEXAMED-Embryology-Lecture-26-Implantation.pdf",
    "wpgBEP9ZzQY": "/assets/materials/embryology/pdf/NEXAMED-Embryology-Lecture-27-Second-week-development.pdf",
    "Dhgu4sH-umI": "/assets/materials/embryology/pdf/NEXAMED-Embryology-Lecture-30-Folding.pdf",
    "FqVQ7mTXby4": "/assets/materials/embryology/pdf/NEXAMED-Embryology-Lecture-31-Yolk-sac-and-allantois.pdf",
    "Ejk_hd57M0A": "/assets/materials/embryology/pdf/NEXAMED-Embryology-Lecture-32-Amnion-amniotic-fluid-and-umbilical-cord.pdf",
    "Sa-uOf-n6JY": "/assets/materials/embryology/pdf/NEXAMED-Embryology-Lecture-33-The-placenta.pdf",
    "Vh2DDjipaU0": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-34-Transport-through-the-cell-membrane.pdf",
    "CNaXJUfzCMU": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-34-Transport-through-the-cell-membrane.pdf",
    "X4geL2EaGvg": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-34-Transport-through-the-cell-membrane.pdf",
    "3zI6yT66Xhc": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-34-Transport-through-the-cell-membrane.pdf",
    "X6_BrqAEpSk": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-34-Transport-through-the-cell-membrane.pdf",
    "QXWewImw6P8": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-35-Resting-membrane-potential-and-body-fluid-exchange.pdf",
    "xZfmho8T_iE": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-35-Resting-membrane-potential-and-body-fluid-exchange.pdf",
    "VlDx1JK30ik": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-36-Homeostasis.pdf",
    "FIqcox6540w": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-36-Homeostasis.pdf",
    "QLlnEeiJfK8": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-37-The-nervous-system.pdf",
    "MllAw9bw6ow": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-37-The-nervous-system.pdf",
    "wfkT8-yCaYc": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-38-The-sympathetic-nervous-system.pdf",
    "-BY20ZSp4NU": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-38-The-sympathetic-nervous-system.pdf",
    "BKtIMq0jLZg": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-39-The-parasympathetic-nervous-system.pdf",
    "Ln0OAGq1-Mw": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-39-The-parasympathetic-nervous-system.pdf",
    "W2IYCpeUu5A": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-40-Chemical-transmission-in-the-autonomic-nervous-system.pdf",
    "clkpe_UqYhA": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-40-Chemical-transmission-in-the-autonomic-nervous-system.pdf",
    "5YlEADKis60": "/assets/materials/anatomy/pdf/NEXAMED-Anatomy-Lecture-07-Anatomical-position-planes-and-terms.pdf",
    "I8L-6nrxh_0": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-14-The-cell-membrane.pdf",
    "-n679CsPd-s": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-17-Vesicular-transport.pdf",
    "6f2xCso-1lg": "/assets/materials/histology/pdf/NEXAMED-Histology-Endosomes-and-lysosomes.pdf",
    "l0mmHpWj4q0": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-20-Mitochondria-and-peroxisomes.pdf",
    "ykpEWvd1kLc": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-21-Cytoskeleton-and-centrosome.pdf",
    "d8ScyX2MGt0": "/assets/materials/histology/pdf/NEXAMED-Histology-The-cell-cycle.pdf",
    "vP2Kr_Bgrlk": "/assets/materials/histology/pdf/NEXAMED-Histology-Cell-division.pdf",
    "k--w25BI4lw": "/assets/materials/histology/pdf/NEXAMED-Histology-Cell-division.pdf",
    "0brvgDu6ekY": "/assets/materials/histology/pdf/NEXAMED-Histology-Cell-division.pdf",
    "Jy_fsR1PtD8": "/assets/materials/histology/pdf/NEXAMED-Histology-Cell-proliferation-and-differentiation.pdf",
    "TCf6O_24t0w": "/assets/materials/histology/pdf/NEXAMED-Histology-Cell-proliferation-and-differentiation.pdf",
    "QfuMpNp2Mm0": "/assets/materials/biochem/pdf/NEXAMED-Carbohydrate-Chemistry-Part-1.pdf",
    "OcPO2pI0vyM": "/assets/materials/biochem/pdf/NEXAMED-Lipid-Chemistry-Part-1.pdf",
    "3ik0Hz11fvQ": "/assets/materials/biochem/pdf/NEXAMED-Lipid-Chemistry-Part-2.pdf",
    "18oYsCJRcDQ": "/assets/materials/embryology/pdf/NEXAMED-Embryology-Lecture-28-Third-week-development.pdf",
    "o4pz3G5nVbk": "/assets/materials/embryology/pdf/NEXAMED-Embryology-Lecture-29-Derivatives-of-3rd-8th-week.pdf",
    "34YSpU2zd44": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-14-The-cell-membrane.pdf",
    "Cf-HakjUZrE": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-18-Ribosomes-endoplasmic-reticulum-and-Golgi.pdf",
    "NDQEn7cT53I": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-21-Cytoskeleton-and-centrosome.pdf",
    "tF63h4WHK3c": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-05-The-nucleus.pdf",
    "itRE-8ssB7M": "/assets/materials/histology/pdf/NEXAMED-Histology-The-cell-cycle.pdf",
    "3pdGoH_OhJg": "/assets/materials/histology/pdf/NEXAMED-Histology-Cell-proliferation-and-differentiation.pdf",
    "9e6eNR6yAyQ": "/assets/materials/histology/pdf/NEXAMED-Histology-Connective-tissue.pdf",
    "Bfqx3tngQaY": "/assets/materials/histology/pdf/NEXAMED-Histology-Connective-tissue.pdf",
    "gpuIPHJ7FVg": "/assets/materials/histology/pdf/NEXAMED-Histology-Connective-tissue.pdf",
    "_WtLe9xmEiw": "/assets/materials/histology/pdf/NEXAMED-Histology-The-skin.pdf",
    "JV993XOTA2I": "/assets/materials/histology/pdf/NEXAMED-Histology-The-skin.pdf",
  /* rows wired tonight from the audit: each points at the chapter that covers it, and the
     row line says when the file covers only part of the lecture */
    "UlwRZ8X9tWw": "/assets/materials/anatomy/pdf/NEXAMED-Anatomy-Lecture-07-Anatomical-position-planes-and-terms.pdf",
    "P8ttHjoglBU": "/assets/materials/anatomy/pdf/NEXAMED-Anatomy-Lecture-08-Layers-of-the-body.pdf",
    "YGoFNl7M67o": "/assets/materials/anatomy/pdf/NEXAMED-Anatomy-Bones.pdf",
    "7tkctnpzO2Y": "/assets/materials/anatomy/pdf/NEXAMED-Anatomy-Lecture-07-Anatomical-position-planes-and-terms.pdf",
    "ohCy-_ljwcA": "/assets/materials/anatomy/pdf/NEXAMED-Anatomy-Bones.pdf",
    "R7OWfgIH7oY": "/assets/materials/anatomy/pdf/NEXAMED-Anatomy-Joints.pdf",
    "T7eNGzQ08QM": "/assets/materials/anatomy/pdf/NEXAMED-Anatomy-Lymphatic.pdf",
    "cLOZ6e6PDmI": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-18-Ribosomes-endoplasmic-reticulum-and-Golgi.pdf",
    "GnZUKyPOf3k": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-18-Ribosomes-endoplasmic-reticulum-and-Golgi.pdf",
    "AyuOSOyQzHs": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-20-Mitochondria-and-peroxisomes.pdf",
    "lO5lgPCKFNI": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-14-The-cell-membrane.pdf",
    "VFF4mGBFLbI": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-14-The-cell-membrane.pdf",
    "pDdc50ROeVw": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-17-Vesicular-transport.pdf",
    "oD0q2Scir-M": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-18-Ribosomes-endoplasmic-reticulum-and-Golgi.pdf",
    "-Ejq674xbSA": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-18-Ribosomes-endoplasmic-reticulum-and-Golgi.pdf",
    "NwqNIuSI5kg": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-21-Cytoskeleton-and-centrosome.pdf",
    "r3rb9eT6iuY": ["/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-21-Cytoskeleton-and-centrosome.pdf", "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-22-Cytoplasmic-inclusions.pdf"],
    "5RshA2OVkig": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-05-The-nucleus.pdf",
    "SJTKxLf8ovg": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-06-Epithelial-polarity.pdf",
    "393RMkC0zOI": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-17-Vesicular-transport.pdf",
    "dQS7g3M8wV4": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-37-The-nervous-system.pdf",
    "bvbMMwxydC0": ["/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-38-The-sympathetic-nervous-system.pdf", "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-39-The-parasympathetic-nervous-system.pdf"],
    "CfIe6MF8A2U": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-40-Chemical-transmission-in-the-autonomic-nervous-system.pdf",
  /* the junctions chapter, built from printed 161-164: it stands behind every row that
     teaches the lateral surface and the junctions, from any of the three doctors */
    "nH-5a0XRNS0": "/assets/materials/histology/pdf/NEXAMED-Histology-Intercellular-junctions.pdf",
    "5PraXRNvCJ8": "/assets/materials/histology/pdf/NEXAMED-Histology-Intercellular-junctions.pdf",
    "GRlfphFQfnA": "/assets/materials/histology/pdf/NEXAMED-Histology-Intercellular-junctions.pdf",
    "4lzg_gdqYtg": "/assets/materials/histology/pdf/NEXAMED-Histology-Intercellular-junctions.pdf",
    "mKCyq9JF09g": "/assets/materials/histology/pdf/NEXAMED-Histology-Intercellular-junctions.pdf",
  /* the vertebral column, cut out of the bones chapter at the section boundary */
    "gDjv8ypZDhg": "/assets/materials/anatomy/pdf/NEXAMED-Anatomy-Vertebral-column.pdf",
    /* the skin and the connective tissue were the two chapters whose lectures
       carried no summary. Both chapters have their own section file, so every
       lecture of the chapter, revision included, opens that file. */
    "NQoW-_U8onM": "/assets/materials/histology/pdf/NEXAMED-Histology-The-skin.pdf",
    "BD9AwlRt_5M": "/assets/materials/histology/pdf/NEXAMED-Histology-The-skin.pdf",
    "b_HOI6onZeg": "/assets/materials/histology/pdf/NEXAMED-Histology-The-skin.pdf",
    "bWRCEN9RVFI": "/assets/materials/histology/pdf/NEXAMED-Histology-The-skin.pdf",
    "957d260HHT4": "/assets/materials/histology/pdf/NEXAMED-Histology-The-skin.pdf",
    "b93XPOr1-lM": "/assets/materials/histology/pdf/NEXAMED-Histology-The-skin.pdf",
    "4wOw3fzaifA": "/assets/materials/histology/pdf/NEXAMED-Histology-The-skin.pdf",
    "J-gdYcG9AMg": "/assets/materials/histology/pdf/NEXAMED-Histology-The-skin.pdf",
    "CKkFyXwV-CM": "/assets/materials/histology/pdf/NEXAMED-Histology-The-skin.pdf",
    "fvUXC5UktSA": "/assets/materials/histology/pdf/NEXAMED-Histology-The-skin.pdf",
    "BzQk_CMtfY8": "/assets/materials/histology/pdf/NEXAMED-Histology-The-skin.pdf",
    "-VOjsSHcqhY": "/assets/materials/histology/pdf/NEXAMED-Histology-Connective-tissue.pdf",
    "G8-XNk0xBG4": "/assets/materials/histology/pdf/NEXAMED-Histology-Connective-tissue.pdf",
    "Rz-MqEjkUfE": "/assets/materials/histology/pdf/NEXAMED-Histology-Connective-tissue.pdf",
    "fxErP2a0_po": "/assets/materials/histology/pdf/NEXAMED-Histology-Connective-tissue.pdf",
    "Z2lJx0OBgs4": "/assets/materials/histology/pdf/NEXAMED-Histology-Connective-tissue.pdf",
    "S5cC0oE0FLs": "/assets/materials/histology/pdf/NEXAMED-Histology-Connective-tissue.pdf",
    "-7Dftbd_dWc": "/assets/materials/histology/pdf/NEXAMED-Histology-Connective-tissue.pdf",
    "3-w6MPtTm5k": "/assets/materials/histology/pdf/NEXAMED-Histology-Connective-tissue.pdf",
    "DPiS_LVEHmI": "/assets/materials/histology/pdf/NEXAMED-Histology-Connective-tissue.pdf",
    "Tnb1XVIKoek": "/assets/materials/histology/pdf/NEXAMED-Histology-Connective-tissue.pdf",
    /* the apical and basal modifications are the two surfaces the polarity
       section of the epithelium chapter is built on */
    "jAK-JYJbco4": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-06-Epithelial-polarity.pdf",
    "5LOgB-UrAlU": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-06-Epithelial-polarity.pdf",
    /* the one lecture on the all-videos pages that has a section of its own */
    "T1o_KwEgjw8": "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-14-The-cell-membrane.pdf",
    /* the epithelium revision lectures cover the chapter section by section, so
       they open the sections in the chapter's own order rather than one file */
    "fiwVvCW4cGw": [
      "/assets/materials/histology/pdf/NEXAMED-Histology-Simple-epithelium.pdf",
      "/assets/materials/histology/pdf/NEXAMED-Histology-Stratified-epithelium.pdf",
      "/assets/materials/histology/pdf/NEXAMED-Histology-Glandular-epithelium.pdf",
      "/assets/materials/histology/pdf/NEXAMED-Histology-Special-types-of-epithelium.pdf",
      "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-06-Epithelial-polarity.pdf",
      "/assets/materials/histology/pdf/NEXAMED-Histology-Intercellular-junctions.pdf"
    ],
    "1picohuWtyw": [
      "/assets/materials/histology/pdf/NEXAMED-Histology-Simple-epithelium.pdf",
      "/assets/materials/histology/pdf/NEXAMED-Histology-Stratified-epithelium.pdf",
      "/assets/materials/histology/pdf/NEXAMED-Histology-Glandular-epithelium.pdf",
      "/assets/materials/histology/pdf/NEXAMED-Histology-Special-types-of-epithelium.pdf",
      "/assets/materials/histology/pdf/NEXAMED-Histology-Lecture-06-Epithelial-polarity.pdf",
      "/assets/materials/histology/pdf/NEXAMED-Histology-Intercellular-junctions.pdf"
    ],
  };

  /* the same, for Dr El-Agha's readings, which are audio rows with no video id */
  var READING_SUMMARY = {
    /* physiology 1: the whole lecture written out in the book design, as a PDF */
    "aliaa-lecture-1.m4a": "/assets/materials/physiology/pdf/NEXAMED-Physiology-Lecture-01-Transport-across-the-cell-membrane.pdf",
    /* CHO 1: the reading covers the introduction and the isomerism of the
       monosaccharide, so it has its own file rather than the introduction one */
    "agha-read-1.m4a": "/assets/materials/biochem/pdf/NEXAMED-Agha-Carbohydrate-1-Introduction-and-Isomerism.pdf",
    /* CHO 3 is the recorded lecture: the disaccharides, then the polysaccharides he takes
       the same day, so it has one file of its own */
    "agha-cho3-lecture.m4a": "/assets/materials/biochem/pdf/NEXAMED-Agha-Carbohydrate-3-Disaccharides-and-polysaccharides.pdf",
    /* CHO 2: optical activity and the monosaccharide derivatives */
    "agha-read-2.m4a": "/assets/materials/biochem/pdf/NEXAMED-Agha-Carbohydrate-2-Monosaccharide-derivatives.pdf",
    /* CHO 4: the heteropolysaccharides only, which is all the reading covers */
    "agha-read-4.m4a": "/assets/materials/biochem/pdf/NEXAMED-Agha-Carbohydrate-4-Heteropolysaccharides.pdf",
    "agha-read-5.m4a": "/assets/materials/biochem/pdf/NEXAMED-Lipid-Lecture-01-Simple-Lipids.pdf",
    "agha-read-6.m4a": "/assets/materials/biochem/pdf/NEXAMED-Lipid-Lecture-02-Complex-Lipids.pdf",
    "agha-read-7.m4a": "/assets/materials/biochem/pdf/NEXAMED-Lipid-Lecture-03-Derived-Lipids.pdf",
    "agha-read-8.m4a": "/assets/materials/biochem/pdf/NEXAMED-Protein-Lecture-01-Amino-acids.pdf",
    /* Proteins 2: the amino acids without a codon, then properties and peptides */
    "agha-read-9.m4a": "/assets/materials/biochem/pdf/NEXAMED-Agha-Protein-2-Amino-acid-properties-and-peptides.pdf",
    "agha-read-10.m4a": "/assets/materials/biochem/pdf/NEXAMED-Protein-Lecture-03-Structure.pdf",
    /* Proteins 4: classification and collagen, without the denaturation */
    "agha-read-11.m4a": "/assets/materials/biochem/pdf/NEXAMED-Agha-Protein-4-Classification-and-Collagen.pdf",
    "agha-read-12.m4a": "/assets/materials/biochem/pdf/NEXAMED-Enzymes-Lecture-01-Definition-specificity-mechanism.pdf",
    "agha-read-13.m4a": "/assets/materials/biochem/pdf/NEXAMED-Enzymes-Lecture-02-Factors-affecting-the-rate.pdf",
    /* Enzymes 3: the cell's control of its enzymes, then the clinical uses */
    "agha-read-14.m4a": "/assets/materials/biochem/pdf/NEXAMED-Agha-Enzymes-3-Control-and-clinical-importance.pdf",
    /* Enzymes 4: classification and coenzymes, without the clinical section read in Enzymes 3 */
    "agha-read-15.m4a": "/assets/materials/biochem/pdf/NEXAMED-Agha-Enzymes-4-Classification-and-coenzymes.pdf"
  };

  /* every summary control sits on its own line under the title, so the column
     reads the same whether a row opens one file or three */
  function sumLine(node) {
    var line = document.createElement("span");
    line.className = "lec-sum-line";
    line.appendChild(node);
    return line;
  }

  function summaryLink(href) {
    var a = document.createElement("a");
    a.className = "lec-file";
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.setAttribute("aria-label", "Open this lecture's summary as a PDF, in a new tab");
    a.appendChild(document.createTextNode("Summary "));
    var arrow = document.createElement("span");
    arrow.setAttribute("aria-hidden", "true");
    arrow.innerHTML = "&#8599;";
    a.appendChild(arrow);
    return sumLine(a);
  }

  /* a lecture that runs across more than one file: the word Summary, then the
     parts in reading order, so the row shows a small ordered set */
  function summarySet(hrefs) {
    var wrap = document.createElement("span");
    wrap.className = "lec-sum-line";
    var lead = document.createElement("span");
    lead.className = "lec-file-lead";
    lead.appendChild(document.createTextNode("Summary"));
    wrap.appendChild(lead);
    for (var i = 0; i < hrefs.length; i += 1) {
      var a = document.createElement("a");
      a.className = "lec-file lec-file--part";
      a.href = hrefs[i];
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.setAttribute("data-summary", "1");
      a.setAttribute("aria-label",
        "Open part " + (i + 1) + " of " + hrefs.length + " of this lecture's summary, in a new tab");
      a.appendChild(document.createTextNode(String(i + 1)));
      wrap.appendChild(a);
    }
    return wrap;
  }

  function linksOf(value) {
    if (!value) return [];
    return Object.prototype.toString.call(value) === "[object Array]" ? value : [value];
  }

  function noSummary(className) {
    var note = document.createElement("span");
    note.className = className;
    note.setAttribute("data-nosummary", "1");
    note.appendChild(document.createTextNode("No summary yet"));
    return note;
  }

  function saysNone(li) {
    return !!li.querySelector('[data-nosummary="1"]');
  }

  function startSummaries() {
    var rows = document.querySelectorAll(".lec[data-vid]");
    for (var i = 0; i < rows.length; i += 1) {
      var li = rows[i].parentElement;
      if (!li) continue;
      var vid = rows[i].getAttribute("data-vid");
      var text = LECTURE_LINE[vid];
      if (text && !li.querySelector(".lec-line")) {
        var line = document.createElement("span");
        line.className = "lec-line";
        line.appendChild(document.createTextNode(text));
        li.insertBefore(line, rows[i].nextSibling);
      }
      var files = linksOf(LECTURE_SUMMARY[vid]);
      if (!files.length) {
        if (!saysNone(li) && !li.querySelector(".lec-file")) {
          var why = LECTURE_NOTE[vid];
          if (why) {
            var note = document.createElement("span");
            note.className = "lec-note";
            note.setAttribute("data-nosummary", "1");
            note.appendChild(document.createTextNode(why));
            li.appendChild(sumLine(note));
          } else {
            li.appendChild(sumLine(noSummary("lec-note")));
          }
        }
        continue;
      }
      if (files.length === 1) {
        var href = files[0];
        var existing = li.querySelector('a[href="' + href + '"]');
        if (existing) {
          // the row already carries the file under another name: give it the one
          // wording used everywhere instead of a second link to the same PDF
          existing.setAttribute("data-summary", "1");
          existing.setAttribute("aria-label", "Open this lecture's summary as a PDF, in a new tab");
          existing.innerHTML = 'Summary <span aria-hidden="true">&#8599;</span>';
          if (!existing.parentElement || existing.parentElement.className !== "lec-sum-line") {
            var line = document.createElement("span");
            line.className = "lec-sum-line";
            existing.parentNode.insertBefore(line, existing);
            line.appendChild(existing);
          }
          continue;
        }
        if (li.querySelector(".lec-file")) continue;
        var player = li.querySelector(".lec-player");
        li.insertBefore(summaryLink(href), player || null);
        continue;
      }
      if (li.querySelector(".lec-file-set")) continue;
      var holder = li.querySelector(".lec-player");
      li.insertBefore(summarySet(files), holder || null);
    }

    // the same rows on the all-videos pages, which use their own classes
    var vids = document.querySelectorAll(".video[data-vid]");
    for (var v = 0; v < vids.length; v += 1) {
      var vli = vids[v].parentElement;
      if (!vli) continue;
      var vfiles = linksOf(LECTURE_SUMMARY[vids[v].getAttribute("data-vid")]);
      if (!vfiles.length) {
        if (!saysNone(vli)) vli.appendChild(noSummary("video-note"));
        continue;
      }
      if (vli.querySelector('a[data-summary="1"]')) continue;
      var ext = vli.querySelector(".video-ext");
      for (var k = 0; k < vfiles.length; k += 1) {
        var a = document.createElement("a");
        a.className = "video-ext";
        a.setAttribute("data-summary", "1");
        a.href = vfiles[k];
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.setAttribute("aria-label",
          "Open part " + (k + 1) + " of this lecture's summary as a PDF, in a new tab");
        a.innerHTML = (vfiles.length > 1 ? "Summary " + (k + 1) : "Summary") +
                      ' <span aria-hidden="true">&#8599;</span>';
        if (ext) {
          vli.insertBefore(a, ext.nextSibling);
          ext = a;
        } else {
          vli.appendChild(a);
        }
      }
    }

    var readings = document.querySelectorAll(".lec-list audio");
    for (var j = 0; j < readings.length; j += 1) {
      var src = readings[j].getAttribute("src") || "";
      var name = src.split("?")[0].split("/").pop();
      var files = linksOf(READING_SUMMARY[name]);
      var row = readings[j].parentElement;
      if (!row) continue;
      if (!files.length) {
        if (!saysNone(row)) row.appendChild(noSummary("lec-note"));
        continue;
      }
      if (row.querySelector(".lec-file")) continue;
      row.appendChild(files.length > 1 ? summarySet(files) : summaryLink(files[0]));
    }
  }


  /* ---------- notification control ----------
     One slot in the footer of every page, filled by assets/push.js, which is
     loaded from here so a new page needs no edit of its own. */
  function startPush() {
    var footer = document.querySelector("footer.site-footer .wrap");
    if (footer && !footer.querySelector("[data-push-slot]")) {
      var slot = document.createElement("div");
      slot.setAttribute("data-push-slot", "");
      var note = footer.querySelector(".footer-note");
      if (note && note.parentNode === footer) footer.insertBefore(slot, note);
      else footer.appendChild(slot);
    }
    if (!document.querySelector('script[src="/assets/offline-media.js"]')) {
      var om = document.createElement("script");
      om.src = "/assets/offline-media.js";
      om.defer = true;
      document.head.appendChild(om);
    }
    if (!document.querySelector('script[src="/assets/update.js"]')) {
      var up = document.createElement("script");
      up.src = "/assets/update.js";
      up.defer = true;
      document.head.appendChild(up);
    }
    if (!document.querySelector('script[src^="/assets/push.js"]')) {
      var sc = document.createElement("script");
      sc.src = "/assets/push.js?v=3";
      sc.defer = true;
      document.head.appendChild(sc);
    }
  }


  /* the account line in the header: "Sign in" when nobody is signed in, the
     student's own name when one is. It reads the small record the account card
     leaves on this device, so no page has to load the account library to show it,
     and it opens the card, where signing out lives. */
  /* the board and the progress page: two quiet links in the header, next to the
     account chip. The site hides .nav-link on narrow screens by design, so the
     phone keeps its header and reaches both from the account card instead. */
  function startBoardLinks() {
    var nav = document.querySelector(".header-nav");
    if (!nav || nav.querySelector("[data-nx-board]")) return;
    if (!window.NX_SUPABASE && !document.querySelector('script[src="/assets/supabase-config.js"]')) {
      var cfg = document.createElement("script");
      cfg.src = "/assets/supabase-config.js";
      document.head.appendChild(cfg);
    }
    if (!window.NXSession && !document.querySelector('script[src^="/assets/session.js"]')) {
      var sess = document.createElement("script");
      sess.src = "/assets/session.js?v=1";
      document.head.appendChild(sess);
    }
    var made = [
      { href: "/leaderboard/", text: "Board", key: "board" },
      { href: "/progress/", text: "Progress", key: "progress" }
    ];
    made.forEach(function (item) {
      var a = document.createElement("a");
      a.className = "nav-link";
      a.href = item.href;
      a.textContent = item.text;
      a.setAttribute("data-nx-board", item.key);
      nav.insertBefore(a, nav.firstChild);
    });
  }

  function startAccountLine() {
    var host = document.querySelector(".header-inner");
    if (!host || document.getElementById("nxAccountLink")) return;
    if (!document.getElementById("nx-account-css")) {
      var style = document.createElement("style");
      style.id = "nx-account-css";
      style.textContent =
        ".nx-account{display:inline-flex;align-items:center;gap:6px;padding:8px 13px;border:1px solid var(--line);border-radius:999px;background:transparent;color:var(--ink);font:inherit;font-size:.8rem;font-weight:600;text-decoration:none;white-space:nowrap}" +
        ".nx-account:hover{border-color:var(--gold);color:var(--gold)}" +
        ".nx-account--in{color:var(--gold);border-color:rgba(212,175,55,.45)}" +
        "@media (max-width:520px){.nx-account{padding:7px 10px;font-size:.74rem}}";
      document.head.appendChild(style);
    }
    var link = document.createElement("a");
    link.id = "nxAccountLink";
    link.className = "nx-account";
    link.href = "/account/";
    var who = null;
    try { who = JSON.parse(localStorage.getItem("nx.account") || "null"); } catch (err) { who = null; }
    var name = who && who.name ? String(who.name).split(" ")[0] : "";
    link.textContent = name || "Sign in";
    if (name) {
      link.setAttribute("title", "Your account");
      link.classList.add("nx-account--in");
      verifyAccountInBackground(link);
      showStreakInChip(link, name);
    }
    host.appendChild(link);
  }

  /* the streak, beside the name in the chip: read from the account, drawn only
     when it is a real number, and silent about everything else. A zero shows
     nothing at all rather than a badge that means "you are not doing it". */
  function showStreakInChip(link, name) {
    function ready() {
      var cfg = window.NX_SUPABASE;
      if (!cfg || !cfg.url || !cfg.anonKey) return;
      var token = "";
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (!k || k.indexOf("sb-") !== 0 || k.indexOf("-auth-token") < 0) continue;
          var v = JSON.parse(localStorage.getItem(k) || "null");
          if (v && v.access_token) { token = v.access_token; break; }
          if (v && v.currentSession && v.currentSession.access_token) { token = v.currentSession.access_token; break; }
        }
      } catch (err) { return; }
      if (!token) return;
      if (window.NXSession && window.NXSession.token) {
        window.NXSession.token().then(function (fresh) {
          if (!fresh) return;
          fetch(cfg.url + "/rest/v1/rpc/nx_my_stats", {
            method: "POST",
            headers: { apikey: cfg.anonKey, Authorization: "Bearer " + fresh, "Content-Type": "application/json" },
            body: "{}"
          }).then(function (r) { return r.ok ? r.json() : null; }).then(function (rows) {
            var s = rows && rows[0];
            if (!s || !s.streak || s.streak < 1) return;
            link.textContent = name + " \u00b7 " + s.streak + "d";
            link.setAttribute("title", s.streak + "-day streak");
          }).catch(function () { /* the chip keeps the name */ });
        });
        return;
      }
      fetch(cfg.url + "/rest/v1/rpc/nx_my_stats", {
        method: "POST",
        headers: { apikey: cfg.anonKey, Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: "{}"
      }).then(function (r) { return r.ok ? r.json() : null; }).then(function (rows) {
        var s = rows && rows[0];
        if (!s || !s.streak || s.streak < 1) return;
        link.textContent = name + " \u00b7 " + s.streak + "d";
        link.setAttribute("title", s.streak + "-day streak");
      }).catch(function () { /* the chip keeps the name */ });
    }
    if (window.NX_SUPABASE) { ready(); return; }
    var tag = document.createElement("script");
    tag.src = "/assets/supabase-config.js";
    tag.onload = ready;
    document.head.appendChild(tag);
  }

  /* The chip is drawn from the device straight away and never waits for the
     network. Behind it, one request asks the auth server whether that session
     still belongs to a live account; if the account is gone or the token is
     dead the chip drops back to "Sign in" and the saved name is cleared.
     Anything else - offline, slow, a server that does not answer - leaves the
     chip exactly as it was drawn. Nothing here blocks the page or shows an
     error. */
  function verifyAccountInBackground(link) {
    /* The stored session is read here, and the only thing this check is allowed to
       do is ask the auth server whether it is still alive. It must never end a
       session by itself: the access token expires after an hour and the site only
       refreshes it where supabase-js runs, so a stale token is the normal state on
       every other page. A 401 on a stale token used to wipe the session, which is
       why a signed-in student was thrown back to the account card at random.
       Now: an expired token is refreshed first, a 401 is retried after a refresh,
       and if the refresh is refused the chip says "Sign in" and the stored session
       is left exactly as it was for the account page to deal with. */
    function read() {
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (!k || k.indexOf("sb-") !== 0 || k.indexOf("-auth-token") < 0) continue;
          var v = JSON.parse(localStorage.getItem(k) || "null");
          if (!v) continue;
          var sess = v.currentSession ? v.currentSession : v;
          if (sess && sess.access_token) return { key: k, wrapped: !!v.currentSession, session: sess };
        }
      } catch (err) { /* unreadable storage */ }
      return null;
    }
    var found = read();
    if (!found) return;
    var access = found.session.access_token;

    function chipOff() {
      link.textContent = "Sign in";
      link.classList.remove("nx-account--in");
      link.removeAttribute("title");
    }

    function save(session) {
      try {
        var stored = found.wrapped ? { currentSession: session } : session;
        localStorage.setItem(found.key, JSON.stringify(stored));
      } catch (err) { /* private mode */ }
    }

    function refresh(done) {
      var cfg = window.NX_SUPABASE;
      var token = found.session.refresh_token;
      if (!cfg || !cfg.url || !cfg.anonKey || !token) { done(false); return; }
      fetch(cfg.url + "/auth/v1/token?grant_type=refresh_token", {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: cfg.anonKey },
        body: JSON.stringify({ refresh_token: token })
      }).then(function (res) {
        if (!res.ok) { done(false); return; }
        return res.json().then(function (body) {
          if (!body || !body.access_token) { done(false); return; }
          var next = {
            access_token: body.access_token,
            refresh_token: body.refresh_token || token,
            token_type: body.token_type || found.session.token_type || "bearer",
            expires_in: body.expires_in || found.session.expires_in,
            expires_at: body.expires_at || (Math.floor(Date.now() / 1000) + Number(body.expires_in || 3600)),
            user: body.user || found.session.user
          };
          save(next);
          access = next.access_token;
          found.session = next;
          done(true);
        });
      }).catch(function () { done(false); });
    }

    function ask() {
      var cfg = window.NX_SUPABASE;
      if (!cfg || !cfg.url || !cfg.anonKey) return;
      var opts = { headers: { apikey: cfg.anonKey, Authorization: "Bearer " + access } };
      if (window.AbortController) {
        var ctrl = new AbortController();
        setTimeout(function () { ctrl.abort(); }, 6000);
        opts.signal = ctrl.signal;
      }
      fetch(cfg.url + "/auth/v1/user", opts).then(function (res) {
        if (res.status === 401 || res.status === 403) {
          /* an hour-old token answers 401 long before the account is gone: refresh
             once, and only a refused refresh turns the chip off */
          refresh(function (ok) { if (!ok) chipOff(); });
          return;
        }
        if (!res.ok) return;
        return res.json().then(function (body) { if (!body || !body.id) chipOff(); });
      }).catch(function () { /* leave the chip as drawn */ });
    }

    /* an access token that has already expired cannot answer anything: refresh it
       first instead of asking the server and reading a 401 as a dead account */
    var expiresAt = Number(found.session.expires_at || 0);
    if (expiresAt && expiresAt * 1000 <= Date.now() + 60000) {
      refresh(function () { /* the chip is already drawn from the device */ });
      return;
    }

    if (window.NX_SUPABASE && window.NX_SUPABASE.url) { ask(); return; }
    var s = document.createElement("script");
    s.src = "/assets/supabase-config.js";
    s.onload = ask;
    document.head.appendChild(s);
  }

  /* ------------------------------------------------------------ connection
     A student on a train loses the network mid-chapter. Nothing on the page
     should look broken: a slim bar says the site is running from the device,
     and it goes away by itself the moment the network is back. Online, this
     adds no element and changes nothing. */
  function startConnection() {
    var bar = null;
    var CSS = ".nx-offline{position:fixed;left:0;right:0;bottom:0;z-index:2147482000;"
      + "display:flex;align-items:center;gap:8px;padding:9px 14px calc(9px + env(safe-area-inset-bottom,0px));"
      + "background:#0b1f2b;color:#f0fbf9;font:500 12.5px/1.4 system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;"
      + "border-top:1px solid rgba(201,162,39,.45);box-shadow:0 -6px 18px rgba(0,0,0,.35)}"
      + ".nx-offline .dot{width:7px;height:7px;border-radius:50%;background:#c9a227;flex:0 0 auto}"
      + ".nx-offline span{flex:1 1 auto}"
      + ".nx-offline button{background:none;border:0;color:#9db4bb;font:inherit;padding:2px 4px;cursor:pointer}";
    function style() {
      if (document.getElementById("nx-offline-css")) return;
      var st = document.createElement("style");
      st.id = "nx-offline-css"; st.textContent = CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    function hide() { if (bar && bar.parentNode) { bar.parentNode.removeChild(bar); } bar = null; }
    function show() {
      if (bar || document.getElementById("nx-install-bar")) { /* still show: different message */ }
      style();
      if (bar) return;
      bar = document.createElement("div");
      bar.className = "nx-offline";
      bar.setAttribute("role", "status");
      bar.innerHTML = '<i class="dot"></i><span>\u0623\u0646\u062a \u063a\u064a\u0631 \u0645\u062a\u0635\u0644 \u2014 \u0627\u0644\u0635\u0641\u062d\u0627\u062a \u0627\u0644\u0645\u062d\u0641\u0648\u0638\u0629 \u0628\u062a\u0641\u062a\u062d \u0645\u0646 \u0627\u0644\u062c\u0647\u0627\u0632</span>'
        + '<button type="button" aria-label="\u0625\u063a\u0644\u0627\u0642">\u2715</button>';
      bar.querySelector("button").addEventListener("click", hide);
      document.body.appendChild(bar);
    }
    function sync() {
      if (navigator.onLine === false) { show(); } else { hide(); }
    }
    window.addEventListener("offline", sync);
    window.addEventListener("online", sync);
    sync();
  }


  /* ---------------------------------------------------------- ready offline
     Once, and only once, after the site has actually put itself on the device:
     a short note that it will open without the network, with the link in the
     hand. Never while the student is already offline, and never twice. */
  function startOfflineReady() {
    var KEY = "nx-offline-ready-v1";
    try { if (localStorage.getItem(KEY)) return; } catch (err) { return; }
    if (navigator.onLine === false) return;
    if (!("serviceWorker" in navigator) || !("caches" in window)) return;

    var CSS = ".nx-ready{position:fixed;inset:0;z-index:2147483001;display:grid;place-items:center;padding:20px;"
      + "background:rgba(6,19,29,.74);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}"
      + ".nx-ready-card{width:100%;max-width:26rem;background:#0b1f2b;color:#f0fbf9;border:1px solid rgba(201,162,39,.35);"
      + "border-radius:16px;padding:22px 20px 18px;box-shadow:0 18px 50px rgba(0,0,0,.45);"
      + "font:15px/1.55 system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif}"
      + ".nx-ready-card h2{margin:0 0 8px;font-size:1.06rem;line-height:1.35}"
      + ".nx-ready-card p{margin:0 0 16px;color:#9db4bb;font-size:13.5px}"
      + ".nx-ready-actions{display:grid;gap:8px}"
      + ".nx-ready-primary{width:100%;padding:11px 14px;border:0;border-radius:10px;background:#c9a227;color:#06131d;"
      + "font:600 13.5px system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;cursor:pointer}"
      + ".nx-ready-ghost{width:100%;padding:10px 14px;border:1px solid rgba(157,180,187,.35);border-radius:10px;"
      + "background:none;color:#f0fbf9;font:500 13.5px system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;cursor:pointer}";
    function style() {
      if (document.getElementById("nx-ready-css")) return;
      var st = document.createElement("style");
      st.id = "nx-ready-css"; st.textContent = CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    function remember() { try { localStorage.setItem(KEY, "1"); } catch (err) { /* private mode */ } }
    function show() {
      if (document.querySelector(".nx-ready")) return;
      style();
      var wrap = document.createElement("div");
      wrap.className = "nx-ready";
      wrap.setAttribute("role", "dialog");
      wrap.setAttribute("aria-modal", "true");
      wrap.setAttribute("aria-labelledby", "nx-ready-title");
      wrap.innerHTML = '<div class="nx-ready-card"><h2 id="nx-ready-title">The site now works offline</h2>'
        + '<p>You can open it without internet from this browser. If you add it to your home screen, it works there too.</p>'
        + '<div class="nx-ready-actions"><button type="button" class="nx-ready-primary">Copy site link</button>'
        + '<button type="button" class="nx-ready-ghost">Got it</button></div></div>';
      var primary = wrap.querySelector(".nx-ready-primary");
      var ghost = wrap.querySelector(".nx-ready-ghost");
      function done() { remember(); if (wrap.parentNode) wrap.parentNode.removeChild(wrap); }
      primary.addEventListener("click", function () {
        var link = location.origin + "/";
        var ok = function () { primary.textContent = "Link copied"; setTimeout(done, 900); };
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(link).then(ok).catch(function () { fallback(); });
          } else { fallback(); }
        } catch (err) { fallback(); }
        function fallback() {
          var box = document.createElement("textarea");
          box.value = link; box.setAttribute("readonly", "");
          box.style.position = "fixed"; box.style.opacity = "0";
          document.body.appendChild(box); box.select();
          try { document.execCommand("copy"); } catch (err) { /* nothing else to try */ }
          document.body.removeChild(box); ok();
        }
      });
      ghost.addEventListener("click", done);
      wrap.addEventListener("keydown", function (e) { if (e.key === "Escape") done(); });
      document.body.appendChild(wrap);
      try { primary.focus(); } catch (err) { /* nothing to focus */ }
    }
    /* the shell is on the device when the worker controls the page and the cache
       holds a real part of the site, not just the page that started the install */
    function ready() {
      return navigator.serviceWorker.ready.then(function () {
        return caches.keys().then(function (names) {
          var shell = names.filter(function (n) { return n.indexOf("nexamed-shell") === 0; })[0] || names[0];
          if (!shell) return 0;
          return caches.open(shell).then(function (c) { return c.keys(); }).then(function (ks) { return ks.length; }).catch(function () { return 0; });
        });
      }).catch(function () { return 0; });
    }
    var tries = 0;
    function tick() {
      if (navigator.onLine === false) return;
      ready().then(function (count) {
        if (count >= 40) { if (navigator.onLine !== false) show(); return; }
        tries += 1;
        if (tries < 20) setTimeout(tick, 3000);
      });
    }
    setTimeout(tick, 2000);
  }

  function init() {
    startBanner();
    startAccountLine();
    startBoardLinks();
    startSummaries();
    startStats();
    startMenu();
    startWorker();
    startConnection();
    startOfflineReady();
    startPush();
    restorePlace();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
