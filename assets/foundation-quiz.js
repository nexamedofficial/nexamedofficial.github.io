(() => {
  'use strict';
  // a page may hand the engine its own bank (window.QUIZ_QUESTIONS); the Foundation
  // pages keep using the two Foundation files exactly as before
  const questions = Array.isArray(window.QUIZ_QUESTIONS) ? window.QUIZ_QUESTIONS
    : (Array.isArray(window.FOUNDATION_QUESTIONS) ? window.FOUNDATION_QUESTIONS : []);
  const explanations = (window.QUIZ_EXPLANATIONS && typeof window.QUIZ_EXPLANATIONS === 'object') ? window.QUIZ_EXPLANATIONS
    : ((window.FOUNDATION_EXPLANATIONS && typeof window.FOUNDATION_EXPLANATIONS === 'object') ? window.FOUNDATION_EXPLANATIONS : {});
  questions.forEach((q) => {
    const entry = explanations[q.id];
    if (!entry) return;
    q.explanation = entry;
    // the payload's answer is authoritative where it differs from the bank's stored key
    if (entry.answer) q.correctLabel = String(entry.answer).toLowerCase();
  });

  /* An explanation can arrive in either shape: the right/keyPoints arrays, or the
     older correctRationale/keyPoint pair. The page shows both the same way, so a
     question is never left with its wrong-option reasons and nothing else. */
  const asPoints = (v) => (Array.isArray(v) ? v.filter(Boolean) : (v ? String(v).split(/\n+/).map((s) => s.trim()).filter(Boolean) : []));
  const whyRight = (ex) => (ex && Array.isArray(ex.right) && ex.right.length ? ex.right : asPoints(ex && ex.correctRationale));
  const keyPointsOf = (ex) => (ex && Array.isArray(ex.keyPoints) && ex.keyPoints.length ? ex.keyPoints : asPoints(ex && ex.keyPoint));

  /* ---- Explain this in more depth ----------------------------------------
     The page already prints the bank's explanation. This button does the thing the
     printed text cannot: it hands the whole question to the assistant and asks for
     a fuller answer, so pressing it adds depth instead of repeating the page. */
  function askDeeper(q) {
    var ex = q.explanation || {};
    var right = Array.isArray(ex.right) && ex.right.length ? ex.right : (ex.correctRationale ? [ex.correctRationale] : []);
    var keys = Array.isArray(ex.keyPoints) && ex.keyPoints.length ? ex.keyPoints : (ex.keyPoint ? [ex.keyPoint] : []);
    var rats = Array.isArray(ex.optionRationales) ? ex.optionRationales : [];
    /* the citation is kept in the data but never shown to the student: no book, no page */
    var opts = (q.options || []).map(function (o) { return o.label + ') ' + o.text; }).join('\n');
    var rightOpt = (q.options || []).filter(function (o) { return o.label === q.correctLabel; })[0];
    var arabic = /[\u0600-\u06FF]/.test(String(q.stem || ''));
    /* What the student sees as their own message, and what is sent with it: the
       question and its lettered options, and nothing else. No keyed answer, no
       printed explanation, no key point: the assistant answers the question itself,
       which is the whole point of asking it. */
    var L = arabic
      ? { q: 'السؤال: ', o: 'الاختيارات:' }
      : { q: 'Question: ', o: 'Options:' };
    var shown = [L.q + q.stem, L.o, opts].filter(Boolean).join('\n\n');

    var askAr = 'جاوب السؤال اللي فوق لطالب طب، وبعمق أكتر من إجابة من سطر واحد.\n'
      + 'الإجابة تلات أجزاء بالترتيب ده وبنفس العناوين: '
      + '١) **الإجابة الصحيحة وليه** — الاختيار الصح، والمبدأ اللي بيخليه صح. '
      + '٢) **ليه كل اختيار تاني غلط** — سطر لكل اختيار، وفيه الحقيقة اللي بتفرّقه عن الصح. '
      + '٣) **النقطة اللي تتحفظ** — سطر واحد بس.\n'
      + 'شكل الإجابة نقاط مرتبة مش فقرة: العناوين التلاتة عريضة بـ **...**، وتحت الجزء التاني شرطة (-) لكل اختيار، كل شرطة جملة قصيرة واحدة. '
      + 'في كل سطر لُفّ المصطلح المهم أو العبارة القصيرة بـ **...** — مصطلح واحد على الأكثر، وممنوع تعريض السطر كله. أقل من ١٦٠ كلمة، من غير جداول، ومن غير ما تذكر أي كتاب أو مؤلف أو صفحة.';
    var askEn = 'Answer the question above for a medical student, in more depth than a one-line answer.\n'
      + 'Give it in three parts, in this order, with these headings: '
      + '1) **Which option is right, and why** - name the option and the principle that makes it right. '
      + '2) **Why each other option is wrong** - one line per wrong option, naming the distinguishing fact that rules it out. '
      + '3) **Key point** - one line to remember.\n'
      + 'Shape it as ordered points, not a paragraph: the three headings in bold (**...**), and under part 2 one dash (-) per option, one short sentence each. '
      + 'In every line wrap only the load-bearing term or short phrase in **...** - one term at most per line, never a whole line. Under 160 words in total, no tables. Do not name any book, author or page number.';
    var prompt = (arabic ? askAr : askEn) + '\n\n---\n' + shown;
    if (window.NEXAMED_AI && typeof window.NEXAMED_AI.ask === 'function') {
      window.NEXAMED_AI.ask(prompt, shown);
    } else {
      window.open('/materials/assistant/?q=' + encodeURIComponent(prompt), '_blank', 'noopener');
    }
  }

  function paintExplain(q) {
    var wrap = byId('explainWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'explainWrap';
      wrap.className = 'explain-wrap';
      var btn = document.createElement('button');
      btn.type = 'button'; btn.id = 'explainBtn'; btn.className = 'button secondary explain-btn';
      btn.textContent = 'Explain this in more depth';
      wrap.appendChild(btn);
      var fb = byId('feedback');
      if (fb && fb.parentNode) fb.parentNode.insertBefore(wrap, fb.nextSibling); else byId('options').parentNode.appendChild(wrap);
      var st = document.createElement('style');
      st.textContent = '.explain-wrap{margin:14px 0 4px}.explain-btn{width:auto}';
      document.head.appendChild(st);
    }
    var btn = byId('explainBtn');
    btn.hidden = state.mode === 'exam';
    if (btn.hidden) return;
    btn.onclick = function () { askDeeper(q); };
  }

  const isFlagged = (q) => !!(q.flag || (q.explanation && q.explanation.flagged));
  /* a question may carry one key (correctLabel) or several (correctLabels), the
     "choose every correct option" kind. Both live in the same bank. */
  const isMulti = (q) => !!(q && Array.isArray(q.correctLabels) && q.correctLabels.length);
  const multiKey = (q) => q.correctLabels.map((l) => String(l).toUpperCase()).sort().join(',');
  const answerIsRight = (q, ans) => isMulti(q)
    ? (Array.isArray(ans) && ans.map((l) => String(l).toUpperCase()).sort().join(',') === multiKey(q))
    : ans === q.correctLabel;
  const keyLabels = (q) => (isMulti(q) ? q.correctLabels : [q.correctLabel]);
  const cardPanel = document.querySelector('.quiz-panel');
  const STORAGE_KEY = window.QUIZ_STORAGE_KEY || 'nexamed.foundation.quiz.progress.v1';
  const SIDE_KEY = 'nexamed.quiz.indexside';
  const byId = (id) => document.getElementById(id);
  /* The "غلطت فيها" mark: a question this student already got wrong, on the
     question card and in the question list. The rules live here, in the engine,
     so the shared stylesheet keeps its version and every page gets them. */
  (function missedStyles() {
    if (document.getElementById('nx-missed-style')) return;
    const style = document.createElement('style');
    style.id = 'nx-missed-style';
    style.textContent = '.q-missed{display:inline-flex;align-items:center;margin-inline-start:8px;padding:2px 9px;border-radius:999px;border:1px solid #e2564a;background:rgba(226,86,74,.14);color:#d24b3f;font-size:.7rem;font-weight:800;letter-spacing:.01em;vertical-align:middle}'
      + '.q-missed[hidden]{display:none}'
      + '.qindex-item.is-missed{position:relative;border-color:#e2564a;color:#d24b3f}'
      + '.qindex-item.is-missed::after{content:"";position:absolute;top:3px;inset-inline-end:3px;width:6px;height:6px;border-radius:50%;background:#e2564a}'
      + '.review-item.is-missed{border-color:#e2564a}';
    (document.head || document.documentElement).appendChild(style);
  })();
  const state = { mode: 'practice', list: [], index: 0, selected: null, answers: {}, pending: {}, endsAt: null, timerId: null, reviewed: false };
  const store = { answered: {}, exams: [] };
  try { Object.assign(store, JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')); } catch (_) { /* use fresh local state if storage is unavailable */ }
  if (!store.answered || typeof store.answered !== 'object') store.answered = {};
  if (!Array.isArray(store.exams)) store.exams = [];
  if (!store.strikes || typeof store.strikes !== 'object' || Array.isArray(store.strikes)) store.strikes = {};
  if (!store.bookmarks || typeof store.bookmarks !== 'object' || Array.isArray(store.bookmarks)) store.bookmarks = {};
  if (!store.review || typeof store.review !== 'object' || Array.isArray(store.review)) store.review = {};

  /* Spaced repetition on the misses: a wrong answer comes back after a day,
     then three, then seven, and leaves the rotation after two correct answers in
     a row. Kept beside the answers in the same store, so it follows the device
     and the account copy alike. */
  const REVIEW_STEPS = [1, 3, 7];
  const DAY_MS = 86400000;
  const reviewOf = (id) => (store.review && store.review[String(id)]) || null;
  const scheduleReview = (q, correct) => {
    if (!store.review || typeof store.review !== 'object') store.review = {};
    const id = String(q && q.id);
    if (!id) return;
    const entry = store.review[id];
    if (!correct) {
      if (!entry) store.review[id] = { step: 0, due: Date.now() + REVIEW_STEPS[0] * DAY_MS, streak: 0 };
      else {
        entry.streak = 0;
        entry.due = Date.now() + REVIEW_STEPS[Math.min(entry.step || 0, REVIEW_STEPS.length - 1)] * DAY_MS;
      }
      return;
    }
    if (!entry) return;                       /* right first time: nothing to drill */
    entry.streak = (entry.streak || 0) + 1;
    if (entry.streak >= 2) { delete store.review[id]; return; }
    entry.step = Math.min((entry.step || 0) + 1, REVIEW_STEPS.length - 1);
    entry.due = Date.now() + REVIEW_STEPS[entry.step] * DAY_MS;
  };


  /* A question's number belongs to its lesson on the ID1 bank: the printed book
     restarts at 1 in every lesson, so the page shows that number rather than the
     running position. Pages that do not opt in keep numbering by position. */
  const LESSON_NUMBERS = window.QUIZ_LESSON_NUMBERS === true;
  const lessonNum = (q) => {
    const own = q && (q.number ?? q.lessonNumber);
    if (Number.isFinite(+own) && +own > 0) return +own;
    const m = /-q(\d+)$/.exec(String((q && q.id) || ''));
    return m ? parseInt(m[1], 10) : 0;
  };
  /* the paper the student has picked, if any: a question printed in two papers
     carries a number in each, and the card shows the number of the paper it is
     being read under */
  const chosenSource = () => {
    if (state.mode === 'exam' && examSources.length !== 1) return '';
    const el = byId(state.mode === 'exam' ? 'examSource' : 'practiceSource') || byId('practiceSource');
    const v = el && el.value ? String(el.value) : 'all';
    return v === 'all' ? '' : v;
  };
  const paperNumber = (q) => {
    const src = chosenSource();
    if (!src || !q || !q.numbers) return 0;
    const own = q.numbers[src];
    return Number.isFinite(+own) ? +own : 0;
  };
  const displayNum = (q, i) => paperNumber(q) || (LESSON_NUMBERS && lessonNum(q)) || (i + 1);
  /* true when the open set mixes papers: the paper numbers then stop being a
     sequence, so the jump grid counts positions instead */
  const multiSourceSet = () => {
    const seen = new Set();
    for (const item of state.list) { seen.add(String(item && item.source || '')); if (seen.size > 1) return true; }
    return false;
  };
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
  const save = () => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch (_) { /* app still works if storage is unavailable */ } updateStats(); };
  const updateStats = () => {
    const entries = Object.values(store.answered);
    const correct = entries.filter((entry) => entry && entry.correct).length;
    byId('answeredCount').textContent = String(entries.length);
    byId('accuracyCount').textContent = entries.length ? `${Math.round(correct / entries.length * 100)}%` : '—';
  };
  const subjectOf = (q) => (q.explanation && q.explanation.subject) || q.subject;
  /* the pages set QUIZ_SUBJECT in lowercase and the data is tagged "Histology",
     so the match has to ignore case: a strict compare emptied the pool */
  const sameSubject = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
  /* Two books, both numbering their chapters from 1, so "Ch. 4" alone is two
     different chapters. A page can name the book through window.QUIZ_MATERIALS
     and the label then reads "Parasitology · Ch. 4: Medical Entomology". A page
     without that table renders exactly as it did before. */
  const materialOf = (name) => {
    const table = window.QUIZ_MATERIALS;
    if (!table || !name) return '';
    const want = String(name).trim().toLowerCase();
    for (const material of Object.keys(table)) {
      const list = table[material] || [];
      if (list.some((entry) => String(entry).trim().toLowerCase() === want)) return material;
    }
    return '';
  };
  const withMaterial = (name) => {
    const material = materialOf(name);
    return material ? material + ' · ' + String(name) : String(name ?? '');
  };
  const scope = typeof window.QUIZ_SUBJECT === 'string' && window.QUIZ_SUBJECT ? window.QUIZ_SUBJECT : null;
  const pool = scope ? questions.filter((q) => sameSubject(subjectOf(q), scope)) : questions;
  const scopeLabel = scope ? (pool.length ? subjectOf(pool[0]) : scope) : null;
  /* The order a student moves through the material, not alphabetical and not by size:
     the introduction, the cell, then outwards through the tissues, then the rest.
     A name that is not listed keeps the order the bank gave it, after the listed ones,
     so nothing is dropped and no count changes. */
  const NATURAL_ORDER = [
    'Histological techniques',
    'Cell', 'Cell membrane', 'Organelles', 'Cytoskeleton', 'Nucleus and chromatin', 'Cell cycle', 'Cell death', 'Cell inclusions',
    'Epithelium', 'Covering epithelium', 'Glandular epithelium', 'Epithelial specializations', 'Cell junctions and adhesion',
    'Connective tissue', 'Connective tissue cells', 'Connective tissue proper', 'Cartilage', 'Adipose tissue',
    'Skin', 'Epidermal cells', 'Skin layers', 'Skin appendages',
    'Muscle tissue', 'Nervous tissue',
    'Molecular Biology', 'Protein', 'Protein chemistry', 'Nucleic acids', 'Embryology', 'CHO Chemistry'
  ];
  /* the block cards on the general page order their topic chips with the same list */
  window.NEXAMED_STUDY_ORDER = NATURAL_ORDER;
  const NATURAL_RANK = {};
  NATURAL_ORDER.forEach((name, i) => { NATURAL_RANK[String(name).toLowerCase()] = i; });
  const rankOf = (value) => {
    const at = NATURAL_RANK[String(value).toLowerCase()];
    return at === undefined ? NATURAL_ORDER.length : at;
  };
  /* A list of chapters reads 1, 2, 3, 10: the number in the name decides, never
     the order the bank happens to hold them in. "Ch. 4: ...", "Chapter 12" and a
     leading roman numeral ("IV/VI: ...", "VII: ...") all count as a chapter; the
     arabic-numbered ones lead as one sequence, the roman-numbered ones follow as
     another, and anything with no number keeps the study order below. */
  const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10,
    xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16, xvii: 17, xviii: 18, xix: 19, xx: 20 };
  const chapterKey = (value) => {
    const text = String(value == null ? '' : value);
    const arabic = text.match(/^\s*ch(?:apter)?\.?\s*(\d+)/i);
    if (arabic) return [0, Number(arabic[1])];
    const roman = text.match(/^\s*([IVX]+)\s*(?:[/,]\s*[IVX]+)?\s*[:.\-]/);
    if (roman) {
      const n = ROMAN[roman[1].toLowerCase()];
      if (n) return [1, n];
    }
    return null;
  };
  const inStudyOrder = (list) => list
    .map((value, i) => ({ value, i, ch: chapterKey(value) }))
    .sort((a, b) => {
      if (a.ch && b.ch) return (a.ch[0] - b.ch[0]) || (a.ch[1] - b.ch[1]) || (a.i - b.i);
      if (a.ch) return -1;
      if (b.ch) return 1;
      return (rankOf(a.value) - rankOf(b.value)) || (a.i - b.i);
    })
    .map((entry) => entry.value);
  const subjects = inStudyOrder([...new Set(pool.map(subjectOf).filter(Boolean))]);
  const sources = inStudyOrder([...new Set(pool.map((q) => q.source).filter(Boolean))]);
  /* one extra entry per subject that has marked questions: a view, not a second copy */
  const IMPORTANT_PREFIX = 'Most important · ';
  const importantSources = [...new Set(pool.filter((q) => q.important && q.bankSubject)
    .map((q) => IMPORTANT_PREFIX + q.bankSubject))];
  const allSources = sources.concat(importantSources.filter((s) => sources.indexOf(s) === -1));
  /* Exam mode takes a set of sources, not one: a student can sit two of the six
     papers, or one, or all of them. The set lives here; an empty set means all. */
  const examSources = [];
  const examSourceArg = () => (examSources.length ? examSources.slice() : 'all');
  const paperLabel = (s) => String(s).replace(/^End Foundation /, 'End ').replace(/^Final Foundation /, 'Final ');
  const fillFilter = (select, values, allLabel, labelOf) => {
    select.replaceChildren();
    const all = document.createElement('option'); all.value = 'all'; all.textContent = allLabel; select.appendChild(all);
    values.forEach((value) => { const option = document.createElement('option'); option.value = value; option.textContent = labelOf ? labelOf(value) : value; select.appendChild(option); });
  };
  // a block page names the two levels for itself: topics and lectures
  const allSubjectLabel = (window.QUIZ_LABELS && window.QUIZ_LABELS.subject) || 'All subjects';
  const allSourceLabel = (window.QUIZ_LABELS && window.QUIZ_LABELS.source) || 'All past papers';
  const sourceLabel = window.QUIZ_LABELS && window.QUIZ_LABELS.sourceIsPlain ? ((v) => v) : paperLabel;
  [byId('practiceSubject'), byId('examSubject')].forEach((el) => fillFilter(el, subjects, allSubjectLabel));
  [byId('practiceSource'), byId('examSource')].forEach((el) => fillFilter(el, allSources, allSourceLabel, sourceLabel));
  /* a lesson link from the source list lands on that lesson already chosen:
     /tropical-quiz/nexamed/?subject=Typhoid preselects Typhoid in both modes */
  if (!scope) {
    let wanted = null;
    try { wanted = new URLSearchParams(location.search).get('subject'); } catch (_) { wanted = null; }
    if (wanted) {
      const match = subjects.find((name) => sameSubject(name, wanted));
      if (match) ['practiceSubject', 'examSubject'].forEach((id) => { const el = byId(id); if (el) el.value = match; });
    }
  }
  /* the hero counts the whole subject: the past-paper pool on this page plus the
     general bank for the same subject, when the page declares it */
  const extraTotal = Number(window.QUIZ_EXTRA_TOTAL) || 0;
  byId('totalCount').textContent = (pool.length + extraTotal).toLocaleString('en-US');
  // keep the bank's own size with the progress, so a page that is not this one
  // can show "done of total" without loading the questions
  if (store.total !== pool.length) { store.total = pool.length; save(); }
  if (scope) {
    ['practiceSubject', 'examSubject'].forEach((id) => { const el = byId(id); if (el && el.parentElement) el.parentElement.hidden = true; });
    document.querySelectorAll('[data-subject-name]').forEach((el) => { el.textContent = scopeLabel; });
    if (document.title.indexOf(scopeLabel) === -1) document.title = document.title.replace('Foundation Questions', scopeLabel + ' questions');
  }
  /* a card for one source lands on that source already chosen, on a subject page
     and on the general page alike:
     /foundation-quiz/histology/?source=Final%20Foundation%202029 preselects the paper */
  let wantedSource = null;
  try { wantedSource = new URLSearchParams(location.search).get('source'); } catch (_) { wantedSource = null; }
  if (wantedSource) {
    const matchSource = allSources.find((name) => sameSubject(name, wantedSource));
    if (matchSource) ['practiceSource', 'examSource'].forEach((id) => { const el = byId(id); if (el) el.value = matchSource; });
  }

  /* the drill-down: once a source is chosen, the next level offers that source's
     own material only, and the source list itself shows only the sources that
     belong to the same subject, so a card never leads to another subject's blocks.
     "All sources" puts the full list back. */
  const topicsOf = (list) => inStudyOrder([...new Set(list.map(subjectOf).filter(Boolean))]);
  const bankKeyOf = (sourceName) => {
    const hit = pool.find((item) => sameSubject(item.source, sourceName));
    return hit ? (hit.bankSubject || null) : null;
  };
  const siblingsOf = (sourceName) => {
    const key = bankKeyOf(sourceName);
    if (!key) return null;
    return inStudyOrder([...new Set(pool.filter((item) => item.bankSubject === key).map((item) => item.source))]);
  };
  const rebuildTopics = (subjectSelect, sourceValue, keepValue) => {
    if (!subjectSelect) return;
    const scoped = sourceValue && sourceValue !== 'all'
      ? pool.filter((item) => sameSubject(item.source, sourceValue))
      : pool;
    const values = topicsOf(scoped.length ? scoped : pool);
    fillFilter(subjectSelect, values, allSubjectLabel);
    const keep = keepValue && values.find((value) => sameSubject(value, keepValue));
    subjectSelect.value = keep || 'all';
  };
  const scopeToSource = (sourceId, subjectId) => {
    const sourceSelect = byId(sourceId);
    const subjectSelect = byId(subjectId);
    if (!sourceSelect || !subjectSelect) return;
    const value = sourceSelect.value;
    if (!value || value === 'all') {
      /* back to the whole list, the way it was before a source was chosen */
      if (sourceSelect.options.length !== allSources.length + 1) {
        fillFilter(sourceSelect, allSources, allSourceLabel, sourceLabel);
        sourceSelect.value = 'all';
      }
      rebuildTopics(subjectSelect, 'all', subjectSelect.value);
      return;
    }
    const siblings = siblingsOf(value);
    if (siblings && siblings.length && siblings.length !== allSources.length) {
      fillFilter(sourceSelect, siblings, allSourceLabel, sourceLabel);
      const hit = siblings.find((name) => sameSubject(name, value));
      sourceSelect.value = hit || 'all';
    }
    rebuildTopics(subjectSelect, sourceSelect.value, subjectSelect.value);
  };
  scopeToSource('practiceSource', 'practiceSubject');
  scopeToSource('examSource', 'examSubject');
  [['practiceSource', 'practiceSubject'], ['examSource', 'examSubject']].forEach((pair) => {
    const sourceSelect = byId(pair[0]);
    const subjectSelect = byId(pair[1]);
    if (!sourceSelect || !subjectSelect) return;
    sourceSelect.addEventListener('change', () => {
      scopeToSource(pair[0], pair[1]);
    });
  });

  const STATUS_KEY = 'nexamed.quiz.status';
  let status = 'all';
  try { const kept = localStorage.getItem(STATUS_KEY); if (kept === 'unused' || kept === 'incorrect' || kept === 'due' || kept === 'bookmarked') status = kept; } catch (_) { /* default all */ }
  /* the daily warm-up links here with ?warmup=1: the misses only, five of them,
     started as soon as the page is ready */
  const WARMUP = (() => { try { return new URLSearchParams(location.search).get('warmup') === '1'; } catch (_) { return false; } })();
  if (WARMUP) status = 'incorrect';
  /* a link from the weak-topic radar carries the filter it wants, e.g. ?status=incorrect */
  const STATUS_PARAM = (() => { try { return new URLSearchParams(location.search).get('status') || ''; } catch (_) { return ''; } })();
  if (['unused', 'incorrect', 'due', 'bookmarked', 'all'].indexOf(STATUS_PARAM) !== -1) status = STATUS_PARAM;
  const statusMatch = (q, which) => {
    const entry = store.answered[q.id];
    if (which === 'unused') return !entry;
    if (which === 'incorrect') return !!(entry && !entry.correct);
    if (which === 'bookmarked') return !!store.bookmarks[q.id];
    if (which === 'due') { const r = reviewOf(q.id); return !!(r && r.due <= Date.now()); }
    return true;
  };
  const sourceMatch = (q, source) => {
    if (Array.isArray(source)) return source.length ? source.some((one) => sourceMatch(q, one)) : true;
    if (source === 'all') return true;
    const s = String(source);
    /* a question printed in more than one paper belongs under each of them */
    if (Array.isArray(q.papers) && q.papers.indexOf(s) !== -1) return true;
    if (s.indexOf(IMPORTANT_PREFIX) === 0) return !!q.important && sameSubject(q.bankSubject, s.slice(IMPORTANT_PREFIX.length));
    return q.source === source;
  };
  /* a page that carries its own blocks (window.QUIZ_BLOCKS) gets a block level
     above lecture and lesson: choosing a block shows that block and nothing else,
     and every count below reads from the same narrowed pool. Pages without it are
     untouched. */
  const blockValue = () => {
    const el = byId(state.mode === 'exam' ? 'examBlock' : 'practiceBlock') || byId('practiceBlock');
    return el && el.value ? el.value : 'all';
  };
  const blockMatch = (q) => {
    if (!window.QUIZ_BLOCKS) return true;
    const want = blockValue();
    return !want || want === 'all' || q.block === want;
  };
  const selection = (subject, source) => pool.filter((q) => blockMatch(q) && (scope || subject === 'all' || sameSubject(subjectOf(q), subject)) && sourceMatch(q, source));
  const filtered = (subject, source) => selection(subject, source).filter((q) => statusMatch(q, status));
  const statusCount = (subject, source, which) => selection(subject, source).filter((q) => statusMatch(q, which)).length;
  const fisherYates = (items) => { const out = [...items]; for (let i = out.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; };
  const correctText = (q) => {
    const labels = (Array.isArray(q.correctLabels) && q.correctLabels.length) ? q.correctLabels : [q.correctLabel];
    const parts = labels.map((l) => { const o = q.options.find((x) => x.label === l); return l + ') ' + (o ? o.text : ''); });
    return parts.length ? parts.join(' · ') : 'Correct answer not available';
  };
  const answerText = (q, ans) => {
    const labels = Array.isArray(ans) ? ans : (ans === null || ans === undefined ? [] : [ans]);
    if (!labels.length) return 'Not answered.';
    return labels.map((l) => { const o = q.options.find((x) => x.label === l); return l + ') ' + (o ? o.text : ''); }).join(' · ');
  };
  const selectedText = (q, label) => q.options.find((o) => String(o.label).toLowerCase() === String(label).toLowerCase())?.text ?? 'No answer selected';
  // A block whose options are the letters printed on its slide stores "B." as the
  // option text. Printed after the option letter it reads "A. B.", which is noise, so
  // a bare letter is shown as the option itself and the row keeps the figure label.
  const isBareLetter = (t) => /^[A-Za-z][.)]?$/.test(String(t || '').trim());
  const optionLine = (q, label) => {
    const t = String(selectedText(q, label) || '').trim();
    if (isBareLetter(t)) return 'Option ' + String(label).toUpperCase();
    return String(label) + '. ' + t;
  };
  const scrollCardIntoView = (el) => {
    if (!el) return;
    const header = document.querySelector('.site-header');
    const bottom = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
    const offset = Math.max(72, bottom + 14);
    const top = el.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  };
  const setMode = (mode) => {
    state.mode = mode;
    byId('practiceTab').setAttribute('aria-selected', String(mode === 'practice'));
    byId('examTab').setAttribute('aria-selected', String(mode === 'exam'));
    byId('practicePane').hidden = mode !== 'practice';
    byId('examPane').hidden = mode !== 'exam';
    byId('setupPane').hidden = false; byId('questionView').hidden = true; byId('resultsView').hidden = true; undockAiPill();
  };
  byId('practiceTab').addEventListener('click', () => setMode('practice'));
  byId('examTab').addEventListener('click', () => setMode('exam'));


  /* ---------- the exam setup: leave out what this student has already answered ----------
     The box and the line under it are built here so every bank gets them without
     touching its page. The answered ids come from the account (the answers table,
     own rows only) and from this device's own progress, so the same number shows on
     a phone and on a laptop. The line is the live count and the subject split of
     what is left, counted from the questions actually in front of the student. */
  const looksLikeJwt = (tok) => typeof tok === 'string' && tok.split('.').length === 3;
  /* The page's own session is the one to trust: account.js holds it in
     window.NX_ACCOUNT. The stored copy is only a fallback, and only when it is
     a real access token - a leftover placeholder under an sb- key is not a
     session, and asking the answers table with it just returns 401. */
  const authToken = () => {
    const acct = window.NX_ACCOUNT;
    if (acct && acct.session && looksLikeJwt(acct.session.access_token)) return acct.session.access_token;
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (!k || k.indexOf('sb-') !== 0 || k.indexOf('-auth-token') < 0) continue;
        const v = JSON.parse(localStorage.getItem(k) || 'null');
        const tok = v && (v.access_token || (v.currentSession && v.currentSession.access_token));
        if (looksLikeJwt(tok)) return tok;
      }
    } catch (_) { /* storage unreadable: treat as signed out */ }
    return '';
  };
  const solvedIds = new Set();
  let solvedLoaded = false;
  let solvedFailed = false;
  const loadSolved = async () => {
    Object.keys(store.answered || {}).forEach((id) => solvedIds.add(String(id)));
    const cfg = window.NX_SUPABASE || {};
    const token = authToken();
    solvedFailed = false;
    if (cfg.url && cfg.anonKey && token) {
      let from = 0;
      for (let page = 0; page < 20; page += 1) {
        let rows = null;
        try {
          const res = await fetch(cfg.url + '/rest/v1/answers?select=question_id&order=question_id.asc&limit=1000&offset=' + from, {
            headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + token }
          });
          if (!res.ok) { solvedFailed = true; break; }
          rows = await res.json();
        } catch (_) { solvedFailed = true; break; }
        if (!Array.isArray(rows) || !rows.length) break;
        rows.forEach((r) => { if (r && r.question_id) solvedIds.add(String(r.question_id)); });
        if (rows.length < 1000) break;
        from += rows.length;
      }
    }
    solvedLoaded = true;
  };
  (function excludeSetup() {
    if (document.getElementById('nx-exclude-style')) return;
    const style = document.createElement('style');
    style.id = 'nx-exclude-style';
    style.textContent = '.nx-exclude{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;margin:0 0 14px;padding:14px 16px;border:1px solid var(--line-2, rgba(255,255,255,.14));border-radius:14px;background:var(--surface-tile-c, rgba(255,255,255,.03));direction:rtl;text-align:right}'
      + '.nx-exclude-label{display:inline-flex;align-items:center;gap:10px;font-family:"Noto Sans Arabic",Manrope,sans-serif;font-weight:700;font-size:.95rem;cursor:pointer}'
      + '.nx-exclude-label input{width:18px;height:18px;accent-color:var(--gold,#d9b45b);cursor:pointer}'
      + '.nx-exclude-label input:disabled{cursor:not-allowed;opacity:.45}'
      + '.nx-exclude-count{margin:0;flex:1 1 100%;font-family:"Noto Sans Arabic",Manrope,sans-serif;font-size:.84rem;line-height:1.7;opacity:.72}'
      + '#nxExamSources{grid-column:1/-1}'+ '.nx-review{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 18px;margin:0 0 14px;padding:14px 16px;border:1px solid var(--line-2, rgba(255,255,255,.14));border-radius:14px;background:var(--surface-tile-c, rgba(255,255,255,.03))}'+ '.nx-review-copy{display:flex;flex-direction:column;gap:3px}'+ '.nx-review-copy strong{font-size:.95rem}'+ '.nx-review-copy span{font-size:.84rem;opacity:.72}' + '.nx-ex-splitline{display:block;margin-top:2px}' + '.nx-ex-split{display:inline-block;direction:ltr;unicode-bidi:isolate}' + '.nx-ex-avail{display:block;font-weight:600;opacity:.95}' + '.nx-exclude-why{margin:0;flex:1 1 100%;font-family:"Noto Sans Arabic",Manrope,sans-serif;font-size:.8rem;line-height:1.6;color:#e0765a}'
      + '.nx-exclude-refresh{margin-inline-start:auto;font-family:"Noto Sans Arabic",Manrope,sans-serif;font-size:.8rem;font-weight:700;padding:6px 14px;border-radius:999px;border:1px solid var(--line-2, rgba(255,255,255,.2));background:transparent;color:inherit;cursor:pointer}'
      + '.nx-exclude-refresh:hover{border-color:var(--gold,#d9b45b);color:var(--gold,#d9b45b)}'
      + '.nx-exclude-refresh:disabled{opacity:.5;cursor:progress}';
    (document.head || document.documentElement).appendChild(style);
  })();
  const excludeBox = document.createElement('div');
  excludeBox.className = 'nx-exclude';
  excludeBox.innerHTML = '<label class="nx-exclude-label" for="nxExcludeSolved"><input type="checkbox" id="nxExcludeSolved">'
    + '<span>استبعد الأسئلة اللي حليتها قبل كده</span></label>'
    + '<p class="nx-exclude-count" id="nxExcludeCount"></p>'
    + '<p class="nx-exclude-why" id="nxExcludeWhy" hidden></p>'
    + '<button type="button" class="nx-exclude-refresh" id="nxExcludeRefresh">تحديث</button>';
  (function placeExclude() {
    const pane = byId('examPane');
    const row = pane && pane.querySelector('.launch-row');
    if (row && row.parentNode) row.parentNode.insertBefore(excludeBox, row);
    else if (pane) pane.appendChild(excludeBox);
  })();
  const examPool = () => {
    const box = byId('nxExcludeSolved');
    const list = filtered(byId('examSubject').value, examSourceArg());
    return box && box.checked ? list.filter((q) => !solvedIds.has(String(q.id))) : list;
  };
  /* The split under the box groups by the same thing the page groups by: a
     block when the bank tags one, the module a general-bank block belongs to,
     and the question's own subject otherwise. Built once, off the bank. */
  const blockSubject = (() => {
    const map = new Map();
    const blocks = window.GENERAL_BLOCKS;
    if (Array.isArray(blocks)) {
      blocks.forEach((b) => {
        (b.questions || []).forEach((q) => { if (q && q.id) map.set(String(q.id), b.subject || ''); });
      });
    }
    return map;
  })();
  const groupOf = (q) => {
    if (q && q.block) return String(q.block);
    const fromBlock = blockSubject.get(String(q && q.id));
    if (fromBlock) return fromBlock;
    return String(subjectOf(q) || 'General').trim() || 'General';
  };
  /* names arrive as "ANATOMY", "DNA biochemistry" and "histology": title-case
     without flattening an acronym that was already written in capitals */
  const pretty = (name) => {
    const s = String(name).trim();
    const base = s === s.toUpperCase() ? s.toLowerCase() : s;
    return base.replace(/(^|[\s/\-\u00b7])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  };
  const paintExclude = () => {
    const box = byId('nxExcludeSolved');
    const countEl = byId('nxExcludeCount');
    const whyEl = byId('nxExcludeWhy');
    if (!box || !countEl) return;
    const signed = !!authToken();
    const why = !signed
      ? 'سجّل الدخول عشان نستبعد اللي حليته — التقدّم بيتحفظ على حسابك.'
      : (solvedFailed ? 'مش قادرين نجيب إجاباتك من حسابك دلوقتي — اضغط «تحديث» أو سجّل الدخول تاني.' : '');
    if (!signed && box.checked) box.checked = false;
    box.disabled = !signed;
    if (whyEl) {
      whyEl.hidden = !why;
      whyEl.textContent = why;
    }
    const pool = examPool();
    const total = pool.length;
    const counts = new Map();
    pool.forEach((q) => {
      const name = groupOf(q);
      counts.set(name, (counts.get(name) || 0) + 1);
    });
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const split = top.map(([name, n]) => pretty(name) + ' ' + Math.round((n / total) * 100) + '%').join(' \u00b7 ');
    countEl.textContent = '';
    if (!total) {
      countEl.textContent = 'مفيش أسئلة متاحة بالفلتر ده.';
    } else {
      const avail = document.createElement('span');
      avail.className = 'nx-ex-avail';
      avail.textContent = 'متاح ' + total.toLocaleString('en-US') + ' سؤال';
      countEl.appendChild(avail);
      if (split) {
        /* the split is Latin text inside an Arabic line: its own line and its
           own left-to-right island, or the browser reverses the subject order */
        const line = document.createElement('span');
        line.className = 'nx-ex-splitline';
        line.appendChild(document.createTextNode(' — التوزيع: '));
        const island = document.createElement('span');
        island.className = 'nx-ex-split';
        island.dir = 'ltr';
        island.textContent = split;
        line.appendChild(island);
        countEl.appendChild(line);
      }
    }
    const lengthValue = byId('examLength').value;
    const wanted = lengthValue === 'all' ? total : Math.min(Number(lengthValue), total);
    byId('examCount').textContent = total
      ? total + ' matching question' + (total === 1 ? '' : 's') + '; this exam will use ' + wanted + '. Explanations stay hidden until you finish.'
      : 'No question matches this selection.';
    byId('startExam').disabled = total === 0;
  };
  /* account.js resolves the session after this script runs, so the box has to
     hear about it instead of deciding once at load */
  (function followAccount() {
    const acct = window.NX_ACCOUNT;
    if (!acct || acct.ready) return;
    if (Array.isArray(acct.callbacks)) {
      acct.callbacks.push(() => {
        if (!byId('nxExcludeSolved')) return;
        solvedIds.clear();
        solvedLoaded = false;
        loadSolved().then(() => paintExclude());
      });
    }
  })();
  if (byId('nxExcludeSolved')) {
    byId('nxExcludeSolved').addEventListener('change', async () => {
      const box = byId('nxExcludeSolved');
      const countEl = byId('nxExcludeCount');
      if (box.checked && !solvedLoaded) {
        if (countEl) countEl.textContent = '\u0628\u0646\u062d\u0633\u0628\u2026';
        await loadSolved();
      }
      paintExclude();
    });
    byId('nxExcludeRefresh').addEventListener('click', async () => {
      const btn = byId('nxExcludeRefresh');
      btn.disabled = true;
      solvedIds.clear();
      await loadSolved();
      paintExclude();
      btn.disabled = false;
    });
  }

  const updateAvailability = () => {
    const p = filtered(byId('practiceSubject').value, byId('practiceSource').value).length;
    const e = filtered(byId('examSubject').value, examSourceArg()).length;
    paintStatusCounts();
    const statusPhrase = status === 'all' ? '' : status === 'unused' ? ' you have not tried yet' : status === 'incorrect' ? ' you got wrong' : ' you bookmarked';
    byId('practiceCount').textContent = `${p} question${p === 1 ? '' : 's'}${statusPhrase} in this selection. ` +
      (window.QUIZ_BANK_ORDER === true ? "They run in the book's order." : 'Questions are shuffled for practice.');
    byId('startPractice').disabled = p === 0;
    const lengthValue = byId('examLength').value;
    const wanted = lengthValue === 'all' ? e : Math.min(Number(lengthValue), e);
    byId('examCount').textContent = `${e} matching question${e === 1 ? '' : 's'}; this exam will use ${wanted}. Explanations stay hidden until you finish.`;
    byId('startExam').disabled = e === 0;
    paintExclude();
    if (window.NX_REVIEW) window.NX_REVIEW.paint();
  };
  const STATUS_LABELS = [['all', 'All'], ['unused', 'Unused'], ['incorrect', 'Incorrect'], ['due', 'Due'], ['bookmarked', 'Bookmarked']];
  const statusTabs = [];
  document.querySelectorAll('.mode-pane .filters').forEach((row) => {
    const field = document.createElement('div');
    field.className = 'field field--status';
    const label = document.createElement('span');
    label.className = 'field-label';
    label.textContent = 'Show';
    const group = document.createElement('div');
    group.className = 'status-tabs';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Question status');
    STATUS_LABELS.forEach(([key, text]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'status-tab';
      button.dataset.status = key;
      button.setAttribute('aria-pressed', String(key === status));
      button.append(document.createTextNode(text + ' '));
      const count = document.createElement('b');
      count.className = 'status-count';
      count.textContent = '0';
      button.appendChild(count);
      button.addEventListener('click', () => {
        status = key;
        try { localStorage.setItem(STATUS_KEY, key); } catch (_) { /* stays for this visit */ }
        statusTabs.forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.status === status)));
        updateAvailability();
      });
      statusTabs.push(button);
      group.appendChild(button);
    });
    field.append(label, group);
    row.appendChild(field);
    /* the notebook lives beside the status row: it is the sheet of everything
       the Incorrect tab collects, printed with the key and the reason */
    const nbField = document.createElement('div');
    nbField.className = 'field field--notebook';
    const nbLabel = document.createElement('span');
    nbLabel.className = 'field-label';
    nbLabel.textContent = 'Notebook';
    const nbButton = document.createElement('button');
    nbButton.type = 'button';
    nbButton.className = 'status-tab nb-open';
    nbButton.append(document.createTextNode('Wrong answers · PDF '));
    const nbCount = document.createElement('b');
    nbCount.className = 'status-count nb-count';
    nbCount.textContent = '0';
    nbButton.appendChild(nbCount);
    nbButton.addEventListener('click', () => openNotebook());
    nbField.append(nbLabel, nbButton);
    row.appendChild(nbField);
    /* the bank on the device: one tap fills in whatever the service worker has
       not stored yet, and the tick stays on when the bank is here for good */
    const offField = document.createElement('div');
    offField.className = 'field field--offline';
    const offLabel = document.createElement('span');
    offLabel.className = 'field-label';
    offLabel.textContent = 'Offline';
    const offButton = document.createElement('button');
    offButton.type = 'button';
    offButton.className = 'status-tab offline-btn';
    offButton.append(document.createTextNode('Save this bank '));
    const offMark = document.createElement('b');
    offMark.className = 'status-count offline-mark';
    offButton.appendChild(offMark);
    offButton.title = 'Keep this bank on the device so it opens without a connection';
    offButton.addEventListener('click', () => saveBankOffline(offButton, offMark));
    offField.append(offLabel, offButton);
    row.appendChild(offField);
  });
  const paintStatusCounts = () => {
    const subject = byId('practiceSubject').value;
    const source = byId('practiceSource').value;
    statusTabs.forEach((t) => {
      const n = statusCount(subject, source, t.dataset.status);
      const badge = t.querySelector('.status-count');
      if (badge) badge.textContent = String(n);
    });
    paintNotebookCount();
  };

  /* ---- Wrong-answer notebook ----------------------------------------------
     One sheet of the misses collected in this bank: the question, what the
     student picked, the key and the reason. It prints through the browser's own
     text engine, so Arabic and English both come out shaped, and the print
     dialog's "Save as PDF" gives a real file. Nothing is fetched and nothing
     leaves the device. */
  const notebookTitle = () => {
    const t = String(document.title || '').replace(/^NEXAMED\s*\|\s*/, '').replace(/\s*—[\s\S]*$/, '').trim();
    return t || 'NEXAMED';
  };
  const wrongList = () => questions.filter((q) => {
    const e = store.answered[q.id];
    return !!(e && e.correct === false);
  });
  const NB_CSS = [
    '#nxNotebook{position:fixed;inset:0;z-index:2147483647;background:#f4f2ec;color:#101a1f;overflow:auto;',
    "font:15px/1.6 system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif}",
    '#nxNotebook .nb-bar{position:sticky;top:0;z-index:2;display:flex;gap:10px;align-items:center;justify-content:flex-end;',
    'padding:10px 14px;background:#06131d;color:#f0fbf9}',
    '#nxNotebook .nb-bar span{margin-right:auto;font-size:13px;opacity:.82}',
    '#nxNotebook .nb-btn{font:inherit;font-size:13px;font-weight:600;padding:8px 14px;border-radius:9px;border:1px solid #c9a227;',
    'background:#c9a227;color:#06131d;cursor:pointer}',
    '#nxNotebook .nb-close{background:transparent;color:#f0fbf9;border-color:#37505c}',
    '#nxNotebook .nb-sheet{max-width:820px;margin:22px auto 60px;background:#fff;padding:34px 36px 40px;',
    'box-shadow:0 10px 30px rgba(6,19,29,.14)}',
    '#nxNotebook .nb-eyebrow{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#8a7a3d;margin:0 0 6px}',
    '#nxNotebook h1{font-size:22px;margin:0 0 4px}',
    '#nxNotebook .nb-meta{margin:0 0 20px;color:#5b6b73;font-size:13px;border-bottom:2px solid #c9a227;padding-bottom:14px}',
    '#nxNotebook .nb-group h2{font-size:13px;text-transform:uppercase;letter-spacing:.08em;margin:26px 0 10px;color:#3d4d55;',
    'display:flex;justify-content:space-between;border-bottom:1px solid #e2ddd0;padding-bottom:6px}',
    '#nxNotebook .nb-group h2 span{color:#8a7a3d}',
    '#nxNotebook .nb-item{margin:0 0 18px;padding:0 0 16px;border-bottom:1px dashed #e2ddd0;break-inside:avoid;page-break-inside:avoid}',
    '#nxNotebook .nb-head{display:flex;gap:8px;align-items:center;font-size:11.5px;margin:0 0 6px;color:#5b6b73}',
    '#nxNotebook .nb-n{display:inline-grid;place-items:center;min-width:22px;height:22px;border-radius:6px;background:#06131d;',
    'color:#f0fbf9;font-weight:700;font-size:11.5px}',
    '#nxNotebook .nb-tag{background:#f1ecd9;color:#6c5d22;padding:2px 8px;border-radius:20px;font-weight:600}',
    '#nxNotebook .nb-src{opacity:.75}',
    '#nxNotebook .nb-q{font-size:15.5px;line-height:1.5;margin:0 0 8px;font-weight:600}',
    '#nxNotebook .nb-opts{list-style:none;margin:0 0 8px;padding:0;font-size:14px}',
    '#nxNotebook .nb-opt{padding:3px 0 3px 26px;position:relative}',
    '#nxNotebook .nb-opt .nb-l{position:absolute;left:0;font-weight:700;color:#5b6b73}',
    '#nxNotebook .nb-opt--right{color:#0d5c3a;font-weight:600}',
    '#nxNotebook .nb-opt--mine{color:#8a1f1f;text-decoration:line-through}',
    '#nxNotebook .nb-opt b{font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;border:1px solid currentColor;',
    'border-radius:4px;padding:0 5px;margin-left:6px;vertical-align:1px}',
    '#nxNotebook .nb-line{margin:0 0 5px;font-size:13.5px;color:#243138}',
    '#nxNotebook .nb-line b{color:#06131d}',
    '#nxNotebook .nb-points{margin:2px 0 0;padding:0 0 0 18px}',
    '#nxNotebook .nb-points li{margin:0 0 2px}',
    '#nxNotebook .nb-fig{margin:8px 0}',
    '#nxNotebook .nb-fig img{max-width:100%;max-height:220px;border:1px solid #e2ddd0;border-radius:6px}',
    '#nxNotebook .nb-foot{margin-top:24px;font-size:11.5px;color:#7b878d;border-top:1px solid #e2ddd0;padding-top:10px}',
    '.status-tab.nb-open[disabled]{opacity:.45;cursor:not-allowed}',
    '@media print{',
    '@page{size:A4;margin:14mm 13mm 16mm}',
    'html,body{background:#fff!important}',
    'body>*{display:none!important}',
    '#nxNotebook{display:block!important;position:static;inset:auto;background:#fff;color:#000;overflow:visible;',
    'font-size:10.5pt;line-height:1.45}',
    '#nxNotebook .no-print{display:none!important}',
    '#nxNotebook .nb-sheet{max-width:none;margin:0;padding:0;box-shadow:none}',
    '#nxNotebook .nb-group h2{break-after:avoid;page-break-after:avoid}',
    '}'
  ].join('\n');
  const notebookItem = (q, n) => {
    const e = store.answered[q.id] || {};
    const mine = Array.isArray(e.selected) ? e.selected : (e.selected === undefined || e.selected === null ? [] : [e.selected]);
    const correctLabels = (Array.isArray(q.correctLabels) && q.correctLabels.length) ? q.correctLabels : [q.correctLabel];
    const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
    const options = (q.options || []).map((o) => {
      const picked = mine.some((l) => same(l, o.label));
      const right = correctLabels.some((l) => same(l, o.label));
      const cls = right ? 'nb-opt nb-opt--right' : (picked ? 'nb-opt nb-opt--mine' : 'nb-opt');
      const mark = right ? ' <b>correct</b>' : (picked ? ' <b>your answer</b>' : '');
      return `<li class="${cls}"><span class="nb-l">${escapeHtml(o.label)}</span>${escapeHtml(o.text)}${mark}</li>`;
    }).join('');
    const ex = q.explanation || {};
    const points = (list) => {
      const clean = [];
      (Array.isArray(list) ? list : []).forEach((entry) => {
        String(entry || '').split(/\s*•\s*|\n+/).forEach((part) => {
          const s = part.replace(/^\s*[-*]\s*/, '').trim();
          if (s) clean.push(s);
        });
      });
      if (!clean.length) return '';
      if (clean.length === 1) return escapeHtml(clean[0]);
      return '<ul class="nb-points">' + clean.map((s) => `<li>${escapeHtml(s)}</li>`).join('') + '</ul>';
    };
    const why = points(whyRight(ex));
    const keys = points(keyPointsOf(ex));
    const figure = q.figure || ex.figure;
    return `<article class="nb-item">
      <p class="nb-head"><span class="nb-n">${n}</span><span class="nb-tag">${escapeHtml(subjectOf(q) || 'Unlabelled')}</span><span class="nb-src">${escapeHtml(q.source || '')}</span></p>
      <h3 class="nb-q">${nxKeyParts(q) || escapeHtml(q.stem)}</h3>
      ${figure ? `<figure class="nb-fig"><img src="${escapeHtml(figure)}" alt=""></figure>` : ''}
      <ol class="nb-opts">${options}</ol>
      <p class="nb-line"><b>You picked:</b> ${escapeHtml(answerText(q, mine))}</p>
      <p class="nb-line"><b>Correct:</b> ${escapeHtml(correctText(q))}</p>
      ${why ? `<div class="nb-line"><b>Why:</b> ${why}</div>` : ''}
      ${keys ? `<div class="nb-line"><b>Keep:</b> ${keys}</div>` : ''}
    </article>`;
  };
  const openNotebook = () => {
    const list = wrongList();
    if (!list.length) return;
    const groups = [];
    const seen = {};
    list.forEach((q) => {
      const s = q.bankSubject || subjectOf(q) || 'Unlabelled';
      if (!seen[s]) { seen[s] = { name: s, items: [] }; groups.push(seen[s]); }
      seen[s].items.push(q);
    });
    groups.sort((a, b) => b.items.length - a.items.length);
    let n = 0;
    const sections = groups.map((g) => `<section class="nb-group"><h2>${escapeHtml(g.name)}<span>${g.items.length}</span></h2>`
      + g.items.map((q) => notebookItem(q, ++n)).join('') + '</section>').join('');
    let stamp = '';
    try { stamp = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (_) { stamp = ''; }
    const old = byId('nxNotebook');
    if (old) old.remove();
    const sheet = document.createElement('div');
    sheet.id = 'nxNotebook';
    sheet.setAttribute('dir', 'auto');
    sheet.innerHTML = `<div class="nb-bar no-print"><span>${list.length} wrong answer${list.length === 1 ? '' : 's'}</span>`
      + '<button type="button" class="nb-btn nb-print">Print / Save as PDF</button>'
      + '<button type="button" class="nb-btn nb-close">Close</button></div>'
      + `<div class="nb-sheet"><header><p class="nb-eyebrow">NEXAMED · wrong-answer notebook</p>`
      + `<h1>${escapeHtml(notebookTitle())}</h1>`
      + `<p class="nb-meta">${list.length} question${list.length === 1 ? '' : 's'} to fix${stamp ? ' · ' + escapeHtml(stamp) : ''}</p></header>`
      + sections
      + '<p class="nb-foot">Every miss here carries the key and the reason. Go back to the bank, choose Incorrect, and run the set until it is clear.</p></div>';
    document.body.appendChild(sheet);
    let style = byId('nxNotebookCss');
    if (!style) {
      style = document.createElement('style');
      style.id = 'nxNotebookCss';
      style.textContent = NB_CSS;
      document.head.appendChild(style);
    }
    sheet.querySelector('.nb-print').addEventListener('click', () => window.print());
    sheet.querySelector('.nb-close').addEventListener('click', () => { sheet.remove(); });
    try { document.documentElement.style.overflow = 'hidden'; } catch (_) { /* nothing to lock */ }
  };
  /* ---- Share one question to WhatsApp, answer hidden ----------------------
     What leaves the device is the question and its options and nothing else:
     no key, no explanation, no key point. The person on the other end gets the
     question to think about, and the answer stays with whoever already knows it. */
  (function shareButton() {
    /* the exit button's own row, not the first row on the card: the two rows are
       different elements and inserting into the wrong one throws */
    const exitBtn = byId('exitQuiz');
    const group = exitBtn && exitBtn.closest ? exitBtn.closest('.control-group') : null;
    if (!group || !exitBtn) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'button ghost share-q';
    btn.id = 'shareQuestion';
    btn.textContent = 'Share';
    btn.title = 'Send this question on WhatsApp - the answer is not included';
    btn.addEventListener('click', () => {
      const q = state.list[state.index];
      if (!q) return;
      const arabic = /[\u0600-\u06FF]/.test(String(q.stem || ''));
      const lines = [String(q.stem || '').trim()];
      (q.options || []).forEach((o) => {
        const text = String(o.text || '').trim();
        if (text) lines.push(String(o.label) + ') ' + text);
      });
      const link = location.origin + location.pathname;
      const footer = arabic ? 'من NEXAMED' : 'From NEXAMED';
      let body = lines.join('\n') + '\n\n' + footer + '\n' + link;
      /* the address bar form of the message has a ceiling: keep the question and
         its options, drop the footer first, and never cut a line in half */
      if (encodeURIComponent(body).length > 1900) body = lines.join('\n');
      while (encodeURIComponent(body).length > 1900 && lines.length > 2) {
        lines.pop();
        body = lines.join('\n') + '\n…';
      }
      try {
        window.open('https://wa.me/?text=' + encodeURIComponent(body), '_blank', 'noopener');
      } catch (err) { /* a blocked pop-up leaves the page as it was */ }
    });
    group.insertBefore(btn, exitBtn);
  })();
  /* ---- Save this bank on the device ---------------------------------------
     The service worker already keeps the site, but a student who is about to
     lose his connection should not have to guess whether this bank is one of the
     pages that made it. One tap checks every file this page needs, fetches the
     ones that are missing into the same cache the worker reads, and leaves a
     tick: the page and its questions then open with no connection at all. */
  const OFFLINE_KEY = 'nexamed.offline.banks.v1';
  const offlineSaved = () => {
    try { return !!(JSON.parse(localStorage.getItem(OFFLINE_KEY) || '{}') || {})[location.pathname]; } catch (_) { return false; }
  };
  const bankUrls = () => {
    const urls = new Set();
    urls.add(location.pathname);
    document.querySelectorAll('script[src]').forEach((s) => {
      try { const u = new URL(s.src, location.href); if (u.origin === location.origin) urls.add(u.pathname); } catch (_) { /* a bad src is not ours */ }
    });
    document.querySelectorAll('link[rel="stylesheet"]').forEach((l) => {
      try { const u = new URL(l.href, location.href); if (u.origin === location.origin) urls.add(u.pathname); } catch (_) { /* same */ }
    });
    return [...urls];
  };
  const paintOfflineState = () => {
    const saved = offlineSaved();
    document.querySelectorAll('.offline-btn').forEach((b) => {
      b.classList.toggle('is-saved', saved);
      const mark = b.querySelector('.offline-mark');
      if (mark) mark.textContent = saved ? '\u2713' : '';
      b.title = saved ? 'This bank is on the device: it opens without a connection.' : 'Keep this bank on the device so it opens without a connection';
    });
  };
  const saveBankOffline = async (button, mark) => {
    if (button.dataset.busy === '1') return;
    button.dataset.busy = '1';
    const urls = bankUrls();
    let done = 0;
    if (mark) mark.textContent = '0/' + urls.length;
    try {
      if (!('caches' in window)) throw new Error('this browser keeps no cache');
      const cache = await caches.open('nexamed-shell');
      for (const path of urls) {
        const hit = await cache.match(path, { ignoreSearch: true });
        if (!hit) {
          const res = await fetch(path, { cache: 'no-cache' });
          if (res && res.ok) await cache.put(path, res.clone());
        }
        done += 1;
        if (mark) mark.textContent = done + '/' + urls.length;
      }
      const store2 = (() => { try { return JSON.parse(localStorage.getItem(OFFLINE_KEY) || '{}') || {}; } catch (_) { return {}; } })();
      store2[location.pathname] = { at: new Date().toISOString(), files: urls.length };
      try { localStorage.setItem(OFFLINE_KEY, JSON.stringify(store2)); } catch (_) { /* the files are there even if the note is not */ }
      button.classList.add('is-saved');
      if (mark) mark.textContent = '\u2713';
      button.title = 'This bank is on the device: it opens without a connection.';
    } catch (err) {
      if (mark) mark.textContent = '!';
      button.title = 'The download did not finish. Check the connection and tap again.';
    }
    button.dataset.busy = '';
  };
  (function offlineStyle() {
    const st = document.createElement('style');
    st.textContent = '.offline-btn.is-saved{border-color:#2f8f63;color:#1c6b4a}'
      + '.offline-btn[data-busy="1"]{opacity:.7}';
    (document.head || document.documentElement).appendChild(st);
  })();
  paintOfflineState();
  const paintNotebookCount = () => {
    const n = wrongList().length;
    document.querySelectorAll('.nb-count').forEach((el) => { el.textContent = String(n); });
    document.querySelectorAll('.nb-open').forEach((el) => {
      el.disabled = n === 0;
      el.setAttribute('title', n === 0 ? 'Answer something first: this sheet collects the questions you got wrong.' : 'Print the questions you got wrong, with the key and the reason.');
    });
  };
  ['practiceSubject','practiceSource','examSubject','examSource','examLength'].forEach((id) => byId(id).addEventListener('change', updateAvailability));
  /* The exam source picker becomes a set of chips: the same control the status row
     uses, one chip per source plus "all". It replaces the single select, which stays
     in the page (hidden) so every other reader of it keeps working. */
  (function examSourceChips() {
    const pane = byId('examPane');
    const select = byId('examSource');
    if (!pane || !select) return;
    const oldField = select.closest('.field');
    const fieldName = (oldField && oldField.querySelector('label') && oldField.querySelector('label').textContent.trim()) || 'Source';
    if (oldField) oldField.hidden = true;
    const box = document.createElement('div');
    box.className = 'field';
    box.id = 'nxExamSources';
    const label = document.createElement('span');
    label.className = 'field-label';
    label.textContent = fieldName;
    const group = document.createElement('div');
    group.className = 'status-tabs';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Exam ' + fieldName.toLowerCase());
    const chips = [];
    const paint = () => {
      chips.forEach((chip) => {
        const v = chip.dataset.src;
        const on = v === 'all' ? examSources.length === 0 : examSources.indexOf(v) !== -1;
        chip.setAttribute('aria-pressed', String(on));
      });
    };
    const apply = () => {
      paint();
      const subjectSelect = byId('examSubject');
      if (examSources.length === 1) {
        select.value = examSources[0];
        rebuildTopics(subjectSelect, examSources[0], subjectSelect && subjectSelect.value);
      } else {
        select.value = 'all';
        rebuildTopics(subjectSelect, 'all', subjectSelect && subjectSelect.value);
      }
      updateAvailability();
    };
    const make = (value, text) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'status-tab';
      chip.dataset.src = value;
      chip.textContent = text;
      chip.addEventListener('click', () => {
        if (value === 'all') {
          examSources.length = 0;
        } else {
          const at = examSources.indexOf(value);
          if (at === -1) examSources.push(value);
          else examSources.splice(at, 1);
          /* every source picked is the same thing as all of them */
          if (examSources.length === allSources.length) examSources.length = 0;
        }
        apply();
      });
      chips.push(chip);
      return chip;
    };
    group.appendChild(make('all', allSourceLabel));
    allSources.forEach((name) => group.appendChild(make(name, sourceLabel ? sourceLabel(name) : name)));
    box.appendChild(label);
    box.appendChild(group);
    /* it takes the place the single picker had, inside the filter grid */
    if (oldField && oldField.parentNode) oldField.parentNode.insertBefore(box, oldField);
    else {
      const filters = pane.querySelector('.filters');
      if (filters) filters.appendChild(box); else pane.insertBefore(box, pane.firstChild);
    }
    /* the pre-selected source in the link becomes the first chip of the set */
    if (select.value && select.value !== 'all' && allSources.indexOf(select.value) !== -1 && !examSources.length) examSources.push(select.value);
    if (examSources.length) apply(); else paint();
    window.NX_EXAM_SOURCES = { selected: examSources, paint, apply };
  })();
  /* Real distribution: an exam drawn in the bank's own subject mix, so a mock
     looks like the paper. Off, the exam stays a plain random draw. */
  (function realDistributionToggle() {
    const pane = byId('examPane');
    if (!pane) return;
    const row = pane.querySelector('.filters');
    if (!row) return;
    const field = document.createElement('div');
    field.className = 'field field--dist';
    field.innerHTML = '<label class="dist-toggle" for="examRealDist"><input type="checkbox" id="examRealDist">'
      + '<span>Real distribution</span></label>'
      + '<span class="dist-note">Questions follow the bank\u2019s own subject mix.</span>';
    row.appendChild(field);
    const style = document.createElement('style');
    style.id = 'nx-dist-style';
    style.textContent = '.field--dist{display:flex;flex-direction:column;gap:4px}'
      + '.dist-toggle{display:inline-flex;align-items:center;gap:8px;font-weight:700;font-size:.85rem;cursor:pointer}'
      + '.dist-toggle input{width:16px;height:16px;accent-color:var(--gold)}'
      + '.dist-note{font-size:.72rem;opacity:.6;line-height:1.5}'
      + '.exam-subjects{margin:14px 0 4px;border:1px solid var(--line);border-radius:14px;background:var(--surface-tile);padding:12px 14px}'
      + '.exam-subjects-title{margin:0 0 8px;font-size:.78rem;letter-spacing:.08em;text-transform:uppercase;opacity:.65}'
      + '.exam-subjects-list{list-style:none;margin:0;padding:0;display:grid;gap:7px}'
      + '.exam-subjects-list li{display:grid;grid-template-columns:minmax(0,1fr) 90px auto;gap:10px;align-items:center;font-size:.82rem}'
      + '.es-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
      + '.es-bar{height:5px;border-radius:999px;background:var(--surface-tile-2,rgba(255,255,255,.08));overflow:hidden}'
      + '.es-bar span{display:block;height:100%;border-radius:999px;background:var(--gold)}'
      + '.es-num{font-variant-numeric:tabular-nums;opacity:.8;white-space:nowrap}'
      + '.exam-subjects-note{margin:10px 0 0;font-size:.8rem;line-height:1.6;opacity:.85}'
      + '@media (max-width:520px){.exam-subjects-list li{grid-template-columns:minmax(0,1fr) auto}.es-bar{display:none}}';
    (document.head || document.documentElement).appendChild(style);
  })();
  /* Mistakes are not only an end-of-exam thing: this entry drills the questions
     the student got wrong on this page, any time, in one click. It reads the same
     status filter the Incorrect chip sets, so the two never disagree. */
  (function reviewEntry() {
    const pane = byId('practicePane');
    if (!pane) return;
    const row = pane.querySelector('.launch-row');
    const box = document.createElement('div');
    box.className = 'nx-review';
    box.id = 'nxReview';
    box.innerHTML = '<div class="nx-review-copy"><strong>Review your mistakes</strong>'
      + '<span id="nxReviewCount">Checking this page\u2026</span></div>'
      + '<button type="button" class="button secondary" id="nxReviewStart">Review them</button>';
    if (row && row.parentNode) row.parentNode.insertBefore(box, row);
    else pane.appendChild(box);
    const paint = () => {
      const countEl = byId('nxReviewCount');
      const startEl = byId('nxReviewStart');
      if (!countEl || !startEl) return;
      const n = statusCount(byId('practiceSubject').value, byId('practiceSource').value, 'incorrect');
      const d = statusCount(byId('practiceSubject').value, byId('practiceSource').value, 'due');
      if (d) {
        countEl.textContent = d + ' question' + (d === 1 ? '' : 's') + ' due for review today'
          + (n > d ? ' \u2014 ' + n + ' wrong on this page in all.' : '. A miss comes back after a day, then three, then seven.');
        startEl.textContent = 'Drill ' + d + ' due';
        startEl.disabled = false;
      } else {
        countEl.textContent = n
          ? n + ' question' + (n === 1 ? '' : 's') + ' you got wrong on this page \u2014 drill them whenever you like.'
          : 'Nothing wrong here yet. Every miss lands here the moment it happens.';
        startEl.textContent = 'Review them';
        startEl.disabled = n === 0;
      }
    };
    byId('nxReviewStart').addEventListener('click', () => {
      const dueNow = statusCount(byId('practiceSubject').value, byId('practiceSource').value, 'due');
      const target = dueNow ? 'due' : 'incorrect';
      status = target;
      try { localStorage.setItem(STATUS_KEY, target); } catch (_) { /* this visit only */ }
      statusTabs.forEach((tab) => tab.setAttribute('aria-pressed', String(tab.dataset.status === target)));
      updateAvailability();
      startPractice();
    });
    window.NX_REVIEW = { paint };
    paint();
  })();
  updateAvailability(); updateStats();

  const showFeedback = (q, isCorrect) => {
    const box = byId('feedback'); box.hidden = false; box.className = `feedback ${isCorrect ? 'correct-box' : 'wrong-box'}`;
    if (!q.explanation) {
      box.className = 'feedback';
      box.innerHTML = `<p class="not-validated">A source-validated explanation is not available for this question yet.</p>`;
      return;
    }
    const exp = q.explanation;
    const right = whyRight(exp);
    const keyPoints = keyPointsOf(exp);
    const rationales = Array.isArray(exp.optionRationales) ? exp.optionRationales : [];
    /* the rewritten explanations carry their points as "• ..." lines inside the same
       fields: the bullet belongs to the list, not to the text, so it is stripped once */
    const stripBullet = (item) => String(item == null ? '' : item).replace(/(^|\n)\s*[\u2022\u00b7\-\u2013]\s*/g, '$1');
    const listBlock = (title, items, mod) => (items.length ? `<div class="exp-block"><h4>${title}</h4><ul class="exp-list${mod ? ' ' + mod : ''}">${items.map((item) => `<li>${escapeHtml(stripBullet(item))}</li>`).join('')}</ul></div>` : '');
    const wrongBlock = rationales.length ? `<div class="exp-block"><h4>Why the others are wrong</h4><ul class="exp-list">${rationales.map((r) => `<li><strong>${escapeHtml(r.label)}.</strong> ${escapeHtml(stripBullet(r.reason))}</li>`).join('')}</ul></div>` : '';
    const note = exp.note ? `<p class="q-note">${escapeHtml(exp.note)}</p>` : '';
    box.className = 'feedback';
    box.innerHTML = listBlock('Why this is right', right)
      + wrongBlock
      + listBlock('Key point', keyPoints, 'exp-list--green')
      + note;
  };
  const cohort = () => window.COHORT || null;
  const recordAnswer = (q, label) => {
    if (label === null) { delete store.answered[q.id]; clearStrikes([q]); save(); return; }
    store.answered[q.id] = { selected: label, correct: answerIsRight(q, label), at: new Date().toISOString() };
    try { scheduleReview(q, store.answered[q.id].correct); } catch (_) { /* the answer still stands */ }
    if (window.NXENG) window.NXENG.hit('answer', location.pathname);
    save();
    /* a signed-in student's answer goes to their account as well as this device */
    if (window.NX_ACCOUNT && typeof window.NX_ACCOUNT.answer === 'function') window.NX_ACCOUNT.answer(q.id, store.answered[q.id]);
  };
  // ---- per-option strike-out: a personal aid, never an answer ----
  // The control sits beside the option button rather than inside it, so it keeps
  // working after practice mode disables the option. It never touches recordAnswer
  // or the cohort store, so it cannot change an answer, a score or a count.
  const strikeList = (qid) => {
    const kept = store.strikes && store.strikes[qid];
    return Array.isArray(kept) ? kept.slice() : [];
  };
  const clearStrikes = (list) => {
    let touched = false;
    (list || []).forEach((q) => { if (store.strikes && store.strikes[q.id]) { delete store.strikes[q.id]; touched = true; } });
    if (touched) save();
  };
  const toggleStrike = (qid, label, row, control) => {
    const kept = strikeList(qid);
    const at = kept.indexOf(label);
    if (at === -1) kept.push(label); else kept.splice(at, 1);
    if (kept.length) store.strikes[qid] = kept; else delete store.strikes[qid];
    save();
    const on = kept.indexOf(label) !== -1;
    row.classList.toggle('is-struck', on);
    control.setAttribute('aria-pressed', String(on));
  };
  const strikeButton = (q, label, row, on) => {
    const control = document.createElement('button');
    control.type = 'button'; control.className = 'strike';
    control.setAttribute('aria-pressed', String(on));
    control.setAttribute('aria-label', `Rule out option ${String(label).toUpperCase()}`);
    control.title = 'Rule out this option';
    control.textContent = '\u2715';
    control.addEventListener('click', (event) => {
      event.preventDefault(); event.stopPropagation();
      toggleStrike(q.id, label, row, control);
    });
    return control;
  };
  // ---- question index: every question in the set, one tap away ----
  // A rail beside the quiz on a wide screen, a sheet from the bottom on a phone.
  // It reads state.answers, so it can never disagree with the card.
  let indexEl = null, indexGrid = null, indexToggle = null;

  const closeIndex = () => {
    if (!indexEl) return;
    indexEl.classList.remove('is-open');
    if (indexToggle) indexToggle.setAttribute('aria-expanded', 'false');
  };
  const openIndex = () => {
    if (!indexEl) return;
    indexEl.classList.add('is-open');
    if (indexToggle) indexToggle.setAttribute('aria-expanded', 'true');
  };

  const buildIndex = () => {
    const view = byId('questionView');
    if (!view) return;
    let nav = byId('qindex');
    if (!nav) {
      nav = document.createElement('nav');
      nav.className = 'qindex'; nav.id = 'qindex';
      nav.setAttribute('aria-label', 'Questions in this set');
      nav.innerHTML = '<div class="qindex-head"><span>Questions</span>'
        + '<span class="qindex-tools">'
        + '<button class="qindex-side" type="button" aria-label="Move the question list to the other side" title="Move to the other side">\u21c4</button>'
        + '<button class="qindex-close" type="button" aria-label="Close the question list">\u2715</button>'
        + '</span></div>'
        + '<div class="qindex-grid"></div>';
      view.appendChild(nav);
      const scrim = document.createElement('div');
      scrim.className = 'qindex-scrim'; scrim.setAttribute('aria-hidden', 'true');
      view.appendChild(scrim);
      nav.querySelector('.qindex-close').addEventListener('click', closeIndex);
      nav.querySelector('.qindex-side').addEventListener('click', () => {
        const right = !view.classList.contains('index-right');
        view.classList.toggle('index-right', right);
        try { localStorage.setItem(SIDE_KEY, right ? 'right' : 'left'); } catch (err) { /* the choice just will not persist */ }
        paintIndex();
      });
      scrim.addEventListener('click', closeIndex);
      nav.addEventListener('click', (event) => {
        const item = event.target.closest ? event.target.closest('.qindex-item') : null;
        if (!item) return;
        const at = Number(item.dataset.i);
        if (Number.isNaN(at)) return;
        state.index = at;
        renderQuestion();
        closeIndex();
      });
    }
    indexEl = nav;
    indexGrid = nav.querySelector('.qindex-grid');
    view.classList.add('has-index');

    if (!indexToggle) {
      indexToggle = document.createElement('button');
      indexToggle.type = 'button';
      indexToggle.className = 'qindex-toggle';
      indexToggle.setAttribute('aria-expanded', 'false');
      indexToggle.setAttribute('aria-controls', 'qindex');
      indexToggle.innerHTML = 'Questions <span></span>';
      indexToggle.addEventListener('click', () => {
        if (indexEl.classList.contains('is-open')) closeIndex(); else openIndex();
      });
      const status = view.querySelector('.q-status');
      if (status) status.appendChild(indexToggle);
    }

    let side = 'left';
    try { side = localStorage.getItem(SIDE_KEY) === 'right' ? 'right' : 'left'; } catch (err) { /* default left */ }
    view.classList.toggle('index-right', side === 'right');

    indexGrid.replaceChildren();
    state.list.forEach((q, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'qindex-item'; b.dataset.i = String(i);
      /* a set drawn from several papers carries each card's own number, and the
         same number can appear twice (two papers, one chapter), so the grid would
         read 6, 7, 48, 3, 12 ... The grid numbers the set by position instead, and
         a single-paper set keeps each card's own number. */
      b.textContent = String(multiSourceSet() ? i + 1 : displayNum(state.list[i], i));
      indexGrid.appendChild(b);
    });
    closeIndex();
  };

  const paintIndex = () => {
    if (!indexGrid) return;
    const items = indexGrid.children;
    for (let i = 0; i < items.length; i += 1) {
      const q = state.list[i]; const b = items[i];
      if (!q || !b) continue;
      const answered = Object.prototype.hasOwnProperty.call(state.answers, q.id);
      const right = answered && state.mode === 'practice' && answerIsRight(q, state.answers[q.id]);
      const wrong = answered && state.mode === 'practice' && !answerIsRight(q, state.answers[q.id]);
      /* the saved answer travels with the question: a question this student got
         wrong keeps its mark in the list, in a new exam as much as in practice */
      const saved = store.answered[q.id];
      const missed = !!(saved && saved.correct === false);
      b.classList.toggle('is-current', i === state.index);
      b.classList.toggle('is-answered', answered);
      b.classList.toggle('is-right', right);
      b.classList.toggle('is-wrong', wrong);
      b.classList.toggle('is-missed', missed);
      if (missed) b.title = 'غلطت فيها'; else b.removeAttribute('title');
      if (i === state.index) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      b.setAttribute('aria-label', 'Question ' + (multiSourceSet() ? i + 1 : displayNum(q, i)) + (answered ? ', answered' : '') + (missed ? ', you got this wrong before' : ''));
    }
    if (indexToggle) {
      const span = indexToggle.querySelector('span');
      if (span) span.textContent = (state.index + 1) + '/' + state.list.length;
    }
  };

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeIndex();
  });

  // The paper prints a figure above the options, so the page does too. The slot is made
  // here rather than in each page's markup, so every page on this engine gets it.
  const questionFigure = () => {
    let slot = byId('questionFigure');
    if (!slot) {
      slot = document.createElement('figure');
      slot.id = 'questionFigure';
      slot.className = 'question-figure';
      const options = byId('options');
      options.parentNode.insertBefore(slot, options);
    }
    return slot;
  };
  /* A figure can sit on the question itself or inside its explanation; both are
     read here, so a bank that stores it either way still shows it. A tap opens
     the same picture at the size it was cropped, which is the only way the
     labels on a 400 dpi scan are readable on a phone. */
  const figureSrc = (q) => {
    const raw = (q && q.figure) || (q && q.explanation && q.explanation.figure) || '';
    /* a figure stored by name lives in the shared figures folder; only a path that
       already starts at the site root or with a scheme is used as it stands */
    if (raw && !/^(https?:)?\//i.test(raw)) return '/assets/figures/' + raw;
    return raw;
  };
  const figureAlt = (q) =>
    (q && q.figureCaption) || (q && q.explanation && q.explanation.figureCaption) || 'Figure from the source paper';

  const closeFigureZoom = () => {
    const box = byId('figureZoom');
    if (box) box.classList.remove('is-open');
    document.body.classList.remove('figure-zoom-open');
  };

  const openFigureZoom = (src, alt) => {
    let box = byId('figureZoom');
    if (!box) {
      box = document.createElement('div');
      box.id = 'figureZoom';
      box.className = 'figure-zoom';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', 'Figure');
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'figure-zoom-close';
      close.setAttribute('aria-label', 'Close the figure');
      close.textContent = '\u00d7';
      close.addEventListener('click', closeFigureZoom);
      const pic = document.createElement('img');
      pic.className = 'figure-zoom-img';
      pic.alt = '';
      box.appendChild(close);
      box.appendChild(pic);
      box.addEventListener('click', (event) => { if (event.target === box) closeFigureZoom(); });
      document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeFigureZoom(); });
      document.body.appendChild(box);
    }
    const pic = box.querySelector('.figure-zoom-img');
    pic.src = src;
    pic.alt = alt || '';
    box.classList.add('is-open');
    document.body.classList.add('figure-zoom-open');
  };

  /* the key part of the stem: the words that lead to the answer. Data only;
     a question without keyParts renders exactly as it did before. */
  function nxKeyParts(q) {
    var raw = String((q && q.stem) || '');
    var parts = (q && Array.isArray(q.keyParts)) ? q.keyParts : [];
    var ok = parts.filter(function (p) {
      return p && typeof p.start === 'number' && typeof p.end === 'number' && p.end > p.start && p.end <= raw.length;
    }).sort(function (a, b) { return a.start - b.start; });
    if (!ok.length) return null;
    var out = '', at = 0;
    ok.forEach(function (p) {
      if (p.start < at) return;
      out += escapeHtml(raw.slice(at, p.start)) + '<mark class="kp">' + escapeHtml(raw.slice(p.start, p.end)) + '</mark>';
      at = p.end;
    });
    out += escapeHtml(raw.slice(at));
    return out.replace(/\s+([?.,:;!])/g, '$1');
  }

  function nxKeyPartsCss() {
    if (document.getElementById('nx-kp-css')) return;
    var st = document.createElement('style');
    st.id = 'nx-kp-css';
    st.textContent = 'mark.kp{background:#ffe36e;color:#171717;padding:0 .14em;border-radius:4px;font-weight:600;box-decoration-break:clone;-webkit-box-decoration-break:clone}'
      + 'html[data-theme="dark"] mark.kp{background:#ffd93b;color:#101418}';
    document.head.appendChild(st);
  }

  function paintStem(q, revealed) {
    var el = byId('questionText');
    if (!el) return;
    var html = revealed ? nxKeyParts(q) : null;
    if (html) { el.innerHTML = html; return; }
    el.textContent = String(q.stem || '').replace(/\s+([?.,:;!])/g, '$1');
  }

  const paintQuestionFigure = (q) => {
    const slot = questionFigure();
    const src = figureSrc(q);
    if (!src) { slot.replaceChildren(); slot.hidden = true; return; }
    const img = document.createElement('img');
    img.src = src;
    img.alt = figureAlt(q);
    img.loading = 'lazy';
    img.tabIndex = 0;
    img.setAttribute('role', 'button');
    img.setAttribute('aria-label', 'Open the figure larger');
    img.addEventListener('click', () => openFigureZoom(src, img.alt));
    img.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openFigureZoom(src, img.alt); }
    });
    slot.replaceChildren(img);
    if (q.figureCaption) {
      const cap = document.createElement('figcaption');
      cap.textContent = String(q.figureCaption);
      slot.appendChild(cap);
    }
    slot.hidden = false;
  };

  // ---- the floating AI pill, while a question is open ----
  // Left floating, it sits over the right edge of the option rows on a phone and
  // covers the rule-out cross, which is a control used while solving. So while the
  // question card is open the floating pill steps aside and the same link sits in
  // the card's control row, where it can never cover an option.
  let aiLink = null;
  const dockAiPill = () => {
    const pill = document.querySelector('.nx-ai');
    if (pill) pill.classList.add('nx-ai--quiz-hidden');
    const controls = document.querySelector('#questionView .quiz-controls .control-group:last-child');
    if (!controls || byId('askAiLink')) return;
    aiLink = document.createElement('a');
    aiLink.id = 'askAiLink';
    aiLink.className = 'button ghost';
    aiLink.href = '/materials/assistant/';
    aiLink.textContent = 'Ask NEXAMED AI';
    controls.insertBefore(aiLink, controls.firstChild);
  };
  const undockAiPill = () => {
    const pill = document.querySelector('.nx-ai');
    if (pill) pill.classList.remove('nx-ai--quiz-hidden');
    const link = byId('askAiLink');
    if (link) link.remove();
    aiLink = null;
  };

  // ---- running score: practice only, for the set in hand ----
  // Practice answers are recorded as they are chosen, so the figure is live. Exam
  // answers are withheld until submit, so this stays hidden there: showing it would
  // give away whether the last answer was right.
  const paintRunScore = () => {
    let el = byId('runScore');
    if (!el) {
      el = document.createElement('span');
      el.id = 'runScore';
      el.className = 'q-runscore';
      const head = document.querySelector('#questionView .q-card-head');
      if (head) head.appendChild(el);
    }
    if (!el) return;
    if (state.mode !== 'practice' || !state.list.length) { el.hidden = true; el.textContent = ''; return; }
    const answered = state.list.filter((q) => state.answers[q.id] !== undefined).length;
    const correct = state.list.filter((q) => answerIsRight(q, state.answers[q.id])).length;
    const pct = answered ? Math.round(correct / answered * 100) : 0;
    el.hidden = false;
    // Two parts, so a phone can stack them: the lecture on one line, the score
    // under it, instead of a single string that wraps in the middle.
    el.textContent = '';
    const topicText = state.topicLabel || '';
    if (topicText) {
      const t = document.createElement('span');
      t.className = 'rs-topic';
      t.textContent = topicText;
      el.appendChild(t);
    }
    const sc = document.createElement('span');
    sc.className = 'rs-score';
    sc.textContent = answered
      ? `${correct} of ${answered} right \u00b7 ${pct}%`
      : 'no answer yet';
    el.appendChild(sc);
    el.setAttribute('aria-label', answered
      ? `${correct} of ${answered} answered correctly, ${pct} percent`
      : 'No answer given yet in this set');
  };

  const renderQuestion = () => {
  // ---- bookmark: one tap, kept with the rest of the progress, and the
  // Bookmarked filter at the start of a set reads it ----
  // Built once: renderQuestion runs on every answer and every move, so creating the
  // button inside it stacked a new Bookmark pill in the card head each time.
  const bookmarkButton = (() => {
    const head = document.querySelector('#questionView .q-card-head');
    const existing = head && head.querySelector('.q-bookmark');
    if (existing) return existing;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'q-bookmark';
    button.id = 'questionBookmark';
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h12v16l-6-4.2L6 20z"></path></svg><span class="q-bookmark-text">Bookmark</span>';
    if (head) head.appendChild(button);
    return button;
  })();
  const paintBookmark = (q) => {
    const on = !!(q && store.bookmarks[q.id]);
    bookmarkButton.setAttribute('aria-pressed', String(on));
    const text = bookmarkButton.querySelector('.q-bookmark-text');
    if (text) text.textContent = on ? 'Bookmarked' : 'Bookmark';
    bookmarkButton.title = on ? 'Remove bookmark' : 'Bookmark this question';
  };
  if (!bookmarkButton.dataset.wired) {
    bookmarkButton.dataset.wired = '1';
    bookmarkButton.addEventListener('click', () => {
      const q = state.list[state.index];
      if (!q) return;
      if (store.bookmarks[q.id]) delete store.bookmarks[q.id];
      else store.bookmarks[q.id] = new Date().toISOString();
      save();
      paintBookmark(q);
      if (typeof paintStatusCounts === 'function') paintStatusCounts();
    });
  }

    const q = state.list[state.index]; if (!q) return;
    /* the report button follows the card: it is told which question is on screen,
       so a report can name the exact card it came from */
    if (window.NXReport) {
      try {
        window.NXReport.bind({
          bank: bankName(),
          chapter: String(q.subject || q.chapter || ''),
          paper: String(chosenSource() || q.source || ''),
          num: String(displayNum(q, state.index)),
          qid: q.id,
          stem: String(q.stem || ''),
          page: location.pathname
        });
      } catch (e) { /* a report button must never break the card */ }
    }
    state.selected = Object.prototype.hasOwnProperty.call(state.answers, q.id) ? state.answers[q.id] : null;
    byId('questionCounter').textContent = `${state.index + 1} / ${state.list.length}`;
    if (store.lastSet) saveLastSet();
    // The card header carries the question's place in the current selection, then the paper.
    // The bank's own id is for the engine, never for the page.
    byId('questionNum').textContent = String(displayNum(q, state.index));
    /* a question this student already got wrong says so on its own card, in
       practice, in an exam and on the review screen */
    let missedEl = document.getElementById('questionMissed');
    if (!missedEl) {
      missedEl = document.createElement('span');
      missedEl.id = 'questionMissed';
      missedEl.className = 'q-missed';
      missedEl.textContent = 'غلطت فيها';
      missedEl.title = 'You answered this question wrong before';
      const num = byId('questionNum');
      if (num && num.parentNode) num.parentNode.insertBefore(missedEl, num.nextSibling);
    }
    const priorAnswer = store.answered[q.id];
    missedEl.hidden = !(priorAnswer && priorAnswer.correct === false);
    /* the block name no longer repeats here: the source line above the stem says it once */
    byId('questionMeta').textContent = '';
    byId('questionMeta').hidden = true;
    /* whose question this is: the doctor's name, or that the set is compiled.
       A question the book printed in more than one paper is named by the paper the
       student picked, with that paper's own number, so the line never sends him to
       a paper he is not reading. */
    const herePaper = chosenSource();
    const pad2 = (n) => String(n).padStart(2, '0');
    const hereNum = (herePaper && q.numbers && q.numbers[herePaper]) ? +q.numbers[herePaper] : 0;
    const subjectLine = q.subject ? withMaterial(q.subject) : '';
    const fallback = String(q.sourceLabel || q.source || '');
    const fallbackNamed = (q.subject && materialOf(q.subject) && fallback.endsWith(' · ' + q.subject))
      ? fallback.slice(0, fallback.length - String(q.subject).length) + subjectLine
      : fallback;
    const sourceLine = hereNum
      ? herePaper + ' Q' + pad2(hereNum) + (subjectLine ? ' · ' + subjectLine : '')
      : fallbackNamed;
    let sourceEl = document.getElementById('questionSource');
    if (!sourceEl) {
      sourceEl = document.createElement('p');
      sourceEl.id = 'questionSource';
      sourceEl.className = 'q-source';
      const title = byId('questionText');
      if (title && title.parentNode) title.parentNode.insertBefore(sourceEl, title);
    }
    /* a reason opened on the previous question must not follow the student here */
    const staleWhy = sourceEl.parentNode && sourceEl.parentNode.querySelector('.q-why');
    if (staleWhy) staleWhy.remove();
    if (sourceLine) {
      sourceEl.textContent = 'Source: ' + sourceLine;
      /* a question that also sits in a past paper carries one small mark, not a filter */
      if (q.important) {
        const mark = document.createElement('span');
        mark.className = 'q-important';
        mark.textContent = 'Important';
        mark.title = 'This question also appears in a past paper';
        sourceEl.appendChild(document.createTextNode(' '));
        sourceEl.appendChild(mark);
      }
      /* a badge the bank names itself, e.g. Past exam */
      if (q.badge) {
        const badgeEl = document.createElement('span');
        badgeEl.className = 'q-important';
        badgeEl.textContent = String(q.badge);
        if (q.badgeTitle) badgeEl.title = String(q.badgeTitle);
        sourceEl.appendChild(document.createTextNode(' '));
        sourceEl.appendChild(badgeEl);
      }
      /* a question the book printed in more than one paper says where else it sits,
         so a card read under one paper still shows that the book printed it twice */
      if (Array.isArray(q.papers) && q.papers.length > 1) {
        /* the paper being read right now, so the note names the other printings only */
        const here = herePaper || q.source;
        const others = q.papers
          .filter((paper) => paper !== here)
          .map((paper) => (q.numbers && q.numbers[paper] ? paper + ' Q' + pad2(q.numbers[paper]) : paper));
        if (others.length) {
          const alsoEl = document.createElement('span');
          alsoEl.className = 'q-important';
          alsoEl.textContent = 'Also printed in ' + others.join(', ');
          sourceEl.appendChild(document.createTextNode(' '));
          sourceEl.appendChild(alsoEl);
        }
      }
      /* the number with its band word: the share of students who answer this correctly,
         fixed by the question's band, and tappable because a phone cannot hover */
      if (q.difficulty && typeof q.difficulty.pct === 'number') {
        const d = q.difficulty;
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'q-diff q-diff--tap' + (d.pct < 50 ? ' q-diff--hard' : (d.pct >= 80 ? ' q-diff--easy' : ''));
        const bandWord = String(d.band || (d.pct >= 80 ? 'easy' : d.pct >= 50 ? 'medium' : 'hard'));
        chip.textContent = d.pct + '% \u00b7 ' + bandWord;
        chip.title = 'The share of students expected to answer this correctly.';
        chip.setAttribute('aria-expanded', 'false');
        const why = String(q.difficultyWhy || '').trim();
        const whyBox = document.createElement('p');
        whyBox.className = 'q-why';
        whyBox.hidden = true;
        whyBox.textContent = 'Why ' + d.pct + '%: ' + why + (/[.!?]$/.test(why) ? '' : '.');
        chip.addEventListener('click', () => {
          const open = whyBox.hidden;
          whyBox.hidden = !open;
          chip.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
        sourceEl.appendChild(document.createTextNode(' '));
        sourceEl.appendChild(chip);
        if (why && sourceEl.parentNode) sourceEl.parentNode.insertBefore(whyBox, sourceEl.nextSibling);
      }
      sourceEl.hidden = false;
    } else {
      sourceEl.hidden = true;
    }
    /* the bank text sometimes carries a space before its punctuation, which
       prints as "most easily ?" on the card: tidy it here, never in the data */
    nxKeyPartsCss();
    paintStem(q, state.mode === 'practice' && state.selected !== null);
    paintQuestionFigure(q);
    const flagged = isFlagged(q);
    const flagEl = byId('questionFlag');
    if (flagEl) {
      flagEl.hidden = !flagged;
      if (flagged) flagEl.innerHTML = '<span class="q-flag-dot" aria-hidden="true"></span>Needs review';
    }
    /* a marked question stays open and works; the student is told why it is marked */
    let noteEl = document.getElementById('questionReviewNote');
    if (!noteEl) {
      noteEl = document.createElement('p');
      noteEl.id = 'questionReviewNote';
      noteEl.className = 'q-review-note';
      const title = byId('questionText');
      if (title && title.parentNode) title.parentNode.insertBefore(noteEl, title);
    }
    const flagText = String(q.flag || '').trim();
    const flagSentence = flagText ? (/[.!?]$/.test(flagText) ? flagText : flagText + '.') : '';
    noteEl.textContent = flagged
      ? (flagText
        ? 'Still being checked: ' + flagSentence.replace(/^./, (c) => c.toLowerCase())
        : 'Still being checked: the key or the wording of this question.')
      : '';
    noteEl.hidden = !flagged;
    paintBookmark(q);
    if (cardPanel) cardPanel.classList.toggle('is-flagged', flagged);
    byId('progressFill').style.width = `${((state.index + 1) / state.list.length) * 100}%`;
    byId('previousQuestion').disabled = state.index === 0;
    byId('nextQuestion').textContent = state.index === state.list.length - 1 ? (state.mode === 'exam' ? 'Review answers →' : 'Finish practice →') : 'Next →';
    byId('modeNote').textContent = state.mode === 'exam' ? 'Exam mode · explanations are hidden until the exam ends.' : 'Practice mode · choose an answer to see immediate feedback.';
    const multi = isMulti(q);
    const chosen = multi ? ((state.pending && state.pending[q.id]) ? state.pending[q.id].slice() : []) : null;
    const answeredMulti = multi && state.selected !== null;
    let multiNote = document.getElementById('multiNote');
    if (!multiNote) {
      multiNote = document.createElement('p');
      multiNote.id = 'multiNote';
      multiNote.className = 'q-multi-note';
      const title = byId('questionText');
      if (title && title.parentNode) title.parentNode.insertBefore(multiNote, title);
    }
    multiNote.textContent = 'Choose every correct option';
    multiNote.hidden = !multi;
    const options = byId('options'); options.replaceChildren();
    options.classList.add('has-strike');
    const oldCheck = document.getElementById('checkMulti');
    if (oldCheck) oldCheck.remove();
    const struck = strikeList(q.id);
    q.options.forEach((option) => {
      const row = document.createElement('div'); row.className = 'opt-row';
      const button = document.createElement('button'); button.type = 'button'; button.className = 'option'; button.dataset.label = option.label;
      const label = document.createElement('span'); label.className = 'option-key'; label.textContent = option.label;
      const text = document.createElement('span'); text.className = 'option-text';
      text.textContent = isBareLetter(option.text) ? String(option.text).trim().replace(/[.)]$/, '') : option.text;
      button.append(label, text);
      if (multi) {
        button.classList.add('option--multi');
        button.setAttribute('role', 'checkbox');
        button.setAttribute('aria-checked', chosen.indexOf(option.label) !== -1 ? 'true' : 'false');
        if (chosen.indexOf(option.label) !== -1) button.classList.add('selected');
      } else if (state.selected === option.label) button.classList.add('selected');
      if (multi && state.mode === 'practice' && answeredMulti) {
        button.disabled = true;
        if (keyLabels(q).indexOf(option.label) !== -1) {
          button.classList.add('correct');
          const tag = document.createElement('span'); tag.className = 'option-tag'; tag.textContent = 'Answer'; button.append(tag);
        } else if (chosen.indexOf(option.label) !== -1) button.classList.add('wrong');
      } else if (!multi && state.mode === 'practice' && state.selected !== null) {
        button.disabled = true;
        if (option.label === q.correctLabel) {
          button.classList.add('correct');
          const tag = document.createElement('span'); tag.className = 'option-tag'; tag.textContent = 'Answer'; button.append(tag);
        }
        if (option.label === state.selected && state.selected !== q.correctLabel) button.classList.add('wrong');
      }
      button.addEventListener('click', () => selectAnswer(option.label));
      const struckNow = struck.indexOf(option.label) !== -1;
      if (struckNow) row.classList.add('is-struck');
      row.append(button, strikeButton(q, option.label, row, struckNow));
      options.appendChild(row);
    });
    if (multi && state.mode === 'practice' && !answeredMulti) {
      const check = document.createElement('button');
      check.id = 'checkMulti'; check.type = 'button'; check.className = 'button check-multi';
      check.textContent = 'Check answer';
      check.disabled = chosen.length === 0;
      check.addEventListener('click', () => selectMulti());
      options.insertAdjacentElement('afterend', check);
    }
    paintExplain(q);
    byId('feedback').hidden = true;
    if (state.mode === 'practice' && state.selected !== null) showFeedback(q, answerIsRight(q, state.selected));
    // practice only: an exam shows nothing until it is submitted, so the split
    // cannot hint at the right answer while the paper is still open
    if (cohort()) cohort().paint(byId('options'), q.id, q.options.map((option) => option.label), state.mode === 'practice' && state.selected !== null);
    byId('submitExam').hidden = state.mode !== 'exam';
    byId('timer').hidden = state.mode !== 'exam';
    paintIndex();
    paintRunScore();
  };
  const selectMulti = () => {
    const q = state.list[state.index]; if (!q) return;
    const sel = (state.pending && state.pending[q.id]) ? state.pending[q.id].slice() : [];
    if (!sel.length) return;
    state.answers[q.id] = sel;
    state.selected = sel;
    if (state.pending) delete state.pending[q.id];
    if (cohort()) cohort().record(q.id, sel.join(','));
    recordAnswer(q, sel);
    renderQuestion();
  };
  const selectAnswer = (label) => {
    const q = state.list[state.index]; if (!q) return;
    if (isMulti(q)) {
      if (!state.pending) state.pending = {};
      const cur = (state.pending[q.id] || []).slice();
      const at = cur.indexOf(label);
      if (at === -1) cur.push(label); else cur.splice(at, 1);
      cur.sort();
      state.pending[q.id] = cur;
      renderQuestion();
      return;
    }
    state.selected = label; state.answers[q.id] = label;
    if (cohort()) cohort().record(q.id, label);
    if (state.mode === 'practice') { recordAnswer(q, label); renderQuestion(); }
    else { renderQuestion(); }
  };
  // ---- the set in progress: remembered so a student can come back to it ----
  const saveLastSet = () => {
    if (!state.list.length) return;
    store.lastSet = {
      path: location.pathname,
      mode: state.mode,
      ids: state.list.map((q) => q.id),
      index: state.index,
      /* an exam keeps its clock: coming back to it must give the same questions
         and the time that is left, not a fresh sitting */
      endsAt: state.mode === 'exam' ? state.endsAt : null,
      attempt: state.mode === 'exam' ? state.attempt : null,
      startedAt: state.mode === 'exam' ? state.startedAt : null,
      at: new Date().toISOString()
    };
    save();
  };
  const clearLastSet = () => { if (store.lastSet) { delete store.lastSet; save(); } };
  const resumeRow = document.createElement('div');
  resumeRow.className = 'resume-row';
  resumeRow.hidden = true;
  resumeRow.innerHTML = '<p class="resume-text"><b>Continue where you left off</b><span class="resume-count" id="resumeCount"></span></p>' +
    '<button class="button" type="button" id="resumeSet">Continue <span aria-hidden="true">&rarr;</span></button>';
  const setupPane = byId('setupPane');
  if (setupPane) setupPane.insertBefore(resumeRow, setupPane.firstChild);
  const paintResume = () => {
    const last = store.lastSet;
    if (!last || last.path !== location.pathname || !Array.isArray(last.ids) || !last.ids.length) { resumeRow.hidden = true; return; }
    const answered = last.ids.filter((id) => store.answered[id]).length;
    if (answered >= last.ids.length) { resumeRow.hidden = true; return; }
    const count = byId('resumeCount');
    if (count) {
      const left = last.mode === 'exam' && last.endsAt ? Math.max(0, Math.round((Number(last.endsAt) - Date.now()) / 60000)) : null;
      count.textContent = `${answered} of ${last.ids.length} answered in this set` + (left === null ? '' : ` \u00b7 ${left} min left`);
    }
    resumeRow.hidden = false;
  };
  const resumeSet = () => {
    const last = store.lastSet;
    if (!last || !Array.isArray(last.ids)) return;
    const byQuestion = {};
    pool.forEach((q) => { byQuestion[q.id] = q; });
    const list = last.ids.map((id) => byQuestion[id]).filter(Boolean);
    if (!list.length) { clearLastSet(); resumeRow.hidden = true; return; }
    state.mode = last.mode === 'exam' ? 'exam' : 'practice';
    state.list = list;
    state.index = Math.min(Math.max(0, Number(last.index) || 0), list.length - 1);
    state.answers = {};
    list.forEach((q) => { const entry = store.answered[q.id]; if (entry && entry.selected !== undefined) state.answers[q.id] = entry.selected; });
    state.reviewed = false;
    buildIndex();
    openQuestionView();
    renderQuestion();
    if (state.mode === 'exam') {
      state.attempt = last.attempt || state.attempt;
      state.startedAt = last.startedAt || new Date().toISOString();
      state.endsAt = Number(last.endsAt) || (Date.now() + 20 * 60 * 1000);
      document.body.classList.add('exam-focus');
      clearInterval(state.timerId);
      updateTimer();
      if (state.endsAt <= Date.now()) { finishExam(true); return; }
      state.timerId = setInterval(updateTimer, 1000);
    }
  };
  /* once a set is open, practice or exam, the page belongs to it: the header,
     the site nav, the block selector and the footer step out of the way. The
     class comes off in exitQuiz and backToSetup. */
  /* A question, once open, is the first thing on the page. The hero already steps
     aside in exam-focus, but the source catalogue did not: SOURCE 01, 02, 03 and
     their chapter tiles stayed above the card, so a phone had to scroll past all
     of it before reaching the question. Everything that holds the catalogue is
     marked once, and the mark only bites while a question is open, so exiting
     puts the page back exactly as it was. */
  function nxCatalogue() {
    if (!document.getElementById('nx-cat-css')) {
      const st = document.createElement('style');
      st.id = 'nx-cat-css';
      st.textContent = 'body.exam-focus .nx-cat{display:none!important}';
      document.head.appendChild(st);
    }
    document.querySelectorAll('.bank-list, .bank-block, .theory-index, .qkinds').forEach((el) => {
      if (el.closest('.quiz-panel')) return;
      /* the highest wrapper that still holds only the catalogue, never the quiz
         panel itself, so a section heading above the sources goes with them */
      let top = el;
      while (top.parentElement && top.parentElement !== document.body
             && !top.parentElement.querySelector('.quiz-panel')) {
        top = top.parentElement;
      }
      top.classList.add('nx-cat');
    });
  }
  const openQuestionView = () => {
    byId('setupPane').hidden = true; byId('resultsView').hidden = true; byId('questionView').hidden = false;
    document.body.classList.add('exam-focus');
    nxCatalogue();
    try { window.scrollTo(0, 0); } catch (e) { /* a browser that refuses the scroll keeps the card below */ }
    dockAiPill();
  };
  /* The order a set is worked through: the topic in the order the subject is
     studied, then the lecture the question actually came from, by its number.
     A question with no lecture of its own stays at the end of its topic. */
  const lectureOf = (q) => {
    const n = Number(q && q.lectureNo);
    return Number.isFinite(n) && n > 0 ? n : Infinity;
  };
  /* A topic that names its own lecture number ("Lecture 4", "2 First week") is a
     lecture: those lead in numeric order. Otherwise the topic follows the course
     order the subject is studied in, and a topic the list does not know comes last. */
  const topicRank = (t) => {
    const m = String(t || '').match(/^\s*(?:lecture\s*)?(\d+)(?!\d)/i);
    if (m) return Number(m[1]);
    return 1000 + rankOf(t);
  };
  const inBlockOrder = (list) => list.slice().sort((a, b) => {
    const ta = String(subjectOf(a) || ''), tb = String(subjectOf(b) || '');
    if (ta !== tb) {
      const ra = topicRank(ta), rb = topicRank(tb);
      if (ra !== rb) return ra - rb;
    }
    const la = lectureOf(a), lb = lectureOf(b);
    if (la !== lb) return la - lb;
    return 0;
  });

  const startPractice = () => {
    const list = filtered(byId('practiceSubject').value, byId('practiceSource').value);
    if (!list.length) return;
    const src = byId('practiceSource').value;
    const byPaper = (items) => (src && src !== 'all' && items.every((x) => x.numbers && x.numbers[src]))
      ? items.slice().sort((a, b) => a.numbers[src] - b.numbers[src]) : items;
    state.mode = 'practice'; state.list = window.QUIZ_BANK_ORDER === true ? byPaper(list.slice()) : (window.QUIZ_ORDERED === true ? inBlockOrder(list) : fisherYates(list));
    if (WARMUP) state.list = state.list.slice(0, 5);
    state.index = 0; state.answers = {}; state.reviewed = false;
    const chosen = byId('practiceSubject');
    state.topicLabel = chosen && chosen.value !== 'all' ? chosen.value : (scopeLabel && !chosen ? scopeLabel : '');
    saveLastSet(); resumeRow.hidden = true;
    buildIndex(); openQuestionView(); renderQuestion();
  };
  byId('startPractice').addEventListener('click', startPractice);
  byId('resumeSet').addEventListener('click', resumeSet);
  paintResume();

  const updateTimer = () => {
    const remaining = Math.max(0, Math.ceil((state.endsAt - Date.now()) / 1000));
    byId('timer').textContent = `${String(Math.floor(remaining / 60)).padStart(2,'0')}:${String(remaining % 60).padStart(2,'0')}`;
    if (remaining <= 0) finishExam(true);
  };
  /* ---- exam simulation with the bank's own subject mix ---- */
  const realDist = () => { const cb = byId('examRealDist'); return !!(cb && cb.checked); };
  const sampleBySubject = (pool, requested) => {
    if (!realDist() || requested >= pool.length) return fisherYates(pool).slice(0, requested);
    const groups = new Map();
    pool.forEach((q) => {
      const s = String(groupOf(q) || 'Other');
      if (!groups.has(s)) groups.set(s, []);
      groups.get(s).push(q);
    });
    const total = pool.length;
    const alloc = [];
    groups.forEach((qs, s) => {
      const exact = requested * qs.length / total;
      alloc.push({ s, qs, n: Math.floor(exact), frac: exact - Math.floor(exact) });
    });
    let left = requested - alloc.reduce((a, x) => a + x.n, 0);
    alloc.sort((a, b) => b.frac - a.frac);
    for (let i = 0; left > 0 && i < alloc.length * 3; i += 1) {
      const a = alloc[i % alloc.length];
      if (a.n < a.qs.length) { a.n += 1; left -= 1; }
    }
    let out = [];
    alloc.forEach((a) => { out = out.concat(fisherYates(a.qs).slice(0, Math.min(a.n, a.qs.length))); });
    return fisherYates(out).slice(0, requested);
  };
  const paintExamSubjects = () => {
    const summary = byId('examSummary');
    if (!summary || !summary.parentNode) return;
    let box = byId('examSubjects');
    if (!box) {
      box = document.createElement('div');
      box.id = 'examSubjects';
      box.className = 'exam-subjects';
      summary.parentNode.insertBefore(box, summary.nextSibling);
    }
    const rows = new Map();
    state.list.forEach((q) => {
      const s = String(groupOf(q) || 'Other');
      if (!rows.has(s)) rows.set(s, { n: 0, a: 0, c: 0 });
      const r = rows.get(s);
      r.n += 1;
      const given = state.answers[q.id];
      if (given !== undefined) { r.a += 1; if (answerIsRight(q, given)) r.c += 1; }
    });
    const list = [];
    rows.forEach((r, s) => { list.push({ s, r, pct: r.a ? Math.round(r.c / r.a * 100) : 0 }); });
    list.sort((x, y) => x.pct - y.pct || y.r.n - x.r.n);
    if (!list.length) { box.innerHTML = ''; return; }
    const worst = list[0];
    box.innerHTML = '<h3 class="exam-subjects-title">By subject</h3>'
      + '<ul class="exam-subjects-list">'
      + list.map((x) => '<li><span class="es-name">' + escapeHtml(x.s) + '</span>'
        + '<span class="es-bar"><span style="width:' + Math.max(2, x.pct) + '%"></span></span>'
        + '<span class="es-num">' + x.r.c + '/' + x.r.n + ' \u00b7 ' + x.pct + '%</span></li>').join('')
      + '</ul>'
      + '<p class="exam-subjects-note">Weakest here: <strong>' + escapeHtml(worst.s) + '</strong> at ' + worst.pct + '%. '
      + 'Drill those first.</p>';
  };

  const startExam = () => {
    const list = examPool();
    if (!list.length) return;
    const lengthValue = byId('examLength').value;
    const requested = lengthValue === 'all' ? list.length : Math.min(Number(lengthValue), list.length);
    state.mode = 'exam'; state.list = sampleBySubject(list, requested); state.index = 0; state.answers = {}; state.reviewed = false;
    /* one exam attempt, one id: a reload, a back button or a double submit can
       never write a second result for this sitting */
    state.attempt = (window.crypto && window.crypto.randomUUID) ? window.crypto.randomUUID()
      : String(Date.now()) + '-' + Math.random().toString(36).slice(2, 10);
    state.startedAt = new Date().toISOString();
    state.savedAttempt = '';
    /* the exam takes the page: nothing above or below it that a stray scroll could hit */
    document.body.classList.add('exam-focus');
    saveLastSet(); resumeRow.hidden = true;
    state.endsAt = Date.now() + Number(byId('examMinutes').value) * 60 * 1000;
    buildIndex(); openQuestionView(); renderQuestion(); clearInterval(state.timerId); updateTimer(); state.timerId = setInterval(updateTimer, 1000);
  };
  byId('startExam').addEventListener('click', startExam);

  const renderReview = (heading, onlyMissed = false) => {
    const review = byId('reviewList');
    const items = onlyMissed
      ? state.list.filter((q) => state.answers[q.id] === undefined || !answerIsRight(q, state.answers[q.id]))
      : state.list;
    // every question comes back after submitting, not just the missed ones: the
    // correct answer and the split per option are what the exam was withholding
    const reviewItem = (q, i) => {
      const ex = q.explanation;
      const mine = state.answers[q.id];
      const answeredThis = mine !== undefined;
      const optionRows = q.options.map((option) => {
        const isCorrect = keyLabels(q).indexOf(option.label) !== -1;
        const isMine = answeredThis && option.label === mine;
        const cls = ['option'];
        if (isCorrect) cls.push('correct');
        else if (isMine) cls.push('wrong');
        return `<div class="opt-row"><div class="${cls.join(' ')}" data-label="${escapeHtml(option.label)}"><span class="option-key">${escapeHtml(option.label)}</span><span class="option-text">${escapeHtml(isBareLetter(option.text) ? String(option.text).trim().replace(/[.)]$/, '') : option.text)}</span>${isMine ? '<span class="option-tag option-tag--mine">Your answer</span>' : ''}${isCorrect && !isMine ? '<span class="option-tag">Answer</span>' : ''}</div></div>`;
      }).join('');
      const reviewSrc = figureSrc(q);
      const reviewFigure = reviewSrc
        ? `<img class="review-figure" src="${escapeHtml(reviewSrc)}" alt="${escapeHtml(figureAlt(q))}" loading="lazy">`
        : '';
      return `<article class="review-item"><div class="badges"><span class="badge">${i + 1}</span><span class="badge gold">${escapeHtml(q.source)}</span><span class="badge">${escapeHtml(q.subject)}</span>${isFlagged(q) ? '<span class="badge badge--flag">Needs review</span>' : ''}</div><h3>${nxKeyParts(q) || escapeHtml(q.stem)}</h3>${reviewFigure}<p class="review-answer"><strong>Your answer:</strong> ${escapeHtml(answerText(q, mine))}</p><p class="review-answer"><strong>Correct answer:</strong> ${escapeHtml(correctText(q))}</p><div class="review-options" data-i="${i}" data-labels="${escapeHtml(q.options.map((o) => o.label).join(','))}">${optionRows}</div>${ex ? `<p class="review-answer"><strong>Explanation:</strong> ${escapeHtml(whyRight(ex).join(' '))}</p><p class="review-answer"><strong>Key point:</strong> ${escapeHtml(keyPointsOf(ex).join(' · '))}</p>` : '<p class="not-validated">A source-validated explanation is not available for this question yet.</p>'}</article>`;
    };
    review.innerHTML = `<h3>${escapeHtml(heading)}</h3>${items.map(reviewItem).join('')}`;
    if (onlyMissed && items.length < state.list.length) {
      const all = document.createElement('button');
      all.type = 'button';
      all.className = 'button button--ghost';
      all.style.marginTop = '14px';
      all.textContent = `Show all ${state.list.length} questions`;
      all.addEventListener('click', () => renderReview('Every question in this exam', false));
      review.appendChild(all);
    }
    if (cohort()) {
      review.querySelectorAll('.review-options').forEach((box) => {
        const labels = (box.dataset.labels || '').split(',').filter(Boolean);
        const item = items[Number(box.dataset.i)];
        cohort().paint(box, item ? item.id : '', labels, true);
      });
    }
  };

  /* Which bank this page is: the storage key every quiz page already sets. */
  const bankName = () => {
    const key = String(STORAGE_KEY || '').toLowerCase();
    if (key.indexOf('id1') >= 0) return 'ID1';
    if (key.indexOf('cns') >= 0) return 'CNS';
    if (key.indexOf('concept2') >= 0) return 'Concept 2';
    if (key.indexOf('foundation') >= 0) return 'Foundation';
    if (key.indexOf('tropical') >= 0) return 'Tropical';
    return 'General';
  };

  /* The exam result goes to the account, once. The numbers written are the ones
     on the screen: score, out of, correct, answered, percentage, when it started,
     when it finished and how long it took. If the account is not configured or
     the device has no session, nothing is written and the exam carries on as it
     always did. */
  const saveExamResult = (result) => {
    if (!result || !result.attempt || state.savedAttempt === result.attempt) return;
    state.savedAttempt = result.attempt;
    const send = () => {
      const cfg = window.NX_SUPABASE || {};
      if (!cfg.url || !cfg.anonKey) return;
      let token = '';
      try {
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i);
          if (!k || k.indexOf('sb-') !== 0 || k.indexOf('-auth-token') < 0) continue;
          const v = JSON.parse(localStorage.getItem(k) || 'null');
          if (v && v.access_token) { token = v.access_token; break; }
          if (v && v.currentSession && v.currentSession.access_token) { token = v.currentSession.access_token; break; }
        }
      } catch (err) { return; }
      if (!token) return;
      let who = '';
      try {
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i);
          if (!k || k.indexOf('sb-') !== 0 || k.indexOf('-auth-token') < 0) continue;
          const v = JSON.parse(localStorage.getItem(k) || 'null');
          if (v && v.user && v.user.id) { who = v.user.id; break; }
        }
      } catch (err) { who = ''; }
      if (!who) return;
      fetch(cfg.url + '/rest/v1/exams', {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
          Prefer: 'resolution=ignore-duplicates,return=minimal'
        },
        body: JSON.stringify([{
          user_id: who,
          attempt: result.attempt,
          bank: bankName(),
          score: result.correct,
          out_of: result.total,
          correct: result.correct,
          answered: result.answered,
          percent: result.percent,
          started_at: result.startedAt,
          finished_at: result.finishedAt,
          duration_seconds: result.duration
        }])
      }).catch(() => { /* the exam is already on screen; the row can wait for the next one */ });
    };
    if (window.NX_SUPABASE) { send(); return; }
    const tag = document.createElement('script');
    tag.src = '/assets/supabase-config.js';
    tag.onload = send;
    document.head.appendChild(tag);
  };

  const finishExam = (timedOut = false) => {
    if (state.mode !== 'exam' || state.reviewed) return;
    state.reviewed = true; clearInterval(state.timerId);
    state.list.forEach((q) => { if (state.answers[q.id] !== undefined) recordAnswer(q, state.answers[q.id]); });
    const answered = state.list.filter((q) => state.answers[q.id] !== undefined).length;
    const correct = state.list.filter((q) => answerIsRight(q, state.answers[q.id])).length;
    const wrong = state.list.filter((q) => state.answers[q.id] !== undefined && !answerIsRight(q, state.answers[q.id]));
    const score = state.list.length ? Math.round(correct / state.list.length * 100) : 0;
    byId('questionView').hidden = true; byId('setupPane').hidden = true; byId('resultsView').hidden = false;
    undockAiPill();
    if (cardPanel) cardPanel.classList.remove('is-flagged');
    const examEyebrow = byId('resultsView') ? byId('resultsView').querySelector('.eyebrow') : null;
    if (examEyebrow) examEyebrow.textContent = 'EXAM COMPLETE';
    const examRetry = byId('retryExam');
    if (examRetry) examRetry.textContent = 'Try another exam';
    byId('resultTitle').textContent = `${score}% · ${correct} of ${state.list.length} correct`;
    byId('resultMessage').textContent = `${timedOut ? 'Time is up. ' : ''}${answered} answered, ${state.list.length - answered} unanswered. Review your missed questions below. Answers and score were saved on this device.`;
    byId('examSummary').innerHTML = `<div class="quiz-stat"><strong>${correct}/${state.list.length}</strong><span>Correct</span></div><div class="quiz-stat"><strong>${wrong.length}</strong><span>Wrong answered</span></div><div class="quiz-stat"><strong>${answered}</strong><span>Answered</span></div>`;
    paintExamSubjects();
    renderReview(wrong.length + (state.list.length - answered) ? 'Questions you missed' : 'Nothing missed', true);
    store.exams.unshift({ at: new Date().toISOString(), total: state.list.length, answered, correct, score, wrong: wrong.map((q) => q.id) });
    const finishedAt = new Date().toISOString();
    saveExamResult({
      attempt: state.attempt || '',
      total: state.list.length,
      answered: answered,
      correct: correct,
      percent: score,
      startedAt: state.startedAt || null,
      finishedAt: finishedAt,
      duration: state.startedAt ? Math.max(0, Math.round((Date.parse(finishedAt) - Date.parse(state.startedAt)) / 1000)) : null
    });
    clearLastSet();
    store.exams = store.exams.slice(0, 20); save(); byId('resultsView').scrollIntoView({ behavior:'smooth', block:'start' });
  };
  // Practice ends with a result of its own: the percentage counts the questions
  // actually answered, which is how he wants a topic to read.
  const finishPractice = () => {
    if (state.mode !== 'practice' || state.reviewed) return;
    state.reviewed = true;
    const answered = state.list.filter((q) => state.answers[q.id] !== undefined).length;
    const correct = state.list.filter((q) => answerIsRight(q, state.answers[q.id])).length;
    const wrong = state.list.filter((q) => state.answers[q.id] !== undefined && !answerIsRight(q, state.answers[q.id]));
    const score = answered ? Math.round(correct / answered * 100) : 0;
    const topic = state.topicLabel ? state.topicLabel + ' ' : '';
    byId('questionView').hidden = true; byId('setupPane').hidden = true; byId('resultsView').hidden = false;
    undockAiPill();
    if (cardPanel) cardPanel.classList.remove('is-flagged');
    const eyebrow = byId('resultsView') ? byId('resultsView').querySelector('.eyebrow') : null;
    if (eyebrow) eyebrow.textContent = 'PRACTICE COMPLETE';
    const retry = byId('retryExam');
    if (retry) retry.textContent = 'Practise again';
    byId('resultTitle').textContent = answered
      ? `${topic}${score}% \u00b7 ${correct} of ${answered} correct`
      : `${topic}no answers yet`;
    byId('resultMessage').textContent = answered
      ? `${correct} right, ${wrong.length} wrong, out of ${answered} answered. ${state.list.length - answered} of ${state.list.length} left unanswered. The percentage counts what you answered. Your progress is saved on this device.`
      : `None of the ${state.list.length} questions in this set was answered.`;
    byId('examSummary').innerHTML = `<div class="quiz-stat"><strong>${score}%</strong><span>Score</span></div><div class="quiz-stat"><strong>${correct}/${answered}</strong><span>Correct of answered</span></div><div class="quiz-stat"><strong>${wrong.length}</strong><span>Wrong answered</span></div><div class="quiz-stat"><strong>${state.list.length - answered}</strong><span>Unanswered</span></div>`;
    renderReview('Every question in this set');
    clearLastSet();
    scrollCardIntoView(byId('resultsView'));
  };

  byId('submitExam').addEventListener('click', () => finishExam(false));
  byId('previousQuestion').addEventListener('click', () => { if (state.index > 0) { state.index -= 1; renderQuestion(); } });
  byId('nextQuestion').addEventListener('click', () => {
    if (state.index < state.list.length - 1) { state.index += 1; renderQuestion(); }
    else if (state.mode === 'exam') { finishExam(false); }
    else { finishPractice(); }
  });
  byId('exitQuiz').addEventListener('click', () => {
    /* Leaving an exam by the X is the same ending as submitting it: the student
       gets the score and the review of what he missed, never a silent reset to
       the setup pane with his mistakes unread. */
    if (state.mode === 'exam' && !state.reviewed) {
      if (Object.keys(state.answers).length) {
        const leave = window.confirm('Leave the exam? Your answers are submitted, and you see your score and the questions you missed.');
        if (!leave) return;
      }
      finishExam(false);
      return;
    }
    document.body.classList.remove('exam-focus');
    clearInterval(state.timerId); state.timerId = null;
    if (state.mode === 'exam') {
      Object.entries(state.answers).forEach(([id, selected]) => { const q = questions.find((item) => item.id === id); if (q) recordAnswer(q, selected); });
    }
    byId('questionView').hidden = true; byId('resultsView').hidden = true; byId('setupPane').hidden = false; undockAiPill();
  });
  byId('backToSetup').addEventListener('click', () => { document.body.classList.remove('exam-focus'); byId('resultsView').hidden = true; byId('setupPane').hidden = false; updateAvailability(); });
  byId('retryExam').addEventListener('click', () => {
    const again = state.mode === 'practice' ? 'practice' : 'exam';
    setMode(again);
    byId(again === 'practice' ? 'startPractice' : 'startExam').click();
  });
  /* a link from the assistant opens that question where it sits in the bank, rather
     than a copy of it: one question, in the same practice view */
  (function deepLink() {
    const m = /[?&]q=([^&]+)/.exec(location.search);
    if (!m) return;
    const id = decodeURIComponent(m[1]);
    /* the bank on this page, whichever page it is: the ID1 pages used to fall
       through here because only the Foundation bank was searched */
    const q = questions.find((x) => x.id === id);
    if (!q) return;
    state.mode = 'practice'; state.list = [q]; state.index = 0; state.answers = {}; state.reviewed = false;
    buildIndex(); openQuestionView(); renderQuestion();
  })();

  /* The two ways the progress page sends a student back to his mistakes:
     ?wrong=1 works the bank's wrong answers, ?ids=a,b,c works exactly the
     questions named (one exam's wrong answers). Both open straight into the
     questions, so a tap on "احل غلطاتي" lands on the first one. */
  (function missedLink() {
    const m = /[?&](wrong=1|ids=([^&]+))/.exec(location.search);
    if (!m) return;
    let list;
    if (m[2]) {
      const wanted = decodeURIComponent(m[2]).split(',').map((x) => x.trim()).filter(Boolean);
      const seen = {};
      list = [];
      wanted.forEach((id) => {
        const q = questions.find((x) => x.id === id);
        if (q && !seen[q.id]) { seen[q.id] = 1; list.push(q); }
      });
    } else {
      list = questions.filter((q) => { const e = store.answered[q.id]; return !!(e && e.correct === false); });
    }
    if (!list.length) {
      const note = byId('modeNote');
      if (note) { note.hidden = false; note.textContent = 'Nothing to work through here: no wrong answers are saved for this bank yet.'; }
      return;
    }
    state.mode = 'practice'; state.list = list; state.index = 0; state.answers = {}; state.reviewed = false;
    state.topicLabel = 'غلطاتك';
    buildIndex(); openQuestionView(); renderQuestion();
    /* the card, not the catalogue above it: a tap lands on the first question */
    const view = byId('questionView');
    if (view) view.scrollIntoView({ block: 'start' });
  })();

  /* A whole block or one lesson, linked from the question-set page and from a
     channel post: ?block=Block%205 opens every question of that block, ?set=<the
     lesson's subject> opens just that lesson, both straight into practice the
     way ?ids= does. Nothing else on the site uses these two names. */
  (function blockAndSetLink() {
    let params;
    try { params = new URLSearchParams(location.search); } catch (e) { return; }
    const block = params.get('block');
    const set = params.get('set');
    if (!block && !set) return;
    const want = (v) => String(v || '').trim().toLowerCase();
    /* a block card counts the block with its Mastery Mix, so the card must open both:
       "Block 1" also takes "Block 1 · Mastery Mix" */
    const inBlock = (q) => {
      const b = want(q.block);
      return b === want(block) || b.indexOf(want(block) + ' \u00b7 ') === 0;
    };
    const src = params.get('source');
    const inSrc = (q) => !src || want(q.source) === want(src);
    const list = questions.filter((q) => (block ? inBlock(q) : want(q.subject) === want(set))).filter(inSrc);
    if (!list.length) return;
    state.mode = 'practice'; state.list = list; state.index = 0; state.answers = {}; state.reviewed = false;
    buildIndex(); openQuestionView(); renderQuestion();
    const view = byId('questionView');
    if (view) view.scrollIntoView({ block: 'start' });
  })();

  const optOut = byId('cohortOptOut');
  /* the warm-up opens straight into the five questions */
  if (WARMUP) setTimeout(() => { try { startPractice(); } catch (_) { /* the setup stays usable */ } }, 350);
  if (optOut && cohort()) {
    optOut.checked = cohort().optedOut();
    optOut.addEventListener('change', () => { cohort().setOptOut(optOut.checked); });
  }
})();
