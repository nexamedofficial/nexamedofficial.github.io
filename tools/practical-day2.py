#!/usr/bin/env python3
"""Build the Practical Exam day 2 paper for the NEXAMED practical engine.

The deck is a scan with no text layer: each question takes two pages, the first
with the question panel, the second with the same panel plus the answer. For each
spot we crop the question panel and the answer block from the answer page, so the
model answer shown is the deck's own page, word for word. OCR text is kept only
to auto-match what the student writes; it is never displayed.

usage: python3 tools/practical-day2.py "<deck>.pdf"
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_JSON = os.path.join(ROOT, 'assets', 'data', 'practical-day2.json')
IMG_DIR = os.path.join(ROOT, 'assets', 'practical', 'day2')
TMP = '/tmp/day2build'

# fractional crop boxes, measured on the deck's own page (1429x804 reference)
Q_BOX = (0.388, 0.180, 0.948, 0.700)   # question panel: specimen image + the questions
A_BOX = (0.385, 0.725, 0.948, 0.965)   # answer block: the deck's answer text

SUBJECTS = [(1, 8, 'Anatomy'), (9, 16, 'Histology'), (17, 18, 'Physiology'),
            (19, 22, 'Biochemistry'), (23, 25, 'Clinical')]


def subject_for(n):
    for lo, hi, name in SUBJECTS:
        if lo <= n <= hi:
            return name
    return 'Clinical'


def main(pdf):
    os.makedirs(TMP, exist_ok=True)
    os.makedirs(IMG_DIR, exist_ok=True)
    # render every page once at 200 dpi
    subprocess.run(['pdftoppm', '-r', '200', '-png', pdf, os.path.join(TMP, 'p')], check=True)
    pages = sorted(f for f in os.listdir(TMP) if re.fullmatch(r'p-\d+\.png', f))
    if len(pages) != 50:
        raise SystemExit('expected 50 pages, found %d' % len(pages))

    from PIL import Image
    spots = []
    for n in range(1, 26):
        ans_page = pages[2 * n - 1]          # the second page of the pair
        src = Image.open(os.path.join(TMP, ans_page))
        w, h = src.size
        q = src.crop((int(Q_BOX[0] * w), int(Q_BOX[1] * h), int(Q_BOX[2] * w), int(Q_BOX[3] * h)))
        a = src.crop((int(A_BOX[0] * w), int(A_BOX[1] * h), int(A_BOX[2] * w), int(A_BOX[3] * h)))
        qname = 'q%02d-question.jpg' % n
        aname = 'q%02d-answer.jpg' % n
        q.convert('RGB').save(os.path.join(IMG_DIR, qname), 'JPEG', quality=88, optimize=True)
        a.convert('RGB').save(os.path.join(IMG_DIR, aname), 'JPEG', quality=88, optimize=True)

        # the answer lines, from OCR, used only for auto-matching
        txt = os.path.join(TMP, ans_page + '.txt')
        lines = []
        if os.path.exists(txt):
            raw = [l.strip() for l in open(txt, encoding='utf-8').read().splitlines()]
            grab = False
            for l in raw:
                if not l:
                    continue
                if re.match(r'^Answer\b', l, re.I):
                    grab = True
                    l = re.sub(r'^Answer\b[:\s]*', '', l)
                    if l:
                        lines.append(l)
                    continue
                if re.match(r'^Marks\b', l, re.I):
                    break
                if grab:
                    lines.append(l)
        answers = []
        for l in lines:
            l = re.sub(r'^[)\s]*', '', l).strip()
            if not l or len(l) < 2:
                continue
            answers.append({'text': l})
        if not answers:
            answers = [{'text': ''}]
        spots.append({
            'id': 'd2-%02d' % n,
            'subject': subject_for(n),
            'n': n,
            'images': ['/assets/practical/day2/' + qname],
            'answers': [{'text': a2['text'], 'img': '/assets/practical/day2/' + aname} for a2 in answers[:1]],
            'answerImg': '/assets/practical/day2/' + aname,
            'answerLines': [a2['text'] for a2 in answers]
        })
        print(n, subject_for(n), len(answers), 'answer lines')

    data = {'source': os.path.basename(pdf), 'title': 'Practical Exam day 2', 'spots': spots}
    with open(OUT_JSON, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print('wrote', OUT_JSON, len(spots), 'spots')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '/downloads/Medicine practical exam day 2-1fsZRJGV-2cf94a18.pdf')
