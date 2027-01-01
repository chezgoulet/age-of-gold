// Mothers and young. Who is in a party, and what a young thing does with its day:
// it keeps to heel, sucks, sleeps, tears about in circles, and when there is
// trouble does what its kind does, which is run with her or lie still in the grass.

import { roused } from './mothers.js';

/** dam: what the female is called when she looks different. `chance` of young at foot, `litter` how many. */
export const KIN = {
  deer: { dam: 'doe', young: 'fawn', chance: 0.75, litter: [1, 1] }, tapir: { young: 'tapirling', chance: 0.8, litter: [1, 1] }, pig: { young: 'piglet', chance: 0.45, litter: [2, 4] },
  goat: { young: 'kid', chance: 0.5, litter: [1, 2] }, cow: { young: 'calf', chance: 0.55, litter: [1, 1] }, donkey: { young: 'foal', chance: 0.5, litter: [1, 1] },
  crocodile: { young: 'hatchling', body: 'crocodile', chance: 0.55, litter: [3, 5] }, dog: { young: 'puppy', chance: 0.3, litter: [2, 4] }, hen: { young: 'chick', chance: 0.4, litter: [4, 7] },
};

/** A party of `n` grown animals and whatever they have with them: [{ kind, dam? }], `dam` an index into the list. One male leads. */
export function party(kind, n, rng) {
  const k = KIN[kind], out = []; if (!k) return Array.from({ length: n }, () => ({ kind }));
  for (let i = 0; i < n; i++) {
    const male = i === 0 && n > 1 && kind !== 'dog' && kind !== 'hen', at = out.length; out.push({ kind: male ? kind : k.dam || kind }); if (male) continue;
    if (rng.next() < k.chance) for (let q = rng.int(...k.litter); q > 0; q--) out.push({ kind: k.young, dam: at });
  }
  return out;
}

const off = (yaw, side, fore) => ({ x: Math.cos(yaw) * side + Math.sin(yaw) * fore, z: -Math.sin(yaw) * side + Math.cos(yaw) * fore });

/**
 * One young thing for one moment. `b` and `b.dam` carry x, z, yaw, state and
 * c.length; `b.nth` is its place in the litter. Returns { clip, v, head } and
 * keeps its mind in b.mind. `trouble` is where the danger stands, if there is any.
 */
export function childhood(b, dt, rng, { trouble = null, night = false } = {}) {
  const m = b.dam, w = b.way, L = m.c.length, l = b.c.length, y = b.mind ||= { do: 'heel', t: rng.float(1, 5), side: rng.next() < 0.5 ? -1 : 1 }, n = b.nth || 0, stay = (clip, head = b.yaw) => ({ clip, v: 0, head });
  if (roused(m)) { y.do = 'heel'; y.t = 2; return stay(w.milk ? 'alert' : 'idle', trouble ? Math.atan2(trouble.x - b.x, trouble.z - b.z) : b.yaw); } // behind her, and watching
  y.t -= dt; const from = trouble ? Math.hypot(b.x - trouble.x, b.z - trouble.z) : 99, dm = Math.hypot(m.x - b.x, m.z - b.z);
  if (y.do === 'flee') { if (y.t > 0) return { clip: 'run', v: w.run, head: from < 7 ? Math.atan2(b.x - trouble.x, b.z - trouble.z) : Math.atan2(m.x - b.x, m.z - b.z) }; y.do = 'heel'; y.t = 2; }
  if (w.hides) { // a fawn has no scent and knows it: it drops where it is until it is trodden on
    if (trouble && y.do !== 'hide' && (m.state === 'bolt' || m.state === 'alert')) { y.do = 'hide'; y.t = 5; }
    if (y.do === 'hide') { if (from < 2) { y.do = 'flee'; y.t = 3; return stay('run'); } if (y.t > 0 || from < 15) return stay('hide'); y.do = 'heel'; y.t = 3; }
  } else if (m.state === 'bolt') { y.do = 'heel'; y.t = 2; const o = off(m.yaw, y.side * L * 0.5, -L * 0.4 - n * l * 0.8), ex = m.x + o.x - b.x, ez = m.z + o.z - b.z, e = Math.hypot(ex, ez); return { clip: 'run', v: Math.min(w.run * 1.15, (m.way.run || 3) * 0.7 + e * 1.4), head: e > 0.8 ? Math.atan2(ex, ez) : m.yaw }; }
  const calm = m.state === 'idle' || m.state === 'feed';
  if (y.t < 0) {
    const k = rng.next(); y.t = rng.float(4, 10); y.go = false;
    y.do = night ? (w.milk ? 'lie' : 'heel') : w.milk && calm && k < 0.26 ? 'suck' : w.milk && k < 0.44 ? 'play' : w.milk && k < 0.6 ? 'lie' : k < 0.8 ? 'graze' : 'heel'; if (y.do === 'lie') y.t *= 3; if (y.do === 'play') y.t *= 0.7;
  }
  if (dm > L * 2.6 + 1.5 && y.do !== 'play') { y.do = 'heel'; y.t = Math.max(y.t, 1.5); }
  if (y.do === 'suck' && !calm) y.do = 'heel';
  if (y.do === 'lie') return stay('lie');
  if (y.do === 'graze') return stay(w.milk && l > 0.5 && dm < L ? 'idle' : 'feed');
  if (y.do === 'play') { const back = Math.atan2(m.x - b.x, m.z - b.z), out = dm > L * 1.6 + 1; return { clip: 'gambol', v: w.run * 0.42, head: out ? back : b.yaw + y.side * (0.5 + Math.sin(y.t * 2.3) * 0.6) }; }
  let o; if (y.do === 'suck') { const f = off(m.yaw, -y.side * 0.62, -0.78); o = off(m.yaw, y.side * L * (0.09 + (n >> 1) * 0.02), -L * (0.13 - n * 0.05)); o.x -= f.x * l * 0.46; o.z -= f.z * l * 0.46; y.face = Math.atan2(f.x, f.z); } else { const row = 0.35 + (n >> 1) * 0.3; o = off(m.yaw, (n % 2 ? -1 : 1) * y.side * (L * 0.42 + l * 0.35), -L * row); }
  const ex = m.x + o.x - b.x, ez = m.z + o.z - b.z, e = Math.hypot(ex, ez), slack = y.do === 'suck' ? 0.06 : 0.12 + L * 0.35;
  if (e > slack + 0.06) y.go = true; if (e < Math.min(0.09, slack)) y.go = false;
  if (y.go) { const v = Math.min(w.run * 0.7, (w.walk || 0.6) * (e > 1.5 ? 2.2 : 1), e * 3 + 0.05); return { clip: v > w.run * 0.45 ? 'run' : 'walk', v, head: Math.atan2(ex, ez) }; }
  if (y.do === 'suck') { if (calm) m.timer = Math.max(m.timer, 0.6); return stay('suck', y.face); }
  return stay('idle');
}
