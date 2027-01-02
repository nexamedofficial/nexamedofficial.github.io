/* Per-module question progress, read from the same local store the quiz writes.
   Nothing new is recorded here: it counts what is already saved on this device. */
(function () {
  'use strict';
  if (window.__nxModuleProgress) return;
  window.__nxModuleProgress = 1;
  var BANKS = {
    foundation: { key: 'nexamed.foundation.quiz.progress.v1', total: 455, href: '/foundation-quiz/' },
    cns: { key: 'nexamed.cns.quiz.progress.v1', total: 97, href: '/cns-quiz/' },
    'concept-2': { key: 'nexamed.concept2.quiz.progress.v1', total: 132, href: '/concept-2-quiz/' }
  };
  var YEAR_BANKS = { '1': ['foundation'], '2': ['cns', 'concept-2'], '3': [] };
  var read = function (key) {
    try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (err) { return {}; }
  };
  var stats = function (name) {
    var bank = BANKS[name];
    if (!bank) return null;
    var stored = read(bank.key);
    var answered = stored.answered && typeof stored.answered === 'object' ? stored.answered : {};
    var ids = Object.keys(answered);
    var correct = ids.filter(function (id) { return answered[id] && answered[id].correct; }).length;
    var total = Number(stored.total) || bank.total;
    return { total: total, done: ids.length, correct: correct, wrong: ids.length - correct };
  };
  var sum = function (names) {
    var out = { total: 0, done: 0, correct: 0, wrong: 0, banks: 0 };
    names.forEach(function (name) {
      var s = stats(name);
      if (!s) return;
      out.total += s.total; out.done += s.done; out.correct += s.correct; out.wrong += s.wrong; out.banks += 1;
    });
    return out.banks ? out : null;
  };
  var pct = function (done, total) { return total ? Math.min(100, Math.round(done / total * 1000) / 10) : 0; };
  var bar = function (done, total) {
    return '<span class="progress-bar"><i style="width:' + pct(done, total) + '%"></i></span>';
  };

  /* module page header: done of total, correct, incorrect, and a bar */
  var chips = document.querySelector('.module-hero .meta-chips');
  if (chips) {
    var slug = (location.pathname.match(/\/modules\/([^/]+)\/?$/) || [])[1];
    var s = slug ? stats(slug) : null;
    if (s) {
      var box = document.createElement('div');
      box.className = 'progress-table';
      box.innerHTML =
        '<div class="progress-table-rows">' +
        '<span class="progress-cell"><span class="progress-key">Done</span><b>' + s.done + ' of ' + s.total + '</b></span>' +
        '<span class="progress-cell"><span class="progress-key">Correct</span><b class="is-right">' + s.correct + '</b></span>' +
        '<span class="progress-cell"><span class="progress-key">Incorrect</span><b class="is-wrong">' + s.wrong + '</b></span>' +
        '</div>' + bar(s.done, s.total);
      chips.parentNode.insertBefore(box, chips.nextSibling);
      /* the subject this module's misses pile up in: read from the small index
         file only when there is something wrong to rank, never on a clean page */
      if (s.wrong > 0) {
        (function () {
          var bankKey = BANKS[slug].key;
          var drillHref = BANKS[slug].href + '?status=incorrect';
          var mine = read(bankKey);
          var answered = (mine && mine.answered && typeof mine.answered === 'object') ? mine.answered : {};
          fetch('/assets/subject-index.json?v=1', { cache: 'force-cache' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (idx) {
              if (!idx || !idx.banks || !idx.banks[bankKey]) return;
              var map = idx.banks[bankKey];
              var legend = idx.legend || [];
              var bySubject = {};
              Object.keys(answered).forEach(function (id) {
                var e = answered[id];
                if (!e || e.correct !== false) return;
                var si = map[id];
                if (si === undefined || legend[si] === undefined) return;
                var name = legend[si];
                bySubject[name] = (bySubject[name] || 0) + 1;
              });
              var names = Object.keys(bySubject);
              if (!names.length) return;
              names.sort(function (a, b) { return bySubject[b] - bySubject[a]; });
              var worst = names[0];
              var line = document.createElement('a');
              line.className = 'weakest-subject';
              line.href = drillHref;
              line.innerHTML = 'Weakest subject here: <b>' + worst.replace(/[<>&]/g, '') + '</b> \u00b7 '
                + bySubject[worst] + ' wrong \u2014 drill them';
              box.appendChild(line);
            })
            .catch(function () { /* the count above still stands */ });
        })();
      }
      // the scores of past attempts for this module, newest first
      var stored = read(BANKS[slug].key);
      var exams = Array.isArray(stored.exams) ? stored.exams.slice(0, 3) : [];
      if (exams.length) {
        var list = document.createElement('div');
        list.className = 'attempts';
        list.innerHTML = '<span class="attempts-title">Past attempts</span>' + exams.map(function (e) {
          var when = new Date(e.at);
          var stamp = isNaN(when) ? '' : when.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
          var score = Number(e.score) || 0;
          return '<span class="attempt"><span class="attempt-date">' + stamp + '</span>' +
            '<b>' + (Number(e.correct) || 0) + '/' + (Number(e.total) || 0) + '</b>' +
            '<span class="attempt-pct">' + score + '%</span></span>';
        }).join('');
        box.appendChild(list);
      }
    }
  }

  (function () {
    var st = document.createElement('style');
    st.textContent = '.weakest-subject{display:inline-flex;align-items:center;gap:4px;margin-top:10px;'
      + 'font-size:.8rem;line-height:1.6;color:var(--gold);text-decoration:none;border:1px solid var(--gold);'
      + 'border-radius:999px;padding:4px 11px;background:rgba(196,148,52,.1)}'
      + '.weakest-subject:hover{background:rgba(196,148,52,.2)}'
      + '.weakest-subject b{color:var(--gold)}';
    (document.head || document.documentElement).appendChild(st);
  })();

  /* the module cards on the year pages */
  [].forEach.call(document.querySelectorAll('.grid--modules a.card'), function (card) {
    var m = (card.getAttribute('href') || '').match(/\/modules\/([^/]+)\/?$/);
    var s = m ? stats(m[1]) : null;
    if (!s) return;
    var line = document.createElement('span');
    line.className = 'card-progress';
    line.innerHTML = '<span class="card-progress-text"><b>' + s.done + '</b> of ' + s.total +
      ' <span class="card-progress-split">&middot; ' + s.correct + ' correct &middot; ' + s.wrong + ' wrong</span></span>' +
      bar(s.done, s.total);
    card.appendChild(line);
  });

  /* the year cards on the home page: the same numbers, added up for the year */
  [].forEach.call(document.querySelectorAll('.grid--years a.card'), function (card) {
    var y = (card.getAttribute('href') || '').match(/\/year-(\d)\/?$/);
    var agg = y ? sum(YEAR_BANKS[y[1]] || []) : null;
    if (!agg) return;
    var line = document.createElement('span');
    line.className = 'card-progress';
    line.innerHTML = '<span class="card-progress-text"><b>' + agg.done + '</b> of ' + agg.total +
      ' questions <span class="card-progress-split">&middot; ' + agg.correct + ' correct &middot; ' + agg.wrong + ' wrong</span></span>' +
      bar(agg.done, agg.total);
    card.appendChild(line);
  });
})();
