/* NEXAMED — the two live routes on the GIT module page.
   The spot count and the paper's minutes are read from the exam bank, never typed.
   usage: node tools/gen-module-git-routes.mjs */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = join(ROOT, 'modules/git/index.html');

const window = {};
new Function('window', readFileSync(join(ROOT, 'assets/practical-git-exams.js'), 'utf8'))(window);
const set = window.NX_PRACTICAL_DATA.sets[0];
const spots = set.spots.length;
const minutes = set.minutes;

const foot = (pill, href, label) =>
  `<div class="route-foot"><span class="pill pill--live"><span class="dot"></span>${pill}</span>` +
  `<a class="btn btn--sm" href="${href}">${label} <span aria-hidden="true">&rarr;</span></a></div>`;

let html = readFileSync(PAGE, 'utf8');
const replaceFoot = (route, replacement) => {
  const re = new RegExp('(<h2 data-route="' + route + '">[\\s\\S]*?)(<div class="route-foot">[\\s\\S]*?</div>)');
  if (!re.test(html)) throw new Error('route-foot not found for ' + route);
  html = html.replace(re, (m, head) => head + replacement);
};

replaceFoot('practical', foot('Available now', '/practical/git/', `Open the practical · ${spots} spots`));
replaceFoot('questions', foot('Available now', '/practical/git/?start=exam', `Sit the exam · ${spots} spots · ${minutes} minutes`));

writeFileSync(PAGE, html);
console.log('modules/git: practical and questions wired —', spots, 'spots,', minutes, 'minutes');
