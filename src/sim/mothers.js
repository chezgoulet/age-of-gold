// Mothers who stand their ground. She sees you, puts herself between, warns you
// so that nobody could mistake it, and only then comes. A charge is quick but
// it does not turn well: step aside, run, or best of all go away when told to.

/** warn: how near her young you may come before she faces you. close: how near before she means it. Metres, m/s, seconds; `turn` in radians a second. */
export const MOTHERS = {
  pig: { warn: 11, close: 4.6, run: 6.2, turn: 1.5, secs: 2.1, reach: 1.0, call: 'snort' }, tapir: { warn: 12, close: 4.6, run: 6.0, turn: 1.3, secs: 2.2, reach: 1.2, call: 'snort' },
  cow: { warn: 11, close: 5.0, run: 6.4, turn: 1.1, secs: 2.4, reach: 1.5, call: 'snort' }, donkey: { warn: 8.5, close: 4.2, run: 5.6, turn: 1.0, secs: 1.4, reach: 1.0, call: 'snort' },
  dog: { warn: 8, close: 3.4, run: 6.6, turn: 2.1, secs: 1.7, reach: 0.8, call: 'bark' }, crocodile: { warn: 9, close: 4.6, run: 5.2, turn: 1.4, secs: 1.6, reach: 1.3, call: 'snarl' },
  hen: { warn: 3, close: 1.7, run: 2.8, turn: 4, secs: 0.7, reach: 0, bluff: true },
};
const WARN = 1.9, BRACE = 0.65, REST = 7;
const turned = (a, to, k) => { let d = (to - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + Math.max(-k, Math.min(k, d)); };

/** Whether she has her blood up. */
export const roused = (b) => !!b.ward && b.ward.do !== 'calm';
/** She has been frightened out of it, as by a shot. */
export function cowed(b) { if (b.ward) { b.ward.do = 'calm'; b.ward.rest = REST; } }

/**
 * One moment for a mother `b` { kind, x, z, yaw, brood }. `foe` is where the
 * captain stands. `scale` shrinks her distances, for a creeping man or a tame
 * beast. Returns null while she minds her own business, or { clip, v, yaw, say }
 * where `say` is 'threat', 'brace', 'charge', 'gore' or 'spent' as each begins.
 */
export function defend(b, dt, foe, { scale = 1, spare = false } = {}) {
  const M = MOTHERS[b.kind]; if (!M || !b.brood || b.dead || b.gone) return null; const w = b.ward ||= { do: 'calm', t: 0, rest: 0 }; w.rest -= dt; w.t += dt;
  let kid = null, near = 1e9; if (foe) for (const y of b.brood) { if (y.gone || y.dead || Math.hypot(y.x - b.x, y.z - b.z) > 16) continue; const d = Math.hypot(y.x - foe.x, y.z - foe.z); if (d < near) { near = d; kid = y; } }
  if (!kid) { w.do = 'calm'; return null; }
  const warn = M.warn * scale, close = M.close * scale, dx = foe.x - b.x, dz = foe.z - b.z, d = Math.hypot(dx, dz) || 1e-3, at = Math.atan2(dx, dz), go = (n, say = null) => { w.do = n; w.t = 0; return say; }, act = (clip, v, yaw, say = null) => ({ clip, v, yaw, say });
  if (w.do === 'calm') { if (near < warn && w.rest <= 0) return act('alert', 0, turned(b.yaw, at, dt * 4), go('threat', 'threat')); return null; }
  if (w.do === 'threat') {
    if (near > warn * 1.25) { go('calm'); return null; }
    if (w.t > WARN && !spare && near < close) return act('alert', 0, turned(b.yaw, at, dt * 5), go('brace', 'brace'));
    const k = Math.max(0, Math.min(1.5, near - 3.4)) / (near || 1), tx = kid.x + (foe.x - kid.x) * k - b.x, tz = kid.z + (foe.z - kid.z) * k - b.z, e = Math.hypot(tx, tz); // between him and it, but not in his face: he must have room to see her come
    if (e > 0.8 && w.t > 0.4 && w.t < 4) return act('walk', Math.min(1.8, e), turned(b.yaw, Math.atan2(tx, tz), dt * 4)); return act('alert', 0, turned(b.yaw, at, dt * 4));
  }
  if (w.do === 'brace') { // head down, and a moment to think better of it
    if (near > close * 1.7) { go('threat'); return act('alert', 0, b.yaw); }
    if (w.t > BRACE) return act('run', M.run * 0.5, at, go('charge', 'charge')); return act('creep', 0, turned(b.yaw, at, dt * 6));
  }
  if (w.do === 'charge') {
    const yaw = turned(b.yaw, at, dt * M.turn), mx = b.x + Math.sin(yaw) * M.reach * 0.75, mz = b.z + Math.cos(yaw) * M.reach * 0.75;
    if (!M.bluff && Math.hypot(mx - foe.x, mz - foe.z) < M.reach * 0.75 + 0.15) return act('run', M.run * 0.3, yaw, go('back', 'gore'));
    if (spare || w.t > M.secs || (M.bluff && d < 0.8) || near > warn * 1.5) return act('run', M.run * 0.4, yaw, go('back', 'spent')); return act('run', M.run * Math.min(1, 0.5 + w.t * 2), yaw);
  }
  const ex = kid.x - b.x, ez = kid.z - b.z, e = Math.hypot(ex, ez); if (e < 2.4 || w.t > 5) { go('calm'); w.rest = near < warn ? 3 : REST; return null; } // back to them
  return act(e > 5 ? 'run' : 'walk', Math.min(M.run * 0.5, 0.8 + e * 0.4), turned(b.yaw, Math.atan2(ex, ez), dt * 4));
}
