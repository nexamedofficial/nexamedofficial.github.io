/* NEXAMED: the account gate.
   This runs in the head, before anything on the page is drawn, so a visitor who
   is not signed in never sees the page behind it - there is no flash of content
   and no jump. It asks this device one question: is there a session here? If
   there is, the page carries on untouched. If there is not, the visitor is sent
   to the account screen and brought back to the page they asked for once they
   are in.

   Two rules keep it from looping:
   - the account pages are never gated, so the card can never send itself back
     to itself;
   - the address handed to the card is the page's own path, and the card refuses
     to return to anything under /account/.

   Nothing here decides who a person is; the account library checks the session
   with the server on the account screen. This only keeps an empty page from
   being shown to someone with no account on the device. */
(function () {
  try {
    /* search crawlers are let through to the real page: the site wants to be
       found. The page they get is byte for byte the page a person gets; only
       the redirect differs, and the pages behind the wall carry the paywall
       markup that tells Google what they are. */
    if (CRAWLER.test(navigator.userAgent || '')) return;

    var path = location.pathname || '/';
    /* the card, its delete flow and the offline fallback are always reachable */
    if (/^\/account(\/|$)/i.test(path)) return;
    if (/^\/offline\.html$/i.test(path)) return;
    if (hasSession()) return;

    var next = path + (location.search || '') + (location.hash || '');
    try { sessionStorage.setItem('nx.gate.next', next); } catch (err) { /* storage off */ }
    location.replace('/account/?next=' + encodeURIComponent(next));
  } catch (err) {
    /* a gate that throws must never leave a blank page: fall through and let
       the page load */
  }

  /* the search engines that must reach the page itself */
  var CRAWLER = /googlebot|google-inspectiontool|adsbot-google|mediapartners-google|bingbot|bingpreview|duckduckbot|baiduspider|yandex(?:bot)?|sogou|exabot|applebot|petalbot|seznambot|slurp/i;

  /* the same reading the header chip uses: supabase keeps its session in a
     storage key named sb-<project>-auth-token. A live access token means signed
     in; a refresh token alone still counts, because the library renews it on
     the account screen. */
  function hasSession() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (!key || key.indexOf('sb-') !== 0 || key.indexOf('-auth-token') < 0) continue;
        var value = JSON.parse(localStorage.getItem(key) || 'null');
        if (!value) continue;
        if (value.access_token || value.refresh_token) return true;
        var inner = value.currentSession;
        if (inner && (inner.access_token || inner.refresh_token)) return true;
      }
    } catch (err) { return false; }
    return false;
  }
})();
