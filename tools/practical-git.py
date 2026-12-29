#!/usr/bin/env python3
"""Read the GIT practical book into assets/data/practical-git.json and its
pictures into assets/practical/git/.

    python3 tools/practical-git.py "<the book>.pdf"

Then: node tools/gen-practical-git.mjs   (writes practical/git/index.html)

Every question, answer, note, spot number and section on the page comes from
the book through this file; nothing is retyped. The pictures are the book's own
images, taken from the page each one sits on and given to the spot heading
above it.
"""

import json
import os
import re
import subprocess
import sys

import pymupdf

PDF = sys.argv[1] if len(sys.argv) > 1 else '/downloads/GIT Practical 1 day 2030-a705f14b.pdf'
OUT_JSON = 'assets/data/practical-git.json'
IMG_DIR = 'assets/practical/git'

SUBJECTS = ['Histology', 'Anatomy', 'Physiology', 'Biochemistry']


BIDI = re.compile('[\u200e\u200f\u202a-\u202e\u2066-\u2069]')


def clean(line):
    return BIDI.sub('', line).strip()


def page_texts(doc):
    return [p.get_text('text') for p in doc]


def parse_questions(pages, subjmap):
    """subject -> list of spots with section, number, sub-questions."""
    out = {}
    subject = None
    section = ''
    spot = None
    for pno, page in enumerate(pages, start=1):
        page_subject = subjmap.get(pno)
        lines = [l.rstrip() for l in page.splitlines()]
        for i, line in enumerate(lines):
            s = clean(line)
            if not s:
                continue
            m = re.match(r'^(Histology|Anatomy|Physiology|Biochemistry)\s*[—-]\s*Questions$', s)
            if m:
                subject = m.group(1)
                section = ''
                spot = None
                continue
            if re.match(r'^(Histology|Anatomy|Physiology|Biochemistry)\s*[—-]\s*Answers$', s):
                subject = None
                spot = None
                continue
            if page_subject:
                subject = page_subject
            if subject is None:
                continue
            m = re.match(r'^Spot\s+(\d+)\s*$', s)
            if m:
                spot = {'n': int(m.group(1)), 'section': section, 'questions': []}
                out.setdefault(subject, []).append(spot)
                continue
            m = re.match(r'^([A-D])\.\s*(.*)$', s)
            if m and spot is not None:
                spot['questions'].append({'label': m.group(1), 'text': m.group(2).strip()})
                continue
            if spot is None:
                # the line just above a "Spot" heading is the section title
                nxt = next((x.strip() for x in lines[i + 1:] if x.strip()), '')
                if re.match(r'^Spot\s+\d+\s*$', nxt):
                    section = s
                continue
            # a continuation line of the last sub-question
            if spot['questions']:
                q = spot['questions'][-1]
                if q['text'] and not re.match(r'^\d+\s*/\s*\d+$', s):
                    q['text'] += ' ' + s
    return out


def parse_answers(pages, subjmap):
    out = {}
    subject = None
    spot = None
    for pno, page in enumerate(pages, start=1):
        page_subject = subjmap.get(pno)
        for line in page.splitlines():
            s = clean(line)
            if not s:
                continue
            m = re.match(r'^(Histology|Anatomy|Physiology|Biochemistry)\s*[—-]\s*Answers$', s)
            if m:
                subject = m.group(1)
                spot = None
                continue
            if page_subject:
                if page_subject != subject:
                    spot = None
                subject = page_subject
            m = re.match(r'^Spot\s+(\d+)\s*(?:·\s*(.*))?$', s)
            if m and subject:
                spot = {'n': int(m.group(1)), 'title': (m.group(2) or '').strip(),
                        'answers': [], 'note': ''}
                out.setdefault(subject, []).append(spot)
                continue
            if not subject or spot is None:
                continue
            m = re.match(r'^([A-D])\.\s*(.*)$', s)
            if m:
                spot['answers'].append({'label': m.group(1), 'text': m.group(2).strip()})
                continue
            if re.match(r'^\d+\s*/\s*\d+$', s):
                continue
            if re.search(r'[\u0600-\u06FF]', s):
                spot['note'] = (spot['note'] + ' ' + s).strip()
            elif spot['answers']:
                a = spot['answers'][-1]
                a['text'] = (a['text'] + ' ' + s).strip()
            else:
                spot['note'] = (spot['note'] + ' ' + s).strip()
    return out


def subject_map(doc):
    """page number -> subject, carried forward from each subject's header page."""
    out = {}
    current = None
    for pno, page in enumerate(doc, start=1):
        for line in page.get_text('text').splitlines():
            m = re.match(r'^(Histology|Anatomy|Physiology|Biochemistry)\s*[—-]\s*(Questions|Answers)$', clean(line))
            if m:
                current = m.group(1)
                break
        out[pno] = current
    return out


def extract_images(doc, questions):
    global SUBJ_OF_PAGE
    SUBJ_OF_PAGE = subject_map(doc)
    """Each picture on a question page belongs to the spot heading above it."""
    os.makedirs(IMG_DIR, exist_ok=True)
    made = []
    for pno, page in enumerate(doc, start=1):
        heads = []
        for b in page.get_text('blocks'):
            txt = (b[4] or '').strip()
            m = re.match(r'^Spot\s+(\d+)\s*$', txt.split('\n')[0].strip())
            if m:
                heads.append((b[1], int(m.group(1))))
        if not heads:
            continue
        heads.sort()
        subject = SUBJ_OF_PAGE.get(pno)
        pics = []
        for img in page.get_images(full=True):
            xref = img[0]
            try:
                rects = page.get_image_rects(xref)
            except Exception:
                rects = []
            for r in rects:
                pics.append((r.y0, xref, r))
        pics.sort(key=lambda t: t[0])
        for y, xref, rect in pics:
            owner = None
            for hy, hn in heads:
                if hy <= y + 2:
                    owner = hn
            if owner is None:
                continue
            base = pymupdf.Pixmap(doc, xref)
            if base.n - base.alpha >= 4:
                base = pymupdf.Pixmap(pymupdf.csRGB, base)
            name = '%s-%02d-%d.png' % (subject.lower(), owner, len([m for m in made if m[0] == subject and m[1] == owner]) + 1)
            path = os.path.join(IMG_DIR, name)
            base.save(path)
            made.append((subject, owner, name))
    return made


def main():
    doc = pymupdf.open(PDF)
    pages = page_texts(doc)
    subjmap = subject_map(doc)
    q = parse_questions(pages, subjmap)
    a = parse_answers(pages, subjmap)
    images = extract_images(doc, q)
    problems = []
    spots = []
    for subject in SUBJECTS:
        qs = q.get(subject, [])
        ans = {x['n']: x for x in a.get(subject, [])}
        for spot in qs:
            got = ans.get(spot['n'])
            if not got:
                problems.append('%s spot %d: no answers' % (subject, spot['n']))
                continue
            if len(got['answers']) != len(spot['questions']):
                problems.append('%s spot %d: %d questions, %d answers' % (
                    subject, spot['n'], len(spot['questions']), len(got['answers'])))
            pics = [n for (s, n, name) in images if s == subject and n == spot['n'] for n in [name]]
            spots.append({
                'subject': subject,
                'n': spot['n'],
                'section': spot['section'],
                'title': got['title'],
                'questions': spot['questions'],
                'answers': got['answers'],
                'note': got['note'],
                'images': ['/assets/practical/git/' + name for name in pics],
                'marks': len(spot['questions']),
            })
    json.dump({'source': 'GIT Practical 1 day 2030', 'spots': spots}, open(OUT_JSON, 'w'),
              ensure_ascii=False, indent=1)
    print('spots', len(spots))
    for subject in SUBJECTS:
        n = len([s for s in spots if s['subject'] == subject])
        print(' ', subject, n)
    print('images', len(images))
    print('problems', len(problems))
    for p in problems[:15]:
        print('  ', p)


if __name__ == '__main__':
    main()
