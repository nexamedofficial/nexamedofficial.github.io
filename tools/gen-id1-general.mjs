// Build /id1-quiz/general/ — the block bank's own page.
//   node tools/gen-id1-general.mjs
// Every block, every lecture and every count comes from assets/id1-questions.js,
// in the same order the question-sets page uses, and each row opens that set.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'id1-quiz/general/index.html');

const src = readFileSync(join(ROOT, 'assets/id1-questions.js'), 'utf8');
const window = {};
new Function('window', src)(window);
const questions = window.QUIZ_QUESTIONS || [];
const blocks = window.QUIZ_BLOCKS || [];

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const BLOCK1 = JSON.parse(readFileSync(join(ROOT, 'assets/data/id1-block1.json'), 'utf8'));
const total = questions.length;
const order = blocks.map((b) => b.value);
const groups = order.map((value) => {
  const rows = questions.filter((q) => q.block === value);
  const bySubject = new Map();
  for (const q of rows) {
    const key = q.subject || 'Unsorted';
    bySubject.set(key, (bySubject.get(key) || 0) + 1);
  }
  return { value, label: (blocks.find((b) => b.value === value) || {}).label || value, count: rows.length, subjects: [...bySubject.entries()] };
}).filter((g) => g.count);

const setUrl = (subject) => '/id1-quiz/?subject=' + encodeURIComponent(subject);
const blockUrl = (block) => '/id1-quiz/?block=' + encodeURIComponent(block);

const section = (g) => `
      <section class="gs-block" id="${esc(g.value.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}">
        <div class="gs-head">
          <div>
            ${g.label && g.label !== g.value ? `<p class="gs-eyebrow">${esc(g.label)}</p>` : ''}
            <h2>${esc(g.value)}</h2>
          </div>
          <a class="gs-open" href="${esc(blockUrl(g.value))}">Open the whole block · ${g.count} <span aria-hidden="true">&rarr;</span></a>
        </div>
        <ul class="gs-list">
          ${g.subjects.map(([subject, n]) => `<li><a href="${esc(setUrl(subject))}"><span class="gs-name">${esc(subject.startsWith(g.value + ' \u00b7 ') ? subject.slice(g.value.length + 3) : subject)}</span><span class="gs-n">${n}</span><span class="gs-go" aria-hidden="true">&rarr;</span></a></li>`).join('\n          ')}
        </ul>
      </section>`;

const page = `<!doctype html>
<html lang="en">
<head>
<script src="/assets/gate.js?v=5"></script>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>NEXAMED | ID1 general questions — ${total} questions</title>
<meta name="description" content="${total} ID1 block questions, grouped by block and by lecture, each group opening its own set.">
<link rel="canonical" href="https://nexamedofficial.github.io/id1-quiz/general/">
<link rel="icon" href="/assets/favicon.png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png">
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Noto+Sans+Arabic:wght@400;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/style.css?v=32">
<script src="/assets/theme.js"></script>
<style>
  .gs{max-width:900px;margin:0 auto;padding:10px 16px 56px}
  .gs h1{margin:.15em 0 .25em}
  .gs .lede{opacity:.82;margin:0 0 8px}
  .gs-stats{display:flex;gap:22px;flex-wrap:wrap;margin:18px 0 26px}
  .gs-stats div{min-width:96px}
  .gs-stats strong{display:block;font-size:1.6rem;font-weight:800;color:var(--gold,#b8860b)}
  .gs-stats span{font-size:.8rem;opacity:.65}
  .gs-block{margin:0 0 30px}
  .gs-head{display:flex;align-items:flex-end;justify-content:space-between;gap:14px;flex-wrap:wrap;margin:0 0 10px}
  .gs-eyebrow{font-size:.7rem;letter-spacing:.14em;text-transform:uppercase;opacity:.6;margin:0}
  .gs-head h2{margin:2px 0 0;font-size:1.2rem}
  .gs-open{font-size:.85rem;font-weight:700;text-decoration:none;color:inherit;border-bottom:1px solid currentColor;opacity:.85}
  .gs-list{list-style:none;margin:0;padding:0;border:1px solid var(--line-2,#e2ddd2);border-radius:14px;overflow:hidden;background:var(--surface-tile-c,#fff)}
  .gs-list li + li{border-top:1px solid var(--line-2,#e2ddd2)}
  .gs-list a{display:grid;grid-template-columns:1fr auto auto;gap:12px;align-items:center;padding:13px 16px;text-decoration:none;color:inherit}
  .gs-list a:hover{background:rgba(0,0,0,.03)}
  .gs-name{font-size:.95rem;line-height:1.4}
  .gs-n{font-size:.85rem;opacity:.6;font-variant-numeric:tabular-nums}
  .gs-go{opacity:.45}
  .gs-note{margin:10px 2px 0;font-size:.82rem;opacity:.65;line-height:1.6}
</style>
</head>
<body>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/"><img class="brand-mark" src="/assets/logo-mark.png" alt="" width="40" height="40"><span class="brand-text"><strong>NEXAMED</strong><span>Home of Peace</span></span></a>
    <nav class="header-nav" aria-label="Primary"><a class="back" href="/id1-quiz/"><span aria-hidden="true">&larr;</span> ID1 questions</a><a class="nav-link" href="/id1-quiz/past/">Past papers</a><a class="nav-link" href="/modules/id1/">ID1</a><a class="nav-link" href="/updates/">تحديثات</a></nav>
  </div>
</header>
<main class="nx-gated"><div class="gs">
  <p class="eyebrow">NEXAMED / ID1 / GENERAL QUESTIONS</p>
  <h1>The block bank</h1>
  <p class="lede">${total} questions written across the module, by block and by lecture rather than drawn from one paper. Pick a block, or a single lecture inside it, and its questions open.</p>
  <div class="gs-stats">
    <div><strong>${total}</strong><span>Questions</span></div>
    <div><strong>${groups.length}</strong><span>Blocks</span></div>
    <div><strong>${groups.reduce((n, g) => n + g.subjects.length, 0)}</strong><span>Lectures</span></div>
  </div>
      <section class="gs-block" id="block-1">
        <div class="gs-head">
          <div>
            <p class="gs-eyebrow">Block 1 · Immunology</p>
            <h2>Block 1</h2>
          </div>
        </div>
        <ul class="gs-list">
          ${BLOCK1.map((b) => `<li><a href="${esc(b.href)}"><span class="gs-name">${esc(b.title.replace(/\s*Open.*$/, ''))}</span><span class="gs-go" aria-hidden="true">&nearr;</span></a></li>`).join('\n          ')}
        </ul>
        <p class="gs-note">Block 1&rsquo;s questions are counted in their own bank, not in the ${total} here: they live in the immunology book and its lesson exam, and the ${total} on this page are the block bank for Blocks 2 to 6.</p>
      </section>
${groups.map(section).join('\n')}
</div></main>
<footer class="site-footer">
  <div class="wrap">
    <a class="footer-brand" href="/"><img src="/assets/logo.png" alt="Nexamed, Home of Peace"></a>
    <div class="footer-links"><a href="/">Home</a><a href="/id1-quiz/">ID1 questions</a><a href="/id1-quiz/past/">Past papers</a><a href="/modules/id1/">ID1</a><a href="/credits/">Image credits</a><a class="footer-tg" href="https://t.me/Ahmedayman456" target="_blank" rel="noopener">Telegram contact</a></div>
    <span class="footer-note">Team NEXAMED &middot; Alexandria</span>
  </div>
</footer>
<script src="/assets/install.js?v=5" defer></script>
<script src="/assets/site-extras.js?v=23" defer></script>
<script src="/assets/back.js" defer></script>
</body>
</html>
`;

mkdirSync(join(ROOT, 'id1-quiz/general'), { recursive: true });
writeFileSync(OUT, page);
console.log('wrote id1-quiz/general/index.html:', total, 'questions,', groups.length, 'blocks');
