// Every number the site prints comes from the bank files at build time.
//   node tools/gen-quiz-counts.mjs           rewrite the numbers
//   node tools/gen-quiz-counts.mjs --check   fail if a page carries a stale one
// The build runs --check first, so a hand-written or stale number stops a deploy.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const write = (p, s) => writeFileSync(new URL(p, ROOT), s);
const check = process.argv.includes('--check');
const problems = [];
let changed = 0;

function sandbox(files) {
  const ctx = {};
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of files) vm.runInContext(read(f), ctx);
  return ctx;
}
const key = (s) => String(s ?? '').trim().toLowerCase();

/* the Foundation papers carry their subject on the explanation, so the pool is
   built exactly the way the engine builds it: explanation.subject || subject */
const fp = sandbox(['assets/foundation-questions.js', 'assets/foundation-explanations-v2.js']);
const papers = fp.FOUNDATION_QUESTIONS || [];
const expl = fp.FOUNDATION_EXPLANATIONS || {};
for (const q of papers) if (expl[q.id]) q.explanation = expl[q.id];
const subjectOf = (q) => (q.explanation && q.explanation.subject) || q.subject;

const general = sandbox(['assets/general-questions.js']).GENERAL_BLOCKS || [];
const generalBy = {};
for (const block of general) {
  const k = key(block.subject);
  generalBy[k] = (generalBy[k] || 0) + (block.questions || []).length;
}

const scoped = ['anatomy', 'biochemistry', 'embryology', 'histology', 'physiology']
  .map((subject) => ({ page: `foundation-quiz/${subject}/index.html`, subject }));
const plain = [
  { page: 'foundation-quiz/general/index.html', files: ['assets/general-questions.js'], field: 'GENERAL_BLOCKS' },
  { page: 'foundation-quiz/all/index.html', files: ['assets/foundation-questions.js'], field: 'FOUNDATION_QUESTIONS' },
  { page: 'id1-quiz/index.html', files: ['assets/id1-questions.js'], field: 'QUIZ_QUESTIONS' },
  { page: 'id1-quiz/past/index.html', files: ['assets/id1-past-questions.js'], field: 'QUIZ_QUESTIONS' },
  { page: 'tropical-quiz/nexamed/index.html', files: ['assets/tropical-questions.js'], field: 'QUIZ_QUESTIONS' },
  { page: 'tropical-quiz/wagdy/index.html', files: ['assets/tropical-end-wagdy-questions.js'], field: 'QUIZ_QUESTIONS' },
  { page: 'tropical-quiz/end/index.html', files: ['assets/tropical-end-bank-questions.js'], field: 'QUIZ_QUESTIONS' },
  { page: 'cns-quiz/index.html', files: ['assets/cns-questions.js'], field: 'QUIZ_QUESTIONS' },
  { page: 'concept-2-quiz/index.html', files: ['assets/concept-2-questions.js'], field: 'CONCEPT2_QUESTIONS' },
];

const expected = [];
for (const { page, subject } of scoped) {
  const pool = papers.filter((q) => key(subjectOf(q)) === subject).length;
  const extra = generalBy[subject] || 0;
  expected.push({ page, subject, pool, extra, total: pool + extra });
}
for (const { page, files, field } of plain) {
  const rows = sandbox(files)[field] || [];
  const total = rows.reduce((n, r) => n + (Array.isArray(r.questions) ? r.questions.length : 1), 0);
  expected.push({ page, pool: total, extra: 0, total });
}

/* the counts a subject page shows under each source, and the past/general split
   under the subject's card on the hub: all read from the bank files, with the
   labels and their order taken from tools/quiz-labels.json */
const labels = JSON.parse(read('tools/quiz-labels.json'));
const blockByName = new Map();
for (const b of general) blockByName.set(b.name, (b.questions || []).length);
const papersBySource = {};
for (const q of papers) {
  const sub = key(subjectOf(q));
  papersBySource[sub] = papersBySource[sub] || {};
  papersBySource[sub][q.source] = (papersBySource[sub][q.source] || 0) + 1;
}
const subjectCounts = {};
for (const subject of Object.keys(labels)) {
  if (subject.startsWith('_')) continue;
  const order = labels[subject];
  const rows = [];
  let generalTotal = 0;
  for (const [id, label] of Object.entries(order)) {
    if (id === 'Past exam papers') {
      const bySrc = papersBySource[subject] || {};
      const total = Object.values(bySrc).reduce((a, b) => a + b, 0);
      rows.push({ label: 'Past exam papers', count: total, papers: bySrc });
      continue;
    }
    const count = blockByName.get(id);
    if (count === undefined) { problems.push(`tools/quiz-labels.json names ${id}, which is not a block in the general bank`); continue; }
    generalTotal += count;
    rows.push({ label, count });
  }
  const pastTotal = rows[0].count;
  subjectCounts[subject] = { rows, papers: pastTotal, general: generalTotal, total: pastTotal + generalTotal };
}

const fmt = (n) => Number(n).toLocaleString('en-US');
for (const row of expected) {
  let html = read(row.page);
  const before = html;
  if (row.subject) html = html.replace(/(window\.QUIZ_EXTRA_TOTAL\s*=\s*)\d+/, '$1' + row.extra);
  html = html.replace(/(<strong id="totalCount"[^>]*>)[\d,]+(<\/strong>)/, '$1' + fmt(row.total) + '$2');
  const got = (html.match(/<strong id="totalCount"[^>]*>([\d,]+)<\/strong>/) || [])[1];
  if (got !== fmt(row.total)) problems.push(`${row.page}: prints ${got}, the bank holds ${fmt(row.total)}`);
  if (html !== before) {
    if (!check) { write(row.page, html); changed += 1; }
    else problems.push(`${row.page}: the count in the file is stale (should be ${fmt(row.total)})`);
  }
}

/* every data-stat on every page is read from site-stats.json, which is itself
   generated from the bank files, so the same rule covers the whole site */
const stats = JSON.parse(read('assets/data/site-stats.json'));
const ct = stats.cardTotals || {};
const facts = { ...stats, ...ct,
  cardFoundation: ct.foundation, cardId1: ct.id1, cardTropical: ct.tropical,
  cardCns: ct.cns, cardConcept2: ct.concept2,
  /* the ID1 block bank on its own, without the past papers that cardId1 adds up */
  id1Own: stats.id1 };
const skip = new Set(['.git', 'node_modules', 'assets', 'pdfjs', 'tools']);
const htmlFiles = [];
(function walk(dir) {
  for (const entry of readdirSync(new URL(dir, ROOT), { withFileTypes: true })) {
    if (entry.isDirectory()) { if (!skip.has(entry.name)) walk(dir + entry.name + '/'); }
    else if (entry.name.endsWith('.html')) htmlFiles.push(dir + entry.name);
  }
})('./');
for (const file of htmlFiles) {
  const before = read(file);
  let after = before;
  for (const m of before.matchAll(/data-stat="([a-zA-Z0-9]+)">([^<]*)</g)) {
    const [, name, shown] = m;
    if (facts[name] === undefined) { problems.push(`${file}: data-stat="${name}" is not a generated figure`); continue; }
    const want = fmt(facts[name]);
    if (shown !== want) {
      problems.push(`${file}: ${name} prints ${shown}, the bank files give ${want}`);
      after = after.replace(new RegExp('(data-stat="' + name + '">)[^<]*(<)', 'g'), '$1' + want + '$2');
    }
  }
  if (after !== before && !check) { write(file, after); changed += 1; }
}

/* one generated file both the subject pages and the hub read */
const countsFile = { note: 'Generated by tools/gen-quiz-counts.mjs from the bank files. Do not edit.', subjects: subjectCounts };
const countsText = JSON.stringify(countsFile, null, 1) + '\n';
let countsOld = '';
try { countsOld = read('assets/data/quiz-counts.json'); } catch (e) { /* first run */ }
if (countsOld !== countsText) {
  if (!check) { write('assets/data/quiz-counts.json', countsText); changed += 1; }
  else problems.push('assets/data/quiz-counts.json is out of date: run node tools/gen-quiz-counts.mjs');
}

/* every source card on a subject page prints a count too; those come from the
   same rows, matched by the label the page shows */
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
for (const [subject, c] of Object.entries(subjectCounts)) {
  const file = `foundation-quiz/${subject}/index.html`;
  let html = read(file);
  const before = html;
  for (const row of c.rows) {
    const label = row.label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const re = new RegExp('(<h2>' + esc(label) + '</h2>[\\s\\S]{0,400}?bank-meta">)([\\d,]+)( questions)');
    const hit = html.match(re);
    if (!hit) { problems.push(`${file}: no source card for "${row.label}"`); continue; }
    if (hit[2] !== fmt(row.count)) {
      problems.push(`${file}: "${row.label}" prints ${hit[2]}, the bank holds ${fmt(row.count)}`);
      html = html.replace(re, '$1' + fmt(row.count) + '$3');
    }
  }
  if (html !== before) {
    if (!check) { write(file, html); changed += 1; }
  }
}

/* the hub card for each subject prints the total and the past/general split */
const hub = read('foundation-quiz/index.html');
const hubCards = hub.split('<section class="bank-block">').slice(1);
for (const [subject, c] of Object.entries(subjectCounts)) {
  const name = subject.charAt(0).toUpperCase() + subject.slice(1);
  const card = hubCards.find((chunk) => chunk.indexOf('href="/foundation-quiz/' + subject + '/"') !== -1);
  if (!card) { problems.push('foundation-quiz/index.html has no card for ' + subject); continue; }
  const want = fmt(c.total);
  const shown = (card.match(/bank-meta">([\d,]+) questions/) || [])[1];
  if (shown !== want) problems.push(`foundation-quiz/index.html ${name} card prints ${shown}, the banks give ${want}`);
  const note = card.match(/([\d,]+) past-paper questions and ([\d,]+) general questions/);
  if (!note) problems.push(`foundation-quiz/index.html ${name} card has no past/general line`);
  else if (note[1] !== fmt(c.papers) || note[2] !== fmt(c.general)) {
    problems.push(`foundation-quiz/index.html ${name} card says ${note[1]} past + ${note[2]} general, the banks give ${fmt(c.papers)} + ${fmt(c.general)}`);
  }
}

if (check) {
  if (problems.length) {
    console.error('numbers on the site do not match the bank files:\n  ' + problems.join('\n  '));
    process.exit(1);
  }
  console.log('every printed count matches the bank files');
} else {
  for (const r of expected) console.log(`${r.page.padEnd(40)} ${String(r.total).padStart(6)}` + (r.subject ? `  (${r.pool} papers + ${r.extra} general)` : ''));
  console.log(changed ? `rewrote ${changed} page(s)` : 'all pages already correct');
  if (problems.length) console.log('fixed:\n  ' + problems.join('\n  '));
}
