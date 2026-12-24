"""Who lives in the Caribbean of 1680. Read by build-world-people.py.

Garments marked tint=1 are dyed per person at run time, so one tailor's
pattern serves many townsfolk.
"""
EYES = ('eyes', 'low-poly', {'cap': 400, 'rough': 0.15})
def hair(n, **k): return ('hair', n, {'cap': k.pop('cap', 2200), **k})
def brow(n='eyebrow010', **k): return ('eyebrows', n, {'cap': 200, 'gain': (1.7, 1.4, 1.2), **k})
def tache(**k): return ('clothes', 'rehmanpolanski_moustac', {'cap': 500, 'open': True, **k})
def beard(n='rehmanpolanski_beard', **k): return ('clothes', n, {'cap': 1200, 'open': True, **k})
def man(**k): return dict(dict(gender=1.0, age=0.5, muscle=0.55, weight=0.5, proportions=0.6, height=0.52), **k)
def woman(**k): return dict(dict(gender=0.0, age=0.5, muscle=0.45, weight=0.5, proportions=0.6, height=0.5, cupsize=0.5, firmness=0.6), **k)
BOOTS = ('clothes', 'culturalibre_male_boots', {'cap': 3600, 'rough': 0.55}); SHOES = ('clothes', 'shoes04', {'cap': 1000, 'rough': 0.4}); BROWNS = ('clothes', 'shoes01', {'cap': 1000, 'rough': 0.5, 'gain': (0.6, 0.55, 0.5)})
LINEN, STOCK, BUFF = '#d8cfba', '#cfc6b2', '#c9b48a'
TAN = (0.90, 0.77, 0.66); SUN = (0.82, 0.68, 0.56); PALE = (1.0, 0.92, 0.86)
BLACK, BROWN, SAND, GREY = (1.0, 0.95, 0.9), (2.0, 1.5, 1.1), (3.2, 2.4, 1.6), (4.5, 4.1, 3.5)
SKIN = lambda n, g=TAN, **k: {'name': n, 'gain': g, **k}

CAST = {
    'captain': {'hero': True, 'tris': 20000, 'body': man(age=0.52, muscle=0.66, height=0.58), 'skin': SKIN('young_caucasian_male2', (0.92, 0.80, 0.70)),
        'wear': {'stockings': '#4a4034', 'shirt': {'color': LINEN, 'v': 0.13}, 'waistcoat': '#5b2320', 'breeches': ('#3a3128', 1.3, 0.022), 'coat': {'color': '#1f2c44', 'cuff': '#8a6a2e', 'buttons': '#c9a24a', 'open': 0.07}, 'belt': '#3b2617', 'baldric': '#4a2f1c', 'hat': ('tricorn', '#1d1815', '#b8923f'), 'cravat': LINEN},
        'assets': [EYES, brow(), hair('ponytail01', gain=BROWN), BOOTS]},
    'sailor': {'bare': True, 'body': man(age=0.46, muscle=0.6), 'skin': SKIN('young_caucasian_male', SUN),
        'wear': {'stockings': '#b9ad95', 'shirt': {'color': LINEN, 'stripe': ('#3c4f6b', 'h'), 'tint': 1, 'sleeve': 1.6}, 'breeches': ('#8a7a5c', 1.45, 0.045), 'legcloth': 'canvas', 'kerchief': ('#8c2f28', 0.004), 'neck': '#2f3f5c', 'belt': '#5a3a24'},
        'assets': [EYES, beard(gain=(1.6, 1.15, 0.8)), tache(gain=(1.6, 1.15, 0.8)), brow(), hair('ponytail01', gain=SAND), BROWNS]},
    'topman': {'bare': True, 'body': man(age=0.5, muscle=0.65, race='african', height=0.56), 'skin': SKIN('young_african_male', (1, 1, 1)),
        'wear': {'stockings': '#a89c84', 'shirt': {'color': '#cfc3a8', 'v': 0.16, 'sleeve': 1.35}, 'waistcoat': '#a89a86', 'waisttint': 1, 'breeches': ('#6d6250', 1.4, 0.04), 'legcloth': 'canvas', 'neck': '#a5382c', 'belt': '#4a2f1c', 'hat': ('round', '#2b2520')},
        'assets': [EYES, beard(gain=(0.55, 0.45, 0.4)), brow('eyebrow012'), hair('short01', gain=BLACK), SHOES]},
    'docker': {'bare': True, 'body': man(age=0.5, muscle=0.8, weight=0.55, race='african', height=0.6), 'skin': SKIN('middleage_african_male', (1.05, 1, 1)),
        'wear': {'shirt': {'color': '#b9ab8c', 'v': 0.2, 'sleeve': 1.1, 'tint': 1}, 'breeches': ('#5c5344', 1.35, 0.04), 'legcloth': 'canvas', 'belt': '#7a2f28', 'sash': True, 'hat': ('straw', '#c9ad6e')},
        'assets': [EYES, hair('short01', gain=BLACK), beard(gain=(0.55, 0.45, 0.4)), brow('eyebrow012'), BROWNS]},
    'pirate': {'bare': True, 'tris': 14000, 'body': man(age=0.52, muscle=0.7, height=0.58), 'skin': SKIN('jartur69_middleage_slavic_male_with_genitals_and_beard', SUN),
        'wear': {'stockings': '#4a4034', 'shirt': {'color': '#c7bb9f', 'v': 0.2, 'puff': 1.2}, 'waistcoat': '#3a2a22', 'waistkind': 'leather', 'breeches': ('#4b3a4a', 1.25, 0.035), 'belt': '#8e2c26', 'sash': True, 'baldric': '#3a2417', 'kerchief': ('#23201f', 0.004)},
        'assets': [EYES, beard(gain=(0.55, 0.45, 0.4)), tache(gain=(0.55, 0.45, 0.4)), brow('eyebrow009'), hair('long01', gain=BLACK), BOOTS]},
    'buccaneer': {'bare': True, 'tris': 14000, 'body': man(age=0.62, muscle=0.62, weight=0.62), 'skin': SKIN('middleage_caucasian_male', SUN),
        'wear': {'stockings': '#5a4c3a', 'shirt': {'color': LINEN, 'v': 0.18}, 'breeches': ('#54432f', 1.22, 0.03), 'coat': {'color': '#8a7f70', 'cuff': '#4a3a2a', 'open': 0.10, 'tint': 1}, 'belt': '#3b2617', 'baldric': '#33211a', 'hat': ('tricorn', '#33271d'), 'neck': '#8c2f28'},
        'assets': [EYES, tache(gain=(0.8, 0.55, 0.4)), brow('eyebrow009'), hair('long01', gain=(0.9, 0.7, 0.55)), beard(gain=(0.8, 0.55, 0.4)), BOOTS]},
    'merchant': {'bare': True, 'body': man(age=0.62, muscle=0.4, weight=0.72, height=0.48), 'skin': SKIN('middleage_caucasian_male', PALE),
        'wear': {'stockings': STOCK, 'shirt': {'color': LINEN}, 'waistcoat': '#7a6238', 'waistkind': 'silk', 'breeches': ('#4a4238', 1.15, 0.02), 'coat': {'color': '#a89a86', 'cuff': '#a89a86', 'buttons': '#b99a5a', 'open': 0.06, 'tint': 1}, 'hat': ('tricorn', '#241d18'), 'cravat': LINEN},
        'assets': [EYES, tache(gain=(1.8, 1.75, 1.7)), brow(), hair('ponytail01', gain=GREY, sat=0.12), SHOES]},
    'gentleman': {'bare': True, 'body': man(age=0.5, muscle=0.45, height=0.55), 'skin': SKIN('young_caucasian_male2', PALE),
        'wear': {'stockings': '#e4dccb', 'shirt': {'color': LINEN}, 'waistcoat': '#d3c7a6', 'waistkind': 'silk', 'breeches': ('#6d5a48', 1.12, 0.016), 'legcloth': 'silk', 'coat': {'color': '#b3a698', 'kind': 'silk', 'cuff': '#d8cba8', 'buttons': '#d2ab55', 'open': 0.07, 'tint': 1}, 'hat': ('tricorn', '#1c1815', '#c9a55a'), 'cravat': '#eee8da'},
        'assets': [EYES, tache(gain=(1.6, 1.15, 0.8)), brow('eyebrow006'), hair('ponytail01', gain=SAND), SHOES]},
    'governor': {'tris': 15000, 'hero': True, 'body': man(age=0.66, muscle=0.45, weight=0.66, height=0.54), 'skin': SKIN('middleage_caucasian_male', PALE),
        'wear': {'stockings': '#ece6d8', 'shirt': {'color': LINEN}, 'waistcoat': '#b8974f', 'waistkind': 'silk', 'breeches': ('#5a1f24', 1.12, 0.016), 'legcloth': 'silk', 'coat': {'color': '#6a1c22', 'kind': 'silk', 'cuff': '#c4a052', 'buttons': '#dcb860', 'open': 0.07, 'tint': 0}, 'cravat': '#f2ede0', 'belt': '#c4a052', 'sash': True},
        'assets': [EYES, brow(), hair('faydaen_hair_1', gain=(0.75, 0.66, 0.6), sat=0.35, cap=3200), SHOES]},
    'publican': {'body': man(age=0.6, muscle=0.5, weight=0.8, height=0.5), 'skin': SKIN('middleage_caucasian_male', TAN),
        'wear': {'stockings': '#a89c84', 'shirt': {'color': LINEN, 'v': 0.1, 'sleeve': 1.25}, 'waistcoat': '#a89a86', 'waisttint': 1, 'breeches': ('#4a4035', 1.18, 0.024), 'bib': ('#cfc4aa', 'linen'), 'belt': '#4a2f1c'},
        'assets': [EYES, beard(gain=(0.7, 0.5, 0.4)), brow('eyebrow009'), beard('rehmanpolanski_moustac', gain=(0.7, 0.5, 0.4)), hair('short02', gain=(0.8, 0.7, 0.6)), SHOES]},
    'smith': {'bare': True, 'body': man(age=0.55, muscle=0.88, weight=0.58, race='african', height=0.58), 'skin': SKIN('mindfront_skin_male_african_middleage', (1, 1, 1)),
        'wear': {'stockings': '#5a4c3a', 'shirt': {'color': '#8f836c', 'v': 0.16, 'sleeve': 1.0}, 'breeches': ('#3a332a', 1.22, 0.03), 'bib': ('#5a3a22', 'leather'), 'belt': '#2d1c12', 'kerchief': ('#6d2a24', 0.004)},
        'assets': [EYES, hair('short01', gain=BLACK), beard(gain=(0.55, 0.45, 0.4)), brow('eyebrow012'), BROWNS]},
    'carpenter': {'bare': True, 'body': man(age=0.62, muscle=0.6), 'skin': SKIN('old_caucasian_male', TAN),
        'wear': {'stockings': '#8f836c', 'shirt': {'color': LINEN, 'v': 0.12, 'sleeve': 1.3}, 'waistcoat': '#a89a86', 'waisttint': 1, 'breeches': ('#544a3a', 1.2, 0.028), 'belt': '#4a2f1c', 'hat': ('round', '#4a3d2e')},
        'assets': [EYES, hair('short04', gain=GREY, sat=0.12), tache(gain=(1.7, 1.65, 1.6)), brow('eyebrow009', gain=GREY), beard(gain=(1.7, 1.65, 1.6)), BROWNS]},
    'friar': {'body': man(age=0.62, muscle=0.4, weight=0.58), 'skin': SKIN('middleage_caucasian_male', TAN), 'wear': {},
        'assets': [EYES, brow(), ('clothes', 'donitz_monk_robe', {'cap': 5000, 'rough': 0.95, 'mat': None}), BROWNS], 'robe': True},
    'soldier': {'tris': 13000, 'body': man(age=0.48, muscle=0.6, height=0.56), 'skin': SKIN('young_caucasian_male', TAN),
        'wear': {'stockings': STOCK, 'shirt': {'color': LINEN}, 'waistcoat': BUFF, 'breeches': ('#cabfa6', 1.16, 0.02), 'coat': {'color': '#c4bdb4', 'cuff': '#d8d0c0', 'buttons': '#c0b48a', 'open': 0.045, 'tint': 1}, 'belt': '#d2c5a4', 'baldric': '#d2c5a4', 'hat': ('tricorn', '#1a1614', '#d8d0bc'), 'cravat': '#d9d2c2'},
        'assets': [EYES, tache(gain=(0.8, 0.55, 0.4)), brow(), hair('ponytail01', gain=BROWN), BOOTS]},
    'fisher': {'bare': True, 'body': man(age=0.82, muscle=0.45, weight=0.42), 'skin': SKIN('old_caucasian_male', SUN),
        'wear': {'shirt': {'color': '#a9a08a', 'v': 0.15, 'sleeve': 1.35, 'tint': 1}, 'breeches': ('#6a6252', 1.35, 0.035), 'legcloth': 'canvas', 'belt': '#7a6a4a', 'hat': ('straw', '#bfa468')},
        'assets': [EYES, hair('short04', gain=GREY, sat=0.12), brow('eyebrow009', gain=GREY), beard(gain=GREY), BROWNS]},
    'beggar': {'body': man(age=0.74, muscle=0.35, weight=0.3, height=0.45), 'skin': SKIN('jartur69_old_slavic_male_with_genitals_and_beard', SUN),
        'wear': {'shirt': {'color': '#8a7c62', 'v': 0.2, 'sleeve': 1.5, 'kind': 'canvas'}, 'breeches': ('#4f4636', 1.28, 0.03), 'legcloth': 'canvas', 'shawl': '#5a5044', 'belt': '#6a5a40'},
        'assets': [EYES, brow('eyebrow009', gain=GREY), hair('short04', gain=GREY, sat=0.12)]},
    'kalinago': {'body': man(age=0.5, muscle=0.62, race='asian', height=0.5), 'skin': SKIN('young_asian_male', (0.74, 0.56, 0.44)),
        'wear': {'shirt': {'color': '#d0c09a', 'v': 0.14, 'sleeve': 0.75, 'tint': 1, 'puff': 0.5}, 'breeches': ('#a08658', 0.9, 0.03), 'legcloth': 'linen', 'belt': '#9a3b26', 'sash': True, 'neck': '#7a2f22'},
        'assets': [EYES, brow(), hair('long01', gain=BLACK)]},
    'maid': {'bare': True, 'body': woman(), 'skin': SKIN('young_caucasian_female', PALE),
        'wear': {'stockings': STOCK, 'bodice': {'color': '#a08d80', 'chemise': LINEN, 'sleeve': 0.3, 'tint': 1}, 'skirt': {'color': '#6d6250', 'apron': '#d9d0bb'}, 'kerchief': ('#e6dfce', 0.030)},
        'assets': [EYES, brow('eyebrow006'), hair('rehmanpolanski_hair_bu', gain=(1.2, 1, 0.8)), SHOES]},
    'market': {'bare': True, 'body': woman(age=0.55, weight=0.6, race='african'), 'skin': SKIN('middleage_african_female', (1, 1, 1)),
        'wear': {'bodice': {'color': LINEN, 'kind': 'linen', 'sleeve': 0.9, 'tint': 0, 'neck': 0.06}, 'skirt': {'color': '#a5988c', 'tint': 1, 'apron': '#c9b88f'}, 'kerchief': ('#c98a2c', 0.034, ('#8c2f28', 'h')), 'shawl': '#b5651f'},
        'assets': [EYES, hair('afro01', gain=BLACK), brow('eyebrow006'), SHOES]},
    'goodwife': {'bare': True, 'body': woman(age=0.78, weight=0.62, height=0.44), 'skin': SKIN('old_caucasian_female', PALE),
        'wear': {'stockings': STOCK, 'bodice': {'color': '#857a70', 'sleeve': 1.6, 'tint': 1}, 'skirt': {'color': '#4d4438', 'apron': '#c4baa2'}, 'shawl': '#6b6054', 'kerchief': ('#ddd5c0', 0.022)},
        'assets': [EYES, brow('eyebrow006', gain=GREY), hair('rehmanpolanski_hair_bu', gain=(2.7, 2.5, 2.2), sat=0.1), SHOES]},
    'lady': {'bare': True, 'tris': 14000, 'body': woman(age=0.5, height=0.54), 'skin': SKIN('young_caucasian_female2', PALE),
        'wear': {'stockings': '#ece6d8', 'bodice': {'color': '#c2b0a8', 'kind': 'silk', 'chemise': '#efe9db', 'sleeve': 0.95, 'tint': 1, 'neck': 0.10}, 'skirt': {'color': '#c2b0a8', 'kind': 'silk', 'full': 0.24, 'tint': 1, 'hem': 0.02}, 'hat': ('felt', '#2a211c', '#c9a55a')},
        'assets': [EYES, brow('eyebrow006'), hair('rehmanpolanski_hair_bu', gain=(1.5, 1.1, 0.8)), SHOES]},
    'daughter': {'hero': True, 'tris': 16000, 'body': woman(age=0.48, height=0.54, weight=0.46), 'skin': SKIN('young_caucasian_female', PALE),
        'wear': {'stockings': '#ece6d8', 'bodice': {'color': '#35567a', 'kind': 'silk', 'chemise': '#f2ede2', 'sleeve': 0.95, 'tint': 0, 'neck': 0.095}, 'skirt': {'color': '#35567a', 'kind': 'silk', 'full': 0.28, 'tint': 0, 'hem': 0.02, 'apron': '#d9c48e'}, 'belt': '#d2ab55', 'sash': True},
        'assets': [EYES, brow('eyebrow006'), hair('rehmanpolanski_hair_bu', gain=(2.0, 1.4, 0.9)), SHOES]},
    'islander': {'body': woman(age=0.5, race='asian', height=0.46), 'skin': SKIN('young_asian_female', (0.76, 0.58, 0.46)),
        'wear': {'bodice': {'color': '#d0c09a', 'kind': 'linen', 'sleeve': 0.6, 'tint': 1, 'neck': 0.06}, 'skirt': {'color': '#c4ad7c', 'kind': 'linen', 'hem': 0.24, 'full': 0.07, 'tint': 1}, 'belt': '#9a3b26', 'sash': True},
        'assets': [EYES, brow('eyebrow006'), hair('long01', gain=BLACK)]},
    'boy': {'bare': True, 'tris': 9000, 'body': dict(gender=1.0, age=0.22, muscle=0.45, weight=0.45, proportions=0.5, height=0.5), 'skin': SKIN('young_caucasian_male', TAN),
        'wear': {'stockings': STOCK, 'shirt': {'color': LINEN, 'v': 0.08, 'sleeve': 1.4}, 'waistcoat': '#a89a86', 'waisttint': 1, 'breeches': ('#5c5344', 1.2, 0.02), 'hat': ('round', '#4a3d2e')},
        'assets': [EYES, brow('eyebrow006'), hair('short02', gain=BROWN), BROWNS]},
    'girl': {'tris': 9000, 'body': dict(gender=0.0, age=0.22, muscle=0.4, weight=0.45, proportions=0.5, height=0.5, cupsize=0.0), 'skin': SKIN('young_african_female', (1, 1, 1)),
        'wear': {'stockings': STOCK, 'bodice': {'color': '#a89a86', 'sleeve': 1.2, 'tint': 1, 'neck': 0.05}, 'skirt': {'color': '#a89a86', 'tint': 1, 'hem': 0.16, 'apron': '#d9d0bb'}, 'kerchief': ('#e0d7c2', 0.02)},
        'assets': [EYES, brow('eyebrow006'), BROWNS]},
}
