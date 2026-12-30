#!/usr/bin/env node
/* NEXAMED — the updates channel, the sending half.

   Takes the entries that tools/gen-updates.mjs wrote into /updates/updates.json
   and sends each one to the two places the channel reaches:

     · the Telegram channel (the bot is an administrator there)
     · every phone that turned notifications on, through the push worker

   The words are the feed's own: the line, then the link on the next line.

   No secret is written in this file. It reads them from the environment, so the
   same script runs on the publishing machine and in the publish workflow:
     TELEGRAM_BOT_TOKEN   the bot's token
     TELEGRAM_CHANNEL     the channel, default @NEXAMEDOffical
     PUSH_SECRET          the push worker's secret path
     PUSH_PASS            the panel password, when one is set

   Progress is kept in assets/data/announced.json per entry and per place, so a
   run that dies halfway never sends the same thing twice: the next run sends
   only what is still missing.

   usage:
     node tools/announce-updates.mjs --dry-run     say what would go, send nothing
     node tools/announce-updates.mjs               send everything not yet sent
     node tools/announce-updates.mjs --id <id>     send one entry
     node tools/announce-updates.mjs --feed-url https://nexamedofficial.github.io/updates/updates.json
     flags: --no-telegram  --no-push  --state <file>
*/

import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FEED = join(ROOT, 'updates', 'updates.json');
const ORIGIN = 'https://nexamedofficial.github.io';

const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const ONLY = (() => { const i = args.indexOf('--id'); return i >= 0 ? args[i + 1] : ''; })();
const DO_TG = !args.includes('--no-telegram');
const DO_PUSH = !args.includes('--no-push');
/* a preview names entries that have already gone out, so the wording of a batch
   can be read without sending anything and without touching the record */
const PREVIEW = (() => { const i = args.indexOf('--preview'); return i >= 0 ? args[i + 1].split(',').map((x) => x.trim()).filter(Boolean) : []; })();

/* the state file is the record of what has already gone out. It lives in the
   repo for the publish workflow; a run from a machine can point it elsewhere
   with --state, so a background check never edits the tree under someone. */
const STATE = (() => { const i = args.indexOf('--state'); return i >= 0 ? args[i + 1] : join(ROOT, 'assets', 'data', 'announced.json'); })();

const env = process.env;
const TG_TOKEN = env.TELEGRAM_BOT_TOKEN || '';
const TG_CHANNEL = env.TELEGRAM_CHANNEL || '@NEXAMEDOffical';
const PUSH_SECRET = env.PUSH_SECRET || '';
const PUSH_PASS = env.PUSH_PASS || '';
const PUSH_API = env.PUSH_API || 'https://nexamed-ai.nexamed.workers.dev';

const readJson = (file, fallback) => {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
};

/* the feed is read from the live site when asked, so a run here can pick up an
   entry that the publish workflow wrote, not only one this checkout can see */
const FEED_URL = (() => { const i = args.indexOf('--feed-url'); return i >= 0 ? args[i + 1] : ''; })();
const live = FEED_URL ? await fetch(FEED_URL, { cache: 'no-store' }).then((r) => r.json()).catch(() => null) : null;
const feed = Array.isArray(live) ? live : readJson(FEED, []);
const state = readJson(STATE, { entries: {} });
if (!state.entries) state.entries = {};

/* a file name can carry a space; Telegram stops a link at the space and the
   post then points at nothing, so the space is written as %20 */
const url = (href) => {
  const full = /^https?:/i.test(href || '') ? href : ORIGIN + (href || '/');
  return full.replace(/ /g, '%20');
};
/* What landed, in words a student can read without opening anything: the kind,
   the name, and the module it belongs to. A post that says only "مراجعة" leaves
   the reader guessing which subject it is. */
const MODULE_AR = {
  orientation: 'موديول الأورنتيشن',
  foundation: 'موديول الفاونديشن',
  blood: 'موديول الدم',
  msk: 'موديول العظام والعضلات',
  'skill-lab': 'موديول السكيل لاب',
  cvs: 'موديول القلب والأوعية',
  git: 'موديول الجهاز الهضمي',
  communication: 'موديول التواصل',
  cns: 'موديول الجهاز العصبي',
  'concept-1': 'موديول كونسبت ١',
  'concept-2': 'موديول كونسبت ٢',
  professionalism: 'موديول البروفيشناليزم',
  id1: 'موديول الأمراض المعدية ١',
  id2: 'موديول الأمراض المعدية ٢',
  tropical: 'موديول التروبيكال',
  community: 'موديول المجتمع'
};
const KIND_AR = { set: 'بنك أسئلة', theory: 'ثيوري', bank: 'ملف', film: 'فيلم', module: 'موديول' };
/* the folders under assets/materials are subjects, not modules */
const SUBJECT_AR = {
  anatomy: 'أناتومي',
  physiology: 'فسيولوجي',
  biochem: 'بيوكيمستري',
  histology: 'هيستولوجي',
  embryology: 'إمبريولوجي',
  'tropical-medicine': 'طب المناطق الحارة'
};
const WORD_AR = { revision: 'مراجعة', questions: 'أسئلة', theory: 'ثيوري', film: 'فيلم', films: 'أفلام', materials: 'ملفات' };

function moduleKeyOf(href) {
  const m = /^\/(?:modules|theory)\/([^/]+)/.exec(href || '') || /^\/assets\/(?:materials|videos)\/([^/]+)/.exec(href || '');
  return m ? m[1] : '';
}

function nameOf(entry) {
  const raw = String(entry.title || '').replace(/^New on NEXAMED:\s*/i, '').trim();
  /* the owner's lecture-summary title is used exactly as written, dash and all:
     "ملخص <doctor> — المحاضرة <ordinal>". Splitting it at the dash drops the lecture number. */
  if (/^ملخص\s/.test(raw)) return raw;
  const tail = (raw.includes('·') ? raw.split('·').pop() : raw).split('—')[0].trim();
  const clean = tail.replace(/\b[0-9a-f]{8}\b/gi, ' ').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const word = WORD_AR[clean.toLowerCase()];
  if (word) return word;
  /* a name that is only the module or only the kind again adds nothing */
  const mk = moduleKeyOf(entry.href);
  if (mk && clean.toLowerCase() === mk.toLowerCase()) return '';
  if (/\b(theory|question sets|questions|films?|materials)\b/i.test(clean)) return '';
  return clean.length > 58 ? clean.slice(0, 57).trim() + '…' : clean;
}

function message(entry) {
  /* hand-written entries carry their own words; leave them alone */
  if (!entry.href) {
    return [entry.title, entry.body].filter(Boolean).join('\n');
  }
  const kind = KIND_AR[entry.kind] || '';
  const name = nameOf(entry);
  const key = moduleKeyOf(entry.href);
  /* a lecture summary is named in full already; a module after it would read as a second title */
  const isLecture = /^ملخص\s/.test(String(entry.title || '').replace(/^New on NEXAMED:\s*/i, '').trim());
  const mod = isLecture ? '' : (MODULE_AR[key] || SUBJECT_AR[key] || (key && !/^(modules|theory)$/i.test(key) ? key : ''));
  const head = [kind, name].filter(Boolean).join(' · ');
  const line = [head, mod].filter(Boolean).join(' — ') || entry.title;
  return `${line}\n${url(entry.href)}`;
}

/* The shelf's own groups, so a batch of books reads in the channel the way the
   shelf reads on the site. A book that is not on the shelf falls back to its
   kind, which is what keeps a book drop apart from a feature. */
const SHELF = (readJson(join(ROOT, 'assets', 'data', 'books.json'), { items: [] }).items || [])
  .map((i) => ({ ...i, full: /^https?:/i.test(i.href || '') ? i.href : ORIGIN + '/' + String(i.path || '').replace(/^\//, '') }));
const shelfGroups = [...new Set(SHELF.map((i) => i.group))];

function shelfHitOf(entry) {
  const href = url(entry.href || '');
  const name = String(entry.title || '');
  return SHELF.find((i) => {
    if (i.full && href && (href === i.full || href.endsWith(i.full) || i.full.endsWith(href))) return true;
    return i.title && name && (name === i.title || name.endsWith(i.title));
  });
}
function shelfGroupOf(entry) {
  const hit = shelfHitOf(entry);
  return hit ? hit.group : '';
}

/* One message for everything of the same kind that landed together: a run that
   drops nine books is one post, not nine. Entries of a genuinely different kind
   (a new feature next to a book drop) keep their own message. */
function batchesOf(entries) {
  if (entries.length === 1) return [{ key: 'single', entries, text: message(entries[0]), href: entries[0].href }];
  const order = [];
  const map = new Map();
  for (const entry of entries) {
    const key = familyOf(entry);
    if (!map.has(key)) { map.set(key, []); order.push(key); }
    map.get(key).push(entry);
  }
  return order.map((key) => {
    const list = map.get(key);
    if (list.length === 1) return { key, entries: list, text: message(list[0]), href: list[0].href };
    return { key, entries: list, text: batchMessage(list), href: '/books/' };
  });
}

/* Files travel together: a book, a bank file and a module PDF are all "something
   landed to read", and they belong in one post. A question set, a theory page or
   a film is a different kind of news and keeps its own message. */
function familyOf(entry) {
  const href = String(entry.href || '');
  if (entry.kind === 'bank' || entry.kind === 'file' || /\/assets\/materials\//.test(href)) return 'files';
  return 'kind:' + (entry.kind || 'other');
}

function batchMessage(list) {
  const byGroup = new Map();
  for (const entry of list) {
    const group = shelfGroupOf(entry) || (familyOf(entry) === 'files' ? 'ملفات' : (KIND_AR[entry.kind] || 'تحديثات'));
    if (!byGroup.has(group)) byGroup.set(group, []);
    byGroup.get(group).push(entry);
  }
  const digits = (n) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
  const head = list.every((e) => familyOf(e) === 'files')
    ? (list.length === 2 ? 'نزل على الموقع ملفين' : `نزل على الموقع ${digits(list.length)} ملفات`)
    : (list.length === 2 ? 'نزل على الموقع تحديثين' : `نزل على الموقع ${digits(list.length)} تحديثات`);
  const lines = [head, ''];
  /* the shelf's own order first, so a mixed drop reads the way the page reads */
  const ordered = [...byGroup.entries()].sort((a, b) => {
    const ai = shelfGroups.indexOf(a[0]), bi = shelfGroups.indexOf(b[0]);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
  for (const [group, items] of ordered) {
    lines.push(group);
    for (const entry of items) {
      const name = shelfNameOf(entry) || nameOf(entry) || String(entry.title || '').trim();
      /* a file line says what it is (ملف), then the book's own name, with its
         question count in Arabic digits: "ملف · ID1 ... Block 6 Vaccines — ٤٤ سؤال" */
      const digits = (n) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
      let line = name;
      const count = /\b(\d{1,4})\s*Q\b/i.exec(line);
      if (count) {
        line = line.replace(count[0], '').replace(/[\s\-–—]+$/, '').trim();
        line = `${line} — ${digits(count[1])} ${WORD_AR.questions}`;
      }
      const label = KIND_AR[entry.kind] || '';
      lines.push(`• ${label ? label + ' · ' : ''}${line} — ${url(entry.href)}`);
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}

/* the shelf's own title for a file, so the post names it the way the site does */
function shelfNameOf(entry) {
  const hit = shelfHitOf(entry);
  return hit ? hit.title : '';
}

/* the feed is newest first; send in the order things landed */
const todo = feed.slice().reverse().filter((e) => e && e.id)
  .filter((e) => !ONLY || e.id === ONLY)
  .filter((e) => {
    if (PREVIEW.length) return PREVIEW.includes(e.id);
    const s = state.entries[e.id] || {};
    return (DO_TG && !s.telegramAt) || (DO_PUSH && !s.pushAt);
  });

if (!todo.length) {
  console.log(JSON.stringify({ sent: 0, reason: 'nothing new' }, null, 2));
  process.exit(0);
}

async function telegram(entry) {
  if (!TG_TOKEN) return { skipped: 'no TELEGRAM_BOT_TOKEN' };
  const text = entry.text || message(entry);
  const res = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: TG_CHANNEL, text, disable_web_page_preview: true }),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) return { error: (data && data.description) || `HTTP ${res.status}` };
  return { ok: true, messageId: data.result && data.result.message_id };
}

/* the push worker sends in batches and answers with a cursor; follow it until
   it stops, the way the panel does, and count only what it reports back */
/* What lands on a phone is one plain line: no link, no bullet, no list. The full
   post stays in the Telegram channel. */
function pushText(entry) {
  const kind = KIND_AR[entry.kind] || 'تحديث';
  const name = (shelfNameOf(entry) || nameOf(entry) || String(entry.title || '')).replace(/^New on NEXAMED:\s*/i, '').trim();
  const count = /\b(\d{1,4})\s*Q\b/i.exec(name);
  let line = name;
  if (count) {
    const digits = (n) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
    line = name.replace(count[0], '').replace(/[\s\-–—]+$/, '').trim() + ' — ' + digits(count[1]) + ' ' + WORD_AR.questions;
  }
  const text = line ? `${kind}: ${line}` : `نزل على الموقع ${kind}`;
  return text.length > 110 ? text.slice(0, 109).trim() + '…' : text;
}

async function push(entry) {
  if (!PUSH_SECRET || !PUSH_PASS) return { skipped: 'no PUSH_SECRET / PUSH_PASS' };
  const body = pushText(entry);
  let cursor = '', sent = 0, gone = 0, rounds = 0;
  while (rounds < 25) {
    rounds += 1;
    const res = await fetch(`${PUSH_API}/push/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret: PUSH_SECRET, pass: PUSH_PASS, title: 'NEXAMED', body, url: url(entry.href), cursor }),
    });
    const data = await res.json().catch(() => ({}));
    if (!data || !data.ok) return { error: (data && (data.reason || data.error)) || `HTTP ${res.status}`, sent };
    sent += data.sent || 0;
    gone += data.gone || 0;
    if (!data.next) break;
    cursor = data.next;
  }
  return { ok: true, sent, gone };
}

/* Quiet hours: nothing user-visible leaves between 23:00 and 08:00 Cairo. An
   entry that comes due inside that window is not sent and nothing is recorded
   for it, so the first run after 08:00 picks it up and sends it in the same
   batched message. Nothing is lost and nothing can go twice. */
const QUIET_FROM = 23;
const QUIET_TO = 8;
function cairoHour() {
  if (process.env.NX_QUIET_TEST_HOUR) return Number(process.env.NX_QUIET_TEST_HOUR) % 24;
  const h = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false })
    .format(new Date());
  return Number(h) % 24;
}
const HOUR_NOW = cairoHour();
const QUIET = HOUR_NOW >= QUIET_FROM || HOUR_NOW < QUIET_TO;

const report = [];
let failed = 0;

if (QUIET && !DRY && !PREVIEW.length && !args.includes('--ignore-quiet-hours')) {
  const held = todo.length;
  console.log(JSON.stringify({
    quiet: true, cairoHour: HOUR_NOW, held,
    note: 'held until 08:00 Cairo; nothing recorded, so the 08:00 run sends it once'
  }));
  process.exit(0);
}

for (const batch of batchesOf(todo)) {
  const first = batch.entries[0];
  const row = { id: batch.entries.map((e) => e.id).join(','), count: batch.entries.length, message: batch.text };
  if (DRY || PREVIEW.length) {
    row.telegram = TG_TOKEN ? 'would send' : 'would skip: no token';
    row.push = (PUSH_SECRET && PUSH_PASS) ? 'would send' : 'would skip: no push secrets';
    row.pushText = pushText(first);
    report.push(row);
    continue;
  }
  const fresh = batch.entries.filter((e) => {
    const s = state.entries[e.id] || {};
    return (DO_TG && !s.telegramAt) || (DO_PUSH && !s.pushAt);
  });
  if (!fresh.length) continue;
  const tgTarget = { href: batch.href, title: first.title };
  if (DO_TG && fresh.some((e) => !(state.entries[e.id] || {}).telegramAt)) {
    const r = await telegram({ text: batch.text, ...tgTarget });
    row.telegram = r.error ? `failed: ${r.error}` : (r.skipped || `sent, message ${r.messageId}`);
    if (r.error) failed += 1;
    else if (!r.skipped) {
      const at = new Date().toISOString();
      for (const e of fresh) { const s = state.entries[e.id] || (state.entries[e.id] = {}); s.telegramAt = at; s.messageId = r.messageId; }
    }
  }
  if (DO_PUSH && fresh.some((e) => !(state.entries[e.id] || {}).pushAt)) {
    const r = await push({ href: batch.href, title: first.title, body: batch.text });
    row.push = r.error ? `failed: ${r.error}` : (r.skipped || `sent ${r.sent}`);
    if (r.error) failed += 1;
    else if (!r.skipped) {
      const at = new Date().toISOString();
      for (const e of fresh) { const s = state.entries[e.id] || (state.entries[e.id] = {}); s.pushAt = at; }
    }
  }
  report.push(row);
}

/* the state file only exists once something has actually gone out: a run with no
   credentials must not leave a file behind that says the work is done */
if (!DRY && !PREVIEW.length && Object.keys(state.entries).length) writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
console.log(JSON.stringify({ dry: DRY, count: report.length, failed, sent: report }, null, 2));

/* A run with no credentials would look like a quiet success while nothing left
   the building. Say so instead, so a publish cannot silently miss the channel. */
const skippedAll = report.length > 0 && report.every((r) =>
  String(r.telegram || '').startsWith('skipped') && String(r.push || '').startsWith('skipped'));
if (skippedAll) {
  console.error('announce: no credentials in the environment, nothing was sent');
  process.exit(2);
}
process.exit(failed ? 1 : 0);
