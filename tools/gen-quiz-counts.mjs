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
  cardCns: ct.cns, cardConcept2: ct.concept2 };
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
