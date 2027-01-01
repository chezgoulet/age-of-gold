// The working model of a body used when clips are remade at load: its bones in
// order, where a pose puts them, and how to set a foot at a point.
import { Quaternion, Vector3 } from '@babylonjs/core';

export const between = (a, b) => { const d = Vector3.Dot(a, b); if (d < -0.9999) return Quaternion.RotationAxis(new Vector3(1, 0, 0), Math.PI); const c = Vector3.Cross(a, b); return new Quaternion(c.x, c.y, c.z, 1 + d).normalize(); };

/** Read the skeleton a clip is written for. Needs a clip that moves every bone. */
export function readSkeleton(clip) {
  const nodes = new Map(); for (const t of clip.targetedAnimations) nodes.set(t.target.name, t.target);
  const bones = [], at = new Map(), visit = (n) => { if (at.has(n.name)) return at.get(n.name); const p = nodes.get(n.parent?.name), parent = p ? visit(p) : -1; at.set(n.name, bones.length); bones.push({ name: n.name, parent, q: n.rotationQuaternion.clone(), t: n.position.clone() }); return bones.length - 1; };
  for (const n of nodes.values()) visit(n);
  const I = (k) => at.get(k), hipBone = I('pelvis');
  const solve = (Q, hip) => { const W = [], P = []; bones.forEach((r, i) => { const t = i === hipBone ? hip : r.t; if (r.parent < 0) { W[i] = Q[i].clone(); P[i] = t.clone(); } else { W[i] = W[r.parent].multiply(Q[i]); P[i] = P[r.parent].add(t.applyRotationQuaternion(W[r.parent])); } }); return { W, P }; };
  const poseAt = (g, f) => { const Q = bones.map((r) => r.q.clone()); let hip = bones[hipBone].t.clone(); for (const t of g.targetedAnimations) { const i = I(t.target.name); if (i === undefined) continue; if (t.animation.targetProperty === 'rotationQuaternion') Q[i] = t.animation.evaluate(f).clone().normalize(); else if (i === hipBone && t.animation.targetProperty === 'position') hip = t.animation.evaluate(f).clone(); } return { Q, hip }; };
  const R = solve(bones.map((r) => r.q), bones[hipBone].t), up = R.P[I('Head')].subtract(R.P[hipBone]).normalize(), fwd = R.P[I('ball_l')].subtract(R.P[I('foot_l')]); fwd.subtractInPlace(up.scale(Vector3.Dot(fwd, up))).normalize();
  const leg = Vector3.Distance(R.P[I('thigh_l')], R.P[I('calf_l')]) + Vector3.Distance(R.P[I('calf_l')], R.P[I('foot_l')]);
  /** Move the hips, given a world offset. */
  const shiftHip = (Q, hip, move) => { const p = bones[hipBone].parent; return hip.add(p < 0 ? move : move.applyRotationQuaternion(Quaternion.Inverse(solve(Q, hip).W[p]))); };
  /** Bend a leg so that its ankle comes to `goal`, the knee going towards `knee`. Out of reach, it straightens towards it. */
  const reach = (Q, hip, s, goal, knee) => {
    const [T, C, F] = ['thigh', 'calf', 'foot'].map((q) => I(`${q}_${s}`)), aim = (b, child, to) => { const { W, P } = solve(Q, hip), w = between(P[child].subtract(P[b]).normalize(), to.subtract(P[b]).normalize()).multiply(W[b]); Q[b] = Quaternion.Inverse(W[bones[b].parent]).multiply(w).normalize(); };
    const { P } = solve(Q, hip), a = Vector3.Distance(P[T], P[C]), b = Vector3.Distance(P[C], P[F]), d = Math.min(a + b - 1e-4 * leg, Vector3.Distance(goal, P[T])), dir = goal.subtract(P[T]).normalize(), x = (a * a - b * b + d * d) / (2 * d), k = knee.subtract(dir.scale(Vector3.Dot(knee, dir))).normalize();
    aim(T, C, P[T].add(dir.scale(x)).add(k.scale(Math.sqrt(Math.max(0, a * a - x * x))))); aim(C, F, goal);
  };
  return { nodes, bones, I, hipBone, solve, poseAt, R, up, fwd, leg, shiftHip, reach };
}
