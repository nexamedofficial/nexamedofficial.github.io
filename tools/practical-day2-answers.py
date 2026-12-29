#!/usr/bin/env python3
"""Split each day-2 spot's model answer into its numbered sub-answers, cropping
each one out of the deck's own answer page.

The count of sub-answers is read from the page (the printed 1) 2) 3) markers),
never assumed: a spot whose answer is one block stays one field.

usage: python3 tools/practical-day2-answers.py
"""
import json
import os
import re
import subprocess
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = '/tmp/day2build'
OUT_IMG = os.path.join(ROOT, 'assets', 'practical', 'day2')
DATA = os.path.join(ROOT, 'assets', 'data', 'practical-day2.json')

A_TOP, A_BOT, A_LEFT, A_RIGHT = 0.720, 0.968, 0.360, 0.995
PAD = 10


def lines_of(page_png):
    base = page_png[:-4]
    tsv = base + '.tsv'
    if not os.path.exists(tsv):
        subprocess.run(['tesseract', page_png, base, 'tsv'], check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    rows = []
    for line in open(tsv, encoding='utf-8').read().splitlines()[1:]:
        f = line.split('\t')
        if len(f) < 12 or f[0] != '5':
            continue
        text = f[11].strip()
        if not text:
            continue
        rows.append({'b': int(f[2]), 'p': int(f[3]), 'l': int(f[4]),
                     'left': int(f[6]), 'top': int(f[7]), 'w': int(f[8]), 'h': int(f[9]), 'text': text})
    groups = {}
    for r in rows:
        groups.setdefault((r['b'], r['p'], r['l']), []).append(r)
    out = []
    for key, words in groups.items():
        words.sort(key=lambda w: w['left'])
        out.append({'top': min(w['top'] for w in words), 'bottom': max(w['top'] + w['h'] for w in words),
                    'left': min(w['left'] for w in words), 'right': max(w['left'] + w['w'] for w in words),
                    'text': ' '.join(w['text'] for w in words)})
    out.sort(key=lambda l: l['top'])
    return out


def main():
    data = json.load(open(DATA, encoding='utf-8'))
    pages = sorted(f for f in os.listdir(TMP) if re.fullmatch(r'p-\d+\.png', f))
    report = []
    for spot in data['spots']:
        n = spot['n']
        page = os.path.join(TMP, pages[2 * n - 1])
        im = Image.open(page)
        w, h = im.size
        band = [l for l in lines_of(page)
                if l['top'] >= A_TOP * h and l['bottom'] <= A_BOT * h and l['left'] >= A_LEFT * w]
        band = [l for l in band if not re.match(r'^Marks', l['text'], re.I)]
        groups = []
        for l in band:
            # the page's own "Answer" heading shares a line with the first answer on
            # some pages: strip it rather than losing that answer
            l['text'] = re.sub(r'^Answer\b[\s:]*', '', l['text']).strip()
        band = [l for l in band if l['text']]
        for l in band:
            if re.match(r'^[1-9]\s?[).]\s*\S', l['text']) or not groups:
                groups.append([l])
            else:
                groups[-1].append(l)
        answers = []
        for i, g in enumerate(groups, 1):
            top = max(0, min(x['top'] for x in g) - PAD)
            bottom = min(h, max(x['bottom'] for x in g) + PAD)
            left = max(0, min(x['left'] for x in g) - PAD)
            right = min(w, max(x['right'] for x in g) + PAD)
            name = 'q%02d-a%d.jpg' % (n, i)
            im.crop((left, top, right, bottom)).convert('RGB').save(
                os.path.join(OUT_IMG, name), 'JPEG', quality=90, optimize=True)
            answers.append({'text': ' '.join(x['text'] for x in g), 'img': '/assets/practical/day2/' + name})
        if not answers:
            answers = [{'text': spot['answers'][0]['text'], 'img': spot['answers'][0]['img']}]
        spot['answers'] = answers
        spot['answerPage'] = spot.get('answerPage') or '/assets/practical/day2/q%02d-answer.jpg' % n
        report.append((n, len(answers), ' | '.join(a['text'][:44] for a in answers)))
    json.dump(data, open(DATA, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    for n, c, txt in report:
        print('%02d %d fields: %s' % (n, c, txt))


if __name__ == '__main__':
    main()
