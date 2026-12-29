/* NEXAMED study plan. Data: /assets/plan-topics.js (generated from the banks).
   The student sets the date, the chapters and the questions a day; the page
   follows his choices. Nothing here reads the account: it counts what this
   device remembers, one storage key per bank, the keys the quiz engine writes. */
(function () {
  'use strict';
  var TOPICS = window.NX_PLAN_TOPICS || [];
  var dateEl = document.getElementById('planDate');
  var bankEl = document.getElementById('planBank');
  var perEl = document.getElementById('planPerDay');
  var buildBtn = document.getElementById('planBuild');
  var pickBox = document.getElementById('planChapters');
  var daysBox = document.getElementById('planDays');
  var summary = document.getElementById('planSummary');
  var empty = document.getElementById('planEmpty');
  var note = document.getElementById('planNote');
  if (!dateEl || !buildBtn) return;

  function store(key) {
    try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { return {}; }
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  /* how much of a bank this device has answered, and how much of that was right */
  function bankStats(bank) {
    var s = store(bank.store), answered = s.answered || {};
    var ids = Object.keys(answered), ok = 0;
    ids.forEach(function (id) { if (answered[id] && answered[id].correct === true) ok += 1; });
    return { done: ids.length, ok: ok, acc: ids.length ? ok / ids.length : 0 };
  }

  /* the chapters the student ticked, weakest first */
  function units() {
    var chosen = bankEl.value;
    var out = [];
    TOPICS.forEach(function (b) {
      if (chosen !== 'all' && b.id !== chosen) return;
      var st = bankStats(b);
      b.chapters.forEach(function (c) {
        var key = b.id + '::' + c.name;
        var box = document.querySelector('input[data-chapter="' + key.replace(/"/g, '\\"') + '"]');
        if (box && !box.checked) return;
        out.push({
          bank: b, chapter: c.name, count: c.count,
          weight: st.done === 0 ? 1.05 : (1 - st.acc) + 0.15
        });
      });
    });
    out.sort(function (a, b) { return b.weight - a.weight || b.count - a.count; });
    return out;
  }

  function buildPicker() {
    var html = TOPICS.map(function (b) {
      var rows = b.chapters.map(function (c) {
        var key = b.id + '::' + c.name;
        return '<label class="plan-pick"><input type="checkbox" checked data-chapter="' + esc(key) + '">'
          + '<span>' + esc(c.name) + '</span><i>' + esc(c.count) + '</i></label>';
      }).join('');
      return '<details class="plan-pickgroup"><summary>' + esc(b.label) + ' <i>' + esc(b.total) + ' questions</i></summary>' + rows + '</details>';
    }).join('');
    pickBox.innerHTML = html;
  }

  function fmtDate(d) {
    try { return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }); }
    catch (e) { return d.toDateString(); }
  }

  function suggestion() {
    var u = units();
    var total = u.reduce(function (n, x) { return n + x.count; }, 0);
    var days = dayCount();
    return days ? Math.max(5, Math.ceil(total / days)) : 0;
  }

  function dayCount() {
    if (!dateEl.value) return 0;
    var target = new Date(dateEl.value + 'T12:00:00');
    var today = new Date(); today.setHours(12, 0, 0, 0);
    if (target < today) return 0;
    return Math.floor((target - today) / 86400000) + 1;
  }

  function plan() {
    var days = dayCount();
    if (!days) {
      note.textContent = dateEl.value ? 'That date has passed. Pick a day from today onward.' : 'Pick a date first.';
      return;
    }
    var perDay = Math.max(1, Math.min(500, parseInt(perEl.value, 10) || suggestion()));
    perEl.value = perDay;
    var u = units();
    if (!u.length) { note.textContent = 'Tick at least one chapter.'; return; }

    /* walk the chapters weakest-first, taking perDay questions a day, so a day
       may carry two or three chapters and every question has a day */
    var today = new Date(); today.setHours(12, 0, 0, 0);
    var rows = [], i = 0, left = u[0].count, covered = 0;
    for (var d = 0; d < days; d += 1) {
      var when = new Date(today.getTime() + d * 86400000);
      var budget = perDay, parts = [];
      while (budget > 0 && i < u.length) {
        var take = Math.min(budget, left);
        parts.push({ unit: u[i], n: take });
        budget -= take; covered += take; left -= take;
        if (left === 0) { i += 1; if (i < u.length) left = u[i].count; }
      }
      if (!parts.length) break;
      rows.push({ date: when, parts: parts, today: d === 0 });
      if (i >= u.length) break;
    }

    var total = u.reduce(function (n, x) { return n + x.count; }, 0);
    var coveredChapters = {};
    rows.forEach(function (r) { r.parts.forEach(function (p) { coveredChapters[p.unit.bank.id + p.unit.chapter] = 1; }); });

    summary.hidden = false;
    summary.innerHTML = ''
      + '<div class="plan-cell"><b>' + esc(rows.length) + '</b><i>days planned</i></div>'
      + '<div class="plan-cell"><b>' + esc(perDay) + '</b><i>questions a day, your number</i></div>'
      + '<div class="plan-cell"><b>' + esc(Object.keys(coveredChapters).length) + '</b><i>chapters reached</i></div>';

    daysBox.innerHTML = rows.map(function (r) {
      var body = r.parts.map(function (p) {
        return '<p class="plan-chapter">' + esc(p.unit.chapter) + ' <span class="plan-count">' + esc(p.n) + '</span></p>'
          + '<p class="plan-bank">' + esc(p.unit.bank.label) + ' &middot; <a href="' + esc(p.unit.bank.href) + '">open the bank</a></p>';
      }).join('');
      return '<div class="plan-day' + (r.today ? ' is-today' : '') + '">'
        + '<div class="plan-day-h"><span class="plan-date">' + esc(fmtDate(r.date)) + '</span>'
        + '<span class="plan-count">' + esc(r.parts.reduce(function (n, p) { return n + p.n; }, 0)) + ' questions</span></div>'
        + body + '</div>';
    }).join('');

    empty.hidden = true;
    var short = total - covered;
    note.textContent = short > 0
      ? 'Your numbers cover ' + covered + ' of the ' + total + ' questions in the chapters you picked. '
        + short + ' are left beyond your date: raise the questions a day, add days, or drop chapters.'
      : 'All ' + total + ' questions in the chapters you picked fit inside your date at your own pace.';
  }

  buildBtn.addEventListener('click', plan);
  dateEl.addEventListener('change', function () {
    if (!perEl.dataset.touched) perEl.value = suggestion() || '';
  });
  perEl.addEventListener('input', function () { perEl.dataset.touched = '1'; });
  bankEl.addEventListener('change', function () {
    buildPicker();
    if (!perEl.dataset.touched) perEl.value = suggestion() || '';
  });
  pickBox.addEventListener('change', function () {
    if (!perEl.dataset.touched) perEl.value = suggestion() || '';
  });

  /* the bank picker, from the generated data so it can never drift */
  bankEl.innerHTML = ['<option value="all">All banks</option>'].concat(TOPICS.map(function (b) {
    return '<option value="' + esc(b.id) + '">' + esc(b.label) + '</option>';
  })).join('');

  /* a date from the home page, or two weeks out, which he can change */
  var q = new URLSearchParams(location.search);
  if (q.get('date') && /^\d{4}-\d{2}-\d{2}$/.test(q.get('date'))) {
    dateEl.value = q.get('date');
  } else {
    var soon = new Date();
    soon.setDate(soon.getDate() + 14);
    dateEl.value = soon.toISOString().slice(0, 10);
  }
  if (q.get('perDay') && +q.get('perDay') > 0) { perEl.value = +q.get('perDay'); perEl.dataset.touched = '1'; }

  buildPicker();
  if (!perEl.value) perEl.value = suggestion() || '';
  if (q.get('date') || q.get('perDay')) plan();
})();
