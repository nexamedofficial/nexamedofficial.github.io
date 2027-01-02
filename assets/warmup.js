/* Daily warm-up.
   The site remembers every answer on the device (and the account copies them
   here too), so the home page can offer the five questions this student got
   wrong before without asking a server for anything. One card, dismissible for
   the day, that opens the bank where the misses are and starts them at once. */
(function () {
  'use strict';
  var DISMISS_KEY = 'nexamed.warmup.dismissed';
  var BANKS = [
    ['nexamed.general.quiz.progress.v1', '/foundation-quiz/general/', 'Foundation · General'],
    ['nexamed.foundation.quiz.progress.v1', '/foundation-quiz/all/', 'Foundation'],
    ['nexamed.id1.quiz.progress.v1', '/id1-quiz/', 'ID1'],
    ['nexamed.id1.past.progress.v1', '/id1-quiz/past/', 'ID1 past papers'],
    ['nexamed.cns.quiz.progress.v1', '/cns-quiz/', 'CNS'],
    ['nexamed.concept2.quiz.progress.v1', '/concept-2-quiz/', 'Concept 2'],
    ['nexamed.git-past-theory.progress.v1', '/git-past-theory-quiz/', 'GIT theory papers'],
    ['nexamed.git-nebras.progress.v1', '/practical/git-nebras/', 'GIT Nebras'],
    ['nexamed.tropical.quiz.progress.v1', '/tropical-quiz/nexamed/', 'Tropical · NEXAMED'],
    ['nexamed.tropical.end.quiz.progress.v1', '/tropical-quiz/end/', 'Tropical · End bank'],
    ['nexamed.tropical.wagdy.quiz.progress.v1', '/tropical-quiz/wagdy/', 'Tropical · Wagdy']
  ];
  var WANT = 5;

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function dismissedToday() {
    try { return localStorage.getItem(DISMISS_KEY) === today(); } catch (e) { return false; }
  }
  function wrongCount(key) {
    var store = null;
    try { store = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return 0; }
    var answered = store && store.answered;
    if (!answered) return 0;
    var n = 0;
    Object.keys(answered).forEach(function (id) {
      var entry = answered[id];
      if (entry && typeof entry === 'object' && entry.correct === false) n += 1;
    });
    return n;
  }

  function best() {
    var top = null;
    BANKS.forEach(function (bank) {
      var n = wrongCount(bank[0]);
      if (n > 0 && (!top || n > top[2])) top = [bank[1], bank[2], n];
    });
    return top;
  }

  function css() {
    if (document.getElementById('nx-warmup-style')) return;
    var style = document.createElement('style');
    style.id = 'nx-warmup-style';
    style.textContent = ''
      + '.nx-warmup{display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px;margin:18px auto 0;max-width:1120px;padding:16px 20px;border-radius:16px;border:1px solid rgba(212,175,55,.42);background:rgba(212,175,55,.10)}'
      + '.nx-warmup-copy{display:flex;flex-direction:column;gap:3px;flex:1 1 260px;min-width:0}'
      + '.nx-warmup-copy strong{font-size:1rem;letter-spacing:.01em}'
      + '.nx-warmup-copy span{font-size:.86rem;opacity:.78}'
      + '.nx-warmup-actions{display:flex;align-items:center;gap:10px}'
      + '.nx-warmup-go{display:inline-flex;align-items:center;gap:8px;padding:9px 18px;border-radius:999px;background:var(--gold,#d9b45b);color:#1b1608;font-weight:800;font-size:.88rem;text-decoration:none}'
      + '.nx-warmup-x{border:0;background:transparent;color:inherit;opacity:.6;font-size:1.2rem;line-height:1;cursor:pointer;padding:6px 8px}'
      + '.nx-warmup-x:hover{opacity:1}';
    document.head.appendChild(style);
  }

  function mount() {
    if (dismissedToday()) return;
    var hit = best();
    if (!hit) return;
    var host = document.querySelector('main') || document.body;
    var hero = host.querySelector('.hero') || host.firstElementChild;
    if (!hero || !hero.parentNode) return;
    css();
    var card = document.createElement('div');
    card.className = 'nx-warmup';
    card.id = 'nxWarmup';
    var n = Math.min(WANT, hit[2]);
    card.innerHTML = ''
      + '<div class="nx-warmup-copy"><strong>Daily warm-up</strong>'
      + '<span>' + n + ' question' + (n === 1 ? '' : 's') + ' you got wrong before, about two minutes. From ' + hit[1] + '.</span></div>'
      + '<div class="nx-warmup-actions">'
      + '<a class="nx-warmup-go" href="' + hit[0] + '?warmup=1">Start <span aria-hidden="true">→</span></a>'
      + '<button type="button" class="nx-warmup-x" id="nxWarmupX" aria-label="Dismiss today">&times;</button>'
      + '</div>';
    hero.parentNode.insertBefore(card, hero.nextSibling);
    var x = card.querySelector('#nxWarmupX');
    if (x) x.addEventListener('click', function () {
      try { localStorage.setItem(DISMISS_KEY, today()); } catch (e) { /* this visit only */ }
      card.remove();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
