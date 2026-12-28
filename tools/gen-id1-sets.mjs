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

const BLOCK_ORDER = ['Block 2', 'Block 3', 'Block 4', 'Block 4 · Mastery Mix'];

function group(questions, key) {
  const map = new Map();
  for (const q of questions) {
    const name = q[key] || 'Unsorted';
    map.set(name, (map.get(name) || 0) + 1);
  }
  return [...map.entries()].map(([t, c]) => ({ t, c }));
}

const sections = [];
for (const block of BLOCK_ORDER) {
  const rows = own.questions.filter((q) => q.block === block);
  if (!rows.length) continue;
  sections.push({ name: block, topics: group(rows, 'subject').sort((a, b) => b.c - a.c) });
}
for (const q of own.questions) {
  if (!BLOCK_ORDER.includes(q.block)) {
    throw new Error(`a question sits in a block the page does not know: ${q.block}`);
  }
}
if (past.questions.length) {
  sections.push({ name: 'Previous years', topics: group(past.questions, 'subject').sort((a, b) => b.c - a.c) });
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
