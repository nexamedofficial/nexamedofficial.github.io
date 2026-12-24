/* NEXAMED — add to home screen.
   Shows one quiet bar, once per device, and only while the site is not already
   installed. Android and desktop Chrome give us beforeinstallprompt and we use
   the browser's own install sheet; iOS Safari has no such event, so it gets the
   Share-sheet instruction instead. Dismissing it is permanent. */
(function () {
  "use strict";

  var KEY = "nx-install-v1";
  var SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;   /* the x hides the bar for a week */
  var shown = false;

  function isStandalone() {
    try {
      if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true;
      if (window.matchMedia && window.matchMedia("(display-mode: fullscreen)").matches) return true;
    } catch (err) { /* old browser */ }
    return window.navigator.standalone === true;
  }
  function askedAt() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) return 0;
      if (raw === "1") return 0;          /* the old permanent flag: let it come back */
      var t = Number(raw);
      return isFinite(t) ? t : 0;
    } catch (err) { return 0; }
  }
  function alreadyAsked() {
    var t = askedAt();
    return t > 0 && (Date.now() - t) < SNOOZE_MS;
  }
  function remember() {
    try { window.localStorage.setItem(KEY, String(Date.now())); } catch (err) { /* private mode */ }
  }
  if (isStandalone()) return;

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

  function build(title, body, withButton) {
    if (bar) return bar;
    var style = document.createElement("style");
    style.id = "nx-install-style";
    style.textContent = CSS;
    document.head.appendChild(style);

    bar = document.createElement("div");
    bar.className = "nx-inst";
    bar.setAttribute("role", "dialog");
    bar.setAttribute("aria-label", "\u062a\u062b\u0628\u064a\u062a NEXAMED");

    var icon = document.createElement("img");
    icon.src = "/icons/icon-192.png";
    icon.alt = "";
    bar.appendChild(icon);

    var txt = document.createElement("div");
    txt.className = "nx-txt";
    var b = document.createElement("b");
    b.textContent = title;
    var s = document.createElement("span");
    s.textContent = body;
    txt.appendChild(b);
    txt.appendChild(s);
    bar.appendChild(txt);

    if (withButton) {
      var go = document.createElement("button");
      go.className = "nx-go";
      go.type = "button";
      go.textContent = "\u062a\u062b\u0628\u064a\u062a";
      go.addEventListener("click", function () {
        hide(true);
        if (deferred && deferred.prompt) {
          try { deferred.prompt(); } catch (err) { /* the sheet is gone */ }
        }
      });
      bar.appendChild(go);
    }

    var x = document.createElement("button");
    x.className = "nx-x";
    x.type = "button";
    x.setAttribute("aria-label", "\u0625\u063a\u0644\u0627\u0642");
    x.textContent = "\u00d7";
    x.addEventListener("click", function () { hide(true); });
    bar.appendChild(x);

    document.body.appendChild(bar);
    /* the bar sits over the page, so give the page the room it takes */
    document.body.style.paddingBottom = bar.offsetHeight + "px";
    return bar;
  }

  function show(title, body, withButton) {
    if (shown || isStandalone() || alreadyAsked()) return;
    shown = true;
    var el = build(title, body, withButton);
    requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.add("nx-in"); }); });
  }

  function hide(permanent) {
    if (permanent) remember();
    if (!bar) return;
    bar.classList.remove("nx-in");
    document.body.style.paddingBottom = "";
    var el = bar;
    bar = null;
    setTimeout(function () { if (el && el.parentNode) el.parentNode.removeChild(el); }, 400);
  }

  /* the same offer lives in the site menu, so closing the bar never loses it */
  function tap() {
    if (deferred && deferred.prompt) {
      try { deferred.prompt(); return; } catch (err) { /* the sheet is gone */ }
    }
    if (bar) return;
    show("NEXAMED \u0639\u0644\u0649 \u0634\u0627\u0634\u062a\u0643",
         "\u0645\u0646 \u0642\u0627\u0626\u0645\u0629 \u0627\u0644\u0645\u062a\u0635\u0641\u062d: \u0627\u062e\u062a\u0631 \u0625\u0636\u0627\u0641\u0629 \u0625\u0644\u0649 \u0627\u0644\u0634\u0627\u0634\u0629 \u0627\u0644\u0631\u0626\u064a\u0633\u064a\u0629.",
         false);
  }

  function menuEntry() {
    if (isStandalone()) return;
    var list = document.querySelector(".nav-menu--sections .nav-menu-list");
    if (!list || list.querySelector(".nx-menu-install")) return;
    var style = document.getElementById("nx-install-style");
    if (!style) {
      style = document.createElement("style");
      style.id = "nx-install-style";
      style.textContent = CSS;
      document.head.appendChild(style);
    }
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
    setTimeout(function () {
      show("NEXAMED \u0639\u0644\u0649 \u0634\u0627\u0634\u062a\u0643",
           "\u0627\u0641\u062a\u062d \u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u0648\u0627\u0644\u0643\u062a\u0628 \u0645\u0646 \u063a\u064a\u0631 \u0645\u062a\u0635\u0641\u062d\u060c \u0648\u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u062a\u0634\u062a\u063a\u0644 \u0628\u062f\u0648\u0646 \u0646\u062a \u0628\u0639\u062f \u0623\u0648\u0644 \u0645\u0631\u0629.",
           true);
    }, 2200);
  });

  window.addEventListener("appinstalled", function () { hide(true); });

  /* iOS Safari: no install event, so explain the Share sheet, once */
  (function () {
    var ua = navigator.userAgent || "";
    var iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/.test(ua);
    if (!iOS || !safari) return;
    setTimeout(function () {
      show("NEXAMED \u0639\u0644\u0649 \u0634\u0627\u0634\u062a\u0643",
           "\u0627\u0636\u063a\u0637 \u0632\u0631 \u0627\u0644\u0645\u0634\u0627\u0631\u0643\u0629 \u0641\u064a \u0633\u0641\u0644 \u0627\u0644\u0634\u0627\u0634\u0629 \u2197 \u062b\u0645 \u00ab\u0625\u0636\u0627\u0641\u0629 \u0625\u0644\u0649 \u0627\u0644\u0634\u0627\u0634\u0629 \u0627\u0644\u0631\u0626\u064a\u0633\u064a\u0629\u00bb.",
           false);
    }, 3500);
  })();
})();
