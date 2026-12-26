/* NEXAMED AI — turn an answer into an A4 file in the house design.
   Loaded only when someone asks for a file. Needs html2canvas + jsPDF. */
(function () {
  'use strict';
  if (window.NXDoc) return;

  var A4W = 794;   /* 210mm at 96dpi */
  var A4H = 1123;  /* 297mm at 96dpi */
  var PAD = 62;

  var CSS = [
    '.nx-doc-stage{position:fixed;left:-20000px;top:0;z-index:-1;pointer-events:none}',
    '.nx-sheet{position:relative;box-sizing:border-box;background:#fff;color:#12222b;overflow:hidden;' +
      'font-family:"Noto Sans Arabic","Manrope",-apple-system,"Segoe UI",sans-serif;font-size:15px;line-height:1.65}',
    '.nx-sheet *{box-sizing:border-box}',
    '.nx-sheet-head{display:flex;align-items:center;gap:10px;padding:0 62px;height:62px;' +
      'border-bottom:1px solid #e6dcc4}',
    '.nx-sheet-head img{width:22px;height:22px;display:block}',
    '.nx-sheet-head b{font-family:Manrope,-apple-system,sans-serif;font-weight:800;letter-spacing:.18em;' +
      'font-size:11px;color:#0b1a22}',
    '.nx-sheet-head span{margin-left:auto;font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#9a8a5f}',
    '.nx-sheet[dir="rtl"] .nx-sheet-head span{margin-left:0;margin-right:auto}',
    '.nx-sheet-body{padding:26px 62px 0;overflow:hidden}',
    '.nx-sheet-foot{position:absolute;left:0;right:0;bottom:0;height:46px;padding:0 62px;display:flex;' +
      'align-items:center;font-size:10px;letter-spacing:.1em;color:#9a8a5f;border-top:1px solid #efe7d6}',
    '.nx-sheet-foot i{font-style:normal;margin-left:auto}',
    '.nx-sheet[dir="rtl"] .nx-sheet-foot i{margin-left:0;margin-right:auto}',
    '.nx-doc-title{font-family:Manrope,"Noto Sans Arabic",sans-serif;font-weight:800;font-size:26px;line-height:1.25;' +
      'margin:0 0 6px;color:#0b1a22}',
    '.nx-doc-rule{width:64px;height:3px;background:#d4af37;margin:0 0 18px;border-radius:2px}',
    '.nx-sheet-body p{margin:0 0 9px}',
    '.nx-sheet-body h4{margin:16px 0 7px;font-size:16px;font-weight:800;color:#0b1a22}',
    '.nx-sheet-body h4:first-child{margin-top:0}',
    /* the bullet is drawn as content, not as a list marker: the raster step puts a
       native marker on the wrong side of an Arabic line */
    '.nx-sheet-body ul,.nx-sheet-body ol{margin:0 0 10px;padding:0;list-style:none}',
    '.nx-sheet-body li{position:relative;margin:0 0 5px}',
    '.nx-sheet-body p,.nx-sheet-body h4,.nx-sheet-body td,.nx-sheet-body th{unicode-bidi:plaintext}',
    '.nx-iso{unicode-bidi:isolate;direction:ltr}',
    '.nx-sheet[dir="rtl"] .nx-sheet-body ul,.nx-sheet[dir="rtl"] .nx-sheet-body ol,.nx-sheet[dir="rtl"] .nx-sheet-body li{direction:rtl!important;text-align:start}',
    '.nx-sheet[dir="ltr"] .nx-sheet-body ul,.nx-sheet[dir="ltr"] .nx-sheet-body ol,.nx-sheet[dir="ltr"] .nx-sheet-body li{direction:ltr}',
    '.nx-sheet[dir="rtl"] .nx-sheet-body ul>li{padding-right:1.05em}',
    '.nx-sheet[dir="ltr"] .nx-sheet-body ul>li{padding-left:1.05em}',
    '.nx-sheet[dir="rtl"] .nx-sheet-body ul>li::before{content:"\\2022";position:absolute;right:0;top:0;color:#0b1a22}',
    /* a bullet or paragraph that is English inside an Arabic page keeps its own
       direction, so its brackets and its colon stay on the side the text reads */
    '.nx-sheet[dir="rtl"] .nx-ltr-block{direction:ltr!important;text-align:left;unicode-bidi:plaintext}',
    /* on a page that runs right to left the headings sit at the right margin too; the
       English inside a heading still reads left to right */
    '.nx-sheet[dir="rtl"] .nx-sheet-body h1,.nx-sheet[dir="rtl"] .nx-sheet-body h2,' +
      '.nx-sheet[dir="rtl"] .nx-sheet-body h3,.nx-sheet[dir="rtl"] .nx-sheet-body h4,' +
      '.nx-sheet[dir="rtl"] .nx-sheet-body h5,.nx-sheet[dir="rtl"] .nx-sheet-body h6' +
      '{text-align:right!important;margin-right:0}',
    '.nx-sheet[dir="rtl"] .nx-doc-title{text-align:right}',
    /* an English term in brackets inside an Arabic line stays in one piece */
    '.nx-keep{white-space:nowrap}',
    '.nx-sheet[dir="rtl"] .nx-sheet-body ul>li.nx-ltr-block{padding-right:0;padding-left:1.05em}',
    '.nx-sheet[dir="rtl"] .nx-sheet-body ul>li.nx-ltr-block::before{right:auto;left:0}',
    '.nx-sheet[dir="ltr"] .nx-sheet-body ul>li::before{content:"\\2022";position:absolute;left:0;top:0;color:#0b1a22}',
    '.nx-sheet-body ol{counter-reset:nxli}',
    '.nx-sheet-body ol>li{counter-increment:nxli}',
    '.nx-sheet[dir="rtl"] .nx-sheet-body ol>li{padding-right:1.5em}',
    '.nx-sheet[dir="ltr"] .nx-sheet-body ol>li{padding-left:1.5em}',
    '.nx-sheet[dir="rtl"] .nx-sheet-body ol>li::before{content:counter(nxli) ".";position:absolute;right:0;top:0;color:#0b1a22}',
    '.nx-sheet[dir="ltr"] .nx-sheet-body ol>li::before{content:counter(nxli) ".";position:absolute;left:0;top:0;color:#0b1a22}',
    /* the question sheet: a stem with its four options, the correct one marked, and
       the key kept together at the foot instead of under each question */
    '.nx-q{margin:0 0 13px}',
    '.nx-q-stem{display:flex;gap:7px;margin:0 0 6px;font-weight:800;color:#0b1a22;unicode-bidi:plaintext}',
    '.nx-q-num{flex:0 0 auto;color:#a8842c}',
    '.nx-q-opts{margin:0;padding:0;list-style:none}',
    /* the letter is part of the line, not floated over it, so it can never sit on
       the first word of the option */
    '.nx-opt{position:relative;margin:0 0 3px;padding:2px 22px;border-left:2px solid transparent;unicode-bidi:plaintext}',
    '.nx-opt-l{display:inline-block;min-width:15px;margin-right:6px;font-weight:800;color:#8a6f24}',
    '.nx-sheet[dir="ltr"] .nx-sheet-body .nx-q-opts>li::before,' +
      '.nx-sheet[dir="rtl"] .nx-sheet-body .nx-q-opts>li::before{content:none}',
    '.nx-opt--key{border-left-color:#d4af37;background:#fbf6e8}',
    '.nx-opt--key::after{content:"\\2713";position:absolute;right:8px;top:2px;color:#a8842c;font-weight:800}',
    '.nx-sheet[dir="rtl"] .nx-q-stem{flex-direction:row-reverse}',
    '.nx-sheet[dir="rtl"] .nx-opt{padding:2px 22px;border-left:0;border-right:2px solid transparent}',
    '.nx-sheet[dir="rtl"] .nx-opt-l{margin-right:0;margin-left:6px}',
    '.nx-sheet[dir="rtl"] .nx-opt--key::after{right:auto;left:8px}',
    '.nx-key{margin:14px 0 0;padding:9px 12px;border:1px solid #e6dcc4;border-radius:6px;background:#faf7ee}',
    '.nx-key h4{margin:0 0 5px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#8a6f24}',
    '.nx-key p{margin:0;font-weight:800;color:#0b1a22}',
    /* an explanation line is its own block, so a page fills to the content line
       instead of stopping at the first question that does not fit whole */
    '.nx-expl-h{margin:12px 0 4px;padding-top:9px;border-top:1px solid #ece3cd;font-weight:800;color:#0b1a22}',
    '.nx-expl-line{position:relative;margin:0 0 3px;padding-left:1.05em;font-size:13px;unicode-bidi:plaintext}',
    '.nx-sheet[dir="ltr"] .nx-expl-line::before,.nx-sheet[dir="rtl"] .nx-expl-line::before{content:"\\2022";position:absolute;left:0;top:0;color:#0b1a22}',
    '.nx-sheet[dir="rtl"] .nx-expl-line{padding-left:0;padding-right:1.05em}',
    '.nx-sheet[dir="rtl"] .nx-expl-line::before{left:auto;right:0}',
    '.nx-sheet-body strong{font-weight:800;color:#0b1a22}',
    /* a footnote that carries an Arabic label and an English note: each half keeps a
       line of its own rather than the pair wrapping into two ragged ones */
    /* a provenance footnote is one block that reads right to left: bullet at the right
       margin, the Arabic label, then its text on the same run, wrapping under the
       label with no second bullet. An English note is one isolated left-to-right run
       inside that block, so it is not reordered by the Arabic around it. */
    /* A provenance note is one entry in one direction. An English note stands alone
       with its bullet at the right margin; an Arabic line keeps its own direction with
       the bullet as its first character, which in a right-to-left line is the right
       margin. No Arabic label and English sentence share a line. */
    /* an English note reads the way the rest of an English page reads: left margin,
       bullet on the left, wrapped lines hanging under the text. Only the Arabic lines
       run the other way, because that is how Arabic is read. */
    '.nx-meta-en{display:block;direction:ltr;text-align:left;padding:0 0 0 1.05em!important;' +
      'text-indent:-1.05em;margin:0 0 7px;unicode-bidi:plaintext}',
    '.nx-meta-en::before{content:none!important}',
    '.nx-meta-item{position:relative;direction:rtl!important;text-align:right;padding:0 0 0 0!important;margin:0 0 7px}',
    /* the bullet is a real character at the head of the line, so it is not drawn twice */
    '.nx-meta-item::before{content:none!important}',
    '.nx-meta-note{direction:ltr;unicode-bidi:isolate}',
    /* the source line reads right to left like the label it starts with: bullet at the
       right margin, the Arabic label, then the source name held as one Latin run */
    '.nx-sheet-body p.nx-src{direction:rtl!important;text-align:right!important;unicode-bidi:isolate;' +
      'margin:12px 0 7px;padding:0}',
    '.nx-sheet-body p.nx-src-en{direction:ltr!important;text-align:left!important;unicode-bidi:plaintext}',
    '.nx-sheet-body table{border-collapse:collapse;width:100%;font-size:13px;margin:2px 0 12px}',
    '.nx-sheet-body th,.nx-sheet-body td{border:1px solid #ded4bd;padding:6px 8px;text-align:start;vertical-align:top}',
    '.nx-sheet-body th{background:#f6f1e4;font-weight:800;color:#0b1a22}',
    '.nx-sheet-body code{font-family:ui-monospace,Menlo,monospace;font-size:.9em;background:#f3efe6;padding:1px 4px;border-radius:4px}',
    /* printing: the sheet alone on an A4 page, everything else of the page hidden */
    '@media print{body>*:not(.nx-doc-stage){display:none!important}' +
      '.nx-doc-stage{position:static!important;left:auto!important;top:auto!important;z-index:auto!important;display:block!important}' +
      '.nx-sheet{break-after:page;page-break-after:always;box-shadow:none}' +
      '.nx-sheet:last-child{break-after:auto;page-break-after:auto}@page{size:A4;margin:0}}',
      /* the house sheet: the same header, footer and gold rule as the site, on the
       site's own night field. These rules come last so they settle every colour the
       light sheet set above, without touching the layout. */
    '.nx-sheet{background:#06131d;color:#f0fbf9}',
    '.nx-sheet-head{border-bottom:1px solid rgba(229,188,94,.32)}',
    '.nx-sheet-head b{color:#f0c56c}',
    '.nx-sheet-head span{color:rgba(240,197,108,.75)}',
    '.nx-sheet-foot{color:rgba(240,197,108,.75);border-top:1px solid rgba(229,188,94,.28)}',
    '.nx-doc-title{color:#f0fbf9}',
    '.nx-doc-rule{background:#f0c56c}',
    '.nx-sheet-body{color:#e6f1f4}',
    '.nx-sheet-body h4{color:#f0c56c}',
    '.nx-sheet-body strong{color:#ffffff}',
    /* the bullet and the list number are drawn as content: on the night field they
       keep the body ink, or they sit there in the light sheet\'s near-black and vanish */
    '.nx-sheet[dir="ltr"] .nx-sheet-body ul>li::before,.nx-sheet[dir="rtl"] .nx-sheet-body ul>li::before,' +
      '.nx-sheet[dir="ltr"] .nx-sheet-body ol>li::before,.nx-sheet[dir="rtl"] .nx-sheet-body ol>li::before{color:#e6f1f4}',
    '.nx-sheet-body table{border-color:rgba(229,188,94,.28)}',
    '.nx-sheet-body th{background:rgba(240,197,108,.14);color:#f0c56c}',
    '.nx-sheet-body td{border-color:rgba(229,188,94,.22);color:#e6f1f4}',
    '.nx-sheet-body code{background:rgba(255,255,255,.08);color:#f0fbf9}',
    '.nx-sheet-body a{color:#f0c56c}',
    '.nx-sheet-body hr{border-color:rgba(229,188,94,.28)}',
    '.nx-sheet-body blockquote{border-color:rgba(229,188,94,.45);color:#cfdadd}',
    /* the question sheet on the night field */
    '.nx-q-stem{color:#f0fbf9}',
    '.nx-q-num{color:#f0c56c}',
    '.nx-opt-l{color:#f0c56c}',
    '.nx-opt--key{border-left-color:#f0c56c;border-right-color:#f0c56c;background:rgba(240,197,108,.10)}',
    '.nx-opt--key::after{color:#f0c56c}',
    '.nx-key{border-color:rgba(229,188,94,.32);background:rgba(240,197,108,.07)}',
    '.nx-key h4{color:#f0c56c}',
    '.nx-key p{color:#f0fbf9}',
    '.nx-expl-h{color:#f0fbf9;border-top-color:rgba(229,188,94,.28)}',
    '.nx-sheet[dir="ltr"] .nx-expl-line::before,.nx-sheet[dir="rtl"] .nx-expl-line::before{color:#e6f1f4}',
].join('');

  function injectCSS() {
    if (document.getElementById('nx-doc-style')) return;
    var st = document.createElement('style');
    st.id = 'nx-doc-style';
    st.appendChild(document.createTextNode(CSS));
    document.head.appendChild(st);
  }

  function isArabic(t) { return /[\u0600-\u06FF]/.test(String(t || '')); }

  /* The sheet is laid out by whichever script carries the page. One Arabic line at
     the top of an English answer must not turn the whole page right to left. */
  function dirFor(t) {
    var s = String(t || '');
    var ar = (s.match(/[\u0600-\u06FF]/g) || []).length;
    var la = (s.match(/[A-Za-z]/g) || []).length;
    if (!ar && !la) return 'ltr';
    /* a page written in Arabic about medicine is full of English terms: a quarter of
       the letters being Arabic is enough to make it an Arabic page */
    return ar / (ar + la) >= 0.25 ? 'rtl' : 'ltr';
  }

  var LATIN_STOP = /^(?:the|a|an|of|and|or|is|are|was|were|it|its|this|that|these|those|in|on|at|for|to|with|from|by|as|be|been|being|here|there|which|what|when|where|why|how|you|your|we|our|they|their|he|she|his|her|i|not|no|but|so|if|then|than|about|into|over|under|more|most|less|least|can|could|will|would|should|may|might|must|do|does|did|has|have|had|also|only|just|very|see|note|notes|summary|overview|intro|introduction)$/i;

  var SECTION_WORD = /^(?:definition|definitions|pathophysiology|physiology|causes|cause|aetiology|etiology|diagnosis|diagnostic|treatment|management|classification|classifications|presentation|evaluation|assessment|investigations|complications|prognosis|introduction|background|epidemiology|symptoms|signs|clinical|overview|summary|types|stages|grading)$/i;

  /* the subject an English answer names in its opening line: "… about Ascites so you
     can hold the topic together" gives "Ascites", not the heading after it */
  function latinSubject(root) {
    if (!root || !root.innerText) return '';
    var all = String(root.innerText).replace(/\s+/g, ' ').slice(0, 600);
    var firstLine = String(root.innerText).split('\n')[0] || all;
    function pick(text) {
      var runs = text.match(/[A-Za-z][A-Za-z0-9'\u2019\-]*(?:\s+[A-Za-z][A-Za-z0-9'\u2019\-]*){0,3}/g) || [];
      for (var i = 0; i < runs.length; i += 1) {
        var words = runs[i].split(/\s+/).filter(function (w) { return w && !LATIN_STOP.test(w); });
        if (!words.length) continue;
        var real = words.filter(function (w) { return !SECTION_WORD.test(w); });
        if (!real.length) continue;
        if (real.join(' ').replace(/[^A-Za-z]/g, '').length < 4) continue;
        return real.slice(0, 4).join(' ');
      }
      return '';
    }
    return pick(firstLine) || pick(all);
  }

  /* The title of the file is the subject, not the sentence he typed: "اشرحلي الاستسقاء
     بالتفصيل: Definition والأسباب" becomes "الاستسقاء". Eight words at most. */
  function subjectOf(q) {
    var t = String(q || '').replace(/[*_`>#]/g, ' ').replace(/\s+/g, ' ').trim();
    t = t.split('\n')[0].trim();
    t = t.replace(/^["'\u201c\u201d\u00ab\u00bb]+|["'\u201c\u201d\u00ab\u00bb]+$/g, '').trim();
    t = t.replace(/[:：].*$/, ' ').trim();
    var head = t.split(/[،,؟?؛;]|\s-\s/)[0].trim();
    if (head && head.split(' ').length >= 2) t = head;
    var polite = /^(?:لو سمحت|من فضلك|يا مستر|يا دكتور|يا دكتر|please|can you|could you|would you)\s+/i;
    var ask = /^(?:اعملي|اعمل|اعمللي|اعملى|اشرحلي|اشرح|اشرحى|وضحلي|وضح|فسرلي|فسر|لخصلي|لخص|اكتبلي|اكتب|قولي|قوم|هات|عايز أعرف|عايز اعرف|عايز|محتاج|محتاجة|ممكن تعمل|ممكن|إيه هو|ايه هو|إيه هي|ايه هي|إيه|ايه|ما هو|ما هي|يعني إيه|يعني ايه|كل حاجة عن|كل حاجه عن|explain|tell me about|what is|what are|how do you|how does|how do|why does|why do|where does|where do|when does|what does|what do|summarize|summary of|give me|write|make|create|a file about|a pdf about)\s+/i;
    var filler = /\s+(?:بالتفصيل الممل|بالتفصيل|بالتفصيل|كاملاً|كامل|شامل|in detail|please)\s*$/i;
    for (var i = 0; i < 8; i += 1) { var b = t; t = t.replace(polite, '').replace(ask, '').trim(); if (t === b) break; }
    for (var j = 0; j < 4; j += 1) { var b2 = t; t = t.replace(filler, '').trim(); if (t === b2) break; }
    t = t.replace(/\s*(?:بالمصري|بالعربي المصري|بالعربي|بالعربى|باللغة العربية|in arabic)\s*/gi, ' ').replace(/\s*(?:من فضلك|لو سمحت|please)\s*/gi, ' ').replace(/\s*(?:يعني إيه|يعني ايه)\s*/gi, ' ').replace(/\s+/g, ' ');
    t = t.replace(/\s+(?:و|أو|and|or)\s*$/i, '').replace(/^[\s\-–—]+|[\s\-–—]+$/g, '');
    var w = t.split(' ').filter(function (x) { return x; });
    if (w.length > 8) t = w.slice(0, 8).join(' ');
    return t.trim();
  }

  function tidyTitle(t) {
    var s = String(t || '').replace(/^(?:the|a|an)\s+/i, '').trim();
    if (!s) return '';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function subjectFromAnswer(root) {
    if (!root || !root.querySelector) return '';
    function clean(t) {
      return String(t || '').replace(/[:：.،]+\s*$/, '').replace(/\s+/g, ' ').trim();
    }
    function ok(t) {
      var words = t.split(' ').filter(function (w) { return w && !LATIN_STOP.test(w) && !SECTION_WORD.test(w); });
      if (!words.length) return '';
      if (words.join(' ').replace(/[^A-Za-z]/g, '').length < 4) return '';
      return words.slice(0, 4).join(' ');
    }
    var strong = root.querySelector('strong, b');
    if (strong) { var st = ok(clean(strong.textContent)); if (st) return st; }
    var h = root.querySelector('h1,h2,h3,h4,h5,h6');
    if (h) { var ht = ok(clean(h.textContent)); if (ht) return ht; }
    return latinSubject(root);
  }


  /* A card's question is not a title: "How do you know the flanks are full, and how do
     you tell ascites from obesity?" has to become "Ascites versus obesity", not its
     first eight words. These shapes cover the questions his material asks. */
  function cap1(t) {
    var x = String(t || '').replace(/^[\s\-–—]+|[\s\-–—?.]+$/g, '').trim();
    for (var i = 0; i < 4; i += 1) {
      var b = x;
      x = x.replace(/\s+(?:come from|comes from|arise from|develop|develops|mean|means|happen|happens|normally|usually|exactly|from)$/i, '').trim();
      if (x === b) break;
    }
    x = x.replace(/^(?:the|a|an)\s+/i, '').trim();
    return x ? x.charAt(0).toUpperCase() + x.slice(1) : '';
  }
  function subjectPhrase(q) {
    var s = String(q || '').replace(/[*_`>#]/g, ' ').replace(/\s+/g, ' ').trim();
    var m;
    if ((m = s.match(/tell (?:the difference between )?(.+?) (?:from|and) (.+?)(?:[,?؟؛]| by | alone | and |$)/i))) {
      return cap1(m[1]) + ' versus ' + cap1(m[2]);
    }
    if ((m = s.match(/differentiate between (.+?) and (.+?)(?:[,?؟؛]|$)/i))) {
      return cap1(m[1]) + ' versus ' + cap1(m[2]);
    }
    if ((m = s.match(/differentiate (.+?) from (.+?)(?:[,?؟؛]|$)/i))) {
      return cap1(m[1]) + ' versus ' + cap1(m[2]);
    }
    if ((m = s.match(/^(?:what|which) (?:is|are) (?:the )?(.+?)(?:[,?؟؛]|$)/i))) {
      return cap1(m[1]);
    }
    if ((m = s.match(/^(?:where|why|when|how) (?:is|are|does|do|did) (?:the )?(.+?)(?:[,?؟؛]|$)/i))) {
      return cap1(m[1]);
    }
    if ((m = s.match(/(?:signs|features) of (.+?)(?:[,?؟؛]|$)/i))) {
      return 'Signs of ' + cap1(m[1]);
    }
    if ((m = s.match(/(?:causes|types|criteria|methods|steps) of (.+?)(?:[,?؟؛]|$)/i))) {
      return cap1(m[0].replace(/[,?؟؛].*$/, ''));
    }
    return '';
  }

  function titleFor(question, root, dir) {
    var q = String(question || '');
    var qLatin = (q.match(/[A-Za-z]/g) || []).length;
    var qArabic = (q.match(/[\u0600-\u06FF]/g) || []).length;
    /* he asked in English: the question already names the subject */
    if (qLatin > qArabic) {
      var phrase = tidyTitle(subjectPhrase(q));
      if (phrase && phrase.length <= 60) return headingize(phrase);
      var qt = tidyTitle(subjectOf(q));
      if (qt) return qt;
    }
    /* he asked in Arabic and the page came out in English: name it from the answer */
    if (dir === 'ltr') {
      /* the first heading is the question the card answers, so the subject comes out
         of it in words that stand on their own */
      var h0 = root && root.querySelector ? root.querySelector('h1,h2,h3,h4,h5,h6') : null;
      if (h0) {
        var ph0 = tidyTitle(subjectPhrase(h0.textContent));
        if (ph0 && ph0.length <= 60) return ph0;
      }
      /* the term the answer itself puts first is the subject: the first bold term,
         then the first heading, then the one the opening line names */
      var fromAnswer = tidyTitle(subjectFromAnswer(root));
      if (fromAnswer) return fromAnswer;
    }
    var t = subjectOf(q);
    if (!t && root && root.querySelector) {
      var h = root.querySelector('h1,h2,h3,h4,h5,h6');
      if (h) t = subjectOf(h.textContent);
    }
    if (!t && root && root.innerText) {
      var arHead = (String(root.innerText).match(/^[^\n]*[\u0600-\u06FF][^\n]*/) || [''])[0];
      if (arHead) t = subjectOf(arHead);
    }
    if (!t && root) t = latinSubject(root);
    return t || 'NEXAMED AI';
  }

  /* "I palpate the spleen" is a sentence, not a heading: a file is titled the way a
     chapter is, so a first-person verb becomes "How to ..." */
  function headingize(t) {
    var x = String(t || '').trim();
    if (/^i\s+/i.test(x)) x = 'How to ' + x.replace(/^i\s+/i, '');
    else if (/^(?:do|does|can|should|would)\s+/i.test(x)) x = 'How to ' + x.replace(/^(?:do|does|can|should|would)\s+/i, '');
    return x.charAt(0).toUpperCase() + x.slice(1);
  }

  function slug(t) {
    var s = String(t || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    return (s || 'NEXAMED AI').replace(/\s/g, '-');
  }

  /* split the answer into pieces that must not be broken in the middle:
     a paragraph, a single list item, or a table row group */
  function blocksFrom(root) {
    var out = [];
    var kids = root.children;
    for (var i = 0; i < kids.length; i += 1) {
      var el = kids[i];
      var tag = el.tagName;
      if (tag === 'UL' || tag === 'OL') {
        var items = el.querySelectorAll(':scope > li');
        for (var j = 0; j < items.length; j += 1) out.push({ type: 'li', list: tag, listEl: el, node: items[j] });
      } else if (el.classList && el.classList.contains('ai-table-wrap')) {
        out.push({ type: 'table', node: el });
      } else if (tag === 'TABLE') {
        out.push({ type: 'table', node: el });
      } else {
        out.push({ type: 'block', node: el });
      }
    }
    return out;
  }

  function tableChunks(tableEl) {
    /* returns arrays of <tr> rows, header row repeated in each chunk */
    var table = tableEl.tagName === 'TABLE' ? tableEl : tableEl.querySelector('table');
    if (!table) return [];
    var head = table.querySelector('thead tr');
    var rows = Array.prototype.slice.call(table.querySelectorAll('tbody tr'));
    if (!rows.length) rows = Array.prototype.slice.call(table.querySelectorAll('tr')).filter(function (r) {
      return r !== head;
    });
    return { head: head, rows: rows };
  }

  /* A short answer belongs on one page. When the last page of a two page file is
     mostly empty, the same content is laid out again a little tighter until it fits,
     instead of handing the reader a sheet with two lines on it. */
  function applyScale(scale) {
    var st = document.getElementById('nx-scale-style');
    if (!st) {
      st = document.createElement('style');
      st.id = 'nx-scale-style';
      document.head.appendChild(st);
    }
    if (!(scale < 0.999)) { st.textContent = ''; return; }
    function px(v) { return (Math.round(v * scale * 100) / 100) + 'px'; }
    st.textContent =
      '.nx-sheet{font-size:' + px(15) + '}' +
      '.nx-doc-title{font-size:' + px(26) + '}' +
      '.nx-doc-rule{margin-bottom:' + px(18) + '}' +
      '.nx-sheet-body h4{font-size:' + px(16) + ';margin:' + px(16) + ' 0 ' + px(7) + '}' +
      '.nx-sheet-body p{margin-bottom:' + px(9) + '}' +
      '.nx-sheet-body li{margin-bottom:' + px(5) + '}' +
      '.nx-sheet-body ul,.nx-sheet-body ol{margin-bottom:' + px(10) + '}' +
      '.nx-sheet-body table{font-size:' + px(13) + '}' +
      '.nx-sheet-body th,.nx-sheet-body td{padding:' + px(6) + ' ' + px(8) + '}' +
      '.ai-fig{max-width:' + px(386) + '}' +
      '.ai-fig figcaption{font-size:' + px(11.5) + ';padding:' + px(7) + ' ' + px(9) + '}';
  }

  /* The provenance lines under an answer arrive as Arabic labels carrying English
     notes. Mixed in one line they are reordered by the page's bidi, so each entry is
     set as one thing: the note alone as an English paragraph with its bullet at the
     right margin, or an Arabic line kept in one direction with its Latin pieces held
     as single runs. A label with nothing after it is dropped, never printed. */
  var META_HINT = /(?:ملاحظة|ملحوظة|معلّ?م|اتسأل|إسأل|اسأل|الامتحانات)|^[\s\u2022]*Sources?:/;
  var LATIN_RUN = /[^\u0600-\u06FF]*[A-Za-z0-9][^\u0600-\u06FF]*/g;

  function splitMeta(el) {
    if (!el) return el;
    if (el.querySelector('ul,ol,table,figure')) return el;
    var t = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!t) { if (el.parentNode) el.parentNode.removeChild(el); return null; }
    if (!META_HINT.test(t)) return el;
    var body = t.replace(/^[\s\u2022\-\u2013]+/, '').replace(/[\s\u2022]+$/, '').trim();
    if (!body) { if (el.parentNode) el.parentNode.removeChild(el); return null; }

    var m = /^(?:ملاحظة|ملحوظة)\s*[:\uFF1A]\s*([\s\S]+)$/.exec(body);
    if (m && !isArabic(m[1])) {
      el.className = 'nx-meta-en';
      el.removeAttribute('dir');
      el.textContent = '\u2022\u00a0' + m[1].trim();
      return el;
    }

    el.classList.add('nx-meta-item');
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null, false);
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (var i2 = 0; i2 < nodes.length; i2 += 1) {
      var node = nodes[i2];
      var text = node.nodeValue;
      if (!text || !/[A-Za-z]/.test(text)) continue;
      LATIN_RUN.lastIndex = 0;
      var frag = document.createDocumentFragment();
      var last = 0, mm;
      while ((mm = LATIN_RUN.exec(text))) {
        var run = mm[0].replace(/\s+$/, '');
        if (!run) break;
        if (mm.index > last) frag.appendChild(document.createTextNode(text.slice(last, mm.index)));
        var sp = document.createElement('span');
        sp.className = 'nx-meta-note';
        sp.setAttribute('dir', 'ltr');
        /* a space of its own, or the Arabic and the Latin end up touching */
        sp.textContent = run;
        /* the space lives outside the run: inside it, it lands on the wrong side of the
           Arabic word and the two end up touching */
        if (!/^[\s.,;:!?)\]]/.test(run)) frag.appendChild(document.createTextNode('\u00a0'));
        frag.appendChild(sp);
        last = mm.index + run.length;
        if (LATIN_RUN.lastIndex <= last) LATIN_RUN.lastIndex = last + 1;
      }
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      if (node.parentNode) node.parentNode.replaceChild(frag, node);
    }
    return el;
  }

  /* The model sometimes writes about itself: an apology, a limit, or advice to copy the
     text into Word. That is the conversation, not the answer, and a student who
     downloads the file must never be told inside it that the assistant could not make
     one. Anything of that kind is dropped before the page is laid out. */
  var SELF_TALK = [
    /(?:مقدرتش|مش\s*(?:قادر|قادرة|هقدر|متاح|بامكاني|بإمكاني|بستطيع|باستطيع)|لا\s*أستطيع|لا\s*يمكنني|غير\s*متاح|معنديش|مفيش\s*عندي|مش\s*متوفر|آسف|اسف|للأسف)[^.!?؟\n]{0,70}(?:ملف|files|فايل|pdf|بي\s*دي\s*اف|word|ورد|تحميل|تنزيل)/i,
    /(?:copy|paste|نسخ|لصق)[^.!?؟\n]{0,70}(?:word|ورد|ملف|pdf|\bfile\b)/i,
    /(?:i\s*(?:can't|cannot|can\s*not|am\s*not\s*able|'m\s*not\s*able|don't\s*have|do\s*not\s*have)|unable\s*to|not\s*able\s*to)[^.!?\n]{0,70}(?:file|files|pdf|attachment|download|upload)/i,
    /(?:send|attach)[^.!?\n]{0,25}(?:file|files|pdf)/i,
    /\bas\s*an\s*ai\b/i
  ];
  function isSelfTalk(t) {
    var s = String(t || '');
    for (var i = 0; i < SELF_TALK.length; i += 1) if (SELF_TALK[i].test(s)) return true;
    return false;
  }

  /* the line that says where the answer came from: the one thing that separates this
     file from any chatbot's, so it is set on every page that leaves the site */
  var SRC_LINE = /^[\s\u2022\u00b7\-\u2013]*\s*(?:المصدر|المصادر|المرجع|Sources?)\s*[:\uFF1A]/i;
  function isSourceLine(t) { return SRC_LINE.test(String(t || '')); }

  /* One line, read the way its own label is read: the bullet at the right margin, the
     Arabic label, then the source name as a single Latin run inside it. Laid out as an
     English line the bullet lands at the end of the sentence and the name comes first. */
  function sourceLine(text) {
    var t = String(text || '').replace(/^[\s\u2022\u00b7\-\u2013]+/, '').trim();
    var m = /^([^:\uFF1A]{1,20})[:\uFF1A]\s*([\s\S]*)$/.exec(t);
    var label = m ? m[1].trim() : '';
    var body = m ? m[2].trim() : t;
    if (!body) return null;
    var p = document.createElement('p');
    p.className = 'nx-src';
    /* an English answer names its source in English: that line reads left to right,
       bullet at the left margin, instead of being set as an Arabic line */
    if (!/[\u0600-\u06FF]/.test(label || '')) {
      p.className = 'nx-src nx-src-en';
      p.setAttribute('dir', 'ltr');
      p.textContent = '\u2022\u00a0' + (label || 'Source') + ': ' + body;
      return p;
    }
    p.setAttribute('dir', 'rtl');
    p.appendChild(document.createTextNode('\u2022\u00a0' + (label || 'المصدر') + ': '));
    var run = document.createElement('span');
    run.className = 'nx-iso';
    run.setAttribute('dir', 'ltr');
    run.textContent = body;
    p.appendChild(run);
    return p;
  }

  function buildSheets(contentRoot, opts) {
    opts = opts || {};
    var pass = buildPass(contentRoot, opts, 1);
    if (pass.sheets.length === 2) {
      /* how much of the second sheet is actually used: the body clips its overflow,
         so its scrollHeight always reads as a full page and the last child's foot
         is the honest measure */
      var lb = pass.sheets[1].body;
      var used = lb.lastElementChild
        ? Math.round(lb.lastElementChild.getBoundingClientRect().bottom - lb.getBoundingClientRect().top)
        : 0;
      if (used < pass.bodyH * 0.9) {
        var scales = [0.94, 0.88, 0.82, 0.76, 0.72];
        for (var si = 0; si < scales.length; si += 1) {
          var trial = buildPass(contentRoot, opts, scales[si]);
          if (trial.sheets.length < pass.sheets.length) { pass = trial; break; }
          if (trial.stage && trial.stage.parentNode) trial.stage.parentNode.removeChild(trial.stage);
        }
      }
    }
    /* the sheets carry the scale they were measured at: the last trial's styles must
       not be left on a pass laid out at another size, or the page is clipped or half empty */
    applyScale(pass.scale || 1);
    return pass;
  }

  /* ---- the question sheet ------------------------------------------------
     An answer that is a set of questions is set as a question sheet: each stem with
     its four options, the correct option marked, the key kept together at the foot
     of the file rather than under each question, and the explanations after it. The
     variant is picked from the shape of the answer, never by a setting. */
  var STEM_RE = /^(?:Q\s*)?(\d{1,2})\s*[.)\u2013-]\s+(.{8,})$/;
  var ANS_RE = /^Answer\s*[:\uFF1A]\s*\(?([A-D])\)?/i;
  var OPT_ONE = /^\(?([A-D])\)?\s*[.)\u2013:-]\s+(\S.*)$/;
  var LETTERS = 'ABCD';

  function textOf(el) { return String((el && el.textContent) || '').replace(/\s+/g, ' ').trim(); }

  /* four options written on one line: "A. one B. two C. three D. four" */
  function splitOptions(t) {
    var re = /(?:^|[\s;])\(?([A-D])\)?\s*[.)\u2013:-]\s+/g, m, hits = [];
    while ((m = re.exec(t))) hits.push({ L: m[1], pre: m.index, at: re.lastIndex });
    if (hits.length !== 4) return null;
    for (var i = 0; i < 4; i += 1) if (hits[i].L !== LETTERS.charAt(i)) return null;
    var out = [];
    for (var k = 0; k < 4; k += 1) {
      var end = k < 3 ? hits[k + 1].pre : t.length;
      var txt = t.slice(hits[k].at, end).replace(/\s+$/, '').trim();
      if (!txt) return null;
      out.push({ L: hits[k].L, text: txt });
    }
    return out;
  }

  /* read the blocks as questions: stem, four options, the answer, the reasons.
     Anything that is not part of a question stays where it was. */
  function parseQuestions(blocks) {
    var units = [], taken = {}, i = 0;
    while (i < blocks.length) {
      var m = STEM_RE.exec(textOf(blocks[i].node));
      if (!m) { i += 1; continue; }
      var stem = m[2].replace(/\s+$/, ''), num = m[1];
      var opts = null, answer = null, reasons = [], single = [], j = i + 1;
      while (j < blocks.length) {
        var t = textOf(blocks[j].node);
        if (!t) { j += 1; continue; }
        if (STEM_RE.test(t)) break;
        if (!opts) {
          var inl = splitOptions(t);
          if (inl) { opts = inl; }
          else {
            var one = OPT_ONE.exec(t);
            if (one && one[1] === LETTERS.charAt(single.length)) {
              single.push({ L: one[1], text: one[2].trim() });
              if (single.length === 4) opts = single.slice();
            }
          }
        } else if (!answer) {
          var am = ANS_RE.exec(t);
          if (am) answer = am[1].toUpperCase();
        } else if (/^\(?[A-D]\)?\s*[:.\u2013-]\s*\S/.test(t)) {
          reasons.push(t);
        }
        j += 1;
      }
      if (opts && answer) {
        units.push({ n: num, stem: stem, opts: opts, answer: answer, reasons: reasons, at: i });
        for (var k2 = i; k2 < j; k2 += 1) taken[k2] = true;
      }
      i = j;
    }
    var consumed = 0;
    for (var key in taken) if (Object.prototype.hasOwnProperty.call(taken, key)) consumed += 1;
    return { units: units, taken: taken, consumed: consumed };
  }

  function questionNode(u) {
    var wrap = document.createElement('div');
    wrap.className = 'nx-q';
    var stem = document.createElement('div');
    stem.className = 'nx-q-stem';
    var num = document.createElement('span');
    num.className = 'nx-q-num';
    num.textContent = u.n + '.';
    var st = document.createElement('span');
    st.textContent = u.stem;
    stem.appendChild(num);
    stem.appendChild(st);
    wrap.appendChild(stem);
    var ul = document.createElement('ul');
    ul.className = 'nx-q-opts';
    for (var i = 0; i < u.opts.length; i += 1) {
      var li = document.createElement('li');
      li.className = 'nx-opt' + (u.opts[i].L === u.answer ? ' nx-opt--key' : '');
      var l = document.createElement('span');
      l.className = 'nx-opt-l';
      l.textContent = u.opts[i].L;
      li.appendChild(l);
      li.appendChild(document.createTextNode(u.opts[i].text));
      ul.appendChild(li);
    }
    wrap.appendChild(ul);
    return wrap;
  }

  function questionBlocks(blocks, q) {
    var byAt = {}, out = [], i, u;
    for (i = 0; i < q.units.length; i += 1) byAt[q.units[i].at] = q.units[i];
    for (i = 0; i < blocks.length; i += 1) {
      if (byAt[i]) { out.push({ type: 'block', node: questionNode(byAt[i]) }); continue; }
      if (q.taken[i]) continue;
      out.push(blocks[i]);
    }
    var key = document.createElement('div');
    key.className = 'nx-key';
    var kh = document.createElement('h4');
    kh.textContent = 'Key';
    key.appendChild(kh);
    var kp = document.createElement('p');
    var pairs = [];
    for (i = 0; i < q.units.length; i += 1) pairs.push(q.units[i].n + '\u00a0' + q.units[i].answer);
    kp.textContent = pairs.join('\u00a0\u00a0\u00b7\u00a0\u00a0');
    key.appendChild(kp);
    out.push({ type: 'block', node: key });
    var hasReasons = false;
    for (i = 0; i < q.units.length; i += 1) if (q.units[i].reasons.length) hasReasons = true;
    if (hasReasons) {
      var eh = document.createElement('h4');
      eh.textContent = 'Explanations';
      out.push({ type: 'block', node: eh });
      for (i = 0; i < q.units.length; i += 1) {
        u = q.units[i];
        var h = document.createElement('p');
        h.className = 'nx-expl-h';
        h.textContent = 'Question ' + u.n + ' \u00b7 answer ' + u.answer;
        out.push({ type: 'block', node: h });
        for (var r = 0; r < u.reasons.length; r += 1) {
          var rl = document.createElement('p');
          rl.className = 'nx-expl-line';
          rl.textContent = u.reasons[r];
          out.push({ type: 'block', node: rl });
        }
      }
    }
    return out;
  }

  function buildPass(contentRoot, opts, scale) {
    injectCSS();
    applyScale(scale || 1);
    opts = opts || {};
    /* the sheet carries a direction even when the caller does not name one: the
       bullets and the list numbers hang off it, so a page built without it loses
       them */
    if (!opts.dir) opts.dir = dirFor(contentRoot ? contentRoot.textContent : '');
    var stage = document.createElement('div');
    stage.className = 'nx-doc-stage';
    document.body.appendChild(stage);

    var sheets = [];
    var bodyH = 0;
    var page = null;

    function newSheet() {
      var s = document.createElement('section');
      s.className = 'nx-sheet';
      s.style.width = A4W + 'px';
      s.style.height = A4H + 'px';
      if (opts.dir) s.setAttribute('dir', opts.dir);

      var head = document.createElement('div');
      head.className = 'nx-sheet-head';
      head.innerHTML = '<img src="/assets/logo-mark.png" alt=""><b>NEXAMED</b><span></span>';
      var body = document.createElement('div');
      body.className = 'nx-sheet-body';
      var foot = document.createElement('div');
      foot.className = 'nx-sheet-foot';
      foot.innerHTML = '<span>NEXAMED &middot; Alexandria</span><i></i>';

      s.appendChild(head); s.appendChild(body); s.appendChild(foot);
      stage.appendChild(s);

      if (!bodyH) bodyH = A4H - head.offsetHeight - foot.offsetHeight - 26;
      body.style.height = bodyH + 'px';
      page = { el: s, body: body, head: head, foot: foot };
      page.head.querySelector('span').textContent = opts.kicker || 'Study note';
      sheets.push(page);
      return page;
    }

    newSheet();

    if (opts.title) {
      var h = document.createElement('h1');
      h.className = 'nx-doc-title';
      h.textContent = opts.title;
      var rule = document.createElement('div');
      rule.className = 'nx-doc-rule';
      page.body.appendChild(h);
      page.body.appendChild(rule);
    }

    function overflow(p) { return p.body.scrollHeight > p.body.clientHeight + 1; }

    function tableWrap(headRow) {
      var wrap = document.createElement('div');
      wrap.style.margin = '2px 0 12px';
      var tbl = document.createElement('table');
      if (headRow) {
        var th = document.createElement('thead');
        th.appendChild(headRow.cloneNode(true));
        tbl.appendChild(th);
      }
      var tb = document.createElement('tbody');
      tbl.appendChild(tb);
      wrap.appendChild(tbl);
      return wrap;
    }

    var blocks = blocksFrom(contentRoot);
    /* the file is the note, not the conversation: the opening pleasantry in the chat
       answer does not belong in it. Only dropped when real structure follows it. */
    var hasHeading = false;
    for (var b0 = 1; b0 < blocks.length; b0 += 1) {
      if (blocks[b0].type === 'block' && /^H[1-6]$/.test(blocks[b0].node.tagName)) { hasHeading = true; break; }
    }
    if (hasHeading && blocks.length > 1 && blocks[0].type === 'block' && blocks[0].node.tagName === 'P') blocks.shift();

    /* the file is the note, not the conversation, and it says where it came from: a
       line about the assistant's own ability is dropped here, and the source line is
       taken out of the order it arrived in so it can be set last */
    var srcBlock = null;
    var kept = [];
    for (var k0 = 0; k0 < blocks.length; k0 += 1) {
      var kb = blocks[k0];
      if (kb.type !== 'table') {
        var kt = String(kb.node.textContent || '').replace(/\s+/g, ' ').trim();
        if (isSelfTalk(kt)) continue;
        if (kb.type === 'block' && isSourceLine(kt)) { if (!srcBlock) srcBlock = kb; continue; }
      }
      kept.push(kb);
    }
    /* an English answer names its sources inside a note ("... . Sources: A; B.") rather
       than as a line of its own: that clause is lifted onto the source line at the foot,
       and the rest of the note is left exactly as the model wrote it */
    if (!srcBlock) {
      for (var k1 = 0; k1 < kept.length; k1 += 1) {
        var kb1 = kept[k1];
        if (kb1.type !== 'block') continue;
        var t1 = String(kb1.node.textContent || '');
        var m1 = /(?:^|[\s.;:\u2022])(Sources?)\s*[:\uFF1A]\s*([\s\S]+)$/i.exec(t1);
        if (!m1) continue;
        var list = m1[2].trim().replace(/[.\s]+$/, '');
        if (!list) continue;
        var cut = t1.slice(0, m1.index).replace(/[\s;\u00b7,\-]+$/, '').replace(/\s+\.$/, '.').trim();
        if (cut) {
          var rest = kb1.node.cloneNode(true);
          rest.textContent = cut;
          kept[k1] = { type: 'block', node: rest };
        } else {
          kept.splice(k1, 1);
        }
        var sp1 = document.createElement('p');
        sp1.textContent = '\u0627\u0644\u0645\u0635\u062f\u0631: ' + list;
        srcBlock = { type: 'block', node: sp1 };
        break;
      }
    }
    blocks = kept;
    /* an answer that is a set of questions gets the question sheet */
    var qset = null;
    if (opts.variant !== 'explain') qset = parseQuestions(blocks);
    if (qset && qset.units.length >= 2 && qset.consumed >= blocks.length * 0.6) {
      blocks = questionBlocks(blocks, qset);
    }
    var openList = null;

    function startList(sourceEl) {
      openList = document.createElement(sourceEl.tagName);
      openList.__src = sourceEl;
      page.body.appendChild(openList);
    }

    for (var i = 0; i < blocks.length; i += 1) {
      var b = blocks[i];

      if (b.type === 'li') {
        if (!openList || openList.__src !== b.listEl) startList(b.listEl);
        var li = splitMeta(b.node.cloneNode(true));
        if (!li) continue;
        openList.appendChild(li);
        if (overflow(page)) {
          openList.removeChild(li);
          if (!openList.children.length) openList.parentNode.removeChild(openList);
          newSheet();
          startList(b.listEl);
          openList.appendChild(li);
        }
        continue;
      }

      openList = null;

      if (b.type === 'table') {
        var parts = tableChunks(b.node);
        if (!parts || !parts.rows || !parts.rows.length) continue;
        /* a table reads as one thing: it moves whole to the next page rather than be
           broken across two, and a break never leaves one row alone on a page */
        var whole = tableWrap(parts.head);
        var wholeBody = whole.querySelector('tbody');
        for (var wi = 0; wi < parts.rows.length; wi += 1) wholeBody.appendChild(parts.rows[wi].cloneNode(true));
        page.body.appendChild(whole);
        if (!overflow(page)) continue;
        page.body.removeChild(whole);
        if (page.body.children.length > 1) {
          newSheet();
          page.body.appendChild(whole);
          if (!overflow(page)) continue;
          page.body.removeChild(whole);
        }
        var idx = 0;
        var chunks = [];
        while (idx < parts.rows.length) {
          var wrap = tableWrap(parts.head);
          var tb = wrap.querySelector('tbody');
          page.body.appendChild(wrap);
          var added = 0;
          while (idx < parts.rows.length) {
            var tr = parts.rows[idx].cloneNode(true);
            tb.appendChild(tr);
            if (overflow(page)) { tb.removeChild(tr); break; }
            added += 1;
            idx += 1;
          }
          if (!added) {
            /* nothing fits: move the table to a fresh page, unless the page is already empty
               (then the row itself is taller than a page and we keep it rather than lose it) */
            if (page.body.children.length > 1) {
              page.body.removeChild(wrap);
              newSheet();
              continue;
            }
            tb.appendChild(parts.rows[idx].cloneNode(true));
            idx += 1;
          }
          chunks.push(tb);
          if (idx < parts.rows.length) newSheet();
        }
        if (chunks.length > 1) {
          var lastTb = chunks[chunks.length - 1];
          var prevTb = chunks[chunks.length - 2];
          if (lastTb.children.length === 1 && prevTb.children.length > 2) {
            lastTb.insertBefore(prevTb.lastElementChild, lastTb.firstChild);
          }
        }
        continue;
      }

      var node = splitMeta(b.node.cloneNode(true));
      if (!node) continue;
      page.body.appendChild(node);
      if (overflow(page)) {
        page.body.removeChild(node);
        newSheet();
        page.body.appendChild(node);
      }
    }

    /* the source line is the proof of where the answer came from, so it is the last
       thing on the file rather than the first. When the answer carries none, the
       material it was grounded in is named instead of the file going out bare. */
    var srcNode = null;
    if (srcBlock) srcNode = sourceLine(srcBlock.node.textContent);
    if (!srcNode && opts.source) srcNode = sourceLine('\u0627\u0644\u0645\u0635\u062f\u0631: ' + String(opts.source).trim());
    if (srcNode) {
      page.body.appendChild(srcNode);
      if (overflow(page)) {
        page.body.removeChild(srcNode);
        newSheet();
        page.body.appendChild(srcNode);
      }
    }

    /* a web font that swaps in after the first measure makes the text taller, and
       the block that was measured to fit then spills past the page edge. Move
       whatever now spills over to the top of the next page, keeping the order. */
    var grew = 0;
    function moveTrailing(srcBody, destBody) {
      var last = srcBody.lastElementChild;
      if (!last) return false;
      var isList = last.tagName === 'UL' || last.tagName === 'OL';
      if (isList && last.children.length > 1) {
        var li = last.lastElementChild;
        last.removeChild(li);
        var destList = destBody.firstElementChild;
        if (!destList || destList.tagName !== last.tagName) {
          destList = document.createElement(last.tagName);
          destBody.insertBefore(destList, destBody.firstChild);
        }
        destList.insertBefore(li, destList.firstChild);
        return true;
      }
      if (isList && last.children.length === 1) {
        var only = last.children[0];
        srcBody.removeChild(last);
        var wrap = document.createElement(last.tagName);
        wrap.appendChild(only);
        destBody.insertBefore(wrap, destBody.firstChild);
        return true;
      }
      if (srcBody.children.length < 2) return false;
      srcBody.removeChild(last);
      destBody.insertBefore(last, destBody.firstChild);
      return true;
    }

    function spillOver() {
      for (var k2 = 0; k2 < sheets.length; k2 += 1) {
        var guard = 0;
        while (overflow(sheets[k2]) && guard < 60) {
          guard += 1;
          var dest = sheets[k2 + 1];
          if (!dest) {
            if (grew >= 4) break;
            grew += 1;
            newSheet();
            dest = sheets[sheets.length - 1];
          }
          if (!moveTrailing(sheets[k2].body, dest.body)) break;
        }
      }
    }

    /* a heading or an empty list alone at the foot of a page moves over */
    function orphans() {
      for (var k = 0; k < sheets.length - 1; k += 1) {
        var last = sheets[k].body.lastElementChild;
        if (!last) continue;
        var isHeading = /^H[1-6]$/.test(last.tagName);
        var emptyList = (last.tagName === 'UL' || last.tagName === 'OL') && !last.children.length;
        if (isHeading || emptyList) {
          sheets[k + 1].body.insertBefore(last, sheets[k + 1].body.firstChild);
        }
      }
    }

    /* an English bullet inside an Arabic page is laid out right to left and its
       brackets end up on the wrong side of the phrase they belong to */
    if (opts.dir === 'rtl') {
      for (var k6 = 0; k6 < sheets.length; k6 += 1) {
        var blocks = sheets[k6].body.querySelectorAll('p,li,h4,td,th');
        for (var b6 = 0; b6 < blocks.length; b6 += 1) {
          var bt = blocks[b6].textContent || '';
          if (!bt.replace(/\s/g, '')) continue;
          if (dirFor(bt) === 'ltr') blocks[b6].classList.add('nx-ltr-block');
        }
      }
    }

    /* The image step mirrors brackets and comparison signs inside an Arabic line, so
       the signs are written plainly and a bracketed group is marked left to right. */
    if (opts.dir === 'rtl') {
      for (var k5 = 0; k5 < sheets.length; k5 += 1) {
        var w5 = document.createTreeWalker(sheets[k5].body, NodeFilter.SHOW_TEXT, null, false);
        var n5 = [];
        while (w5.nextNode()) n5.push(w5.currentNode);
        for (var i5 = 0; i5 < n5.length; i5 += 1) {
          var tx = n5[i5].nodeValue;
          if (!tx) continue;
          var nx = tx.replace(/\u2265/g, '>=').replace(/\u2264/g, '<=');
          if (nx !== tx) { n5[i5].nodeValue = nx; tx = nx; }
          /* the raster step mirrors a bracket group inside an Arabic line, and < and >
             are mirrored characters that flip in right-to-left text; both are safe
             only inside a run isolated left to right. Marks alone do not survive it. */
          if (!/\([^()]{1,120}\)|[<>]=?\s*[\d]/.test(tx)) continue;
          var frag = document.createDocumentFragment(), last = 0, mm, re2 = /\([^()]{1,120}\)|[<>]=?\s*[\d][\d.,]*\s*[A-Za-z\/%0-9]*/g;
          while ((mm = re2.exec(tx))) {
            if (mm.index > last) frag.appendChild(document.createTextNode(tx.slice(last, mm.index)));
            var sp = document.createElement('span');
            sp.className = /^[\(\[]\s*[A-Za-z]/.test(mm[0]) && mm[0].length <= 42 ? 'nx-iso nx-keep' : 'nx-iso';
            sp.textContent = mm[0];
            frag.appendChild(sp);
            last = mm.index + mm[0].length;
          }
          if (last < tx.length) frag.appendChild(document.createTextNode(tx.slice(last)));
          if (n5[i5].parentNode) n5[i5].parentNode.replaceChild(frag, n5[i5]);
        }
      }
    }

    /* each pass can push a little into the next page, so settle them together */
    for (var round = 0; round < 3; round += 1) {
      orphans();
      spillOver();
    }

    /* one Arabic sentence in an English page, or one English term in an Arabic
       sentence, must read as itself and not be reordered by the line around it */
    var RTL_RUN = /[\u0600-\u06FF][\u0600-\u06FF\u064B-\u065F\s،؛؟\u060C]*/g;
    var LTR_RUN = /[A-Za-z0-9][A-Za-z0-9A-Za-z0-9'\u2019.\-%\/+()<>\u2264\u2265=:,\s]*/g;
    function isolateRuns(sheetDir) {
      var re = sheetDir === 'rtl' ? LTR_RUN : RTL_RUN;
      var runDir = sheetDir === 'rtl' ? 'ltr' : 'rtl';
      for (var k3 = 0; k3 < sheets.length; k3 += 1) {
        var body = sheets[k3].body;
        var walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, null, false);
        var nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        for (var n = 0; n < nodes.length; n += 1) {
          var node = nodes[n];
          var text = node.nodeValue;
          if (!text || !text.replace(/\s/g, '')) continue;
          re.lastIndex = 0;
          if (!re.test(text)) continue;
          re.lastIndex = 0;
          var frag = document.createDocumentFragment();
          var last = 0, m;
          while ((m = re.exec(text))) {
            var run = m[0];
            if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
            var span = document.createElement('span');
            span.className = 'nx-iso';
            span.setAttribute('dir', runDir);
            span.textContent = run;
            frag.appendChild(span);
            last = m.index + run.length;
            if (re.lastIndex === m.index) re.lastIndex += 1;
          }
          if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
          if (node.parentNode) node.parentNode.replaceChild(frag, node);
        }
      }
    }

    /* a block keeps its own direction (set below); wrapping runs inside it fights the
       browser's own bidi, so the runs are left alone */
    var total = sheets.length;
    for (var j = 0; j < sheets.length; j += 1) {
      var fi = sheets[j].foot.querySelector('i');
      fi.setAttribute('dir', 'ltr');
      fi.textContent = (j + 1) + ' / ' + total;
    }
    return { stage: stage, sheets: sheets, bodyH: bodyH, scale: (scale || 1) };
  }

  function save(sheets, filename, onProgress) {
    var jsPDFCtor = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
    if (!jsPDFCtor || !window.html2canvas) return Promise.reject(new Error('libs'));
    var pdf = new jsPDFCtor({ unit: 'pt', format: 'a4', compress: true });
    var i = 0;
    function next() {
      if (i >= sheets.length) {
        pdf.save(filename);
        return Promise.resolve(true);
      }
      var el = sheets[i].el;
      if (onProgress) onProgress(i + 1, sheets.length);
      return window.html2canvas(el, { scale: 2, backgroundColor: '#06131d', logging: false, useCORS: true })
        .then(function (canvas) {
          var img = canvas.toDataURL('image/jpeg', 0.9);
          if (i) pdf.addPage();
          pdf.addImage(img, 'JPEG', 0, 0, 595.28, 841.89, undefined, 'FAST');
          i += 1;
          return next();
        });
    }
    return next();
  }

  function fontsReady() {
    try {
      if (document.fonts && document.fonts.ready) {
        return document.fonts.ready.then(function () { return true; }, function () { return true; });
      }
    } catch (e) {}
    return Promise.resolve(true);
  }

  function printSheets(contentRoot, opts) {
    var built = buildSheets(contentRoot, opts || {});
    var cleared = false;
    function clean() {
      if (cleared) return;
      cleared = true;
      window.removeEventListener('afterprint', clean);
      if (built.stage && built.stage.parentNode) built.stage.parentNode.removeChild(built.stage);
    }
    window.addEventListener('afterprint', clean);
    setTimeout(function () { window.print(); }, 150);
    setTimeout(clean, 120000);
    return Promise.resolve(true);
  }

  window.NXDoc = {
    build: function (contentRoot, opts) {
      /* measure only once the webfonts are in place, or the page breaks land wrong.
         The first measure can itself be what pulls the webfont in, so the sheets are
         measured again with it applied and rebuilt if a page now overflows its foot. */
      return fontsReady().then(function () {
        var first = buildSheets(contentRoot, opts || {});
        return fontsReady().then(function () {
          var grown = false;
          for (var i = 0; i < first.sheets.length; i += 1) {
            var b = first.sheets[i].body;
            if (b.scrollHeight > b.clientHeight + 1) grown = true;
          }
          if (!grown) return first;
          if (first.stage && first.stage.parentNode) first.stage.parentNode.removeChild(first.stage);
          return buildSheets(contentRoot, opts || {});
        });
      });
    },
    save: save,
    print: function (contentRoot, opts) {
      return fontsReady().then(function () { return printSheets(contentRoot, opts || {}); });
    },
    titleFor: titleFor,
    dirFor: dirFor,
    subjectOf: subjectOf,
    drop: function (built) { if (built && built.stage && built.stage.parentNode) built.stage.parentNode.removeChild(built.stage); },
    isArabic: isArabic,
    slug: slug
  };
})();
