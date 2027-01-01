// Ships about their own business keep clear of whoever is in the way. Hunters,
// and anybody with a quarrel in hand, do not.
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), LOOK = 16, PEACEFUL = new Set(['trade', 'patrol', 'escort', 'evade']);

/** How close two courses come within the next quarter of a minute, and when. */
export function nearestApproach(a, b) {
  const x = b.x - a.x, z = b.z - a.z, vx = b.vx - a.vx, vz = b.vz - a.vz, v = vx * vx + vz * vz, t = v < 0.01 ? 0 : Math.max(0, Math.min(LOOK, -(x * vx + z * vz) / v)); return { t, d: Math.hypot(x + vx * t, z + vz * t), x: x + vx * t, z: z + vz * t };
}

/** The heading she wanted, or one to pass clear of `other` ({x, z, heading, speed, length}). */
export function giveWay(e, want, speed, length, other) {
  if (!PEACEFUL.has(e.ai?.mode) || e.ai.foe || e.special || !other) return want; const gapNow = Math.hypot(other.x - e.x, other.z - e.z); if (gapNow > 260) return want;
  if (gapNow < (length + other.length) * 0.5 + 8) { // all but touching: out of his track by the side she is on
    const h = other.heading || 0, side = Math.sin(h) * (e.z - other.z) - Math.cos(h) * (e.x - other.x) > 0 ? -1 : 1; return h + side * 1.2;
  }
  const room = (length + other.length) * 0.5 + 24, off = wrap(Math.atan2(other.x - e.x, other.z - e.z) - want); if (Math.abs(off) > 2) return want; // she is past already
  const run = (h, s) => ({ vx: Math.sin(h) * s, vz: Math.cos(h) * s }), him = { x: other.x, z: other.z, ...run(other.heading || 0, other.speed || 0) }, clears = (h) => nearestApproach({ x: e.x, z: e.z, ...run(h, speed) }, him).d;
  if (clears(want) >= room) { e.gives = 0; return want; }
  const first = e.gives || (off > 0 ? -1 : 1); let best = want, far = clears(want);
  for (const side of [first, -first]) for (const turn of [0.35, 0.7, 1.05, 1.4]) { const h = want + side * turn, d = clears(h); if (d >= room) { e.gives = side; return h; } if (d > far + 4) { far = d; best = h; } }
  return best;
}
