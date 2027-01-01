// What round shot does to a town. Every ball that comes down among houses finds
// a wall; the hole stays until the masons get to it, and the town is poorer and
// angrier for it, whoever's flag it flies afterwards. Pure logic.
import { clamp } from '../core/rng.js';

export const MOST = 12;
const REACH = 9, MEND = 30, EACH = 4;

/** Wall height, as the builder makes it. */
export const wallHeight = (b) => (b.type === 'church' ? 5 : b.bars ? 5.6 : clamp(Math.round((b.h || 4) / 3.1), 1, 3) * 3.25 + 0.25);
const target = (b) => !b.open && !b.fort && b.kind !== 'native' && (b.h || 0) > 2;

/** Where a ball falling at `at` strikes, or null if it only ploughs up the street. */
export function strikeHouse(buildings, at, rng, scars = []) {
  let best = null, bd = REACH;
  for (const b of buildings) {
    if (!target(b)) continue;
    const d = Math.hypot(Math.max(0, Math.abs(at.x - b.x) - b.w / 2), Math.max(0, Math.abs(at.z - b.z) - b.d / 2)); if (d < bd) { bd = d; best = b; }
  }
  if (!best || (bd > 3 && rng.next() < bd / REACH)) return null;
  const b = best, dx = (at.x - b.x) / (b.w / 2), dz = (at.z - b.z) / (b.d / 2), alongX = Math.abs(dz) >= Math.abs(dx); // which face it came to
  const n = alongX ? { x: 0, z: Math.sign(dz) || 1 } : { x: Math.sign(dx) || 1, z: 0 }, W = alongX ? b.w : b.d, H = wallHeight(b), r = 1.25 + rng.next() * 0.6, room = W / 2 - r * 0.7;
  if (room < 0.6) return null;
  let u = clamp((alongX ? at.x - b.x : at.z - b.z) + (rng.next() - 0.5) * 2, -room, room), y = rng.next() < 0.45 ? H - 0.2 : Math.min(H - 1.2, 1.5 + rng.next() * 1.3);
  const front = [[0, 1], [1, 0], [0, -1], [-1, 0]][b.face || 0]; // nobody walls up a doorway with rubble
  if (front[0] === n.x && front[1] === n.z && Math.abs(u) < r + 1.3) { if (room >= r + 1.3) u = (u < 0 ? -1 : 1) * (r + 1.3); else y = H - 0.2; }
  const s = { b: b.id, x: b.x + (alongX ? u : n.x * b.w / 2), z: b.z + (alongX ? n.z * b.d / 2 : u), y, nx: n.x, nz: n.z, r, h: H, w: W, u, deep: alongX ? b.d : b.w, flat: b.roof === 'flat' };
  const old = scars.find((q) => q.b === s.b && q.nx === s.nx && q.nz === s.nz && Math.hypot(q.x - s.x, q.z - s.z) < q.r + r);
  if (old) return { ...old, r: Math.min(2.5, old.r + 0.45), again: old };
  return s;
}

/** Write it into the town. Returns the scar, or null when nothing was hit. */
export function batter(world, port, buildings, at, rng) {
  if (!port) return null; const scars = port.scars ||= [], s = strikeHouse(buildings, at, rng, scars); if (!s) return null;
  const day = world?.time?.totalDays || 0, { again, ...scar } = s; scar.day = day;
  if (again) scars[scars.indexOf(again)] = scar;
  else { scars.push(scar); if (scars.length > MOST) scars.shift(); }
  port.prosperity = Math.max(0.2, (port.prosperity ?? 1) - 0.015); port.unrest = clamp((port.unrest || 0) + 0.02, 0, 1);
  return scar;
}

/** The masons take the oldest first, one every few days once they have the lime. */
export function mend(port, day) {
  if (!port.scars?.length) return 0; const n = port.scars.length;
  port.scars = port.scars.filter((s, i) => day - (s.day || 0) < MEND + i * EACH); return n - port.scars.length;
}
