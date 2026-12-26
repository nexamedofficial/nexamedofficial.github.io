/* NEXAMED — "عندك اقتراح أو محتاج حاجة".
   One small button on every page, a short form, and the note lands in the
   owner's Telegram DM through the bot worker. The page fills in where the
   student is; they type the message and nothing else is required. */
(function () {
  "use strict";

  var ENDPOINT = "https://nexamed-bot.nexamed.workers.dev/suggest";
  var LIMIT = 1000;
  var opened = false;
  var busy = false;

  var CSS = ""
    + ".nx-sg-btn{position:fixed;left:14px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:2147482000;"
    + "display:inline-flex;align-items:center;gap:8px;border:1px solid rgba(201,162,39,.55);background:#0b1f2b;color:#f0fbf9;"
    + "border-radius:999px;padding:10px 15px;font:600 13px/1 system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;"
    + "cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.28);direction:rtl}"
    + ".nx-sg-btn:hover{border-color:#efb64a;color:#efb64a}"
    + ".nx-sg-btn span.nx-sg-ico{font-size:15px;line-height:1}"
    + ".nx-sg-wrap{position:fixed;inset:0;z-index:2147483001;display:grid;place-items:center;padding:16px;"
    + "background:rgba(6,19,29,.66);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}"
    + ".nx-sg-card{width:100%;max-width:27rem;max-height:92vh;overflow:auto;background:#0b1f2b;color:#f0fbf9;"
    + "border:1px solid rgba(201,162,39,.35);border-radius:16px;padding:18px 18px 16px;direction:rtl;text-align:right;"
    + "font:14px/1.55 system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;box-shadow:0 18px 50px rgba(0,0,0,.45)}"
    + ".nx-sg-card h2{margin:0 0 4px;font-size:1.05rem;line-height:1.35}"
    + ".nx-sg-card p.nx-sg-sub{margin:0 0 14px;color:#9db4bb;font-size:12.5px}"
    + ".nx-sg-field{margin:0 0 12px}"
    + ".nx-sg-field label{display:block;font-size:12.5px;color:#9db4bb;margin-bottom:5px}"
    + ".nx-sg-field input,.nx-sg-field textarea,.nx-sg-field .nx-sg-where{width:100%;box-sizing:border-box;border-radius:10px;"
    + "border:1px solid rgba(157,180,187,.32);background:#081824;color:#f0fbf9;padding:10px 12px;"
    + "font:inherit;font-size:13.5px;outline:none}"
    + ".nx-sg-field textarea{min-height:120px;resize:vertical;line-height:1.5}"
    + ".nx-sg-field input:focus,.nx-sg-field textarea:focus{border-color:#efb64a}"
    + ".nx-sg-where{color:#9db4bb;background:#0a1c27}"
    + ".nx-sg-count{margin:4px 0 0;font-size:11.5px;color:#9db4bb;text-align:left;direction:ltr;unicode-bidi:isolate}"
    + ".nx-sg-actions{display:flex;gap:8px;margin-top:14px}"
    + ".nx-sg-actions button{flex:1 1 auto;border-radius:10px;padding:11px 14px;font:600 13.5px inherit;cursor:pointer}"
    + ".nx-sg-send{border:0;background:#efb64a;color:#1a1206}"
    + ".nx-sg-send[disabled]{opacity:.55;cursor:default}"
    + ".nx-sg-close{border:1px solid rgba(157,180,187,.35);background:none;color:#f0fbf9}"
    + ".nx-sg-note{margin:10px 0 0;font-size:12.5px;color:#f0a;min-height:1em}"
    + ".nx-sg-done{text-align:center;padding:14px 4px 6px}"
    + ".nx-sg-done b{display:block;font-size:1.15rem;color:#7fd1a5;margin-bottom:6px}"
    + ".nx-sg-done span{color:#9db4bb;font-size:13px}"
    + "@media (max-width:520px){.nx-sg-btn{left:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));padding:9px 13px;font-size:12.5px}}";

  function style() {
    if (document.getElementById("nx-sg-css")) return;
    var s = document.createElement("style");
    s.id = "nx-sg-css";
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  /* where the student is, written from the page itself */
  function whereNow() {
    var crumbs = document.querySelectorAll(".crumbs a, .crumbs span");
    var bits = [];
    for (var i = 0; i < crumbs.length; i++) {
      var t = (crumbs[i].textContent || "").trim();
      if (!t || t === "/" || /^home$/i.test(t)) continue;
      bits.push(t);
    }
    if (bits.length) return bits.join(" · ");
    var h1 = document.querySelector("h1");
    var title = h1 ? (h1.textContent || "").trim() : (document.title || "").replace(/^NEXAMED\s*\|\s*/, "");
    return title || location.pathname;
  }

  function card() {
    var wrap = document.createElement("div");
    wrap.className = "nx-sg-wrap";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-labelledby", "nx-sg-title");
    wrap.innerHTML = '<div class="nx-sg-card">'
      + '<h2 id="nx-sg-title">عندك اقتراح أو محتاج حاجة؟</h2>'
      + '<p class="nx-sg-sub">اكتب اللي محتاجه وهيوصلنا على طول.</p>'
      + '<div class="nx-sg-field"><label for="nx-sg-name">الاسم (اختياري)</label>'
      + '<input id="nx-sg-name" type="text" maxlength="80" autocomplete="name" placeholder="اسمك"></div>'
      + '<div class="nx-sg-field"><label>المكان</label><div class="nx-sg-where" id="nx-sg-where"></div></div>'
      + '<div class="nx-sg-field"><label for="nx-sg-msg">الرسالة</label>'
      + '<textarea id="nx-sg-msg" maxlength="' + LIMIT + '" placeholder="اكتب رسالتك هنا…"></textarea>'
      + '<p class="nx-sg-count" id="nx-sg-count">0 / ' + LIMIT + '</p></div>'
      + '<p class="nx-sg-note" id="nx-sg-note" role="status" aria-live="polite"></p>'
      + '<div class="nx-sg-actions"><button type="button" class="nx-sg-send" id="nx-sg-send" disabled>إرسال</button>'
      + '<button type="button" class="nx-sg-close" id="nx-sg-close">إلغاء</button></div>'
      + '</div>';
    return wrap;
  }

  function open() {
    if (opened) return;
    opened = true;
    style();
    var wrap = card();
    document.body.appendChild(wrap);
    var where = whereNow();
    wrap.querySelector("#nx-sg-where").textContent = where;
    var msg = wrap.querySelector("#nx-sg-msg");
    var send = wrap.querySelector("#nx-sg-send");
    var note = wrap.querySelector("#nx-sg-note");
    var count = wrap.querySelector("#nx-sg-count");
    var close = function () {
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      opened = false;
    };
    wrap.querySelector("#nx-sg-close").addEventListener("click", close);
    wrap.addEventListener("click", function (e) { if (e.target === wrap) close(); });
    msg.addEventListener("input", function () {
      count.textContent = msg.value.length + " / " + LIMIT;
      send.disabled = msg.value.trim().length < 2 || busy;
    });
    msg.focus();
    send.addEventListener("click", function () {
      var text = msg.value.trim();
      if (text.length < 2 || busy) return;
      busy = true;
      send.disabled = true;
      send.textContent = "بيتبعت…";
      note.textContent = "";
      fetch(ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: (wrap.querySelector("#nx-sg-name").value || "").trim(),
          where: where,
          page: location.href,
          message: text
        })
      }).then(function (res) {
        return res.json().catch(function () { return { ok: false, error: "net" }; }).then(function (data) {
          return { status: res.status, data: data };
        });
      }).then(function (r) {
        busy = false;
        if (r.data && r.data.ok) {
          wrap.querySelector(".nx-sg-card").innerHTML = '<div class="nx-sg-done"><b>تم الإرسال</b>'
            + '<span>وصلتنا رسالتك، وشكرًا إنك قلتلنا.</span></div>'
            + '<div class="nx-sg-actions"><button type="button" class="nx-sg-close" id="nx-sg-ok">تمام</button></div>';
          wrap.querySelector("#nx-sg-ok").addEventListener("click", close);
          return;
        }
        send.disabled = false;
        send.textContent = "إرسال";
        note.textContent = (r.status === 429)
          ? "استنى دقيقة وحاول تاني."
          : (r.data && r.data.error === "long" ? "الرسالة أطول من ١٠٠٠ حرف." : "ما اتبعتتش. جرّب تاني.");
      }).catch(function () {
        busy = false;
        send.disabled = false;
        send.textContent = "إرسال";
        note.textContent = "ما اتبعتتش. اتأكد من النت وجرّب تاني.";
      });
    });
  }

  function button() {
    if (document.querySelector(".nx-sg-btn")) return;
    style();
    var b = document.createElement("button");
    b.type = "button";
    b.className = "nx-sg-btn";
    b.setAttribute("aria-label", "عندك اقتراح أو محتاج حاجة");
    b.innerHTML = '<span class="nx-sg-ico" aria-hidden="true">\u2709</span><span>اقتراح أو طلب</span>';
    b.addEventListener("click", open);
    document.body.appendChild(b);
    /* keep clear of the install bar while it is on screen */
    var lift = function () {
      var inst = document.querySelector(".nx-inst");
      var h = inst ? inst.offsetHeight : 0;
      b.style.bottom = h ? "calc(" + (h + 12) + "px + env(safe-area-inset-bottom,0px))" : "";
    };
    lift();
    setInterval(lift, 1500);
  }

  /* the same offer in the site menu */
  function menuEntry() {
    var list = document.querySelector(".nav-menu--sections .nav-menu-list");
    if (!list || list.querySelector(".nx-sg-menu")) return;
    var b = document.createElement("button");
    b.type = "button";
    b.className = "nx-menu-install nx-sg-menu";
    b.textContent = "عندك اقتراح أو محتاج حاجة";
    b.addEventListener("click", function () {
      var panel = document.getElementById("site-menu");
      if (panel) panel.hidden = true;
      document.body.classList.remove("nav-open");
      open();
    });
    list.appendChild(b);
  }

  function start() {
    if (!document.body) return;
    button();
    var tries = 0;
    var wait = setInterval(function () {
      tries += 1;
      menuEntry();
      if (tries > 40 || document.querySelector(".nx-sg-menu")) clearInterval(wait);
    }, 250);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
