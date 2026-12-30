/* One fade for the whole site, 200ms, in and out. Nothing slides.
   Off entirely when the reader asks for reduced motion, and off on back and
   forward, where the browser restores the page itself and a fade reads as a
   stutter rather than a transition. */
(function () {
  var root = document.documentElement;
  if (!root || !window.matchMedia) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var navEntry = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || null;
  var navType = navEntry && navEntry.type;
  if (navType === 'back_forward') return;

  root.classList.add('nx-fade');

  window.addEventListener('pageshow', function (event) {
    if (event.persisted) root.classList.remove('nx-fade', 'nx-leaving');
  });

  function plainClick(event) {
    if (event.defaultPrevented || event.button !== 0) return false;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
    return true;
  }

  document.addEventListener('click', function (event) {
    if (!plainClick(event)) return;
    var link = event.target.closest ? event.target.closest('a') : null;
    if (!link) return;
    if (link.target && link.target !== '_self') return;
    if (link.hasAttribute('download') || link.hasAttribute('data-no-fade')) return;
    var href = link.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#') return;
    if (/^(mailto:|tel:|javascript:)/i.test(href)) return;
    var url;
    try { url = new URL(link.href, location.href); } catch (_) { return; }
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname && url.search === location.search && url.hash) return;
    event.preventDefault();
    root.classList.add('nx-leaving');
    setTimeout(function () { location.href = link.href; }, 105);
  }, true);
})();

/* ---------- file opens: counts, never names ----------
   Every page the site serves reports one open for itself, and a click on a PDF or
   another HTML page reports that file. The only identifier is a random id kept in
   localStorage, the same idea as the site's visit counter: no address, no account,
   no name is sent or stored. The student sees nothing. */
(function () {
  'use strict';
  var API = 'https://nexamed-ai.nexamed.workers.dev/files/hit';
  var KEY = 'nx.files.dev';
  function rand() {
    var out = '', abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
    try {
      var buf = new Uint8Array(16);
      (window.crypto || window.msCrypto).getRandomValues(buf);
      for (var i = 0; i < buf.length; i += 1) out += abc[buf[i] % abc.length];
    } catch (e) {
      for (var j = 0; j < 16; j += 1) out += abc[Math.floor(Math.random() * abc.length)];
    }
    return out;
  }
  function device() {
    try {
      var v = window.localStorage.getItem(KEY);
      if (!v || !/^[a-z0-9]{8,40}$/.test(v)) { v = rand(); window.localStorage.setItem(KEY, v); }
      return v;
    } catch (e) { return ''; }
  }
  function send(path) {
    if (!path || !/^\/(?:assets|modules|theory|mind-maps|books|practical|foundation-quiz|id1-quiz|cns-quiz|tropical-quiz|concept-2-quiz|plan|updates)\//.test(path)) return;
    var d = device();
    if (!d) return;
    try {
      window.fetch(API, {
        method: 'POST', mode: 'cors', keepalive: true,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path: path, device: d })
      }).catch(function () { /* a counter must never break the page */ });
    } catch (e) { /* nothing to do */ }
  }
  var here = location.pathname;
  if (/\/$/.test(here)) here += 'index.html';
  if (/\.html$/.test(here) && here.indexOf('/admin/') !== 0) send(here);
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (!/\.(pdf|html)(?:[?#]|$)/i.test(href)) return;
    try {
      var u = new URL(href, location.href);
      if (u.origin !== location.origin) return;
      send(u.pathname);
    } catch (err) { /* ignore */ }
  }, true);
})();
