// Counts every question the site serves, straight from the data files.
// Run it after adding or removing questions: node tools/gen-site-stats.mjs
// The banner reads assets/data/site-stats.json, so the number cannot go stale
// while this runs as part of publishing (see .github/workflows/site-stats.yml).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

function arrayFrom(file) {
  // Read the first top-level array in the file: a bank file may carry a second
  // assignment (window.QUIZ_BLOCKS) after the questions, so the last bracket is
  // not the end of the array.
  const s = read(file);
  const start = s.indexOf('[');
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i += 1) {
    const c = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '[') depth += 1;
    else if (c === ']') {
      depth -= 1;
      if (depth === 0) return JSON.parse(s.slice(start, i + 1));
    }
  }
  throw new Error('no array found in ' + file);
}

const general = arrayFrom('assets/general-questions.js');
const generalCount = general.reduce((n, b) => n + (b.questions ? b.questions.length : 0), 0);
const parts = {
  general: generalCount,
  blocks: general.length,
  foundation: arrayFrom('assets/foundation-questions.js').length,
  tropical: arrayFrom('assets/tropical-questions.js').length,
  wagdy: arrayFrom('assets/tropical-end-wagdy-questions.js').length,
  end: arrayFrom('assets/tropical-end-bank-questions.js').length,
  cns: arrayFrom('assets/cns-questions.js').length,
  concept2: arrayFrom('assets/concept-2-questions.js').length,
  id1: arrayFrom('assets/id1-questions.js').length,
};
// the general bank split the way the site shows it: one number per subject page
const subjectNames = ['histology', 'physiology', 'biochemistry', 'anatomy', 'embryology'];
const subjects = {};
for (const name of subjectNames) subjects[name] = 0;
for (const block of general) {
  const name = String(block.subject || '').toLowerCase();
  if (subjects[name] !== undefined) subjects[name] += (block.questions || []).length;
}
const five = parts.foundation + generalCount;
// every bank that is not the general or the Foundation one, added up: the number
// the home page prints beside the general figure, so the two always reach the total
const pastPapers = parts.tropical + parts.wagdy + parts.end + parts.cns + parts.concept2 + parts.id1;
// how many bank files the site serves, and how many modules and years it lists
const banks = Object.keys(parts).filter((k) => k !== 'blocks').length;
const tropicalTotal = parts.tropical + parts.wagdy + parts.end;
const countCards = (file) => (read(`.${file}`).match(/class="card" href="\/modules\//g) || []).length;
const modules = ['year-1', 'year-2', 'year-3'].reduce((n, y) => n + countCards('/' + y + '/index.html'), 0);
const years = readdirSync(ROOT).filter((d) => /^year-\d+$/.test(d)).length;

const questions = Object.entries(parts)
  .filter(([k]) => k !== 'blocks')
  .reduce((n, [, v]) => n + v, 0);

/* The number the home page prints is the number of questions a student can
   actually open, counted from the bank files the pages load, with the same
   question counted once even when it sits in two banks. Every file below is a
   page's own data file; nothing here reads a number typed into an HTML page. */
const normStem = (q) => String((q && q.stem) || '')
  .toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ').trim();
const banksOf = (file) => {
  const rows = arrayFrom(file);
  return rows.flatMap((r) => (r && Array.isArray(r.questions) ? r.questions : [r]));
};
const bankFiles = {
  foundation: ['assets/foundation-questions.js', 'assets/general-questions.js'],
  id1: ['assets/id1-questions.js', 'assets/id1-past-questions.js'],
  tropical: ['assets/tropical-questions.js', 'assets/tropical-end-wagdy-questions.js', 'assets/tropical-end-bank-questions.js'],
  cns: ['assets/cns-questions.js'],
  concept2: ['assets/concept-2-questions.js'],
};
const seenStems = new Set();
const cardTotals = {};
const rowTotals = {};
let questionRows = 0;
for (const [group, files] of Object.entries(bankFiles)) {
  let fresh = 0;
  for (const file of files) {
    const rows = banksOf(file);
    questionRows += rows.length;
    for (const q of rows) {
      const key = normStem(q);
      if (!key) continue;
      if (!seenStems.has(key)) { seenStems.add(key); fresh += 1; }
    }
  }
  cardTotals[group] = fresh;
}
const cardTotal = seenStems.size;

const out = { questions: cardTotal, questionsAllBanks: questions, questionsRows: questionRows, cardTotals, five, pastPapers, banks, modules, years, tropicalTotal, subjects, ...parts };
const target = new URL('assets/data/site-stats.json', ROOT);
let previous = null;
try { previous = JSON.parse(readFileSync(target, 'utf8')); } catch (e) { /* first run */ }
if (!previous || JSON.stringify(previous) !== JSON.stringify(out)) {
  writeFileSync(target, JSON.stringify(out, null, 1) + '\n');
  console.log('site-stats.json written:', cardTotal);
} else {
  console.log('site-stats.json unchanged:', cardTotal);
}
