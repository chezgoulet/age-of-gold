// Hurricanes. From July to September one may form in the east, track
// west-north-west and recurve, wrecking towns and any ship that will not give
// it room. It is a place on the chart, not a dice roll: it can be seen,
// outrun, or entered.
import { clamp } from '../core/rng.js';
import { portPosition } from './geography.js';
import { pushLog } from './player.js';

export const HURRICANE = { reach: 1250, eye: 130, wall: 260, perDay: 900, chance: 1 / 18 };
const NAMES = ['San Lorenzo', 'Santa Ana', 'San Roque', 'Santa Rosa', 'San Agustín', 'San Bartolomé', 'Santa Clara', 'San Mateo', 'San Cosme'];

/** 0 outside, 1 in the eyewall, falling to a dead calm in the eye. */
export function hurricaneForce(h, x, z) {
  if (!h) return 0;
  const d = Math.hypot(x - h.x, z - h.z);
  if (d >= HURRICANE.reach) return 0;
  if (d < HURRICANE.wall) return h.power * clamp((d - HURRICANE.eye * 0.5) / (HURRICANE.wall - HURRICANE.eye * 0.5), 0.05, 1);
  return h.power * (1 - (d - HURRICANE.wall) / (HURRICANE.reach - HURRICANE.wall)) ** 1.3;
}

/** Bearing the wind blows FROM: anticlockwise round the eye, drawn inward. */
export function hurricaneWind(h, x, z) {
  const dx = x - h.x, dz = z - h.z, d = Math.hypot(dx, dz) || 1, u = dx / d, v = dz / d;
  return Math.atan2(v + u * 0.35, -u + v * 0.35);
}

export function hurricaneTick(world, dt, secondsPerDay) {
  const days = dt / secondsPerDay, w = world.weather, r = world.rng;
  if (!w.hurricane) {
    if (w.season !== 'hurricane' || r.next() > HURRICANE.chance * days) return null;
    w.hurricane = { name: NAMES[Math.floor(r.next() * NAMES.length)], x: 11600, z: r.float(900, 3600), power: r.float(0.75, 1), course: r.float(-1.45, -1.2), age: 0, hit: {} };
    pushLog(world, `Fishermen in the Windwards report a long swell from the east. A hurricane is making: they call it ${w.hurricane.name}.`, 'weather');
    world.events.emit('hurricane', { phase: 'forms', name: w.hurricane.name });
    return w.hurricane;
  }
  const h = w.hurricane, step = HURRICANE.perDay * days;
  h.age += days; h.course += (0.045 + r.gauss(0, 0.03)) * days; // slowly recurves north
  h.x += Math.sin(h.course) * step; h.z += Math.cos(h.course) * step;
  for (const port of Object.values(world.ports)) {
    if (h.hit[port.id]) continue;
    const p = portPosition(port), d = Math.hypot(p.x - h.x, p.z - h.z);
    if (d > 420) continue;
    h.hit[port.id] = true;
    const harm = h.power * (1 - d / 420 * 0.6);
    port.prosperity = Math.max(0.15, port.prosperity - 0.35 * harm); port.unrest = clamp(port.unrest + 0.25 * harm, 0, 1);
    port.wealthF = Math.max(1, port.wealthF - 0.8 * harm); port.wealth = Math.round(port.wealthF);
    if (harm > 0.6) { port.defense = Math.max(1, port.defense - 1); port.garrison = Math.round(port.garrison * 0.85); }
    for (const id of ['food', 'maize']) if (port.market[id]) port.market[id].stock *= 1 - 0.7 * harm;
    port.stormDay = world.time.totalDays;
    pushLog(world, `${h.name} has struck ${port.name}. Roofs are off, the wharf is matchwood and food is short.`, 'weather');
    world.events.emit('hurricane', { phase: 'strikes', name: h.name, portId: port.id });
  }
  if (h.age > 5) h.power -= 0.035 * days;
  if (h.x < -400 || h.z > 7600 || h.power < 0.25) { world.events.emit('hurricane', { phase: 'ends', name: h.name }); w.hurricane = null; }
  return w.hurricane;
}

/** Knots of wind that go with a storm front, 0..1. */
export const stormWind = (storm) => (storm > 0 ? 12 + storm * 26 : 0);
/** Share of her canvas a ship loses each second by carrying too much of it: all sail is safe to 24 knots, half to 36 and past it. */
export const galeStrain = (wind, sail) => Math.max(0, sail - (1 - 0.5 * Math.min(1, Math.max(0, (wind - 24) / 12)))) * 0.006;

/** Damage per second to the player's ship, given how much canvas is set (0..1). */
export function hurricaneStrain(force, sail) {
  if (force < 0.45) return { hull: 0, sails: 0 };
  const f = (force - 0.45) / 0.55; return { hull: f * (0.12 + 0.35 * sail), sails: f * sail * 1.1 };
}
