#!/usr/bin/env python3
"""Cut the Caribbean out of Natural Earth's 1:10m land (public domain) for src/data/coast.json.

usage: python3 -I tools/build-coasts.py <ne_10m_land.geojson> <ne_10m_minor_islands.geojson>
"""
import json, os, sys

BOX = (-99.4, 6.0, -57.8, 33.6)   # a little more than the chart, so no shore ends inside it
TOL, LEAST = 0.012, 0.004         # degrees; square degrees


def clip(ring):
    for axis, edge, keep in ((0, BOX[0], 1), (0, BOX[2], -1), (1, BOX[1], 1), (1, BOX[3], -1)):
        out = []
        for i, b in enumerate(ring):
            a = ring[i - 1]
            ina, inb = (a[axis] - edge) * keep >= 0, (b[axis] - edge) * keep >= 0
            if ina != inb:
                t = (edge - a[axis]) / (b[axis] - a[axis])
                out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
            if inb:
                out.append((b[0], b[1]))
        ring = out
        if len(ring) < 3:
            return []
    return ring


def thin(p):
    """Douglas-Peucker without recursion."""
    keep, todo = {0, len(p) - 1}, [(0, len(p) - 1)]
    while todo:
        i, j = todo.pop()
        ax, ay = p[i]; dx, dy = p[j][0] - ax, p[j][1] - ay; l2 = dx * dx + dy * dy
        best, at = TOL, None
        for k in range(i + 1, j):
            px, py = p[k][0] - ax, p[k][1] - ay
            t = max(0, min(1, (px * dx + py * dy) / l2)) if l2 else 0
            d = ((px - dx * t) ** 2 + (py - dy * t) ** 2) ** 0.5
            if d > best: best, at = d, k
        if at: keep.add(at); todo += [(i, at), (at, j)]
    return [p[i] for i in sorted(keep)]


area = lambda r: abs(sum(r[i - 1][0] * q[1] - q[0] * r[i - 1][1] for i, q in enumerate(r))) / 2
rings = []
for path in sys.argv[1:]:
    with open(path) as f: world = json.load(f)
    for q in world['features']:
        g = q['geometry']
        for poly in (g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]):
            for ring in poly:  # holes come too: the even-odd rule opens them again
                r = clip([(float(a[0]), float(a[1])) for a in ring[:-1]])
                if r and area(r) >= LEAST:
                    far = max(range(len(r)), key=lambda i: (r[i][0] - r[0][0]) ** 2 + (r[i][1] - r[0][1]) ** 2)
                    rings.append(thin(r[:far + 1])[:-1] + thin(r[far:] + r[:1])[:-1])
rings.sort(key=area, reverse=True)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'data', 'coast.json')
with open(out, 'w') as f:
    json.dump({'source': 'Natural Earth 1:10m land and minor islands (public domain); tools/build-coasts.py', 'rings': [[round(v, 3) for p in r for v in p] for r in rings]}, f, separators=(',', ':'))
print(len(rings), 'coasts,', sum(map(len, rings)), 'points,', os.path.getsize(out), 'bytes', [round(area(r), 2) for r in rings[:14]])
