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
    es[p[0]], fr[p[0]] = p[1:]
    n += 1
for l, d in (('es', es), ('fr', fr)):
    (R / f'{l}.json').write_text(json.dumps(d, ensure_ascii=False, indent=0))
print('added', n)
