/* NEXAMED — the seven Blood sets, listed on /practical/blood/ itself.
   The day counts are counted from the page's own spot articles and the paper
   counts from the bank JSONs, so no number here is typed by hand. The year on
   each paper card is the one its page already prints as its title.
   usage: node tools/gen-blood-sets.mjs */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = join(ROOT, 'practical/blood/index.html');
const START = '<!-- blood-sets:start -->';
const END = '<!-- blood-sets:end -->';

const papers = ['medscope', 'note2', 'nebras', 'bday2', 'veryimp'];
const page = readFileSync(PAGE, 'utf8');

const dayCount = (prefix) => (page.match(new RegExp('id="' + prefix + '_s\\d+"', 'g')) || []).length;
const dayOne = dayCount('day1');
const dayTwo = dayCount('day2');

const card = (href, num, unit, name, note) =>
  `        <a class="qsub-card" href="${href}"><span class="qsub-body"><span class="qsub-num">${num}<em>${unit}</em></span><span class="qsub-name">${name}</span><span class="mmsub-note">${note}</span></span></a>`;

const dayCards = [
  card('/practical/blood/#day-one', dayOne, 'spots', 'Blood · Day One', 'Practical haematology, day one'),
  card('/practical/blood/#day-two', dayTwo, 'spots', 'Blood · Day Two', 'Practical haematology, day two')
].join('\n');

const paperCards = papers.map((id) => {
  const data = JSON.parse(readFileSync(join(ROOT, 'assets/data/practical-' + id + '.json'), 'utf8'));
  const paperPage = readFileSync(join(ROOT, 'practical/' + id + '/index.html'), 'utf8');
  const year = (paperPage.match(/<h1>([^<]*)<\/h1>/) || [, ''])[1];
  return card('/practical/' + id + '/', data.spots.length, 'spots', year + ' · ' + data.title, 'Question paper');
}).join('\n');

const block = `${START}
<h2 id="sets">Seven Blood sets</h2>
<p class="q">Two practical days and the five question papers, each on its own page. Every number below is counted from that page.</p>
<div class="qsub-grid">
${dayCards}
</div>
<h2 id="papers">The five question papers</h2>
<p class="q">Each paper prints its own source under its year, and where a paper disagrees with the book the book's answer is the one shown.</p>
<div class="qsub-grid">
${paperCards}
</div>
${END}`;

const before = page.indexOf(START);
const next = before >= 0
  ? page.slice(0, before) + block + page.slice(page.indexOf(END) + END.length)
  : page.replace(/(<h2 id="day-one">)/, block + '\n$1');
writeFileSync(PAGE, next);
console.log('blood sets: day one ' + dayOne + ', day two ' + dayTwo + ', papers ' + papers.length);
