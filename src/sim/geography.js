// Physical geography of the playable Caribbean. Longitude and latitude are projected so that +x is east and +z is
// north (Babylon is left-handed, so compass headings then increase clockwise exactly like a real compass card).
// The coasts are the true ones (coast.js), 600 m to the degree; ports stand on the shores they belong to, and only the
// small islands, too tightly packed to walk on at that scale, are drawn larger and eased apart. Everything that needs a
// position, or to know where land lies, asks this module; nothing else should project coordinates itself.
import { WORLD } from './config.js';
import { PORTS, CITIES, TREASURES } from './content.js';
import { settle, sampleField, segGap, HALF_CHANNEL, CELL, NX } from './coast.js';
import { clamp } from '../core/rng.js';

export function islandRadiusFor(port) { return 236 + (port?.size || 2) * 32; }
/** How far from the middle of the town ships keep: the reach of an island with its headlands. */
export function islandReach(port) { return islandRadiusFor(port) * 1.12; }
/** Radius of the ground a mainland town is built on; the coast beyond is the coast. */
export const townGround = (port) => 78 + (port?.size || 2) * 9 + 48;

// Where the chart must bend the truth: islands packed closer than a harbour is wide, spread along their own arc, and
// places whose settlement lay inland or on the other ocean, brought down to the Caribbean shore.
const CHARTED = {
  st_martin: [-62.9, 19.0], st_eustatius: [-64.0, 17.8], st_kitts: [-62.45, 17.6], nevis: [-63.3, 16.45], antigua: [-60.95, 17.7], montserrat: [-61.95, 15.75],
  guadeloupe: [-60.55, 16.2], martinique: [-61.0, 14.65], barbados: [-59.4, 13.1], tortuga: [-72.75, 21.05], port_de_paix: [-72.6, 19.9], nassau: [-77.0, 25.75], nassau_haven: [-76.9, 23.75],
  eleuthera: [-75.45, 25.35], yucatan_village: [-87.5, 19.6], pearl_village: [-83.7, 11.6], mission_san_miguel: [-86.0, 15.8], santa_catalina: [-81.4, 13.4], ile_a_vache: [-74.4, 17.2],
};
const ISLES = new Set(['tortuga', 'nassau', 'nassau_haven', 'eleuthera', 'santa_catalina', 'ile_a_vache', 'roatan_haven', 'margarita', 'curacao', 'st_martin', 'st_eustatius', 'st_kitts', 'nevis', 'antigua', 'montserrat', 'guadeloupe', 'martinique', 'barbados', 'grand_bahama', 'bermuda']);
const SHORES = new Set(['yucatan_village', 'florida_keys', 'trinidad']);
const { base, at: PLACES, channels, necks, coast, lands } = settle(PORTS.map((p) => ({
  id: p.id, lon: CHARTED[p.id]?.[0] ?? p.lon, lat: CHARTED[p.id]?.[1] ?? p.lat, r: islandReach(p), town: townGround(p), weight: p.size || 1,
  isle: ISLES.has(p.id) ? true : SHORES.has(p.id) ? false : undefined, key: p.id === 'florida_keys',
})), 700);

/** The surveyed shorelines in world metres, and the ways cut to the harbours. */
export const LANDS = lands, CHANNELS = channels, NECKS = necks;
export function projectLonLat(lon, lat) { return { x: WORLD.lonToX(lon), z: WORLD.latToZ(lat) }; }
export function portPosition(port) { const p = PLACES.get(port.id); return p ? { x: p.x, z: p.z } : projectLonLat(port.lon, port.lat); } // modded ports lie where they say
/** Is this port an island to itself, or a town on a longer shore? */
export const isIsle = (id) => PLACES.get(id)?.isle ?? true;

const bucket = 800, near = new Map(), key = (i, j) => i * 1000 + j;
const file = (x0, z0, x1, z1, what) => { for (let i = Math.floor(x0 / bucket); i <= Math.floor(x1 / bucket); i++) for (let j = Math.floor(z0 / bucket); j <= Math.floor(z1 / bucket); j++) { const k = key(i, j); if (!near.has(k)) near.set(k, { cuts: [], ports: [] }); what(near.get(k)); } };
for (const c of channels) for (let i = 1; i < c.pts.length; i++) { const a = c.pts[i - 1], b = c.pts[i], m = 420; file(Math.min(a.x, b.x) - m, Math.min(a.z, b.z) - m, Math.max(a.x, b.x) + m, Math.max(a.z, b.z) + m, (q) => q.cuts.push([[a.x, a.z], [b.x, b.z]])); }
for (const p of PORTS) { const o = PLACES.get(p.id), m = 760; file(o.x - m, o.z - m, o.x + m, o.z + m, (q) => q.ports.push({ id: p.id, x: o.x, z: o.z, isle: o.isle, r: o.isle ? islandRadiusFor(p) : townGround(p) })); }
export const portsNear = (x, z) => near.get(key(Math.floor(x / bucket), Math.floor(z / bucket)))?.ports || [];
/** The real coast with its dredged channels, without the ports' own ground: metres, positive inland. */
export function shoreDistance(x, z) {
  let s = sampleField(base, x, z); if (s < -300) return s;
  for (const [a, b] of near.get(key(Math.floor(x / bucket), Math.floor(z / bucket)))?.cuts || []) s = Math.min(s, segGap(a, b, x, z) - HALF_CHANNEL);
  return s;
}
/** The harbour's funnel of open water, in the port's own frame: positive outside it. */
export const harbourGap = (x, z) => Math.max(56 - z, (Math.abs(x) - 31 - Math.max(0, z - 56) * 0.6) * 0.86);
/** Metres to the nearest shore, positive on land, negative at sea, everything counted. */
export function landDistance(x, z) {
  let s = shoreDistance(x, z);
  for (const p of portsNear(x, z)) { const u = x - p.x, v = z - p.z; s = Math.max(s, p.r - Math.hypot(u, v)); if (Math.abs(u) < 260 && v > 0 && v < 260) s = Math.min(s, harbourGap(u, v)); }
  return s;
}

// ---- Pilotage: a coarse grid of the water a ship can use ----
const S = 60, W = Math.ceil(WORLD.xMax / S), H = Math.ceil(WORLD.zMax / S), ROOM = 48; // half a berth from the shore
const cx = (i) => (i + 0.5) * S, cell = (x, z) => clamp(Math.floor(z / S), 0, H - 1) * W + clamp(Math.floor(x / S), 0, W - 1);
const wet = new Float32Array(W * H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) wet[j * W + i] = -landDistance(cx(i), cx(j));
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
/** Steps over water from one cell to every other, keeping off the shore where there is room to. Bound `until` one cell, it searches that way first and stops there. */
function flow(start, until = -1) {
  const room = ROOM, ui = until % W, uj = (until / W) | 0, ahead = until < 0 ? () => 0 : (m) => { const a = Math.abs(m % W - ui), b = Math.abs(((m / W) | 0) - uj); return a > b ? a + b * 0.414 : b + a * 0.414; }; let stop = Infinity; // no way is shorter than a clear one
  const cost = new Float64Array(W * H).fill(Infinity), rings = Array.from({ length: 64 }, () => []); const first = Math.floor(ahead(start) * 2); cost[start] = 0; rings[first % 64].push(start); let live = 1;
  for (let d = first; live && d < stop; d++) { if (until >= 0 && stop === Infinity && cost[until] < Infinity) stop = d + 14; // a wheel of buckets, half a cell wide: steps never exceed 31 of them
    const now = rings[d % 64]; for (let n = 0; n < now.length; n++) {
      const k = now[n]; live--; const c = cost[k]; if (Math.floor((c + ahead(k)) * 2) !== d) continue; const i = k % W, j = (k / W) | 0;
      for (const [di, dj] of AROUND) { const u = i + di, v = j + dj; if (u < 0 || v < 0 || u >= W || v >= H) continue; const m = v * W + u, w = wet[m]; if (w < room && w < wet[k] + 1) continue; if (di && dj && (wet[j * W + u] < room * 0.6 || wet[v * W + i] < room * 0.6)) continue; const t = c + (di && dj ? 1.414 : 1) * (1 + clamp((170 - w) / 90, 0, 1.6)); if (t < cost[m] - 0.01) { cost[m] = t; rings[Math.floor((t + ahead(m)) * 2) % 64].push(m); live++; } }
    }
    now.length = 0;
  }
  return cost;
}
const HOME = cell(WORLD.lonToX(-75), WORLD.latToZ(15)), sea = flow(HOME); // what can be reached from the open Caribbean
export const navigable = (x, z) => sea[cell(x, z)] < Infinity;
/** The nearest usable water to a point, with this much room from the shore if the place has it. */
function water(x, z, room = ROOM) {
  const i0 = clamp(Math.floor(x / S), 0, W - 1), j0 = clamp(Math.floor(z / S), 0, H - 1); let best = null;
  for (let r = 0; r < 120; r++) {
    if (best && best.d < (r - 1) * S) break;
    for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i += j === j0 - r || j === j0 + r ? 1 : Math.max(1, r * 2)) {
      if (i < 0 || j < 0 || i >= W || j >= H) continue; const k = j * W + i; if (sea[k] === Infinity || wet[k] < room) continue;
      const d = Math.hypot(cx(i) - x, cx(j) - z); if (!best || d < best.d) best = { d, x: cx(i), z: cx(j) };
    }
  }
  return best || (room > ROOM ? water(x, z) : { x: cx(HOME % W), z: cx((HOME / W) | 0) });
}
/** Where a ship lies off a port, in the fairway. */
export function roadstead(port) { const p = portPosition(port); return { x: p.x, z: p.z + (isIsle(port.id) ? islandReach(port) + 60 : 210) }; }

// Hoards and lost cities are reached from the sea, so each has a landing on the nearest shore, clear of the towns.
const SIZE = new Map(PORTS.map((p) => [p.id, p.size]));
/** Is this port the closest to a place, with room to spare? */
const nearest = (x, z, id) => { const o = PLACES.get(id), d = Math.hypot(o.x - x, o.z - z) + 130; for (const [k, q] of PLACES) if (k !== id && Math.hypot(q.x - x, q.z - z) < d) return false; return true; };
const LANDINGS = (() => {
  const out = { city: new Map(), treasure: new Map() }, taken = PORTS.map((p) => ({ ...portPosition(p), r: islandReach(p) + 90 }));
  const place = (kind, item, r) => {
    const h = projectLonLat(item.lon, item.lat); let best = null;
    const own = item.nearPort && PLACES.get(item.nearPort), ring = own ? Array.from({ length: 24 }, (_, i) => { const a = i * Math.PI / 12, R = islandReach({ size: SIZE.get(item.nearPort) }) + r + 110; return { x: own.x + Math.cos(a) * R, z: own.z + Math.sin(a) * R, far: 250 }; }).filter((q) => landDistance(q.x, q.z) < -40) : [];
    for (const q of [...coast, ...ring]) { let c = Math.hypot(q.x - h.x, q.z - h.z) + (q.far || 0); if (best && c >= best.c) continue; for (const t of taken) { const d = Math.hypot(t.x - q.x, t.z - q.z) - t.r - r; if (d < 0) c += 400 - d * 8; } if (own && best && c >= best.c) continue; if (own && !nearest(q.x, q.z, item.nearPort)) c += 6000; if (!best || c < best.c) best = { c, q }; }
    const w = water(best.q.x, best.q.z), p = { x: Math.round(w.x), z: Math.round(w.z) }; taken.push({ ...p, r: r + 60 }); out[kind].set(item.id, p);
  };
  for (const c of CITIES) place('city', c, 150); for (const t of TREASURES) place('treasure', t, 60); return out;
})();
export function treasurePosition(t) { const p = LANDINGS.treasure.get(t.id); return p ? { ...p } : projectLonLat(t.lon, t.lat); }
export function cityPosition(c) { const p = LANDINGS.city.get(c.id); return p ? { ...p } : projectLonLat(c.lon, c.lat); }

// Push a point off the land so spawns, arrivals and migrated saves always
// float. Returns the same object for convenience.
export function toOpenWater(pos, margin = 60) {
  pos.x = clamp(pos.x, WORLD.margin, WORLD.xMax - WORLD.margin); pos.z = clamp(pos.z, WORLD.margin, WORLD.zMax - WORLD.margin);
  const room = Math.min(margin, 60); if (landDistance(pos.x, pos.z) <= -room && navigable(pos.x, pos.z)) return pos;
  const w = water(pos.x, pos.z, Math.max(ROOM, margin)); pos.x = w.x; pos.z = w.z; return pos;
}

/** Is there clear water all the way? */
export function clearCourse(x, z, tx, tz, room = 45) {
  const d = Math.hypot(tx - x, tz - z), n = Math.ceil(d / 35); for (let i = 1; i <= n; i++) if (-landDistance(x + (tx - x) * i / n, z + (tz - z) * i / n) < room) return false; return true;
}
const tides = new Map(); // the way to each place somebody is bound for
function wayTo(k) { let f = tides.get(k); if (f) { tides.delete(k); tides.set(k, f); return f; } f = flow(k); tides.set(k, f); if (tides.size > 70) tides.delete(tides.keys().next().value); return f; }
/** Where to steer now to come to a place by water: the place itself, or the furthest mark on the way that can be seen from here. */
export function avoidIslands(x, z, tx, tz, goalId = null) {
  const goal = goalId && PLACES.has(goalId) ? roadstead({ id: goalId, size: SIZE.get(goalId) }) : { x: tx, z: tz }, d = Math.hypot(goal.x - x, goal.z - z);
  if (d < 1500 && clearCourse(x, z, goal.x, goal.z)) return goalId ? goal : { x: tx, z: tz };
  const w = water(goal.x, goal.z), end = cell(w.x, w.z); let k = cell(x, z), mark = null; const f = goalId ? wayTo(end) : flow(end, sea[k] < Infinity ? k : (({ x: u, z: v }) => cell(u, v))(water(x, z))); // a passing mark is not worth remembering; a ship in the shallows is sought from the water beside her, or the whole sea would be searched in vain
  if (f[k] === Infinity) { // too close in: out by whichever way lies on the course
    let best = null; for (const room of [24, 8]) if (!best) for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) { const m = cell(x + u * S, z + v * S), c = f[m] + Math.hypot(u, v) * 1.5; if (c < (best?.c ?? Infinity) && clearCourse(x, z, cx(m % W), cx((m / W) | 0), room)) best = { c, x: cx(m % W), z: cx((m / W) | 0) }; }
    if (best) return { x: best.x, z: best.z }; const q = water(x, z); return { x: q.x, z: q.z };
  }
  for (let n = 0; n < 26; n++) {
    const i = k % W, j = (k / W) | 0; let best = k; for (const [di, dj] of AROUND) { const u = i + di, v = j + dj; if (u >= 0 && v >= 0 && u < W && v < H && f[v * W + u] < f[best]) best = v * W + u; }
    if (best === k) break; k = best; const p = { x: cx(k % W), z: cx((k / W) | 0) }; if (n && !clearCourse(x, z, p.x, p.z, 38)) break; mark = p;
  }
  return mark || { x: w.x, z: w.z };
}
/** Metres still to go by water from here to a harbour, round whatever lies between; never less than the straight line. */
export function byWater(x, z, id) { const q = roadstead({ id, size: SIZE.get(id) }), d = Math.hypot(q.x - x, q.z - z), w = water(q.x, q.z), o = water(x, z), k = wayTo(cell(w.x, w.z))[cell(o.x, o.z)]; return Number.isFinite(k) ? Math.max(d, k * S) : d; }
/** Metres to sail from one port to another, round the land. */
export function passage(a, b) { const q = roadstead(b), w = water(q.x, q.z), f = wayTo(cell(w.x, w.z)), o = roadstead(a), v = water(o.x, o.z); return f[cell(v.x, v.z)] * S; }

// Saves before v5 used a 4200x2800 chart with z running south.
export function migrateLegacyPoint(p) {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return p;
  const lon = p.x / 100 - 100, lat = 32 - p.z / 112;
  const n = projectLonLat(lon, lat);
  p.x = n.x; p.z = n.z;
  return toOpenWater(p);
}

/** v5 kept the ports as an archipelago on a chart of 10,500 by 6,900. */
export function migrateArchipelago(p) {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return p;
  const n = projectLonLat(p.x / 250 - 100, p.z / 270 + 6.5); p.x = n.x; p.z = n.z; return toOpenWater(p);
}
