import { describe, expect, it } from 'vitest';
import { FOLDED, GESTURES, MANNERS } from '../src/render/poses.js';
import { TALK, gaitOf, hemTurn } from '../src/render/people.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';

describe('talking with the hands', () => {
  it('begins and ends as people stand, so any gesture can follow any', () => {
    for (const [name, g] of Object.entries(GESTURES)) { expect(TALK).toContain(name); for (const u of [0, 1]) expect(g.at(u).k).toBe(0); expect(g.at(0.5).k).toBe(1); }
  });
  it('asks for nothing an arm cannot reach, and never jumps', () => {
    for (const g of Object.values(GESTURES)) for (const s of ['l', 'r']) { let was = null; for (let u = 0; u <= 1; u += 1 / 120) {
      const h = g.at(u)[s]; if (!h) continue; expect(Math.hypot(h.at[0] - 0.19, h.at[1] - 1.44, h.at[2])).toBeLessThan(0.58); if (was) expect(Math.hypot(...h.at.map((v, i) => v - was[i]))).toBeLessThan(0.03); was = h.at;
    } }
  });
  it('has the plain manner between the others', () => { expect(TALK.filter((t) => t === 'talk').length).toBeGreaterThanOrEqual(2); });
});

describe('carriage', () => {
  it('keeps to what arms can reach and joins up at the end of the loop', () => {
    for (const [name, m] of Object.entries(MANNERS)) { const a = m.at(0), b = m.at(1); for (const k of ['lean', 'turn', 'nod', 'sway']) expect(a[k] || 0, `${name} ${k}`).toBeCloseTo(b[k] || 0, 6);
      for (const s of ['l', 'r']) for (const u of [0, 0.25, 0.5, 0.75]) { const h = m.at(u)[s]; if (h) expect(Math.hypot(h.at[0] - 0.19, h.at[1] - 1.44, h.at[2]), name).toBeLessThan(0.58); } }
  });
  it('folds the arms clear of each other, with the elbows out', () => {
    for (let u = 0; u <= 1; u += 0.1) { const { l, r } = FOLDED.armsFolded.at(u); expect(r.at[1] - l.at[1]).toBeGreaterThan(0.07); for (const h of [l, r]) { expect(h.elbow[0]).toBeGreaterThan(0.5); expect(Math.hypot(h.at[0] - 0.19, h.at[1] - 1.44, h.at[2])).toBeLessThan(0.45); } }
  });
  it('differs from one person to the next, and fits the person', () => {
    const seen = new Set(); for (let s = 1; s < 4000; s += 37) for (const [k, f] of [['merchant', false], ['vendor', true], ['sailor', false]]) for (const g of gaitOf(k, f, s)) seen.add(g);
    for (const name of Object.keys(MANNERS)) expect(seen.has(name), name).toBe(true); expect(gaitOf('soldier', false, 99)).toEqual(['walk', 'idle']); expect(gaitOf('sailor', false, 77)).toEqual(gaitOf('sailor', false, 77));
  });
});

describe('the hang of a gown', () => {
  const bent = (a) => Quaternion.RotationAxis(new Vector3(1, 0, 0), a), rest = Quaternion.Identity(), shin = new Vector3(0, -0.45, 0), turn = (thigh, knee) => 2 * Math.acos(Math.min(1, Math.abs(hemTurn(bent(thigh), rest, shin, bent(knee), rest).w)));
  it('hardly stirs at a slow step, is pushed by a high heel, and drapes whole over a lap', () => {
    expect(turn(0.3, 0.2)).toBeLessThan(0.1); const high = turn(-0.2, 1.1); expect(high).toBeGreaterThan(0.7); expect(high).toBeLessThan(1); expect(turn(1.5, 1.5)).toBeCloseTo(1.5, 3);
  });
  it('never jumps as the knee bends', () => { let was = 0; for (let a = 0; a < 2; a += 0.01) { const t = turn(-0.1, a); expect(t - was).toBeLessThan(0.02); expect(t).toBeGreaterThanOrEqual(was - 1e-6); was = t; } });
});
