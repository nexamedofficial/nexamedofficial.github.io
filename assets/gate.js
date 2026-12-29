/* NEXAMED: the account gate.
   This runs in the head, before anything on the page is drawn, so a visitor who
   is not signed in never sees the page behind it - there is no flash of content
   and no jump.

   It asks this device one question: is there a session here? A session stays put:
   supabase keeps it in local storage, the refresh token does not expire, and the
   access token renews itself on the pages that need it. So a student signs in
   once and is not asked again - not on the next visit, not the next day, not
   after closing the browser.

   The one time it asks again is after a very long absence: if the last visit was
   more than six months ago, the session is dropped and the account screen comes
   back. It used to be four days, which asked students to sign in again far more
   often than they expected; the server itself never expires a session (no
   timebox, no inactivity timeout, no rotation), so this rule was the only thing
   ending one.

   Two rules keep it from looping:
   - the account pages are never gated, so the card can never send itself back
     to itself;
   - the address handed to the card is the page's own path, and the card refuses
     to return to anything under /account/.

   Nothing here decides who a person is; the account library checks the session
   with the server on the account screen. */
(function () {
  /* the search engines that must reach the page itself: the site wants to be
     found. They get byte for byte the page a person gets; only this redirect
     differs, and every page behind the wall carries the paywall markup that
     tells Google what it is. */
  var CRAWLER = /googlebot|google-inspectiontool|adsbot-google|mediapartners-google|bingbot|bingpreview|duckduckbot|baiduspider|yandex(?:bot)?|sogou|exabot|applebot|petalbot|seznambot|slurp/i;
  var SESSION_KEY = /^sb-.*-auth-token/;
  var SEEN = 'nx.seen';
  var MAX_ABSENCE_DAYS = 180;

  try {
    if (CRAWLER.test(navigator.userAgent || '')) return;

    var path = location.pathname || '/';
    /* the card, its delete flow and the offline fallback are always reachable */
    if (/^\/account(\/|$)/i.test(path)) return;
    if (/^\/offline\.html$/i.test(path)) return;

    if (hasSession()) {
      var seen = 0;
      try { seen = Number(localStorage.getItem(SEEN) || 0) || 0; } catch (err) { seen = 0; }
      var now = Date.now();
      if (seen && (now - seen) > MAX_ABSENCE_DAYS * 86400000) {
        /* away for days: the session ends here and the card asks again */
        dropSession();
        askAgain(path);
        return;
      }
      try { localStorage.setItem(SEEN, String(now)); } catch (err) { /* storage off */ }
      return;
    }

    askAgain(path);
  } catch (err) {
    /* a gate that throws must never leave a blank page: fall through and let
       the page load */
  }

  function askAgain(path) {
    var next = path + (location.search || '') + (location.hash || '');
    try { sessionStorage.setItem('nx.gate.next', next); } catch (err) { /* storage off */ }
    location.replace('/account/?next=' + encodeURIComponent(next));
  }

  /* the session lives in one or more keys that only supabase writes. Whether the
     value parses is not this page's business: presence is what decides, so a
     session can never be mistaken for a stranger because of a read error. */
  function hasSession() {
    try {
      for (var i = 0; i < localStorage.length; i += 1) {
        var key = localStorage.key(i);
        if (key && SESSION_KEY.test(key)) return true;
      }
    } catch (err) { return false; }
    return false;
  }

  function dropSession() {
    try {
      var doomed = [];
      for (var i = 0; i < localStorage.length; i += 1) {
        var key = localStorage.key(i);
        if (key && SESSION_KEY.test(key)) doomed.push(key);
      }
      doomed.forEach(function (k) { localStorage.removeItem(k); });
      localStorage.removeItem('nx.account');
      localStorage.removeItem(SEEN);
    } catch (err) { /* storage off */ }
  }
})();
