// Houses knocked about by gunfire. The hole itself is cut by the wall's own
// shader; this puts behind it what a hole shows: a broken inner leaf, a dark
// room, a floor torn off short, charred beams, and the wall lying in the street.
import { TransformNode } from '@babylonjs/core';
import { RNG } from '../core/rng.js';
import { Kit, setHoles } from './architecture.js';
import { TOWN_Y } from './terrain.js';

const BASE = TOWN_Y, SOOT = [0.16, 0.13, 0.11], STONE = [0.62, 0.55, 0.47];

function ruin(scene, parent, s, i) {
  const k = new Kit(), rng = new RNG(`${s.b}:${s.u.toFixed(2)}`, 'ruin'), leaf = new Kit(), q = Math.atan2(s.nx, s.nz) / (Math.PI / 2);
  k.place(s.x, BASE, s.z, q); leaf.place(s.x, BASE, s.z, q);
  // Local frame: +z out of the wall, x along it. Keep inside the house.
  const side = s.nx ? -s.nx : s.nz, mid = -s.u * side, lo = Math.max(mid - s.w / 2 + 0.06, -s.r - 1.1), hi = Math.min(mid + s.w / 2 - 0.06, s.r + 1.1), D = Math.min(s.deep - 0.2, 3.6), H = s.h - 0.06, far = -D;
  const top = s.y > H - 1 ? H - 0.4 : H;
  leaf.poly('rubble', [[lo, 0, -0.3], [hi, 0, -0.3], [hi, H, -0.3], [lo, H, -0.3]], [0, 0, 1], STONE);
  const wall = [0.2, 0.175, 0.15], ao = { ao: [0.6, 0.6, 1, 1] };
  k.poly('plaster_worn', [[lo, 0, far], [hi, 0, far], [hi, top, far], [lo, top, far]], [0, 0, 1], wall, ao);
  k.poly('plaster_worn', [[lo, 0, far], [lo, 0, -0.1], [lo, top, -0.1], [lo, top, far]], [1, 0, 0], wall, ao);
  k.poly('plaster_worn', [[hi, 0, far], [hi, 0, -0.1], [hi, top, -0.1], [hi, top, far]], [-1, 0, 0], wall, ao);
  k.poly('planks', [[lo, 0.42, far], [hi, 0.42, far], [hi, 0.42, -0.1], [lo, 0.42, -0.1]], [0, 1, 0], [0.3, 0.25, 0.2]);
  if (s.h > 4) for (let x = lo + 0.2, n = 0; x < hi; x += 0.46, n++) { const end = -0.5 - rng.next() * 1.3 * (Math.abs(x) < s.r ? 1 : 0.2); k.box('planks', x, 3.27, (far + end) / 2, 0.43, 0.1, end - far, [0.34, 0.28, 0.22]); if (n % 2) k.box('timber', x, 3.1, (far + end) / 2, 0.14, 0.2, end - far, SOOT); }
  // A hole in the roof shows scorched boarding, not the hill behind. It keeps under the pitch of any roof we build.
  if (s.y > H - 1 && !s.flat) {
    const X = Array.from({ length: 7 }, (_, n) => lo + (hi - lo) * n / 6), Z = [-0.32, -1.1, -2, -3.2].filter((z) => z > -s.deep / 2), at = (x, z) => [x, H - 0.28 + 0.4 * Math.max(0, Math.min(-z, x - mid + s.w / 2, mid + s.w / 2 - x)), z];
    for (let n = 0; n < 6; n++) for (let m = 0; m < Z.length - 1; m++) k.poly('planks', [at(X[n], Z[m]), at(X[n + 1], Z[m]), at(X[n + 1], Z[m + 1]), at(X[n], Z[m + 1])], [0, 1, 0.5], [0.2, 0.165, 0.135]);
  }
  // Beams that held the wall or the roof, snapped and hanging.
  for (let n = 0; n < 4; n++) { const x = rng.float(-0.75, 0.75) * s.r, y = s.y + rng.float(-0.2, 0.7) * s.r, up = s.y > H - 1; k.beam('timber', [x, up ? s.y + 0.1 : y, -1.6 - rng.next()], [x + rng.float(-0.7, 0.7), y - rng.float(0.2, 0.9), rng.float(-0.1, 0.55)], rng.float(0.1, 0.17), SOOT); }
  // The heap at the foot: a low mound with the bigger pieces lying on it.
  const R = s.r * 1.25, N = 9, ring = (a, f) => { const w = 0.85 + 0.3 * Math.sin(a * 5 + i * 1.7); return [Math.cos(a) * R * f * w, 0.42 * (1 - f) ** 1.4 * (0.9 + 0.25 * Math.sin(a * 3 + i)) * s.r * 0.75 + 0.02, 0.02 + Math.sin(a) * R * 0.95 * f * w]; };
  for (let a = 0; a < N; a++) for (const [f0, f1] of [[0, 0.35], [0.35, 0.7], [0.7, 1]]) { const p = (a / N) * Math.PI, e = ((a + 1) / N) * Math.PI, m = (p + e) / 2, P = [ring(p, f1), ring(e, f1), ring(e, f0), ring(p, f0)]; k.poly('rubble', f0 ? P : P.slice(0, 3), [Math.cos(m) * 0.5, 1, Math.sin(m) * 0.5], [0.5, 0.44, 0.37]); }
  for (let n = 0; n < 26; n++) {
    const a = rng.next() * Math.PI, f = rng.next() ** 0.7 * 1.25, p = ring(a, Math.min(1, f)), x = Math.cos(a) * R * f, z = 0.1 + Math.sin(a) * R * f, z1 = rng.float(0.12, 0.36) * (1.25 - f * 0.5), t = rng.float(-0.5, 0.5), L = z1 * rng.float(0.35, 1.05), y = p[1] + z1 * 0.25, c = rng.float(0.75, 1.1);
    const A = [x - Math.cos(t * 3) * L, y - t * L * 0.7, z - Math.sin(t * 3) * L], B = [x + Math.cos(t * 3) * L, y + t * L * 0.7, z + Math.sin(t * 3) * L], v = STONE.map((g) => g * c);
    k.beam('rubble', A, B, z1, v); const h = z1 / 2; for (const [o, d] of [[A, -1], [B, 1]]) { const sx = -Math.sin(t * 3) * h, sz = Math.cos(t * 3) * h; k.poly('rubble', [[o[0] - sx, o[1] - h, o[2] - sz], [o[0] + sx, o[1] - h, o[2] + sz], [o[0] + sx, o[1] + h, o[2] + sz], [o[0] - sx, o[1] + h, o[2] - sz]], [Math.cos(t * 3) * d, 0, Math.sin(t * 3) * d], v); }
  }
  for (let n = 0; n < 3; n++) { const a = rng.float(0.4, 2.7), x = Math.cos(a) * R * 0.7; k.beam('timber', [x, 0.14, 0.3 + rng.next()], [x + rng.float(-1.1, 1.1), 0.2 + rng.next() * 0.5, 0.7 + rng.next() * 1.3], 0.13, SOOT); }
  return [...k.build(scene, parent, `ruin${i}`, 'ruin'), ...leaf.build(scene, parent, `ruinLeaf${i}`, 'leaf')];
}

/** The wounds of one town at a time: the one the player is in or beside. */
export class Ruins {
  constructor(scene) { this.scene = scene; this.root = new TransformNode('ruins', scene); this.sig = ''; this.meshes = []; }
  /** Idempotent: call as often as you like. Returns true when something changed. */
  show(port, origin) {
    const scars = port?.scars || [], sig = scars.length ? `${port.id}|${scars.map((s) => `${s.b}${s.x.toFixed(1)}${s.z.toFixed(1)}${s.r.toFixed(2)}`).join()}` : '';
    if (sig === this.sig) return false; this.sig = sig;
    for (const m of this.meshes) m.dispose(false, false); this.meshes = [];
    if (scars.length) { this.root.position.set(origin.x, 0, origin.z); this.meshes = scars.flatMap((s, i) => ruin(this.scene, this.root, s, i)); }
    setHoles(scars.map((s) => ({ x: origin.x + s.x, y: BASE + s.y, z: origin.z + s.z, r: s.r }))); return true;
  }
}
