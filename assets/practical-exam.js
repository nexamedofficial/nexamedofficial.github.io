/* NEXAMED practical spot exams. Data: /assets/practical-cns-exams.js */
(function () {
  'use strict';
  var DATA = window.NX_PRACTICAL_CNS;
  var mount = document.getElementById('nxExam');
  if (!DATA || !mount) return;
  var LEGACY_KEY = 'nx.practical.cns.exam.v1';
  var KEY_PREFIX = 'nx.practical.cns.exam.v2.';
  var state = null, timer = null, filter = 'all';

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
    try { localStorage.setItem(keyFor(state.setId), JSON.stringify(state)); } catch (e) {}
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
    focusMode(false);
    mount.innerHTML = '';
    /* A draft whose time ran out is submitted before anything else is drawn. */
    for (var i = 0; i < DATA.sets.length; i++) {
      var expired = readSet(DATA.sets[i].id);
      if (expired && !expired.submitted && expired.endsAt <= Date.now()) { state = expired; submit(true); return; }
    }
    DATA.sets.forEach(function (set) {
      var saved = readSet(set.id);
      var card = el('div', 'nx-card');
      card.appendChild(el('h3', null, set.title));
      card.appendChild(el('p', 'nx-meta', set.spots.length + ' spots · ' + totalParts(set) + ' answers · ' + set.minutes + ' minutes'));
      if (saved && !saved.submitted) {
        var left = Math.max(0, saved.endsAt - Date.now());
        card.appendChild(el('p', 'nx-note', 'Attempt in progress · ' + fmt(left) + ' left · ' + modeLabel(saved.mode)));
        var b = el('button', 'button nx-start', 'Resume exam');
        b.onclick = function () { state = saved; renderExam(); };
        card.appendChild(b);
        var d = el('button', 'button secondary nx-start', 'Discard attempt');
        d.onclick = function () {
          if (!confirm('Discard this attempt? Your answers in it will be lost.')) return;
          drop(set.id); renderHome();
        };
        card.appendChild(d);
      } else if (saved && saved.submitted) {
        var s = countOf(saved, set);
        card.appendChild(el('p', 'nx-note', 'Last attempt: ' + (s.u
          ? s.c + ' matched correct · ' + s.u + ' still to mark'
          : s.c + ' of ' + s.t + ' correct · ' + s.pct + '%') + ' · ' + modeLabel(saved.mode)));
        var r = el('button', 'button nx-start', 'Review that attempt');
        r.onclick = function () { state = saved; renderResult(); };
        card.appendChild(r);
        var a = el('button', 'button secondary nx-start', 'Start again');
        a.onclick = function () { start(set, 'end'); };
        card.appendChild(a);
      } else {
        card.appendChild(modeChoice(set));
      }
      mount.appendChild(card);
    });
    mount.appendChild(el('p', 'nx-help',
      'Answer every spot in writing. The score is worked out when you submit, never before. ' +
      'The timer keeps running if you leave; come back and pick up where you stopped.'));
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
      endsAt: Date.now() + set.minutes * 60000,
      answers: {}, marks: {}, submitted: false, mode: mode === 'spot' ? 'spot' : 'end'
    };
    write();
    renderExam();
  }

  /* ---------- exam ---------- */
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
  function focusMode(on) {
    var sp = document.querySelector('.sp');
    if (sp) sp.classList.toggle('nx-focus', !!on);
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
    var set = setOf(state.setId), spot = set.spots[state.idx];
    mount.innerHTML = '';
    var bar = el('div', 'nx-bar');
    bar.appendChild(el('div', 'nx-bar-t', set.title));
    bar.appendChild(el('div', 'nx-bar-p', 'Spot ' + (state.idx + 1) + ' of ' + set.spots.length + ' · ' + spot.subject));
    bar.appendChild(el('span', 'nx-mode', modeLabel(state.mode)));
    var clock = el('div', 'nx-clock', fmt(state.endsAt - Date.now()));
    bar.appendChild(clock);
    mount.appendChild(bar);

    var body = el('div', 'nx-q');
    body.appendChild(imageLink(spot.img, set.title + ' spot ' + spot.n, 'nx-img'));

    var saved = state.answers[spot.id] || [];
    var inputs = [];
    spot.answers.forEach(function (a, i) {
      var wrap = el('label', 'nx-field');
      wrap.appendChild(el('span', 'nx-field-l', 'Answer ' + (i + 1)));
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
        p.appendChild(el('span', 'nx-lab', 'Answer ' + (i + 1)));
        p.appendChild(el('span', null, a.text));
        ansBox.appendChild(p);
      });
      ansBox.style.display = 'none';
      body.appendChild(ansBox);
    }
    function reveal() {
      if (!ansBox) return;
      var done = inputs.every(function (inp) { return String(inp.value || '').trim().length > 0; });
      ansBox.style.display = done ? '' : 'none';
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
      var left = state.endsAt - Date.now();
      clock.textContent = fmt(left);
      clock.className = 'nx-clock' + (left <= 60000 ? ' is-low' : left <= 300000 ? ' is-warn' : '');
      if (left <= 0) { stopTimer(); submit(true); }
    }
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
    write();
    renderResult(expired);
  }

  /* ---------- result / review ---------- */
  function renderResult(expired) {
    stopTimer();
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
      card.appendChild(imageLink(spot.img, 'spot ' + spot.n, 'nx-img nx-img-sm'));
      spot.answers.forEach(function (ans, i) {
        var row = el('div', 'nx-part' + (m[i] === 'c' ? ' is-c' : m[i] === 'w' ? ' is-w' : ''));
        var you = el('p', 'nx-you');
        you.appendChild(el('span', 'nx-lab', 'You'));
        you.appendChild(el('span', null, (a[i] || '').trim() || '—'));
        var keyp = el('p', 'nx-key');
        keyp.appendChild(el('span', 'nx-lab', 'Answer'));
        keyp.appendChild(el('span', null, ans.text));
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
    write();
    var scroll = window.scrollY;
    renderResult();
    window.scrollTo(0, scroll);
  }

  migrateLegacy();
  renderHome();
})();
