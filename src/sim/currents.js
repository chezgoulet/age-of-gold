// The sea itself moves. The trades pile water into the Gulf, it spills out past
// the Florida Keys as the Gulf Stream, and beyond the charted sea a great current
// sets home again, in fog, so the world has a shore of weather and not a wall.
import { WORLD } from './config.js';
import { projectLonLat, landDistance } from './geography.js';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** How far past the chart a ship may struggle before the sea turns her round. */
export const OUTER = 700;
const HOMEWARD = 34; // stronger than the fastest hull in a gale
// The middle of each stream by longitude and latitude, with its half width and set in metres a second.
const river = (name, width, set, pts) => ({ name, width, set, pts: pts.map(([lon, lat]) => projectLonLat(lon, lat)) });
export const STREAMS = [
  river('Gulf Stream', 560, 2.8, [[-85.9, 21.9], [-86.4, 23.6], [-85.2, 24.6], [-83.4, 23.95], [-81.4, 23.85], [-79.75, 24.7], [-79.65, 26.2], [-79.7, 28], [-79.6, 29.8], [-77.8, 31.4], [-74, 32.2]]),
  river('Caribbean Current', 800, 1.2, [[-61.9, 13.4], [-66, 14.4], [-70, 14.9], [-74, 15], [-78, 16.2], [-81.5, 17.7], [-84.4, 19.6], [-85.9, 21.9]]),
];

/** How far out past the chart, 0 at its border to 1 where nothing sails further. */
export function beyond(x, z) {
  return clamp(Math.max(WORLD.xMin - x, x - WORLD.xMax, WORLD.zMin - z, z - WORLD.zMax) / OUTER);
}

/** The set of the sea at a place: metres a second east and north, and whose current it is. */
export function currentAt(x, z) {
  const out = { x: 0, z: 0, name: null, edge: beyond(x, z) };
  if (out.edge > 0) {
    const cx = clamp(x, WORLD.xMin, WORLD.xMax) - x, cz = clamp(z, WORLD.zMin, WORLD.zMax) - z, l = Math.hypot(cx, cz) || 1, v = HOMEWARD * out.edge ** 2;
    out.x = cx / l * v; out.z = cz / l * v; return out;
  }
  let best = 0;
  for (const s of STREAMS) for (let i = 1; i < s.pts.length; i++) {
    const a = s.pts[i - 1], b = s.pts[i], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz), t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (l * l));
    const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t) / s.width; if (d >= 1) continue;
    const v = s.set * (1 - d * d); if (v > best) { best = v; out.x = dx / l * v; out.z = dz / l * v; out.name = s.name; }
  }
  if (!best) return out;
  // Slack water in the lee of the land, so nobody is set ashore at anchor.
  const slack = clamp((-landDistance(x, z) - 60) / 120);
  out.x *= slack; out.z *= slack; if (slack < 0.2) out.name = null;
  return out;
}
