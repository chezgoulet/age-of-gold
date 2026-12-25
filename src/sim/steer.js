// How people walk past one another. Everybody looks a second and a half ahead,
// steps to whichever side is open, and keeps to the right when neither is.
export const AHEAD = 1.6, ELBOW = 0.74;

/**
 * Turns a wish to go (hx, hz) at `v` into a way that hits nobody. `near` holds
 * { x, z, vx, vz, r }: those standing still need no speed, and `r` is the room
 * they want. Returns { x, z, slow }, a unit heading and a share of the speed.
 */
export function steer(me, hx, hz, v, near, out = { x: 0, z: 0, slow: 1 }) {
  let side = 0, slow = 1;
  for (const o of near) {
    const ex = o.x - me.x, ez = o.z - me.z, e = Math.hypot(ex, ez); if (e > v * AHEAD * 2 + 1.5 || e < 1e-3) continue;
    const rx = hx * v - (o.vx || 0), rz = hz * v - (o.vz || 0), rr = rx * rx + rz * rz; if (rr < 0.02) continue;
    const t = (ex * rx + ez * rz) / rr; if (t <= 0 || t > AHEAD) continue;
    const mx = ex - rx * t, mz = ez - rz * t, miss = Math.hypot(mx, mz), room = o.r || ELBOW; if (miss >= room) continue;
    const right = mx * hz - mz * hx, k = (1 - miss / room * 0.6) * (1 - t / AHEAD * 0.7); // right > 0: he would pass on my right hand
    side += right > 0.12 ? -k : k;
    if (e < room * 1.5 && (ex * hx + ez * hz) / e > 0.75) slow = Math.min(slow, Math.max(0.3, (e - room * 0.6) / room));
  }
  side = Math.max(-1.5, Math.min(1.5, side * 1.7)); const x = hx + hz * side, z = hz - hx * side, l = Math.hypot(x, z) || 1;
  out.x = x / l; out.z = z / l; out.slow = slow; return out;
}

/** How far to give way to whoever is already inside one's elbows: a push, in metres, for one moment. */
export function giveWay(me, near, dt, room = 0.52) {
  let x = 0, z = 0;
  for (const o of near) { const ex = me.x - o.x, ez = me.z - o.z, e = Math.hypot(ex, ez), r = o.r ? o.r * 0.72 : room; if (e >= r || e < 1e-3) continue; const k = (r - e) * Math.min(1, dt * 7) / e; x += ex * k; z += ez * k; }
  return { x, z };
}
