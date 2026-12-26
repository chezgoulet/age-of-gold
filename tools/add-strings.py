"""Add translations: python3 tools/add-strings.py <file of `en|es|fr` lines>. Run extract-strings.mjs before and after."""
import json, re, sys
from pathlib import Path

R = Path(__file__).resolve().parent.parent / 'src/locales'
es, fr = (json.loads((R / f'{l}.json').read_text()) for l in ('es', 'fr'))
n = 0
holes = lambda t: set(re.findall(r'\{\d+\}', t))
for line in Path(sys.argv[1]).read_text().splitlines():
    if not line:
        continue
    p = line.split('|')
    assert len(p) == 3 and all(holes(t) == holes(p[0]) for t in p[1:]), line
    parts = [[x.strip() for x in re.split(r'<kbd>.*?</kbd>', t)] for t in p]  # the extractor sees the text between keys
    assert len({len(x) for x in parts}) == 1, f'keys differ: {line}'
    for en, a, b in zip(*parts):
        if re.search(r'[A-Za-z]', en):
            es[en], fr[en] = a, b
            n += 1
for l, d in (('es', es), ('fr', fr)):
    (R / f'{l}.json').write_text(json.dumps(d, ensure_ascii=False, indent=0))
print('added', n)
