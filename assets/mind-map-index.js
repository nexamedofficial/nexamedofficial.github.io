/* NEXAMED — the mind-maps pages read the one list the bot keeps, instead of a
   second copy typed into the HTML. The list is a JSON index served by the bot's
   worker; the page keeps the order it arrives in and prints the count from the
   list itself. If the fetch fails the page says so in one line and whatever is
   already in the HTML stays where it is, so a student never gets a blank page. */
(function () {
  'use strict';

  var WORKER = 'https://nexamed-bot.nexamed.workers.dev/list?section=';
  var MAPS = window.NX_MINDMAP_ENDPOINT || (WORKER + 'mindmaps');
  var BOOKS = window.NX_BOOKS_ENDPOINT || (WORKER + 'books');

  /* a local check can point either list at a saved copy; the live site cannot */
  var host = location.hostname;
  if (host === '127.0.0.1' || host === 'localhost') {
    var q = new URLSearchParams(location.search);
    if (q.get('mm')) MAPS = q.get('mm');
    if (q.get('mmb')) BOOKS = q.get('mmb');
  }

  var page = document.documentElement.getAttribute('data-mindmap') || '';
  var listHost = document.querySelector('[data-mm-list]');
  var countHost = document.querySelector('[data-mm-count]');
  var booksHost = document.querySelector('[data-mm-books]');
  if (!page) return;

  var LIMIT = 50 * 1024 * 1024;

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* the list carries what the bot knows about a file: its name, its module, its
     size and where it opens. Nothing else is invented here. */
  function normalise(payload) {
    var rows = Array.isArray(payload) ? payload : (payload && payload.items) || [];
    return rows.map(function (r) {
      return {
        module: String(r.module || '').toLowerCase(),
        title: String(r.name || r.title || '').replace(/[\s,:;.\u2013-]+$/, ''),
        href: String(r.url || r.href || ''),
        size: Number(r.size || r.bytes || 0) || 0,
        isPrivate: r.private === true || r.public === false || r.visibility === 'private'
      };
    });
  }

  /* the card names the book, not its file: the extension stays in the link */
  function bookTitle(name) {
    return String(name).replace(/\.pdf\s*$/i, '');
  }

  function mb(bytes) {
    if (!bytes) return '';
    return (bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0) + ' MB';
  }

  /* The card reads "<Lecture NN> <topic>", with the number the PDF itself
     prints on its first page. The list's own name carries the subject on the
     front and sometimes a lecture number of its own, so both come off here: the
     page already says which subject it is, and a number that disagrees with the
     material is worse than no number at all. A file that prints no number keeps
     a plain topic title. */
  var NUMBERS = {};

  function topicOf(row) {
    var name = String(row.title || '');
    var mod = String(row.module || '');
    if (mod) {
      var pre = new RegExp('^' + mod.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+', 'i');
      name = name.replace(pre, '');
    }
    return name.replace(/\b(Lecture|Chapter)\s*\d{1,2}\b[\s:.-]*/gi, '').trim();
  }

  function cardTitle(row) {
    var file = String(row.href || '').split('?')[0].split('/').pop();
    var num = NUMBERS[file];
    var topic = topicOf(row) || String(row.title || '');
    return num ? (num.kind + ' ' + num.n + ' ' + topic) : topic;
  }

  function card(row) {
    var meta = ['PDF', mb(row.size)].filter(Boolean).join(' &middot; ');
    var inner = '<h3 class="card-title">' + esc(cardTitle(row)) + '</h3>'
      + '<p class="sum">' + meta + '</p>';
    return row.href
      ? '<a class="card chap-card" href="' + esc(row.href) + '" target="_blank" rel="noopener">' + inner + '</a>'
      : '<div class="card chap-card">' + inner + '</div>';
  }

  /* a book the student cannot open says so instead of offering a dead download */
  function bookCard(row) {
    var why = row.isPrivate ? 'Not available to students'
      : (row.size > LIMIT ? 'Too large to open here (' + mb(row.size) + ')' : '');
    var meta = ['PDF', mb(row.size)].filter(Boolean).join(' &middot; ');
    if (why) {
      return '<div class="card chap-card is-closed"><h3 class="card-title">' + esc(bookTitle(row.title))
        + '</h3><p class="sum">' + esc(why) + '</p></div>';
    }
    return '<a class="card chap-card" href="' + esc(row.href) + '" target="_blank" rel="noopener">'
      + '<h3 class="card-title">' + esc(bookTitle(row.title)) + '</h3><p class="sum">' + meta + '</p></a>';
  }

  var NOTE_ID = 'nx-mm-note';
  function note(text, host) {
    var el = document.getElementById(NOTE_ID);
    if (!el) {
      el = document.createElement('p');
      el.id = NOTE_ID;
      el.className = 'section-note';
      el.style.margin = '8px 0 0';
      var anchor = host || listHost;
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(el, anchor);
      else document.body.appendChild(el);
    }
    el.textContent = text;
  }

  function get(url) {
    return fetch(url, { credentials: 'omit' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }

  if (page === 'books') {
    if (!booksHost) return;
    get(BOOKS).then(function (payload) {
      var books = normalise(payload);
      if (!books.length) { note('The list could not be loaded just now.', booksHost); return; }
      booksHost.innerHTML = books.map(bookCard).join('');
    }).catch(function () { note('The list could not be loaded just now.', booksHost); });
    return;
  }

  var numbersReady = get('/assets/data/mindmap-numbers.json')
    .then(function (data) { NUMBERS = (data && typeof data === 'object') ? data : {}; })
    .catch(function () { NUMBERS = {}; });

  numbersReady.then(function () {
    return get(MAPS);
  }).then(function (payload) {
    var mine = normalise(payload).filter(function (r) { return r.module === page; });
    /* a subject reads in the order its lectures are taught: the numbered ones by
       their own number, then the ones whose material prints no number, in the
       order the list gives them. The sort is stable, so that second group keeps
       the order it arrived in. */
    var numberOf = function (row) {
      var file = String(row.href || '').split('?')[0].split('/').pop();
      return NUMBERS[file] ? Number(NUMBERS[file].n) : null;
    };
    mine.sort(function (a, b) {
      var na = numberOf(a);
      var nb = numberOf(b);
      if (na !== null && nb !== null) return na - nb;
      if (na !== null) return -1;
      if (nb !== null) return 1;
      return 0;
    });
    if (!mine.length) { note('The list could not be loaded just now.'); return; }
    if (listHost) listHost.innerHTML = mine.map(card).join('');
    if (countHost) countHost.textContent = mine.length + (mine.length === 1 ? ' chapter' : ' chapters');
  }).catch(function () { note('The list could not be loaded just now.'); });
})();
