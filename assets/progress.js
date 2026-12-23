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

  async function load() {
    if (!cfg.url || !cfg.anonKey) { say('Progress is being switched on.', 'error'); return; }
    var t = token();
    if (!t) { say('Sign in to see your progress.', 'error'); return; }
    say('Loading your progress…');
    var summary, rows;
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
        lastEl.hidden = false;
        var d = new Date(summary.last_day);
        var nice = isNaN(d) ? '' : d.toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', year: 'numeric' });
        lastEl.textContent = 'Last session, ' + nice + ': ' + summary.last_day_correct + ' of ' + summary.last_day_answered + ' correct (' + pct(summary.last_day_correct, summary.last_day_answered) + '%).';
      } else {
        lastEl.hidden = true;
      }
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

  load();
})();
