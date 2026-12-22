/* NEXAMED accounts, on every page that can hold progress.
   Signs the student in from the saved session, keeps their answers in step with
   the account (so the same account on another device sees the same progress),
   and gives the home page the name to greet them by and the gap since last seen.
   Nothing here runs unless the project is configured. */
(function () {
  'use strict';
  if (window.NX_ACCOUNT) return;
  var cfg = window.NX_SUPABASE || {};
  var api = { ready: false, session: null, profile: null, callbacks: [] };
  window.NX_ACCOUNT = api;

  var BANKS = [
    'nexamed.id1.quiz.progress.v1',
    'nexamed.foundation.quiz.progress.v1',
    'nexamed.cns.quiz.progress.v1',
    'nexamed.concept2.quiz.progress.v1',
    'nexamed.tropical.quiz.progress.v1',
    'nexamed.tropical.wagdy.quiz.progress.v1',
    'nexamed.tropical.end.quiz.progress.v1'
  ];

  function eachAnswered(fn) {
    BANKS.forEach(function (key) {
      var store = null;
      try { store = JSON.parse(localStorage.getItem(key) || 'null'); } catch (err) { store = null; }
      var answered = store && store.answered;
      if (!answered) return;
      Object.keys(answered).forEach(function (id) {
        var entry = answered[id];
        if (entry && typeof entry === 'object') fn(id, entry);
      });
    });
  }

  function localAnswers() {
    var out = {};
    eachAnswered(function (id, entry) { out[id] = entry; });
    return out;
  }

  function writeLocal(rows) {
    /* the server is the truth once an account exists: fold its rows back into the
       device stores so the quiz engine and the progress numbers agree */
    BANKS.forEach(function (key) {
      var store = null;
      try { store = JSON.parse(localStorage.getItem(key) || 'null'); } catch (err) { store = null; }
      if (!store) store = { answered: {}, exams: [] };
      if (!store.answered || typeof store.answered !== 'object') store.answered = {};
      var changed = false;
      rows.forEach(function (row) {
        var here = store.answered[row.question_id];
        if (!here || (row.at && here.at && Date.parse(row.at) > Date.parse(here.at))) {
          store.answered[row.question_id] = { selected: row.selected, correct: !!row.correct, at: row.at };
          changed = true;
        }
      });
      if (changed) { try { localStorage.setItem(key, JSON.stringify(store)); } catch (err) { /* full */ } }
    });
  }

  function done() {
    api.callbacks.forEach(function (fn) { try { fn(api); } catch (err) { /* one bad listener */ } });
    api.callbacks = [];
  }

  function greet() {
    var host = document.getElementById('nxGreeting');
    if (!host || !api.profile || !api.profile.name) return;
    var name = String(api.profile.name).split(' ')[0];
    var gap = '';
    if (api.profile.last_seen) {
      var days = Math.floor((Date.now() - Date.parse(api.profile.last_seen)) / 86400000);
      if (days >= 2) gap = ' You have been away ' + days + ' days.';
      else if (days === 1) gap = ' You were last here yesterday.';
    }
    host.textContent = 'Welcome back, ' + name + '.' + gap;
    host.hidden = false;
  }

  function start() {
    if (!cfg.url || !cfg.anonKey) return;
    import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.58.0/+esm').then(function (mod) {
      var supabase = mod.createClient(cfg.url, cfg.anonKey);
      api.client = supabase;
      return supabase.auth.getSession().then(function (res) {
        var session = res && res.data ? res.data.session : null;
        if (!session) { done(); return; }
        api.session = session;
        api.ready = true;
        return supabase.from('profiles').select('name, last_seen').eq('id', session.user.id).maybeSingle().then(function (p) {
          api.profile = p && p.data ? p.data : null;
          try {
            localStorage.setItem('nx.account', JSON.stringify({ name: (api.profile && api.profile.name) || '', email: session.user.email || '' }));
          } catch (err) { /* storage full */ }
          return supabase.from('answers').select('question_id, selected, correct, at').eq('user_id', session.user.id);
        }).then(function (rows) {
          if (rows && rows.data) writeLocal(rows.data);
          return supabase.rpc('touch_last_seen');
        }).then(function () {
          greet();
          done();
        });
      });
    }).catch(function () { done(); });
  }

  /* the quiz engine calls this the moment an answer is saved on the device, so the
     account hears about it without waiting for a reload */
  api.answer = function (questionId, entry) {
    if (!api.ready || !api.client || !api.session || !questionId || !entry) return;
    api.client.from('answers').upsert({
      user_id: api.session.user.id,
      question_id: String(questionId),
      selected: entry.selected == null ? null : String(entry.selected),
      correct: !!entry.correct,
      at: entry.at || new Date().toISOString()
    }, { onConflict: 'user_id,question_id' }).then(function () { /* best effort */ });
  };

  api.onReady = function (fn) {
    if (!fn) return;
    if (api.ready || (!cfg.url || !cfg.anonKey)) fn(api);
    else api.callbacks.push(fn);
  };

  api.localAnswers = localAnswers;
  start();
})();
