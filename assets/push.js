/* NEXAMED notifications.
   One permanent control, never a dialog out of nowhere: the browser prompt only
   runs inside the student's own tap on it. Six states, and the wording is the
   product: not-asked/turned-off, on, blocked at browser level, iPhone in Safari
   that is not on the Home Screen yet, in-app where the control stays and says to
   open the page in a browser, and unsupported where the control is hidden
   entirely rather than shown dead. */
(function () {

  /* the id the site already keeps for this browser, so a notification can be aimed
     at one student instead of every student */
  function deviceId() {
    var KEY = "nexamed.device";
    var RE = /^[A-Za-z0-9-]{8,64}$/;
    var id = null;
    try { id = window.localStorage.getItem(KEY); } catch (e) { id = null; }
    if (typeof id === "string" && RE.test(id)) return id;
    try {
      id = (window.crypto && window.crypto.randomUUID) ? window.crypto.randomUUID() : null;
    } catch (e) { id = null; }
    if (!id) {
      var out = "", alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
      for (var i = 0; i < 24; i += 1) out += alphabet[Math.floor(Math.random() * alphabet.length)];
      id = out;
    }
    try { window.localStorage.setItem(KEY, id); } catch (e) { /* this visit only */ }
    return id;
  }
  "use strict";

  /* The student's own "off". Pressing "Turn off" leaves the browser permission granted,
     so without this the next page load would quietly subscribe again and the
     control would flip back to on. Set by "Turn off", cleared by "Turn on". */
  var OFF_KEY = "nexamed.push.off";
  function isOff() {
    try { return window.localStorage.getItem(OFF_KEY) === "1"; } catch (e) { return false; }
  }
  function setOff(on) {
    try {
      if (on) window.localStorage.setItem(OFF_KEY, "1");
      else window.localStorage.removeItem(OFF_KEY);
    } catch (e) { /* this visit only */ }
  }

  var API = "https://nexamed-ai.nexamed.workers.dev";
  var SLOT = "[data-push-slot]";

  function isStandalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true;
  }
  function isIOS() {
    var ua = navigator.userAgent || "";
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function isInApp() {
    return /FBAN|FBAV|Instagram|Telegram|Line\/|Twitter/i.test(navigator.userAgent || "");
  }
  /* PushManager and Notification exist in a normal tab; on iOS Safari in a tab
     they are missing until the site runs from the Home Screen, which is why the
     iPhone state is decided before any of that is checked. */
  function hasApi() {
    return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  }
  function permission() {
    try { return Notification.permission; } catch (e) { return "denied"; }
  }

  function keyBytes(base64) {
    var b64 = String(base64).replace(/-/g, "+").replace(/_/g, "/");
    var raw = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
    return out;
  }

  function currentSub() {
    return navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription();
    });
  }

  /* who this subscription belongs to, so the site can warn this student about
     their own streak and nobody else's. Read from the session this device holds;
     the worker stores it beside the endpoint. */
  function accountId() {
    try {
      for (var i = 0; i < localStorage.length; i += 1) {
        var k = localStorage.key(i);
        if (!k || k.indexOf("sb-") !== 0 || k.indexOf("-auth-token") < 0) continue;
        var v = JSON.parse(localStorage.getItem(k) || "null");
        if (v && v.user && v.user.id) return v.user.id;
        if (v && v.currentSession && v.currentSession.user && v.currentSession.user.id) return v.currentSession.user.id;
      }
    } catch (e) { /* no session on this device */ }
    return "";
  }

  function subscribe() {
    return navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription().then(function (existing) {
        if (existing) return existing;
        return fetch(API + "/push/key").then(function (r) { return r.json(); }).then(function (k) {
          if (!k || !k.key) throw new Error("no key");
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(k.key) });
        });
      }).then(function (sub) {
        return fetch(API + "/push/subscribe", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ device: deviceId(), user: accountId(), subscription: sub.toJSON() })
        }).then(function () { return sub; });
      });
    });
  }

  function unsubscribe() {
    return currentSub().then(function (sub) {
      if (!sub) return null;
      var endpoint = sub.endpoint;
      return sub.unsubscribe().then(function () {
        return fetch(API + "/push/unsubscribe", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ endpoint: endpoint })
        }).catch(function () { /* the phone is off the list either way */ });
      });
    });
  }

  var CSS = [
    ".nx-push-slot{margin:14px 0 4px;font-family:'Noto Sans Arabic',Manrope,sans-serif;direction:rtl;text-align:right}",
    ".nx-push-ctl{display:inline-flex;align-items:center;gap:10px;flex-wrap:wrap;padding:9px 14px;border-radius:999px;" +
      "border:1px solid rgba(212,175,55,.45);background:rgba(212,175,55,.12)}",
    ".nx-push-ic{display:inline-flex;width:16px;height:16px;color:#d4af37}",
    ".nx-push-ic svg{width:16px;height:16px;display:block}",
    ".nx-push-state{font-size:.82rem;color:var(--ink,#dfe8ef)}",
    ".nx-push-state.is-on{color:var(--ink,#dfe8ef);font-weight:700}",
    ".nx-push-ctl.is-on .nx-push-ic{color:#1f8a63}",
    ".nx-push-btn{font:inherit;font-size:.8rem;font-weight:700;padding:6px 14px;border-radius:999px;cursor:pointer;" +
      "border:1px solid rgba(212,175,55,.5);background:#d4af37;color:#20180a}",
    ".nx-push-btn.is-quiet{background:transparent;color:var(--ink,#dfe8ef);border-color:rgba(212,175,55,.55)}",
    ".nx-push-sheet{position:fixed;inset:0;z-index:2147483000;background:rgba(4,14,20,.72);display:flex;" +
      "align-items:flex-end;justify-content:center;padding:14px}",
    ".nx-push-sheet-in{width:100%;max-width:520px;background:#0a2129;color:#eef3f8;border:1px solid rgba(212,175,55,.45);" +
      "border-radius:16px;padding:18px;font-family:'Noto Sans Arabic',Manrope,sans-serif;direction:rtl;text-align:right}",
    ".nx-push-sheet-in h3{margin:0 0 8px;font-size:1rem;font-weight:800;color:#fff}",
    ".nx-push-sheet-in ol{margin:0 0 14px;padding-inline-start:18px;font-size:.88rem;line-height:1.75;color:#cfd8e3}",
    ".nx-push-sheet-in button{font:inherit;font-size:.86rem;padding:9px 16px;border-radius:999px;cursor:pointer;" +
      "border:1px solid rgba(212,175,55,.5);background:#d4af37;color:#20180a;font-weight:700}"
  ].join("");

  function style() {
    if (document.getElementById("nx-push-style")) return;
    var st = document.createElement("style");
    st.id = "nx-push-style";
    st.appendChild(document.createTextNode(CSS));
    document.head.appendChild(st);
  }

  function sheet(title, steps) {
    style();
    var old = document.querySelector(".nx-push-sheet");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var wrap = document.createElement("div");
    wrap.className = "nx-push-sheet";
    var box = document.createElement("div");
    box.className = "nx-push-sheet-in";
    box.setAttribute("role", "dialog");
    var h = document.createElement("h3");
    h.textContent = title;
    var ol = document.createElement("ol");
    steps.forEach(function (s) {
      var li = document.createElement("li");
      li.textContent = s;
      ol.appendChild(li);
    });
    var close = document.createElement("button");
    close.type = "button";
    close.textContent = "Done";
    close.addEventListener("click", function () {
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    });
    wrap.addEventListener("click", function (e) { if (e.target === wrap) close.click(); });
    box.appendChild(h);
    box.appendChild(ol);
    box.appendChild(close);
    wrap.appendChild(box);
    document.body.appendChild(wrap);
  }

  var STEPS_IOS = [
    "Tap the Share button in Safari (the square with the arrow).",
    "Choose Add to Home Screen.",
    "Open NEXAMED from the icon on your Home Screen, and the notifications will start working."
  ];
  var STEPS_BLOCKED = [
    "On iPhone: Settings, Notifications, NEXAMED, then Allow Notifications.",
    "On Android Chrome: tap the lock beside the address, then Notifications, then Allow.",
    "Then come back to this page and the status changes by itself."
  ];

  /* An in-app browser (Telegram, Instagram, Facebook, Line) cannot hold a push
     subscription, but hiding the control left those students with nothing at all.
     The control stays and says what to do instead. */
  var IN_APP_LINE = "Open the page in a browser to turn notifications on";

  var state = "off";
  var busy = false;

  function label() {
    if (state === "inapp") return { text: IN_APP_LINE, btn: null };
    if (state === "on") return { text: "Notifications: on", btn: "Turn off", on: true };
    if (state === "blocked") return { text: "Notifications: blocked by the browser", btn: "How to open it" };
    if (state === "ios") return { text: "Notifications on iPhone: add the site to your Home Screen", btn: "How" };
    return { text: "Notifications: off", btn: "Turn on" };
  }

  function paint() {
    /* a page that renders its own slot after this script ran: its slot wins and the
       one placed above the footer goes away, so the control never appears twice */
    var auto = document.querySelector("[data-push-auto]");
    if (auto && document.querySelectorAll(SLOT).length > 1 && auto.parentNode) auto.parentNode.removeChild(auto);
    var slots = document.querySelectorAll(SLOT);
    for (var i = 0; i < slots.length; i += 1) {
      var slot = slots[i];
      slot.innerHTML = "";
      if (state === "unsupported") { slot.hidden = true; continue; }
      slot.hidden = false;
      var ctl = document.createElement("div");
      ctl.className = "nx-push-ctl" + (state === "on" ? " is-on" : "");
      var ic = document.createElement("span");
      ic.className = "nx-push-ic";
      ic.setAttribute("aria-hidden", "true");
      ic.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>';
      var st = document.createElement("span");
      st.className = "nx-push-state" + (state === "on" ? " is-on" : "");
      st.setAttribute("aria-live", "polite");
      st.textContent = label().text;
      ctl.appendChild(ic);
      ctl.appendChild(st);
      if (label().btn) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "nx-push-btn" + (state === "on" ? " is-quiet" : "");
        btn.textContent = label().btn;
        btn.addEventListener("click", act);
        ctl.appendChild(btn);
      }
      slot.appendChild(ctl);
    }
  }

  function act() {
    if (busy) return;
    if (state === "ios") { sheet("Notifications on iPhone", STEPS_IOS); return; }
    if (state === "blocked") { sheet("How to open notifications", STEPS_BLOCKED); return; }
    if (state === "on") {
      busy = true;
      setOff(true);
      unsubscribe().then(function () { state = "off"; }).catch(function () { state = "off"; })
        .then(function () { busy = false; paint(); });
      return;
    }
    /* off: the prompt runs inside this tap and nowhere else */
    busy = true;
    var ask;
    try { ask = Notification.requestPermission(); } catch (e) { ask = Promise.resolve("default"); }
    Promise.resolve(ask).then(function (result) {
      if (result === "granted") {
        return subscribe().then(function () { setOff(false); state = "on"; }).catch(function () { state = "off"; });
      }
      if (result === "denied") { state = "blocked"; return; }
      /* "default" is not a no: Chrome 155 can resolve default on the first ask.
         Write nothing, stay off, and let a later change be picked up. */
      state = permission() === "denied" ? "blocked" : "off";
    }).then(function () { busy = false; paint(); });
  }

  function evaluate() {
    if (isInApp()) { state = "inapp"; paint(); return; }
    if (isIOS() && !isStandalone()) { state = "ios"; paint(); return; }
    if (!hasApi()) { state = "unsupported"; paint(); return; }
    var p = permission();
    if (p === "denied") { state = "blocked"; paint(); return; }
    if (p === "granted") {
      /* the student pressed "Turn off": stay off, and drop a subscription left behind */
      if (isOff()) {
        currentSub().then(function (sub) {
          if (sub) return unsubscribe();
          return null;
        }).catch(function () { /* nothing to drop */ })
          .then(function () { state = "off"; paint(); });
        return;
      }
      /* on means permission granted AND a live subscription */
      currentSub().then(function (sub) {
        if (sub) { state = "on"; paint(); return null; }
        return subscribe().then(function () { state = "on"; }).catch(function () { state = "off"; });
      }).catch(function () { state = "off"; }).then(paint);
      return;
    }
    state = "off";
    paint();
  }

  /* The control belongs in the site's own chrome, not on one page: if a page has no
     slot of its own, one is placed just above the footer, so the page keeps its
     layout and only gains the control. */
  function ensureSlot() {
    if (document.querySelector(SLOT)) return;
    var foot = document.querySelector("footer.site-footer") || document.querySelector("footer");
    if (!foot || !foot.parentNode) return;
    var slot = document.createElement("div");
    slot.setAttribute("data-push-slot", "");
    /* marked, so a page that draws its own slot later can win without leaving two */
    slot.setAttribute("data-push-auto", "1");
    slot.className = "nx-push-slot";
    var wrap = document.createElement("div");
    wrap.className = "wrap nx-push-wrap";
    wrap.appendChild(slot);
    foot.parentNode.insertBefore(wrap, foot);
  }

  function start() {
    style();
    ensureSlot();
    evaluate();
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") evaluate();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
