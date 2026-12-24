// The sea itself moves. The trades pile water into the Gulf, it spills out past
// the Florida Keys as the Gulf Stream, and beyond the charted sea a great current
// sets home again, in fog, so the world has a shore of weather and not a wall.
import { WORLD } from './config.js';
import { PORTS } from './content.js';
import { portPosition, islandReach } from './geography.js';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** How far past the chart a ship may struggle before the sea turns her round. */
export const OUTER = 700;
const HOMEWARD = 34; // stronger than the fastest hull in a gale
// The middle of each stream in world units, threaded through the water between the
// islands as they lie on this chart, with its half width and set in metres a second.
const river = (name, width, set, pts) => ({ name, width, set, pts: pts.map(([x, z]) => ({ x, z })) });
export const STREAMS = [
  river('Gulf Stream', 300, 2.8, [[3500, 3560], [3620, 4200], [3700, 4560], [4050, 4690], [4430, 4664], [4720, 4650], [4910, 4850], [4925, 5060], [4790, 5370], [4640, 5640], [4690, 5860], [4900, 6010], [5400, 6260], [6400, 6480], [7400, 6640], [8100, 6780]]),
  river('Caribbean Current', 420, 1.2, [[9560, 1780], [9240, 1690], [8740, 1690], [7850, 1690], [7360, 1729], [7210, 1745], [6980, 1880], [6600, 2140], [6480, 2130], [6200, 2350], [5960, 2660], [5830, 2920], [5560, 3270], [5300, 3292], [4900, 3330], [4100, 3130], [3500, 3560]]),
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
  let slack = 1; for (const p of PORTS) { const at = portPosition(p), d = Math.hypot(x - at.x, z - at.z) - islandReach(p); if (d < 80) slack = Math.min(slack, clamp(d / 80)); }
  out.x *= slack; out.z *= slack; if (slack < 0.2) out.name = null;
  return out;
}
