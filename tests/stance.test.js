import { describe, it, expect } from 'vitest';
import { Quaternion, Vector3 } from '@babylonjs/core';
import { straighten } from '../src/render/stance.js';
// A stick figure facing +z, y up, bones along their rest offsets.
const I = Quaternion.Identity, V = (x, y, z) => new Vector3(x, y, z), B = [['root', -1, V(0, 0, 0)], ['pelvis', 0, V(0, 1, 0)], ['spine_01', 1, V(0, 0.2, 0)], ['Head', 2, V(0, 0.5, 0)]];
for (const [s, k] of [['l', 1], ['r', -1]]) { const n = B.length; B.push([`thigh_${s}`, 1, V(0.1 * k, 0, 0)], [`calf_${s}`, n, V(0, -0.48, 0)], [`foot_${s}`, n + 1, V(0, -0.44, 0)], [`ball_${s}`, n + 2, V(0, -0.06, 0.14)]); const m = B.length; B.push([`upperarm_${s}`, 2, V(0.2 * k, 0.4, 0)], [`lowerarm_${s}`, m, V(0.28 * k, 0, 0)], [`hand_${s}`, m + 1, V(0.25 * k, 0, 0)]); }
const rest = B.map(([name, parent, t]) => ({ name, parent, t, q: I() }));
const place = (pose) => { const W = [], P = {}; rest.forEach((r, i) => { const q = pose.get(r.name)?.rotationQuaternion || r.q, t = pose.get(r.name)?.position || r.t; if (r.parent < 0) { W[i] = { q, p: t }; } else { const o = W[r.parent]; W[i] = { q: o.q.multiply(q), p: o.p.add(t.applyRotationQuaternion(o.q)) }; } P[r.name] = W[i].p; }); return P; };
describe('standing at ease', () => {
  const X = V(1, 0, 0), Z = V(0, 0, 1), crouch = new Map([['spine_01', { rotationQuaternion: Quaternion.RotationAxis(X, 0.5) }]]); for (const [s, k] of [['l', 1], ['r', -1]]) { crouch.set(`thigh_${s}`, { rotationQuaternion: Quaternion.RotationAxis(Z, 0.45 * k).multiply(Quaternion.RotationAxis(X, -0.6)) }); crouch.set(`calf_${s}`, { rotationQuaternion: Quaternion.RotationAxis(X, 0.9) }); }
  const a = place(crouch), b = place(straighten(rest, crouch, 0.75, true));
  it('takes the crouch out: feet under the hips, knees nearly straight, back up', () => {
    expect(Math.abs(b.foot_l.x - b.foot_r.x)).toBeLessThan(0.36); expect(Math.abs(b.foot_l.x - b.foot_r.x)).toBeLessThan(Math.abs(a.foot_l.x - a.foot_r.x) * 0.7);
    expect(b.pelvis.y).toBeGreaterThan(0.95); expect(b.Head.y).toBeGreaterThan(1.62); expect(b.Head.z).toBeLessThan(a.Head.z * 0.5);
  });
  it('stands on the ground with the hands hanging by the thighs', () => {
    expect(Math.min(b.foot_l.y, b.foot_r.y)).toBeCloseTo(0.08, 3); for (const s of ['l', 'r']) { expect(b[`hand_${s}`].y).toBeLessThan(b.pelvis.y + 0.2); expect(Math.abs(b[`hand_${s}`].x)).toBeLessThan(0.35); }
  });
});
describe('clothes nobody chose', () => {
  it('are coloured, steady for each person and varied across a crowd', async () => {
    const { wardrobeDye } = await import('../src/render/people.js');
    const crowd = Array.from({ length: 40 }, (_, i) => wardrobeDye('sailor', `s${i}`));
    expect(crowd.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true); expect(new Set(crowd).size).toBeGreaterThan(4);
    expect(wardrobeDye('sailor', 's3')).toBe(crowd[3]); expect(wardrobeDye('priest', 'x')).toBeNull(); expect(wardrobeDye('guard', 'x')).toBeNull();
  });
});
