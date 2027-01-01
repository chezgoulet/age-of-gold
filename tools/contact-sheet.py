"""Several screenshots on one sheet: uv run --with pillow==12.0.0 python -I tools/contact-sheet.py <dir> <out.jpg> name1,name2"""
import sys
from pathlib import Path
from PIL import Image

d, names = Path(sys.argv[1]), sys.argv[3].split(',')
w = 960 if len(names) < 5 else 760
h = w * 9 // 16
sheet = Image.new('RGB', (w * 2, h * ((len(names) + 1) // 2)))
for i, k in enumerate(names):
    sheet.paste(Image.open(d / f'{k}.jpg').convert('RGB').resize((w, h)), (i % 2 * w, i // 2 * h))
sheet.save(sys.argv[2], quality=88)
