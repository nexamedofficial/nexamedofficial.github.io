/* NEXAMED — engagement: one line to the counter when a question is answered and
   when a practical attempt starts. The only identifier is the site's own random
   device id, the same one the file counters use: no name, no address, no account,
   and never the question or the answer itself. A failed send is ignored. */
(function () {
  'use strict';
  var API = 'https://nexamed-ai.nexamed.workers.dev/eng/hit';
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
  function hit(kind, ref) {
    if (kind !== 'answer' && kind !== 'attempt') return;
    var d = device();
    if (!d) return;
    try {
      window.fetch(API, {
        method: 'POST', mode: 'cors', keepalive: true,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: kind, ref: String(ref || window.location.pathname).slice(0, 120), device: d })
      }).catch(function () {});
    } catch (e) { /* counting must never break the page */ }
  }
  window.NXENG = { hit: hit };
})();
