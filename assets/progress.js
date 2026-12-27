/* NEXAMED: the student's own progress.
   Every number comes from the server: the same answers table the board reads,
   grouped by the bank each question belongs to. Nothing is estimated here, and
   nothing is drawn as a zero when there is nothing to show - a new account gets
   a starting state instead. */
(function () {
  var cfg = window.NX_SUPABASE || {};
  var sumEl = document.getElementById('progSummary');
  var listEl = document.getElementById('progList');
  var emptyEl = document.getElementById('progEmpty');
  var noteEl = document.getElementById('progNote');
  var lastEl = document.getElementById('progLast');
  var examEl = document.getElementById('progLastExam');
  var historyWrap = document.getElementById('progHistoryWrap');
  var historyEl = document.getElementById('progHistory');
  if (!listEl) return;

  function token() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf('sb-') !== 0 || k.indexOf('-auth-token') < 0) continue;
        var v = JSON.parse(localStorage.getItem(k) || 'null');
        if (v && v.access_token) return v.access_token;
        if (v && v.currentSession && v.currentSession.access_token) return v.currentSession.access_token;
      }
    } catch (err) { /* unreadable storage */ }
    return '';
  }

  function say(text, kind) {
    if (!noteEl) return;
    noteEl.textContent = text || '';
    noteEl.className = 'prog-note' + (kind ? ' is-' + kind : '');
  }

  function rpc(name, t) {
    return fetch(cfg.url + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { 'apikey': cfg.anonKey, 'Authorization': 'Bearer ' + t, 'Content-Type': 'application/json' },
      body: '{}'
    }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); });
  }

  function pct(part, whole) {
    if (!whole) return 0;
    return Math.round((part / whole) * 100);
  }

  function day(value) {
    if (!value) return '';
    var d = new Date(value);
    if (isNaN(d)) return '';
    try {
      return d.toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short' });
    } catch (err) { return ''; }
  }

  function moduleRow(m) {
    var li = document.createElement('li');
    li.className = 'prog-row';
    var head = document.createElement('div');
    head.className = 'prog-row-head';
    var name = document.createElement('span');
    name.className = 'prog-bank';
    name.textContent = m.bank;
    var count = document.createElement('span');
    count.className = 'prog-count';
    count.textContent = m.answered + ' of ' + m.total;
    head.appendChild(name);
    head.appendChild(count);

    var bar = document.createElement('div');
    bar.className = 'prog-bar';
    var fill = document.createElement('span');
    fill.style.width = pct(m.answered, m.total) + '%';
    bar.appendChild(fill);

    var foot = document.createElement('div');
    foot.className = 'prog-foot';
    var acc = document.createElement('span');
    acc.textContent = m.answered ? pct(m.correct, m.answered) + '% correct' : 'not started';
    foot.appendChild(acc);
    if (m.last_at) {
      var when = document.createElement('span');
      when.className = 'prog-when';
      when.textContent = 'last answered ' + day(m.last_at);
      foot.appendChild(when);
    }

    li.appendChild(head);
    li.appendChild(bar);
    li.appendChild(foot);
    return li;
  }

  function took(seconds) {
    if (seconds === null || seconds === undefined) return '';
    var s = Number(seconds);
    if (!isFinite(s) || s < 0) return '';
    if (s < 60) return s + 's';
    var m = Math.floor(s / 60), r = s % 60;
    return m + ' min' + (r ? ' ' + r + 's' : '');
  }

  function examDate(value) {
    var d = new Date(value);
    if (isNaN(d)) return '';
    try {
      return d.toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric' });
    } catch (err) { return ''; }
  }

  /* the exams this student sat, newest first: the same rows the results screen
     wrote, nothing recomputed */
  var state = { exam: null, session: null };

  /* one line about the most recent thing that happened. The exam wins when it is
     that thing; the session only appears when there is no exam at all, or when
     the student has answered since their last exam. */
  function drawTimeline() {
    if (!examEl || !lastEl) return;
    var exam = state.exam, session = state.session;
    var showExam = false, showSession = false;
    if (exam && session) {
      showExam = exam.day >= session.day;
      showSession = !showExam;
    } else if (exam) {
      showExam = true;
    } else if (session) {
      showSession = true;
    }
    examEl.hidden = !showExam;
    lastEl.hidden = !showSession;
  }

  function drawExams(rows) {
    if (!Array.isArray(rows) || !rows.length) {
      state.exam = null;
      if (historyWrap) historyWrap.hidden = true;
      drawTimeline();
      return;
    }
    var last = rows[0];
    state.exam = { day: cairoDay(last.finished_at), row: last };
    if (examEl) {
      var bits = ['Last exam: ' + last.percent + '% (' + last.correct + ' of ' + last.out_of + ' correct)'];
      bits.push('on ' + examDate(last.finished_at));
      if (last.bank) bits.push(last.bank);
      var d = took(last.duration_seconds);
      if (d) bits.push('took ' + d);
      examEl.textContent = bits.join(' \u00b7 ');
    }
    if (historyWrap && historyEl) {
      historyEl.innerHTML = '';
      rows.slice(0, 6).forEach(function (e) {
        var li = document.createElement('li');
        var bank = document.createElement('span');
        bank.className = 'h-bank';
        bank.textContent = e.bank || 'Exam';
        var pct = document.createElement('span');
        pct.className = 'h-pct';
        pct.textContent = e.percent + '%';
        var when = document.createElement('span');
        when.className = 'h-when';
        when.textContent = examDate(e.finished_at);
        var how = document.createElement('span');
        how.className = 'h-took';
        how.textContent = took(e.duration_seconds);
        var wrong = document.createElement('span');
        wrong.className = 'h-wrong';
        var missedCount = wrongIn(e);
        wrong.textContent = missedCount + ' wrong';
        var fix = document.createElement('a');
        fix.className = 'h-fix';
        fix.textContent = 'احل غلطاتي';
        fix.href = examFixHref(e, missedCount);
        fix.title = missedCount ? 'Work the questions you got wrong in this exam' : 'No wrong answers saved for this exam';
        li.appendChild(bank);
        li.appendChild(pct);
        li.appendChild(wrong);
        li.appendChild(when);
        li.appendChild(how);
        li.appendChild(fix);
        historyEl.appendChild(li);
      });
      historyWrap.hidden = false;
    }
    drawTimeline();
  }

  /* the Cairo day of a timestamp, as a comparable string */
  function cairoDay(value) {
    var d = new Date(value);
    if (isNaN(d)) return '';
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    } catch (err) { return ''; }
  }

  function loadExams(t) {
    return fetch(cfg.url + '/rest/v1/exams?select=*&order=finished_at.desc&limit=6', {
      headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + t }
    }).then(function (r) { return r.ok ? r.json() : []; }).then(drawExams).catch(function () { drawExams([]); });
  }

  async function load() {
    if (!cfg.url || !cfg.anonKey) { say('Progress is being switched on.', 'error'); return; }
    var t = window.NXSession ? await window.NXSession.token() : token();
    loadMissed(t);
    if (!t) { say('Sign in to see your progress.', 'error'); return; }
    say('Loading your progress…');
    var summary, rows;
    /* the exam rows carry a wrong count and a button into those questions, and
       that button reads the saved answers, so the answers land first */
    fetch(cfg.url + '/rest/v1/answers?select=question_id,selected,correct,at&correct=eq.false&order=at.desc&limit=400', {
      headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + t }
    }).then(function (r) { return r.ok ? r.json() : []; })
      .catch(function () { return []; })
      .then(function (list) { lastAnswers = Array.isArray(list) ? list : []; return loadExams(t); });
    try {
      var out = await Promise.all([rpc('nx_summary', t), rpc('nx_progress', t)]);
      summary = out[0] && out[0][0];
      rows = out[1] || [];
    } catch (err) {
      say('Your progress could not be loaded just now. Try again in a moment.', 'error');
      return;
    }
    say('');

    if (!summary) { say('Your progress could not be loaded just now.', 'error'); return; }

    if (!summary.answered) {
      if (emptyEl) emptyEl.hidden = false;
      if (sumEl) sumEl.hidden = true;
      if (lastEl) lastEl.hidden = true;
      listEl.innerHTML = '';
      rows.filter(function (m) { return m.answered > 0; }).forEach(function (m) { listEl.appendChild(moduleRow(m)); });
      return;
    }

    if (emptyEl) emptyEl.hidden = true;
    if (sumEl) {
      sumEl.hidden = false;
      sumEl.innerHTML = '';
      function cell(value, label, gold) {
        var box = document.createElement('div');
        box.className = 'prog-cell' + (gold ? ' is-gold' : '');
        var b = document.createElement('b');
        b.textContent = value;
        var i = document.createElement('i');
        i.textContent = label;
        box.appendChild(b);
        box.appendChild(i);
        return box;
      }
      sumEl.appendChild(cell(summary.answered + ' of ' + summary.total, 'questions answered'));
      sumEl.appendChild(cell(pct(summary.correct, summary.answered) + '%', 'correct'));
      sumEl.appendChild(cell(summary.streak > 0 ? summary.streak : '0', 'day streak', summary.streak > 0));
      sumEl.appendChild(cell(summary.rank ? '#' + summary.rank : '-', summary.players > 1 ? 'of ' + summary.players + ' on the board' : 'on the board'));
    }

    if (lastEl) {
      if (summary.last_day && summary.last_day_answered) {
        var d = new Date(summary.last_day);
        var nice = isNaN(d) ? '' : d.toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', year: 'numeric' });
        lastEl.textContent = 'Last session, ' + nice + ': ' + summary.last_day_correct + ' of ' + summary.last_day_answered + ' correct (' + pct(summary.last_day_correct, summary.last_day_answered) + '%).';
        state.session = { day: cairoDay(summary.last_day) };
      } else {
        state.session = null;
      }
      drawTimeline();
    }

    listEl.innerHTML = '';
    rows.filter(function (m) { return m.answered > 0; }).forEach(function (m) { listEl.appendChild(moduleRow(m)); });

    var untouched = rows.filter(function (m) { return !m.answered; });
    if (untouched.length) {
      var divider = document.createElement('li');
      divider.className = 'prog-divider';
      divider.textContent = 'Not started yet';
      listEl.appendChild(divider);
      untouched.forEach(function (m) { listEl.appendChild(moduleRow(m)); });
    }
  }

  /* ==========================================================================
     The questions he got wrong.

     Two sources, merged: this device (every bank keeps its own answers under
     its own progress key) and the account (the answers table, the same rows
     the board counts). A question appears once, with its newest answer, and it
     leaves the list as soon as that newest answer is a right one.
     ========================================================================== */
  var missedWrap = document.getElementById('progMissed');
  var missedListEl = document.getElementById('missedList');
  var missedCountEl = document.getElementById('missedCount');
  var missedActionsEl = document.getElementById('missedActions');
  var missedNoteEl = document.getElementById('missedNote');
  var MAX_CARDS = 40;

  /* one entry per bank: where its answers are kept, the file that holds its
     questions, the variable that file sets, and the page that runs it */
  var BANKS = [
    { key: 'id1', label: 'ID1', storage: 'nexamed.id1.quiz.progress.v1', file: '/assets/id1-questions.js', global: 'QUIZ_QUESTIONS', page: '/id1-quiz/', match: /^id1-b/ },
    { key: 'id1past', label: 'ID1 past papers', storage: 'nexamed.id1.past.progress.v1', file: '/assets/id1-past-questions.js', global: 'QUIZ_QUESTIONS', page: '/id1-quiz/past/', match: /^id1past-/ },
    { key: 'foundation', label: 'Foundation', storage: 'nexamed.foundation.quiz.progress.v1', file: '/assets/foundation-questions.js', global: 'FOUNDATION_QUESTIONS', page: '/foundation-quiz/', match: /^end-20/ },
    { key: 'cns', label: 'CNS', storage: 'nexamed.cns.quiz.progress.v1', file: '/assets/cns-questions.js', global: 'QUIZ_QUESTIONS', page: '/cns-quiz/', match: /^cns-/ },
    { key: 'concept2', label: 'Concept 2', storage: 'nexamed.concept2.quiz.progress.v1', file: '/assets/concept-2-questions.js', global: 'CONCEPT2_QUESTIONS', page: '/concept-2-quiz/', match: /^c2:/ },
    { key: 'tropical', label: 'Tropical', storage: 'nexamed.tropical.quiz.progress.v1', file: '/assets/tropical-questions.js', global: 'QUIZ_QUESTIONS', page: '/tropical-quiz/', match: /^trp-/ },
    { key: 'tropicalEnd', label: 'Tropical · end bank', storage: 'nexamed.tropical.end.quiz.progress.v1', file: '/assets/tropical-end-bank-questions.js', global: 'QUIZ_QUESTIONS', page: '/tropical-quiz/end/', match: /^tmend-/ },
    { key: 'tropicalWagdy', label: 'Tropical · Wagdy', storage: 'nexamed.tropical.wagdy.quiz.progress.v1', file: '/assets/tropical-end-wagdy-questions.js', global: 'QUIZ_QUESTIONS', page: '/tropical-quiz/wagdy/', match: /^wagdy-/ },
    { key: 'general', label: 'General', storage: 'nexamed.general.quiz.progress.v1', file: '/assets/general-questions.js', global: 'GENERAL_BLOCKS', blocks: true, page: '/foundation-quiz/general/', match: /^alpha-/ }
  ];
  /* the bank names the exam rows carry, from the quiz engine's own naming */
  var EXAM_BANK = { 'ID1': 'id1', 'CNS': 'cns', 'Concept 2': 'concept2', 'Foundation': 'foundation', 'Tropical': 'tropical', 'General': 'general' };
  var lastAnswers = [];

  function bankOf(id) {
    for (var i = 0; i < BANKS.length; i += 1) if (BANKS[i].match.test(String(id))) return BANKS[i];
    return null;
  }
  function bankByKey(key) {
    for (var i = 0; i < BANKS.length; i += 1) if (BANKS[i].key === key) return BANKS[i];
    return null;
  }
  function points(value) {
    if (Array.isArray(value)) return value.filter(function (x) { return x; });
    if (typeof value === 'string' && value.trim()) {
      return value.split(/\u2022|\n/).map(function (x) { return x.trim(); }).filter(Boolean);
    }
    return [];
  }
  function optionText(q, label) {
    var list = q && q.options ? q.options : [];
    for (var i = 0; i < list.length; i += 1) if (list[i].label === label) return label + ') ' + list[i].text;
    return String(label);
  }
  function rightLabels(q) {
    if (q && Array.isArray(q.correctLabels) && q.correctLabels.length) return q.correctLabels;
    return q && q.correctLabel ? [q.correctLabel] : [];
  }

  /* everything this device remembers, bank by bank */
  function deviceWrong() {
    var out = [];
    try {
      for (var i = 0; i < localStorage.length; i += 1) {
        var key = localStorage.key(i);
        if (!key || !/^nexamed\..*progress\.v1$/.test(key)) continue;
        var bank = null;
        for (var b = 0; b < BANKS.length; b += 1) if (BANKS[b].storage === key) bank = BANKS[b];
        var store = JSON.parse(localStorage.getItem(key) || '{}') || {};
        var answered = store.answered || {};
        Object.keys(answered).forEach(function (id) {
          var e = answered[id];
          if (!e || e.correct !== false) return;
          out.push({ id: id, selected: e.selected, at: e.at || '', bank: bank ? bank.key : '' });
        });
      }
    } catch (err) { /* storage off: the account list still shows */ }
    return out;
  }

  /* everything the account remembers */
  function serverWrong(rows) {
    return (Array.isArray(rows) ? rows : []).filter(function (r) {
      return r && r.question_id && r.correct === false;
    }).map(function (r) {
      return { id: String(r.question_id), selected: r.selected, at: r.at || '', bank: '' };
    });
  }

  /* one entry per question: the newest answer wins, so a question answered
     right after a wrong one drops off the list */
  function mergeWrong(a, b) {
    var map = {};
    a.concat(b).forEach(function (item) {
      var when = Date.parse(item.at) || 0;
      var had = map[item.id];
      if (!had) { map[item.id] = { id: item.id, selected: item.selected, at: item.at, when: when, bank: item.bank }; return; }
      if (when >= had.when) { had.selected = item.selected; had.at = item.at; had.when = when; }
      if (!had.bank && item.bank) had.bank = item.bank;
    });
    return Object.keys(map).map(function (id) { return map[id]; }).sort(function (x, y) { return y.when - x.when; });
  }

  /* one bank's questions, loaded once and only when it has something to show */
  function loadBank(bank) {
    if (bank.questions) return Promise.resolve(bank.questions);
    if (bank.loading) return bank.loading;
    bank.loading = new Promise(function (resolve) {
      var done = function () {
        var raw = window[bank.global];
        var list = bank.blocks && Array.isArray(raw)
          ? raw.reduce(function (all, b) { return all.concat(Array.isArray(b && b.questions) ? b.questions : []); }, [])
          : (Array.isArray(raw) ? raw : []);
        bank.questions = {};
        list.forEach(function (q) { if (q && q.id) bank.questions[q.id] = q; });
        resolve(bank.questions);
      };
      try { delete window[bank.global]; } catch (err) { window[bank.global] = undefined; }
      var tag = document.createElement('script');
      tag.src = bank.file;
      tag.onload = done;
      tag.onerror = function () { bank.questions = {}; resolve({}); };
      document.head.appendChild(tag);
    });
    return bank.loading;
  }

  function say2(text) { if (missedNoteEl) missedNoteEl.textContent = text || ''; }

  function drawMissed(serverRows) {
    if (!missedWrap || !missedListEl) return;
    lastAnswers = Array.isArray(serverRows) ? serverRows : lastAnswers;
    var wrong = mergeWrong(deviceWrong(), serverWrong(serverRows));
    if (!wrong.length) {
      missedWrap.hidden = true;
      return;
    }
    missedWrap.hidden = false;
    if (missedCountEl) missedCountEl.textContent = String(wrong.length);

    /* the buttons that work the wrong answers: one per bank, straight into
       that bank's own page */
    /* the id decides the bank; the storage key it came from is only a fallback,
       because a device can hold another bank's ids under a stale key */
    var bankFor = function (item) { return bankOf(item.id) || (item.bank ? bankByKey(item.bank) : null); };
    var perBank = {};
    wrong.forEach(function (item) {
      var bank = bankFor(item);
      var key = bank ? bank.key : 'other';
      if (!perBank[key]) perBank[key] = { bank: bank, ids: [] };
      perBank[key].ids.push(item.id);
    });
    if (missedActionsEl) {
      missedActionsEl.innerHTML = '';
      Object.keys(perBank).forEach(function (key) {
        var group = perBank[key];
        if (!group.bank) return;
        var a = document.createElement('a');
        a.href = group.bank.page + '?wrong=1';
        a.textContent = 'راجع اللي غلطت فيه · ' + group.bank.label + ' (' + group.ids.length + ')';
        missedActionsEl.appendChild(a);
      });
    }

    var shown = wrong.slice(0, MAX_CARDS);
    var banks = [];
    shown.forEach(function (item) {
      var bank = bankFor(item);
      if (bank && banks.indexOf(bank) === -1) banks.push(bank);
    });
    missedListEl.innerHTML = '';
    say2(banks.length ? 'Loading the questions…' : '');
    Promise.all(banks.map(loadBank)).then(function () {
      missedListEl.innerHTML = '';
      var drawn = 0;
      shown.forEach(function (item) {
        var bank = bankFor(item);
        var q = bank && bank.questions ? bank.questions[item.id] : null;
        if (!q) return;
        item.index = drawn;
        missedListEl.appendChild(missedCard(bank, q, item));
        drawn += 1;
      });
      var rest = wrong.length - drawn;
      say2(rest > 0 ? 'Showing the newest ' + drawn + ' of ' + wrong.length + ' wrong answers.' : '');
    });
  }

  function missedCard(bank, q, item) {
    var li = document.createElement('li');
    li.className = 'missed-card';

    var row = document.createElement('button');
    row.type = 'button';
    row.className = 'missed-row';
    row.setAttribute('aria-expanded', 'false');

    var num = document.createElement('span');
    num.className = 'missed-num';
    num.textContent = String(item.index + 1);
    row.appendChild(num);

    var body = document.createElement('span');
    body.className = 'missed-body';

    /* one line of the stem, never two: the list is for scanning, the whole
       question opens when the row is tapped */
    var stem = document.createElement('span');
    stem.className = 'missed-stem';
    stem.textContent = q.stem || q.question || '';
    stem.title = q.stem || '';
    body.appendChild(stem);

    var meta = document.createElement('span');
    meta.className = 'missed-meta';
    [bank.label, q.block || ''].forEach(function (text, at) {
      if (!text) return;
      var badge = document.createElement('span');
      badge.className = 'missed-badge' + (at ? ' is-block' : '');
      badge.textContent = text;
      meta.appendChild(badge);
    });
    var picked = Array.isArray(item.selected) ? item.selected : [item.selected];
    var mine = document.createElement('span');
    mine.className = 'missed-ans missed-mine';
    mine.textContent = 'You: ' + (picked.map(function (label) { return optionText(q, label); }).join(' · ') || 'unanswered');
    var right = document.createElement('span');
    right.className = 'missed-ans missed-right';
    right.textContent = 'Right: ' + rightLabels(q).map(function (label) { return optionText(q, label); }).join(' · ');
    meta.appendChild(mine);
    meta.appendChild(right);
    body.appendChild(meta);
    row.appendChild(body);

    var chev = document.createElement('span');
    chev.className = 'missed-chev';
    chev.setAttribute('aria-hidden', 'true');
    chev.textContent = '\u203a';
    row.appendChild(chev);

    var more = document.createElement('div');
    more.className = 'missed-more';
    more.hidden = true;

    var built = false;
    var buildMore = function () {
      if (built) return;
      built = true;
      var full = document.createElement('p');
      full.className = 'missed-full';
      full.textContent = q.stem || q.question || '';
      more.appendChild(full);

      var opts = document.createElement('div');
      opts.className = 'missed-options';
      var correct = rightLabels(q);
      (q.options || []).forEach(function (option) {
        var line = document.createElement('div');
        line.className = 'missed-opt' + (correct.indexOf(option.label) !== -1 ? ' is-right' : '') + (picked.indexOf(option.label) !== -1 && correct.indexOf(option.label) === -1 ? ' is-mine' : '');
        line.textContent = optionText(q, option.label);
        opts.appendChild(line);
      });
      more.appendChild(opts);

      var ex = q.explanation || {};
      var why = points(ex.right).concat(points(ex.correctRationale));
      if (why.length) {
        var exp = document.createElement('p');
        exp.className = 'missed-exp';
        exp.textContent = 'Explanation: ' + why.join(' ');
        more.appendChild(exp);
      }
      var keys = points(ex.keyPoints).concat(points(ex.keyPoint));
      if (keys.length) {
        var key = document.createElement('p');
        key.className = 'missed-key';
        key.textContent = 'Key point: ' + keys.join(' · ');
        more.appendChild(key);
      }
      var open = document.createElement('p');
      open.className = 'missed-open';
      var a = document.createElement('a');
      a.href = bank.page + '?q=' + encodeURIComponent(q.id);
      a.textContent = 'Open this question \u2192';
      open.appendChild(a);
      more.appendChild(open);
    };

    row.addEventListener('click', function () {
      var open = more.hidden;
      if (open) buildMore();
      more.hidden = !open;
      row.setAttribute('aria-expanded', String(open));
      li.classList.toggle('is-open', open);
    });

    li.appendChild(row);
    li.appendChild(more);
    return li;
  }

  /* how many answers in one exam were wrong: the screen's own "wrong answered",
     answered minus correct; older rows without an answered count fall back to
     everything that was not correct */
  function wrongIn(exam) {
    if (!exam) return 0;
    var answered = exam.answered;
    if (answered === null || answered === undefined) answered = exam.out_of;
    var wrong = Number(answered || 0) - Number(exam.correct || 0);
    return wrong > 0 ? wrong : 0;
  }

  /* the questions an exam got wrong: the answers saved between its start and
     its finish. Without those times the button falls back to the bank's whole
     wrong set, which is still every question he missed there. */
  function examIds(exam) {
    var bank = bankByKey(EXAM_BANK[exam && exam.bank] || '');
    var start = Date.parse(exam && exam.started_at);
    var end = Date.parse(exam && exam.finished_at);
    if (!isFinite(start) || !isFinite(end) || end < start) return [];
    var slack = 120000;
    return (lastAnswers || []).filter(function (r) {
      var at = Date.parse(r && r.at);
      if (!isFinite(at)) return false;
      return at >= start - slack && at <= end + slack && r.correct === false;
    }).map(function (r) { return String(r.question_id); }).filter(function (id) {
      return !bank || bank.match.test(id);
    });
  }

  function examFixHref(exam, count) {
    var bank = bankByKey(EXAM_BANK[exam && exam.bank] || '');
    var ids = examIds(exam);
    if (bank && ids.length) return bank.page + '?ids=' + encodeURIComponent(ids.join(','));
    if (bank) return bank.page + '?wrong=1';
    return count ? '/id1-quiz/?wrong=1' : '#progMissed';
  }

  function loadMissed(t) {
    drawMissed([]);
    if (!t || !cfg.url || !cfg.anonKey) return;
    fetch(cfg.url + '/rest/v1/answers?select=question_id,selected,correct,at&correct=eq.false&order=at.desc&limit=400', {
      headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + t }
    }).then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) { drawMissed(rows); })
      .catch(function () { /* the device list is already on screen */ });
  }

  load();

})();
