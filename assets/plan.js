/* NEXAMED study plan. Data: /assets/plan-topics.js (generated from the banks).
   The student picks the lectures, sets the order, sets the date and the
   questions a day; the page follows his choices. Weakest-first is only the
   suggested order, which he can accept in one tap or reorder himself. */
(function () {
  'use strict';
  var TOPICS = window.NX_PLAN_TOPICS || [];
  var dateEl = document.getElementById('planDate');
  var perEl = document.getElementById('planPerDay');
  var buildBtn = document.getElementById('planBuild');
  var chooseBox = document.getElementById('planChapters');
  var orderBox = document.getElementById('planOrder');
  var orderWrap = document.getElementById('planOrderWrap');
  var resetBtn = document.getElementById('planWeakest');
  var daysBox = document.getElementById('planDays');
  var summary = document.getElementById('planSummary');
  var empty = document.getElementById('planEmpty');
  var note = document.getElementById('planNote');
  if (!dateEl || !buildBtn) return;

  var SAVE = 'nexamed.plan.v1';
  var selected = {};      /* lecture key -> true */
  var chapterOrder = [];  /* 'bank::chapter' in the student's order */

  function store(key) {
    try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { return {}; }
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function lkey(b, c, l) { return b + '::' + c + '::' + l; }
  function ckey(b, c) { return b + '::' + c; }

  function bankStats(bank) {
    var s = store(bank.store), answered = s.answered || {};
    var ids = Object.keys(answered), ok = 0;
    ids.forEach(function (id) { if (answered[id] && answered[id].correct === true) ok += 1; });
    return { done: ids.length, acc: ids.length ? ok / ids.length : 0 };
  }
  function weightOf(bank) {
    var st = bankStats(bank);
    return st.done === 0 ? 1.05 : (1 - st.acc) + 0.15;
  }

  /* every chapter with its lectures, in the site's own order */
  function allChapters() {
    var out = [];
    TOPICS.forEach(function (b) {
      b.chapters.forEach(function (c) {
        out.push({ bank: b, chapter: c, key: ckey(b.id, c.name), weight: weightOf(b) });
      });
    });
    return out;
  }
  function chapterByKey(k) {
    var all = allChapters();
    for (var i = 0; i < all.length; i += 1) if (all[i].key === k) return all[i];
    return null;
  }

  function selectAll(on) {
    selected = {};
    if (on) allChapters().forEach(function (c) {
      c.chapter.lectures.forEach(function (l) { selected[lkey(c.bank.id, c.chapter.name, l.name)] = 1; });
    });
    syncBoxes();
  }
  function chapterSelected(c) {
    return c.chapter.lectures.filter(function (l) { return selected[lkey(c.bank.id, c.chapter.name, l.name)]; }).length;
  }

  function suggestedOrder() {
    return allChapters().filter(function (c) { return chapterSelected(c) > 0; })
      .sort(function (a, b) { return b.weight - a.weight || b.chapter.count - a.chapter.count; })
      .map(function (c) { return c.key; });
  }

  function chosenUnits() {
    /* the chapters he kept, in his order, each with the lectures he ticked */
    var out = [];
    chapterOrder.forEach(function (k) {
      var c = chapterByKey(k);
      if (!c) return;
      var lecs = c.chapter.lectures.filter(function (l) { return selected[lkey(c.bank.id, c.chapter.name, l.name)]; });
      if (!lecs.length) return;
      lecs.forEach(function (l) {
        out.push({ bank: c.bank, chapter: c.chapter.name, lecture: l.name, count: l.count });
      });
    });
    return out;
  }

  function totalOf(units) {
    return units.reduce(function (n, u) { return n + u.count; }, 0);
  }

  function dayCount() {
    if (!dateEl.value) return 0;
    var target = new Date(dateEl.value + 'T12:00:00');
    var today = new Date(); today.setHours(12, 0, 0, 0);
    if (target < today) return 0;
    return Math.floor((target - today) / 86400000) + 1;
  }

  function suggestion() {
    var d = dayCount();
    var t = totalOf(chosenUnits());
    return d ? Math.max(1, Math.ceil(t / d)) : 0;
  }

  function renderChoose() {
    chooseBox.innerHTML = TOPICS.map(function (b) {
      var chapters = b.chapters.map(function (c) {
        var ck = ckey(b.id, c.name);
        var mine = c.lectures.map(function (l) { return lkey(b.id, c.name, l.name); });
        var all = mine.every(function (k) { return selected[k]; });
        var lecs = c.lectures.map(function (l) {
          var k = lkey(b.id, c.name, l.name);
          return '<label class="plan-pick plan-pick--lec"><input type="checkbox" data-lec="' + esc(k) + '"' + (selected[k] ? ' checked' : '') + '>'
            + '<span>' + esc(l.name) + '</span><i>' + esc(l.count) + '</i></label>';
        }).join('');
        return '<div class="plan-chapter-block">'
          + '<label class="plan-pick plan-pick--ch"><input type="checkbox" data-ch="' + esc(ck) + '"' + (all ? ' checked' : '') + '>'
          + '<span>' + esc(c.name) + '</span><i>' + esc(c.count) + '</i></label>'
          + (c.lectures.length > 1 ? '<details class="plan-lecs"><summary>' + c.lectures.length + ' lectures</summary>' + lecs + '</details>' : '')
          + '</div>';
      }).join('');
      return '<details class="plan-pickgroup" data-bank="' + esc(b.id) + '">'
        + '<summary>' + esc(b.label) + ' <i>' + esc(b.total) + ' questions</i></summary>'
        + '<div class="plan-bank-actions"><button type="button" data-all="' + esc(b.id) + '">Select all</button>'
        + '<button type="button" data-none="' + esc(b.id) + '">None</button></div>'
        + chapters + '</details>';
    }).join('');
  }

  function syncBoxes() {
    chooseBox.querySelectorAll('input[data-lec]').forEach(function (el) {
      el.checked = !!selected[el.getAttribute('data-lec')];
    });
    chooseBox.querySelectorAll('input[data-ch]').forEach(function (el) {
      var c = chapterByKey(el.getAttribute('data-ch'));
      if (!c) return;
      el.checked = chapterSelected(c) === c.chapter.lectures.length;
      el.indeterminate = chapterSelected(c) > 0 && !el.checked;
    });
    renderOrder();
  }

  function renderOrder() {
    var list = chapterOrder.map(function (k) { return chapterByKey(k); })
      .filter(function (c) { return c && chapterSelected(c) > 0; });
    if (!list.length) {
      orderBox.innerHTML = '<p class="plan-note">Nothing chosen yet.</p>';
      return;
    }
    orderBox.innerHTML = list.map(function (c, i) {
      var n = c.chapter.lectures.filter(function (l) { return selected[lkey(c.bank.id, c.chapter.name, l.name)]; })
        .reduce(function (a, l) { return a + l.count; }, 0);
      return '<div class="plan-order-row">'
        + '<span class="plan-order-n">' + (i + 1) + '</span>'
        + '<span class="plan-order-t"><b>' + esc(c.chapter.name) + '</b><i>' + esc(c.bank.label) + ' &middot; ' + esc(n) + ' questions</i></span>'
        + '<span class="plan-order-b">'
        + '<button type="button" data-up="' + i + '" aria-label="Move up">&uarr;</button>'
        + '<button type="button" data-down="' + i + '" aria-label="Move down">&darr;</button>'
        + '</span></div>';
    }).join('');
  }

  function fmtDate(d) {
    try { return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }); }
    catch (e) { return d.toDateString(); }
  }

  function plan() {
    var days = dayCount();
    if (!days) {
      note.textContent = dateEl.value ? 'That date has passed. Pick a day from today onward.' : 'Pick a date first.';
      return;
    }
    var units = chosenUnits();
    if (!units.length) { note.textContent = 'Tick at least one lecture.'; return; }
    var perDay = Math.max(1, Math.min(500, parseInt(perEl.value, 10) || suggestion()));
    perEl.value = perDay;

    var today = new Date(); today.setHours(12, 0, 0, 0);
    var rows = [], i = 0, left = units[0].count, covered = 0, usedChapters = {};
    for (var d = 0; d < days && i < units.length; d += 1) {
      var when = new Date(today.getTime() + d * 86400000);
      var budget = perDay, parts = [];
      while (budget > 0 && i < units.length) {
        var take = Math.min(budget, left);
        parts.push({ unit: units[i], n: take });
        budget -= take; covered += take; left -= take;
        if (left === 0) { i += 1; if (i < units.length) left = units[i].count; }
      }
      rows.push({ date: when, parts: parts, today: d === 0 });
    }

    var total = totalOf(units);
    rows.forEach(function (r) { r.parts.forEach(function (p) { usedChapters[p.unit.bank.id + p.unit.chapter] = 1; }); });

    summary.hidden = false;
    summary.innerHTML = ''
      + '<div class="plan-cell"><b>' + esc(rows.length) + '</b><i>days planned</i></div>'
      + '<div class="plan-cell"><b>' + esc(perDay) + '</b><i>questions a day, your number</i></div>'
      + '<div class="plan-cell"><b>' + esc(Object.keys(usedChapters).length) + '</b><i>chapters in the plan</i></div>';

    daysBox.innerHTML = rows.map(function (r) {
      var body = r.parts.map(function (p) {
        return '<p class="plan-chapter">' + esc(p.unit.lecture) + ' <span class="plan-count">' + esc(p.n) + '</span></p>'
          + '<p class="plan-bank">' + esc(p.unit.chapter) + ' &middot; ' + esc(p.unit.bank.label)
          + ' &middot; <a href="' + esc(p.unit.bank.href) + '">open the bank</a></p>';
      }).join('');
      return '<div class="plan-day' + (r.today ? ' is-today' : '') + '">'
        + '<div class="plan-day-h"><span class="plan-date">' + esc(fmtDate(r.date)) + '</span>'
        + '<span class="plan-count">' + esc(r.parts.reduce(function (n, p) { return n + p.n; }, 0)) + ' questions</span></div>'
        + body + '</div>';
    }).join('');

    empty.hidden = true;
    var short = total - covered;
    note.textContent = short > 0
      ? 'Your numbers cover ' + covered + ' of the ' + total + ' questions you picked. '
        + short + ' are left beyond your date: raise the questions a day, add days, or drop lectures.'
      : 'All ' + total + ' questions you picked fit inside your date at your own pace.';
    save();
  }

  function save() {
    try {
      localStorage.setItem(SAVE, JSON.stringify({ date: dateEl.value, perDay: perEl.value, selected: selected, order: chapterOrder }));
    } catch (e) {}
  }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(SAVE) || 'null');
      if (!s) return false;
      selected = s.selected || {};
      chapterOrder = s.order || [];
      if (s.date) dateEl.value = s.date;
      if (s.perDay) { perEl.value = s.perDay; perEl.dataset.touched = '1'; }
      return true;
    } catch (e) { return false; }
  }

  /* events */
  buildBtn.addEventListener('click', plan);
  chooseBox.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.dataset.lec) {
      if (t.checked) selected[t.dataset.lec] = 1; else delete selected[t.dataset.lec];
    } else if (t.dataset.ch) {
      var c = chapterByKey(t.dataset.ch);
      if (c) c.chapter.lectures.forEach(function (l) {
        var k = lkey(c.bank.id, c.chapter.name, l.name);
        if (t.checked) selected[k] = 1; else delete selected[k];
      });
    }
    chapterOrder = chapterOrder.filter(function (k) { return chapterByKey(k) && chapterSelected(chapterByKey(k)) > 0; });
    suggestedOrder().forEach(function (k) { if (chapterOrder.indexOf(k) < 0) chapterOrder.push(k); });
    syncBoxes();
    if (!perEl.dataset.touched) perEl.value = suggestion() || '';
  });
  chooseBox.addEventListener('click', function (ev) {
    var b = ev.target.dataset;
    if (b.all || b.none) {
      var bank = TOPICS.filter(function (x) { return x.id === (b.all || b.none); })[0];
      if (!bank) return;
      bank.chapters.forEach(function (c) {
        c.lectures.forEach(function (l) {
          var k = lkey(bank.id, c.name, l.name);
          if (b.all) selected[k] = 1; else delete selected[k];
        });
      });
      chapterOrder = chapterOrder.filter(function (k) { var c = chapterByKey(k); return c && chapterSelected(c) > 0; });
      suggestedOrder().forEach(function (k) { if (chapterOrder.indexOf(k) < 0) chapterOrder.push(k); });
      syncBoxes();
    }
  });
  orderBox.addEventListener('click', function (ev) {
    var up = ev.target.dataset.up, down = ev.target.dataset.down;
    if (up == null && down == null) return;
    var visible = chapterOrder.filter(function (k) { var c = chapterByKey(k); return c && chapterSelected(c) > 0; });
    var idx = up != null ? +up : +down;
    var key = visible[idx];
    var at = chapterOrder.indexOf(key);
    var swap = up != null ? at - 1 : at + 1;
    if (at < 0 || swap < 0 || swap >= chapterOrder.length) return;
    var tmp = chapterOrder[swap]; chapterOrder[swap] = chapterOrder[at]; chapterOrder[at] = tmp;
    renderOrder();
    save();
  });
  resetBtn.addEventListener('click', function () {
    chapterOrder = suggestedOrder();
    renderOrder();
    save();
  });
  dateEl.addEventListener('change', function () { if (!perEl.dataset.touched) perEl.value = suggestion() || ''; save(); });
  perEl.addEventListener('input', function () { perEl.dataset.touched = '1'; save(); });

  /* boot: restore his plan, or start from everything selected in weakest-first order */
  var restored = load();
  if (!restored || !Object.keys(selected).length) {
    selectAll(true);
    chapterOrder = suggestedOrder();
  } else {
    /* his saved order first, then anything newly selected after it */
    var kept = chapterOrder.filter(function (k) { var c = chapterByKey(k); return c && chapterSelected(c) > 0; });
    suggestedOrder().forEach(function (k) { if (kept.indexOf(k) < 0) kept.push(k); });
    chapterOrder = kept;
  }
  /* the home page hands over the date and the pace, so it is two taps from there */
  var q = new URLSearchParams(location.search);
  if (q.get('date') && /^\d{4}-\d{2}-\d{2}$/.test(q.get('date'))) dateEl.value = q.get('date');
  if (q.get('perDay') && +q.get('perDay') > 0) { perEl.value = +q.get('perDay'); perEl.dataset.touched = '1'; }
  if (!dateEl.value) {
    var soon = new Date(); soon.setDate(soon.getDate() + 14);
    dateEl.value = soon.toISOString().slice(0, 10);
  }
  renderChoose();
  syncBoxes();
  if (!perEl.value) perEl.value = suggestion() || '';
})();
