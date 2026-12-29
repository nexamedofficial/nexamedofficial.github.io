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
  const mod = MODULE_AR[key] || SUBJECT_AR[key] || (key && !/^(modules|theory)$/i.test(key) ? key : '');
  const head = [kind, name].filter(Boolean).join(' · ');
  const line = [head, mod].filter(Boolean).join(' — ') || entry.title;
  return `${line}\n${url(entry.href)}`;
}

/* the feed is newest first; send in the order things landed */
const todo = feed.slice().reverse().filter((e) => e && e.id)
  .filter((e) => !ONLY || e.id === ONLY)
  .filter((e) => {
    const s = state.entries[e.id] || {};
    return (DO_TG && !s.telegramAt) || (DO_PUSH && !s.pushAt);
  });

if (!todo.length) {
  console.log(JSON.stringify({ sent: 0, reason: 'nothing new' }, null, 2));
  process.exit(0);
}

async function telegram(entry) {
  if (!TG_TOKEN) return { skipped: 'no TELEGRAM_BOT_TOKEN' };
  const res = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: TG_CHANNEL, text: message(entry), disable_web_page_preview: false }),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) return { error: (data && data.description) || `HTTP ${res.status}` };
  return { ok: true, messageId: data.result && data.result.message_id };
}

/* the push worker sends in batches and answers with a cursor; follow it until
   it stops, the way the panel does, and count only what it reports back */
async function push(entry) {
  if (!PUSH_SECRET || !PUSH_PASS) return { skipped: 'no PUSH_SECRET / PUSH_PASS' };
  let cursor = '', sent = 0, gone = 0, rounds = 0;
  while (rounds < 25) {
    rounds += 1;
    const res = await fetch(`${PUSH_API}/push/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret: PUSH_SECRET, pass: PUSH_PASS, title: 'NEXAMED', body: message(entry), url: url(entry.href), cursor }),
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

const report = [];
let failed = 0;

for (const entry of todo) {
  const row = { id: entry.id, message: message(entry) };
  if (DRY) {
    row.telegram = TG_TOKEN ? 'would send' : 'would skip: no token';
    row.push = (PUSH_SECRET && PUSH_PASS) ? 'would send' : 'would skip: no push secrets';
    report.push(row);
    continue;
  }
  const s = state.entries[entry.id] || (state.entries[entry.id] = {});
  if (DO_TG && !s.telegramAt) {
    const r = await telegram(entry);
    row.telegram = r.error ? `failed: ${r.error}` : (r.skipped || `sent, message ${r.messageId}`);
    if (r.error) failed += 1;
    else if (!r.skipped) { s.telegramAt = new Date().toISOString(); s.messageId = r.messageId; }
  }
  if (DO_PUSH && !s.pushAt) {
    const r = await push(entry);
    row.push = r.error ? `failed: ${r.error}` : (r.skipped || `sent ${r.sent}`);
    if (r.error) failed += 1; else if (!r.skipped) s.pushAt = new Date().toISOString();
  }
  report.push(row);
}

/* the state file only exists once something has actually gone out: a run with no
   credentials must not leave a file behind that says the work is done */
if (!DRY && Object.keys(state.entries).length) writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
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
