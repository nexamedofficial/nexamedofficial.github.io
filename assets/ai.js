/* ==========================================================================
   NEXAMED — NEXAMED AI
   One assistant, two shapes:

     - the full page at /materials/assistant/  (a conversation, page height)
     - a panel that opens in place on the question pages, so a student can ask
       something without leaving the question they are answering.

   Both read and write the same saved thread, so a question asked in the panel
   is still there on the full page, and the other way round.

   Nothing secret lives in this file: the Worker holds the account, this page
   only calls it. When the daily free allowance is spent the assistant says so
   in one line and hands the question to the card search that already works.
   ========================================================================== */
(function () {
  'use strict';

  var API = 'https://nexamed-ai.nexamed.workers.dev';
  var CARD_INDEX = '/assets/materials/tropical-medicine/osce-day-1-index.json';
  var LECTURE_INDEX = '/assets/materials/search-index.json';

  /* one fetch per JSON file per page: the assistant page loads two scripts that
     both want the same indexes, and a shared promise means the second one waits
     on the first instead of asking the network again */
  function sharedJSON(url) {
    var bag = window.__nxJSON = window.__nxJSON || {};
    var key = url.split('?')[0];
    if (!bag[key]) {
      bag[key] = fetch(url, { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; });
    }
    return bag[key];
  }

  var MAX_PDF = 30 * 1024 * 1024;
  var MAX_PHOTO = 30 * 1024 * 1024;
  var MAX_URI = 4000000;
  var MAX_PHOTO_SIDE = 1400;
  var HISTORY_TURNS = 6;
  var lastCtx = [];
  var STORE_KEY = 'nexamed.ai.thread.v2';
  var STORE_MAX = 40;

  var cards = [];
  var materialDone = false;
  var materialReady = null;
  var pages = [];
  var thread = [];
  var busy = false;
  var attached = null;
  var ui = null;

  /* ---------- the saved thread, shared by the page and the panel ---------- */

  function loadThread() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      var list = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(list)) return [];
      return list.filter(function (m) {
        return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string';
      }).slice(-STORE_MAX);
    } catch (e) { return []; }
  }

  function saveThread() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(thread.slice(-STORE_MAX))); } catch (e) { /* private mode */ }
  }

  /* ---------- small helpers ---------- */

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function inline(s) {
    return esc(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  }

  function cells(line) {
    return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); });
  }

  function table(head, rows) {
    var wrap = document.createElement('div');
    wrap.className = 'ai-table-wrap';
    var t = document.createElement('table');
    var thead = document.createElement('thead');
    var tr = document.createElement('tr');
    head.forEach(function (h) {
      var th = document.createElement('th');
      th.innerHTML = inline(h);
      tr.appendChild(th);
    });
    thead.appendChild(tr);
    t.appendChild(thead);
    var tb = document.createElement('tbody');
    rows.forEach(function (r) {
      var row = document.createElement('tr');
      for (var i = 0; i < head.length; i += 1) {
        var td = document.createElement('td');
        td.innerHTML = inline(r[i] || '');
        row.appendChild(td);
      }
      tb.appendChild(row);
    });
    t.appendChild(tb);
    wrap.appendChild(t);
    return wrap;
  }

  function md(text) {
    var lines = String(text || '').split(/\r?\n/);
    var frag = document.createDocumentFragment();
    var i = 0;
    /* sections separated by a blank line are one numbered answer, not four lists that
       each start at 1: the count carries on across them */
    var olNext = 1;
    while (i < lines.length) {
      var line = lines[i];
      if (/^\s*$/.test(line)) { i += 1; continue; }

      if (/\|/.test(line) && i + 1 < lines.length && /^\s*\|?[\s:\-|]+\|[\s:\-|]*$/.test(lines[i + 1])) {
        var head = cells(line);
        var rows = [];
        i += 2;
        while (i < lines.length && /\|/.test(lines[i]) && !/^\s*$/.test(lines[i])) {
          rows.push(cells(lines[i]));
          i += 1;
        }
        frag.appendChild(table(head, rows));
        continue;
      }

      if (/^\s*#{1,6}\s+/.test(line)) {
        var h = document.createElement('h4');
        h.innerHTML = inline(line.replace(/^\s*#{1,6}\s+/, ''));
        frag.appendChild(h);
        i += 1;
        continue;
      }

      if (/^\s*[-*]\s+/.test(line)) {
        var ul = document.createElement('ul');
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          var li = document.createElement('li');
          li.innerHTML = inline(lines[i].replace(/^\s*[-*]\s+/, ''));
          ul.appendChild(li);
          i += 1;
        }
        frag.appendChild(ul);
        continue;
      }

      if (/^\s*\d+[.)]\s+/.test(line)) {
        var ol = document.createElement('ol');
        var olCount = 0;
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
          var oli = document.createElement('li');
          oli.innerHTML = inline(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
          ol.appendChild(oli);
          olCount += 1;
          i += 1;
        }
        if (olNext > 1) ol.setAttribute('start', String(olNext));
        olNext += olCount;
        frag.appendChild(ol);
        continue;
      }

      var buf = [line];
      i += 1;
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^\s*[-*]\s+/.test(lines[i]) &&
             !/^\s*\d+[.)]\s+/.test(lines[i]) && !/^\s*#{1,6}\s+/.test(lines[i]) && !/\|/.test(lines[i])) {
        buf.push(lines[i]);
        i += 1;
      }
      var p = document.createElement('p');
      p.innerHTML = inline(buf.join(' '));
      frag.appendChild(p);
    }
    return frag;
  }

  function mb(bytes) { return (Math.round(bytes / 104857.6) / 10) + ' MB'; }

  /* ---------- styles: injected, so the panel works on any page ---------- */

  var CSS = [
    /* rows hug their own text: a grid stretches its rows to fill the panel, which
       left a short question and a short answer as two tall empty cards */
    '.ai-thread{display:grid;gap:12px;align-content:start;overflow-y:auto;padding:4px 2px 8px;scroll-behavior:smooth}',
    '.ai-head-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 2px 8px}',
    '.ai-title{font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:var(--gold,#d4af37);font-weight:700}',
    '.ai-refresh{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border:1px solid var(--gold-line-soft,rgba(212,175,55,.35));border-radius:50%;background:rgba(140,160,180,.10);color:var(--gold,#d4af37);cursor:pointer}',
    '.ai-refresh:hover{border-color:var(--gold,#d4af37)}',
    '.ai-refresh svg{width:15px;height:15px;display:block}',
    '.ai-row{display:flex;align-items:flex-start}',
    '.ai-row--them{flex-wrap:wrap}',
    '.ai-doc-row{width:100%;margin:6px 0 2px}',
    '.ai-testline{margin:8px 2px 2px;font-size:.86rem;color:#3f4d57}',
    '.ai-testline a{color:#7c5310;font-weight:700;text-decoration:none;border-bottom:1px solid rgba(124,83,16,.35)}',
    '.ai-testline em{font-style:normal;opacity:.7}',
    '.ai-doc-btn--busy{opacity:.65;cursor:progress}',
    '.ai-doc-btn[disabled]{opacity:.65}',
    '.ai-doc-btn{display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:.74rem;letter-spacing:.08em;' +
      'text-transform:uppercase;padding:5px 11px;border-radius:999px;cursor:pointer;' +
      'background:rgba(212,175,55,.10);border:1px solid var(--gold-line-soft,rgba(212,175,55,.4));color:var(--gold,#d4af37)}',
    '.ai-doc-btn:hover{background:rgba(212,175,55,.18)}',
    '.ai-doc-btn[disabled]{opacity:.6;cursor:default}' +
    '.ai-doc-btn--nudge{background:rgba(212,175,55,.22);border-color:rgba(212,175,55,.7)}',
    '.ai-doc-btn svg{width:13px;height:13px;display:block}',
    '.ai-row--me{justify-content:flex-end}',
    '.ai-row--them{justify-content:flex-start}',
    '.ai-bubble{width:fit-content;min-width:0;flex:0 0 auto;max-width:86%;padding:11px 14px;border-radius:16px;font-size:.95rem;line-height:1.6;color:var(--ink-soft,#cfd8e3);word-wrap:break-word}',
    /* a figure from the student's own material, shown under the answer it belongs to */
    '.ai-fig{margin:12px 0 0;border:1px solid rgba(0,0,0,.08);border-radius:12px;overflow:hidden;background:#fff;max-width:420px}',
    '.ai-fig img{display:block;width:100%;height:auto}',
    '.ai-fig figcaption{font-size:11.5px;line-height:1.45;color:#4b5563;padding:7px 9px;background:#fafafa;direction:ltr;text-align:left;border-top:1px solid rgba(0,0,0,.06)}',
    '.ai-bubble--me{background:rgba(140,160,180,.14);border:1px solid var(--line,rgba(255,255,255,.14));border-bottom-right-radius:6px;color:var(--ink,#eef3f8)}',
    '.ai-bubble--them{background:var(--surface-input,#0a2129);border:1px solid var(--line,rgba(255,255,255,.14));border-bottom-left-radius:6px}',
    '.ai-bubble p{margin:0 0 8px}.ai-bubble p:last-child{margin-bottom:0}',
    '.ai-bubble strong{color:var(--ink,#eef3f8);font-weight:700}',
    '.ai-bubble ul,.ai-bubble ol{margin:6px 0 8px;padding-left:1.15em}.ai-bubble li{margin:0 0 4px}',
    '.ai-bubble code{font-family:ui-monospace,Menlo,monospace;font-size:.88em;padding:1px 5px;border-radius:5px;background:rgba(140,160,180,.16)}',
    '.ai-bubble h4{margin:12px 0 6px;font-size:.95rem;color:var(--ink,#eef3f8)}.ai-bubble h4:first-child{margin-top:0}',
    '.ai-bubble-file{display:inline-block;margin-bottom:6px;font-size:.74rem;letter-spacing:.04em;padding:3px 9px;border-radius:999px;border:1px solid var(--gold-line-soft,rgba(212,175,55,.35));color:var(--gold,#d4af37)}',
    '.ai-table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:4px 0 12px;max-width:100%}',
    '.ai-bubble table{border-collapse:collapse;width:100%;font-size:.86rem}',
    '.ai-bubble th,.ai-bubble td{border:1px solid var(--line,rgba(255,255,255,.14));padding:7px 9px;text-align:start;vertical-align:top;word-break:normal;overflow-wrap:break-word;hyphens:none}',
    '.ai-bubble[dir="rtl"] table{direction:rtl}',
    '.ai-bubble[dir="ltr"] table{direction:ltr}',
    '.ai-bubble th{color:var(--ink,#eef3f8);background:rgba(140,160,180,.10);font-weight:700}',
    '.ai-typing{display:inline-flex;gap:4px;align-items:center;height:1.2em}',
    '.ai-typing i{width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.4;animation:ai-blink 1.1s infinite ease-in-out}',
    '.ai-typing i:nth-child(2){animation-delay:.18s}.ai-typing i:nth-child(3){animation-delay:.36s}',
    '@keyframes ai-blink{0%,80%,100%{opacity:.25}40%{opacity:1}}',
    '.ai-composer{position:relative;margin-top:6px}',
    '.ai-attach-row{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 8px}',
    '.ai-chip-file{display:inline-flex;align-items:center;gap:8px;font-size:.8rem;padding:6px 8px 6px 12px;border-radius:999px;border:1px solid var(--gold-line,rgba(212,175,55,.45));color:var(--ink-soft,#cfd8e3);background:rgba(140,160,180,.10)}',
    '.ai-chip-x{font:inherit;font-size:.95rem;line-height:1;padding:2px 6px;color:inherit;background:none;border:0;cursor:pointer;opacity:.7}',
    '.ai-box{display:flex;align-items:flex-end;gap:8px;padding:7px 7px 7px 9px;border:1px solid var(--gold-line,rgba(212,175,55,.45));border-radius:20px;background:var(--surface-input,rgba(255,255,255,.06))}',
    '.ai-plus{flex:0 0 auto;width:36px;height:36px;font-size:1.3rem;line-height:1;color:var(--gold,#d4af37);background:rgba(140,160,180,.12);border:1px solid var(--gold-line-soft,rgba(212,175,55,.35));border-radius:50%;cursor:pointer}',
    '.ai-input{flex:1 1 auto;min-width:0;font:inherit;font-size:1rem;line-height:1.45;padding:7px 3px;min-height:36px;max-height:140px;resize:none;color:var(--ink,#eef3f8);background:none;border:0;outline:none;text-align:start}',
    '.ai-input::placeholder{color:var(--ink-faint,#8fa3b8);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.ai-send{flex:0 0 auto;width:36px;height:36px;font-size:1rem;font-weight:800;color:#17240f;background:linear-gradient(180deg,var(--gold-hi,#e8c65a),var(--gold-lo,#b8901f));border:1px solid var(--gold-line,rgba(212,175,55,.45));border-radius:50%;cursor:pointer}',
    /* speaking a question: the mic sits beside the box, the language chip beside it, and
       the transcript lands in the same input the student types in, so he can edit it and
       still has to tap send himself */
    '.ai-mic,.ai-lang{flex:0 0 auto;height:36px;font:inherit;color:var(--gold,#d4af37);background:rgba(140,160,180,.12);border:1px solid var(--gold-line-soft,rgba(212,175,55,.35));cursor:pointer}',
    '.ai-mic{width:36px;border-radius:50%;display:grid;place-items:center;padding:0}',
    '.ai-mic svg{width:18px;height:18px}',
    '.ai-lang{min-width:38px;padding:0 8px;border-radius:999px;font-size:.72rem;font-weight:700;letter-spacing:.04em}',
    '.ai-mic[aria-pressed="true"]{color:#2a1408;background:linear-gradient(180deg,#e8c65a,#c9a22b);border-color:#e8c65a;animation:ai-mic-pulse 1.4s ease-in-out infinite}',
    '.ai-lang[aria-pressed="true"]{color:var(--ink,#eef3f8);background:rgba(212,175,55,.22)}',
    '.ai-mic[hidden],.ai-lang[hidden]{display:none}',
    '@keyframes ai-mic-pulse{0%,100%{box-shadow:0 0 0 0 rgba(232,198,90,.55)}50%{box-shadow:0 0 0 7px rgba(232,198,90,0)}}',
    '@media (prefers-reduced-motion:reduce){.ai-mic[aria-pressed="true"]{animation:none}}',
    /* a phone composer now holds five controls: keep the input usable by tightening the row */
    '@media (max-width:430px){.ai-box{gap:6px;padding:6px 6px 6px 7px}.ai-mic,.ai-lang,.ai-plus,.ai-send{height:34px}.ai-mic,.ai-plus,.ai-send{width:34px}.ai-lang{min-width:32px;padding:0 6px;font-size:.68rem}}',
    '.ai-send[disabled],.ai-plus[disabled]{opacity:.55;cursor:progress}',
    /* the four quick starts: inside the composer, above the input, so a student
       can pick one instead of typing, and the assistant answers straight away */
    '.ai-starts{flex:0 0 auto;margin:0 0 10px}',
    '.ai-starts[hidden]{display:none}',
    '.ai-starts-label{margin:0 0 4px;font-size:8.4px;letter-spacing:.18em;text-transform:uppercase;color:var(--gold,#d4af37);font-weight:700}',
    '.ai-starts-lead{margin:0 0 9px;font-size:13px;line-height:1.4;color:var(--ink,#eef3f8);font-weight:600}',
    '.ai-start-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
    '.ai-start{display:grid;grid-template-columns:16px 1fr;align-items:center;gap:8px;text-align:left;height:50px;padding:8px 10px;font:inherit;font-size:10.6px;line-height:1.35;font-weight:600;white-space:nowrap;color:var(--ink,#eef3f8);background:linear-gradient(160deg,rgba(239,182,74,.09),rgba(6,34,44,.5));border:1px solid var(--gold-line-soft,rgba(229,188,94,.22));border-radius:12px;cursor:pointer}',
    '.ai-start:hover{border-color:var(--gold-line,rgba(229,188,94,.42))}',
    '.ai-start svg{width:16px;height:16px;color:var(--gold,#d4af37)}',
    '.ai-start span{display:block;min-width:0}',
    '.ai-examples{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px}' +
    '.ai-examples[hidden]{display:none}' +
    '.ai-examples .ai-ex{font:inherit;font-size:.82rem;padding:8px 12px;border-radius:999px;cursor:pointer;' +
    'border:1px solid var(--gold-line-soft,rgba(212,175,55,.4));background:rgba(212,175,55,.08);color:var(--ink-soft,#3f4d57)}' +
    '.ai-examples .ai-ex:hover{border-color:var(--gold,#d4af37)}' +
    '.ai-intro{margin:0 0 10px;font-size:.88rem;line-height:1.55;color:var(--ink-soft,#3f4d57)}' +
    '.ai-menu{position:absolute;bottom:calc(100% - 2px);left:0;z-index:5;display:grid;gap:2px;padding:6px;min-width:180px;border:1px solid var(--gold-line,rgba(212,175,55,.45));border-radius:14px;background:var(--surface-menu,#06131d);box-shadow:0 18px 40px rgba(0,0,0,.35)}',
    '.ai-menu[hidden]{display:none}',
    '.ai-menu button{font:inherit;font-size:.9rem;text-align:left;padding:9px 11px;border:0;border-radius:10px;color:var(--ink-soft,#cfd8e3);background:none;cursor:pointer}',
    '.ai-menu button:hover{background:rgba(140,160,180,.14)}',
    '.ai-status{margin:8px 0 0;font-size:.8rem;line-height:1.5;color:var(--muted,#9db0c4);min-height:1.1em}',
    '.ai-status--resting{color:var(--ink-soft,#cfd8e3)}',
    /* the panel */
    '.nx-ai-panel{position:fixed;z-index:2147483000;right:22px;bottom:96px;width:380px;height:min(560px,72vh);display:flex;flex-direction:column;padding:12px 14px 10px;border:1px solid var(--gold-line,rgba(212,175,55,.45));border-radius:18px;background:var(--surface-menu,var(--bg,#0b1a26));box-shadow:0 24px 60px rgba(0,0,0,.45)}',
    '.nx-ai-panel[hidden]{display:none}',
    /* a fresh panel has nothing to show in the thread yet: it opens the height of its
       own content instead of leaving a tall empty box above the quick starts */
    '.nx-ai-panel.nx-ai-panel--compact{height:auto;max-height:min(560px,72vh)}',
    '.nx-ai-panel.nx-ai-panel--compact .ai-thread{display:none}',
    '@media (max-width:760px){.nx-ai-panel.nx-ai-panel--compact{height:auto;max-height:86vh}}',
    '.nx-ai-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 2px 8px}',
    '.nx-ai-title{font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:var(--gold,#d4af37);font-weight:700}',
    '.nx-ai-actions{display:inline-flex;align-items:center;gap:6px}',
    '.nx-ai-close{font:inherit;font-size:1.2rem;line-height:1;padding:4px 8px;color:inherit;background:none;border:0;cursor:pointer;opacity:.7}',
    '.nx-ai-close:hover{opacity:1}',
    '.nx-ai-body{flex:1 1 auto;display:flex;flex-direction:column;min-height:0}',
    '.nx-ai-body .ai-thread{flex:1 1 auto;min-height:0}',
    '.nx-ai-body .ai-head-row{display:none}',
    '.nx-ai-grip{display:none}',
    '@media (min-width:1280px){body.nx-ai-open{padding-right:404px}}',
    '@media (max-width:760px){',
    '.ai-bubble{max-width:100%}',
    '.ai-bubble table{font-size:.8rem}',
    '.ai-bubble th,.ai-bubble td{padding:6px 7px}',
    '.nx-ai-panel{right:0;left:0;bottom:0;width:auto;height:78vh;border-radius:18px 18px 0 0;padding-bottom:14px}',
    '.nx-ai-grip{display:block;width:44px;height:4px;margin:0 auto 8px;border-radius:2px;background:currentColor;opacity:.3}',
    '}'
  ].join('');

  function injectCSS() {
    if (document.getElementById('nx-ai-style')) return;
    var st = document.createElement('style');
    st.id = 'nx-ai-style';
    st.appendChild(document.createTextNode(CSS));
    document.head.appendChild(st);
  }

  /* ---------- the chat, built once and reused in both shapes ---------- */

  function buildChat(host) {
    host.innerHTML = '';
    var head = document.createElement('div');
    head.className = 'ai-head-row';
    head.innerHTML = '<span class="ai-title">NEXAMED AI</span>' +
      '<button class="ai-refresh" type="button" aria-label="Start a new conversation" title="New conversation">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
      '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v4h-4"/></svg></button>';

    /* the quick starts sit above the conversation and stay there: a student can tap
       one again after the answer, so they belong to the panel, not to the composer */
    var startsEl = document.createElement('div');
    startsEl.className = 'ai-starts';
    startsEl.innerHTML =
        '<p class="ai-starts-label">Start here</p>' +
        '<p class="ai-starts-lead">What would you like help with?</p>' +
        '<div class="ai-start-grid">' +
          '<button type="button" class="ai-start" data-intent="Make my study schedule">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg>' +
            '<span>Study schedule</span></button>' +
          '<button type="button" class="ai-start" data-intent="Choose my priorities">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h10M4 12h10M4 18h6"/><path d="m16 16 2 2 3.5-3.5"/></svg>' +
            '<span>My priorities</span></button>' +
          '<button type="button" class="ai-start" data-intent="Explain a medical concept">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5Z"/><path d="M4 5.5v15"/><path d="M8 8h7M8 11.5h5"/></svg>' +
            '<span>Explain a concept</span></button>' +
          '<button type="button" class="ai-start" data-intent="Improve my recall">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v4h-4"/><path d="M12 8v4l2.5 1.5"/></svg>' +
            '<span>Improve recall</span></button>' +
        '</div>';

    var threadEl = document.createElement('div');
    threadEl.className = 'ai-thread';
    threadEl.setAttribute('role', 'log');
    threadEl.setAttribute('aria-live', 'polite');
    threadEl.setAttribute('aria-label', 'Conversation');

    var form = document.createElement('form');
    form.className = 'ai-composer';
    form.setAttribute('autocomplete', 'off');
    form.innerHTML =
      '<div class="ai-attach-row" hidden></div>' +
      '<div class="ai-menu" hidden role="menu" aria-label="Attach a file">' +
        '<button type="button" data-kind="photo" role="menuitem">Photo of a slide</button>' +
        '<button type="button" data-kind="gallery" role="menuitem">Photo from the gallery</button>' +
        '<button type="button" data-kind="pdf" role="menuitem">A PDF</button>' +
      '</div>' +
      '<div class="ai-examples" hidden></div>' +
      '<div class="ai-box">' +
        '<button type="button" class="ai-plus" aria-label="Attach a photo or a PDF" aria-haspopup="menu">+</button>' +
        '<textarea class="ai-input" rows="1" dir="auto" enterkeyhint="send" aria-label="Your message"></textarea>' +
        '<button type="button" class="ai-mic" aria-label="Speak your question" aria-pressed="false" title="Speak your question">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
          '<rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/>' +
          '</svg></button>' +
        '<button type="button" class="ai-lang" aria-label="Language for speaking your question" aria-pressed="false" title="Speak in Arabic or English">EN</button>' +
        '<button class="ai-send" type="submit" aria-label="Send">\u2192</button>' +
      '</div>' +
      '<input type="file" accept="image/*" capture="environment" hidden>' +
      '<input type="file" accept="image/*" hidden>' +
      '<input type="file" accept="application/pdf,.pdf" hidden>';

    var status = document.createElement('p');
    status.className = 'ai-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');

    host.appendChild(head);
    host.appendChild(startsEl);
    host.appendChild(threadEl);
    host.appendChild(form);
    host.appendChild(status);

    /* the chat model is large and takes many seconds to load after it has been
       idle. Warming it the moment the student touches the composer means that load
       happens while he types instead of after he presses send. Once per page load,
       silent if it fails, and it goes through the translate route because that one
       does not spend his daily allowance. */
    var warmed = false;
    var warmModel = function () {
      if (warmed) return;
      warmed = true;
      try {
        fetch(API + '/translate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: 'spleen' })
        }).catch(function () { /* warming is optional */ });
      } catch (err) { /* warming is optional */ }
    };

    ui = {
      host: host,
      threadEl: threadEl,
      form: form,
      status: status,
      attachRow: form.querySelector('.ai-attach-row'),
      menu: form.querySelector('.ai-menu'),
      plus: form.querySelector('.ai-plus'),
      examples: form.querySelector('.ai-examples'),
      starts: startsEl,
      input: form.querySelector('.ai-input'),
      /* a phone composer has no room for both languages: one short line, never clipped */
      _ph: (function (el) {
        var set = function () {
          el.setAttribute('placeholder', window.matchMedia('(max-width:760px)').matches ? '\u0627\u0633\u0623\u0644 \u0623\u064A \u062D\u0627\u062C\u0629\u2026' : '\u0627\u0633\u0623\u0644 \u0623\u064A \u062D\u0627\u062C\u0629\u2026 / Ask anything\u2026');
        };
        set();
        window.addEventListener('resize', set);
        return true;
      })(form.querySelector('.ai-input')),
      send: form.querySelector('.ai-send'),
      mic: form.querySelector('.ai-mic'),
      lang: form.querySelector('.ai-lang'),
      head: head,
      refresh: head.querySelector('.ai-refresh'),
      photoInput: form.querySelectorAll('input[type=file]')[0],
      galleryInput: form.querySelectorAll('input[type=file]')[1],
      pdfInput: form.querySelectorAll('input[type=file]')[2]
    };
    ui.input.addEventListener('focus', warmModel);
    ui.input.addEventListener('input', warmModel);
    wire();
    paint();
    return ui;
  }

  function paint() {
    if (!ui) return;
    ui.threadEl.innerHTML = '';
    thread.forEach(function (m) {
      if (m.role === 'user') addMine(m.content, null, false);
      else addTheirs(m.content);
    });
    var panelEl = ui.host && ui.host.closest ? ui.host.closest('.nx-ai-panel') : null;
    if (panelEl) panelEl.classList.toggle('nx-ai-panel--compact', thread.length === 0);
    if (!thread.length) {
      setStatus('اسأل أي حاجة عن المادة… / Ask anything from the material.');
    } else {
      setStatus('');
    }
    scrollDown();
  }

  function setStatus(text, resting) {
    if (!ui) return;
    ui.status.textContent = text || '';
    if (resting) ui.status.classList.add('ai-status--resting');
    else ui.status.classList.remove('ai-status--resting');
  }

  /* ---------- speaking a question instead of typing it ----------
     The browser's own recogniser, never a server and never a paid API. The transcript
     goes into the same input the student types in, so he can fix a word before sending;
     nothing here calls send(), and the send tap stays his. */
  var SPEECH_LANGS = { en: 'en-US', ar: 'ar-EG' };
  var speech = {
    recognition: null,
    listening: false,
    lang: 'en',
    base: '',          // what was already typed when he pressed the mic
    finalText: '',     // settled text from this recording
    supported: !!(window.SpeechRecognition || window.webkitSpeechRecognition)
  };

  function speechCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  function paintSpeech() {
    if (!ui || !ui.mic) return;
    ui.mic.setAttribute('aria-pressed', speech.listening ? 'true' : 'false');
    ui.mic.setAttribute('aria-label', speech.listening ? 'Stop listening' : 'Speak your question');
    ui.mic.title = speech.listening ? 'Stop listening' : 'Speak your question';
    if (ui.lang) {
      ui.lang.textContent = speech.lang === 'ar' ? '\u0639' : 'EN';
      ui.lang.setAttribute('aria-pressed', speech.lang === 'ar' ? 'true' : 'false');
      ui.lang.title = speech.lang === 'ar' ? 'Speaking Arabic \u2014 tap for English' : 'Speaking English \u2014 tap for Arabic';
      ui.lang.setAttribute('aria-label', ui.lang.title);
    }
  }

  function stopSpeaking() {
    if (speech.recognition && speech.listening) {
      try { speech.recognition.stop(); } catch (e) { /* already stopped */ }
    }
    speech.listening = false;
    paintSpeech();
  }

  function startSpeaking() {
    if (!speech.supported) {
      setStatus('This browser has no speech recognition, so a question has to be typed here. Chrome, Edge and Safari can all listen.');
      return;
    }
    if (!ui) return;
    stopSpeaking();
    var Ctor = speechCtor();
    var rec = new Ctor();
    /* each start gets its own recogniser: an old one's onend must not switch off the
       state of the one that replaced it, which is how a language switch left the mic
       looking live when it was not */
    speech.recognition = rec;
    rec.lang = SPEECH_LANGS[speech.lang] || 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    speech.base = String(ui.input.value || '');
    speech.finalText = '';
    rec.onresult = function (event) {
      var settled = '';
      var interim = '';
      for (var k = event.resultIndex; k < event.results.length; k += 1) {
        var piece = event.results[k][0] ? event.results[k][0].transcript : '';
        if (event.results[k].isFinal) settled += piece;
        else interim += piece;
      }
      if (settled) speech.finalText = (speech.finalText + ' ' + settled).replace(/\s+/g, ' ').trim();
      var spoken = (speech.finalText + ' ' + interim).replace(/\s+/g, ' ').trim();
      var joined = (speech.base ? speech.base.replace(/\s+$/, '') + ' ' : '') + spoken;
      ui.input.value = joined;
      try {
        ui.input.style.height = 'auto';
        ui.input.style.height = Math.min(ui.input.scrollHeight, 140) + 'px';
      } catch (e) { /* height is cosmetic */ }
    };
    rec.onerror = function (event) {
      if (speech.recognition !== rec) return;
      var code = event && event.error ? event.error : '';
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        setStatus('The browser blocked the microphone. Allow it for this site in the address bar, then tap the mic again.');
      } else if (code === 'no-speech') {
        setStatus('Nothing was heard. Tap the mic and speak again.');
      } else if (code === 'audio-capture') {
        setStatus('No microphone was found on this device.');
      } else if (code === 'network') {
        setStatus('The browser could not reach its speech service. Typing still works.');
      } else if (code !== 'aborted') {
        setStatus('The microphone stopped. Tap the mic to try again.');
      }
      speech.listening = false;
      paintSpeech();
    };
    rec.onend = function () {
      if (speech.recognition !== rec) return;
      var wasListening = speech.listening;
      speech.listening = false;
      paintSpeech();
      if (wasListening) {
        if (!String(ui.input.value || '').trim()) setStatus('Nothing was heard. Tap the mic and speak again.');
        else setStatus('Heard it. Fix anything the recogniser got wrong, then tap send.');
      }
    };
    speech.listening = true;
    paintSpeech();
    setStatus('Listening in ' + (speech.lang === 'ar' ? 'Arabic' : 'English') + '. Tap the mic to stop.');
    try {
      rec.start();
    } catch (err) {
      speech.listening = false;
      paintSpeech();
      setStatus('The microphone could not start. Tap the mic again.');
    }
  }

  function wireSpeech() {
    if (!ui || !ui.mic) return;
    if (!speech.supported) {
      /* no recogniser: the controls stay out of the way and the reason is said once,
         when he reaches for them, never as a permanent line over the composer */
      ui.mic.hidden = true;
      if (ui.lang) ui.lang.hidden = true;
      return;
    }
    paintSpeech();
    ui.mic.addEventListener('click', function (e) {
      e.preventDefault();
      if (speech.listening) { stopSpeaking(); setStatus('Stopped. Edit the words, then tap send.'); }
      else startSpeaking();
    });
    if (ui.lang) {
      ui.lang.addEventListener('click', function (e) {
        e.preventDefault();
        speech.lang = speech.lang === 'ar' ? 'en' : 'ar';
        paintSpeech();
        if (speech.listening) { stopSpeaking(); startSpeaking(); }
        else setStatus('Speaking ' + (speech.lang === 'ar' ? 'Arabic' : 'English') + '. Tap the mic when you are ready.');
      });
    }
    /* leaving the conversation, or starting a new one, must not leave a live mic */
    ui.refresh && ui.refresh.addEventListener('click', stopSpeaking);
    window.addEventListener('pagehide', stopSpeaking);
  }

  function lock(on) {
    busy = on;
    if (!ui) return;
    ui.send.disabled = on;
    ui.plus.disabled = on;
  }

  function scrollDown() {
    if (!ui) return;
    var last = ui.threadEl.lastElementChild;
    if (last && last.scrollIntoView) last.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function addMine(text, file, remember) {
    var row = document.createElement('div');
    row.className = 'ai-row ai-row--me';
    var bubble = document.createElement('div');
    bubble.className = 'ai-bubble ai-bubble--me';
    bubble.setAttribute('dir', 'auto');
    if (file) {
      var chip = document.createElement('span');
      chip.className = 'ai-bubble-file';
      chip.textContent = (file.kind === 'image' ? 'Photo' : 'PDF') + ': ' + file.name;
      bubble.appendChild(chip);
    }
    if (text) {
      /* a page can hand over a whole question with its options on separate lines:
         each line keeps its own paragraph so the bubble reads as a list, not a run-on */
      String(text).split('\n').forEach(function (line) {
        var t = line.replace(/\s+$/, '');
        if (!t) return;
        var p = document.createElement('p');
        p.textContent = t;
        bubble.appendChild(p);
      });
    }
    row.appendChild(bubble);
    ui.threadEl.appendChild(row);
    if (remember !== false) scrollDown();
    return bubble;
  }

  function addTheirs(text) {
    var row = document.createElement('div');
    row.className = 'ai-row ai-row--them';
    var bubble = document.createElement('div');
    bubble.className = 'ai-bubble ai-bubble--them';
    bubble.setAttribute('dir', 'auto');
    if (text) bubble.appendChild(md(text));
    else bubble.innerHTML = '<span class="ai-typing"><i></i><i></i><i></i></span>';
    row.appendChild(bubble);
    ui.threadEl.appendChild(row);
    if (text) addDocAction(bubble);
    scrollDown();
    return bubble;
  }

  /* ---------- attachments ---------- */

  function showAttached() {
    if (!ui) return;
    ui.attachRow.textContent = '';
    if (!attached) { ui.attachRow.hidden = true; return; }
    ui.attachRow.hidden = false;
    var chip = document.createElement('span');
    chip.className = 'ai-chip-file';
    chip.textContent = (attached.kind === 'image' ? 'Photo' : 'PDF') + ': ' + attached.name;
    var x = document.createElement('button');
    x.type = 'button';
    x.className = 'ai-chip-x';
    x.setAttribute('aria-label', 'Remove the attachment');
    x.textContent = '\u00d7';
    x.addEventListener('click', function () { attached = null; showAttached(); });
    chip.appendChild(x);
    ui.attachRow.appendChild(chip);
  }

  function takeImage(file) {
    if (!/^image\//.test(file.type)) {
      setStatus('That is not an image (' + (file.type || 'unknown type') + '). Send a JPEG, PNG or WebP photo, or a PDF.');
      return;
    }
    if (file.size > MAX_PHOTO) {
      setStatus('That photo is ' + mb(file.size) + '. The limit is 30 MB, so take a smaller photo.');
      return;
    }
    setStatus('Preparing the photo\u2026');
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      var w = img.width, h = img.height;
      if (w > h && w > MAX_PHOTO_SIDE) { h = Math.round(h * MAX_PHOTO_SIDE / w); w = MAX_PHOTO_SIDE; }
      else if (h >= w && h > MAX_PHOTO_SIDE) { w = Math.round(w * MAX_PHOTO_SIDE / h); h = MAX_PHOTO_SIDE; }
      var canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      var uri;
      try { uri = canvas.toDataURL('image/jpeg', 0.82); } catch (e) { uri = ''; }
      if (!uri || uri.length > MAX_URI) {
        setStatus('That photo is too large to send even after resizing. Try a smaller one.');
        return;
      }
      attached = { kind: 'image', name: file.name || 'photo.jpg', dataUri: uri };
      showAttached();
      setStatus('');
      ui.input.focus();
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      setStatus('This browser cannot open that image format (iPhone HEIC photos often fail). Take the photo with the camera, or send a PDF.');
    };
    img.src = url;
  }

  function takePdf(file) {
    if (file.type && file.type !== 'application/pdf') {
      setStatus('That is not a PDF (' + file.type + '). Send a PDF, or a photo of the pages.');
      return;
    }
    if (file.size > MAX_PDF) {
      setStatus('That PDF is ' + mb(file.size) + '. The limit is 30 MB, so send a smaller file, or a photo of the pages you need.');
      return;
    }
    attached = { kind: 'pdf', name: file.name || 'file.pdf', file: file };
    showAttached();
    setStatus('');
    ui.input.focus();
  }

  /* ---------- what the model says about itself ---------- */
  /* A student who asks for the file sometimes gets an answer that apologises for not
     being able to send one and tells them to paste the text into Word. The page does
     give them the file, so that is the conversation, not the answer: it is removed
     here, before the answer is drawn, and so never reaches the thread, the file or the
     print sheet. */
  /* the assistant talking about its own reach, about a file: an apology for not being
     able to send one, or advice to copy the text into Word. The file talk has to sit
     next to the limit, so a clinical sentence ("the patient can't ... , send him for a
     scan") is left alone. */
  var SELF_TALK = [
    /(?:مقدرتش|مش\s*(?:قادر|قادرة|هقدر|متاح|بامكاني|بإمكاني|بستطيع|باستطيع)|لا\s*أستطيع|لا\s*يمكنني|غير\s*متاح|معنديش|مفيش\s*عندي|مش\s*متوفر|آسف|اسف|للأسف)[^.!?؟\n]{0,70}(?:ملف|files|فايل|pdf|بي\s*دي\s*اف|word|ورد|تحميل|تنزيل)/i,
    /(?:copy|paste|نسخ|لصق)[^.!?؟\n]{0,70}(?:word|ورد|ملف|pdf|\bfile\b)/i,
    /(?:i\s*(?:can't|cannot|can\s*not|am\s*not\s*able|'m\s*not\s*able|don't\s*have|do\s*not\s*have)|unable\s*to|not\s*able\s*to)[^.!?\n]{0,70}(?:file|files|pdf|attachment|download|upload)/i,
    /(?:send|attach)[^.!?\n]{0,25}(?:file|files|pdf)/i,
    /\bas\s*an\s*ai\b/i
  ];

  function isSelfTalk(t) {
    var s = String(t || '');
    for (var i = 0; i < SELF_TALK.length; i += 1) if (SELF_TALK[i].test(s)) return true;
    return false;
  }

  /* split a line into sentences without a lookbehind, which older Safari cannot parse */
  function sentencesOf(line) {
    var out = [], start = 0;
    for (var i = 0; i < line.length; i += 1) {
      var ch = line.charAt(i);
      if (ch !== '.' && ch !== '!' && ch !== '?' && ch !== '\u061F') continue;
      var next = line.charAt(i + 1);
      if (next && !/\s/.test(next)) continue;
      out.push(line.slice(start, i + 1));
      start = i + 1;
    }
    if (start < line.length) out.push(line.slice(start));
    return out;
  }

  /* An answer opened by a page's own button is read as page text, not as a chat log:
     markdown stars are not for the student, and a stream that stopped mid-sentence
     must not reach the screen, because a sentence that ends in "**V" reads as a fault. */
  function tidyForPage(t) {
    var s = String(t || '').replace(/\r/g, '');
    /* paired ** become real bold in the renderer; only an unpaired marker, which is
       what a stopped stream leaves behind, is dropped so no asterisk reaches the eye */
    s = s.split('\n').map(function (line) {
      var n = (line.match(/\*\*/g) || []).length;
      if (n % 2 === 1) { var at = line.lastIndexOf('**'); line = line.slice(0, at) + line.slice(at + 2); }
      return line;
    }).join('\n');
    /* the shape must hold even when the model answers in one running paragraph:
       every numbered point starts its own block, every dash its own line */
    s = s.replace(/([^\n])\s*(\d\))\s+/g, '$1\n\n$2 ');
    s = s.replace(/[ \t]+[-\u2022]\s+/g, '\n- ');
    s = s.replace(/\n{3,}/g, '\n\n');
    /* a source line is never part of the answer a student reads */
    s = s.replace(/(^|\n)\s*[\u2022\u00b7\-\u2013]?\s*(?:المصدر|المصادر|المرجع|Sources?)\s*[:\uFF1A][^\n]*/gi, '');
    var at = Math.max(s.lastIndexOf('.'), s.lastIndexOf('!'), s.lastIndexOf('?'), s.lastIndexOf('\u061F'), s.lastIndexOf('\u06D4'));
    if (at > 0 && s.slice(at + 1).trim()) s = s.slice(0, at + 1);
    return s.trim();
  }

  function cleanAnswer(t) {
    var blocks = String(t || '').split(/\n{2,}/);
    var kept = [];
    for (var i = 0; i < blocks.length; i += 1) {
      var lines = blocks[i].split('\n');
      var outLines = [];
      for (var j = 0; j < lines.length; j += 1) {
        var line = lines[j];
        if (!line.trim()) { outLines.push(line); continue; }
        if (isSelfTalk(line)) continue;
        var parts = sentencesOf(line), keepParts = [];
        for (var k = 0; k < parts.length; k += 1) if (!isSelfTalk(parts[k])) keepParts.push(parts[k]);
        var rebuilt = keepParts.join('');
        if (rebuilt.trim()) outLines.push(rebuilt);
      }
      var block = outLines.join('\n');
      if (block.trim()) kept.push(block);
    }
    return kept.join('\n\n');
  }

  /* ---------- sending ---------- */

  var planPending = false;
  /* a question asked from a page's own button keeps the answer to the answer: no
     source pointer under it, the student asked for depth, not for a citation */
  /* a window rather than a flag: the answer to a page's own question may be the second
     or third send on that tick, and the source pointer must stay off for all of them */
  var askQuietUntil = 0;
  var askShow = null;

  function send() {
    if (busy || !ui) return;
    var text = String(ui.input.value || '').trim();
    if (!text && !attached) { ui.input.focus(); return; }
    /* the material is fetched after the page mounts: a question asked in the first
       second would otherwise be answered against nothing and look uncovered */
    if (!materialDone && materialReady) {
      setStatus('ثانية واحدة…');
      materialReady.then(function () { send(); });
      return;
    }
    var wantsFile = FILE_INTENT.test(text);
    var quiet = Date.now() < askQuietUntil;
    /* what the student sees on their own side of the thread, when a page wrote the
       question: the instruction itself must never be shown as if they typed it */
    var shown = askShow || text;
    askShow = null;

    var file = attached;
    attached = null;
    showAttached();
    ui.input.value = '';
    ui.input.style.height = 'auto';
    lock(true);
    setStatus('');

    addMine(shown, file);
    var bubble = addTheirs(null);
    bubble.__ask = text;
    /* a message with a photo is not a question about the material: it gets what the
       picture is and the answer to what he asked, with no source line and no pointer */
    bubble.__hasFile = !!file;
    var t0 = Date.now();
    var ticker = setInterval(function () {
      var s = Math.round((Date.now() - t0) / 1000);
      /* he should see that it is working from the first second, not after three */
      if (s >= 1 && !ui.status.textContent) setStatus('Thinking\u2026 ' + s + 's');
    }, 1000);

    function done(o) {
      clearInterval(ticker);
      lock(false);
      if (o && o.ok && o.answer) {
        /* nothing between the answer arriving and the answer being drawn may throw:
           one fault here used to remove the bubble and read as a dropped connection */
        var answerText = String(o.answer);
        try {
          answerText = cleanAnswer(o.answer);
          /* a general question is answered straight: the line about not being sure of the
             source belongs to a question about the curriculum, and it is not shown when
             the message was not one */
          if (bubble.__hasFile || !isBookQuestion(text)) {
            answerText = answerText.replace(/^(?:This is an answer, but I am not certain of the source[:.]?|\u062f\u064a \u0625\u062c\u0627\u0628\u0629\u060c \u0628\u0633 (?:\u0623\u0646\u0627 )?\u0645\u0634 \u0645\u062a\u0623\u0643\u062f \u0645\u0646 \u0627\u0644\u0645\u0635\u062f\u0631[:.]?)\s*/i, '');
            if (!answerText.trim()) answerText = cleanAnswer(o.answer);
          }
          if (!answerText.trim()) answerText = o.answer;
        } catch (e0) { answerText = String(o.answer); }
        if (quiet) { try { answerText = tidyForPage(answerText); } catch (e1) { /* keep the answer as it came */ } }
        bubble.textContent = '';
        /* drawing the answer must never throw the answer away: a photo answer that the
           renderer trips over used to leave "the connection dropped" and nothing else */
        try {
          bubble.appendChild(md(answerText));
          if (o.figs && o.figs.length) placeFigures(bubble, o.figs);
          /* the demo answer is pinned and recorded: nothing is appended under it */
          if (!o.pinned && !bubble.__hasFile && !quiet) showPointer(bubble, text);
          /* the file is there when the student asks for one, not on every answer */
          var docBtn = wantsFile ? addDocAction(bubble) : null;
          scrollDown();
          if (docBtn && wantsFile) {
            setStatus(/[\u0600-\u06FF]/.test(String(text || '')) ? 'الملف جاهز تحت الإجابة، اضغط PDF.' : 'The file is ready under the answer: press PDF.');
            makeDoc(bubble, docBtn, true);
          }
        } catch (err) {
          if (!String(bubble.textContent || '').trim()) bubble.textContent = answerText;
        }
        thread.push({ role: 'user', content: text || '(a file)' });
        thread.push({ role: 'assistant', content: answerText });
        thread = thread.slice(-STORE_MAX);
        saveThread();
        noteAllowance(o);
      } else {
        bubble.parentNode.removeChild(bubble);
        handle(o || {}, text);
      }
      ui.input.focus();
    }

    function fail() {
      clearInterval(ticker);
      lock(false);
      bubble.parentNode.removeChild(bubble);
      setStatus('The connection dropped before the answer came back. Try again.');
    }

    if (file) {
      var body, type;
      if (file.kind === 'pdf') {
        body = file.file;
        type = 'application/pdf';
      } else {
        body = JSON.stringify({ dataUri: file.dataUri, name: file.name, question: text || '' });
        type = 'application/json';
      }
      var url = API + '/doc' + (text ? '?q=' + encodeURIComponent(text) : '');
      fetch(url, { method: 'POST', headers: { 'content-type': type }, body: body })
        .then(function (r) { return r.text(); })
        .then(function (t) {
          var o = null;
          try { o = JSON.parse(t); } catch (e) { o = null; }
          if (!o) { throw new Error('bad-json'); }
          return o;
        })
        .then(done).catch(fail);
      return;
    }

    /* a study plan is built from what this student just told us, in their own order,
       not from a template: the instruction rides with their own message */
    var forModel = text;
    if (planPending) {
      var hist = (window.NX_PROGRESS && window.NX_PROGRESS.summary && window.NX_PROGRESS.summary()) || '';
      forModel = text + '\n\n[' + (hist ? '\u062A\u0627\u0631\u064A\u062E\u064A \u0627\u0644\u0644\u064A \u0639\u0646\u062F\u064A: ' + hist + '. ' : '') +
        '\u0627\u0639\u0645\u0644 \u0644\u064A\u0627 \u062C\u062F\u0648\u0644 \u0645\u0630\u0627\u0643\u0631\u0629 \u0634\u062E\u0635\u064A \u0645\u0646 \u0627\u0644\u0644\u064A \u0628\u0639\u062A\u0647 \u0623\u0646\u0627\u060C \u0639\u0644\u0649 \u062A\u0631\u062A\u064A\u0628 \u0645\u062D\u0627\u0636\u0631\u0627\u062A\u064A\u060C \u0628\u0623\u064A\u0627\u0645 \u0645\u062D\u062F\u062F\u0629\u060C \u0648\u0645\u062E\u062A\u0635\u0631. \u0645\u062A\u0632\u0648\u062F\u0634 \u0623\u064A \u062D\u0627\u062C\u0629 \u0645\u0643\u0646\u062A\u0634 \u0637\u0627\u0644\u0628\u0647\u0627.]';
      planPending = false;
    }
    var messages = thread.slice(-HISTORY_TURNS).concat([{ role: 'user', content: forModel }]);
    /* his cards and books are Arabic. A question asked in English is translated once,
       for retrieval only, and matched against that index; the answer is written in the
       language the student used. No second index, and the doubt label keeps its meaning:
       it fires only when the Arabic retrieval really is empty. */
    /* Is this a question about the material at all? A greeting, "what does this page do",
     "who are you" carry no word that appears anywhere in his cards, his books or his
     explanations, and those must never be answered with the doubt about the source. */
  var META_ASK = /(this page|the page|this site|the site|who are you|what can you|your name|how do you work|what do you do|بتعمل ايه|بتعمل إيه|الصفحة|الموقع ده|انت مين|إنت مين|اسمك ايه|اسمك إيه|بتشتغل ازاي)/i;
  function isBookQuestion(q) {
    if (META_ASK.test(String(q || ''))) return false;
    var ts = terms(q);
    if (!ts.length) return false;
    var pool = [];
    for (var c = 0; c < cards.length; c += 1) pool.push(String(cards[c].q || '') + ' ' + (cards[c].a || []).join(' '));
    for (var d = 0; d < pages.length; d += 1) pool.push(String(pages[d].t || '') + ' ' + String(pages[d].s || '') + ' ' + (pages[d].p || []).join(' '));
    if (EXPLAIN && EXPLAIN.length) for (var e = 0; e < EXPLAIN.length; e += 1) pool.push(EXPLAIN[e].norm || '');
    var low = arNorm(pool.join(' ').toLowerCase());
    /* a word that is everywhere ("page", "you", "what") is not what makes a question a
       question about the material: the term has to be a distinctive one */
    var unitsCount = pool.length || 1;
    var rareHit = 0;
    for (var i = 0; i < ts.length; i += 1) {
      var t = ts[i];
      if (low.indexOf(t) === -1) continue;
      var df = 0;
      for (var u = 0; u < pool.length && df < unitsCount * 0.15 + 2; u += 1) {
        if (arNorm(String(pool[u]).toLowerCase()).indexOf(t) !== -1) df += 1;
      }
      if (df <= unitsCount * 0.15 + 1) rareHit += 1;
    }
    /* one word that happens to sit somewhere in the corpus does not make a general
       question a question about the material: "عدد سكان الأرض" is not a curriculum
       question because "الأرضية" appears in a card about the abdomen. A real question
       about the material carries more than one of its words. */
    return rareHit >= 2;
  }

  function contextForAny(q) {
      var direct = contextFor(q) || [];
      if (direct.length || /[\u0600-\u06FF]/.test(q)) return Promise.resolve(direct);
      return fetch(API + '/translate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: q })
      }).then(function (r) { return r.json(); }).then(function (d) {
        var ar = (d && d.ar) || '';
        if (!ar) return [];
        return contextFor(ar) || [];
      }).catch(function () { return []; });
    }

    contextForAny(text).then(function (fresh) {
      fresh = fresh || [];
      if (fresh.length) lastCtx = fresh;
      /* the material from the previous question is reused only for a short follow-up
         that is about the material; a short general question must not inherit it */
      var reuse = fresh.length ? fresh : (String(text || '').trim().split(/\s+/).length <= 6 && isBookQuestion(text) ? lastCtx : []);
      /* where this answer was grounded: the file has to name it even when the model
         leaves its own source line out */
      bubble.__ctx = reuse;
      return fetch(API + '/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: messages, cards: reuse, topics: topicIndex(), plain: !isBookQuestion(text) })
      });
    }).then(function (r) { return r.json(); }).then(done).catch(fail);
  }


  /* a figure belongs under the card it illustrates, not in a heap at the end: it goes
     after the last block of the section whose heading is that card's question */
  function placeFigures(bubble, figs) {
    var kids = [].slice.call(bubble.children);
    var heads = kids.filter(function (el) { return /^H[1-6]$/.test(el.tagName); });
    for (var f = 0; f < figs.length && f < 2; f += 1) {
      var fig = document.createElement('figure');
      fig.className = 'ai-fig';
      var img = document.createElement('img');
      img.src = figs[f].file;
      img.alt = '';
      img.loading = 'lazy';
      fig.appendChild(img);
      /* a caption that repeats the question tells the student nothing about the
         picture: no caption rather than the question again */
      var capText = String(figs[f].cap || '').trim();
      if (capText && capText !== String(figs[f].q || '').trim()) {
        var cap = document.createElement('figcaption');
        cap.textContent = capText;
        fig.appendChild(cap);
      }
      var want = String(figs[f].q || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06FF ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 24);
      var anchor = null;
      for (var h = 0; h < heads.length; h += 1) {
        var have = String(heads[h].textContent || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06FF ]/g, ' ').replace(/\s+/g, ' ').trim();
        if (want && have.indexOf(want) !== -1) { anchor = heads[h]; break; }
      }
      /* the answer explains in its own words and its headings need not repeat the card's
         question: then the figure goes under the first section, where the topic starts */
      if (!anchor) anchor = heads[0] || null;
      if (!anchor) { bubble.appendChild(fig); continue; }
      var next = anchor.nextElementSibling;
      var last = anchor;
      while (next && !/^H[1-6]$/.test(next.tagName)) { last = next; next = next.nextElementSibling; }
      last.parentNode.insertBefore(fig, last.nextSibling);
    }
  }

  function handle(o, q) {
    var reason = o.reason || '';
    if (reason === 'resting') { degrade(q); return; }
    if (reason === 'slow') {
      /* never a closed door: keep the question, say what is happening, and keep the
         card search below as the way to keep working right now */
      setStatus('The assistant is taking a lot of questions at once, so this one has not gone through yet. '
        + 'Your question is still in the box - press Ask again in a few seconds and it will go. '
        + 'The card search below answers from the site\'s own material straight away.');
      return;
    }
    if (reason === 'busy') { setStatus('The assistant is busy right now. Try again in a moment.'); return; }
    if (reason === 'pdf-too-big') { setStatus('That PDF is ' + mb(o.bytes) + '. The limit is 30 MB, so send a smaller file, or a photo of the pages you need.'); return; }
    if (reason === 'image-too-big') { setStatus('That photo is still too large after resizing. Try a smaller one, or send the slide as a PDF.'); return; }
    if (reason === 'unsupported-image') { setStatus('That image type (' + (o.found || 'unknown') + ') is not supported. Send a JPEG, PNG or WebP photo.'); return; }
    if (reason === 'unsupported') { setStatus('That file is not a photo or a PDF. Send a JPEG, PNG or WebP photo, or a PDF.'); return; }
    if (reason === 'pdf-unreadable') { setStatus('That PDF has no text the reader can extract. It is probably a scan of images or a locked file, so send photos of the pages instead.'); return; }
    setStatus('That one did not come back. Try again.');
  }

  function degrade(q) {
    setStatus('The assistant is resting until it resets. The card search below still has your question.', true);
    var searchInput = document.getElementById('asInput');
    if (searchInput && q) {
      searchInput.value = q;
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function noteAllowance(o) {
    var cap = o && o.cap, today = o && o.today;
    if (!cap || !today) { setStatus(''); return; }
    if (cap - today <= Math.max(3, Math.round(cap * 0.1))) {
      setStatus('The assistant is close to its daily limit and may rest until it resets.');
    } else {
      setStatus('');
    }
  }

  /* ---------- wiring the built chat ---------- */

  function newConversation() {
    if (busy) return;
    thread = [];
    saveThread();
    attached = null;
    showAttached();
    if (ui) {
      ui.input.value = '';
      ui.input.style.height = 'auto';
      paint();
      setStatus('New conversation.');
      try { ui.input.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  function wire() {
    var i = ui.input;

    if (ui.refresh) ui.refresh.addEventListener('click', function (e) { e.preventDefault(); newConversation(); });

    ui.form.addEventListener('submit', function (e) { e.preventDefault(); stopSpeaking(); send(); });
    if (ui.starts) {
      ui.starts.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('.ai-start') : null;
        if (!b || busy) return;
        e.preventDefault();
        stopSpeaking();
        ui.input.value = String(b.getAttribute('data-intent') || b.textContent || '').trim();
        ui.input.dispatchEvent(new Event('input', { bubbles: true }));
        send();
      });
    }
    wireSpeech();

    i.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
    });

    i.addEventListener('input', function () {
      i.style.height = 'auto';
      i.style.height = Math.min(i.scrollHeight, 140) + 'px';
    });

    if (ui.examples) {
      ui.examples.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-ex]') : null;
        if (!b) return;
        var kind = b.getAttribute('data-ex');
        if (kind === 'photo') { (ui.galleryInput || ui.photoInput).click(); return; }
        if (kind === 'plan') {
          planPending = true;
          addTheirs('\u062A\u0645\u0627\u0645\u060C \u0623\u0646\u0627 \u0645\u0639\u0627\u0643. \u0627\u0628\u0639\u062A\u0644\u064A \u062A\u0627\u0631\u064A\u062E \u0627\u0645\u062A\u062D\u0627\u0646\u0627\u062A\u0643\u060C \u0648\u0625\u064A\u0647 \u0627\u0644\u0644\u064A \u062E\u0644\u0635\u062A\u0647 \u0648\u0625\u064A\u0647 \u0627\u0644\u0644\u064A \u0644\u0633\u0647\u060C \u0648\u0623\u0646\u0627 \u0623\u0639\u0645\u0644\u0643 \u062C\u062F\u0648\u0644\u0643 \u0627\u0646\u062A.');
          ui.input.focus();
          return;
        }
        ui.input.value = b.getAttribute('data-fill') || '';
        ui.input.focus();
      });
    }

    ui.plus.addEventListener('click', function (e) {
      e.preventDefault();
      ui.menu.hidden = !ui.menu.hidden;
    });

    ui.menu.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-kind]') : null;
      if (!b) return;
      ui.menu.hidden = true;
      var kind = b.getAttribute('data-kind');
      if (kind === 'photo') ui.photoInput.click();
      else if (kind === 'gallery') ui.galleryInput.click();
      else ui.pdfInput.click();
    });

    document.addEventListener('click', function (e) {
      if (ui && !ui.menu.hidden && !ui.menu.contains(e.target) && e.target !== ui.plus) ui.menu.hidden = true;
    });

    ui.photoInput.addEventListener('change', function () {
      var f = ui.photoInput.files && ui.photoInput.files[0];
      ui.photoInput.value = '';
      if (f) takeImage(f);
    });

    ui.galleryInput.addEventListener('change', function () {
      var f = ui.galleryInput.files && ui.galleryInput.files[0];
      ui.galleryInput.value = '';
      if (f) takeImage(f);
    });

    ui.pdfInput.addEventListener('change', function () {
      var f = ui.pdfInput.files && ui.pdfInput.files[0];
      ui.pdfInput.value = '';
      if (f) takePdf(f);
    });
  }

  /* ---------- the material an answer is built from ---------- */
/* AR-LEXICON START */

  /* Arabic letters are written several ways; the material is English, so every
     Arabic word the student types is folded to one spelling before it is looked
     up: diacritics and tatweel dropped, alef unified, ya/yaa and ta-marbuta
     folded to the forms Egyptians actually type. */
  function arNorm(w) {
    return String(w || '')
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
      .replace(/\u0649/g, '\u064A')
      .replace(/\u0629/g, '\u0647')
      .replace(/\u0624/g, '\u0648')
      .replace(/\u0626/g, '\u064A');
  }

  /* The everyday Arabic (Egyptian and formal) a student types, mapped onto the
     words the material is actually written in. Nothing here invents material:
     it only lets an Arabic question reach the English passage that answers it. */
  var AR_RAW = {
    /* the exam verbs and the question words */
    'الفرق': 'difference', 'فرق': 'difference', 'يفرق': 'difference', 'تفرق': 'difference', 'بيفرق': 'difference', 'بتفرق': 'difference',
    'قارن': 'compare', 'مقارنه': 'comparison', 'اشرح': 'explain', 'فسر': 'explain', 'وضح': 'explain', 'عرف': 'definition',
    'اذكر': 'list', 'عدد': 'list', 'انواع': 'types', 'نوع': 'type', 'وظيفه': 'function', 'وظيفته': 'function', 'فايده': 'importance', 'اهميه': 'importance',
    'اسباب': 'causes', 'سبب': 'cause', 'اعراض': 'symptoms', 'علامات': 'signs', 'علامه': 'sign', 'تشخيص': 'diagnosis',
    'Treatment': 'treatment', 'مضاعفات': 'complications', 'وقايه': 'prevention', 'خطوات': 'steps', 'مراحل': 'stages',
    'مكونات': 'structure', 'تركيب': 'structure', 'تعريف': 'definition', 'معني': 'meaning', 'درجه': 'degree', 'معدل': 'rate',
    /* examination and the abdomen */
    'فحص': 'examination', 'جس': 'palpation', 'بتحس': 'palpation', 'تحس': 'palpation', 'لمس': 'palpation',
    'سماع': 'auscultation', 'دق': 'percussion', 'طرقعه': 'percussion', 'نظره': 'inspection', 'بالبصر': 'inspection',
    'بطن': 'abdomen abdominal', 'البطن': 'abdomen abdominal', 'صدر': 'chest thorax', 'حوض': 'pelvis', 'سره': 'umbilicus', 'السره': 'umbilicus',
    'نازله': 'shifted down', 'طالعه': 'everted', 'لبره': 'everted', 'غاطسه': 'inverted', 'غويطه': 'inverted',
    'انتفاخ': 'distension', 'منفوخ': 'distended', 'سوائل': 'fluid', 'مايه': 'fluid', 'مياه': 'fluid', 'سائل': 'fluid',
    'دالينس': 'dullness', 'تقليبيه': 'shifting', 'شيفتنج': 'shifting',
    /* organs and systems */
    'طحال': 'spleen splenic', 'الطحال': 'spleen splenic', 'كبد': 'liver hepatic', 'الكبد': 'liver hepatic',
    'كليه': 'kidney renal', 'الكليه': 'kidney renal', 'قلب': 'heart cardiac', 'القلب': 'heart cardiac',
    'رئه': 'lung pulmonary', 'الرئه': 'lung pulmonary', 'مخ': 'brain', 'المخ': 'brain', 'دماغ': 'brain',
    'عصب': 'nerve nervous', 'اعصاب': 'nerves nervous', 'شريان': 'artery arterial', 'وريد': 'vein venous',
    'معده': 'stomach gastric', 'امعاء': 'intestine', 'قولون': 'colon', 'مستقيم': 'rectum', 'مثانه': 'bladder',
    'رحم': 'uterus uterine', 'مبيض': 'ovary ovarian', 'خصيه': 'testis', 'مشيمه': 'placenta', 'جنين': 'embryo fetal',
    'حمل': 'pregnancy pregnant', 'ولاده': 'birth delivery', 'بويضه': 'ovum oocyte', 'حيوان منوي': 'sperm',
    'حبل شوكي': 'spinal cord', 'نخاع': 'marrow spinal', 'حنجره': 'larynx', 'قصبه': 'trachea bronchus',
    'جلد': 'skin cutaneous', 'الجلد': 'skin cutaneous', 'شعر': 'hair', 'اظافر': 'nails', 'عرق': 'sweat',
    'عين': 'eye ocular', 'ودن': 'ear', 'انف': 'nose', 'لسان': 'tongue', 'اسنان': 'teeth',
    /* tissues and cells */
    'خليه': 'cell cellular', 'الخليه': 'cell cellular', 'خلايا': 'cells cellular', 'نسيج': 'tissue', 'النسيج': 'tissue',
    'ظهاره': 'epithelium epithelial', 'طلائي': 'epithelial', 'ضام': 'connective', 'عضله': 'muscle muscular', 'عضلات': 'muscles muscle',
    'عضم': 'bone osseous', 'عظم': 'bone osseous', 'عظام': 'bones bone', 'مفصل': 'joint', 'مفاصل': 'joints',
    'غضروف': 'cartilage', 'رباط': 'ligament', 'وتر': 'tendon', 'لمفاوي': 'lymphatic lymph', 'لمفاويه': 'lymphatic',
    'نواه': 'nucleus nuclear', 'النواه': 'nucleus nuclear', 'سيتوبلازم': 'cytoplasm', 'غشاء': 'membrane',
    'ميتوكوندريا': 'mitochondria', 'رايبوسوم': 'ribosome', 'ليسوسوم': 'lysosome', 'جولجي': 'golgi',
    'انوبلازميه': 'endoplasmic', 'هيكل': 'cytoskeleton', 'كروموسوم': 'chromosome', 'جين': 'gene genetic', 'جينات': 'genes',
    'انقسام': 'division', 'ميتوز': 'mitosis', 'ميوز': 'meiosis', 'تضاعف': 'replication', 'نسخ': 'transcription',
    'ترجمه': 'translation', 'طفره': 'mutation', 'تمايز': 'differentiation', 'تكاثر': 'proliferation',
    'دوره': 'cycle', 'الخلويه': 'cell', 'حويصله': 'vesicle', 'نقل': 'transport', 'انتشار': 'diffusion',
    'اسموزيه': 'osmosis osmotic', 'ضغط': 'pressure', 'توازن': 'homeostasis balance', 'جهد': 'potential',
    /* chemistry */
    'هرمون': 'hormone', 'هرمونات': 'hormones', 'انزيم': 'enzyme', 'انزيمات': 'enzymes', 'خميره': 'enzyme',
    'بروتين': 'protein', 'بروتينات': 'proteins', 'دهون': 'lipid fat', 'دهن': 'lipid fat', 'كوليسترول': 'cholesterol',
    'سكر': 'carbohydrate glucose sugar', 'سكريات': 'carbohydrates sugars', 'نشويات': 'starch', 'جلوكوز': 'glucose',
    'حمض': 'acid', 'حامض': 'acid', 'قلوي': 'alkali base', 'تفاعل': 'reaction', 'تفاعلات': 'reactions',
    'تكسير': 'breakdown', 'بناء': 'synthesis', 'تخزين': 'storage', 'طاقه': 'energy', 'ايض': 'metabolism',
    'تمثيل': 'metabolism', 'تنفس': 'respiration', 'هضم': 'digestion', 'امتصاص': 'absorption', 'افراز': 'secretion',
    'املاح': 'salts', 'ملح': 'salt', 'ماء': 'water', 'احماض': 'acids', 'اماعيه': 'amino', 'نيوكليك': 'nucleic',
    ' dna': 'dna', 'rna': 'rna', 'فيتامين': 'vitamin', 'فيتامينات': 'vitamins', 'حديد': 'iron', 'كالسيوم': 'calcium',
    'صوديوم': 'sodium', 'بوتاسيوم': 'potassium', 'اكسجين': 'oxygen', 'ثاني اكسيد الكربون': 'carbon dioxide',
    /* disease words */
    'التهاب': 'inflammation inflammatory', 'ورم': 'tumour tumor', 'سرطان': 'cancer malignant', 'تليف': 'fibrosis',
    'عدوي': 'infection', 'بكتيريا': 'bacteria bacterial', 'فيروس': 'virus viral', 'طفيل': 'parasite parasitic',
    'فطريات': 'fungi fungal', 'حمي': 'fever', 'صفار': 'jaundice', 'انيميا': 'anaemia anemia', 'نزيف': 'bleeding haemorrhage',
    'جلطه': 'thrombosis clot', 'سكته': 'stroke', 'فشل': 'failure', 'تسمم': 'toxicity poisoning', 'دوخه': 'dizziness',
    'الم': 'pain', 'وجع': 'pain', 'تعب': 'fatigue', 'ترجيع': 'vomiting', 'اسهال': 'diarrhoea diarrhea', 'امساك': 'constipation',
    'كحه': 'cough', 'ضيق نفس': 'dyspnoea breathlessness', 'دوالي': 'varices', 'قرحه': 'ulcer', 'خراج': 'abscess',
    'استسقاء': 'ascites', 'الاستسقاء': 'ascites', 'سمنه': 'obesity obese', 'السمنه': 'obesity obese', 'نحافه': 'thin weight loss',
    'سكر': 'diabetes glucose', 'ضغط الدم': 'blood pressure', 'مناعه': 'immunity immune', 'حساسيه': 'allergy allergic',
    /* blood */
    'دم': 'blood', 'الدم': 'blood', 'بلازما': 'plasma', 'صفائح': 'platelets', 'تخثر': 'coagulation clotting',
    'هيموجلوبين': 'haemoglobin hemoglobin', 'كريات': 'blood cells corpuscles', 'فصيله': 'group', 'فصائل': 'groups',
    /* care */
    'دواء': 'drug treatment', 'ادويه': 'drugs', 'جراحه': 'surgery surgical', 'عمليه': 'operation', 'اشعه': 'radiology x-ray',
    'تحليل': 'analysis test', 'عینه': 'sample', 'تطعيم': 'vaccine vaccination', 'مضاد حيوي': 'antibiotic',
    /* anatomy regions */
    'راس': 'head', 'رقبه': 'neck', 'ظهر': 'back', 'صدر': 'chest', 'اطراف': 'limbs', 'ايد': 'hand upper limb',
    'رجل': 'leg lower limb', 'قدم': 'foot', 'كتف': 'shoulder', 'كوع': 'elbow', 'رسغ': 'wrist', 'ركبه': 'knee',
    'ورك': 'hip', 'فخذ': 'thigh femur', 'ساق': 'leg tibia', 'ضلع': 'rib', 'ضلوع': 'ribs', 'فقرات': 'vertebrae vertebral',
    'عمود فقري': 'vertebral column', 'جمجمه': 'skull', 'حوض': 'pelvis pelvic', 'حجاب حاجز': 'diaphragm',
    /* muscle and movement */
    'انقباض': 'contraction', 'ارتخاء': 'relaxation', 'حركه': 'movement', 'توتر': 'tone tension', 'شد': 'tension',
    /* nerve */
    'سمبثاوي': 'sympathetic', 'باراسمبثاوي': 'parasympathetic', 'مستقبل': 'receptor', 'مستقبلات': 'receptors',
    'ناقل': 'transmitter', 'اشاره': 'signal signalling', 'سيال': 'impulse', 'راحه': 'resting'
  };

  var AR_LEX = {};
  for (var arKey in AR_RAW) {
    if (Object.prototype.hasOwnProperty.call(AR_RAW, arKey)) AR_LEX[arNorm(arKey).replace(/\s+/g, ' ')] = AR_RAW[arKey];
  }

  var AR_STOP = {};
  ('في من عن علي على اللي ال هو هي هم ان انه انها اني انا احنا مع بعد قبل كل بس ده دي دا كده كدا ممكن عايز عاوز عايزه قولي قوللي احكي حكايه يا و او ثم لكن كذلك برضه برضو حتي جدا اوي اوي قوي زي ازاي ازاى ليه ليش امتي فين مين كام ايه ايه؟ يعني يعنى ممكن اشرحلي اشرح لي بين ازاى').split(' ')
    .forEach(function (w) { AR_STOP[arNorm(w)] = 1; });

  /* phrases: they carry the intent, so they add their terms as well */
  var AR_PHRASES = [
    ['الفرق بين', 'difference'], ['افرق بين', 'difference'], ['بتفرق بين', 'difference'], ['بين', ''],
    ['يعني ايه', ''], ['يعني اي', ''], ['ايه معني', 'meaning'], ['ايه هي', ''], ['ايه هو', ''],
    ['بتحسها ازاي', 'palpation how'], ['بتحسه ازاي', 'palpation how'], ['بتتشخص ازاي', 'diagnosis'],
    ['اسبابها ايه', 'causes'], ['Treatmentها ايه', 'treatment'], ['بيحصل ليه', 'why causes'], ['بتحصل ليه', 'why causes'],
    ['بتتكون ازاي', 'formation'], ['بيتكون ازاي', 'formation'], ['بتشتغل ازاي', 'mechanism function']
  ];
  var AR_PHRASES_N = AR_PHRASES.map(function (p) { return [arNorm(p[0]), p[1]]; });

  /* One query, turned into the English words the material uses. Latin words the
     student typed are kept as they are, so a mixed question works too. */
  function terms(q) {
    var s = String(q || '').toLowerCase();
    var out = [];
    var latin = s.match(/[a-z][a-z0-9-]{2,}/g) || [];
    /* an English question's scaffolding is not what it is about: "what", "the", "for"
       would otherwise count as words the best hit shares, and a card about something
       else would be recited for a question the material never mentions */
    var LATIN_STOP = { what: 1, when: 1, where: 1, which: 1, who: 1, why: 1, how: 1, the: 1,
      and: 1, for: 1, with: 1, from: 1, into: 1, about: 1, does: 1, did: 1, done: 1, are: 1,
      was: 1, were: 1, you: 1, your: 1, its: 1, that: 1, this: 1, these: 1, those: 1, there: 1,
      their: 1, then: 1, than: 1, also: 1, can: 1, could: 1, should: 1, would: 1, will: 1,
      have: 1, has: 1, had: 1, not: 1, but: 1, all: 1, any: 1, some: 1, more: 1, most: 1,
      much: 1, many: 1, tell: 1, explain: 1, give: 1, show: 1, difference: 1, between: 1,
      please: 1, know: 1, want: 1, need: 1, get: 1, make: 1 };
    for (var i = 0; i < latin.length; i += 1) {
      if (LATIN_STOP[latin[i]]) continue;
      out.push(latin[i]);
    }

    var arWords = s.match(/[\u0600-\u06FF]+/g) || [];
    var arJoined = arNorm(arWords.join(' '));
    for (var j = 0; j < arWords.length; j += 1) {
      var n = arNorm(arWords[j]);
      if (!n || AR_STOP[n]) continue;
      var hit = AR_LEX[n];
      if (!hit && n.length > 3 && n.slice(0, 2) === '\u0627\u0644') hit = AR_LEX[n.slice(2)];
      if (!hit) {
        var cut = n.replace(/^[\u0648\u0628\u0644\u0643\u0641]/, '');
        hit = AR_LEX[cut] || (cut.length > 3 && cut.slice(0, 2) === '\u0627\u0644' ? AR_LEX[cut.slice(2)] : '');
      }
      if (hit) {
        var parts = hit.split(' ');
        for (var k = 0; k < parts.length; k += 1) if (parts[k]) out.push(parts[k]);
      }
    }

    for (var p = 0; p < AR_PHRASES_N.length; p += 1) {
      if (arJoined.indexOf(AR_PHRASES_N[p][0]) !== -1) {
        var t = AR_PHRASES_N[p][1].split(' ');
        for (var m = 0; m < t.length; m += 1) if (t[m]) out.push(t[m]);
      }
    }

    /* the same word with a prefix or a suffix is the same word: a question that says
       الاستسقاء must reach a page that says استسقاء. Only the common affixes are
       stripped, so the stem stays a word and does not become a fragment. */
    var extra = [];
    for (var e = 0; e < out.length; e += 1) {
      var w = out[e];
      if (!/[\u0600-\u06FF]/.test(w) || w.length < 4) continue;
      var st = w.replace(/^(?:وال|بال|كال|فال|لل|ال)/, '').replace(/(?:ها|هم|هما|هن|ات|ون|ين|يه|ية|ه|ي)$/, '');
      if (st.length >= 3 && st !== w) extra.push(st);
      var st2 = w.replace(/^[\u0648\u0628\u0644\u0643\u0641]/, '');
      if (st2.length >= 3 && st2 !== w) extra.push(st2);
    }
    for (var x = 0; x < extra.length; x += 1) out.push(extra[x]);

    var seen = {}, res = [];
    for (var z = 0; z < out.length; z += 1) {
      if (out[z] && !seen[out[z]]) { seen[out[z]] = 1; res.push(out[z]); }
    }
    return res;
  }

  /* Rare words carry the question; common ones (types, function) carry almost
     nothing. Weights are learned once from the material itself. */
  var IDF = null;
  var UNITS = null;

  function units() {
    if (UNITS) return UNITS;
    var list = [];
    for (var c = 0; c < cards.length; c += 1) {
      var card = cards[c];
      list.push({ kind: 'card', ref: card, title: String(card.q || ''), body: String(card.q || '') + ' ' + (card.a || []).join(' ') });
    }
    for (var d = 0; d < pages.length; d += 1) {
      var doc = pages[d];
      list.push({ kind: 'doc', ref: doc, title: String(doc.t || '') + ' ' + String(doc.s || ''), body: (doc.p || []).join(' ') });
    }
    for (var u = 0; u < list.length; u += 1) {
      list[u].low = (list[u].title + ' ' + list[u].body).toLowerCase();
      list[u].titleLow = list[u].title.toLowerCase();
      list[u].bodyLow = list[u].body.toLowerCase();
      list[u].norm = arNorm(list[u].low);
    }
    UNITS = list;
    return UNITS;
  }

  function buildIdf(ts) {
    var list = units();
    var idf = {};
    for (var i = 0; i < ts.length; i += 1) {
      var t = ts[i], n = 0;
      for (var u = 0; u < list.length; u += 1) if (list[u].low.indexOf(t) !== -1) n += 1;
      idf[t] = Math.log(1 + list.length / (1 + n));
    }
    return idf;
  }

  function scoreUnit(u, ts, idf) {
    var total = 0;
    for (var i = 0; i < ts.length; i += 1) {
      var t = ts[i];
      var inTitle = u.titleLow.indexOf(t) !== -1;
      var inBody = u.bodyLow.indexOf(t) !== -1 || (u.norm && u.norm.indexOf(t) !== -1);
      if (!inBody && !inTitle) continue;
      var w = idf[t] || 1;
      total += w * ((inTitle ? 3 : 0) + (inBody ? 1 : 0));
    }
    return total;
  }

  function bestPage(doc, ts, idf) {
    var best = null, bestScore = -1;
    for (var p = 0; p < (doc.p || []).length; p += 1) {
      var text = String(doc.p[p] || '');
      var low = text.toLowerCase();
      var sc = 0, distinct = 0;
      for (var i = 0; i < ts.length; i += 1) {
        if (low.indexOf(ts[i]) !== -1) { sc += (idf[ts[i]] || 1); distinct += 1; }
      }
      if (p === 0 && (doc.p || []).length > 2) sc *= 0.6;
      if (distinct > 0 && sc > bestScore) { bestScore = sc; best = text; }
    }
    return best;
  }

  /* what the summaries cover, for the answer that says a question is not in them */
  var TOPICS = null;
  function topicIndex() {
    if (TOPICS) return TOPICS;
    var seen = {}, out = [];
    for (var d = 0; d < pages.length; d += 1) {
      var t = String(pages[d].s || pages[d].t || '').replace(/\s+/g, ' ').trim();
      if (!t || seen[t]) continue;
      seen[t] = 1;
      out.push(t.slice(0, 90));
    }
    TOPICS = out.sort();
    return TOPICS;
  }

  function contextFor(q) {
    var ts = terms(q);
    if (!ts.length) return [];
    var list = units();
    var idf = buildIdf(ts);

    var cardHits = [], docHits = [];
    for (var i = 0; i < list.length; i += 1) {
      var u = list[i];
      var sc = scoreUnit(u, ts, idf);
      if (sc <= 0) continue;
      (u.kind === 'card' ? cardHits : docHits).push({ sc: sc, u: u });
    }
    cardHits.sort(function (a, b) { return b.sc - a.sc; });
    docHits.sort(function (a, b) { return b.sc - a.sc; });

    var best = Math.max(cardHits.length ? cardHits[0].sc : 0, docHits.length ? docHits[0].sc : 0);
    if (best <= 0) return [];
    /* a hit that only shares one common word is not an answer to the question, and
       reciting it reads as the assistant guessing. Below this it says it is unsure. */
    var MIN_SCORE = 4.6;
    if (best < MIN_SCORE) return [];
    /* one shared word is not an answer: the best hit must carry at least two of the
       question's words, so an uncovered question falls through to "not in the summary"
       instead of dragging back a card that only shares a common word */
    var top = cardHits.length && cardHits[0].sc >= (docHits.length ? docHits[0].sc : 0) ? cardHits[0].u : (docHits.length ? docHits[0].u : null);
    if (top && ts.length > 1) {
      var covered = 0, rarest = null, rarestDf = Infinity;
      for (var ct = 0; ct < ts.length; ct += 1) {
        var df = 0;
        for (var uu = 0; uu < list.length; uu += 1) if (list[uu].low.indexOf(ts[ct]) !== -1) df += 1;
        if (!df) continue;
        if (top.low.indexOf(ts[ct]) !== -1) covered += 1;
        if (df < rarestDf) { rarestDf = df; rarest = ts[ct]; }
      }
      /* the word that carries the question is the rarest one it uses: if the best hit
         does not have it, the material does not cover the question */
      /* the best hit has to carry the question, not just one of its words: two of them
         when the question has three or more, one when it is short. One rare word that
         the page happens to phrase differently is no longer proof the material is silent. */
      var need = 2;
      if (covered < need) return [];
      /* a question carries a word that is rare in the whole index, and that word is what
         it is about: if the best hit has none of those rare words, the material is not
         about this question, however many common words it shares. This is what stops a
         card being recited for a drug the material has never heard of. */
      var rare = [], rareCap = Math.max(3, Math.floor(list.length * 0.08));
      for (var rt = 0; rt < ts.length; rt += 1) {
        var rdf = 0;
        for (var ru = 0; ru < list.length; ru += 1) if (list[ru].low.indexOf(ts[rt]) !== -1 || (list[ru].norm && list[ru].norm.indexOf(ts[rt]) !== -1)) rdf += 1;
        if (rdf > 0 && rdf <= rareCap) rare.push(ts[rt]);
      }
      if (rare.length) {
        var hasRare = false;
        for (var rr = 0; rr < rare.length; rr += 1) {
          if (top.low.indexOf(rare[rr]) !== -1 || (top.norm && top.norm.indexOf(rare[rr]) !== -1)) { hasRare = true; break; }
        }
        /* a hit that has none of the question's rare words still stands if it carries
           three of its words: an Arabic card cannot contain the English term the lexicon
           mapped the question onto, and that is not evidence of a bad match */
        if (!hasRare && covered < 3) return [];
      }
    }
    var floor = best * 0.5;

    var out = [];
    for (var c = 0; c < cardHits.length && out.length < 6; c += 1) {
      if (cardHits[c].sc < floor) break;
      var card = cardHits[c].u.ref;
      /* the exam frequency, the TODAY flag and the note on where a figure came from
         travel with the card: they are what tells a student how hard to study it and
         what stops them quoting a built number as if it were stated */
      out.push({ q: card.q, a: card.a, mult: card.mult, today: card.today, note: card.note, fig: card.fig });
    }
    var picked = 0;
    for (var d = 0; d < docHits.length && picked < 3; d += 1) {
      if (docHits[d].sc < floor) break;
      var doc = docHits[d].u.ref;
      var page = bestPage(doc, ts, idf);
      if (!page) continue;
      out.push({ q: (doc.s || '') + ': ' + (doc.t || ''), a: [excerpt(page, ts, idf)],
                 src: [doc.s, doc.t].filter(Boolean).join(' \u2014 ') });
      picked += 1;
    }
    return out;
  }

  function excerpt(text, ts, idf) {
    var low = String(text).toLowerCase();
    var at = -1, bestW = -1;
    for (var i = 0; i < ts.length; i += 1) {
      var found = low.indexOf(ts[i]);
      if (found === -1) continue;
      var w = (idf && idf[ts[i]]) || 1;
      if (w > bestW) { bestW = w; at = found; }
    }
    if (at === -1) at = 0;
    var from = Math.max(at - 250, 350);
    return String(text).slice(from, from + 1700);
  }

  /* AR-LEXICON END */
  /* ---------- the two shapes ---------- */

  function isQuestionPage() {
    var p = location.pathname;
    if (/^\/materials\/assistant/.test(p)) return false;
    return /^\/(foundation-quiz|cns-quiz|concept-2-quiz|practical)(\/|$)/.test(p) || /quiz/i.test(p);
  }

  function mountFullPage() {
    var host = document.getElementById('aiApp');
    if (!host) return;
    injectCSS();
    buildChat(host);
    /* a new student should see what this thing is for without having to guess */
    if (ui.examples && !ui.examples.childNodes.length) {
      var intro = document.createElement('p');
      intro.className = 'ai-intro';
      intro.textContent = '\u0627\u0633\u0623\u0644 \u0623\u064A \u062D\u0627\u062C\u0629 \u0639\u0646 \u0645\u0646\u0647\u062C\u0643\u060C \u0623\u0648 \u0627\u0631\u0641\u0639 \u0635\u0648\u0631\u0629 \u0633\u0644\u0627\u064A\u062F\u060C \u0623\u0648 \u062E\u0644\u064A\u0646\u064A \u0623\u0639\u0645\u0644\u0643 \u062E\u0637\u0629 \u0645\u0646 \u062A\u0627\u0631\u064A\u062E\u0643.';
      ui.examples.appendChild(intro);
      [
        ['ask', '\u0627\u0634\u0631\u062D\u0644\u064A \u062D\u0627\u062C\u0629 \u0645\u0646 \u0627\u0644\u0645\u0646\u0647\u062C', '\u0627\u0634\u0631\u062D\u0644\u064A \u0645\u0646 \u0627\u0644\u0645\u0646\u0647\u062C: '],
        ['solve', '\u062D\u0644 \u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u062F\u064A', '\u062D\u0644 \u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u062F\u064A: '],
        ['photo', '\u0627\u0634\u0631\u062D \u0635\u0648\u0631\u0629', ''],
        ['plan', '\u0627\u0639\u0645\u0644\u064A \u062E\u0637\u0629 \u0645\u0630\u0627\u0643\u0631\u0629', '']
      ].forEach(function (item) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'ai-ex';
        b.setAttribute('data-ex', item[0]);
        if (item[2]) b.setAttribute('data-fill', item[2]);
        b.textContent = item[1];
        ui.examples.appendChild(b);
      });
      ui.examples.hidden = false;
    }

    var params = new URLSearchParams(location.search);
    var prefill = params.get('q') || params.get('ask') || '';
    if (prefill) {
      ui.input.value = prefill;
      ui.input.style.height = 'auto';
      ui.input.style.height = Math.min(ui.input.scrollHeight, 140) + 'px';
    }
    setTimeout(function () {
      try { ui.input.focus({ preventScroll: true }); } catch (e) { ui.input.focus(); }
    }, 60);
  }

  var panel = null;
  var panelBody = null;
  var panelOpen = false;

  function buildPanel() {
    injectCSS();
    panel = document.createElement('div');
    panel.className = 'nx-ai-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'NEXAMED AI');
    panel.hidden = true;
    panel.innerHTML =
      '<div class="nx-ai-grip" aria-hidden="true"></div>' +
      '<div class="nx-ai-head"><span class="nx-ai-title">NEXAMED AI</span>' +
      '<span class="nx-ai-actions">' +
      '<button class="ai-refresh" type="button" aria-label="Start a new conversation" title="New conversation">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
      '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v4h-4"/></svg></button>' +
      '<button class="nx-ai-close" type="button" aria-label="Close">\u00d7</button></span></div>' +
      '<div class="nx-ai-body"></div>';
    document.body.appendChild(panel);
    panelBody = panel.querySelector('.nx-ai-body');
    buildChat(panelBody);

    panel.querySelector('.nx-ai-close').addEventListener('click', closePanel);
    var panelRefresh = panel.querySelector('.nx-ai-head .ai-refresh');
    if (panelRefresh) panelRefresh.addEventListener('click', function (e) { e.preventDefault(); newConversation(); });

    /* swipe the sheet down to dismiss, on a phone */
    var startY = null;
    var grip = panel.querySelector('.nx-ai-grip');
    var onStart = function (e) { startY = e.touches ? e.touches[0].clientY : null; };
    var onMove = function (e) {
      if (startY === null || !e.touches) return;
      var dy = e.touches[0].clientY - startY;
      if (dy > 0) panel.style.transform = 'translateY(' + dy + 'px)';
    };
    var onEnd = function () {
      if (startY === null) return;
      var dy = parseFloat((panel.style.transform.match(/translateY\(([-\d.]+)px\)/) || [0, 0])[1]) || 0;
      panel.style.transform = '';
      startY = null;
      if (dy > 90) closePanel();
    };
    [grip, panel.querySelector('.nx-ai-head')].forEach(function (el) {
      if (!el) return;
      el.addEventListener('touchstart', onStart, { passive: true });
      el.addEventListener('touchmove', onMove, { passive: true });
      el.addEventListener('touchend', onEnd);
    });
  }

  function openPanel() {
    if (!panel) buildPanel();
    thread = loadThread();
    paint();
    panel.hidden = false;
    panelOpen = true;
    document.body.classList.add('nx-ai-open');
    setTimeout(function () { try { ui.input.focus({ preventScroll: true }); } catch (e) {} }, 80);
  }

  function closePanel() {
    if (!panel) return;
    panel.hidden = true;
    panelOpen = false;
    document.body.classList.remove('nx-ai-open');
  }

  /* on a question page the mark floats: it stays put while the student scrolls,
     whatever bot.js does with it elsewhere */
  function floatPill() {
    var pill = document.querySelector('a.nx-ai');
    if (!pill) { setTimeout(floatPill, 300); return; }
    if (!document.getElementById('nx-ai-pill-style')) {
      var st = document.createElement('style');
      st.id = 'nx-ai-pill-style';
      st.appendChild(document.createTextNode(
        'a.nx-ai{position:fixed!important;right:14px!important;bottom:18px!important;top:auto!important;' +
        'left:auto!important;transform:none!important;z-index:2147482000!important}' +
        '@media (max-width:760px){' +
        /* a phone header has no room for the inline nav strip once the mark floats;
           the hamburger already carries the same links, so the strip goes rather
           than a chip being cut in half under the menu button */
        'body.nx-ai-question .header-nav{display:none!important}' +
        'body.nx-ai-question{padding-bottom:calc(env(safe-area-inset-bottom,0px) + 104px)!important}' +
        'a.nx-ai{width:46px!important;height:46px!important;padding:0!important;border-radius:50%!important;' +
        'right:12px!important;bottom:calc(env(safe-area-inset-bottom,0px) + 16px)!important;top:auto!important;' +
        'justify-content:center!important;box-shadow:0 8px 22px rgba(0,0,0,.32)!important}' +
        'a.nx-ai span{display:none!important}' +
        'a.nx-ai svg{display:block!important;width:23px!important;height:23px!important;color:#f7fafc!important}' +
        '}'
      ));
      document.head.appendChild(st);
    }
    if (pill.parentElement !== document.body) document.body.appendChild(pill);
  }

  /* A page can open the panel with a question already in the box and send it:
     the quiz's "explain in more depth" button uses this so the answer goes beyond
     the explanation printed on the page rather than repeating it. */
  window.NEXAMED_AI = window.NEXAMED_AI || {};
  window.NEXAMED_AI.ask = function (text, shown) {
    askQuietUntil = Date.now() + 20000;
    askShow = shown || null;
    openPanel();
    var tries = 0;
    (function fire() {
      if (ui && ui.input) {
        ui.input.value = String(text || '');
        ui.input.dispatchEvent(new Event('input', { bubbles: true }));
        send();
        return;
      }
      if (++tries < 40) setTimeout(fire, 60);
    })();
  };

  function mountPanel() {
    document.body.classList.add('nx-ai-question');
    floatPill();
    window.addEventListener('resize', floatPill);
    /* the pill is built by bot.js and links to the full page; on a question page
       it opens the panel in place instead, so the question stays where it is */
    document.addEventListener('click', function (e) {
      var pill = e.target && e.target.closest ? e.target.closest('a.nx-ai') : null;
      if (!pill) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
      e.preventDefault();
      if (panelOpen) closePanel();
      else openPanel();
    }, true);
  }

  /* ---------- a file: any answer as an A4 PDF ---------- */

  /* every student gets the file: the button belongs to the answer, not to a url */
  var DOC_ON = true;
  /* he can just ask for the file in the chat */
  var FILE_INTENT = /(ملف|فايل|\bpdf\b|بي\s*دي\s*اف|اطبع|طباعة|\bprint\b|\bdownload\b)/i;
  var docScript = null;
  var docLibs = null;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = src;
      sc.async = false;
      sc.onload = function () { resolve(true); };
      sc.onerror = function () { reject(new Error('load ' + src)); };
      document.head.appendChild(sc);
    });
  }

  /* our own sheet builder: enough for printing, no heavy library */
  function ensureDocBuilder() {
    if (docScript) return docScript;
    if (window.NXDoc) { docScript = Promise.resolve(window.NXDoc); return docScript; }
    docScript = loadScript('/assets/ai-doc.js?v=32').then(function () { return window.NXDoc; });
    return docScript;
  }

  /* the picture-and-PDF libraries, only when a PDF is asked for */
  function ensureDocLibs() {
    if (docLibs) return docLibs;
    docLibs = ensureDocBuilder().then(function () {
      return loadScript('/assets/vendor/html2canvas.min.js')
        .then(function () { return loadScript('/assets/vendor/jspdf.umd.min.js'); })
        .then(function () { return window.NXDoc; });
    });
    return docLibs;
  }

  function docTitleFor(bubble, NX, dir) {
    var ask = bubble.__ask || '';
    if (!ask) {
      var row = bubble.parentNode;
      var prev = row && row.previousElementSibling;
      var q = prev && prev.querySelector ? prev.querySelector('.ai-bubble--me') : null;
      ask = q ? String(q.innerText || '') : '';
    }
    return NX.titleFor(ask, bubble, dir);
  }

  /* the source of the answer: its own line when it has one (the sheet builder keeps
     that), otherwise the material the answer was retrieved from */
  function srcFor(bubble) {
    var ctx = (bubble && bubble.__ctx) || [];
    for (var i = 0; i < ctx.length; i += 1) {
      if (ctx[i] && ctx[i].src) return String(ctx[i].src);
    }
    return '';
  }

  function makeDoc(bubble, btn, auto) {
    var label = btn.querySelector('span');
    var base = label.textContent;
    btn.disabled = true;
    label.textContent = 'بنجهز الملف\u2026';
    btn.classList.add('ai-doc-btn--busy');
    ensureDocLibs().then(function (NX) {
      var dir = NX.dirFor(bubble.innerText);
      var title = docTitleFor(bubble, NX, dir);
      return NX.build(bubble, { title: title, dir: dir, kicker: 'NEXAMED AI', source: srcFor(bubble) }).then(function (built) {
        return NX.save(built.sheets, 'NEXAMED-' + NX.slug(title) + '.pdf', function (n, t) {
          label.textContent = n + '/' + t;
        }).then(function () {
          NX.drop(built);
          label.textContent = base;
          btn.classList.remove('ai-doc-btn--busy');
          btn.disabled = false;
          if (auto) setStatus('الملف اتحفظ على جهازك.');
        });
      });
    }).catch(function () {
      label.textContent = base;
      btn.classList.remove('ai-doc-btn--busy');
      btn.disabled = false;
      var pr = bubble.parentNode && bubble.parentNode.querySelector('.ai-print-btn');
      if (pr) { pr.classList.add('ai-doc-btn--nudge'); pr.focus(); }
      setStatus('That file did not build on this browser. Use the print button next to it.');
    });
  }

  function printDoc(bubble, btn) {
    var label = btn.querySelector('span');
    var base = label.textContent;
    label.textContent = '\u2026';
    ensureDocBuilder().then(function (NX) {
      var dir = NX.dirFor(bubble.innerText);
      var title = docTitleFor(bubble, NX, dir);
      return NX.print(bubble, { title: title, dir: dir, kicker: 'NEXAMED AI', source: srcFor(bubble) }).then(function () {
        label.textContent = base;
        setStatus('اختار "حفظ كـ PDF" من شاشة الطباعة لو عايز ملف.');
      });
    }).catch(function () {
      label.textContent = base;
      setStatus('The print sheet did not open on this browser.');
    });
  }

  function addDocAction(bubble) {
    if (!DOC_ON || !bubble || !bubble.parentNode) return;
    if (bubble.parentNode.querySelector('.ai-doc-row')) return;
    var row = document.createElement('div');
    row.className = 'ai-doc-row';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ai-doc-btn';
    btn.setAttribute('aria-label', 'Save this answer as a PDF');
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
      '<path d="M12 3v11m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" stroke="currentColor" ' +
      'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg><span>PDF</span>';
    btn.addEventListener('click', function () { makeDoc(bubble, btn); });
    var pr = document.createElement('button');
    pr.type = 'button';
    pr.className = 'ai-doc-btn ai-print-btn';
    pr.setAttribute('aria-label', 'Print this answer');
    pr.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
      '<path d="M7 8V4h10v4M7 18H5a2 2 0 01-2-2v-4a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2h-2M7 14h10v6H7z" ' +
      'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg><span>\u0637\u0628\u0627\u0639\u0629</span>';
    pr.addEventListener('click', function () { printDoc(bubble, pr); });
    row.appendChild(btn);
    row.appendChild(pr);
    bubble.parentNode.appendChild(row);
    return btn;
  }

  /* ---------- start ---------- */

  thread = loadThread();

  function start() {
    if (document.getElementById('aiApp')) { mountFullPage(); }
    else if (isQuestionPage()) { mountPanel(); }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  /* the material, for grounding the answer */
  /* his 455 explanations, loaded last and in the background: a first answer never waits
     on them, and they are only ever used to point at a question, never as an answer */
  var EXPLAIN = null;
  var EXPLAIN_URL = '/assets/materials/foundation-explanations-index.json?v=1';
  function loadExplanations() {
    if (EXPLAIN !== null) return;
    EXPLAIN = [];
    fetch(EXPLAIN_URL, { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (d) {
      var items = (d && d.items) || [];
      for (var i = 0; i < items.length; i += 1) {
        items[i].norm = arNorm(String(items[i].l || '') + ' ' + String(items[i].x || '')).toLowerCase();
      }
      EXPLAIN = items;
    }).catch(function () { EXPLAIN = []; });
  }

  /* a pointer is only worth showing when the explanation really covers what was asked:
     most of the question's words, and the one it is about among them */
  function questionPointer(asked) {
    if (!EXPLAIN || !EXPLAIN.length) return null;
    var ts = terms(asked);
    if (ts.length < 2) return null;
    var best = null, bestScore = 0;
    for (var i = 0; i < EXPLAIN.length; i += 1) {
      var it = EXPLAIN[i];
      var sc = 0;
      for (var t = 0; t < ts.length; t += 1) if (it.norm.indexOf(ts[t]) !== -1) sc += 1;
      if (sc > bestScore) { bestScore = sc; best = it; }
    }
    var need = ts.length >= 4 ? 3 : 2;
    if (!best || bestScore < need) return null;
    /* the words that make the question are its rare ones: if the best explanation has
       none of them it is only vaguely related, and no line is better than a wrong one */
    var cap = Math.max(3, Math.floor(EXPLAIN.length * 0.05));
    var rare = [];
    for (var rt = 0; rt < ts.length; rt += 1) {
      var df = 0;
      for (var di = 0; di < EXPLAIN.length; di += 1) if (EXPLAIN[di].norm.indexOf(ts[rt]) !== -1) df += 1;
      if (df > 0 && df <= cap) rare.push(ts[rt]);
    }
    if (rare.length) {
      var hasRare = false;
      for (var rr = 0; rr < rare.length; rr += 1) if (best.norm.indexOf(rare[rr]) !== -1) { hasRare = true; break; }
      if (!hasRare) return null;
    }
    return best;
  }

  function showPointer(bubble, asked) {
    if (!bubble || !EXPLAIN) return;
    var hit = questionPointer(asked);
    if (!hit) return;
    if (bubble.parentNode.querySelector('.ai-testline')) return;
    var ar = /[\u0600-\u06FF]/.test(String(asked || ''));
    var row = document.createElement('div');
    row.className = 'ai-testline';
    var lead = document.createElement('span');
    lead.textContent = ar ? 'السؤال اللي بيختبر ده: ' : 'The question that tests this: ';
    var a = document.createElement('a');
    a.href = '/foundation-quiz/all/?q=' + encodeURIComponent(hit.id);
    a.textContent = hit.l || (ar ? 'سؤال في البنك' : 'a question in the bank');
    var meta = document.createElement('em');
    meta.textContent = hit.src ? ' \u00b7 ' + hit.src : '';
    row.appendChild(lead); row.appendChild(a); row.appendChild(meta);
    bubble.parentNode.insertBefore(row, bubble.nextSibling);
  }

  /* the cards are small and carry the answer: the first question waits for those, and
     the lecture pages load behind the conversation instead of holding it up */
  materialReady = sharedJSON(CARD_INDEX)
    .then(function (data) { if (data && data.cards) cards = data.cards; })
    .catch(function () {})
    .then(function () { materialDone = true; })
    .catch(function () { materialDone = true; });

  function loadPages() {
    sharedJSON(LECTURE_INDEX)
      .then(function (data) { if (data && data.docs) pages = data.docs; })
      .catch(function () {})
      .then(function () { setTimeout(loadExplanations, 600); });
  }
  setTimeout(loadPages, 400);
})();
