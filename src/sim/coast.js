// The land itself. Real coastlines (src/data/coast.json) become one signed distance field in world metres, positive
// inland; ports are then set on the shores they belong to. Towns are built with the harbour to the north, so where a
// coast faces another way a bay is opened round to the sea, as at Port Royal or Santiago. Everything that asks where
// land is asks here: ships, currents, ground, forests and the chart.
import COAST from '../data/coast.json' with { type: 'json' };
import { WORLD } from './config.js';
import { clamp } from '../core/rng.js';

const C = 20, NX = Math.ceil(WORLD.xMax / C) + 1, NZ = Math.ceil(WORLD.zMax / C) + 1, HUGE = 1e12;
const ISLE = 105000; // square metres: a real island smaller than this is drawn as its port's own
export const HALF_CHANNEL = 112, NECK = 62;

const rings = COAST.rings.map((r) => { const out = []; for (let i = 0; i < r.length; i += 2) out.push([WORLD.lonToX(r[i]), WORLD.latToZ(r[i + 1])]); return out; });
const areaOf = (r) => Math.abs(r.reduce((s, q, i) => { const p = r.at(i - 1); return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const middle = (r) => { let x = 0, z = 0; for (const q of r) { x += q[0]; z += q[1]; } return { x: x / r.length, z: z / r.length }; };
const ringGap = (r, x, z) => { let d = Infinity; for (let i = 0; i < r.length; i++) d = Math.min(d, segGap(r.at(i - 1), r[i], x, z)); return d; };
function segGap(a, b, x, z) { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); }

function raster(list) {
  const land = new Uint8Array(NX * NZ);
  for (let j = 0; j < NZ; j++) {
    const z = j * C + 0.01, cuts = [];
    for (const r of list) for (let i = 0; i < r.length; i++) { const a = r.at(i - 1), b = r[i]; if ((a[1] > z) !== (b[1] > z)) cuts.push(a[0] + (z - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
    cuts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k += 2) for (let i = Math.max(0, Math.ceil(cuts[k] / C)); i < NX && i * C <= cuts[k + 1]; i++) land[j * NX + i] = 1;
  }
  return land;
}
/** Distance in metres from every cell to the nearest cell where `on(i)` holds (Felzenszwalb and Huttenlocher). */
function transform(on) {
  const f = new Float64Array(NX * NZ), n = Math.max(NX, NZ), v = new Int32Array(n), q = new Float64Array(n + 1), line = new Float64Array(n), out = new Float64Array(n);
  for (let i = 0; i < f.length; i++) f[i] = on(i) ? 0 : HUGE;
  const pass = (m, get, set) => {
    for (let i = 0; i < m; i++) line[i] = get(i); let k = 0; v[0] = 0; q[0] = -HUGE; q[1] = HUGE;
    for (let i = 1; i < m; i++) { let s; do { const p = v[k]; s = (line[i] + i * i - line[p] - p * p) / (2 * i - 2 * p); } while (s <= q[k] && --k > -1); v[++k] = i; q[k] = s; q[k + 1] = HUGE; }
    k = 0; for (let i = 0; i < m; i++) { while (q[k + 1] < i) k++; out[i] = (i - v[k]) ** 2 + line[v[k]]; } for (let i = 0; i < m; i++) set(i, out[i]);
  };
  for (let i = 0; i < NX; i++) pass(NZ, (j) => f[j * NX + i], (j, d) => { f[j * NX + i] = d; });
  for (let j = 0; j < NZ; j++) pass(NX, (i) => f[j * NX + i], (i, d) => { f[j * NX + i] = d; });
  const d = new Float32Array(f.length); for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(f[i]) * C; return d;
}
function field(land) { const a = transform((i) => !land[i]), b = transform((i) => land[i]), d = new Float32Array(land.length); for (let i = 0; i < d.length; i++) d[i] = land[i] ? a[i] - C / 2 : C / 2 - b[i]; return d; }
function sample(f, x, z) {
  const u = clamp(x / C, 0, NX - 1.001), v = clamp(z / C, 0, NZ - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * NX + i;
  return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + NX] * (1 - a) + f[k + NX + 1] * a) * b;
}
/** The sea a ship can reach: the Atlantic, the Caribbean and the Gulf, and not the Pacific or a lake. */
function openSea(land) {
  const sea = new Uint8Array(land.length), start = Math.round(WORLD.latToZ(15) / C) * NX + Math.round(WORLD.lonToX(-75) / C), todo = [start]; sea[start] = 1;
  while (todo.length) { const k = todo.pop(), i = k % NX; for (const m of [i ? k - 1 : -1, i < NX - 1 ? k + 1 : -1, k - NX, k + NX]) if (m >= 0 && m < land.length && !land[m] && !sea[m]) { sea[m] = 1; todo.push(m); } }
  return sea;
}

// A heap of [cost, what], least first.
function sift(h, e) { let i = h.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (h[p][0] <= e[0]) break; h[i] = h[p]; i = p; } h[i] = e; }
function lift(h) { const top = h[0], e = h.pop(), n = h.length; if (!n) return top; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && h[c + 1][0] < h[c][0]) c++; if (h[c][0] >= e[0]) break; h[i] = h[c]; i = c; } h[i] = e; return top; }

/**
 * Put ports ({ id, lon, lat, r: reach of an island port, town: radius of the built ground, weight }) on their shores.
 * Returns the field, where each port lies, and the channels opened to them.
 */
export function settle(ports, gap) {
  const at = new Map(), isles = [], shore = [], gone = new Set();
  for (const p of ports) {
    const x = WORLD.lonToX(p.lon), z = WORLD.latToZ(p.lat); let best = null;
    rings.forEach((r, k) => { const d = ringGap(r, x, z); if (!best || d < best.d) best = { d, k, big: areaOf(r) >= ISLE }; });
    // Somewhere far out at sea, or on a small island, is an island of its own.
    if (p.isle ?? (!best.big || best.d > 420)) { isles.push(p); if (!best.big && best.d < 200) { gone.add(best.k); const m = middle(rings[best.k]); at.set(p.id, { ...m, isle: true, hx: m.x, hz: m.z }); } else at.set(p.id, { x, z, isle: true, hx: x, hz: z }); }
    else shore.push(p);
  }
  let land = raster(rings.filter((_, k) => !gone.has(k))), sea = openSea(land), base = field(land);
  const coast = []; for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NX - 1; i++) { const k = j * NX + i; if (sea[k] && (land[k - 1] || land[k + 1] || land[k - NX] || land[k + NX])) coast.push({ x: i * C, z: j * C }); }
  const slope = (x, z, h = 90) => { const gx = sample(base, x - h, z) - sample(base, x + h, z), gz = sample(base, x, z - h) - sample(base, x, z + h), l = Math.hypot(gx, gz) || 1; return { x: gx / l, z: gz / l }; }; // out to sea
  const inside = (p, m) => p.x > m && p.z > m && p.x < WORLD.xMax - m && p.z < WORLD.zMax - m;
  for (const p of shore.sort((a, b) => b.weight - a.weight)) {
    const x = WORLD.lonToX(p.lon), z = WORLD.latToZ(p.lat); let best = null;
    for (const q of coast) {
      let cost = Math.hypot(q.x - x, q.z - z); if (best && cost >= best.cost) continue; if (!inside(q, 520)) continue;
      for (const o of at.values()) if (!o.isle) { const d = Math.hypot(o.x - q.x, o.z - q.z); if (d < gap) cost += (gap - d) * 6; }
      if (!best || cost < best.cost) best = { cost, q };
    }
    const n = slope(best.q.x, best.q.z), off = n.z > 0 ? 60 - 165 * n.z : 60 - 100 * n.z; // north shores build inland; a south shore puts its town on a point, with the harbour behind
    at.set(p.id, { x: best.q.x + n.x * off, z: best.q.z + n.z * off, isle: false });
  }
  // Islands ease apart from each other and off the mainland, and drift back towards where they belong.
  for (let it = 0; it < 500; it++) {
    const cool = 1 - it / 500; let moved = 0;
    for (const p of isles) {
      const a = at.get(p.id); a.x += (a.hx - a.x) * 0.02 * cool; a.z += (a.hz - a.z) * 0.02 * cool;
      for (const q of ports) { if (q === p) continue; const b = at.get(q.id), need = p.r + (b.isle ? q.r : q.town + 90) + 170; let dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz); if (d >= need) continue; if (d < 1) { dx = 0.6; dz = 0.8; d = 1; } const k = (need - d) * (b.isle ? 0.5 : 1) / d; a.x += dx * k; a.z += dz * k; if (b.isle) { b.x -= dx * k; b.z -= dz * k; } moved += need - d; }
      const s = sample(base, a.x, a.z) + p.r + 170; if (s > 0) { const n = slope(a.x, a.z, 120); a.x += n.x * Math.min(s, 60); a.z += n.z * Math.min(s, 60); moved += s; }
      a.x = clamp(a.x, 460, WORLD.xMax - 460); a.z = clamp(a.z, 460, WORLD.zMax - 460);
    }
    if (moved < 0.5 && it > 60) break;
  }
  // An islet that now lies under a port's own island, or chokes its roads, gives way to it.
  let less = false; rings.forEach((r, k) => { if (gone.has(k) || areaOf(r) >= ISLE) return; for (const p of isles) { const a = at.get(p.id); if (ringGap(r, a.x, a.z) < p.r + 120) { gone.add(k); less = true; return; } } });
  if (less) { land = raster(rings.filter((_, k) => !gone.has(k))); sea = openSea(land); base = field(land); }
  // The towns' own ground may close a strait, as Maracaibo's does; what is behind it is no longer the sea.
  const shut = land.slice(); for (const p of shore) { const o = at.get(p.id), r = p.town; for (let j = Math.floor((o.z - r) / C); j <= (o.z + r) / C; j++) for (let i = Math.floor((o.x - r) / C); i <= (o.x + r) / C; i++) if (Math.hypot(i * C - o.x, j * C - o.z) < r) shut[j * NX + i] = 1; }
  sea = openSea(shut);
  // From each harbour mouth, the easiest way out to sea; where it crosses land it is dredged.
  const channels = [], S = 40, w = Math.ceil(WORLD.xMax / S), h = Math.ceil(WORLD.zMax / S), towns = shore.map((p) => ({ ...at.get(p.id), r: p.town }));
  const reach = (x, z) => sample(base, x, z), seaAt = (x, z) => sea[Math.round(clamp(z / C, 0, NZ - 1)) * NX + Math.round(clamp(x / C, 0, NX - 1))];
  for (const p of shore) {
    const o = at.get(p.id), from = { x: o.x, z: o.z + 70 }, near = 60, i0 = Math.round(o.x / S) - near, j0 = Math.round(o.z / S) - near, N = near * 2 + 1, cost = new Float64Array(N * N).fill(Infinity), back = new Int32Array(N * N).fill(-1), todo = [];
    const push = (k, c, b) => { if (c < cost[k]) { cost[k] = c; back[k] = b; sift(todo, [c, k]); } }, world = (k) => ({ x: (i0 + k % N) * S, z: (j0 + ((k / N) | 0)) * S });
    push((Math.round((o.z + 190) / S) - j0) * N + near, 0, -1); let end = -1;
    while (todo.length) {
      const [c, k] = lift(todo); if (c > cost[k]) continue;
      const q = world(k); if (reach(q.x, q.z) < -HALF_CHANNEL * 1.7 && seaAt(q.x, q.z)) { end = k; break; }
      const ci = k % N, cj = (k / N) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const i = ci + di, j = cj + dj; if ((!di && !dj) || i < 0 || j < 0 || i >= N || j >= N) continue; const t = world(j * N + i); if (!inside(t, 120)) continue;
        let step = Math.hypot(di, dj) * (1 + clamp(reach(t.x, t.z) + HALF_CHANNEL, 0, 200) * 0.14);
        for (const g of towns) { const d = Math.hypot(t.x - g.x, t.z - g.z) - g.r - HALF_CHANNEL; if (d < 0) step += (d / HALF_CHANNEL) ** 2 * 70; }
        push(j * N + i, c + step, k);
      }
    }
    const pts = []; for (let k = end; k >= 0; k = back[k]) pts.unshift(world(k));
    const line = [from, { x: o.x, z: o.z + 190 }, ...pts.filter((_, i, a) => i % 3 === 2 || i === a.length - 1)];
    channels.push({ id: p.id, pts: line, open: end >= 0 }); o.channel = line;
  }
  // A town set out on a point must not be left an islet by the channel dug behind it: a neck of land joins it to the
  // country, on whichever side the ships do not use. (Old San Juan was an islet, and the Keys still are.)
  const necks = [], dug = (x, z) => { let d = Infinity; for (const c of channels) for (let i = 1; i < c.pts.length; i++) { const a = c.pts[i - 1], b = c.pts[i]; d = Math.min(d, segGap([a.x, a.z], [b.x, b.z], x, z)); } return d - HALF_CHANNEL; };
  const dry = (x, z) => Math.min(sample(base, x, z), dug(x, z));
  for (const p of shore) {
    if (p.key) continue; const o = at.get(p.id); let touch = false, best = null;
    for (let a = 0; a < 72; a++) for (let r = p.town - 30; r <= p.town + 20; r += 10) if (dry(o.x + Math.cos(a / 36 * Math.PI) * r, o.z + Math.sin(a / 36 * Math.PI) * r) > 15) touch = true;
    if (touch) continue;
    for (const side of [-1, 1]) { // from the town's flank, a little behind the quays
      const ax = o.x + side * (p.town - 30), az = o.z - 55;
      for (let a = 0; a < 120; a++) for (let r = 40, u = Math.cos(a / 60 * Math.PI), v = Math.sin(a / 60 * Math.PI); r < 540; r += 10) {
        const x = ax + u * r, z = az + v * r; if (dug(x, z) < NECK * 0.8 && Math.hypot(x - o.x, z - o.z) > p.town - 20) break;
        if (dry(x, z) > 40) { if (!best || r < best.r) best = { r, ax, az, x: ax + u * (r + 40), z: az + v * (r + 40) }; break; }
      }
    }
    if (best) necks.push({ id: p.id, a: { x: best.ax, z: best.az }, b: { x: best.x, z: best.z } });
  }
  if (necks.length) {
    for (const { a, b } of necks) for (let j = Math.floor((Math.min(a.z, b.z) - NECK) / C); j <= (Math.max(a.z, b.z) + NECK) / C; j++) for (let i = Math.floor((Math.min(a.x, b.x) - NECK) / C); i <= (Math.max(a.x, b.x) + NECK) / C; i++) if (segGap([a.x, a.z], [b.x, b.z], i * C, j * C) < NECK) land[j * NX + i] = 1;
    base = field(land);
  }
  return { base, at, channels, necks, coast, lands: rings.filter((_, k) => !gone.has(k)) };
}
export { sample as sampleField, C as CELL, NX, NZ, rings, segGap };
