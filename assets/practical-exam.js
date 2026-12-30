/* NEXAMED practical spot exams. Data: /assets/practical-cns-exams.js (CNS) or
   /assets/practical-<bank>-exams.js (window.NX_PRACTICAL_DATA). Every bank keeps
   its own attempts: the storage keys carry the bank's id, so a GIT attempt and a
   CNS attempt never overwrite each other. */
(function () {
  'use strict';
  var DATA = window.NX_PRACTICAL_DATA || window.NX_PRACTICAL_CNS;
  var mount = document.getElementById('nxExam');
  if (!DATA || !mount) return;
  var BANK = DATA.id || 'cns';
  var LEGACY_KEY = 'nx.practical.' + BANK + '.exam.v1';
  var KEY_PREFIX = 'nx.practical.' + BANK + '.exam.v2.';
  /* every finished attempt is kept, per exam, newest first. The answers are text,
     so twenty of them are a few kilobytes; the cap keeps the browser's storage
     from growing without a limit. */
  var HISTORY_PREFIX = 'nx.practical.' + BANK + '.history.v1.';
  var HISTORY_CAP = 20;
  var state = null, timer = null, filter = 'all';
  var examOpen = false, tickFn = null, lastWrite = 0;

  function $(s, r) { return (r || mount).querySelector(s); }
  function el(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  }

  /* ---------- matching ---------- */
  var STOP = ['the', 'of', 'in', 'and', 'with', 'nerve', 'nerves', 'n', 'artery', 'arteries', 'a',
    'muscle', 'muscles', 'm', 'tract', 'fibers', 'fibres', 'ending', 'endings'];
  var ROMAN = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12' };

  function norm(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[\u2018\u2019\u201b]/g, "'")
      .replace(/[\u2013\u2014]/g, ' ')
      .replace(/[^a-z0-9']+/g, ' ')
      .trim();
  }
  function key(s) {
    return norm(s).split(' ').map(function (w) {
      w = w.replace(/^'+|'+$/g, '');
      return ROMAN[w] || w;
    }).filter(function (w) { return w && STOP.indexOf(w) < 0; }).join(' ');
  }
  function variants(answer) {
    var out = [answer], parts = String(answer).split(/\s*[&—]\s*/);
    if (parts.length > 1) {
      parts.forEach(function (p) {
        if (key(p)) out.push(p);
        var tail = p.replace(/^[a-d]\s*[—–-]\s*/i, '');
        if (tail !== p && key(tail)) out.push(tail);
      });
    }
    var tail2 = String(answer).replace(/^[a-d]\s*[—–-]\s*/i, '');
    if (tail2 !== answer) out.push(tail2);
    return out;
  }
  /* Exact key equality counts at any length, including a single word: a one-word
     answer such as "dendrite" must match a compound model answer that lists it.
     Prefix matching stays limited to variants and to answers of two words or more. */
  /* Singular form, so a plural on one side and not the other still counts as the
     same word ("dendrite" against "dendrites"). Symmetric, so it only ever
     widens a match that already agrees word for word. */
  function sing(k) {
    return k.split(' ').map(function (w) {
      return (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) ? w.slice(0, -1) : w;
    }).join(' ');
  }
  function autoMatch(student, answer) {
    var ks = key(student);
    if (!ks) return false;
    var ss = sing(ks), vs = variants(answer);
    for (var i = 0; i < vs.length; i++) {
      var ka = key(vs[i]);
      if (!ka) continue;
      if (ka === ks || sing(ka) === ss) return true;
      if (i > 0 && ks.split(' ').length >= 2 && ka.indexOf(ks) === 0) return true;
    }
    return false;
  }

  /* ---------- storage ---------- */
  function keyFor(setId) { return KEY_PREFIX + setId; }
  function readSet(setId) {
    try { return JSON.parse(localStorage.getItem(keyFor(setId)) || 'null'); } catch (e) { return null; }
  }
  function write() {
    /* an attempt being reviewed is history, not the open draft: writing it back
       would put a finished attempt under the draft key */
    if (!state || state.archived) return;
    try { localStorage.setItem(keyFor(state.setId), JSON.stringify(state)); } catch (e) {}
  }
  function historyKeyFor(setId) { return HISTORY_PREFIX + setId; }
  function readHistory(setId) {
    try {
      var list = JSON.parse(localStorage.getItem(historyKeyFor(setId)) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }
  function writeHistory(setId, list) {
    try { localStorage.setItem(historyKeyFor(setId), JSON.stringify(list.slice(0, HISTORY_CAP))); } catch (e) {}
  }
  /* a finished attempt goes into the list; nothing already there is touched */
  function archiveAttempt(attempt) {
    var list = readHistory(attempt.setId);
    var entry = {
      id: 'a' + (attempt.submittedAt || Date.now()) + '-' + Math.floor(Math.random() * 100000),
      startedAt: attempt.startedAt || null,
      submittedAt: attempt.submittedAt || Date.now(),
      mode: attempt.mode === 'spot' ? 'spot' : 'end',
      answers: attempt.answers || {},
      marks: attempt.marks || {},
      remainingMs: typeof attempt.remainingMs === 'number' ? attempt.remainingMs : null,
      expired: !!attempt.expired
    };
    list.unshift(entry);
    writeHistory(attempt.setId, list);
    return entry;
  }
  function whenText(ms) {
    if (!ms) return '';
    try {
      return new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }
  function drop(setId) {
    try { localStorage.removeItem(keyFor(setId)); } catch (e) {}
  }
  /* One move of the old shared key into the per-set key it belongs to. */
  function migrateLegacy() {
    try {
      var raw = localStorage.getItem(LEGACY_KEY);
      if (!raw) return;
      var old = JSON.parse(raw);
      if (old && old.setId) {
        var target = keyFor(old.setId);
        if (!localStorage.getItem(target)) localStorage.setItem(target, raw);
      }
      localStorage.removeItem(LEGACY_KEY);
    } catch (e) {}
  }
  function setOf(id) {
    for (var i = 0; i < DATA.sets.length; i++) if (DATA.sets[i].id === id) return DATA.sets[i];
    return null;
  }
  function totalParts(set) {
    return set.spots.reduce(function (a, s) { return a + s.answers.length; }, 0);
  }
  function fmt(ms) {
    if (ms < 0) ms = 0;
    var t = Math.round(ms / 1000), m = Math.floor(t / 60), s = t % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function countOf(saved, set) {
    var c = 0, u = 0, t = 0;
    set.spots.forEach(function (sp) {
      sp.answers.forEach(function (_, i) {
        t++;
        var m = (saved.marks[sp.id] || [])[i];
        if (m === 'c') c++; else if (m !== 'w') u++;
      });
    });
    return { c: c, u: u, t: t, pct: t ? Math.round(c / t * 100) : 0 };
  }
  function score() {
    var set = setOf(state.setId), c = 0, w = 0, u = 0, total = 0;
    set.spots.forEach(function (spot) {
      spot.answers.forEach(function (_, i) {
        total++;
        var m = (state.marks[spot.id] || [])[i];
        if (m === 'c') c++; else if (m === 'w') w++; else u++;
      });
    });
    return { c: c, w: w, u: u, total: total, pct: total ? Math.round(c / total * 100) : 0 };
  }
  function modeLabel(mode) {
    return mode === 'spot' ? 'answers after each spot' : 'answers at the end';
  }

  /* ---------- home ---------- */
  function renderHome() {
    stopTimer();
    examOpen = false; tickFn = null;
    focusMode(false);
    mount.innerHTML = '';
    /* An attempt saved before the clock learned to pause carries a deadline and
       no remaining time of its own. Give it one, once, from that deadline: it
       comes back as a paused attempt, and only one whose time had already run
       out is submitted. */
    for (var i = 0; i < DATA.sets.length; i++) {
      var old = readSet(DATA.sets[i].id);
      if (!old) continue;
      /* an attempt the old engine finished was kept as the one and only draft:
         move it into the history so it is not lost when this version starts */
      if (old.submitted) {
        archiveAttempt(old);
        drop(old.setId);
        continue;
      }
      if (typeof old.remainingMs === 'number') continue;
      old.remainingMs = Math.max(0, (old.endsAt || 0) - Date.now());
      if (old.remainingMs <= 0) { state = old; submit(true); return; }
      old.paused = true;
      try { localStorage.setItem(keyFor(old.setId), JSON.stringify(old)); } catch (e) {}
    }
    DATA.sets.forEach(function (set) {
      var saved = readSet(set.id);
      var card = el('div', 'nx-card');
      card.appendChild(el('h3', null, set.title));
      card.appendChild(el('p', 'nx-meta', set.spots.length + ' spots · ' + totalParts(set) + ' answers · ' + set.minutes + ' minutes'));
      if (saved && !saved.submitted) {
        var left = typeof saved.remainingMs === 'number' ? saved.remainingMs : Math.max(0, saved.endsAt - Date.now());
        card.appendChild(el('p', 'nx-note', 'Attempt in progress · ' + fmt(left) + ' left · ' + modeLabel(saved.mode)));
        var b = el('button', 'button nx-start', 'Resume exam');
        b.onclick = function () {
          state = saved;
          if (typeof state.remainingMs !== 'number') {
            state.remainingMs = Math.max(0, (state.endsAt || 0) - Date.now());
            state.paused = true;
          }
          renderExam();
        };
        card.appendChild(b);
        var d = el('button', 'button secondary nx-start', 'Discard attempt');
        d.onclick = function () {
          if (!confirm('Discard this attempt? Your answers in it will be lost.')) return;
          drop(set.id); renderHome();
        };
        card.appendChild(d);
      } else {
        card.appendChild(modeChoice(set));
      }
      /* every finished attempt is here, newest first, and any of them opens the
         same way the last one does */
      var past = readHistory(set.id);
      if (past.length) {
        var box = el('div', 'nx-hist');
        box.appendChild(el('p', 'nx-hist-t', past.length === 1 ? 'One attempt kept' : past.length + ' attempts kept'));
        past.forEach(function (attempt) {
          var row = el('div', 'nx-hrow');
          var sc = countOf(attempt, set);
          row.appendChild(el('p', 'nx-hwhen', whenText(attempt.submittedAt) + ' · ' + modeLabel(attempt.mode)));
          row.appendChild(el('p', 'nx-hscore', (sc.u
            ? sc.c + ' matched correct · ' + sc.u + ' still to mark'
            : sc.c + ' of ' + sc.t + ' correct · ' + sc.pct + '%') + (attempt.expired ? ' · time ran out' : '')));
          var rev = el('button', 'button secondary nx-hopen', 'Review');
          rev.onclick = function () {
            state = attempt;
            state.archived = true;
            state.setId = set.id;
            renderResult(attempt.expired);
          };
          row.appendChild(rev);
          box.appendChild(row);
        });
        box.appendChild(el('p', 'nx-hist-note', 'The last ' + HISTORY_CAP + ' attempts are kept on this device.'));
        card.appendChild(box);
      }
      mount.appendChild(card);
    });
    /* a route card can open the paper straight into exam mode:
       /practical/git/?start=exam — a saved attempt is still resumed, not replaced */
    var wantedStart = null;
    try { wantedStart = new URLSearchParams(location.search).get('start'); } catch (e) { wantedStart = null; }
    if (wantedStart === 'exam' && DATA.sets.length) {
      var first = DATA.sets[0];
      var open = readSet(first.id);
      if (!open || open.submitted) { start(first, 'end'); return; }
    }
    mount.appendChild(el('p', 'nx-help',
      'Answer every spot in writing. The score is worked out when you submit, never before. ' +
      'The clock stops while you are away and picks up from the same time when you come back.'));
  }

  function modeChoice(set) {
    var wrap = el('div', 'nx-modes');
    wrap.appendChild(el('p', 'nx-modes-t', 'Choose how the answers appear'));
    var opts = [
      ['end', 'Exam mode', 'the answers appear at the end, after you submit'],
      ['spot', 'Study mode', 'each answer appears under the spot once you have written it']
    ];
    var chosen = 'end';
    opts.forEach(function (o, i) {
      var lab = el('label', 'nx-modeopt');
      var inp = el('input');
      inp.type = 'radio'; inp.name = 'nxmode-' + set.id; inp.value = o[0];
      inp.checked = i === 0;
      inp.onchange = function () { if (inp.checked) chosen = o[0]; };
      var txt = el('span');
      txt.appendChild(el('b', null, o[1]));
      txt.appendChild(document.createTextNode(' · ' + o[2]));
      lab.appendChild(inp); lab.appendChild(txt);
      wrap.appendChild(lab);
    });
    var st = el('button', 'button nx-start', 'Start exam');
    st.onclick = function () { start(set, chosen); };
    wrap.appendChild(st);
    return wrap;
  }

  function start(set, mode) {
    state = {
      setId: set.id, idx: 0, startedAt: Date.now(),
      remainingMs: set.minutes * 60000,
      endsAt: Date.now() + set.minutes * 60000,
      paused: false,
      answers: {}, marks: {}, submitted: false, mode: mode === 'spot' ? 'spot' : 'end'
    };
    write();
    renderExam();
  }

  /* ---------- exam ---------- */
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
  /* The clock stops when the student leaves and starts again from the same time
     when they come back. remainingMs is the value that is kept; endsAt is only how
     a running clock is drawn, so a suspended tab can never eat the time. */
  function pauseClock() {
    if (!state || state.submitted || !examOpen || state.paused) return;
    state.remainingMs = Math.max(0, state.endsAt - Date.now());
    state.paused = true;
    stopTimer();
    write();
  }
  function resumeClock() {
    if (!state || state.submitted || !examOpen || !state.paused) return;
    state.endsAt = Date.now() + state.remainingMs;
    state.paused = false;
    write();
    if (tickFn) { stopTimer(); tickFn(); timer = setInterval(tickFn, 1000); }
  }
  function focusMode(on) {
    var sp = document.querySelector('.sp');
    if (sp) sp.classList.toggle('nx-focus', !!on);
  }
  /* a spot may carry one image or several (a slide and a diagram, say) */
  function spotImages(spot) {
    var list = (spot.images && spot.images.length) ? spot.images : (spot.img ? [spot.img] : []);
    return list;
  }
  /* the book's own Arabic note, kept in its own script and direction */
  function noteEl(text) {
    var n = el('p', 'nx-note-ar', text);
    n.setAttribute('dir', 'rtl');
    n.setAttribute('lang', 'ar');
    return n;
  }
  function questionOf(spot, i) {
    var q = (spot.questions || [])[i];
    return q && q.text ? q : null;
  }
  function imageLink(src, alt, cls) {
    var a = el('a', 'nx-open');
    a.href = src; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open full size';
    var img = el('img', cls);
    img.src = src; img.alt = alt; img.loading = 'lazy';
    var wrap = document.createElement('div');
    wrap.appendChild(img); wrap.appendChild(a);
    return wrap;
  }

  function renderExam() {
    stopTimer();
    examOpen = true;
    if (window.NXENG) window.NXENG.hit('attempt', (window.NX_PRACTICAL_DATA && window.NX_PRACTICAL_DATA.id) || location.pathname);
    /* opening the exam always means the student is here: a paused attempt starts
       its clock again from the time it was paused with */
    if (typeof state.remainingMs !== 'number') state.remainingMs = Math.max(0, (state.endsAt || 0) - Date.now());
    if (state.paused) { state.endsAt = Date.now() + state.remainingMs; state.paused = false; write(); }
    var set = setOf(state.setId), spot = set.spots[state.idx];
    mount.innerHTML = '';
    var bar = el('div', 'nx-bar');
    bar.appendChild(el('div', 'nx-bar-t', set.title));
    bar.appendChild(el('div', 'nx-bar-p', 'Spot ' + (state.idx + 1) + ' of ' + set.spots.length + ' · ' + spot.subject));
    bar.appendChild(el('span', 'nx-mode', modeLabel(state.mode)));
    var clock = el('div', 'nx-clock', fmt(state.paused ? state.remainingMs : state.endsAt - Date.now()));
    bar.appendChild(clock);
    mount.appendChild(bar);

    var body = el('div', 'nx-q');
    spotImages(spot).forEach(function (src, k, all) {
      body.appendChild(imageLink(src, set.title + ' spot ' + spot.n + (all.length > 1 ? ' · image ' + (k + 1) : ''), 'nx-img'));
    });

    var saved = state.answers[spot.id] || [];
    var inputs = [];
    spot.answers.forEach(function (a, i) {
      var wrap = el('label', 'nx-field');
      var qq = questionOf(spot, i);
      wrap.appendChild(el('span', 'nx-field-l', qq ? ((qq.label ? qq.label + ') ' : '') + qq.text) : 'Answer ' + (i + 1)));
      var inp = el('input', 'nx-input');
      inp.type = 'text'; inp.autocomplete = 'off'; inp.spellcheck = 'false';
      inp.placeholder = 'Write your answer';
      inp.value = saved[i] || '';
      inputs.push(inp);
      inp.oninput = function () {
        var cur = state.answers[spot.id] || [];
        cur[i] = inp.value; state.answers[spot.id] = cur; write();
        reveal();
      };
      wrap.appendChild(inp);
      body.appendChild(wrap);
    });

    /* Study mode: the spot's model answers appear once every field of this spot
       has something written. Nothing is marked here; the score is still at submit. */
    var ansBox = null;
    if (state.mode === 'spot') {
      ansBox = el('div', 'nx-ans');
      ansBox.appendChild(el('p', 'nx-ans-t', 'Model answer'));
      spot.answers.forEach(function (a, i) {
        var p = el('p');
        var qq = questionOf(spot, i);
        p.appendChild(el('span', 'nx-lab', qq && qq.label ? qq.label : 'Answer ' + (i + 1)));
        if (a.img) {
          var aim = el('img', 'nx-ansimg');
          aim.src = a.img; aim.alt = 'Model answer'; aim.loading = 'lazy';
          p.appendChild(aim);
        } else {
          p.appendChild(el('span', null, a.text));
        }
        ansBox.appendChild(p);
      });
      if (spot.note) ansBox.appendChild(noteEl(spot.note));
      ansBox.style.display = 'none';
      body.appendChild(ansBox);
      /* Study mode: the model answer never appears on its own. The student asks
         for it, after writing, with this button. */
      var showBtn = el('button', 'button secondary nx-show', 'Show model answer');
      showBtn.type = 'button';
      showBtn.onclick = function () { ansBox.style.display = ''; showBtn.style.display = 'none'; };
      body.appendChild(showBtn);
    }
    function reveal() {
      /* nothing is revealed by typing: only the button or submit shows an answer */
      if (!ansBox) return;
      if (ansBox.style.display !== '') ansBox.style.display = 'none';
    }
    reveal();
    mount.appendChild(body);

    var nav = el('div', 'nx-nav');
    var prev = el('button', 'button secondary', 'Back');
    prev.disabled = state.idx === 0;
    prev.onclick = function () { state.idx--; write(); renderExam(); };
    var next = el('button', 'button', state.idx === set.spots.length - 1 ? 'Finish exam' : 'Next spot');
    next.onclick = function () {
      if (state.idx < set.spots.length - 1) { state.idx++; write(); renderExam(); }
      else finish();
    };
    nav.appendChild(prev); nav.appendChild(next);
    mount.appendChild(nav);

    var end = el('button', 'nx-end', 'Finish now');
    end.onclick = finish;
    mount.appendChild(end);

    function tick() {
      var left = state.paused ? state.remainingMs : state.endsAt - Date.now();
      if (!state.paused) {
        state.remainingMs = Math.max(0, left);
        /* the kept value is refreshed as it goes, so a tab that is killed without
           a pagehide still comes back with the time it had */
        if (Date.now() - lastWrite > 5000) { lastWrite = Date.now(); write(); }
      }
      clock.textContent = fmt(left);
      clock.className = 'nx-clock' + (left <= 60000 ? ' is-low' : left <= 300000 ? ' is-warn' : '');
      if (left <= 0 && !state.paused) { stopTimer(); submit(true); }
    }
    tickFn = tick;
    tick();
    timer = setInterval(tick, 1000);
    focusMode(true);
    window.scrollTo(0, 0);
  }

  function finish() {
    var set = setOf(state.setId);
    var answered = 0, parts = 0;
    set.spots.forEach(function (sp) {
      var a = state.answers[sp.id] || [];
      sp.answers.forEach(function (_, i) { parts++; if (String(a[i] || '').trim()) answered++; });
    });
    var msg = 'Submit the exam? ' + answered + ' of ' + parts + ' answers are filled.';
    if (answered < parts) msg += ' You cannot go back and write after this.';
    if (!confirm(msg)) return;
    submit(false);
  }

  function autoMark() {
    var set = setOf(state.setId);
    state.marks = state.marks || {};
    set.spots.forEach(function (sp) {
      var a = state.answers[sp.id] || [], m = state.marks[sp.id] || [];
      sp.answers.forEach(function (ans, i) {
        if (m[i] === 'c' || m[i] === 'w') return;
        m[i] = autoMatch(a[i], ans.text) ? 'c' : null;
      });
      state.marks[sp.id] = m;
    });
  }

  function submit(expired) {
    autoMark();
    state.submitted = true;
    state.submittedAt = Date.now();
    state.expired = !!expired;
    archiveAttempt(state);
    drop(state.setId);
    state.archived = true;
    renderResult(expired);
  }

  /* ---------- result / review ---------- */
  function renderResult(expired) {
    stopTimer();
    examOpen = false; tickFn = null;
    focusMode(true);
    autoMark();
    write();
    var set = setOf(state.setId);
    mount.innerHTML = '';
    var head = el('div', 'nx-res');
    head.appendChild(el('h3', null, set.title + ' · result'));
    var sc = score();
    /* A percentage while answers are still unmarked reads as a grade, so it only
       appears once nothing is left to mark. */
    head.appendChild(el('p', 'nx-score', sc.u
      ? sc.c + ' matched correct · ' + sc.u + ' still to mark'
      : sc.c + ' of ' + sc.total + ' correct · ' + sc.pct + '%'));
    head.appendChild(el('p', 'nx-meta',
      'Matched automatically: ' + sc.c + ' · marked wrong: ' + sc.w + ' · still to mark: ' + sc.u +
      (expired ? ' · time ran out, the exam was submitted for you' : '')));
    mount.appendChild(head);

    var chips = el('div', 'nx-chips');
    [['all', 'All spots'], ['missed', 'Missed only'], ['todo', 'Still to mark']].forEach(function (c) {
      var b = el('button', 'nx-chip' + (filter === c[0] ? ' is-on' : ''), c[1]);
      b.onclick = function () { filter = c[0]; renderResult(); };
      chips.appendChild(b);
    });
    mount.appendChild(chips);

    var list = el('div', 'nx-list');
    set.spots.forEach(function (spot) {
      var a = state.answers[spot.id] || [], m = state.marks[spot.id] || [];
      var missed = spot.answers.some(function (_, i) { return m[i] === 'w'; });
      var todo = spot.answers.some(function (_, i) { return !m[i]; });
      if (filter === 'missed' && !missed) return;
      if (filter === 'todo' && !todo) return;
      var card = el('article', 'nx-rspot' + (missed ? ' is-missed' : ''));
      card.appendChild(el('p', 'nx-rno', spot.subject + ' · spot ' + spot.n));
      spotImages(spot).forEach(function (src, k, all) {
        card.appendChild(imageLink(src, 'spot ' + spot.n + (all.length > 1 ? ' · image ' + (k + 1) : ''), 'nx-img nx-img-sm'));
      });
      if (spot.title) card.appendChild(el('p', 'nx-rnote', spot.title));
      spot.answers.forEach(function (ans, i) {
        var row = el('div', 'nx-part' + (m[i] === 'c' ? ' is-c' : m[i] === 'w' ? ' is-w' : ''));
        var qq = questionOf(spot, i);
        if (qq) {
          var qp = el('p', 'nx-qtext');
          qp.appendChild(el('span', 'nx-lab', qq.label || 'Q'));
          qp.appendChild(el('span', null, qq.text));
          row.appendChild(qp);
        }
        var you = el('p', 'nx-you');
        you.appendChild(el('span', 'nx-lab', 'You'));
        you.appendChild(el('span', null, (a[i] || '').trim() || '—'));
        var keyp = el('p', 'nx-key');
        keyp.appendChild(el('span', 'nx-lab', 'Answer'));
        if (ans.img) {
          var kim = el('img', 'nx-ansimg');
          kim.src = ans.img; kim.alt = 'Model answer'; kim.loading = 'lazy';
          keyp.appendChild(kim);
        } else {
          keyp.appendChild(el('span', null, ans.text));
        }
        row.appendChild(you); row.appendChild(keyp);
        var mk = el('div', 'nx-mark');
        var ok = el('button', 'nx-m' + (m[i] === 'c' ? ' is-on' : ''), '✓ Correct');
        var no = el('button', 'nx-m' + (m[i] === 'w' ? ' is-on' : ''), '✗ Wrong');
        ok.onclick = function () { setMark(spot.id, i, 'c'); };
        no.onclick = function () { setMark(spot.id, i, 'w'); };
        mk.appendChild(ok); mk.appendChild(no);
        if (autoMatch(a[i], ans.text)) mk.appendChild(el('em', 'nx-auto', 'matched automatically'));
        row.appendChild(mk);
        card.appendChild(row);
      });
      if (spot.note) card.appendChild(noteEl(spot.note));
      list.appendChild(card);
    });
    mount.appendChild(list);

    var foot = el('div', 'nx-nav');
    var again = el('button', 'button', 'Retake this exam');
    again.onclick = function () { start(set, state.mode); };
    var back = el('button', 'button secondary', 'Back to the exams');
    back.onclick = renderHome;
    foot.appendChild(again); foot.appendChild(back);
    mount.appendChild(foot);
  }

  function setMark(spotId, i, v) {
    state.marks[spotId] = state.marks[spotId] || [];
    state.marks[spotId][i] = v;
    if (state.archived) {
      /* a mark changed while reviewing a past attempt belongs to that attempt */
      var list = readHistory(state.setId);
      for (var k = 0; k < list.length; k++) if (list[k].id === state.id) list[k].marks = state.marks;
      writeHistory(state.setId, list);
    } else {
      write();
    }
    var scroll = window.scrollY;
    renderResult();
    window.scrollTo(0, scroll);
  }

  /* leaving the page, hiding the tab and locking the phone all stop the clock;
     coming back starts it again from the same time. The interval alone cannot be
     trusted for this: a backgrounded tab has its timers suspended. */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) pauseClock(); else resumeClock();
  });
  window.addEventListener('pagehide', pauseClock);
  window.addEventListener('beforeunload', pauseClock);
  window.addEventListener('pageshow', function () { if (examOpen) resumeClock(); });
  window.addEventListener('focus', function () { if (examOpen) resumeClock(); });

  migrateLegacy();
  renderHome();
})();
