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

const report = [];
for (const [id, mod] of Object.entries(MODULES)) {
  const file = join(ROOT, 'modules', id, 'index.html');
  if (!existsSync(file)) { report.push(id + ': MISSING PAGE'); continue; }
  let h = readFileSync(file, 'utf8');
  const parts = h.split(/(<article class="card route")/);
  let cardIndex = 0;
  let out = parts[0];
  for (let i = 1; i < parts.length; i += 2) {
    const tag = parts[i];
    const body = parts[i + 1];
    const route = mod.routes[cardIndex];
    if (!route) { out += tag + body; continue; }
    const close = body.indexOf('</article>');
    let head = close >= 0 ? body.slice(0, close) : body;
    const tail = close >= 0 ? body.slice(close + '</article>'.length) : '';
    const cut = head.indexOf('<div class="route-foot">');
    if (cut >= 0) head = head.slice(0, cut);
    head = head.replace(/\s+$/, '');
    out += tag + head + '\n          ' + foot(route) + '\n        </article>' + tail;
    cardIndex += 1;
  }
  h = out;
  /* the hero chip counts the same table */
  h = h.replace(/(<div class="meta-chips">[\s\S]*?<span class="meta-chip"><b>4<\/b> routes<\/span>\s*)<span class="pill [^"]*"><span class="dot"><\/span>[^<]*<\/span>/, '$1' + chip(mod.routes));
  if (!h.includes('id="route-note-style"')) h = h.replace('</head>', STYLE + '\n</head>');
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
