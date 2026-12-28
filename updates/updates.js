/* NEXAMED — the updates feed. Every entry lives in updates.json next to this
   file: adding an update is appending one object to that list and committing.
   Nothing is typed into the page itself. */
(function () {
  'use strict';

  var host = document.getElementById('feed');
  if (!host) return;

  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* a date the way the site writes dates: day, Arabic month, year */
  function stamp(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return String(iso || '');
    var month = MONTHS[Number(m[2]) - 1];
    return month ? (Number(m[3]) + ' ' + month + ' ' + m[1]) : String(iso);
  }

  /* a generated entry carries the page it points at; the link is its own line,
     the way the same entry reads when it goes out to the channel */
  var ORIGIN = 'https://nexamedofficial.github.io';

  function link(href) {
    if (!href) return '';
    var url = /^https?:/i.test(href) ? href : ORIGIN + href;
    return '<a class="feed-link" href="' + esc(url) + '" dir="ltr">' + esc(url) + '</a>';
  }

  function item(entry) {
    return '<li class="feed-item">'
      + '<span class="feed-date">' + esc(stamp(entry.date)) + '</span>'
      + '<h2 class="feed-title">' + esc(entry.title) + '</h2>'
      + (entry.body ? '<p class="feed-body">' + esc(entry.body) + '</p>' : '')
      + link(entry.href)
      + '</li>';
  }

  function render(entries) {
    var rows = (Array.isArray(entries) ? entries : [])
      .filter(function (e) { return e && e.title; })
      .slice()
      .sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
    if (!rows.length) {
      host.innerHTML = '<li class="feed-item"><p class="feed-empty">قريب</p></li>';
      return;
    }
    host.innerHTML = rows.map(item).join('');
  }

  fetch('/updates/updates.json', { cache: 'no-store', credentials: 'omit' })
    .then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
    .then(render)
    .catch(function () { render([]); });
})();
