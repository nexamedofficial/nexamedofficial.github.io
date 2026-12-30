#!/usr/bin/env node
/* NEXAMED — the ID1 question sets, counted from the banks themselves.

   /modules/id1/questions/ draws its sets, its topics and every number on it from
   assets/data/id1-sets.json, and this script is the only thing that writes that
   file. It reads the two bank files and counts: no number is typed by hand, and
   a set that exists in the banks cannot be missing from the page.

   usage:
     node tools/gen-id1-sets.mjs            write the file
     node tools/gen-id1-sets.mjs --check    fail if the file on disk is stale
*/

import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets', 'data', 'id1-sets.json');
const CHECK = process.argv.includes('--check');

/* the bank files are browser scripts that assign to window; run them in a bare
   sandbox and read the questions back */
function bank(file) {
  const src = readFileSync(join(ROOT, file), 'utf8');
  const window = {};
  new Function('window', src)(window);
  return { questions: window.QUIZ_QUESTIONS || [], blocks: window.QUIZ_BLOCKS || [] };
}

const own = bank('assets/id1-questions.js');
const past = bank('assets/id1-past-questions.js');

const BLOCK_ORDER = ['Block 1', 'Block 1 · Mastery Mix', 'Block 2', 'Block 3', 'Block 4', 'Block 4 · Mastery Mix',
                     'Block 5', 'Block 5 · Mastery Mix', 'Block 6', 'Block 6 · Mastery Mix'];

function group(questions, key) {
  const map = new Map();
  for (const q of questions) {
    const name = q[key] || 'Unsorted';
    map.set(name, (map.get(name) || 0) + 1);
  }
  return [...map.entries()].map(([t, c]) => ({ t, c, s: subjectOf(t) }));
}

/* A list of chapters reads 1, 2, 3, 10, whatever order the bank stores them in.
   "Ch. 4: ..." and a leading roman numeral ("IV/VI: ...") both carry a number;
   a topic with no number keeps the order the bank gave it. */
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10,
  xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16, xvii: 17, xviii: 18, xix: 19, xx: 20 };

function chapterKey(name) {
  const text = String(name == null ? '' : name);
  const arabic = text.match(/^\s*ch(?:apter)?\.?\s*(\d+)/i);
  if (arabic) return [0, Number(arabic[1])];
  const roman = text.match(/^\s*([IVX]+)\s*(?:[/,]\s*[IVX]+)?\s*[:.\-]/);
  if (roman) {
    const n = ROMAN[roman[1].toLowerCase()];
    if (n) return [1, n];
  }
  return null;
}

/* The subject a chapter belongs to. His course files ID1 under three subjects and
   no others: Para, Micro and Pharma. A chapter about a drug is Pharma even when
   the drug is antibacterial; anything parasitological is Para; the rest of the
   microbiology, immunology and mycology is Micro. Read from the chapter's own
   name, and from its block's name when the chapter has none of its own. */
const SUBJECT_RULES = [
  { re: /\b(antifungal|antiviral|antiparasitic|antibacterial|antimicrobial|chemotherapeut|drugs?|agents|inhibitors?|antagonists?|antiseptics?|rational use)\b/i, s: ['PHARMA'] },
  { re: /(parasit|helminth|protozo|entomolog)/i, s: ['PARA'] },
  { re: /(bacteriophag|viral|virus|virolog|herpesvir|mycolog|fungal|immun|complement|antigen|antibod|cytokine|vaccin|microbial|staphyloc|streptoc|gram-negative|bacterial|bacteri|epidemiolog|surveillance|public health|infections?|diseases?)/i, s: ['MICRO'] },
];

/* a mastery mix names no subject of its own: it is a mix inside its block */
const BLOCK_SUBJECT = { 'Block 2': ['MICRO'], 'Block 3': ['MICRO'], 'Block 4': ['MICRO'] };

function subjectOf(name) {
  const text = String(name == null ? '' : name);
  for (const rule of SUBJECT_RULES) if (rule.re.test(text)) return rule.s;
  const block = text.split(' · ')[0];
  return BLOCK_SUBJECT[block] || [];
}

function inChapterOrder(topics) {
  return topics
    .map((t, i) => ({ t, i, ch: chapterKey(t.t) }))
    .sort((a, b) => {
      if (a.ch && b.ch) return (a.ch[0] - b.ch[0]) || (a.ch[1] - b.ch[1]) || (a.i - b.i);
      if (a.ch) return -1;
      if (b.ch) return 1;
      return a.i - b.i;
    })
    .map((entry) => entry.t);
}

const sections = [];
for (const block of BLOCK_ORDER) {
  const rows = own.questions.filter((q) => q.block === block);
  if (!rows.length) continue;
  sections.push({ name: block, topics: inChapterOrder(group(rows, 'subject')) });
}
for (const q of own.questions) {
  if (!BLOCK_ORDER.includes(q.block)) {
    throw new Error(`a question sits in a block the page does not know: ${q.block}`);
  }
}
if (past.questions.length) {
  sections.push({ name: 'Previous years', topics: inChapterOrder(group(past.questions, 'subject')) });
}
sections.push({
  name: 'ANKI',
  kind: 'anki',
  topics: [],
  empty: 'No decks here yet. Anki cards for this module will appear in this section once decks are added.',
});

const data = { id: 'ID1', sections, ankiCount: 0 };
const text = JSON.stringify(data, null, 2) + '\n';

if (CHECK) {
  let onDisk = '';
  try { onDisk = readFileSync(OUT, 'utf8'); } catch { onDisk = ''; }
  if (onDisk !== text) {
    console.error('id1 sets: assets/data/id1-sets.json does not match the banks. Run node tools/gen-id1-sets.mjs');
    process.exit(1);
  }
  console.log('id1 sets: matches the banks');
  process.exit(0);
}

writeFileSync(OUT, text);
const total = sections.filter((s) => s.kind !== 'anki')
  .reduce((a, s) => a + s.topics.reduce((x, t) => x + t.c, 0), 0);
console.log(`id1 sets: ${sections.length - 1} sets, ${total} questions, ${own.questions.length + past.questions.length} counted`);
