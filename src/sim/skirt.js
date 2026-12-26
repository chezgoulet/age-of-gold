// Walking square into a trestle or a cart: step round the nearer end of it, as
// anybody would, instead of marching on the spot. A long wall still stops you.
const REACH = 2.8, AHEAD = [0.3, 0.6, 0.9];

/** Whether a walker of this girth would be inside something at (x, z). */
export const standsClear = (obstacles, clutter, girth) => (x, z) => !obstacles.some((o) => !o.climb && Math.abs(x - o.x) < o.w / 2 + girth && Math.abs(z - o.z) < o.d / 2 + girth) && !clutter.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 0.35);

/** The step to take instead of (dx, dz) when pushing gets the walker nowhere, or null to go on as asked. `memo` lasts between frames. */
export function skirt(clear, pos, dx, dz, memo) {
  const step = Math.hypot(dx, dz); if (step < 1e-5) return null; const f = { x: dx / step, z: dz / step }, gone = memo.x == null ? step : Math.hypot(pos.x - memo.x, pos.z - memo.z);
  memo.x = pos.x; memo.z = pos.z; const open = (x, z) => AHEAD.every((k) => clear(x + f.x * k, z + f.z * k));
  if (memo.side) { memo.still = gone < step * 0.2 ? memo.still + 1 : 0; memo.left -= step; if (open(pos.x, pos.z) || memo.left < 0 || memo.still > 15) { memo.side = 0; memo.still = 0; } }
  else {
    memo.still = gone < step * 0.35 ? (memo.still || 0) + 1 : 0; if (memo.still < 6 || memo.still % 6) return null;
    for (let k = 0.25; k <= REACH && !memo.side; k += 0.25) for (const s of [1, -1]) {
      const at = (d) => [pos.x - f.x * 0.12 + f.z * s * d, pos.z - f.z * 0.12 - f.x * s * d]; if (!open(...at(k))) continue;
      let way = true; for (let d = 0.25; d <= k && way; d += 0.25) way = clear(...at(d)) || clear(at(d)[0] - f.x * 0.2, at(d)[1] - f.z * 0.2); if (way) { memo.side = s; memo.left = k + 1.5; memo.still = 0; break; }
    }
  }
  return memo.side ? { x: f.z * memo.side * step * 0.9, z: -f.x * memo.side * step * 0.9 } : null;
}
