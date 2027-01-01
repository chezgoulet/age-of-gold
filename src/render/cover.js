// Where a town keeps the rain off. The buildings themselves are asked: every
// roof, balcony, awning and arch is laid flat on a grid, and wherever something
// hangs over open ground beside a wall there is a place to stand.
import { localSize } from './townplan.js';
import { stallSpots } from './dressing.js';

const CELL = 0.25, SPAN = 92;
/** The height of the lowest thing overhead at a point, or Infinity under the sky. `meshes` are the town's, in its own coordinates. */
export function overhead(meshes, floor, lo = 1.72, hi = 6.9) {
  const N = Math.ceil(SPAN * 2 / CELL), map = new Float32Array(N * N).fill(Infinity), at = (v) => (v + SPAN) / CELL;
  for (const m of meshes) {
    const P = m.getVerticesData('position'), I = m.getIndices(); if (!P || !I) continue;
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, y0 = Math.min(P[a + 1], P[b + 1], P[c + 1]) - floor, y1 = Math.max(P[a + 1], P[b + 1], P[c + 1]) - floor; if (y1 < lo || y0 > hi) continue;
      const ax = at(P[a]), az = at(P[a + 2]), bx = at(P[b]), bz = at(P[b + 2]), cx = at(P[c]), cz = at(P[c + 2]), den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(den) < 0.6) continue; // on edge, or a trifle
      const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), i1 = Math.min(N - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), j0 = Math.max(0, Math.ceil(Math.min(az, bz, cz) - 0.5)), j1 = Math.min(N - 1, Math.floor(Math.max(az, bz, cz) - 0.5));
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
        const x = k + 0.5, z = j + 0.5, u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den; if (u < 0 || v < 0 || u + v > 1) continue;
        const y = u * P[a + 1] + v * P[b + 1] + (1 - u - v) * P[c + 1] - floor; if (y > lo && y < hi && y < map[j * N + k]) map[j * N + k] = y;
      }
    }
  }
  return (x, z) => { const i = Math.floor(at(x)), j = Math.floor(at(z)); return i < 0 || j < 0 || i >= N || j >= N ? Infinity : map[j * N + i]; };
}

/** Standing room out of the rain, backs to the wall. `clear(x, z)` is whether a body fits; `reach(x, z)` whether the street comes near enough. */
export function shelters(layout, over, { stalls = 0, clear = () => true, reach = () => true, rng }) {
  const out = [], roofed = (x, z) => [[0, 0], [0.22, 0], [-0.22, 0], [0, 0.22], [0, -0.22]].every(([a, b]) => over(x + a, z + b) < 6.9), put = (x, z, yaw, o = {}) => { if (roofed(x, z) && !out.some((s) => Math.hypot(s.x - x, s.z - z) < 0.72) && clear(x, z) && reach(x, z)) out.push({ type: 'shelter', x, z, yaw: yaw + rng.float(-0.35, 0.35), state: rng.next() < 0.45 ? 'armsFolded' : 'idle', user: null, high: over(x, z), ...o }); };
  for (const b of layout.buildings) {
    if (b.fort) continue; if (b.open) { for (const s of stallSpots(b, stalls)) for (const dx of [-1.55, -0.75, 0.05, 0.85, 1.6]) put(s.x + dx, s.z + 1.36, 0, { stall: true }); continue; }
    const [W, D] = localSize(b), q = (b.face || 0) * Math.PI / 2, round = b.kind === 'native' || (layout.isVillage && b.house);
    const spot = (lx, lz, yaw, o) => put(b.x + lx * Math.cos(q) + lz * Math.sin(q), b.z - lx * Math.sin(q) + lz * Math.cos(q), q + yaw, o);
    if (round) { for (let i = 0; i < 16; i++) { const a = (i + 0.5) / 16 * Math.PI * 2; spot(Math.cos(a) * (W / 2 - 0.2), Math.sin(a) * (D / 2 - 0.2), Math.PI / 2 - a); } continue; }
    for (let s = 0; s < 4; s++) {
      const w = s % 2 ? D : W, d = s % 2 ? W : D, c = Math.cos(s * Math.PI / 2), n = Math.sin(s * Math.PI / 2);
      for (const deep of s ? [0.4] : [0.42, 1.3]) for (let u = -w / 2 + 0.45 + (deep > 1 ? 0.4 : 0); u < w / 2 - 0.3; u += 0.82) { const e = u + rng.float(-0.08, 0.08), o = d / 2 + deep; spot(e * c + o * n, -e * n + o * c, s * Math.PI / 2, { deep: deep > 1 }); }
    }
  }
  return out;
}
