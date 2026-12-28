#!/usr/bin/env node
/* NEXAMED — the updates feed, generated from the publish itself.

   Every entry in /updates/updates.json that this script writes was produced from
   the tree, not typed by a person: the name comes from the page's own <h1>, or
   from the file's own name, and the link comes from its path.

   It works by keeping a manifest, assets/data/published.json, of every surface
   that has already been announced. A path in the tree that is not in the
   manifest is new, and becomes one entry. Running it again therefore announces
   nothing: the manifest now holds that path.

   usage:
     node tools/gen-updates.mjs --seed     first run only: record what is already
                                           there, announce nothing
     node tools/gen-updates.mjs            announce what is new, rewrite the manifest
     node tools/gen-updates.mjs --check    say what would be announced, write nothing
*/

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FEED = join(ROOT, 'updates', 'updates.json');
const MANIFEST = join(ROOT, 'assets', 'data', 'published.json');

const args = process.argv.slice(2);
const SEED = args.includes('--seed');
const CHECK = args.includes('--check');

/* what counts as a publish, and how each kind is named and linked */
const RULES = [
  {
    kind: 'set',
    test: (p) => /^modules\/[^/]+\/questions\/index\.html$/.test(p),
    name: (p, html) => title(html) || h1(html) || `${segment(p, 1)} question sets`,
    href: (p) => '/' + dirname(p) + '/',
  },
  {
    kind: 'module',
    test: (p) => /^modules\/[^/]+\/index\.html$/.test(p),
    name: (p, html) => h1(html) || segment(p, 1).toUpperCase(),
    href: (p) => '/' + dirname(p) + '/',
  },
  {
    kind: 'theory',
    test: (p) => /^theory\/.+\.html$/.test(p),
    name: (p, html) => title(html) || h1(html) || humanise(basename(p, '.html')),
    href: (p) => '/' + p.replace(/index\.html$/, ''),
  },
  {
    kind: 'bank',
    test: (p) => /^(assets\/)?materials\/.+\.pdf$/i.test(p),
    name: (p) => humanise(stripHash(basename(p, '.pdf'))),
    href: (p) => '/' + p,
  },
  {
    kind: 'film',
    test: (p) => /^assets\/videos\/.+\.mp4$/i.test(p),
    name: (p) => humanise(stripHash(basename(p, '.mp4'))),
    href: (p) => '/' + p,
  },
];

/* nothing under these is a publish */
const SKIP = [/^\.git\//, /^node_modules\//, /^admin\//, /^assets\/data\//, /^updates\//,
  /^tools\//, /^\.github\//, /^netlify\//, /^supabase\//];

const decode = (s) => String(s)
  .replace(/<[^>]*>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ').trim();

function h1(html) {
  const m = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html || '');
  return m ? decode(m[1]) : '';
}

function title(html) {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html || '');
  return m ? decode(m[1]).replace(/^NEXAMED\s*[|·—-]\s*/i, '') : '';
}

const segment = (p, i) => p.split('/')[i] || '';
const stripHash = (s) => s.replace(/-[0-9a-f]{8}$/i, '');
const humanise = (s) => s.replace(/[_]+/g, ' ').replace(/\s*-\s*/g, ' - ').replace(/\s+/g, ' ').trim();

function walk(dir, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    const rel = full.slice(ROOT.length + 1).split('\\').join('/');
    if (SKIP.some((re) => re.test(rel))) continue;
    if (entry.isDirectory()) { walk(full, out); continue; }
    out.push(rel);
  }
  return out;
}

function surfaces() {
  const found = {};
  for (const rel of walk(ROOT, [])) {
    const rule = RULES.find((r) => r.test(rel));
    if (!rule) continue;
    let html = '';
    if (extname(rel) === '.html') {
      try { html = readFileSync(join(ROOT, rel), 'utf8'); } catch { html = ''; }
    }
    found[rel] = { kind: rule.kind, name: rule.name(rel, html), href: rule.href(rel) };
  }
  return found;
}

const today = () => new Date().toISOString().slice(0, 10);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

function readJson(file, fallback) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
}

const tree = surfaces();
const manifest = readJson(MANIFEST, { version: 1, surfaces: {} });
const feed = readJson(FEED, []);
const known = manifest.surfaces || {};
const haveIds = new Set((Array.isArray(feed) ? feed : []).map((e) => e && e.id));

const fresh = Object.keys(tree).filter((p) => !known[p]).sort();
const entries = [];
for (const path of fresh) {
  const s = tree[path];
  const id = `upd-${s.kind}-${slug(s.name)}-${today()}`;
  if (haveIds.has(id)) continue;          /* the same thing cannot land twice */
  haveIds.add(id);
  entries.push({ id, date: today(), title: `New on NEXAMED: ${s.name}`, href: s.href, kind: s.kind });
}

const summary = {
  mode: SEED ? 'seed' : (CHECK ? 'check' : 'write'),
  surfaces: Object.keys(tree).length,
  known: Object.keys(known).length,
  new: fresh.length,
  entries: entries.map((e) => ({ id: e.id, title: e.title, href: e.href })),
};

if (CHECK) {
  console.log(JSON.stringify(summary, null, 2));
  process.exit(0);
}

if (SEED) {
  writeFileSync(MANIFEST, JSON.stringify({ version: 1, seeded: today(), surfaces: tree }, null, 2) + '\n');
  console.log(JSON.stringify({ mode: 'seed', surfaces: Object.keys(tree).length, entries: [] }, null, 2));
  process.exit(0);
}

if (entries.length) {
  const next = entries.concat(Array.isArray(feed) ? feed : []);
  writeFileSync(FEED, JSON.stringify(next, null, 2) + '\n');
}
writeFileSync(MANIFEST, JSON.stringify({ version: 1, seeded: manifest.seeded || today(), surfaces: tree }, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
