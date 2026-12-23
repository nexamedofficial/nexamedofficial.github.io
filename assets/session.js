/* NEXAMED: one place that reads the session this device holds, and keeps it
   alive. supabase keeps its session in localStorage under sb-<project>-auth-token:
   an access token that lasts an hour and a refresh token that does not expire.
   The account page renews it because the library is loaded there; every other
   page used to read a stale access token and quietly fail, and a visit after the
   hour could look signed out. This renews it wherever it is needed. */
(function () {
  var cfg = window.NX_SUPABASE || {};
  var KEY_RE = /^sb-.*-auth-token/;

  function key() {
    try {
      for (var i = 0; i < localStorage.length; i += 1) {
        var k = localStorage.key(i);
        if (k && KEY_RE.test(k)) return k;
      }
    } catch (err) { /* storage off */ }
    return '';
  }

  function read() {
    var k = key();
    if (!k) return null;
    try {
      var v = JSON.parse(localStorage.getItem(k) || 'null');
      return v && typeof v === 'object' ? v : null;
    } catch (err) { return null; }
  }

  function write(session) {
    var k = key();
    if (!k) return;
    try { localStorage.setItem(k, JSON.stringify(session)); } catch (err) { /* full */ }
  }

  function expiresSoon(session) {
    if (!session || !session.expires_at) return false;
    return (session.expires_at * 1000) - Date.now() < 60000;
  }

  var pending = null;

  /* a token good for at least another minute, renewed from the refresh token
     when it is not */
  function token() {
    var s = read();
    if (!s) return Promise.resolve('');
    if (!expiresSoon(s)) return Promise.resolve(s.access_token || '');
    if (!s.refresh_token || !cfg.url || !cfg.anonKey) return Promise.resolve(s.access_token || '');
    if (pending) return pending;
    pending = fetch(cfg.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refresh_token })
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (fresh) {
      pending = null;
      if (!fresh || !fresh.access_token) return s.access_token || '';
      var next = {
        access_token: fresh.access_token,
        refresh_token: fresh.refresh_token || s.refresh_token,
        expires_at: fresh.expires_at || Math.floor(Date.now() / 1000) + (fresh.expires_in || 3600),
        expires_in: fresh.expires_in,
        token_type: fresh.token_type || 'bearer',
        user: fresh.user || s.user
      };
      write(next);
      return next.access_token;
    }).catch(function () { pending = null; return s.access_token || ''; });
    return pending;
  }

  function userId() {
    var s = read();
    if (!s) return '';
    if (s.user && s.user.id) return s.user.id;
    if (s.currentSession && s.currentSession.user) return s.currentSession.user.id;
    return '';
  }

  window.NXSession = {
    read: read,
    token: token,
    userId: userId,
    has: function () { return !!read() || !!key(); }
  };
})();
