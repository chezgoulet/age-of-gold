// Sword cuts. The library's are links of one showpiece: each leaves the fighter
// with his back to his man, for the next to spin him round again. Played singly
// they turned a duel into a dance. These are made from them at load: the arm's
// work is kept, the body turns no further than a fencer's, the feet hold the
// ground but for one step into the blow, and each comes back to the guard.
import { Animation, AnimationGroup, Quaternion, Vector3 } from '@babylonjs/core';
import { readSkeleton } from './skeleton.js';

const FPS = 30, HIPS = 0.62, CHEST = 1.2, STOOP = 0.5; // radians the hips and the chest may turn off the line, and the back lean
/** clip made: from which clips, seconds to draw back into it, how fast, how deep the step, and how far the arm is tipped down. */
export const CUTS = {
  Cut_Right: { of: ['Sword_Regular_A', 'Sword_Regular_A_Rec'], lead: 0.12, step: 0.3 },
  Cut_Left: { of: ['Sword_Regular_B', 'Sword_Regular_B_Rec'], lead: 0.26, step: 0.3 },
  Cut_Low: { of: ['Sword_Regular_B', 'Sword_Regular_B_Rec'], lead: 0.26, step: 0.36, tip: 0.5 },
  Cut_Down: { of: ['Sword_Attack'], lead: 0.12, step: 0.32 },
  Cut_Great: { of: ['Sword_Attack'], lead: 0.2, step: 0.46, pace: 0.85, tip: -0.12 },
};
/** Moves made whole, from the guard itself: a kick with a foot in it, a spring back out of reach, and a blow taken. `at(t)`: how far through, 0 to 1 and back; amounts are shares of a leg's length and radians. */
const wave = (t, up, hold, down) => smooth(t / up) * (1 - smooth((t - up - hold) / down));
export const MOVES = {
  Kick_Front: { long: 0.8, strike: 0.27, at(t) { const k = wave(t, 0.27, 0.06, 0.4), chamber = wave(t, 0.14, 0.05, 0.12); return { kick: k, chamber, hop: 0.05 * Math.sin(Math.PI * Math.min(1, t / 0.2)), hipF: 0.12 * k, hipU: 0.02 * k, lean: -0.3 * k, turn: 0.22 * k }; } },
  Spring_Back: { long: 0.62, at(t) { const air = Math.sin(Math.PI * Math.min(1, t / 0.3)), sink = wave(Math.max(0, t - 0.22), 0.12, 0.02, 0.24); return { hop: 0.1 * air, hipF: -0.16 * wave(t, 0.16, 0.1, 0.32), hipU: 0.07 * air - 0.12 * sink, lean: -0.16 * wave(t, 0.14, 0.06, 0.2) + 0.2 * sink, turn: -0.18 * wave(t, 0.16, 0.12, 0.32) }; } },
  Take_Blow: { long: 0.7, at(t) { const k = wave(t, 0.09, 0.05, 0.5); return { hipF: -0.12 * k, hipU: -0.07 * k, lean: 0.3 * k, turn: 0.45 * k, nod: 0.2 * wave(t, 0.13, 0.02, 0.4) }; } },
};
const smooth = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
export const soften = (x, most) => most * Math.tanh(x / most);
/** Wrist anatomy for sword play: twist about the forearm and bend from rest stay plausible, and never snap. */
export const WRIST_LIMITS = { twist: 30, bend: 45, step: 14 };
const RAD_TO_DEG = 180 / Math.PI;
/** Twist about the forearm and bend of a hand local rotation from its rest orientation, in degrees. */
export function wristAngles(q, rest, fore) {
  let d = q.multiply(Quaternion.Inverse(rest)).normalize(); if (d.w < 0) d = d.scale(-1);
  const ang = 2 * Math.acos(Math.max(-1, Math.min(1, d.w))) * RAD_TO_DEG, sin = Math.sqrt(Math.max(0, 1 - d.w * d.w));
  const axis = sin > 1e-6 ? new Vector3(d.x / sin, d.y / sin, d.z / sin) : fore.clone();
  const dFore = Math.max(-1, Math.min(1, Vector3.Dot(axis, fore))), side = Math.sqrt(Math.max(0, 1 - dFore * dFore));
  return { twist: ang * dFore, bend: ang * side, axis, fore: dFore, side };
}
/** Pull a hand back toward its neutral (guard) grip just far enough to pass the limits. */
export function tameWrist(q, neutral, rest, fore, lim = WRIST_LIMITS) {
  const fits = (x) => { const a = wristAngles(x, rest, fore); return Math.abs(a.twist) <= lim.twist && a.bend <= lim.bend; };
  if (fits(q)) return q.clone();
  if (!fits(neutral)) return neutral.clone();
  let lo = 0, hi = 1, best = neutral.clone();
  for (let i = 0; i < 18; i++) {
    const k = (lo + hi) / 2, x = Quaternion.Slerp(neutral, q, k).normalize();
    if (fits(x)) { lo = k; best = x; } else hi = k;
  }
  return best;
}
/** How far a turn goes about an axis. */
export const twist = (q, up) => { const a = 2 * Math.atan2(q.x * up.x + q.y * up.y + q.z * up.z, q.w); return Math.atan2(Math.sin(a), Math.cos(a)); };

export function makeCuts(scene, clips, clipMeta) {
  const guard = clips.get('Guard_Stand_Loop'); if (!guard) return;
  const { nodes, bones, I, hipBone, solve, poseAt, R, up, fwd, leg, reach } = readSkeleton(guard);
  const G = poseAt(guard, guard.from), S = solve(G.Q, G.hip);
  const ahead = (s) => Vector3.Dot(S.P[I(`foot_${s}`)], fwd), front = ahead('l') > ahead('r') ? 'l' : 'r', across = Vector3.Cross(up, fwd).normalize();
  const pitch = Vector3.Dot(up.applyRotationQuaternion(Quaternion.RotationAxis(across, 0.1)), fwd) > 0 ? 1 : -1; // which way round is forward
  /** Put a foot at a point, the knee bending the way the guard's does, or towards `lift`. */
  const legTo = (Q, hip, T, C, F, goal, lift = null) => {
    Q[T] = G.Q[T].clone(); Q[C] = G.Q[C].clone(); const dir = goal.subtract(solve(Q, hip).P[T]).normalize(), knee = S.P[C].subtract(S.P[T].add(S.P[F]).scale(0.5)).add(fwd.scale(leg * 0.05)); knee.subtractInPlace(dir.scale(Vector3.Dot(knee, dir)));
    if (lift) knee.normalize().addInPlace(lift.scale(2)); reach(Q, hip, bones[F].name.slice(-1), goal, knee);
  };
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
    // Keep both wrists readable: clamp candy-wrapper twist and excessive bend, then cap frame-to-frame turns.
    const wrists = ['l', 'r'].map((side) => { const i = I(`hand_${side}`); return { i, neutral: G.Q[i].clone(), rest: bones[i].q.clone(), fore: bones[i].t.clone().normalize(), prev: null }; });
    for (const F of frames) for (const w of wrists) {
      let q = tameWrist(F[w.i], w.neutral, w.rest, w.fore);
      if (w.prev) {
        let d = Math.abs(Quaternion.Dot(w.prev, q)); const step = 2 * Math.acos(Math.min(1, d)) * RAD_TO_DEG;
        if (step > WRIST_LIMITS.step) q = Quaternion.Slerp(q, w.prev, 1 - WRIST_LIMITS.step / step).normalize();
      }
      F[w.i] = q; w.prev = q.clone();
    }
    // The blow lands where the hand is going fastest.
    const hand = frames.map((Q) => solve(Q, G.hip).P[I('hand_r')]); let strike = 1, most = 0; const from = Math.round(c.lead * FPS); for (let i = from + 1; i <= N; i++) { const v = Vector3.Distance(hand[i], hand[i - 1]); if (v > most) { most = v; strike = i; } }
    const hips = frames.map((Q, i) => {
      const t = (i - strike) / FPS, go = smooth((t + 0.24) / 0.24) * (1 - smooth((t - 0.14) / 0.42)), W0 = solve(Q, G.hip).W;
      const move = fwd.scale(leg * c.step * 0.5 * go).subtract(up.scale(leg * 0.075 * go)), hip = G.hip.add(hipUp ? move.applyRotationQuaternion(hipUp(W0)) : move);
      for (const s of ['l', 'r']) { // both feet where the guard had them, the front one a step on
        const [T, C, F] = ['thigh', 'calf', 'foot'].map((q) => I(`${q}_${s}`)), lead = s === front, goal = S.P[F].clone(); if (lead) goal.addInPlace(fwd.scale(leg * c.step * go)).addInPlace(up.scale(leg * 0.13 * 4 * go * (1 - go)));
        legTo(Q, hip, T, C, F, goal);
        const M = solve(Q, hip).W; Q[F] = Quaternion.Inverse(M[C]).multiply(S.W[F]).normalize(); const ball = I(`ball_${s}`); if (ball !== undefined) Q[ball] = G.Q[ball].clone();
      }
      return hip;
    });
    lay(name, frames, hips, { strike: strike / FPS });
  }
  function lay(name, frames, hips, meta) {
    const N = frames.length - 1, out = new AnimationGroup(name, scene), track = (b, prop, type, K) => { const a = new Animation(`${name}_${b}_${prop}`, prop, FPS, type, Animation.ANIMATIONLOOPMODE_CYCLE); a.setKeys(K); out.addTargetedAnimation(a, nodes.get(b)); };
    bones.forEach((r, j) => { let last = null; track(r.name, 'rotationQuaternion', Animation.ANIMATIONTYPE_QUATERNION, frames.map((Q, i) => { const q = Q[j]; if (last && Quaternion.Dot(last, q) < 0) q.scaleInPlace(-1); last = q; return { frame: i, value: q }; })); });
    track('pelvis', 'position', Animation.ANIMATIONTYPE_VECTOR3, hips.map((value, i) => ({ frame: i, value })));
    out.normalize(0, N); clips.set(name, out); clipMeta.set(name, { from: 0, to: N, frames: N, fps: FPS, duration: N / FPS, ...meta, targets: out.targetedAnimations.length, source: 'cut' });
  }
  for (const [name, m] of Object.entries(MOVES)) {
    const N = Math.round(m.long * FPS), frames = [], hips = [];
    for (let i = 0; i <= N; i++) {
      const p = m.at(i / FPS), Q = G.Q.map((q) => q.clone()), W0 = S.W, move = fwd.scale(leg * (p.hipF || 0)).add(up.scale(leg * (p.hipU || 0))), hip = G.hip.add(hipUp ? move.applyRotationQuaternion(hipUp(W0)) : move);
      const about = (bone, axis, by) => { if (!by) return; const M = solve(Q, hip).W, b = I(bone); Q[b] = Quaternion.Inverse(M[bones[b].parent]).multiply(Quaternion.RotationAxis(axis, by)).multiply(M[b]).normalize(); };
      for (const b of ['spine_01', 'spine_02']) { about(b, across, (p.lean || 0) / 2 * pitch); about(b, up, (p.turn || 0) / 2); }
      const M = solve(Q, hip).W, h = I('Head'); Q[h] = Quaternion.Inverse(M[bones[h].parent]).multiply(Quaternion.Slerp(M[h], S.W[h], 0.8)).normalize(); about('Head', across, (p.nod || 0) * pitch);
      for (const s of ['l', 'r']) {
        const [T, C, F] = ['thigh', 'calf', 'foot'].map((q) => I(`${q}_${s}`)), kicks = p.kick !== undefined && s !== front, goal = S.P[F].clone().addInPlace(up.scale(leg * (p.hop || 0)));
        const P0 = solve(Q, hip).P, up1 = P0[T].add(fwd.scale(leg * 0.42)).subtract(up.scale(leg * 0.5)), out1 = P0[T].add(fwd.scale(leg * 0.93)).subtract(up.scale(leg * 0.16)); if (kicks) { Vector3.LerpToRef(goal, up1, Math.max(p.chamber, p.kick), goal); Vector3.LerpToRef(goal, out1, p.kick * p.kick, goal); }
        legTo(Q, hip, T, C, F, goal, kicks ? fwd.scale(0.6).add(up).scale(p.kick) : null);
        const w = solve(Q, hip).W, foot = kicks ? Quaternion.RotationAxis(across, -0.9 * pitch * p.kick).multiply(S.W[F]) : S.W[F]; Q[F] = Quaternion.Inverse(w[C]).multiply(foot).normalize();
      }
      frames.push(Q); hips.push(hip);
    }
    lay(name, frames, hips, m.strike ? { strike: m.strike } : {});
  }
}
