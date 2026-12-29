#!/usr/bin/env python3
"""Read the Block 5 (Mycology) and Block 6 (Vaccines) books into question
records, exactly as the books print them.

    python3 tools/id1-block-books.py <book.pdf>      one book: counts and problems

The parser is what built the records appended to assets/id1-questions.js: every
stem, option, key, reason and key point comes out of the PDF. Nothing is written
by hand, and a question that cannot be read whole is reported rather than
guessed at. The book's own layout is: per lesson, question pages (numbered stems
with A-D options), then an answer-key section (a quick sheet, then one detailed
explanation per question with the correct option first and every wrong option's
reason), then a high-yield page; the block ends with a mastery mix and its key.
"""
import re
import subprocess
import sys
import json


def pages_of(pdf):
    txt = subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True, check=True).stdout
    return txt.split('\f')


HEADER_LESSON = re.compile(r'LESSON\s+(\d+)\s*[•·]')
HEADER_ANSWER = re.compile(r'(LESSON\s+(\d+)\s*[•·]\s*ANSWER KEY|ANSWER KEY\s*[•·]\s*LESSON\s*(\d+))')
HEADER_HY = re.compile(r'HIGH[\s-]*YIELD')
MASTERY = re.compile(r'MASTERY\s*MIX|BLOCK\s*\d+\s*MASTERY', re.I)


def kind_of(page):
    """Which lesson's questions or answers this page holds. The explanation
    section runs over several pages and only its first one says DETAILED
    EXPLANATIONS, so the page header is what decides, not that heading."""
    head = '\n'.join(page.splitlines()[:4])
    if 'ANSWER KEY' in head:
        m = HEADER_ANSWER.search(head)
        if m:
            return ('answers', int(m.group(2) or m.group(3)))
        if MASTERY.search(head):
            return ('answers', 'mix')
        return ('answers', None)
    if HEADER_HY.search(head):
        return ('highyield', None)
    m = HEADER_LESSON.search(head)
    if m:
        return ('questions', int(m.group(1)))
    if MASTERY.search(head):
        return ('questions', 'mix')
    return ('other', None)


def lesson_title(page):
    """The lesson's own title, taken from its question page header."""
    lines = page.splitlines()
    for i, line in enumerate(lines):
        m = re.search(r'LESSON\s+\d+\s*[•·]\s*(.+?)\s+NEXAMED EXAM BANK', line)
        if m:
            return m.group(1).strip()
    return ''


def parse_questions(page):
    """Stems and options from one question page."""
    out = []
    cur = None
    for raw in page.splitlines():
        line = raw.rstrip()
        if not line.strip():
            continue
        # a question number at the left edge, then the stem
        m = re.match(r'^\s{0,4}(\d{1,2})\s{2,}(\S.*)$', line)
        if m and not re.match(r'^\s*[A-D]\s{2,}', line):
            if cur:
                out.append(cur)
            cur = {'num': int(m.group(1)), 'stem': m.group(2).strip(), 'options': []}
            continue
        if cur is None:
            continue
        m = re.match(r'^\s{5,}([A-D])\s{2,}(\S.*)$', line)
        if m:
            cur['options'].append({'label': m.group(1), 'text': m.group(2).strip()})
            continue
        # continuation of the stem or of the last option
        if cur['options']:
            cur['options'][-1]['text'] += ' ' + line.strip()
        else:
            cur['stem'] += ' ' + line.strip()
    if cur:
        out.append(cur)
    return out


def parse_answers(page):
    """The detailed explanations: per question, its key, the right reason, every
    wrong option's reason, and the key point."""
    out = []
    cur = None
    field = None          # 'right' | 'option' | 'keypoint'
    for raw in page.splitlines():
        line = raw.rstrip()
        if not line.strip():
            continue
        m = re.match(r'^\s{1,6}(\d{1,2})\s+([A-D])\s{2,}(\S.*)$', line)
        if m:
            if cur:
                out.append(cur)
            cur = {'num': int(m.group(1)), 'key': m.group(2), 'rightText': m.group(3).strip(),
                   'right': '', 'options': [], 'keyPoint': ''}
            field = 'right'
            continue
        if cur is None:
            continue
        m = re.match(r'^\s{5,}([A-D])\s{2,}(\S.*)$', line)
        if m:
            cur['options'].append({'label': m.group(1), 'text': m.group(2).strip()})
            field = 'option'
            continue
        m = re.match(r'^\s*KEY POINT\s{2,}(\S.*)$', line)
        if m:
            cur['keyPoint'] = m.group(1).strip()
            field = 'keypoint'
            continue
        if re.match(r'^\s*KEY POINT\s*$', line):
            field = 'keypoint'
            continue
        add = ' ' + line.strip()
        if field == 'right':
            cur['right'] += add
        elif field == 'option' and cur['options']:
            cur['options'][-1]['text'] += add
        elif field == 'keypoint':
            cur['keyPoint'] += add
    if cur:
        out.append(cur)
    return out


def split_option(text):
    """'Option text — reason' -> (text, reason). The books join the two with an
    em dash; a line without one is kept whole as the option text."""
    for sep in (' — ', ' – ', ' - '):
        if sep in text:
            a, b = text.split(sep, 1)
            return a.strip(), b.strip()
    return text.strip(), ''


def build(pdf, block_value, block_label, subject_prefix):
    pages = pages_of(pdf)
    questions = {}
    answers = {}
    titles = {}
    for page in pages:
        kind, which = kind_of(page)
        if kind == 'questions':
            qs = parse_questions(page)
            if not qs:
                continue
            questions.setdefault(which, []).extend(qs)
            if isinstance(which, int) and which not in titles:
                t = lesson_title(page)
                if t:
                    titles[which] = t
        elif kind == 'answers':
            answers.setdefault(which, []).extend(parse_answers(page))

    problems = []
    records = []
    for which, qs in questions.items():
        ans = answers.get(which, [])
        if len(qs) != len(ans):
            problems.append('lesson %s: %d questions but %d explanations' % (which, len(qs), len(ans)))
        for i, q in enumerate(qs):
            a = ans[i] if i < len(ans) else None
            if len(q['options']) != 4:
                problems.append('lesson %s q%d: %d options' % (which, q['num'], len(q['options'])))
            if a is None:
                problems.append('lesson %s q%d: no answer' % (which, q['num']))
                continue
            if a['key'] not in [o['label'] for o in q['options']]:
                problems.append('lesson %s q%d: key %s not among options' % (which, q['num'], a['key']))
            rationales = []
            for opt in a['options']:
                text, reason = split_option(opt['text'])
                rationales.append({'label': opt['label'], 'reason': reason or text})
            records.append({
                'lesson': which,
                'num': q['num'],
                'stem': q['stem'].strip(),
                'options': q['options'],
                'correctLabel': a['key'],
                'right': a['right'].strip(),
                'rationales': rationales,
                'keyPoint': a['keyPoint'].strip(),
            })
    return {'records': records, 'titles': titles, 'problems': problems}


if __name__ == '__main__':
    pdf = sys.argv[1]
    info = build(pdf, '', '', '')
    print('records', len(info['records']), 'problems', len(info['problems']))
    for p in info['problems'][:20]:
        print('  PROBLEM', p)
    for t, name in sorted(info['titles'].items(), key=lambda kv: str(kv[0])):
        print('lesson', t, '->', name)
    json.dump(info, open('/tmp/parsed.json', 'w'), indent=1)
