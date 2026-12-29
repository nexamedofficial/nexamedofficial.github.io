/* NEXAMED study plan. Data: /assets/plan-topics.js (generated from the banks).
   Reads the answers this device already holds, one storage key per bank, the
   same keys the quiz engine writes. */
(function () {
  'use strict';
  var TOPICS = window.NX_PLAN_TOPICS || [];
  var byId = document.getElementById('planDate');
  var sel = document.getElementById('planBank');
  var build = document.getElementById('planBuild');
  var daysBox = document.getElementById('planDays');
  var summary = document.getElementById('planSummary');
  var empty = document.getElementById('planEmpty');
  var note = document.getElementById('planNote');
  if (!byId || !build) return;

  function store(key) {
    try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { return {}; }
  }

  /* one share per bank, then spread over its chapters by size */
  function bankStats(bank) {
    var s = store(bank.store), answered = s.answered || {};
    var ids = Object.keys(answered), ok = 0;
    ids.forEach(function (id) { if (answered[id] && answered[id].correct === true) ok += 1; });
    return { total: bank.total, done: ids.length, ok: ok };
  }

  function dayList(from, to) {
    var out = [], d = new Date(from.getTime());
    while (d <= to) {
      out.push(new Date(d.getTime()));
      d.setDate(d.getDate() + 1);
    }
    return out;
  }

  function fmtDate(d) {
    try {
      return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    } catch (e) { return d.toDateString(); }
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function plan() {
    var value = byId.value;
    if (!value) {
      note.textContent = 'Pick a date first.';
      return;
    }
    var target = new Date(value + 'T12:00:00');
    var today = new Date();
    today.setHours(12, 0, 0, 0);
    if (target < today) {
      note.textContent = 'That date has passed. Pick a day from today onward.';
      return;
    }
    var chosen = sel.value;
    var banks = TOPICS.filter(function (b) { return chosen === 'all' || b.id === chosen; });
    if (!banks.length) { note.textContent = 'Nothing to plan from.'; return; }

    /* every chapter as a unit of work: how many questions are left in it */
    var units = [];
    banks.forEach(function (b) {
      var st = bankStats(b);
      var left = Math.max(0, st.total - st.done);
      var acc = st.done ? st.ok / st.done : 0;
      var untouched = st.done === 0;
      b.chapters.forEach(function (c) {
        var share = b.total ? c.count / b.total : 0;
        var leftHere = Math.round(left * share);
        /* weakest first: a chapter the student is failing weighs more than one
           they have not opened, which weighs more than one they are good at */
        var weight = untouched ? 1.05 : (1 - acc) + 0.15;
        units.push({
          bank: b, chapter: c.name, count: c.count, left: leftHere,
          weight: weight, score: Math.max(1, leftHere) * weight
        });
      });
    });
    units.sort(function (a, b) { return b.score - a.score; });

    var days = dayList(today, target);
    if (days.length > 60) days = days.slice(0, 60);
    var perDay = Math.max(5, Math.ceil(units.reduce(function (n, u) { return n + Math.max(1, u.left); }, 0) / days.length));

    /* every chapter has to land somewhere: a day carries as many as it takes to
       fit them all in, never more than five */
    var perDayChapters = Math.min(5, Math.max(1, Math.ceil(units.length / days.length)));
    var rows = [], i = 0;
    days.forEach(function (d) {
      var list = [];
      for (var k = 0; k < perDayChapters && i < units.length; k += 1) { list.push(units[i]); i += 1; }
      if (!list.length) list.push(units[units.length - 1]);
      rows.push({ date: d, units: list, today: d.getTime() === today.getTime() });
    });

    summary.hidden = false;
    summary.innerHTML = ''
      + '<div class="plan-cell"><b>' + esc(days.length) + '</b><i>days to your date</i></div>'
      + '<div class="plan-cell"><b>' + esc(perDay) + '</b><i>questions a day</i></div>'
      + '<div class="plan-cell"><b>' + esc(units.length) + '</b><i>chapters in the plan</i></div>';

    daysBox.innerHTML = rows.map(function (r) {
      var body = r.units.map(function (u) {
        return '<p class="plan-chapter">' + esc(u.chapter) + '</p>'
          + '<p class="plan-bank">' + esc(u.bank.label) + ' &middot; <a href="' + esc(u.bank.href) + '">open the bank</a></p>';
      }).join('');
      return '<div class="plan-day' + (r.today ? ' is-today' : '') + '">'
        + '<div class="plan-day-h"><span class="plan-date">' + esc(fmtDate(r.date)) + '</span>'
        + '<span class="plan-count">' + esc(perDay) + ' questions</span></div>'
        + body + '</div>';
    }).join('');
    empty.hidden = true;
    note.textContent = 'Built from what this device remembers. Answer in a bank and press the button again to refresh it.';
  }

  build.addEventListener('click', plan);

  /* the bank picker, from the generated data so it can never drift */
  var opts = ['<option value="all">All banks</option>'].concat(TOPICS.map(function (b) {
    return '<option value="' + esc(b.id) + '">' + esc(b.label) + '</option>';
  }));
  sel.innerHTML = opts.join('');
  sel.className = 'plan-field';

  /* a sensible default date: two weeks out, which he can change */
  var soon = new Date();
  soon.setDate(soon.getDate() + 14);
  byId.value = soon.toISOString().slice(0, 10);
})();
