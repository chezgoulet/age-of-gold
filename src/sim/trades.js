// The trade wind. It comes out of the east nearly all the year: from the
// north-east in winter, and round to the south of east in summer. So west is
// easy and east is work, and a prize is chased from windward. Fronts turn it.
import { fairFor, teachingWind } from './firstvoyage.js';
import { pointOfSail } from './seafight.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), DEG = Math.PI / 180;
const beating = 0.68 * Math.cos(52 * DEG);
/** How long the way feels: metres, and more than twice as many of them when they lie to windward and have to be tacked for. */
export function haul(from, to, wind) { const h = Math.atan2(to.x - from.x, to.z - from.z), d = Math.hypot(to.x - from.x, to.z - from.z), p = pointOfSail(h, wind); return d / (p.deg < 50 ? beating : p.efficiency); }
/** Where the trade blows from on a day of the year, as a bearing: 66 degrees in January, 100 in July. */
export const seasonWind = (day) => (83 - 17 * Math.cos((day - 15) / 360 * Math.PI * 2)) * DEG;
/** Where it wants to blow from now, with its slow wandering of thirty degrees or so either way. */
export function tradeWind(world) {
  const t = world._simClock || 0, d = world.time.totalDays, w = world.weather;
  const base = seasonWind(world.time.day) + (Math.sin(t * 0.0041 + 1.7) * 0.3 + Math.sin(t * 0.0113 + d * 0.31) * 0.18 + Math.sin(d * 0.83) * 0.12);
  return fairFor(world, base + (w.veer || 0) * Math.min(1, (w.front ?? w.storm ?? 0) * 1.6));
}
/** A front swings the wind: in winter it comes down as a norther, at other times from either side. */
export const veerFor = (world, roll) => (world.time.day < 90 || world.time.day > 300 ? wrap(0 - seasonWind(world.time.day)) * (0.7 + roll * 0.4) : (roll < 0.5 ? -1 : 1) * (0.5 + roll));
/** Turn the wind towards that, over a minute or two. */
export function turnWind(world, dt) { const w = world.weather; w.windDir = wrap(w.windDir + wrap(tradeWind(world) - w.windDir) * Math.min(1, dt * (teachingWind(world) ? 0.06 : w.storm > 0.2 ? 0.03 : 0.012)) + world.rng.gauss(0, 0.0015) * dt); }
