/* ==========================================================================
   NEXAMED — open a lecture in the reader
   Every lecture PDF linked from the site opens in /viewer/ instead of the
   browser's own PDF tab, so a student can write on it. The plain file is still
   served at its own address and the reader carries a download link for it.
   ========================================================================== */
(function () {
  'use strict';

  var PDF = /^\/assets\/materials\/[^?#]+\.pdf$/i;

  /* the same file can be linked two ways: written into the page as
     /assets/materials/..., or handed over by the bot's list as a full address
     on this site. Both are the same lecture, so both are read as a path, and
     the reader keys a student's notes on that path. */
  function pathOf(href) {
    try {
      var url = new URL(href, window.location.href);
      if (url.origin !== window.location.origin) return '';
      return url.pathname;
    } catch (err) { return ''; }
  }

  function viewerUrl(href) {
    var hash = '';
    var parts = href.split('#');
    var path = pathOf(parts[0]);
    if (parts[1] && /^page=\d+$/.test(parts[1])) hash = '&p=' + parts[1].slice(5);
    return '/viewer/?f=' + encodeURIComponent(path) + hash;
  }

  function isPdfLink(a) {
    if (!a || a.tagName !== 'A') return false;
    if (a.hasAttribute('download')) return false;          /* the reader's own download */
    if (a.closest && a.closest('.vw-bar')) return false;
    var href = a.getAttribute('href') || '';
    if (!PDF.test(pathOf(href.split('#')[0]))) return false;
    return true;
  }

  function rewrite(a) {
    if (!isPdfLink(a) || a.dataset.reader === '1') return;
    a.dataset.reader = '1';
    a.dataset.raw = a.getAttribute('href');
    a.setAttribute('href', viewerUrl(a.getAttribute('href')));
    a.removeAttribute('target');
    a.setAttribute('rel', 'noopener');
  }

  function sweep(root) {
    var links = (root || document).querySelectorAll('a[href]');
    for (var i = 0; i < links.length; i += 1) rewrite(links[i]);
  }

  /* rows are built by script after load, so watch for new links too */
  function start() {
    sweep(document);
    if (window.MutationObserver) {
      new MutationObserver(function (records) {
        for (var i = 0; i < records.length; i += 1) {
          var added = records[i].addedNodes;
          for (var j = 0; j < added.length; j += 1) {
            var node = added[j];
            if (node.nodeType !== 1) continue;
            if (node.tagName === 'A') rewrite(node);
            else if (node.querySelectorAll) sweep(node);
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}());
