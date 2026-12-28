#!/usr/bin/env node
/* NEXAMED — the site's own structure, written out for the bot.

   The bot follows the site, so the site publishes what it holds: years, modules,
   and for each module the sections the module page offers, with the items inside
   them. The bot fetches this file every few minutes; nothing is deployed when a
   page, a file or a film is added here.

   Everything is read from the tree: titles from the pages themselves, files from
   their folders. Nothing is typed by hand.
*/

import { readFileSync, writeFileSync, readdirSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets', 'data', 'bot', 'site.json');
const ORIGIN = 'https://nexamedofficial.github.io';

const read = (p) => { try { return readFileSync(join(ROOT, p), 'utf8'); } catch { return ''; } };
const decode = (s) => String(s).replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ').trim();
const h1 = (html) => { const m = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html || ''); return m ? decode(m[1]) : ''; };
const title = (html) => { const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html || ''); return m ? decode(m[1]).replace(/^NEXAMED\s*[|·—-]\s*/i, '').replace(/\s*[|·—-]\s*NEXAMED$/i, '') : ''; };
const human = (s) => s.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\w/, (c) => c.toUpperCase());

/* the year pages are the site's own grouping */
const YEARS = [
  { id: '1', title: 'First year', page: 'year-1/index.html' },
  { id: '2', title: 'Second year', page: 'year-2/index.html' },
  { id: '3', title: 'Third year', page: 'year-3/index.html' },
];
const YEAR_TITLE = { 1: 'السنة الأولى', 2: 'السنة التانية', 3: 'السنة التالتة' };

const moduleTitle = (key) => {
  const html = read(`modules/${key}/index.html`);
  return h1(html) || human(key);
};

/* which quiz page belongs to which module, and where its bank lives */
const QUIZ = {
  foundation: '/foundation-quiz/',
  cns: '/cns-quiz/',
  'concept-2': '/concept-2-quiz/',
  id1: '/modules/id1/questions/',
  tropical: '/tropical-quiz/',
};

/* the materials folders as the site files them */
const MATERIAL_MODULES = {
  foundation: ['anatomy', 'biochem', 'embryology', 'histology', 'physiology'],
  id1: ['id1'],
  tropical: ['tropical-medicine'],
};

const sizeOf = (p) => { try { return statSync(join(ROOT, p)).size; } catch { return 0; } };
const exists = (p) => { try { return statSync(join(ROOT, p)).isFile(); } catch { return false; } };

function walk(dir, out = []) {
  let entries = [];
  try { entries = readdirSync(join(ROOT, dir), { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

const files = walk('assets').concat(walk('theory'), walk('materials'), walk('modules'), walk('updates'));
const pdfs = files.filter((f) => f.toLowerCase().endsWith('.pdf'));
const videos = files.filter((f) => f.toLowerCase().endsWith('.mp4'));

const moduleKeys = readdirSync(join(ROOT, 'modules'), { withFileTypes: true })
  .filter((e) => e.isDirectory()).map((e) => e.name).sort();

const modules = {};
for (const key of moduleKeys) {
  const sections = [];

  /* theory: the module's own theory pages, read from the pages themselves */
  const theoryItems = [];
  if (key === 'foundation') {
    for (const f of files.filter((x) => /^theory\/theory-\d\d-.*\.html$/.test(x)).sort()) {
      const html = read(f);
      const t = h1(html) || title(html) || human(basename(f, '.html'));
      /* a page that only says the content moved is not an item of its own */
      if (/^moved to mind maps$/i.test(t)) continue;
      theoryItems.push({ t, u: `${ORIGIN}/${f}` });
    }
  }
  for (const f of files.filter((x) => x.startsWith(`theory/${key}/`) && x.endsWith('.html')).sort()) {
    const html = read(f);
    theoryItems.push({ t: h1(html) || title(html) || human(basename(f, '.html')), u: `${ORIGIN}/${f.replace(/index\.html$/, '')}` });
  }
  if (theoryItems.length) sections.push({ key: 'theory', title: 'Theory', items: theoryItems });

  /* questions: the module's own page on the site */
  if (QUIZ[key]) {
    const html = read(`modules/${key}/index.html`);
    const live = /Question sets|Questions live|Open the question bank|Open the question sets/.test(html);
    if (live) sections.push({ key: 'questions', title: 'Questions', items: [{ t: `${moduleTitle(key)} questions`, u: ORIGIN + QUIZ[key] }] });
  }

  /* materials: the module's folders, one group per subject, the way the site files them */
  const groups = [];
  for (const sub of MATERIAL_MODULES[key] || []) {
    const inSub = pdfs.filter((p) => p.startsWith(`assets/materials/${sub}/`));
    if (!inSub.length) continue;
    const items = [];
    for (const p of inSub.sort()) {
      /* a part is one half of a split book, not a book of its own: the book
         itself carries both parts, so the halves are not listed again */
      const half = p.match(/^(.*) part \d+\.pdf$/i);
      if (half && inSub.includes(`${half[1]}.pdf`)) continue;
      const name = human(basename(p, '.pdf').replace(/-[0-9a-f]{8}$/i, ''));
      const size = sizeOf(p);
      if (size > 20 * 1024 * 1024) {
        const base = p.replace(/\.pdf$/i, '');
        const part1 = `${base} part 1.pdf`, part2 = `${base} part 2.pdf`;
        if (exists(part1) && exists(part2)) {
          items.push({ t: name, parts: [`${ORIGIN}/${part1}`, `${ORIGIN}/${part2}`] });
          continue;
        }
      }
      items.push({ t: name, u: `${ORIGIN}/${p}` });
    }
    groups.push({ t: human(sub), items });
  }
  if (groups.length) sections.push({ key: 'materials', title: 'Materials', groups });

  /* films */
  const films = [];
  for (const v of videos) {
    if (key === 'tropical' && v.startsWith('assets/videos/')) films.push({ t: human(basename(v, '.mp4')), u: `${ORIGIN}/${v}` });
  }
  if (key === 'id1') films.push({ t: 'ID1 revision film · Para', u: `${ORIGIN}/theory/id1/revision.html` });
  if (films.length) sections.push({ key: 'films', title: 'Films', items: films });

  modules[key] = { title: moduleTitle(key), page: `${ORIGIN}/modules/${key}/`, sections };
}

/* mind maps come from the bot's own file list, grouped by the subject they were filed under */
let mindMaps = [];
try {
  const res = await fetch('https://nexamed-bot.nexamed.workers.dev/list?section=mindmaps', { headers: { 'user-agent': 'nexamed-build' } });
  const data = await res.json();
  const byModule = new Map();
  for (const item of data.items || []) {
    const k = item.module || 'other';
    if (!byModule.has(k)) byModule.set(k, []);
    byModule.get(k).push({ t: item.name, u: item.url });
  }
  mindMaps = [...byModule.entries()].map(([k, items]) => ({ module: k, items }));
} catch {
  mindMaps = [];
}
const SUBJECT_ALIAS = { biochemistry: 'biochem', 'tropical-medicine': 'tropical-medicine' };
for (const group of mindMaps) {
  const subject = SUBJECT_ALIAS[group.module] || group.module;
  const target = Object.keys(MATERIAL_MODULES).find((m) => MATERIAL_MODULES[m].includes(subject))
    || (subject === 'tropical-medicine' ? 'tropical' : subject);
  if (!modules[target]) continue;
  const sec = modules[target].sections.find((s) => s.key === 'mindmaps');
  if (sec) sec.groups.push({ t: human(group.module), items: group.items });
  else modules[target].sections.push({ key: 'mindmaps', title: 'Mind maps', groups: [{ t: human(group.module), items: group.items }] });
}

/* the updates feed, newest first, as its own section on every year */
const feed = (() => { try { return JSON.parse(read('updates/updates.json')); } catch { return []; } })();
const updateItems = (Array.isArray(feed) ? feed : []).slice(0, 30)
  .filter((e) => e && e.title)
  .map((e) => ({ t: e.title, u: e.href ? (/^https?:/.test(e.href) ? e.href : ORIGIN + e.href) : `${ORIGIN}/updates/` }));

const years = YEARS.map((y) => {
  const html = read(y.page);
  const keys = [...new Set([...html.matchAll(/href="\/modules\/([a-z0-9-]+)"/g)].map((m) => m[1]))];
  return {
    id: y.id,
    title: YEAR_TITLE[y.id] || y.title,
    modules: keys.filter((k) => modules[k]).map((k) => ({ key: k, title: modules[k].title })),
  };
});

const out = {
  built: new Date().toISOString().slice(0, 10),
  years,
  modules,
  updates: updateItems,
};

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(out) + '\n');
const count = (o) => (o.items ? o.items.length : (o.groups || []).reduce((n, g) => n + g.items.length, 0));
let total = 0;
for (const [k, m] of Object.entries(modules)) {
  total += m.sections.reduce((n, s) => n + count(s), 0);
  console.log(k, m.sections.map((s) => `${s.title}:${count(s)}`).join(' '));
}
console.log('modules', Object.keys(modules).length, 'items', total, 'updates', updateItems.length);
