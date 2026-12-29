// Sword cuts. The library's are links of one showpiece: each leaves the fighter
// with his back to his man, for the next to spin him round again. Played singly
// they turned a duel into a dance. These are made from them at load: the arm's
// work is kept, the body turns no further than a fencer's, the feet hold the
// ground but for one step into the blow, and each comes back to the guard.
import { Animation, AnimationGroup, Quaternion, Vector3 } from '@babylonjs/core';

const FPS = 30, HIPS = 0.62, CHEST = 1.2, STOOP = 0.5; // radians the hips and the chest may turn off the line, and the back lean
/** clip made: from which clips, seconds to draw back into it, how fast, how deep the step, and how far the arm is tipped down. */
export const CUTS = {
  Cut_Right: { of: ['Sword_Regular_A', 'Sword_Regular_A_Rec'], lead: 0.12, step: 0.3 },
  Cut_Left: { of: ['Sword_Regular_B', 'Sword_Regular_B_Rec'], lead: 0.26, step: 0.3 },
  Cut_Low: { of: ['Sword_Regular_B', 'Sword_Regular_B_Rec'], lead: 0.26, step: 0.36, tip: 0.5 },
  Cut_Down: { of: ['Sword_Attack'], lead: 0.12, step: 0.32 },
  Cut_Great: { of: ['Sword_Attack'], lead: 0.2, step: 0.46, pace: 0.85, tip: -0.12 },
};
const smooth = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
export const soften = (x, most) => most * Math.tanh(x / most);
const between = (a, b) => { const d = Vector3.Dot(a, b); if (d < -0.9999) return Quaternion.RotationAxis(new Vector3(1, 0, 0), Math.PI); const c = Vector3.Cross(a, b); return new Quaternion(c.x, c.y, c.z, 1 + d).normalize(); };
/** How far a turn goes about an axis. */
export const twist = (q, up) => { const a = 2 * Math.atan2(q.x * up.x + q.y * up.y + q.z * up.z, q.w); return Math.atan2(Math.sin(a), Math.cos(a)); };

export function makeCuts(scene, clips, clipMeta) {
  const guard = clips.get('Guard_Stand_Loop'); if (!guard) return;
  const nodes = new Map(); for (const t of guard.targetedAnimations) nodes.set(t.target.name, t.target);
  const bones = [], at = new Map(), visit = (n) => { if (at.has(n.name)) return at.get(n.name); const p = nodes.get(n.parent?.name), parent = p ? visit(p) : -1; at.set(n.name, bones.length); bones.push({ name: n.name, parent, q: n.rotationQuaternion.clone(), t: n.position.clone() }); return bones.length - 1; };
  for (const n of nodes.values()) visit(n); const I = (k) => at.get(k), hipBone = I('pelvis');
  const solve = (Q, hip) => { const W = [], P = []; bones.forEach((r, i) => { const t = i === hipBone ? hip : r.t; if (r.parent < 0) { W[i] = Q[i].clone(); P[i] = t.clone(); } else { W[i] = W[r.parent].multiply(Q[i]); P[i] = P[r.parent].add(t.applyRotationQuaternion(W[r.parent])); } }); return { W, P }; };
  const poseAt = (g, f) => { const Q = bones.map((r) => r.q.clone()); let hip = bones[hipBone].t.clone(); for (const t of g.targetedAnimations) { const i = I(t.target.name); if (i === undefined) continue; if (t.animation.targetProperty === 'rotationQuaternion') Q[i] = t.animation.evaluate(f).clone().normalize(); else if (i === hipBone && t.animation.targetProperty === 'position') hip = t.animation.evaluate(f).clone(); } return { Q, hip }; };
  const R = solve(bones.map((r) => r.q), bones[hipBone].t), up = R.P[I('Head')].subtract(R.P[hipBone]).normalize(), fwd = R.P[I('ball_l')].subtract(R.P[I('foot_l')]); fwd.subtractInPlace(up.scale(Vector3.Dot(fwd, up))).normalize();
  const G = poseAt(guard, guard.from), S = solve(G.Q, G.hip), leg = Vector3.Distance(R.P[I('thigh_l')], R.P[I('calf_l')]) + Vector3.Distance(R.P[I('calf_l')], R.P[I('foot_l')]);
  const ahead = (s) => Vector3.Dot(S.P[I(`foot_${s}`)], fwd), front = ahead('l') > ahead('r') ? 'l' : 'r', across = Vector3.Cross(up, fwd).normalize();
  const hipUp = bones[hipBone].parent < 0 ? null : (W) => Quaternion.Inverse(W[bones[hipBone].parent]);

  for (const [name, c] of Object.entries(CUTS)) {
    const parts = c.of.map((k) => clips.get(k)); if (parts.some((g) => !g)) continue;
    const pace = c.pace || 1, spans = parts.map((g) => (g.to - g.from) / g.targetedAnimations[0].animation.framePerSecond / pace), body = spans.reduce((a, b) => a + b, 0), long = c.lead + body, N = Math.round(long * FPS), frames = [];
    let h0 = null, c0 = null;
    for (let i = 0; i <= N; i++) {
      let t = Math.max(0, i / FPS - c.lead), k = 0; while (k < parts.length - 1 && t > spans[k]) t -= spans[k++];
      const g = parts[k], { Q } = poseAt(g, g.from + Math.min(1, t / spans[k]) * (g.to - g.from)), W = solve(Q, G.hip).W, chest = I('spine_03');
      const turn = (b, was) => { let a = twist(W[b].multiply(Quaternion.Inverse(R.W[b])), up); if (was !== null) while (a - was > Math.PI) a -= 2 * Math.PI; if (was !== null) while (a - was < -Math.PI) a += 2 * Math.PI; return a; };
      const h = h0 = turn(hipBone, h0), b = c0 = turn(chest, c0), dh = soften(h, HIPS) - h, db = soften(b, CHEST) - b - dh;
      // Take the spin out of the hips, and what is left of it out of the spine.
      const about = (bone, by) => { const M = solve(Q, G.hip).W, P = bones[bone].parent, w = Quaternion.RotationAxis(up, by).multiply(M[bone]); Q[bone] = P < 0 ? w : Quaternion.Inverse(M[P]).multiply(w).normalize(); };
      about(hipBone, dh); about(I('spine_01'), db / 2); about(I('spine_02'), db / 2);
      { const { P } = solve(Q, G.hip), v = P[I('neck_01')].subtract(P[hipBone]).normalize(), a = Math.acos(Math.min(1, Vector3.Dot(v, up))), x = Vector3.Cross(v, up); // nor does he bow to his man
        if (x.lengthSquared() > 1e-6) { x.normalize(); for (const k of ['spine_01', 'spine_02']) { const b = I(k), M = solve(Q, G.hip).W; Q[b] = Quaternion.Inverse(M[bones[b].parent]).multiply(Quaternion.RotationAxis(x, (a - soften(a, STOOP)) / 2)).multiply(M[b]).normalize(); } } }
      const e = smooth(i / FPS / Math.max(0.08, c.lead)) * smooth((long - i / FPS) / Math.min(0.5, body * 0.4));
      if (c.tip) { const M = solve(Q, G.hip).W, u = I('upperarm_r'); Q[u] = Quaternion.Inverse(M[bones[u].parent]).multiply(Quaternion.RotationAxis(across, c.tip).multiply(M[u])).normalize(); }
      const F = Q.map((q, j) => Quaternion.Slerp(G.Q[j], q, e)); // his eyes stay where they were: on the other
      for (const [k, w] of [['neck_01', 0.4], ['Head', 0.85]]) { const b = I(k), M = solve(F, G.hip).W; F[b] = Quaternion.Inverse(M[bones[b].parent]).multiply(Quaternion.Slerp(M[b], S.W[b], w)).normalize(); }
      frames.push(F);
    }
    // The blow lands where the hand is going fastest.
    const hand = frames.map((Q) => solve(Q, G.hip).P[I('hand_r')]); let strike = 1, most = 0; const from = Math.round(c.lead * FPS); for (let i = from + 1; i <= N; i++) { const v = Vector3.Distance(hand[i], hand[i - 1]); if (v > most) { most = v; strike = i; } }
    const hips = frames.map((Q, i) => {
      const t = (i - strike) / FPS, go = smooth((t + 0.24) / 0.24) * (1 - smooth((t - 0.14) / 0.42)), W0 = solve(Q, G.hip).W;
      const move = fwd.scale(leg * c.step * 0.5 * go).subtract(up.scale(leg * 0.075 * go)), hip = G.hip.add(hipUp ? move.applyRotationQuaternion(hipUp(W0)) : move);
      for (const s of ['l', 'r']) { // both feet where the guard had them, the front one a step on
        const [T, C, F] = ['thigh', 'calf', 'foot'].map((q) => I(`${q}_${s}`)), lead = s === front, goal = S.P[F].clone(); if (lead) goal.addInPlace(fwd.scale(leg * c.step * go)).addInPlace(up.scale(leg * 0.13 * 4 * go * (1 - go)));
        const aim = (b, child, to) => { const { W, P } = solve(Q, hip), w = between(P[child].subtract(P[b]).normalize(), to.subtract(P[b]).normalize()).multiply(W[b]); Q[b] = Quaternion.Inverse(W[bones[b].parent]).multiply(w).normalize(); };
        Q[T] = G.Q[T].clone(); Q[C] = G.Q[C].clone(); const { P } = solve(Q, hip), a = Vector3.Distance(P[T], P[C]), b = Vector3.Distance(P[C], P[F]), d = Math.min(a + b - 1e-4 * leg, Vector3.Distance(goal, P[T])), dir = goal.subtract(P[T]).normalize(), x = (a * a - b * b + d * d) / (2 * d);
        const knee = S.P[C].subtract(S.P[T].add(S.P[F]).scale(0.5)).add(fwd.scale(leg * 0.05)); knee.subtractInPlace(dir.scale(Vector3.Dot(knee, dir))).normalize();
        aim(T, C, P[T].add(dir.scale(x)).add(knee.scale(Math.sqrt(Math.max(0, a * a - x * x))))); aim(C, F, goal);
        const M = solve(Q, hip).W; Q[F] = Quaternion.Inverse(M[C]).multiply(S.W[F]).normalize(); const ball = I(`ball_${s}`); if (ball !== undefined) Q[ball] = G.Q[ball].clone();
      }
      return hip;
    });
    const out = new AnimationGroup(name, scene), track = (b, prop, type, K) => { const a = new Animation(`${name}_${b}_${prop}`, prop, FPS, type, Animation.ANIMATIONLOOPMODE_CYCLE); a.setKeys(K); out.addTargetedAnimation(a, nodes.get(b)); };
    bones.forEach((r, j) => { let last = null; track(r.name, 'rotationQuaternion', Animation.ANIMATIONTYPE_QUATERNION, frames.map((Q, i) => { const q = Q[j]; if (last && Quaternion.Dot(last, q) < 0) q.scaleInPlace(-1); last = q; return { frame: i, value: q }; })); });
    track('pelvis', 'position', Animation.ANIMATIONTYPE_VECTOR3, hips.map((value, i) => ({ frame: i, value })));
    out.normalize(0, N); clips.set(name, out); clipMeta.set(name, { from: 0, to: N, frames: N, fps: FPS, duration: N / FPS, strike: strike / FPS, targets: out.targetedAnimations.length, source: 'cut' });
  }
}
