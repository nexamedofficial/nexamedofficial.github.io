/* NEXAMED — a lecture summary page.
   Takes one content file (the whole lecture, in the lecture's own order) and wraps
   it in the site's own shell, so every summary looks like the rest of the site and
   nothing has to be retyped per lecture.
   usage: node tools/gen-lecture-summary.mjs --subject physiology --slug <slug> \
            --title "Lecture 1 · Transport across the cell membrane" \
            --doctor "Dr Aliaa" --duration "1 h 08 m" \
            --source "Recorded lecture, Dr Aliaa, physiology" \
            --body content/lecture-summaries/<file>.html \
            --minutes 68 --words <n> [--out theory/physiology/summary/<slug>/] */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (name, fallback) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : fallback; };

const SUBJECT = arg('subject', '');
const SLUG = arg('slug', '');
const TITLE = arg('title', '');
const DOCTOR = arg('doctor', '');
const DURATION = arg('duration', '');
const SOURCE = arg('source', '');
const BODY = arg('body', '');
const MINUTES = arg('minutes', '');
const WORDS = arg('words', '');
if (!SUBJECT || !SLUG || !TITLE || !BODY) {
  console.error('usage: node tools/gen-lecture-summary.mjs --subject <s> --slug <slug> --title "<title>" --body <content file>');
  process.exit(2);
}
const OUT = (arg('out', 'theory/' + SUBJECT + '/summary/' + SLUG + '/')).replace(/\/+$/, '') + '/';

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const shell = readFileSync(join(ROOT, 'theory', SUBJECT, 'index.html'), 'utf8');
const head = shell.slice(0, shell.indexOf('</head>') + '</head>'.length);
const header = shell.slice(shell.indexOf('<header class="site-header">'), shell.indexOf('</header>') + '</header>'.length);
const footer = shell.slice(shell.indexOf('<footer class="site-footer">'), shell.indexOf('</footer>') + '</footer>'.length);
const body = readFileSync(join(ROOT, BODY), 'utf8');
const words = WORDS || String((body.replace(/<[^>]+>/g, ' ').match(/\S+/g) || []).length);

const pageHead = head
  .replace(/<title>[^<]*<\/title>/, '<title>NEXAMED | ' + esc(TITLE) + ' — the whole lecture</title>')
  .replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + esc(TITLE) + ': the whole lecture in its own order, ' + words + ' words, everything it defines, classifies and explains.">')
  .replace(/<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="https://nexamedofficial.github.io/' + OUT + '">')
  .replace(/<meta property="og:title" content="[^"]*">/, '<meta property="og:title" content="NEXAMED | ' + esc(TITLE) + '">')
  .replace(/<meta property="og:description" content="[^"]*">/, '<meta property="og:description" content="' + esc(TITLE) + ': the whole lecture in its own order.">')
  .replace(/<meta property="og:url" content="[^"]*">/, '<meta property="og:url" content="https://nexamedofficial.github.io/' + OUT + '">')
  .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, '<script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebPage', '@id': 'https://nexamedofficial.github.io/' + OUT, url: 'https://nexamedofficial.github.io/' + OUT, name: 'NEXAMED | ' + TITLE, isAccessibleForFree: false, hasPart: { '@type': 'WebPageElement', isAccessibleForFree: false, cssSelector: '.nx-gated' } }) + '</script>');

const style = `<style>
.nx-sum-toc{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 0}
.nx-sum-toc a{font-size:.82rem;padding:7px 12px;border:1px solid var(--gold-line-soft);border-radius:999px;color:var(--ink);text-decoration:none;background:var(--surface-tile-c)}
.nx-sum-toc a:hover{border-color:var(--gold);color:var(--gold)}
.nx-sum-table{width:100%;border-collapse:collapse;margin:16px 0;font-size:.9rem}
.nx-sum-table th,.nx-sum-table td{text-align:left;padding:9px 10px;border-bottom:1px solid var(--line);vertical-align:top}
.nx-sum-table th{font-size:.78rem;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.nx-sum-fig{margin:18px 0;padding:14px;border:1px solid var(--line);border-radius:14px;background:var(--surface-tile-c)}
.nx-sum-fig svg{width:100%;height:auto;display:block}
.nx-sum-fig figcaption{margin-top:10px;font-size:.82rem;color:var(--muted)}
.nx-sum-callout{margin:16px 0;padding:12px 14px;border-left:3px solid var(--gold);background:var(--surface-tile-c);border-radius:0 10px 10px 0}
.nx-sum-callout p{margin:0;font-size:.9rem}
.nx-sum-hero{padding:26px 0 6px}
.nx-sum-meta{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 0}
.nx-sum-meta span{font-size:.76rem;padding:5px 10px;border-radius:999px;border:1px solid var(--gold-line-soft);color:var(--muted)}
</style>`;

const page = `${pageHead.replace('</head>', style + '\n</head>')}
<body>
${header}
<main class="nx-gated">
  <section class="section" style="padding-top:clamp(24px,4vw,40px)">
    <div class="wrap">
      <p class="eyebrow">${esc(SUBJECT.charAt(0).toUpperCase() + SUBJECT.slice(1))} · lecture summary</p>
      <h1>${esc(TITLE)}</h1>
      <p class="lede">The whole lecture, written out in the order it was given, so it can be revised from with the lecture closed.</p>
      <div class="nx-sum-meta">
        ${DOCTOR ? '<span>' + esc(DOCTOR) + '</span>' : ''}
        ${DURATION ? '<span>' + esc(DURATION) + '</span>' : ''}
        ${MINUTES ? '<span>' + esc(MINUTES) + ' minutes of lecture</span>' : ''}
        <span>${esc(words)} words</span>
        ${SOURCE ? '<span>' + esc(SOURCE) + '</span>' : ''}
      </div>
      <p class="nx-help" style="margin-top:14px"><a href="/theory/${esc(SUBJECT)}/">&larr; Back to ${esc(SUBJECT)} theory</a></p>
    </div>
  </section>
${body}
</main>
${footer}
</body>
</html>
`;

mkdirSync(join(ROOT, OUT), { recursive: true });
writeFileSync(join(ROOT, OUT, 'index.html'), page);
console.log('wrote ' + OUT + 'index.html — ' + words + ' words');
