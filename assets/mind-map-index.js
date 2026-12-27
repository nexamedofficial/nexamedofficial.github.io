/* NEXAMED — the mind-maps pages read the one list the bot keeps, instead of a
   second copy typed into the HTML. The list is a JSON index served by the bot's
   worker; the page groups it by module, keeps the order it arrives in, and
   prints the counts from the list itself.
   If the fetch fails the page says so in one line and the cards already in the
   HTML stay where they are, so a student never gets a blank page. */
(function () {
  'use strict';

  /* set once, from the bot agent's own description of the endpoint */
  var ENDPOINT = window.NX_MINDMAP_ENDPOINT || '';

  var host = location.hostname;
  var local = host === '127.0.0.1' || host === 'localhost';
  if (local) {
    var override = new URLSearchParams(location.search).get('mm');
    if (override) ENDPOINT = override;
  }

  var page = document.documentElement.getAttribute('data-mindmap') || '';
  var listHost = document.querySelector('[data-mm-list]');
  var countHost = document.querySelector('[data-mm-count]');
  var booksHost = document.querySelector('[data-mm-books]');
  if (!page || !ENDPOINT) return;

  /* a closed book card reads as unavailable, not as a dead link */
  (function () {
    var style = document.createElement('style');
    style.textContent = '.chap-card.is-closed{opacity:.85}';
    document.head.appendChild(style);
  })();

  var NOTE_ID = 'nx-mm-note';
  function note(text) {
    var el = document.getElementById(NOTE_ID);
    if (!el) {
      el = document.createElement('p');
      el.id = NOTE_ID;
      el.className = 'section-note';
      el.style.margin = '8px 0 0';
      if (listHost && listHost.parentNode) listHost.parentNode.insertBefore(el, listHost);
      else document.body.appendChild(el);
    }
    el.textContent = text;
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function normalise(payload) {
    /* one list, whatever the worker calls its fields: everything below is read
       from the record itself, never guessed */
    var rows = Array.isArray(payload) ? payload
      : (payload && (payload.items || payload.records || payload.entries || payload.files)) || [];
    return rows.map(function (r) {
      return {
        module: String(r.module || r.subject || r.section || '').toLowerCase(),
        kind: String(r.kind || r.type || ''),
        number: r.number || r.chapter || r.num || '',
        title: r.title || r.name || r.caption || '',
        summary: r.summary || r.description || r.text || '',
        href: r.href || r.url || r.link || r.page || '',
        size: Number(r.size || r.bytes || 0) || 0,
        isPrivate: r.private === true || r.public === false || r.visibility === 'private',
        section: String(r.section || r.collection || '')
      };
    });
  }

  function card(row) {
    var num = row.number ? '<span class="num">' + esc(row.number) + '</span>' : '';
    var href = row.href ? esc(row.href) : '';
    var open = href ? '<a class="card chap-card" href="' + href + '">' : '<div class="card chap-card">';
    var close = href ? '</a>' : '</div>';
    return open + num + '<h3 class="card-title">' + esc(row.title) + '</h3>'
      + '<p class="sum">' + esc(row.summary) + '</p>' + close;
  }

  var LIMIT = 50 * 1024 * 1024;
  function bookCard(row) {
    var why = row.isPrivate ? 'Not available to students'
      : (row.size > LIMIT ? 'Too large to open here (' + Math.round(row.size / (1024 * 1024)) + ' MB)' : '');
    if (why) {
      return '<div class="card chap-card is-closed">'
        + (row.number ? '<span class="num">' + esc(row.number) + '</span>' : '')
        + '<h3 class="card-title">' + esc(row.title) + '</h3>'
        + '<p class="sum">' + esc(why) + '</p></div>';
    }
    return '<a class="card chap-card" href="' + esc(row.href) + '">'
      + (row.number ? '<span class="num">' + esc(row.number) + '</span>' : '')
      + '<h3 class="card-title">' + esc(row.title) + '</h3>'
      + '<p class="sum">' + esc(row.summary) + '</p></a>';
  }

  fetch(ENDPOINT, { credentials: 'omit' })
    .then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
    .then(function (payload) {
      var rows = normalise(payload);
      if (!rows.length) { note('The list could not be loaded just now.'); return; }
      var mine = rows.filter(function (r) { return r.module === page && r.kind !== 'book'; });
      var books = rows.filter(function (r) { return r.module === page && r.kind === 'book'; });
      if (mine.length) {
        listHost.innerHTML = mine.map(card).join('');
        if (countHost) countHost.textContent = mine.length + (mine.length === 1 ? ' chapter' : ' chapters');
      } else {
        note('The list could not be loaded just now.');
      }
      if (booksHost) {
        var block = document.getElementById('nx-mm-books-block');
        if (!books.length) { if (block) block.hidden = true; }
        else {
          if (block) block.hidden = false;
          booksHost.innerHTML = books.map(bookCard).join('');
        }
      }
    })
    .catch(function () { note('The list could not be loaded just now.'); });
})();
