/* NEXAMED — the four route cards on every module page, wired to what is
   actually live on the site.
   One table, one pass: each card's foot is rewritten from the table, and a
   route with nothing behind it says in one line what is missing and links the
   nearest live page instead of standing as a dead end. The hero chip and the
   module maps are counted from the same table, so no page can claim a route is
   live when it is not, or "in preparation" when it is.
   usage: node tools/wire-module-routes.mjs */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const live = (href, label, extra = [], note = '') => ({ status: 'live', href, label, extra, note });
const prep = (href, label, note) => ({ status: 'prep', href, label, note });

const MODULES = {
  orientation: {
    routes: [
      prep('/year-1/', 'Open the year map', 'The orientation guide is not written yet: the college, the year and how it runs will land here.'),
      prep('/plan/', 'Open your plan', 'No orientation practical is planned; the study plan is the live tool for the year.'),
      prep('/foundation-quiz', 'Open the Foundation bank', 'No orientation questions exist yet.'),
      prep('/mind-maps/files/', 'Open the files', 'No orientation files exist yet.')
    ]
  },
  foundation: {
    routes: [
      live('/theory/foundation/', 'Open the theory'),
      live('/modules/foundation/practical/', 'Open the practical'),
      live('/foundation-quiz', 'Open the question bank'),
      live('/mind-maps/files/', 'Open the files')
    ]
  },
  blood: {
    routes: [
      prep('/theory/physiology/', 'Open Physiology theory', 'No haematology chapter is written yet; the blood lectures will sit with Physiology.'),
      live('/practical/blood/', 'Open the seven Blood sets'),
      live('/practical/blood/#papers', 'Open the question papers', [], 'Five papers, each titled by its year with its own source printed under it.'),
      prep('/mind-maps/files/', 'Open the Foundation files', 'The Blood chapters are not written yet; the files shelf holds the Foundation subjects.')
    ]
  },
  msk: {
    routes: [
      live('/theory/anatomy/', 'Open the anatomy theory', [], 'The skeleton, joints and muscles lectures, until MSK has its own page.'),
      prep('/practical/', 'Open the practical shelf', 'No MSK practical paper exists yet.'),
      live('/foundation-quiz', 'Open the Foundation bank', [], 'The anatomy questions sit in the Foundation bank.'),
      live('/mind-maps/files/anatomy/', 'Open the anatomy files', [], 'Bones, joints and muscles are three of the six Anatomy files.')
    ]
  },
  'skill-lab': {
    routes: [
      prep('/materials/', 'Open the materials shelf', 'No skill-lab theory is written yet.'),
      prep('/materials/#tropical-medicine', 'Open the Tropical OSCE files', 'No skills sheets yet; the Tropical OSCE files are the only clinical-skills material on the shelf.'),
      prep('/tropical-quiz', 'Open the Tropical bank', 'No skill-lab questions exist yet.'),
      prep('/mind-maps/files/', 'Open the files', 'No skill-lab files exist yet.')
    ]
  },
  cvs: {
    routes: [
      prep('/theory/physiology/', 'Open Physiology theory', 'No cardiovascular chapter is written yet; the CVS lectures will sit with Physiology.'),
      prep('/practical/', 'Open the practical shelf', 'No CVS practical paper exists yet.'),
      prep('/foundation-quiz', 'Open the Foundation bank', 'No CVS bank yet; the physiology questions in the Foundation bank are the nearest.'),
      prep('/mind-maps/files/physiology/', 'Open the Physiology files', 'No CVS files yet; the Physiology shelf is the nearest.')
    ]
  },
  cns: {
    routes: [
      live('/theory/cns/', 'Open the theory'),
      live('/practical/cns/', 'Open the practical spots'),
      live('/cns-quiz', 'Open the question bank'),
      prep('/mind-maps/files/', 'Open the files', 'The CNS chapters are not written yet; the files shelf holds the Foundation subjects.')
    ]
  },
  tropical: {
    routes: [
      live('/theory/tropical/', 'Open the theory'),
      live('/materials/#tropical-medicine', 'Open the Tropical OSCE files', [], 'The OSCE material and the Day 1 paper sit on the materials shelf.'),
      live('/tropical-quiz', 'Open the question bank'),
      live('#mind-maps', 'Open the mind maps')
    ]
  },
  git: {
    routes: [
      prep('/materials/#biochemistry', 'Open the materials shelf', 'No GIT chapter is written yet; the biochemistry files are the nearest reading.'),
      live('/practical/git/', 'Open the practical · {gitSpots} spots', [{ href: '/practical/git/?start=exam', label: 'Sit the exam · {gitSpots} spots · {gitMinutes} minutes', ghost: true }]),
      live('/practical/git/?start=exam', 'Open the exam'),
      prep('/mind-maps/files/', 'Open the files', 'The GIT chapters are not written yet.')
    ]
  },
  id1: {
    routes: [
      live('/theory/id1/', 'Open the theory'),
      prep('/practical/', 'Open the practical shelf', 'The practical papers are filed on the shelf; none is labelled ID1 yet.'),
      live('/modules/id1/questions/', 'Open the question sets', [{ href: '/id1-quiz', label: 'Sit the exam', ghost: true }]),
      prep('/mind-maps/files/', 'Open the files', 'The ID1 chapters are not written yet.')
    ]
  },
  id2: {
    routes: [
      prep('/theory/id1/', 'Open the ID1 theory', 'No ID2 theory is written yet; the ID1 theory is the nearest.'),
      prep('/practical/', 'Open the practical shelf', 'No ID2 practical exists yet.'),
      prep('/id1-quiz', 'Open the ID1 bank', 'No ID2 bank yet; the ID1 bank is the nearest.'),
      prep('/mind-maps/files/', 'Open the files', 'No ID2 files exist yet.')
    ]
  },
  'concept-1': {
    routes: [
      prep('/materials/', 'Open the materials shelf', 'No Concept 1 theory is written yet.'),
      live('/practical/concept-1/', 'Open the practical spots'),
      prep('/concept-2-quiz', 'Open the Concept 2 bank', 'No Concept 1 bank exists yet; the Concept 2 bank is the nearest.'),
      prep('/mind-maps/files/', 'Open the files', 'No Concept 1 files exist yet.')
    ]
  },
  'concept-2': {
    routes: [
      prep('/materials/', 'Open the materials shelf', 'No Concept 2 theory is written yet.'),
      prep('/practical/concept-1/', 'Open the Concept 1 practical', 'No Concept 2 practical exists yet; the Concept 1 set is the nearest.'),
      live('/concept-2-quiz', 'Open the question bank'),
      prep('/mind-maps/files/', 'Open the files', 'No Concept 2 files exist yet.')
    ]
  },
  communication: {
    routes: [
      prep('/materials/', 'Open the materials shelf', 'No Communication theory is written yet.'),
      prep('/practical/', 'Open the practical shelf', 'No Communication practical exists yet.'),
      prep('/foundation-quiz', 'Open the Foundation bank', 'No Communication questions exist yet.'),
      prep('/mind-maps/files/', 'Open the files', 'No Communication files exist yet.')
    ]
  },
  community: {
    routes: [
      prep('/materials/', 'Open the materials shelf', 'No Community theory is written yet.'),
      prep('/practical/', 'Open the practical shelf', 'No Community practical exists yet.'),
      prep('/foundation-quiz', 'Open the Foundation bank', 'No Community questions exist yet.'),
      prep('/mind-maps/files/', 'Open the files', 'No Community files exist yet.')
    ]
  },
  professionalism: {
    routes: [
      prep('/materials/', 'Open the materials shelf', 'No Professionalism theory is written yet.'),
      prep('/practical/', 'Open the practical shelf', 'No Professionalism practical exists yet.'),
      prep('/foundation-quiz', 'Open the Foundation bank', 'No Professionalism questions exist yet.'),
      prep('/mind-maps/files/', 'Open the files', 'No Professionalism files exist yet.')
    ]
  }
};

/* counts that come from the pages themselves, never typed here */
const gitPage = readFileSync(join(ROOT, 'practical/git/index.html'), 'utf8');
const gitSpots = JSON.parse(readFileSync(join(ROOT, 'assets/data/practical-git.json'), 'utf8')).spots.length;
const gitMinutes = Number((gitPage.match(/One timed exam of (\d+) minutes/) || [, '45'])[1]);
const fill = (s) => String(s).replace(/\{gitSpots\}/g, gitSpots).replace(/\{gitMinutes\}/g, gitMinutes);

const arrow = ' <span aria-hidden="true">&rarr;</span>';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function foot(route) {
  if (route.status === 'live') {
    let f = '<div class="route-foot"><span class="pill pill--live"><span class="dot"></span>Live</span>'
      + '<a class="btn btn--sm" href="' + route.href + '">' + fill(route.label) + arrow + '</a>';
    for (const x of route.extra || []) {
      f += '<a class="btn btn--sm' + (x.ghost ? ' btn--ghost' : '') + '" href="' + x.href + '">' + fill(x.label) + arrow + '</a>';
    }
    f += '</div>';
    if (route.note) f += '\n          <p class="route-note">' + route.note + '</p>';
    return f;
  }
  return '<div class="route-foot"><span class="pill pill--soon"><span class="dot"></span>Not yet</span></div>\n          '
    + '<p class="route-note">' + route.note + ' <a href="' + route.href + '">' + fill(route.label) + arrow + '</a></p>';
}

const countLive = (routes) => routes.filter((r) => r.status === 'live').length;
const chip = (routes) => {
  const n = countLive(routes);
  const cls = n === 4 ? 'pill--live' : n ? 'pill--soon' : 'pill--prep';
  return '<span class="pill ' + cls + '"><span class="dot"></span>' + n + ' of 4 routes live</span>';
};

const STYLE = '<style id="route-note-style">.route-note{margin:10px 0 0;font-size:.78rem;line-height:1.5;color:var(--muted)}.route-note a{color:var(--gold);text-decoration:none;border-bottom:1px solid currentColor}.route-note a:hover{color:var(--ink)}</style>';
const QSTYLE = '<style id="questions-card-style">'
  + '.grid--routes{grid-auto-flow:dense}'
  + '.card--questions{grid-column:1/-1}'
  + '.qsplit{display:grid;grid-template-columns:1fr 1fr;margin-top:2px}'
  + '.qside{padding:16px 0 2px}'
  + '.qside+.qside{border-left:1px solid var(--gold-line-soft);margin-left:24px;padding-left:24px}'
  + '.qside-h{font-size:.74rem;letter-spacing:.16em;text-transform:uppercase;color:var(--gold);margin:0 0 14px;font-weight:700}'
  + '.qgroup{margin:0 0 16px}.qgroup:last-child{margin-bottom:0}'
  + '.qgroup-h{font-size:.84rem;font-weight:700;margin:0 0 8px;display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}'
  + '.qgroup-h span{font-weight:500;font-size:.76rem;opacity:.55}'
  + '.qchips{display:flex;flex-wrap:wrap;gap:6px}'
  + '.qchip{font-size:.75rem;line-height:1.1;padding:5px 10px;border:1px solid var(--gold-line-soft);border-radius:999px;text-decoration:none;color:inherit;opacity:.86}'
  + '.qchip:hover{opacity:1;border-color:var(--gold)}'
  + '.qopen{display:inline-flex;align-items:center;gap:8px;font-size:.82rem;font-weight:700;text-decoration:none;color:var(--gold);border:1px solid var(--gold-line-soft);border-radius:10px;padding:7px 12px}'
  + '.qnone{font-size:.8rem;opacity:.5;margin:0}'
  + '.qby{margin:10px 0 0;font-size:.76rem;line-height:1.7;opacity:.75}'
  + '.qby a{color:var(--gold);text-decoration:none}.qby a:hover{text-decoration:underline}.qby span{opacity:.6}'
  + '@media(max-width:720px){.qsplit{grid-template-columns:1fr}.qside+.qside{border-left:0;border-top:1px solid var(--gold-line-soft);margin-left:0;padding-left:0;margin-top:6px;padding-top:16px}}'
  + '</style>';


/* ---------- the Questions card ----------
   One card per module, and the only place on a module page where a question
   link may appear: Theory on the left, Practical on the right, and inside each
   one the general practice and the past exams. Every count is read from the
   bank files and the pages themselves, never typed here. */
const bankRows = (file, varName) => {
  const w = {};
  new Function('window', readFileSync(join(ROOT, file), 'utf8') + '\n;return window;')(w);
  return w[varName] || [];
};
const tally = (file, varName, key) => {
  const m = new Map();
  for (const q of bankRows(file, varName)) m.set(q[key] || '?', (m.get(q[key] || '?') || 0) + 1);
  return [...m].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
};
const sum = (rows) => rows.reduce((n, r) => n + r.count, 0);
const num = (n) => Number(n).toLocaleString('en-US');
const pageNum = (file, re) => {
  const m = readFileSync(join(ROOT, file), 'utf8').match(re);
  return m ? Number(m[1].replace(/,/g, '')) : null;
};
const papers = (file, varName, base) => {
  const rows = tally(file, varName, 'source');
  return {
    text: rows.length + (rows.length === 1 ? ' paper' : ' papers') + ' &middot; ' + num(sum(rows)) + ' questions',
    chips: rows.map((r) => ({ name: r.name, count: r.count, href: base + '?source=' + encodeURIComponent(r.name) }))
  };
};

const Q = {
  foundation: {
    theory: {
      general: { href: '/foundation-quiz/general/', open: 'Open the general bank', text: 'by topic &middot; ' + num(pageNum('foundation-quiz/general/index.html', /\u2014\s*([\d,]+)\s*questions/)) },
      past: papers('assets/foundation-questions.js', 'FOUNDATION_QUESTIONS', '/foundation-quiz/all/')
    },
    practical: { general: { href: '/modules/foundation/practical/', open: 'Open the practical', text: 'spot papers by subject' } }
  },
  cns: {
    theory: {
      general: null,
      past: { ...papers('assets/cns-questions.js', 'QUIZ_QUESTIONS', '/cns-quiz/'), note: tally('assets/cns-questions.js', 'QUIZ_QUESTIONS', 'subject') }
    },
    practical: {
      past: {
        text: '3 papers &middot; ' + num(pageNum('practical/cns/index.html', /(\d+)\s+spots/)) + ' spots',
        chips: [
          { name: 'Practical CNS 1', href: '/practical/cns/#set1' },
          { name: 'Practical Mock 2', href: '/practical/cns/#set2' },
          { name: 'Practical Mock 3', href: '/practical/cns/#set3' }
        ]
      }
    }
  },
  git: {
    theory: { general: null, past: papers('assets/git-past-theory-questions.js', 'QUIZ_QUESTIONS', '/git-past-theory-quiz/') },
    practical: {
      general: { href: '/practical/git-nebras/', open: 'Open the Nebras paper', text: num(bankRows('assets/git-nebras-questions.js', 'QUIZ_QUESTIONS').length) + ' MCQs' },
      past: { text: '1 paper &middot; ' + num(pageNum('practical/git/index.html', /(\d+)\s+spots/)) + ' spots', chips: [{ name: 'GIT practical spots', href: '/practical/git/#exams' }] }
    }
  },
  id1: {
    theory: {
      general: {
        text: num(bankRows('assets/id1-questions.js', 'QUIZ_QUESTIONS').length) + ' questions',
        chips: [
          { name: 'By lecture', href: '/id1-quiz/general/' },
          { name: 'The question sets, by block', href: '/modules/id1/questions/' }
        ]
      },
      past: papers('assets/id1-past-questions.js', 'QUIZ_QUESTIONS', '/id1-quiz/past/')
    },
    practical: {}
  },
  tropical: {
    theory: {
      general: {
        text: num(bankRows('assets/tropical-questions.js', 'QUIZ_QUESTIONS').length + bankRows('assets/tropical-end-bank-questions.js', 'QUIZ_QUESTIONS').length + bankRows('assets/tropical-end-wagdy-questions.js', 'QUIZ_QUESTIONS').length) + ' questions in three banks',
        chips: [
          { name: 'NEXAMED MCQ', count: bankRows('assets/tropical-questions.js', 'QUIZ_QUESTIONS').length, href: '/tropical-quiz/nexamed/' },
          { name: 'Dr. Moustafa Wagdy', count: bankRows('assets/tropical-end-wagdy-questions.js', 'QUIZ_QUESTIONS').length, href: '/tropical-quiz/wagdy/' },
          { name: 'End question bank', count: bankRows('assets/tropical-end-bank-questions.js', 'QUIZ_QUESTIONS').length, href: '/tropical-quiz/end/' }
        ]
      }
    },
    practical: {}
  },
  'concept-2': {
    theory: { general: null, past: papers('assets/concept-2-questions.js', 'CONCEPT2_QUESTIONS', '/concept-2-quiz/') },
    practical: {}
  },
  blood: {
    theory: {},
    practical: {
      general: { href: '/practical/blood/', open: 'Open the seven Blood sets', text: 'seven sets of spots' },
      past: { text: 'five papers', chips: [{ name: 'The five question papers', href: '/practical/blood/#papers' }] }
    }
  },
  'concept-1': {
    theory: {},
    practical: { general: { href: '/practical/concept-1/', open: 'Open the spots', text: num(pageNum('practical/concept-1/index.html', /(\d+)\s+spots/)) + ' spots' } }
  }
};

const slot = (title, s) => {
  if (!s) return '<div class="qgroup"><p class="qgroup-h">' + title + '</p><p class="qnone">Not written yet.</p></div>';
  let h = '<div class="qgroup"><p class="qgroup-h">' + title + (s.text ? ' <span>' + s.text + '</span>' : '') + '</p>';
  if (s.href) h += '<a class="qopen" href="' + s.href + '">' + s.open + arrow + '</a>';
  if (s.chips && s.chips.length) {
    h += '<div class="qchips">' + s.chips.map((c) => '<a class="qchip" href="' + c.href + '">' + esc(c.name) + (c.count ? ' &middot; ' + num(c.count) : '') + '</a>').join('') + '</div>';
  }
  if (s.note) {
    h += '<p class="qby">Practise by subject: ' + s.note.map((n) => '<a href="/cns-quiz/?subject=' + encodeURIComponent(n.name) + '">' + esc(n.name) + '</a> <span>' + num(n.count) + '</span>').join(' &middot; ') + '</p>';
  }
  return h + '</div>';
};

const hasQuestions = (q) => {
  const side = (s) => !!((s || {}).general || (s || {}).past);
  return side((q || {}).theory) || side((q || {}).practical);
};

const questionsCard = (id) => {
  const q = Q[id] || {};
  const theory = q.theory || {};
  const practical = q.practical || {};
  const live = hasQuestions(q);
  const desc = live
    ? 'Every question for this module, theory and practical, in one card.'
    : 'No questions are written for this module yet. When they are, theory and practical will both open from here.';
  let h = '<p>' + desc + '</p>'
    + '<div class="qsplit">'
    + '<section class="qside"><h3 class="qside-h">Theory</h3>' + slot('General questions', theory.general) + slot('Past exams', theory.past) + '</section>'
    + '<section class="qside"><h3 class="qside-h">Practical</h3>' + slot('General questions', practical.general) + slot('Past exams', practical.past) + '</section>'
    + '</div>';
  h += '<div class="route-foot">' + (live
    ? '<span class="pill pill--live"><span class="dot"></span>Live</span>'
    : '<span class="pill pill--soon"><span class="dot"></span>Not yet</span>') + '</div>';
  return h;
};

const report = [];
for (const [id, mod] of Object.entries(MODULES)) {
  const file = join(ROOT, 'modules', id, 'index.html');
  if (!existsSync(file)) { report.push(id + ': MISSING PAGE'); continue; }
  let h = readFileSync(file, 'utf8');
  /* the third card is the Questions card, and its pill follows the card itself */
  mod.routes[2].status = hasQuestions(Q[id]) ? 'live' : 'prep';
  const parts = h.split(/(<article class="card route[^>]*>)/);
  let cardIndex = 0;
  let out = parts[0];
  for (let i = 1; i < parts.length; i += 2) {
    let tag = parts[i];
    const body = parts[i + 1];
    const route = mod.routes[cardIndex];
    if (!route) { out += tag + body; continue; }
    const close = body.indexOf('</article>');
    let head = close >= 0 ? body.slice(0, close) : body;
    const tail = close >= 0 ? body.slice(close + '</article>'.length) : '';
    const cut = head.indexOf('<div class="route-foot">');
    if (cut >= 0) head = head.slice(0, cut);
    if (cardIndex === 2) {
      if (!tag.includes('card--questions')) tag = tag.replace('class="card route"', 'class="card route card--questions"');
      if (!tag.includes('id="questions"')) tag = tag.replace(/^(<article[^>]*?)>/, '$1 id="questions">');
      head = head.replace(/<p>[\s\S]*?<\/p>\s*$/, '').replace(/\s+$/, '');
      out += tag + head + '\n          ' + questionsCard(id) + '\n        </article>' + tail;
      cardIndex += 1;
      continue;
    }
    head = head.replace(/\s+$/, '');
    out += tag + head + '\n          ' + foot(route) + '\n        </article>' + tail;
    cardIndex += 1;
  }
  h = out;
  /* the hero chip counts the same table */
  h = h.replace(/(<div class="meta-chips">[\s\S]*?<span class="meta-chip"><b>4<\/b> routes<\/span>\s*)<span class="pill [^"]*"><span class="dot"><\/span>[^<]*<\/span>/, '$1' + chip(mod.routes));
  if (!h.includes('id="route-note-style"')) h = h.replace('</head>', STYLE + '\n</head>');
  if (!h.includes('id="questions-card-style"')) h = h.replace('</head>', QSTYLE + '\n</head>');
  /* the header's question button leads to this module's own card, not to the
     Foundation bank: a module page has one door to questions, and it is the card */
  h = h.replace('<a class="header-cta" href="/foundation-quiz">', '<a class="header-cta" href="#questions">');
  /* and the footer keeps no question door on a module page either */
  h = h.replace('<a href="/foundation-quiz">Question bank</a>', '');
  writeFileSync(file, h);
  report.push(id + ': ' + countLive(mod.routes) + '/4 live, ' + cardIndex + ' cards');
}

/* the module maps: each module's pill and the year's live count come from the table */
const YEARS = {
  'year-1': ['orientation', 'foundation', 'blood', 'msk', 'skill-lab', 'cvs'],
  'year-2': ['git', 'communication', 'cns', 'concept-1', 'concept-2', 'professionalism'],
  'year-3': ['id1', 'id2', 'tropical', 'community']
};
for (const [year, ids] of Object.entries(YEARS)) {
  const file = join(ROOT, year, 'index.html');
  if (!existsSync(file)) continue;
  let h = readFileSync(file, 'utf8');
  let liveCount = 0;
  for (const id of ids) {
    const routes = MODULES[id].routes;
    const n = countLive(routes);
    if (n > 0) liveCount += 1;
    const cls = n === 4 ? 'pill--live' : n ? 'pill--soon' : 'pill--prep';
    const word = n === 4 ? 'Live' : n ? 'Partly live' : 'In preparation';
    const re = new RegExp('(<a class="card" href="/modules/' + id + '"[\\s\\S]{0,400}?<span class="pill )pill--(?:live|soon|prep)("><span class="dot"></span>)[^<]*(</span>)');
    h = h.replace(re, '$1' + cls + '$2' + word + '$3');
  }
  h = h.replace(/<b>\d+<\/b> live modules?<\/span>/, '<b>' + liveCount + '</b> live module' + (liveCount === 1 ? '' : 's') + '</span>');
  writeFileSync(file, h);
  report.push(year + ': ' + liveCount + ' modules with something live');
}
console.log(report.join('\n'));
