/* NEXAMED: the board.
   Reads one function on the server that returns only what the page shows: the
   name a student chose, how many questions they answered in the last seven
   days, their streak and their total. No email, no id, nothing else leaves the
   database. The reader's own row is marked by the server, so the page never has
   to know who is who. */
(function () {
  var cfg = window.NX_SUPABASE || {};
  var listEl = document.getElementById('boardList');
  var noteEl = document.getElementById('boardNote');
  var emptyEl = document.getElementById('boardEmpty');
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
    noteEl.className = 'board-note' + (kind ? ' is-' + kind : '');
  }

  function plural(n, one, many) { return n === 1 ? one : many; }

  function row(entry) {
    var el = document.createElement('li');
    el.className = 'board-row' + (entry.is_me ? ' is-me' : '');
    var rank = document.createElement('span');
    rank.className = 'board-rank';
    rank.textContent = entry.rank;
    var name = document.createElement('span');
    name.className = 'board-name';
    name.textContent = entry.name;
    if (entry.is_me) {
      var me = document.createElement('em');
      me.textContent = 'you';
      name.appendChild(document.createTextNode(' '));
      name.appendChild(me);
    }
    function num(value, label) {
      var box = document.createElement('span');
      box.className = 'board-num';
      var b = document.createElement('b');
      b.textContent = value;
      var i = document.createElement('i');
      i.textContent = label;
      box.appendChild(b);
      box.appendChild(i);
      return box;
    }
    el.appendChild(rank);
    el.appendChild(name);
    el.appendChild(num(entry.answers_7d, 'in 7 days'));
    el.appendChild(num(entry.streak, 'day streak'));
    el.appendChild(num(entry.total, 'total'));
    return el;
  }

  async function load() {
    if (!cfg.url || !cfg.anonKey) { say('The board is being switched on.', 'error'); return; }
    var t = window.NXSession ? await window.NXSession.token() : token();
    if (!t) { say('Sign in to see the board.', 'error'); return; }
    say('Loading the board…');
    var res;
    try {
      res = await fetch(cfg.url + '/rest/v1/rpc/nx_leaderboard', {
        method: 'POST',
        headers: {
          'apikey': cfg.anonKey,
          'Authorization': 'Bearer ' + t,
          'Content-Type': 'application/json'
        },
        body: '{}'
      });
    } catch (err) {
      say('The board could not be loaded. Check the connection and try again.', 'error');
      return;
    }
    if (!res.ok) {
      say('The board could not be loaded just now. Try again in a moment.', 'error');
      return;
    }
    var rows = [];
    try { rows = await res.json(); } catch (err) { rows = []; }
    if (!Array.isArray(rows)) rows = [];

    listEl.innerHTML = '';
    if (!rows.length) {
      if (emptyEl) emptyEl.hidden = false;
      say('');
      return;
    }
    if (emptyEl) emptyEl.hidden = true;

    var answered = rows.filter(function (r) { return r.answers_7d > 0; });
    answered.forEach(function (r) { listEl.appendChild(row(r)); });

    var rest = rows.filter(function (r) { return r.answers_7d === 0; });
    if (answered.length && rest.length) {
      var divider = document.createElement('li');
      divider.className = 'board-divider';
      divider.innerHTML = '<span>No answers in the last seven days yet</span>';
      listEl.appendChild(divider);
    }
    rest.forEach(function (r) { listEl.appendChild(row(r)); });

    var me = rows.filter(function (r) { return r.is_me; })[0];
    if (!me) { say(''); return; }
    say(me.streak > 0
      ? 'You: ' + me.answers_7d + ' ' + plural(me.answers_7d, 'question', 'questions') + ' in the last seven days, ' + me.streak + '-day streak, ' + me.total + ' answered in all.'
      : 'You: ' + me.answers_7d + ' ' + plural(me.answers_7d, 'question', 'questions') + ' in the last seven days, ' + me.total + ' answered in all. Answer one today to start a streak.');
  }

  load();
})();
