// Build /practical/git/ from assets/data/practical-git.json.
//   node tools/gen-practical-git.mjs
// Every spot, question, answer and mark on the page comes from that file, which
// tools/practical-git.py reads out of the book's PDF. Nothing here is typed by
// hand except the page's own furniture.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = JSON.parse(readFileSync(join(ROOT, 'assets/data/practical-git.json'), 'utf8'));
const OUT = join(ROOT, 'practical/git/index.html');

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const ORDER = ['Histology', 'Anatomy', 'Physiology', 'Biochemistry'];
const slug = (s) => s.toLowerCase();

const bySubject = ORDER.map((name) => ({ name, spots: DATA.spots.filter((s) => s.subject === name) }));
const total = DATA.spots.length;

const card = (spot) => {
  const pics = spot.images.map((src, i) => `
          <a class="gi-fig" href="${esc(src)}" target="_blank" rel="noopener">
            <img src="${esc(src)}" alt="${esc(spot.subject)} spot ${spot.n} figure ${i + 1}" loading="lazy" decoding="async">
          </a>`).join('');
  const qs = spot.questions.map((q) => `<li><b>${esc(q.label)}.</b> ${esc(q.text)}</li>`).join('');
  const as = spot.answers.map((a) => `<li><b>${esc(a.label)}.</b> ${esc(a.text)}</li>`).join('');
  const note = spot.note ? `<p class="gi-note" dir="rtl" lang="ar">${esc(spot.note)}</p>` : '';
  return `
      <article class="gi-spot" id="s${slug(spot.subject)}-${spot.n}">
        <div class="gi-side">
          <p class="gi-exam">GIT Practical</p>
          <p class="gi-subj">${esc(spot.subject)}</p>
          <p class="gi-no">Spot ${spot.n}</p>
          <p class="gi-sec">${esc(spot.section)}</p>
          <p class="gi-marks">Marks: /${spot.marks}</p>
        </div>
        <div class="gi-body">
          <p class="gi-label">Question</p>
          <div class="gi-figs">${pics}</div>
          <ol class="gi-qs">${qs}</ol>
          <details class="gi-ans">
            <summary>Show the model answer</summary>
            ${spot.title ? `<p class="gi-title">${esc(spot.title)}</p>` : ''}
            <ol class="gi-as">${as}</ol>
            ${note}
          </details>
        </div>
      </article>`;
};

const sections = bySubject.map(({ name, spots }) => `
    <section class="gi-section" id="${slug(name)}">
      <h2>${name} <span>${spots.length} spot${spots.length === 1 ? '' : 's'}</span></h2>
      ${spots.map(card).join('')}
    </section>`).join('');

const chips = bySubject.map(({ name, spots }) =>
  `<a href="#${slug(name)}">${name} · ${spots.length}</a>`).join('');

const page = `<!doctype html>
<html lang="en">
<head>
<script src="/assets/gate.js?v=5"></script>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>NEXAMED | GIT practical spots — ${total} spots</title>
<meta name="description" content="${total} GIT practical spots from the GIT Practical book, subject by subject, each with its image, its questions, its model answer and its marks.">
<link rel="canonical" href="https://nexamedofficial.github.io/practical/git/">
<link rel="icon" href="/assets/favicon.png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png">
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Noto+Sans+Arabic:wght@400;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/style.css?v=32">
<script src="/assets/theme.js"></script>
<style>
  .gi{max-width:980px;margin:0 auto;padding:8px 16px 56px}
  .gi h1{margin:.15em 0 .2em}
  .gi .lede{opacity:.82;margin:0 0 18px}
  .gi-nav{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 26px}
  .gi-nav a{padding:7px 14px;border:1px solid var(--line-2,#d8d2c6);border-radius:999px;text-decoration:none;font-size:.9rem;color:inherit;background:var(--surface-tile-c,#fff)}
  .gi-section h2{margin:34px 0 14px;font-size:1.15rem;letter-spacing:.01em}
  .gi-section h2 span{font-size:.8rem;font-weight:500;opacity:.6;margin-left:8px}
  .gi-spot{display:grid;grid-template-columns:196px 1fr;border:1px solid var(--line-2,#e2ddd2);border-radius:16px;overflow:hidden;margin:0 0 18px;background:var(--surface-tile-c,#fff)}
  .gi-side{background:#5c1230;color:#f7e9ee;padding:16px 16px 18px;display:flex;flex-direction:column;gap:2px}
  .gi-side .gi-exam{font-family:Orbitron,Manrope,sans-serif;font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:#e8b7c6;margin:0}
  .gi-side .gi-subj{font-size:.95rem;font-weight:700;margin:10px 0 0}
  .gi-side .gi-no{font-size:1.5rem;font-weight:800;line-height:1.1;margin:2px 0 0}
  .gi-side .gi-sec{font-size:.8rem;opacity:.85;margin:6px 0 0;line-height:1.35}
  .gi-side .gi-marks{margin:auto 0 0;padding-top:12px;font-size:.8rem;letter-spacing:.06em;color:#e8b7c6}
  .gi-body{padding:16px 18px 18px;min-width:0}
  .gi-label{font-size:.7rem;letter-spacing:.16em;text-transform:uppercase;opacity:.55;margin:0 0 8px}
  .gi-figs{display:grid;gap:10px;margin:0 0 12px;max-width:560px}
  .gi-fig{display:block;border:1px solid var(--line-2,#e2ddd2);border-radius:10px;overflow:hidden;background:#fff}
  .gi-fig img{display:block;width:100%;height:auto;max-height:320px;object-fit:contain;background:#fff}
  .gi-qs{margin:0 0 12px;padding-left:0;list-style:none;line-height:1.6}
  .gi-qs li{margin:0 0 6px}
  .gi-ans{border-top:1px dashed var(--line-2,#e2ddd2);padding-top:10px}
  .gi-ans summary{cursor:pointer;font-weight:700;color:#5c1230;list-style:none}
  html[data-theme="dark"] .gi-ans summary{color:#e8b7c6}
  .gi-ans summary::-webkit-details-marker{display:none}
  .gi-ans summary::before{content:"▸ ";opacity:.7}
  .gi-ans[open] summary::before{content:"▾ "}
  .gi-title{font-weight:700;margin:10px 0 4px}
  .gi-as{margin:0;padding-left:0;list-style:none;line-height:1.6}
  .gi-note{margin:10px 0 0;padding:8px 10px;background:rgba(92,18,48,.06);border-radius:8px;font-size:.86rem;line-height:1.7}
  @media (max-width:640px){
    .gi-spot{grid-template-columns:1fr}
    .gi-side{flex-direction:row;align-items:baseline;flex-wrap:wrap;gap:10px;padding:12px 14px}
    .gi-side .gi-subj,.gi-side .gi-sec{display:none}
    .gi-side .gi-exam{font-size:.66rem}
    .gi-side .gi-no{font-size:1.1rem;margin:0}
    .gi-side .gi-marks{margin:0 0 0 auto;padding:0}
  }
</style>
</head>
<body>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/">
      <img class="brand-mark" src="/assets/logo-mark.png" alt="" width="40" height="40">
      <span class="brand-text"><strong>NEXAMED</strong><span>Home of Peace</span></span>
    </a>
    <nav class="header-nav" aria-label="Primary"><a class="back" href="/practical/"><span aria-hidden="true">&larr;</span> Practical</a><a class="nav-link" href="/modules/id1/">ID1</a><a class="nav-link" href="/materials/">Materials</a><a class="nav-link" href="/books/">Books</a><a class="nav-link" href="/updates/">تحديثات</a></nav>
  </div>
</header>
<main class="nx-gated"><div class="gi">
  <p class="eyebrow">NEXAMED / PRACTICAL / GIT</p>
  <h1>GIT practical spots</h1>
  <p class="lede">${total} spots from the GIT practical book, in the book's own order: ${bySubject.map((s) => s.name + ' ' + s.spots.length).join(', ')}. Look at the image, answer the three questions yourself, then open the model answer.</p>
  <nav class="gi-nav" aria-label="Subjects">${chips}</nav>
  ${sections}
</div></main>
<footer class="site-footer">
  <div class="wrap">
    <a class="footer-brand" href="/"><img src="/assets/logo.png" alt="Nexamed, Home of Peace"></a>
    <div class="footer-links"><a href="/">Home</a><a href="/practical/">Practical</a><a href="/materials/">Materials</a><a href="/credits/">Image credits</a><a class="footer-tg" href="https://t.me/Ahmedayman456" target="_blank" rel="noopener">Telegram contact</a></div>
    <span class="footer-note">Team NEXAMED &middot; Alexandria</span>
  </div>
</footer>
<script src="/assets/install.js?v=5" defer></script>
<script src="/assets/site-extras.js?v=23" defer></script>
<script src="/assets/back.js" defer></script>
</body>
</html>
`;

writeFileSync(OUT, page);
console.log('wrote practical/git/index.html:', total, 'spots,', bySubject.map((s) => s.name + ' ' + s.spots.length).join(', '));
