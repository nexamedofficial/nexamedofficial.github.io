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

/* The number the home page prints is the one the source cards on the question-bank
   pages show, counted from the same files those cards read, so the two can never
   drift apart. Foundation reads its five subject pages; the rest are counted here. */
const foundationCards = ['histology', 'anatomy', 'biochemistry', 'embryology', 'physiology']
  .map((subject) => {
    const page = read('foundation-quiz/' + subject + '/index.html');
    const hit = page.match(/<strong[^>]*>([\d,]+)<\/strong>\s*<span>Questions in this subject<\/span>/);
    return hit ? Number(hit[1].replace(/,/g, '')) : 0;
  })
  .reduce((a, b) => a + b, 0);
const id1Past = arrayFrom('assets/id1-past-questions.js').length;
const cardTotal = foundationCards + parts.id1 + id1Past + tropicalTotal + parts.cns + parts.concept2;

const out = { questions: cardTotal, questionsAllBanks: questions, cardTotals: {
  foundation: foundationCards, id1: parts.id1 + id1Past, tropical: tropicalTotal,
  cns: parts.cns, concept2: parts.concept2
}, five, pastPapers, banks, modules, years, tropicalTotal, subjects, ...parts };
const target = new URL('assets/data/site-stats.json', ROOT);
let previous = null;
try { previous = JSON.parse(readFileSync(target, 'utf8')); } catch (e) { /* first run */ }
if (!previous || JSON.stringify(previous) !== JSON.stringify(out)) {
  writeFileSync(target, JSON.stringify(out, null, 1) + '\n');
  console.log('site-stats.json written:', questions);
} else {
  console.log('site-stats.json unchanged:', questions);
}
