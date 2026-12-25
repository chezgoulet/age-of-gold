// The pyramid of a lost city as something to climb: a great stair with flights
// fallen out of it, loose stones on the ledges, vines, and on the summit the
// four stands of the city's mechanism before the door of the temple.
// The rules are in sim/ascent.js.
import { TransformNode } from '@babylonjs/core';
import { Kit } from './architecture.js';
import { TIERS, RISE, STEP_IN, OUT, FOOT, STAIR, TOP, STANDS, edge, onFace } from '../sim/ascent.js';

const mul = (c, k) => c.map((v) => v * k), GOLD = [1, 1, 1], PALE = [1.5, 1.48, 1.35], BLACK = [0.03, 0.03, 0.035];

/** Ferns and scrub that have rooted on the ledges, thickest about the vines. For foliage.js. */
export function ledgeGreen(plan, r, y, z0) {
  const out = [], put = (q, u, p, tier, sp, s) => { const a = onFace(q, u, p); out.push({ sp, x: a.x, y: y + (tier + 1) * RISE - 0.06, z: a.z + z0, s, yaw: r.float(0, 6.28), c: [r.float(0.8, 1.05), r.float(0.9, 1.1), r.float(0.75, 0.95), 1] }); };
  for (let i = 0; i < TIERS - 1; i++) for (let q = 0; q < 4; q++) for (let n = 0; n < 7; n++) {
    const u = r.float(-edge(i) + 1, edge(i) - 1); if (q === 0 && Math.abs(u) < STAIR + 1) continue; if (plan.loose.some((s) => s.ledge === i && s.q === q && Math.abs(u - s.u) < 2)) continue;
    put(q, u, edge(i + 1) + r.float(0.72, 0.95), i, r.next() < 0.75 ? 'fern' : 'shrub0', r.float(0.3, 0.55));
  }
  for (const v of plan.vines) for (const e of [-1, 1]) for (let n = 0; n < 3; n++) { put(v.q, v.u + e * r.float(0.75, 1.7), edge(v.flight) + 0.62, v.flight - 1, 'fern', r.float(0.45, 0.75)); put(v.q, v.u + e * r.float(0.6, 1.5), edge(v.flight) - r.float(0.15, 0.5), v.flight, 'fern', r.float(0.4, 0.7)); }
  return out;
}

/** The great stair: steep, eight steps to a tier, with rubble where a flight has gone. */
export function carveStair(k, plan, r, tone, mossy) {
  const N = 8, d = STEP_IN / N;
  for (let f = 0; f < TIERS; f++) {
    const z0 = FOOT - f * STEP_IN, y0 = f * RISE;
    if (plan.broken.includes(f)) {
      for (let i = 0; i < 26; i++) { const s = r.float(0.18, 0.5), x = r.float(-STAIR + 0.2, STAIR - 0.2), z = z0 - STEP_IN + 0.12 + r.next() ** 1.6 * 1.1; k.beam(r.next() < 0.5 ? 'rubble' : 'ashlar', [x - s / 2, y0 + s * 0.3, z], [x + s / 2, y0 + s * r.float(0.25, 0.5), z + r.float(-0.2, 0.2)], s * 0.8, r.next() < 0.4 ? mossy() : tone()); }
      for (const e of [-1, 1]) for (let i = 0; i < 3; i++) { const h = r.float(0.3, 1.5 - i * 0.4); k.box('ashlar', e * (STAIR - 0.25), y0 + h / 2, z0 - STEP_IN + 0.3 + i * 0.42, 0.5, h, 0.42, tone(), 'u'); }
      continue;
    }
    for (let i = 0; i < N; i++) { const h = (i + 1) * RISE / N, z = z0 - (i + 0.5) * d; for (let c = 0; c < 4; c++) { const w = STAIR / 2, chip = r.next() < 0.12 ? 0.06 : 0; k.box('ashlar', -STAIR + (c + 0.5) * w, y0 + (h - chip) / 2, z, w - 0.012, h - chip, d + 0.01, r.next() < 0.28 ? mossy() : tone(), 'ub'); } }
  }
  for (const e of [-1, 1]) { k.box('ashlar', e * (STAIR + 0.6), 0.55, FOOT - 0.2, 1.1, 1.1, 1.5, tone(), 'u'); k.box('coral', e * (STAIR + 0.6), 1.45, FOOT - 0.1, 0.85, 0.75, 1.5, mossy()); k.box('coral', e * (STAIR + 0.6), 1.35, FOOT + 0.8, 0.7, 0.45, 0.5, tone()); } // serpents' heads
}

/** Vines, loose stones, stands, the temple door and the relic. */
export function dressAscent(scene, parent, { ascent, y, z: z0, stone: S, r }) {
  const root = new TransformNode('ascent', scene); root.parent = parent; root.position.set(0, y, z0); const plan = ascent.plan, lock = ascent.lock, tone = () => mul(S, r.float(0.75, 1.05));
  const part = (name, x, h, z, draw, under = root) => { const n = new TransformNode(name, scene), q = new Kit(); n.parent = under; draw(q); q.build(scene, n, name); n.position.set(x, h, z); return n; };
  const k = new Kit(); k.place(0, 0, 0);
  for (const v of plan.vines) {
    k.place(0, 0, 0, v.q); const base = v.flight * RISE, lip = edge(v.flight), bark = [0.95, 0.8, 0.5], leaf = () => mul([0.42, 0.85, 0.2], r.float(0.6, 1.2));
    for (let i = 0; i < 9; i++) { // stems let down over the lip, plaited
      const u0 = v.u + (i - 4) * 0.14, wob = (t) => u0 + Math.sin(t * 7 + i * 2) * 0.09, P = (t) => [wob(t), base + RISE * (1 - t) + 0.04, lip + 0.08 + t * 0.5 + Math.sin(t * 5 + i) * 0.04]; let a = [u0, base + RISE + 0.05, lip - 0.9];
      for (let n = 0; n <= 8; n++) { const b = P(n / 8); k.beam('timber', a, b, i % 3 ? 0.045 : 0.075, mul(bark, r.float(0.7, 1.2))); a = b; }
      for (let n = 0; n < 34; n++) { const t = r.next() ** 1.3, [x, h, z] = P(t), s = r.float(0.06, 0.12), e = r.float(-0.9, 0.9), c = Math.cos(e) * s, d = Math.sin(e) * s; k.poly('thatch', [[x - c, h - d, z + 0.05], [x + d, h - c, z + 0.1], [x + c, h + d, z + 0.05], [x - d, h + c, z + 0.02]], [0, 0.3, 1], leaf()); }
    }
    for (let h = 0.35; h < RISE; h += 0.36) k.beam('timber', [v.u - 0.5, base + h + r.float(-0.05, 0.05), lip + 0.58 - h * 0.2], [v.u + 0.5, base + h + r.float(-0.05, 0.05), lip + 0.58 - h * 0.2], 0.05, bark); // stems that crossed, and make rungs
  }
  k.place(0, 0, 0);
  for (const s of STANDS) { k.box('ashlar', s.x, TOP + 0.08, s.z, 1.0, 0.16, 1.0, tone()); k.cyl('ashlar', s.x, TOP + 0.16, s.z, 0.38, 0.3, 0.74, 14, tone()); k.cyl('coral', s.x, TOP + 0.9, s.z, 0.34, 0.42, 0.14, 14, tone()); }
  k.box('coral', 0, TOP + 0.42, 1.6, 0.7, 0.84, 0.6, tone()); // the plinth within
  const loose = plan.loose.map((s, i) => { // broken, and lifted clear of its neighbours
    const p = edge(s.ledge) - 0.72, a = onFace(s.q, s.u, p); k.place(0, 0, 0, s.q); k.box('timber', s.u, (s.ledge + 1) * RISE + 0.03, p, s.half * 2, 0.03, 1.36, [0.012, 0.012, 0.01]); k.place(0, 0, 0);
    const n = part(`loose${i}`, a.x, (s.ledge + 1) * RISE, a.z, (q) => { q.place(0, 0, 0, s.q); for (let c = 0; c < 4; c++) for (let d = 0; d < 2; d++) { const w = s.half / 2, o = r.float(-0.03, 0.03); q.box('ashlar', (c - 1.5) * w + o, 0.06 + r.float(-0.01, 0.03), (d - 0.5) * 0.68 - o, w - r.float(0.05, 0.11), 0.12, 0.6, mul(S, r.float(1.05, 1.3)), 'u'); } });
    return { n, t: -1, y: n.position.y, out: onFace(s.q, 0, 1) };
  });
  k.build(scene, root, 'climb');
  // The mechanism.
  const lit = [], idle = [], H = TOP + 1.04; let beam = null, pans = null;
  STANDS.forEach((s, i) => {
    if (lock.kind === 'bowls') { part(`bowl${i}`, s.x, H, s.z, (q) => q.cyl('coral', 0, 0, 0, 0.22, 0.44, 0.2, 14, mul(S, 0.6))); lit.push([part(`fire${i}`, s.x, H + 0.16, s.z, (q) => { for (let j = 0; j < 5; j++) { const a = j * 1.26; q.cyl('flame', Math.cos(a) * 0.14 * (j > 0), 0, Math.sin(a) * 0.14 * (j > 0), 0.1, 0.01, j ? 0.42 : 0.8, 7); } })]); }
    if (lock.kind === 'moons') {
      part(`disc${i}`, s.x, H + 0.55, s.z, (q) => { for (let j = 0; j < 24; j++) { const a = j / 24 * 6.2832, b = (j + 1) / 24 * 6.2832; q.poly('coral', [[0, 0, 0.05], [Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.05], [Math.cos(b) * 0.55, Math.sin(b) * 0.55, 0.05]], [0, 0, 1], [0.05, 0.055, 0.075]); q.poly('coral', [[Math.cos(a) * 0.55, Math.sin(a) * 0.55, -0.09], [Math.cos(b) * 0.55, Math.sin(b) * 0.55, -0.09], [Math.cos(b) * 0.55, Math.sin(b) * 0.55, 0.05], [Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.05]], [Math.cos(a), Math.sin(a), 0], mul(S, 0.7)); } });
      lit.push([0.55, 0, -0.55, -1].map((c, m) => part(`moon${i}_${m}`, s.x, H + 0.55, s.z, (q) => { const R = 0.46; for (let j = 0; j < 20; j++) { const a = -Math.PI / 2 + j * Math.PI / 20, b = a + Math.PI / 20; q.poly('marble', [[Math.cos(a) * R, Math.sin(a) * R, 0.1], [Math.cos(b) * R, Math.sin(b) * R, 0.1], [Math.cos(b) * R * c, Math.sin(b) * R, 0.1], [Math.cos(a) * R * c, Math.sin(a) * R, 0.1]], [0, 0, 1], PALE); } })));
    }
    if (lock.kind === 'weights') {
      const g = 0.2 * Math.cbrt(lock.sizes[i]), idol = (q) => { // squat, hands on knees, under a feathered crown
        q.cyl('gilt', 0, 0, 0, g * 0.72, g * 0.62, g * 0.22, 16, GOLD); q.cyl('gilt', 0, g * 0.22, 0, g * 0.5, g * 0.36, g * 0.75, 14, GOLD); q.cyl('gilt', 0, g * 0.95, 0.01, g * 0.3, g * 0.38, g * 0.3, 14, GOLD); q.cyl('gilt', 0, g * 1.25, 0.01, g * 0.38, g * 0.3, g * 0.25, 14, GOLD);
        for (const e of [-1, 1]) { q.beam('gilt', [e * g * 0.42, g * 0.85, 0], [e * g * 0.62, g * 0.45, g * 0.15], g * 0.17, GOLD); q.beam('gilt', [e * g * 0.62, g * 0.45, g * 0.15], [e * g * 0.3, g * 0.38, g * 0.46], g * 0.15, GOLD); q.cyl('gilt', e * g * 0.4, g * 1.1, 0.01, g * 0.1, g * 0.1, g * 0.16, 8, GOLD); q.box('timber', e * g * 0.14, g * 1.22, g * 0.37, g * 0.1, g * 0.07, 0.01, BLACK); }
        for (let n = 0; n < 7; n++) { const a = (n - 3) * 0.3; q.beam('gilt', [Math.sin(a) * g * 0.25, g * 1.4, -0.01], [Math.sin(a) * g * 0.85, g * 1.4 + Math.cos(a) * g * 0.6, -0.03], g * 0.13, GOLD); } };
      idle.push(part(`idol${i}`, s.x, H, s.z, idol)); lit.push([(under) => part(`weighed${i}`, [-0.22, 0.22, -0.2, 0.2][i], 0.03, i < 2 ? 0.16 : -0.18, idol, under)]);
    }
    if (lock.kind === 'chimes') {
      const n = lock.sizes[i], L = 0.42 + n * 0.17; part(`frame${i}`, s.x, H, s.z, (q) => { for (const e of [-1, 1]) q.beam('timber', [e * 0.42, 0, 0], [e * 0.42, 1.5, 0], 0.09, [0.4, 0.3, 0.2]); q.beam('timber', [-0.55, 1.46, 0], [0.55, 1.46, 0], 0.11, [0.4, 0.3, 0.2]); });
      idle.push(part(`chime${i}`, s.x, H + 1.42, s.z, (q) => { q.beam('cloth', [0, 0, 0], [0, -0.16, 0], 0.03, [0.4, 0.3, 0.18]); q.box('mossrock', 0, -0.16 - L / 2, 0, 0.3 + n * 0.02, L, 0.09, mul(S, 0.8)); }));
      lit.push([part(`band${i}`, 0, -0.16 - L * 0.5, 0, (q) => q.box('gilt', 0, 0, 0, 0.36 + n * 0.02, 0.1, 0.12, GOLD), idle[i])]);
    }
  });
  if (lock.kind === 'weights') {
    beam = part('beam', 0, TOP + 2.75, 3.1, (q) => { q.beam('timber', [-1.2, 0, 0], [1.2, 0, 0], 0.1, [0.4, 0.3, 0.2]); q.cyl('gilt', 0, -0.14, 0, 0.1, 0.1, 0.28, 10, GOLD); }); part('hook', 0, TOP + 2.8, 3.1, (q) => q.beam('iron', [0, 0, 0], [0, 0.5, -0.3], 0.05, [0.4, 0.35, 0.3]));
    pans = [-1, 1].map((e) => part(`pan${e}`, e * 1.2, 0, 0, (q) => { for (const a of [0.5, 2.6, 4.7]) q.beam('cloth', [0, 0, 0], [Math.cos(a) * 0.4, -0.95, Math.sin(a) * 0.4], 0.02, [0.5, 0.4, 0.25]); q.cyl('gilt', 0, -1.0, 0, 0.36, 0.46, 0.05, 16, GOLD); if (e < 0) q.box('coral', 0, -0.95 + 0.11 * Math.cbrt(lock.target), 0, 0.5, 0.22 * Math.cbrt(lock.target), 0.46, mul(S, 0.7)); }, beam));
    lit.forEach((l) => { l[0] = l[0](pans[1]); l[0].position.y = -0.95; });
  }
  const door = part('templeDoor', 0, TOP + 1.55, 2.1, (q) => { q.box('coral', 0, 0, 0, 1.68, 3, 0.3, mul(S, 0.62)); for (let j = 0; j < 4; j++) q.box('gilt', 0, -1 + j * 0.66, 0.16, 1.1 - j * 0.18, 0.09, 0.03, GOLD); });
  const relic = part('relic', 0, TOP + 0.85, 1.6, (q) => {
    if (lock.kind === 'chimes') { q.cyl('slate', 0, 0, 0, 0.13, 0.17, 0.3, 10, BLACK); q.cyl('slate', 0, 0.3, 0, 0.16, 0.12, 0.17, 10, BLACK); for (const e of [-1, 1]) { q.cyl('slate', e * 0.09, 0.46, 0, 0.04, 0.005, 0.1, 6, BLACK); q.box('gilt', e * 0.06, 0.39, 0.15, 0.06, 0.06, 0.03, GOLD); } }
    if (lock.kind === 'bowls') { for (let j = 0; j < 20; j++) { const a = j / 20 * 6.2832, b = (j + 1) / 20 * 6.2832, P = (t, R, d) => [Math.cos(t) * R, 0.36 + Math.sin(t) * R, d]; q.poly('marble', [P(a, 0, 0.05), P(a, 0.24, 0.05), P(b, 0.24, 0.05)], [0, 0, 1], [0.7, 0.62, 0.36]); q.poly('gilt', [P(a, 0.24, 0.07), P(b, 0.24, 0.07), P(b, 0.33, 0.04), P(a, 0.33, 0.04)], [0, 0, 1], GOLD); } }
    if (lock.kind === 'weights') for (let j = 0; j < 4; j++) { const g = 0.06 + j * 0.013, x = (j - 1.5) * 0.17; q.cyl('gilt', x, 0, 0, g * 1.1, g * 0.7, g * 2, 12, GOLD); q.cyl('gilt', x, g * 2, 0, g * 0.6, g * 0.75, g * 0.9, 12, GOLD); q.cyl('gilt', x, g * 2.9, 0, g * 1.05, g * 0.5, g * 0.5, 12, GOLD); }
    if (lock.kind === 'moons') { q.cyl('slate', 0, 0, 0, 0.1, 0.24, 0.16, 12, [0.3, 0.36, 0.4]); q.cyl('slate', 0, 0.16, 0, 0.24, 0.2, 0.14, 12, [0.34, 0.4, 0.45]); q.cyl('slate', 0, 0.3, 0, 0.2, 0.04, 0.12, 12, [0.4, 0.46, 0.5]); }
  });
  const ring = [0, 0, 0, 0]; let lean = 0, open = ascent.taken ? 1 : 0;
  return {
    /** A struck chime or a touched stand moves. */
    touch(i) { ring[i] = 1; },
    update(dt, time) {
      lock.state.forEach((v, i) => { ring[i] *= Math.exp(-dt * 1.6); lit[i].forEach((n, m) => n.setEnabled(lock.kind === 'moons' ? m === v : !!v)); if (lock.kind === 'weights') idle[i].setEnabled(!v); if (lock.kind === 'chimes') idle[i].rotation.x = Math.sin(time * 9) * 0.16 * ring[i]; if (lock.kind === 'bowls') lit[i][0].scaling.y = 1 + Math.sin(time * 12 + i * 2) * 0.1; });
      if (beam) { const want = Math.max(-1, Math.min(1, lock.lean / 7)) * 0.3; lean += (want - lean) * Math.min(1, dt * 3); beam.rotation.z = -lean; for (const p of pans) p.rotation.z = lean; }
      open += ((lock.solved ? 1 : 0) - open) * Math.min(1, dt * 1.2); door.position.y = TOP + 1.55 - open * 3.05; relic.setEnabled(!ascent.taken); relic.rotation.y = 0;
      loose.forEach((s, i) => { if (!ascent.fallen.has(i) || s.t > 1.6) return; s.t = Math.max(0, s.t) + dt; s.n.position.y = s.y - 5 * s.t * s.t; s.n.position.x += s.out.x * dt * 2.2; s.n.position.z += s.out.z * dt * 2.2; s.n.rotation.x += dt * 2; s.n.rotation.z += dt * 1.3; if (s.t > 1.6) s.n.setEnabled(false); });
    },
  };
}
