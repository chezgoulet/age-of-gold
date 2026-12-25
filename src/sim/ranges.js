// The mountains of the Caribbean where they truly stand. Each range is a ridge line by longitude and latitude, with the
// height of its summits and the half width of its foot in metres of the game's world (a degree is about 600 m here, so
// heights are kept to roughly a tenth of the real ones: enough to be seen, and steered by, from far out at sea).
import { projectLonLat, portPosition, isIsle, shoreDistance, islandRadiusFor } from './geography.js';
import { PORTS } from './content.js';

export const RANGES = [
  ['Sierra Maestra', 290, [[-77.3, 20.12, 0.7], [-76.85, 20.2, 1.05], [-76.3, 20.22, 0.8], [-75.3, 20.25, 0.65], [-74.7, 20.36, 0.5]]],
  ['Sierra del Escambray', 200, [[-80.25, 22, 0.8], [-79.8, 21.95, 0.6]]],
  ['Sierra de los Órganos', 190, [[-84, 22.45, 0.45], [-83.4, 22.7, 0.65], [-82.9, 22.85, 0.4]]],
  ['Blue Mountains', 290, [[-77.8, 18.22, 0.5], [-77.4, 18.17, 0.9], [-77.15, 18.15, 1.1], [-77.02, 18.16, 0.85]]] /* a little west of the truth: Port Royale's roads take the island's east end */,
  ['Cordillera Central', 330, [[-72.3, 19.35, 0.5], [-71.5, 19.15, 0.9], [-71, 19.03, 1], [-70.5, 18.8, 0.8], [-70.2, 18.6, 0.45]]],
  ['Massif de la Hotte', 210, [[-74.1, 18.4, 1], [-73.4, 18.38, 0.6], [-72.4, 18.36, 0.95], [-71.6, 18.25, 0.8]]],
  ['Cordillera Septentrional', 170, [[-71.3, 19.72, 0.7], [-70.5, 19.6, 0.7]]],
  ['Cordillera of Puerto Rico', 190, [[-66.9, 18.16, 0.8], [-66.4, 18.17, 0.9], [-65.85, 18.28, 0.7]]],
  ['Sierra Nevada de Santa Marta', 480, [[-73.95, 10.85, 0.7], [-73.7, 10.82, 1.05], [-73.45, 10.75, 0.75]]],
  ['Serranía del Perijá', 330, [[-73.1, 10.3, 0.7], [-72.95, 9.8, 0.8], [-73, 9.1, 0.7]]],
  ['Cordillera de Mérida', 460, [[-71.9, 8.2, 0.7], [-71.1, 8.55, 1], [-70.4, 9.1, 0.8], [-69.8, 9.7, 0.45]]],
  ['Cordillera de la Costa', 270, [[-68.3, 10.32, 0.6], [-67.6, 10.37, 0.9], [-66.9, 10.48, 1.05], [-66.2, 10.45, 0.7], [-65.6, 10.25, 0.35]]],
  ['Serranía de Turimiquire', 240, [[-64.4, 10.15, 0.8], [-63.8, 10.12, 0.95], [-63.3, 10.2, 0.6]]],
  ['Northern Range', 150, [[-61.65, 10.74, 0.75], [-61.2, 10.75, 0.85]]],
  ['Serranía del Darién', 210, [[-79, 9.38, 0.4], [-78.3, 9.2, 0.7], [-77.4, 8.6, 0.8]]],
  ['Cordillera de Talamanca', 360, [[-84.2, 10.1, 0.75], [-83.5, 9.5, 1], [-82.6, 8.85, 0.95], [-81.6, 8.5, 0.6], [-80.6, 8.5, 0.35]]],
  ['Mountains of Honduras', 270, [[-88.7, 15.4, 0.7], [-87.6, 15.4, 0.75], [-86.8, 15.55, 0.95], [-85.8, 15.4, 0.7], [-85, 15.1, 0.4]]],
  ['Cordillera Isabelia', 230, [[-86.3, 13.4, 0.8], [-85.4, 13.4, 0.8]]],
  ['Volcanoes of Guatemala', 420, [[-92.2, 15.15, 0.9], [-91.3, 14.7, 1], [-90.6, 14.45, 0.95], [-89.6, 13.95, 0.6], [-88.3, 13.5, 0.5], [-87, 12.7, 0.45]]],
  ['Maya Mountains', 180, [[-89.05, 16.6, 0.7], [-88.75, 16.95, 0.8]]],
  ['Sierra de los Tuxtlas', 190, [[-95.2, 18.4, 0.95], [-94.95, 18.33, 0.8]]],
  ['Sierra Madre and the Pico de Orizaba', 480, [[-98.4, 21.2, 0.5], [-97.7, 20.1, 0.65], [-97.25, 19.45, 0.85], [-97.2, 19.05, 1.08], [-97, 18.3, 0.6], [-96.4, 17.4, 0.65], [-95.4, 16.9, 0.45]]],
].map(([name, h, line]) => ({ name, h, line: line.map(([lon, lat, k]) => ({ ...projectLonLat(lon, lat), k })) }));

const SEG = RANGES.flatMap((r) => r.line.slice(1).map((b, i) => { const a = r.line[i], w = 150 + r.h * 0.95; return { a, b, h: r.h, w, x0: Math.min(a.x, b.x) - w, x1: Math.max(a.x, b.x) + w, z0: Math.min(a.z, b.z) - w, z1: Math.max(a.z, b.z) + w }; }));
const PLACES = PORTS.map((p) => ({ ...portPosition(p), r: isIsle(p.id) ? islandRadiusFor(p) * 1.3 : 180 }));
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function survey(X, Z) {
  let y = 0;
  for (const q of SEG) {
    if (X < q.x0 || X > q.x1 || Z < q.z0 || Z > q.z1) continue;
    const dx = q.b.x - q.a.x, dz = q.b.z - q.a.z, t = Math.max(0, Math.min(1, ((X - q.a.x) * dx + (Z - q.a.z) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(X - q.a.x - dx * t, Z - q.a.z - dz * t) / q.w; if (d >= 1) continue;
    y = Math.max(y, q.h * (q.a.k + (q.b.k - q.a.k) * t) * (1 - d) * (1 - d * d * 0.35));
  }
  if (y > 0) for (const p of PLACES) { const d = Math.hypot(X - p.x, Z - p.z); if (d < p.r + 300) y *= smooth(p.r, p.r + 300, d); } // the towns keep their own ground
  return y;
}

const STEP = 60, COLS = 500, known = new Map();
const at = (i, j) => { const k = j * COLS + i; let h = known.get(k); if (h === undefined) known.set(k, h = survey(i * STEP, j * STEP)); return h; };
/** How high the mountains lift the country here, before the weather has carved it. */
export function rangeHeight(X, Z) {
  const u = X / STEP, v = Z / STEP, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
  const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); return (a + (b - a) * f) * (1 - g) + (c + (d - c) * f) * g;
}
/** The tallest ground that ought to stand within r metres, for deciding what is worth raising. */
export function tallestNear(X, Z, r) { let y = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = X + a * r, z = Z + b * r; if (shoreDistance(x, z) > 0) y = Math.max(y, rangeHeight(x, z)); } return y; }

/** A range the captain has never raised before, now standing over the horizon by day in clear air; it is theirs from then on. */
export function landfall(world, from = world.playerPos, clear = !world.isNight?.() && !(world.weather?.storm > 0.4) && !(world.weather?.fog > 0.3)) {
  if (!from || !clear) return null; const seen = (world.flags.landfalls ||= []);
  for (const r of RANGES) {
    if (seen.includes(r.name)) continue; const reach = 900 + r.h * 3.6;
    for (const p of r.line) if (p.k >= 0.7 && Math.hypot(p.x - from.x, p.z - from.z) < reach) { seen.push(r.name); return { name: r.name, x: p.x, z: p.z, total: RANGES.length, count: seen.length }; }
  }
  return null;
}
