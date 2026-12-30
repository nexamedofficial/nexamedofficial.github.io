#!/usr/bin/env python3
"""Publish the two Blood papers: crop each figure out of the source PDF and write
the papers in the typed-book shape the practical generator reads.

  python3 tools/build-blood-papers.py

medscope spots carry {page, rect, pageSize}; the figure is cropped from that page.
note2 spots carry no figures at all — the source is a text-only answer sheet — so
those spots have no image and none is invented.
"""
import json
import os
import subprocess
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = '/tmp/bloodbuild'
DPI = 150
PAD = 14  # points of breathing room around the figure


def render(pdf, pages_needed, prefix):
    os.makedirs(TMP, exist_ok=True)
    for p in pages_needed:
        out = os.path.join(TMP, '%s-%02d.png' % (prefix, p))
        if not os.path.exists(out):
            subprocess.run(['pdftoppm', '-r', str(DPI), '-png', '-f', str(p), '-l', str(p), pdf,
                            os.path.join(TMP, '%s-%02d' % (prefix, p))], check=True)
            # pdftoppm pads the page number; normalise the name
            for f in os.listdir(TMP):
                if f.startswith('%s-%02d-' % (prefix, p)) and f.endswith('.png'):
                    os.replace(os.path.join(TMP, f), out)
    return {p: os.path.join(TMP, '%s-%02d.png' % (prefix, p)) for p in pages_needed}


def build_medscope(src, pdf):
    data = json.load(open(src, encoding='utf-8'))
    spots = data['spots']
    need = sorted({s['figure']['page'] for s in spots if s.get('figure')})
    pages = render(pdf, need, 'ms')
    out_dir = os.path.join(ROOT, 'assets', 'practical', 'medscope')
    os.makedirs(out_dir, exist_ok=True)
    built = []
    for s in spots:
        images = []
        fig = s.get('figure')
        if fig:
            im = Image.open(pages[fig['page']])
            scale = im.size[0] / float(fig['pageSize'][0])
            x, y, w, h = fig['rect']
            box = (max(0, int((x - PAD) * scale)), max(0, int((y - PAD) * scale)),
                   min(im.size[0], int((x + w + PAD) * scale)), min(im.size[1], int((y + h + PAD) * scale)))
            crop = im.crop(box)
            name = 'spot%02d-figure.jpg' % s['n']
            crop.convert('RGB').save(os.path.join(out_dir, name), 'JPEG', quality=88, optimize=True)
            images.append('/assets/practical/medscope/' + name)
        built.append({
            'subject': s.get('subject') or '',
            'n': s['n'],
            'section': s.get('section') or '',
            'title': s.get('title') or ('Spot %d' % s['n']),
            'questions': s['questions'],
            'answers': s['answers'],
            **({'note': s['note']} if s.get('note') else {}),
            'marks': s.get('marks') or 3,
            'images': images,
        })
    paper = {'source': data.get('source') or os.path.basename(pdf),
             'title': data.get('title') or 'Medscope Blood Practical MCQ',
             'titleSource': data.get('titleSource') or '',
             'spots': built}
    out = os.path.join(ROOT, 'assets', 'data', 'practical-medscope.json')
    json.dump(paper, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    figs = sum(1 for b in built if b['images'])
    print('medscope: %d spots, %d figures cropped, no figure on %d' % (len(built), figs, len(built) - figs))
    return out


def build_note2(src):
    data = json.load(open(src, encoding='utf-8'))
    built = []
    for s in data['spots']:
        built.append({
            'subject': s.get('subject') or '',
            'n': s['n'],
            'section': s.get('section') or '',
            'title': s.get('title') or ('Spot %d' % s['n']),
            'questions': s['questions'],
            'answers': s['answers'],
            'marks': s.get('marks') or 3,
            'images': [],
        })
    paper = {'source': data.get('source') or 'c-note2.pdf',
             'title': data.get('title') or 'Practical Exam Blood',
             'titleSource': data.get('titleSource') or '',
             'spots': built}
    out = os.path.join(ROOT, 'assets', 'data', 'practical-note2.json')
    json.dump(paper, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('note2: %d spots, no figures in the source' % len(built))
    return out


if __name__ == '__main__':
    build_medscope('/downloads/medscope-blood-practical-mcq-cb90216b.json',
                   '/downloads/c-Medscope_Blood_Practical_MCQ-4fd86385.pd-a08c5769.pdf')
    build_note2('/downloads/note2-practical-exam-blood-342958c1.json')
