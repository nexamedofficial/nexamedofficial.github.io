#!/usr/bin/env node
/* NEXAMED — the books shelf page.
   Reads assets/data/books.json and writes the cards into /books/index.html
   between the two markers. Every size on the page is measured here, from the
   file itself for a local copy and from the manifest for a file the bot
   serves, so no number is typed by hand.

   usage: node tools/gen-books.mjs [--check]
   --check  verify the page matches the manifest and every local file is on
            disk; exits 1 on any mismatch. Writes nothing. */
import { readFileSync, writeFileSync, statSync, existsSync } from 'node:fs';

const MANIFEST = 'assets/data/books.json';
const PAGE = 'books/index.html';
const START = '<!-- nx-books:start -->';
const END = '<!-- nx-books:end -->';
const check = process.argv.includes('--check');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function sizeLabel(bytes) {
  const mb = bytes / 1e6;
  return mb >= 10 ? mb.toFixed(0) + ' MB' : mb.toFixed(1) + ' MB';
}

function kindLabel(item) {
  const name = item.path || item.href || '';
  return /\.html?$/i.test(name) ? 'HTML' : 'PDF';
}

const data = JSON.parse(readFileSync(MANIFEST, 'utf8'));
const items = data.items || [];
if (!items.length) { console.error('books.json holds no items'); process.exit(1); }

const problems = [];
const groups = [];
for (const item of items) {
  if (!item.title || !item.group) { problems.push('an item is missing a title or a group'); continue; }
  let bytes = item.bytes;
  if (item.path) {
    if (!existsSync(item.path)) { problems.push('missing file: ' + item.path); continue; }
    const real = statSync(item.path).size;
    if (real !== item.bytes) problems.push(`size mismatch for ${item.path}: manifest ${item.bytes}, file ${real}`);
    bytes = real;
  } else if (!item.href) {
    problems.push('no href for ' + item.title); continue;
  }
  let g = groups.find((x) => x.name === item.group);
  if (!g) { g = { name: item.group, items: [] }; groups.push(g); }
  g.items.push({ ...item, bytes });
}

const cards = groups.map((g) => {
  const rows = g.items.map((i) =>
    `        <a class="vsub-card" href="${esc(i.href || i.path)}"${i.href ? ' target="_blank" rel="noopener noreferrer"' : ' download'}>` +
    `<strong>${esc(i.title)}</strong>` +
    `<span class="vsub-count">${kindLabel(i)} &middot; ${sizeLabel(i.bytes)}</span>` +
    `<span class="vsub-docs">${esc(i.href && i.href.startsWith('http') ? 'Download' : 'Download')}</span></a>`
  ).join('\n');
  return `      <h2 class="books-group">${esc(g.name)}</h2>\n      <div class="vsub-grid">\n${rows}\n      </div>`;
}).join('\n');

const total = items.reduce((n, i) => n + (i.bytes || 0), 0);
const html =
`${START}
      <p class="books-note">${items.length} files &middot; ${sizeLabel(total)} in total. Each card downloads the file itself.</p>
${cards}
      ${END}`;

if (check) {
  if (problems.length) { problems.forEach((p) => console.error('  ' + p)); process.exit(1); }
  const page = readFileSync(PAGE, 'utf8');
  const a = page.indexOf(START), b = page.indexOf(END);
  if (a < 0 || b < 0) { console.error('markers not found in ' + PAGE); process.exit(1); }
  if (page.slice(a, b + END.length) !== html) { console.error('page is out of date; run node tools/gen-books.mjs'); process.exit(1); }
  console.log(`books shelf ok: ${items.length} files, ${sizeLabel(total)}`);
  process.exit(0);
}

if (problems.length) { problems.forEach((p) => console.error('  ' + p)); process.exit(1); }
const page = readFileSync(PAGE, 'utf8');
const a = page.indexOf(START), b = page.indexOf(END);
if (a < 0 || b < 0) { console.error('markers not found in ' + PAGE); process.exit(1); }
writeFileSync(PAGE, page.slice(0, a) + html + page.slice(b + END.length));
console.log(`books shelf written: ${items.length} files, ${sizeLabel(total)}`);
