/* NEXAMED — a theory past-paper bank on the quiz engine (the Nebras page's engine).
   Reads the review file (kept out of the published site, under .github/review/) and writes:
     assets/<id>-questions.js   window.QUIZ_QUESTIONS + window.QUIZ_EXPLANATIONS
     <out>/index.html           the quiz page, cloned from practical/git-nebras/index.html

   usage:
     node tools/gen-past-bank.mjs --data .github/review/git-theory/past-git-theory.json --id past-git \
       --out past-git-quiz/ --title "GIT theory past papers" \
       --eyebrow "NEXAMED / GIT / THEORY PAST PAPERS" --lede "..." \
       --back-href /modules/git --back-label GIT [--strict]

   Data shape (one exam per paper, in the paper's own order):
     { "source": "...", "exams": [ { "id","title","year","subject",
         "questions": [ { "n", "stem", "options":[{"label","text"}], "correctLabel",
                          "correctRationale", "keyPoint",
                          "optionRationales":[{"label","reason"}],
                          "citations":[{"book","page"}], "subject" } ] } ] }

   Every wrong option should carry its own reason: that is the whole point of the
   paper. --strict turns a missing reason into a failure instead of a warning. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (name, fallback) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : fallback; };
const flag = (name) => argv.includes('--' + name);

const DATA_FILE = arg('data', '');
const ID = arg('id', '');
if (!DATA_FILE || !ID) {
  console.error('usage: node tools/gen-past-bank.mjs --data .github/review/<subject>/past-<id>.json --id <id> --out <dir>/ --title "<title>" [--eyebrow ..] [--lede ..] [--back-href ..] [--back-label ..] [--strict]');
  process.exit(2);
}
const OUT_DIR = (arg('out', ID + '-quiz/') || '').replace(/\/+$/, '') + '/';
const TITLE = arg('title', 'Past papers');
const EYEBROW = arg('eyebrow', 'NEXAMED / PAST PAPERS');
const LEDE = arg('lede', '');
const BACK_HREF = arg('back-href', '/modules/id1');
const BACK_LABEL = arg('back-label', 'ID1');
const DATA = JSON.parse(readFileSync(DATA_FILE.startsWith('/') ? DATA_FILE : join(ROOT, DATA_FILE), 'utf8'));

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

const exams = Array.isArray(DATA.exams) ? DATA.exams : [];
if (!exams.length) { console.error('no exams in ' + DATA_FILE); process.exit(2); }

const questions = [];
const explanations = {};
const problems = [];
const flaggedProblems = [];
for (const exam of exams) {
  const examId = String(exam.id || exam.title || '').replace(/[^A-Za-z0-9_-]+/g, '-').toLowerCase();
  (exam.questions || []).forEach((q, i) => {
    const n = q.n != null ? q.n : i + 1;
    /* the paper's own number can repeat inside one paper (numbering restarts per
       section), so the id carries the position as well and stays unique */
    const id = examId + ':' + (i + 1);
    /* the printed papers run the next question and the doctor's credit line into the
       last option; cut them off so an option never carries another question */
    const cleanOption = (raw) => {
      let text = String(raw || '');
      text = text.replace(/\s*By:\s*Dr\.?[\s\S]*$/i, '');
      text = text.replace(/\s+Questions?\s+\d+\s*(?:and|&)\s*\d+\s+(?:are|is)\s+related[\s\S]*$/i, '');
      const restart = text.search(/(?:^|\s)(?:\d{1,3}O\.|1OO\.|\d{1,2}\s+(?:What|Which|Why|How|In which|All of|The following)\b)/);
      if (restart > 0) {
        text = text.slice(0, restart);
        /* nothing of the option's own text was left before the next question */
        if (!/[A-Za-z]/.test(text) && text.trim().length <= 2) text = '';
      }
      text = text.replace(/\bT(\d{1,2})O\b/g, 'T$10').replace(/\b(\d{1,2})O\b/g, '$10');
      text = text.replace(/\b(\d{1,3})\s+O\b(?=\s*degrees)/gi, '$10');
      return text.trim();
    };
    const blankOption = 'This option is blank in the paper.';
    const options = (q.options || []).map((o) => {
      const raw = cleanOption(o.text);
      const printable = /[A-Za-z0-9]/.test(raw) ? raw : blankOption;
      return { label: String(o.label || '').toLowerCase(), text: printable };
    });
    const hasBlankOption = options.some((o) => o.text === blankOption);
    if (options.length < 2 && !q.needs_review) problems.push(id + ': fewer than two options');
    if (!options.some((o) => o.label === String(q.correctLabel || '').toLowerCase())) problems.push(id + ': correctLabel "' + q.correctLabel + '" is not one of the options');
    questions.push({
      id,
      n,
      source: exam.title || TITLE,
      subject: q.subject || exam.subject || '',
      stem: q.stem || '',
      options,
      correctLabel: String(q.correctLabel || '').toLowerCase(),
      flag: '',
      ...(q.figure ? { figure: q.figure } : {}),
      ...(q.figureCaption ? { figureCaption: q.figureCaption } : {})
    });
    const rats = (q.optionRationales || []).map((r) => ({ label: String(r.label || '').toLowerCase(), reason: r.reason || '' }));
    const wrong = options.filter((o) => o.label !== String(q.correctLabel || '').toLowerCase()).map((o) => o.label);
    const missing = wrong.filter((lab) => !rats.some((r) => r.label === lab && r.reason));
    /* a question the paper itself prints defectively is allowed through when it is
       flagged needs_review: the page then says so instead of pretending it is complete */
    if (!q.needs_review) {
      if (options.length < 2) problems.push(id + ': fewer than two options');
      if (missing.length) problems.push(id + ': no reason for option(s) ' + missing.join(', '));
      if (!q.keyPoint) problems.push(id + ': no key point');
    } else if (!q.keyPoint || missing.length) {
      flaggedProblems.push(id);
    }
    if (q.needs_review) {
      const bits = [];
      if (options.length < 2 || hasBlankOption) bits.push('the paper prints this question with a missing option');
      if (!q.correctRationale) bits.push('the paper does not spell out why the key is right');
      if (missing.length || !q.keyPoint) bits.push('the books do not settle every option');
      questions[questions.length - 1].flag = (bits.length ? bits.join('; ') : 'the key or the wording has not been confirmed against the books')
        .replace(/^./, (c) => c.toUpperCase()) + '.';
    }
    const hasExp = q.correctRationale || q.keyPoint || rats.length || (q.citations || []).length;
    if (hasExp) {
      explanations[id] = {
        correctRationale: q.correctRationale || '',
        keyPoint: q.keyPoint || '',
        optionRationales: rats
        /* book and page stay in the data file for review; the page never ships them */
      };
    }
  });
}

const bank = `/* generated by tools/gen-past-bank.mjs — do not edit by hand.
   ${questions.length} questions from ${exams.length} paper(s); every wrong option carries its reason. */
window.QUIZ_QUESTIONS = ${JSON.stringify(questions, null, 1)};
window.QUIZ_EXPLANATIONS = ${JSON.stringify(explanations, null, 1)};
`;
writeFileSync(join(ROOT, 'assets', ID + '-questions.js'), bank);

const template = readFileSync(join(ROOT, 'practical/git-nebras/index.html'), 'utf8');
const pageUrl = 'https://nexamedofficial.github.io/' + OUT_DIR;
const subjects = [...new Set(questions.map((q) => q.subject).filter(Boolean))];
const desc = `${questions.length} questions from ${exams.length} past paper${exams.length === 1 ? '' : 's'} in ${TITLE}, each with the right answer, why every other option is wrong, and its key point.`;
const hero = `<section class="quiz-hero"><p class="eyebrow">${esc(EYEBROW)}</p><h1>Every paper, <span class="gold">marked.</span></h1><p>${esc(LEDE || desc)}</p><div class="quiz-stats"><div class="quiz-stat"><strong id="totalCount">${questions.length}</strong><span>Questions</span></div><div class="quiz-stat"><strong id="answeredCount">0</strong><span>Answered on this device</span></div><div class="quiz-stat"><strong id="accuracyCount">&mdash;</strong><span>Accuracy</span></div></div></section>`;

let page = template
  .replace(/<title>[^<]*<\/title>/, `<title>NEXAMED | ${esc(TITLE)} — ${questions.length} questions</title>`)
  .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(desc)}">`)
  .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${pageUrl}">`)
  .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebPage', '@id': pageUrl, url: pageUrl, name: 'NEXAMED | ' + TITLE + ' — ' + questions.length + ' questions', isAccessibleForFree: false, hasPart: { '@type': 'WebPageElement', isAccessibleForFree: false, cssSelector: '.nx-gated' } })}</script>`)
  .replace(/<section class="quiz-hero">[\s\S]*?<\/section>/, hero)
  .replace(/<a class="back" href="[^"]*"><span aria-hidden="true">&larr;<\/span>[^<]*<\/a>/, `<a class="back" href="${esc(BACK_HREF)}"><span aria-hidden="true">&larr;</span> ${esc(BACK_LABEL)}</a>`)
  .replace(/<a href="\/practical\/git\/">(?:&larr; )?Back to GIT practical<\/a>/, `<a href="${BACK_HREF}">&larr; Back to ${BACK_LABEL}</a>`)
  .replace(/window\.QUIZ_STORAGE_KEY = "[^"]*"/, `window.QUIZ_STORAGE_KEY = "nexamed.${ID}.progress.v1"`)
  .replace(/<script src="\/assets\/git-nebras-questions\.js\?v=1"><\/script>/, `<script src="/assets/${ID}-questions.js?v=1"></script>`)
  /* the engine now also prints why each wrong option is wrong in the end-of-exam review */
  .replace(/foundation-quiz\.js\?v=\d+/, 'foundation-quiz.js?v=68')
  .replace(/<p class="quiz-footer">[\s\S]*?<\/p>/, `<p class="quiz-footer">Each paper is followed by its own key: the right answer, why every other option is wrong, and the point the question is really testing. Device progress uses this browser&rsquo;s local storage and does not sync between devices.</p>`);

mkdirSync(join(ROOT, OUT_DIR), { recursive: true });
writeFileSync(join(ROOT, OUT_DIR, 'index.html'), page);

console.log(`wrote assets/${ID}-questions.js and ${OUT_DIR}index.html: ${exams.length} paper(s), ${questions.length} questions, ${Object.keys(explanations).length} with explanations, ${questions.filter((q) => q.flag).length} flagged needs_review`);
if (problems.length) {
  console.log((flag('strict') ? 'ERROR ' : 'warning ') + problems.length + ' gap(s):');
  for (const p of problems) console.log('  ' + p);
  if (flag('strict')) process.exit(1);
}
