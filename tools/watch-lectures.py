#!/usr/bin/env python3
"""Watch the site's lecture lists for rows that still have no summary.

Scans every theory/<subject>/index.html for lecture rows (button.asm-item with a
data-video), records subject, doctor list, row number, title, video id and whether
the row carries an asm-slides summary link, and compares that against the stored
manifest. A row that is in the page but not in the manifest is NEW; a video row
with no asm-slides link is UNSUMMARISED.

    python3 tools/watch-lectures.py            # report, do not write
    python3 tools/watch-lectures.py --update    # report and store the new manifest

Exit codes: 0 nothing new and nothing missing, 1 new rows, 2 unsummarised rows
only, 3 both.
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = Path(__file__).resolve().parent / "lecture-manifest.json"
ROW = re.compile(r'<li><button[^>]*class="asm-item"[^>]*data-video="([^"]+)"[^>]*data-title="([^"]*)"[^>]*>.*?</li>', re.S)
NUM = re.compile(r'asm-num">\s*([0-9]+)')
LIST = re.compile(r'<ol class="asm-list" data-doc="(\d+)"')


def scan():
    out = []
    for page in sorted((ROOT / "theory").glob("*/index.html")):
        subject = page.parent.name
        text = page.read_text(errors="ignore")
        marks = [(m.start(), m.group(1)) for m in LIST.finditer(text)]
        for m in ROW.finditer(text):
            doctor = None
            for pos, doc in marks:
                if pos < m.start():
                    doctor = doc
            num = NUM.search(m.group(0))
            out.append({
                "subject": subject,
                "doctor": doctor,
                "row": num.group(1) if num else None,
                "title": m.group(2).replace("&amp;", "&"),
                "video": m.group(1),
                "summary": "asm-slides" in m.group(0),
            })
    return out


def key(r):
    return f'{r["subject"]}|{r["doctor"]}|{r["video"]}'


def main():
    rows = scan()
    old = {}
    if MANIFEST.exists():
        old = {key(r): r for r in json.loads(MANIFEST.read_text())["rows"]}
    new = [r for r in rows if key(r) not in old]
    missing = [r for r in rows if not r["summary"]]
    print(f"rows on the site: {len(rows)}  with a summary: {len(rows) - len(missing)}  without: {len(missing)}")
    if old:
        print(f"new rows since the manifest: {len(new)}")
        for r in new:
            print(f"  NEW  {r['subject']} doc{r['doctor']} row {r['row']}: {r['title']}  video {r['video']}  summary={r['summary']}")
    by_subject = {}
    for r in missing:
        by_subject.setdefault((r["subject"], r["doctor"]), []).append(r["row"])
    for (s, d), nums in sorted(by_subject.items()):
        print(f"  missing: {s} doc{d} rows {','.join(n for n in nums if n)} ({len(nums)})")
    if "--update" in sys.argv:
        MANIFEST.write_text(json.dumps({"rows": rows}, indent=1))
        print(f"manifest written: {MANIFEST} ({len(rows)} rows)")
    if new and missing:
        return 3
    if new:
        return 1
    if missing:
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
