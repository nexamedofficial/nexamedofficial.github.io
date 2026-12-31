# The standing rule for lecture summaries on the NEXAMED site

Owner's words (via main, 23:12): «أي محاضرة تنزل على الموقع، يتعمل لها ملخص على طول بنفس الطريقة دي.»
Any lecture that goes up on the site gets a summary made for it straight away, in the same way as the ones
already built.

Main, 00:58: «كل المواد وكل الكتب وكل محاضرة على الموقع» — every doctor's list counts, not only the first.
Dr Eman Nabil and Dr Nada Gaber (Nebras) are in scope exactly like Dr Ahmed Sami, same design, same rules.

## What "the same way" means

1. One PDF per row of the subject's lecture list, built with the Lecture 01 book design: cover art, gold rule,
   dark green title band, LECTURE / SUBJECT / SECTIONS / SOURCE strip, IN THIS LECTURE cards, cream section heads
   with SECTION NN at the right, dark FIGURE cards, the same footer. No exceptions, for any subject, any book,
   any doctor.
2. Content comes from that row's own deck in `assets/materials/<subject>/pdf/`. Every sentence is checked against
   the deck. Match the deck to the row **before** building: one deck can cover several rows (split it by its own
   section headings, one file per row, never renumber) and a series may have decks under a different numbering
   (Dr Eman Nabil's decks are named `NEXAMED-Histology-Lecture-NN-<topic>.pdf`). If no matching deck exists, say
   so and do not invent a source.
3. Figures are set in type from the deck's own content, at 800 units wide. No crops, no handwriting. A figure
   header band is 50 units tall with the title at y=24 and the subtitle at y=40; a legend box beats inline labels.
4. Each file is gs-compressed and linearised (`/prepress`, JPEG q88, subset fonts, `qpdf --linearize`) and lands
   around 250 KB.
5. Publish = copy to `assets/materials/<subject>/pdf/NEXAMED-Summary-<Subject>-Lecture-NN.pdf`, add the
   `asm-slides` Summary link to that row in `theory/<subject>/index.html`, and append the `chap-card` to the
   summaries block in `mind-maps/<subject>/index.html`. Never renumber rows.
6. Verify from the served bytes at https://nexamedofficial.github.io (200 + exact byte size + `cmp` against the
   repo copy + both links present), never from a commit hash. A Pages build takes 4-6 minutes and the repo's
   updates bot pushes right after mine and restarts it, so poll with a cache-buster.
7. Announcements stay under the hold in `/downloads/.push/`. This job never writes announcement copy and never
   creates `HOLD_OFF`.

8. Ranges are written ascending, smallest first. The owner decided this (via main, 2:24): ««6 - 4» ده مدى مقلوب
   بسبب اتجاه الكتابة. اكتبه «٤–٦» تصاعدي، وطبّق نفس القاعدة على كل مدى في كل ملخص: الأصغر الأول.» A deck that
   prints a range right-to-left is a text-direction artefact, not a different fact: write 4 - 6, not 6 - 4.
   Check every built file for reversed ranges before publishing.

9. A deck section that has no row of its own on the site goes into the nearest row as an opening intro, and the
   file says so in its header. It is never left out, and it never becomes a row of its own. The owner decided this
   (via main, 3:16): «نفس القاعدة من دلوقتي: أي قسم في أي ديك ملوش صف على الموقع، يدخل مقدمة في أقرب صف ليه — مش
   يتساب برة.» Applied first to row 21 (Simple epithelium), where sections 01 and 02 open the file ahead of the
   mapped 03 to 06, and earlier in the same shape to row 15.

## Pipeline

    cd /downloads/pdfwork-l1/book
    python3 mk.py --tmpl ../lectures/<key>/<key>.tmpl.html --out ../lectures/<key>/<key>.book.html
    python3 build_book_pdf.py --content ../lectures/<key>/<key>.book.html --out build/<key>.pdf --k 7
    gs -q -dNOPAUSE -dBATCH -sDEVICE=pdfwrite -dPDFSETTINGS=/prepress -dAutoFilterColorImages=false \
       -dColorImageFilter=/DCTEncode -dJPEGQ=88 -dDownsampleColorImages=false -dSubsetFonts=true \
       -dEmbedAllFonts=true -dCompatibilityLevel=1.5 -sOutputFile=/tmp/opt.pdf build/<key>.pdf
    qpdf --linearize /tmp/opt.pdf /downloads/NEXAMED-...-summary.pdf
    pdftoppm -r 100 -png <final>.pdf /tmp/p        # then inspect every page as pixels

`--k 7` is the default: `--k 6` leaves a two-bullet tail page on files of this length, `--k 10` leaves orphans.
`build_book_pdf.py` groups only *consecutive* `<li>` atoms into one list, so a figure between two bullets breaks
the list; `<!--block-->` is a hard break only when the page already has content, and a trailing one adds a page.

Figures are self-contained python scripts that write SVGs to `book/figs/`, one file per figure, palette
GREEN `#1f5c4a`, DARK `#0c3b31`, GOLD `#b8862b`, INK `#1d3b32`, MUTE `#5d6f66`, font `Manrope, sans-serif`.
The template uses `@@FIG_KEY_NAME@@`; `mk.py` maps it to `figs/fig-key-name.svg`.

## Watching for new lectures

`tools/watch-lectures.py` scans every `theory/<subject>/index.html` for lecture rows (video id, doctor list, row
number, title, whether the row has a summary link) and diffs them against `tools/lecture-manifest.json`.

    python3 tools/watch-lectures.py            # report only
    python3 tools/watch-lectures.py --update    # report and store the new manifest

A row that is on the page but not in the manifest is a **new lecture**: build its summary to this rule, publish,
verify, then run with `--update`. Run it hourly. Exit 1 means a new row appeared, 2 means rows without summaries
remain, 3 means both.

## Order of work (main, 23:14 and 00:58)

embryology → the rest of histology, i.e. Dr Eman Nabil (37) and Dr Nada Gaber (15) → anatomy → tropical →
CNS (from the video's own audio, because no decks exist; report the quality gap) → physiology (only on the
owner's word, row or topic).

Done so far: Dr Ahmed Sami's histology list, 20 of 20 (rows 05-24), all live and verified.

Held: rows 06-09 of the biochemistry set are built and unpublished until the owner says where they go.

## Log

- h05 cell membrane — 500a0e2f · h06 vesicular transport — 36de06cf · h07 organelles 1 — fc305e4f
- h08 organelles 2 — 4ec50d29 · h09 organelles 3 — dd083129 · h10 cytoskeleton and centrosome — 72d9eadf
- h11 intercellular junctions — bb11de0b · h12 cell cycle — 4178e2ff · h13 cell division — 2a35055d
- h14 proliferation and differentiation — 02de5ee6 · h15 simple epithelium — b763816a · h16 glandular epithelium — 4291d052
- h17 epithelial polarity — 5f805b91 · h18 lateral specialization — f9bcaea2 · h19 connective tissue fibers — ab903c0d
- h20 connective tissue cells — facd523a · h21 types of connective tissue — 138eeeca
- Eman rows 11 to 21 (histology, Dr Eman tab) are live: 11 c97100df · 12 c49f8b69 · 13 fd2c2cc3 · 14 602dfb8a ·
  15 62541727 · 16 4386a75d · 17 916ff973 · 18 ad6382cd · 19 58b35e0f · 20 43288f29 · 21 82ebb8cd
- h22 skin epidermis — 8d621fa2 · h23 the dermis — ec9d39f3 · h24 skin appendages — c9e8b209
- Each folder `lectures/<key>/` holds the template, the source text and a `state.md` with the deck used, the
  figures, the fixes made, the page and word counts and the publish targets.

## The figure caption (decision of the owner, via main, 05:56)

The reference book for lecture 01 carries ONE caption above a figure: the dark bar with the figure
title, then the drawing. Our figures were built with a second title bar inside the drawing itself,
so every figure carries two titles. The owner wants the reference exactly: one caption, above the
figure, nothing inside it.

Do NOT fix this one file at a time. It is one batch, run after all the content is finished:
remove the `head(...)` call from every figure script (`/tmp/hE*figs.py`, `/tmp/em*figs.py`,
`/tmp/aN0*figs.py`, and the tropical and CNS scripts), rebuild each lecture with
`build_book_pdf.py --k 0`, re-inspect every page as pixels, re-push, and verify served bytes.
Until that batch runs, new lectures keep the current double-bar style so the site stays uniform.

## Figures: one caption, above the figure

The reference book has a single caption line above each figure. Every figure SVG must therefore be
built without its own internal title band; the caption comes from the template markup:

    <div class="figure"><div class="cap">Figure N : Title</div><div class="figbox">@@FIG_KEY@@</div></div>

Figures made before this rule carry a second title band inside the SVG (a dark rectangle 50 units high
plus a title and a subtitle). `tools/strip-figure-head.py` removes that band and moves the viewBox down
by 50 units, so the drawing is not left with an empty strip. Run it with no arguments to dry-run and
list what it would change, then with `--apply`. After stripping any figure, rerun mk.py for every
lecture that uses it: mk.py inlines the SVGs, so a stale .book.html keeps the old drawing.

The one exception is figures whose title band is part of a different design (a light band drawn in
Carlito rather than the dark Manrope band). Those are left alone and listed in the batch report.

## Lectures that exist only as a video (CNS)

Some rows on the site have a video and no deck. For those the lecture's own audio is the source of
truth. Where the audio comes from, in order: the owner's own recording of the lecture first, then the
video's own audio, and a book or OCR text of the subject alongside either one as an assistant only.
Pulling audio off YouTube is a temporary exception, never the standing method: it breaks YouTube's
terms even for the owner's own lecture, so it is used only until his own recording is available, and
each lecture built that way says so in its state file. The audio is the only thing a summary may be built from; a book or OCR text of the subject is
allowed as an assistant for terminology, spelling and the order of topics, and nothing else. A fact
that is not in the video does not go into the summary even when the book states it clearly. Say in the
report which parts of the audio were unclear and what had to be left out because of it.
