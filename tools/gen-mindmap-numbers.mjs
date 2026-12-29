// The number on a mind-map card is the number the lecture itself carries.
//   node tools/gen-mindmap-numbers.mjs           rewrite the numbers
//   node tools/gen-mindmap-numbers.mjs --check   fail if a card would print a stale one
// The number is read from the PDF's own first page ("EMBRYOLOGY · LECTURE 13"),
// never from the file name and never typed by hand: a file whose name lost its
// number still gets the right one, and a file that prints no number gets none.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, basename } from 'node:path';

const ROOT = new URL('../', import.meta.url).pathname;
const OUT = join(ROOT, 'assets/data/mindmap-numbers.json');
const check = process.argv.includes('--check');

function pdfs(dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...pdfs(p));
    else if (/\.pdf$/i.test(name)) out.push(p);
  }
  return out;
}

function firstPageText(file) {
  try {
    return execFileSync('pdftotext', ['-f', '1', '-l', '1', file, '-'], {
      encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'ignore']
    });
  } catch (err) {
    throw new Error('pdftotext could not read ' + file + ' (' + err.message + ')');
  }
}

const rows = {};
let numbered = 0;
let plain = 0;
for (const file of pdfs(join(ROOT, 'assets/materials'))) {
  /* the covers letter-space the line ("A N ATO M Y · L E C T U R E 0 7"), so the
     page is read with every space taken out: LECTURE07 and LECTURE 07 both read
     the same once the spacing is gone. */
  const flat = firstPageText(file).replace(/\s+/g, '');
  const m = /(LECTURE|CHAPTER)(\d{1,2})(?!\d)/i.exec(flat);
  const name = basename(file);
  if (m) {
    rows[name] = { kind: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), n: String(Number(m[2])).padStart(2, '0') };
    numbered += 1;
  } else {
    plain += 1;
  }
}

const body = JSON.stringify(rows, null, 2) + '\n';

if (check) {
  let have = '';
  try { have = readFileSync(OUT, 'utf8'); } catch (err) { have = ''; }
  if (have !== body) {
    console.error('mind-map numbers are stale: run node tools/gen-mindmap-numbers.mjs');
    process.exit(1);
  }
  console.log('mind-map numbers ok: ' + numbered + ' numbered, ' + plain + ' without a number');
} else {
  writeFileSync(OUT, body);
  console.log('wrote ' + OUT + ': ' + numbered + ' numbered, ' + plain + ' without a number');
}
