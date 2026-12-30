#!/usr/bin/env python3
"""Build the Block 1 (Immunology) records from the 164-question book.

The book differs from Blocks 5 and 6 in three ways, and this script handles each:
  * a lesson runs over several pages and only the first carries the header, so an
    unrecognised page continues whatever the page before it was;
  * the answer key opens with a quick table of "1 A 2 B 3 C ..." lines that look
    like question headers, so explanations are only accepted in order, 1 to N;
  * the mix section is titled BLOCK MASTERY MIX.

usage: python3 tools/id1-block1-build.py [--json /tmp/id1-block1.json]
"""
import importlib.util
import json
import re
import sys

import os
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('parser', os.path.join(HERE, 'id1-block-parser.py'))
parser = importlib.util.module_from_spec(spec)
spec.loader.exec_module(parser)

PDF = os.path.join(os.path.dirname(HERE), 'assets/materials/id1/pdf',
                   'NEXAMED Immunology MCQs Block1-4566c995.pdf')

# the book's own lesson titles, ordinary case, keyed by lesson number
TITLES = {
    1: 'Antigens, Immunogens and Superantigens',
    2: 'Immunoglobulin Structure and Classes',
    3: 'Antibody Responses and Monoclonals',
    4: 'Protective Functions of Antibodies',
    5: 'Complement Pathways and Synthesis',
    6: 'Complement Functions and Regulation',
    7: 'MHC, HLA and MHC Restriction',
    8: 'Innate and Adaptive Immunity',
    9: 'Barriers of Innate Immunity',
    10: 'Toll-like Receptors and PAMPs',
    11: 'NOD-like Receptors and the Rest of Innate Immunity',
    12: 'Cytokines',
    13: 'Interferons and Their Clinical Uses',
    14: 'Active and Passive Immunity',
    15: 'Cells of the Specific Immune Response',
    16: 'Antigen Presentation and T Helper Activation',
}



# the books print their own page footer inside the text (" Nexamed • Lesson 04:
# ... 12"). It is removed at build time, here, so no block can carry it again.
FOOTER = re.compile(r'\s*Nexamed\s*[•\u2022]\s*[^•\u2022"]*?\s\d+\s*$')
STRIPPED = []


def clean(text, where):
    if not isinstance(text, str):
        return text
    out = FOOTER.sub('', text)
    if out != text:
        STRIPPED.append(where)
    return out

def assign_kinds(pages):
    """Carry the last recognised kind forward over pages whose header is blank or
    continues the same section, and stop at a high-yield page."""
    out = []
    cur = ('other', None)
    for pg in pages:
        kind = parser.kind_of(pg)
        if kind[0] in ('questions', 'answers'):
            cur = kind
        elif kind[0] == 'highyield':
            cur = ('other', None)
        out.append(cur)
    return out


def sequential(records, expected_max=None):
    """Keep only the records whose number follows the last one, so a summary table
    of '1 A 2 B' cannot masquerade as extra questions."""
    keep = []
    want = 1
    for r in records:
        if r['num'] == want:
            keep.append(r)
            want += 1
        elif r['num'] > want:
            break
    return keep


def build():
    pages = parser.pages_of(PDF)
    kinds = assign_kinds(pages)
    questions = {}
    answers = {}
    for pg, kind in zip(pages, kinds):
        if kind[0] == 'questions':
            questions.setdefault(kind[1], []).extend(parser.parse_questions(pg))
        elif kind[0] == 'answers':
            answers.setdefault(kind[1], []).extend(parser.parse_answers(pg))

    records, problems = [], []
    for lesson in sorted([k for k in questions if isinstance(k, int)]):
        qs = sequential(questions[lesson])
        ans = sequential(answers.get(lesson, []))
        title = TITLES.get(lesson, '')
        if not title:
            problems.append('lesson %d: no title' % lesson)
        if len(qs) != len(ans):
            problems.append('lesson %d: %d questions but %d explanations' % (lesson, len(qs), len(ans)))
        for q in qs:
            a = next((x for x in ans if x['num'] == q['num']), None)
            if not a:
                problems.append('lesson %d q%d: no explanation' % (lesson, q['num']))
                continue
            if len(q['options']) != 4:
                problems.append('lesson %d q%d: %d options' % (lesson, q['num'], len(q['options'])))
                continue
            rationales = {o['label']: o['text'] for o in a['options']}
            missing = [o['label'] for o in q['options'] if o['label'] != a['key'] and not rationales.get(o['label'])]
            if missing:
                problems.append('lesson %d q%d: no reason for %s' % (lesson, q['num'], ','.join(missing)))
                continue
            records.append({
                'id': 'id1-b1-l%02d-q%02d' % (lesson, q['num']),
                'block': 'Block 1',
                'source': 'Lesson %02d · %s' % (lesson, title),
                'subject': 'Block 1 · ' + title,
                'stem': clean(q['stem'], q['num']),
                'options': [{'label': o['label'], 'text': clean(o['text'], q['num'])} for o in q['options']],
                'correctLabel': a['key'],
                'explanation': {
                    'right': [clean(parser.split_option(a['rightText'])[1] or a['rightText'], q['num'])],
                    'optionRationales': [
                        {'label': o['label'], 'reason': clean(parser.split_option(rationales[o['label']])[1] or rationales[o['label']], q['num'])}
                        for o in q['options'] if o['label'] != a['key'] and rationales.get(o['label'])
                    ],
                    'keyPoints': [clean(a['keyPoint'], q['num'])],
                },
            })

    mix_q = sequential(questions.get('mix', []))
    mix_a = sequential(answers.get('mix', []))
    for q in mix_q:
        a = next((x for x in mix_a if x['num'] == q['num']), None)
        if not a or len(q['options']) != 4:
            problems.append('mix q%d: incomplete' % q['num'])
            continue
        rationales = {o['label']: o['text'] for o in a['options']}
        records.append({
            'id': 'id1-b1-mix-q%02d' % q['num'],
            'block': 'Block 1 · Mastery Mix',
            'source': 'Block Mastery Mix',
            'subject': 'Block 1 · Mastery Mix',
            'stem': clean(q['stem'], q['num']),
            'options': [{'label': o['label'], 'text': clean(o['text'], q['num'])} for o in q['options']],
            'correctLabel': a['key'],
            'explanation': {
                'right': [clean(parser.split_option(a['rightText'])[1] or a['rightText'], q['num'])],
                'optionRationales': [
                    {'label': o['label'], 'reason': clean(parser.split_option(rationales[o['label']])[1] or rationales[o['label']], q['num'])}
                    for o in q['options'] if o['label'] != a['key'] and rationales.get(o['label'])
                ],
                'keyPoints': [clean(a['keyPoint'], q['num'])],
            },
        })
    return records, problems, len(mix_q)


if __name__ == '__main__':
    recs, problems, mix_count = build()
    print('records %d (mix %d)' % (len(recs), mix_count), file=sys.stderr)
    print('footers stripped %d' % len(STRIPPED), file=sys.stderr)
    print('problems %d' % len(problems), file=sys.stderr)
    for p in problems[:20]:
        print('  ' + p, file=sys.stderr)
    if '--json' in sys.argv:
        path = sys.argv[sys.argv.index('--json') + 1]
        open(path, 'w').write(json.dumps(recs, ensure_ascii=False))
        print('wrote ' + path, file=sys.stderr)
