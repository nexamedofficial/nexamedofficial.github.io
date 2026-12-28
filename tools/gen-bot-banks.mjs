#!/usr/bin/env node
/* NEXAMED — the question banks, in the shape the bot reads.

   The bot no longer carries a copy that has to be redeployed: it fetches these
   files, which are generated here from the same bank files the site draws from.
   A question added or edited on the site is in the bot within the cache window.

   usage: node tools/gen-bot-banks.mjs
*/
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets', 'data', 'bot');

/* which site bank files make up each section the bot shows */
const SECTIONS = {
  foundation: ['assets/foundation-questions.js', 'assets/general-questions.js'],
  cns: ['assets/cns-questions.js'],
  'concept-2': ['assets/concept-2-questions.js'],
  id1: ['assets/id1-questions.js', 'assets/id1-past-questions.js'],
  tropical: ['assets/tropical-questions.js', 'assets/tropical-end-wagdy-questions.js',
    'assets/tropical-end-bank-questions.js'],
};

function load(file) {
  const src = readFileSync(join(ROOT, file), 'utf8');
  const window = {};
  new Function('window', src)(window);
  return window.QUIZ_QUESTIONS || window.QUIZ_BANK
    || window.FOUNDATION_QUESTIONS || window.CONCEPT2_QUESTIONS || [];
}

function toBot(q) {
  const ex = q.explanation || {};
  const out = {
    i: q.id,
    f: q.figure || '',
    fc: q.figureCaption || '',
    q: q.stem,
    o: (q.options || []).map((o) => [o.label, o.text]),
    c: String(q.correctLabel || '').toLowerCase(),
    w: Array.isArray(ex.right) ? ex.right.join('\n') : (q.correctRationale || ''),
    k: Array.isArray(ex.keyPoints) ? (ex.keyPoints[0] || '') : (ex.keyPoint || ''),
    x: {},
    s: q.source || '',
    sub: q.subject || '',
  };
  for (const r of Array.isArray(ex.optionRationales) ? ex.optionRationales : []) {
    const label = String(r.label || r[0] || '').toLowerCase();
    const text = r.reason || r.text || r[1] || '';
    if (label) out.x[label] = text;
  }
  if (!Object.keys(out.x).length) delete out.x;
  if (!out.k) delete out.k;
  if (!out.f) { delete out.f; delete out.fc; }
  return out;
}

mkdirSync(OUT, { recursive: true });
const summary = {};
for (const [key, files] of Object.entries(SECTIONS)) {
  const seen = new Set();
  const items = [];
  for (const f of files) {
    for (const q of load(f)) {
      if (!q || !q.id || seen.has(q.id)) continue;
      seen.add(q.id);
      items.push(toBot(q));
    }
  }
  writeFileSync(join(OUT, `questions-${key}.json`), JSON.stringify(items) + '\n');
  summary[key] = items.length;
}
console.log('written', summary);
