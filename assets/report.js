/* NEXAMED — the report button.
 *
 * One quiet control on the question card. A student who finds something wrong
 * with a question flags it in two taps: the button, then the reason. It never
 * asks for an account, never interrupts the question, and never stops the exam
 * timer: the sheet sits over the card, the card keeps working behind it.
 *
 * The engine hands this file the card it is showing through NXReport.bind():
 * the bank, the chapter, the number the card prints, the question's own id and
 * the page it sits on. The report carries all of it, so a report can always be
 * traced back to the exact card.
 */
(function () {
  'use strict';

  var API = 'https://nexamed-reports.nexamed.workers.dev/report';
  var REASONS = [
    ['key', 'Wrong key'],
    ['typo', 'Typo'],
    ['wording', 'Unclear wording'],
    ['figure', 'Missing figure'],
    ['other', 'Other']
  ];
  var current = null;
  var button = null;
  var sheet = null;
  var sent = false;

  var CSS = ''
    + '.q-report{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border:1px solid rgb(var(--wash,255 255 255)/.16);'
    + 'border-radius:999px;background:transparent;color:var(--dim,#9fb0c0);font:inherit;font-size:.74rem;letter-spacing:.02em;'
    + 'cursor:pointer;margin-left:6px}'
    + '.q-report svg{width:14px;height:14px}'
    + '.q-report:hover{border-color:rgb(var(--wash,255 255 255)/.3);color:var(--ink,#eef3f8)}'
    + '.q-report:focus-visible{outline:2px solid var(--cyan,#4fd1c5);outline-offset:2px}'
    + '.nxr-sheet{position:fixed;z-index:2147483647;left:50%;bottom:14px;transform:translateX(-50%);width:min(440px,calc(100vw - 20px));'
    + 'background:#0a2129;border:1px solid rgba(255,255,255,.16);border-radius:16px;padding:14px 14px 12px;'
    + 'box-shadow:0 18px 48px rgba(0,0,0,.45);color:#eef3f8;font-family:Manrope,-apple-system,"Segoe UI",sans-serif;direction:ltr}'
    + '.nxr-sheet[hidden]{display:none}'
    + '.nxr-head{display:flex;align-items:flex-start;gap:10px;margin:0 0 10px}'
    + '.nxr-t{flex:1;min-width:0}'
    + '.nxr-t b{display:block;font-size:.9rem;font-weight:800;margin:0 0 2px}'
    + '.nxr-t span{display:block;font-size:.72rem;color:#9fb0c0;line-height:1.45;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '.nxr-x{flex:none;width:30px;height:30px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:transparent;'
    + 'color:#9fb0c0;font-size:1rem;line-height:1;cursor:pointer}'
    + '.nxr-x:hover{color:#eef3f8;border-color:rgba(255,255,255,.3)}'
    + '.nxr-note{width:100%;box-sizing:border-box;background:#06131d;border:1px solid rgba(255,255,255,.14);border-radius:10px;'
    + 'color:#eef3f8;font:inherit;font-size:.82rem;padding:9px 11px;min-height:44px;resize:vertical;outline:none;margin:0 0 10px}'
    + '.nxr-note:focus{border-color:#d4af37}'
    + '.nxr-why{display:flex;flex-wrap:wrap;gap:7px;margin:0}'
    + '.nxr-why button{border:1px solid rgba(255,255,255,.16);background:#0f2f3a;color:#eef3f8;border-radius:999px;'
    + 'padding:9px 13px;font:inherit;font-size:.8rem;cursor:pointer}'
    + '.nxr-why button:hover{border-color:#d4af37;color:#fff}'
    + '.nxr-why button[disabled]{opacity:.5;cursor:default}'
    + '.nxr-fine{margin:9px 0 0;font-size:.68rem;color:#7f93a3;line-height:1.5}'
    + '.nxr-done{display:flex;align-items:center;gap:9px;font-size:.86rem;line-height:1.5;padding:6px 2px}'
    + '.nxr-done i{flex:none;width:22px;height:22px;border-radius:999px;background:rgba(79,209,197,.16);color:#4fd1c5;'
    + 'display:grid;place-items:center;font-style:normal;font-size:.8rem;font-weight:800}'
    + '@media (max-width:520px){.q-report span{display:none}}';

  function injectCss() {
    if (document.getElementById('nxr-css')) return;
    var s = document.createElement('style');
    s.id = 'nxr-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function metaLine(m) {
    var bits = [];
    if (m.bank) bits.push(m.bank);
    if (m.paper) bits.push(m.paper);
    if (m.chapter && m.chapter !== m.paper) bits.push(m.chapter);
    if (m.num) bits.push('Q ' + m.num);
    return bits.join(' \u00b7 ');
  }

  function ensureButton() {
    injectCss();
    var head = document.querySelector('#questionView .q-card-head');
    if (!head) return null;
    if (button && button.isConnected) return button;
    var existing = head.querySelector('.q-report');
    if (existing) { button = existing; return button; }
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'q-report';
    button.id = 'questionReport';
    button.title = 'Report something wrong with this question';
    button.setAttribute('aria-label', 'Report this question');
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" '
      + 'stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4h9l-1 3h6l-2 5 2 5h-6l-1-3H5"></path></svg>'
      + '<span>Report</span>';
    button.addEventListener('click', open);
    head.appendChild(button);
    return button;
  }

  function close() {
    if (sheet) { sheet.hidden = true; }
  }

  function build() {
    if (sheet) return sheet;
    injectCss();
    sheet = document.createElement('div');
    sheet.className = 'nxr-sheet';
    sheet.id = 'nxrSheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Report this question');
    sheet.hidden = true;
    sheet.innerHTML = '<div class="nxr-head"><div class="nxr-t"><b>Report this question</b>'
      + '<span id="nxrWhere"></span></div>'
      + '<button type="button" class="nxr-x" aria-label="Close">\u00d7</button></div>'
      + '<div class="nxr-body"><textarea class="nxr-note" id="nxrNote" maxlength="400" '
      + 'placeholder="Anything to add? (optional)"></textarea>'
      + '<div class="nxr-why" id="nxrWhy"></div>'
      + '<p class="nxr-fine">Pick what is wrong and it goes. No account needed, and it does not change your answer.</p></div>';
    document.body.appendChild(sheet);
    sheet.querySelector('.nxr-x').addEventListener('click', close);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    document.addEventListener('click', function (e) {
      if (!sheet || sheet.hidden) return;
      if (sheet.contains(e.target) || (button && button.contains(e.target))) return;
      close();
    }, true);
    return sheet;
  }

  function showReasons() {
    var why = sheet.querySelector('#nxrWhy');
    why.innerHTML = '';
    REASONS.forEach(function (r) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = r[1];
      b.dataset.reason = r[0];
      b.addEventListener('click', function () { send(r[0], b); });
      why.appendChild(b);
    });
    sheet.querySelector('.nxr-body').hidden = false;
  }

  function open() {
    if (!current || !current.qid) return;
    build();
    sent = false;
    sheet.querySelector('#nxrWhere').textContent = metaLine(current);
    var note = sheet.querySelector('#nxrNote');
    if (note) note.value = '';
    showReasons();
    sheet.hidden = false;
    if (button) button.setAttribute('aria-expanded', 'true');
    if (note) note.focus({ preventScroll: true });
  }

  function send(reason, pressed) {
    if (sent) return;
    sent = true;
    var note = sheet.querySelector('#nxrNote');
    var payload = {
      bank: current.bank || '',
      chapter: current.chapter || '',
      paper: current.paper || '',
      num: current.num || '',
      qid: current.qid || '',
      stem: (current.stem || '').slice(0, 240),
      page: current.page || location.pathname,
      url: location.origin + current.page + '?q=' + encodeURIComponent(current.qid),
      reason: reason,
      note: (note && note.value ? note.value : '').slice(0, 400)
    };
    sheet.querySelectorAll('.nxr-why button').forEach(function (b) { b.disabled = true; });
    if (pressed) pressed.textContent = 'Sending\u2026';
    var body = JSON.stringify(payload);
    var finish = function (ok) {
      sheet.querySelector('.nxr-body').innerHTML = '<div class="nxr-done"><i>' + (ok ? '\u2713' : '!') + '</i>'
        + '<span>' + (ok ? 'Received. Thank you, it has gone to the team.'
          : 'Could not send that. Check your connection and try again in a moment.') + '</span></div>';
      setTimeout(close, ok ? 2600 : 4200);
      if (!ok) { sent = false; }
    };
    try {
      fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body, keepalive: true })
        .then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (d) { finish(!!(d && d.ok)); })
        .catch(function () { finish(false); });
    } catch (e) { finish(false); }
  }

  window.NXReport = {
    bind: function (meta) {
      current = meta || null;
      ensureButton();
    },
    open: open
  };
})();
