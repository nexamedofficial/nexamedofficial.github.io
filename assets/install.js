/* NEXAMED — add to home screen.
   One quiet bar, shown while the site is not installed and the browser can
   install it. Chromium uses the browser's own install sheet when the page has
   earned it; without that event, and on iOS, the bar explains the two taps the
   browser needs. Closing it hides it for two days, never forever. */
(function () {
  "use strict";

  var KEY = "nx-install-v2";
  var INSTALLED = "nx-installed";
  var SNOOZE_MS = 2 * 24 * 60 * 60 * 1000;
  var shown = false;

  function read(key) {
    try { return window.localStorage.getItem(key); } catch (err) { return null; }
  }
  function write(key, value) {
    try { window.localStorage.setItem(key, value); } catch (err) { /* private mode */ }
  }

  function isStandalone() {
    try {
      if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true;
      if (window.matchMedia && window.matchMedia("(display-mode: fullscreen)").matches) return true;
      if (window.matchMedia && window.matchMedia("(display-mode: minimal-ui)").matches) return true;
    } catch (err) { /* old browser */ }
    return window.navigator.standalone === true;
  }
  function dismissedRecently() {
    var raw = read(KEY);
    if (!raw) return false;
    if (raw === "1") return false;            /* the old permanent flag: let it come back */
    var t = Number(raw);
    return isFinite(t) && t > 0 && (Date.now() - t) < SNOOZE_MS;
  }
  function installedBefore() { return read(INSTALLED) === "1"; }

  /* which kind of install the browser offers */
  function kind() {
    var ua = navigator.userAgent || "";
    var iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (iOS) return "ios";
    var chromium = /Chrome\/|Chromium|Edg\/|OPR\/|SamsungBrowser/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
    var android = /Android/.test(ua);
    if (chromium || android) return "chromium";
    return "";
  }

  var CSS = ""
    + ".nx-inst{position:fixed;left:0;right:0;bottom:0;z-index:2147483000;display:flex;align-items:center;gap:12px;"
    + "padding:12px 14px calc(12px + env(safe-area-inset-bottom,0px));background:#06131d;color:#f0fbf9;"
    + "border-top:1px solid rgba(239,182,74,.35);box-shadow:0 -10px 30px rgba(0,0,0,.35);"
    + "font:14px/1.45 system-ui,-apple-system,'Segoe UI',sans-serif;direction:rtl;text-align:right;"
    + "transform:translateY(110%);transition:transform .35s ease}"
    + ".nx-inst.nx-in{transform:translateY(0)}"
    + ".nx-inst img{width:38px;height:38px;border-radius:10px;flex:0 0 auto}"
    + ".nx-inst .nx-txt{flex:1 1 auto;min-width:0}"
    + ".nx-inst b{display:block;font-size:14px;font-weight:700;margin-bottom:2px}"
    + ".nx-inst span{display:block;font-size:12.5px;color:#9db4bb}"
    + ".nx-inst button{font:inherit;cursor:pointer;border-radius:999px;padding:9px 16px;font-weight:700}"
    + ".nx-inst .nx-go{border:0;background:#efb64a;color:#1a1206;flex:0 0 auto}"
    + ".nx-inst .nx-x{border:0;background:transparent;color:#9db4bb;font-size:20px;line-height:1;padding:6px 4px;flex:0 0 auto}"
    + ".nx-menu-install{display:block;width:calc(100% + 20px);text-align:left;padding:11px 10px;margin:0 -10px;"
    + "border:0;border-top:1px solid rgb(var(--wash) / 0.07);border-radius:0;background:transparent;cursor:pointer;"
    + "font:inherit;font-size:0.98rem;font-weight:600;color:var(--gold)}"
    + ".nx-menu-install:hover{background:rgb(var(--wash) / 0.07);border-radius:10px}"
    + "@media (prefers-reduced-motion: reduce){.nx-inst{transition:none}}";

  var bar = null;
  var deferred = null;
  var goButton = null;

  function addStyle() {
    if (document.getElementById("nx-install-style")) return;
    var style = document.createElement("style");
    style.id = "nx-install-style";
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function build() {
    if (bar) return bar;
    addStyle();
    bar = document.createElement("div");
    bar.className = "nx-inst";
    bar.setAttribute("role", "dialog");
    bar.setAttribute("aria-label", "Install NEXAMED");

    var icon = document.createElement("img");
    icon.src = "/icons/icon-192.png";
    icon.alt = "";
    bar.appendChild(icon);

    var txt = document.createElement("div");
    txt.className = "nx-txt";
    var b = document.createElement("b");
    b.textContent = "NEXAMED on your screen";
    var s = document.createElement("span");
    s.className = "nx-body";
    txt.appendChild(b);
    txt.appendChild(s);
    bar.appendChild(txt);

    goButton = document.createElement("button");
    goButton.className = "nx-go";
    goButton.type = "button";
    goButton.textContent = "Install";
    goButton.hidden = true;
    goButton.addEventListener("click", function () {
      if (deferred && deferred.prompt) {
        hide(true);
        try { deferred.prompt(); } catch (err) { /* the sheet is gone */ }
        return;
      }
      setBody(instructions());
    });
    bar.appendChild(goButton);

    var x = document.createElement("button");
    x.className = "nx-x";
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    x.textContent = "\u00d7";
    x.addEventListener("click", function () { hide(true); });
    bar.appendChild(x);

    document.body.appendChild(bar);
    measure();
    watchBar();
    return bar;
  }

  /* the bar's height changes with its text: the first line is drawn before the
     sentence under it, so a padding set at build time is short by a line and the
     last of the page ends up under the bar. Measure whenever the bar's content
     or the window changes, so the page always ends above it. */
  function measure() {
    if (!bar) return;
    var h = bar.offsetHeight;
    document.body.style.paddingBottom = h ? h + "px" : "";
  }
  /* the bar is measured again once it has slid in and its text has wrapped, and
     kept in step from then on, so the padding is never a line short */
  var watcher = null;
  function watchBar() {
    if (!bar) return;
    if (typeof ResizeObserver === "function") {
      if (watcher) watcher.disconnect();
      watcher = new ResizeObserver(measure);
      watcher.observe(bar);
    }
    setTimeout(measure, 60);
    setTimeout(measure, 400);
  }

  function instructions() {
    if (kind() === "ios") return "Tap the Share button, then Add to Home Screen.";
    return "Open the browser menu and choose Install app or Add to Home Screen.";
  }
  function setBody(text) {
    var el = bar && bar.querySelector(".nx-body");
    if (el) el.textContent = text;
    measure();
  }

  function show() {
    if (shown || isStandalone() || installedBefore() || dismissedRecently()) return;
    var k = kind();
    if (!k && !deferred) return;
    shown = true;
    var el = build();
    setBody(deferred ? "Open the questions and the books without a browser, and the questions keep working offline after the first visit." : instructions());
    goButton.hidden = !deferred;
    var open = function () { el.classList.add("nx-in"); watchBar(); };
    requestAnimationFrame(function () { requestAnimationFrame(open); });
    setTimeout(open, 120);   /* a hidden tab may never paint a frame */
  }

  function hide(permanent) {
    if (permanent) write(KEY, String(Date.now()));
    if (!bar) return;
    bar.classList.remove("nx-in");
    if (watcher) { watcher.disconnect(); watcher = null; }
    document.body.style.paddingBottom = "";
    var el = bar;
    bar = null;
    goButton = null;
    setTimeout(function () { if (el && el.parentNode) el.parentNode.removeChild(el); }, 400);
  }

  /* the same offer lives in the site menu, so closing the bar never loses it */
  function tap() {
    if (deferred && deferred.prompt) {
      try { deferred.prompt(); return; } catch (err) { /* the sheet is gone */ }
    }
    if (bar) return;
    shown = true;
    var el = build();
    setBody(instructions());
    goButton.hidden = true;
    var open = function () { el.classList.add("nx-in"); };
    requestAnimationFrame(function () { requestAnimationFrame(open); });
    setTimeout(open, 120);   /* a hidden tab may never paint a frame */
  }

  function menuEntry() {
    if (isStandalone()) return;
    var list = document.querySelector(".nav-menu--sections .nav-menu-list");
    if (!list || list.querySelector(".nx-menu-install")) return;
    addStyle();
    var b = document.createElement("button");
    b.type = "button";
    b.className = "nx-menu-install";
    b.textContent = "Install the site on your phone";
    b.addEventListener("click", function () {
      var panel = document.getElementById("site-menu");
      if (panel) panel.hidden = true;
      document.body.classList.remove("nav-open");
      tap();
    });
    list.appendChild(b);
  }

  if (isStandalone()) return;

  /* the menu is built by site-extras, so wait for it */
  var tries = 0;
  var wait = setInterval(function () {
    tries += 1;
    menuEntry();
    if (tries > 40 || document.querySelector(".nx-menu-install")) clearInterval(wait);
  }, 250);

  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    deferred = event;
    if (bar) {
      setBody("Open the questions and the books without a browser, and the questions keep working offline after the first visit.");
      goButton.hidden = false;
      return;
    }
    setTimeout(show, 1800);
  });

  window.addEventListener("appinstalled", function () { write(INSTALLED, "1"); hide(true); });
  window.addEventListener("resize", measure);
  window.addEventListener("orientationchange", function () { setTimeout(measure, 120); });

  /* no install event yet: the bar still explains the two taps */
  setTimeout(show, 2600);

  /* a page shown from the home screen is the installed site */
  try {
    if (window.matchMedia) {
      var mq = window.matchMedia("(display-mode: standalone)");
      var onChange = function () { if (mq.matches) { write(INSTALLED, "1"); hide(true); } };
      if (mq.addEventListener) mq.addEventListener("change", onChange);
      else if (mq.addListener) mq.addListener(onChange);
    }
  } catch (err) { /* old browser */ }
})();
