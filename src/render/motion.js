// Walks and stands taken from people: captured movement, carried over to this
// skeleton by tools/build-motion.py and closed into loops. They join the clip
// library under Cap_<name>; whoever plays one asks here how fast its feet go.
import { Animation, AnimationGroup, Quaternion, Vector3 } from '@babylonjs/core';
import { readSkeleton } from './skeleton.js';

const FINGER = /^(index|middle|ring|pinky|thumb)_/;
/** What to play if the captures could not be had. */
export const STAND_IN = (name) => (/^Cap_walk/.test(name) ? 'Walk_Loop' : /^Cap_/.test(name) ? 'Idle_Stand_Loop' : LEVEL[name]?.of || name);
/** Clip name → { speed: metres a second with the foot planted, on a body of scale 1; down: when feet land, 0 to 1 }. */
export const captured = new Map();

export function unpack(clip, bones) {
  const s = atob(clip.data), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  const v = new Int16Array(b.buffer), n = clip.n + 1, w = bones.length * 4;
  return { n, turn: (f, k) => new Quaternion(...v.subarray(f * w + k * 4, f * w + k * 4 + 4)).normalize(), hip: (f) => Vector3.FromArray(v, n * w + f * 3).scaleInPlace(1e-4) };
}

/** How far the hips ride up and down, and how high both feet clear the ground, against the library's own. */
const LEVEL = { Run_Loop: { of: 'Jog_Fwd_Loop', bob: 0.36, flight: 0.3, ride: 0.035, back: 0.65, reach: 0.96, sole: 0.070 }, Dash_Loop: { of: 'Sprint_Loop', bob: 0.6, flight: 0.45, ride: 0.02, back: 0.4, reach: 0.96, sole: 0.055 } };
/** Anatomical and ground guards applied when captured motion is fitted to the game's bodies. */
export const ARM_CLEAR = { idle: 0.42, standProud: 0.42, standOld: 0.42, standStraight: 0.42, standDrunk: 0.42, walk: 0.36, walkBrisk: 0.36, walkProud: 0.36, walkSwagger: 0.36, walkHeavy: 0.36, walkStraight: 0.36, walkEasy: 0.36, walkSad: 0.36, walkLimp: 0.36, walkDrunk: 0.36, walkStoop: 0.36 };
/** Captured hips were baked on the slightly shorter library skeleton; this puts the boot soles on the ground. */
export const GROUND_LIFT = 0.055;
/** The library's jog is a cartoon's: thrown forward from the waist, squatting at each step and bounding a foot off the ground between.
 *  Most of the pitch is taken out of the back; the hips are levelled, and the legs reach from them to feet that skim. */
export function straightenRun(scene, clips, clipMeta) { for (const name of Object.keys(LEVEL)) level(name, LEVEL[name], scene, clips, clipMeta); }
function level(name, how, scene, clips, clipMeta) {
  const from = clips.get(how.of); if (!from || clips.has(name)) return;
  const K = readSkeleton(from), { I, up, leg, solve, bones } = K, N = 32, height = (v) => Vector3.Dot(v, up), poses = Array.from({ length: N + 1 }, (_, i) => K.poseAt(from, from.from + (from.to - from.from) * i / N));
  const seen = poses.map(({ Q, hip }) => { const { W, P } = solve(Q, hip); return { W, P, hipAt: height(P[K.hipBone]), low: Math.min(height(P[I('ball_l')]), height(P[I('ball_r')])) }; }), ground = Math.min(...seen.map((q) => q.low)), mean = seen.slice(0, N).reduce((a, q) => a + q.hipAt, 0) / N;
  const g = new AnimationGroup(name, scene), fps = from.targetedAnimations[0].animation.framePerSecond, frame = (i) => from.from + (from.to - from.from) * i / N;
  const hips = poses.map(({ Q, hip }, i) => {
    const was = seen[i], moved = K.shiftHip(Q, hip, up.scale(mean + (was.hipAt - mean) * how.bob + leg * how.ride + (how.sole || 0) - was.hipAt)), sink = (was.low - ground) * (how.flight - 1);
    for (const [k, back] of [['spine_01', how.back], ['spine_02', how.back], ['neck_01', 0.25]]) { const b = I(k); Q[b] = Quaternion.Slerp(Q[b], bones[b].q, back); }
    for (const s of ['l', 'r']) {
      const [T, C, F] = ['thigh', 'calf', 'foot'].map((q) => I(`${q}_${s}`)), knee = was.P[C].subtract(was.P[T].add(was.P[F]).scale(0.5)).add(K.fwd.scale(leg * 0.04));
      let goal = was.P[F].add(up.scale(sink + (how.sole || 0)));
      // Never ask a leg for more than its reach: clamping the goal to a near-straight limit
      // keeps the knee bent (no locked 180-degree snap) and the loop continuous.
      const head = solve(Q, moved).P[T], v = goal.subtract(head), d = v.length(), most = leg * (how.reach || 0.9999);
      if (d > most) goal = head.add(v.scale(most / d));
      K.reach(Q, moved, s, goal, knee);
      Q[F] = Quaternion.Inverse(solve(Q, moved).W[C]).multiply(was.W[F]).normalize();
    }
    return moved;
  });
  const track = (b, prop, type, keys) => { const a = new Animation(`${name}_${b}_${prop}`, prop, fps, type, Animation.ANIMATIONLOOPMODE_CYCLE); a.setKeys(keys); g.addTargetedAnimation(a, K.nodes.get(b)); };
  bones.forEach((r, j) => { let last = null; track(r.name, 'rotationQuaternion', Animation.ANIMATIONTYPE_QUATERNION, poses.map(({ Q }, i) => { const q = Q[j]; if (last && Quaternion.Dot(last, q) < 0) q.scaleInPlace(-1); last = q; return { frame: frame(i), value: q }; })); });
  track('pelvis', 'position', Animation.ANIMATIONTYPE_VECTOR3, hips.map((value, i) => ({ frame: frame(i), value })));
  g.normalize(from.from, from.to); clips.set(name, g); clipMeta.set(name, { ...clipMeta.get(how.of), targets: g.targetedAnimations.length, source: 'straightened' });
}
export const RUN = 'Run_Loop';

/** Make groups of the captures and register them beside the library's own. */
export function makeMotion(scene, data, clips, clipMeta) {
  const like = clips.get('Idle_Loop'); if (!like) return; const nodes = new Map(like.targetedAnimations.map((t) => [t.target.name, t.target]));
  const K = readSkeleton(like), I = K.I, up = K.up, fwd = K.fwd, side = Vector3.Cross(up, fwd).normalize();
  const restSide = Vector3.Dot(K.R.P[I('hand_l')].subtract(K.R.P[K.hipBone]), side) >= 0 ? 1 : -1;
  // The instruments did not see fingers: they hang half closed, as the library has them.
  const loose = like.targetedAnimations.filter((t) => FINGER.test(t.target.name) && t.animation.targetProperty === 'rotationQuaternion').map((t) => [t.target, Quaternion.Slerp(t.animation.evaluate(like.from), t.target.rotationQuaternion, 0.45)]);
  const worldUp = new Vector3(0, 1, 0);
  for (const [short, c] of Object.entries(data.clips)) {
    const name = `Cap_${short}`, m = unpack(c, data.bones), g = new AnimationGroup(name, scene), clear = ARM_CLEAR[short] || 0;
    const track = (node, prop, type, keys) => { const a = new Animation(`${name}_${node.name}_${prop}`, prop, c.fps, type, Animation.ANIMATIONLOOPMODE_CYCLE); a.setKeys(keys); g.addTargetedAnimation(a, node); };
    const frames = Array.from({ length: m.n }, (_, f) => f), posed = [], hips = [];
    const at = data.bones.map((b) => I(b));
    for (const frame of frames) {
      const Q = K.bones.map((b) => b.q.clone());
      data.bones.forEach((b, k) => { const i = at[k]; if (i !== undefined) Q[i] = m.turn(frame, k); });
      let hip = m.hip(frame);
      if (GROUND_LIFT) hip = K.shiftHip(Q, hip, worldUp.scale(GROUND_LIFT));
      if (clear) {
        const { W } = K.solve(Q, hip);
        for (const s of ['l', 'r']) {
          const b = I(`upperarm_${s}`), p = K.bones[b].parent, delta = Quaternion.RotationAxis(fwd, (s === 'l' ? restSide : -restSide) * clear), w = delta.multiply(W[b]);
          Q[b] = p < 0 ? w : Quaternion.Inverse(W[p]).multiply(w).normalize();
        }
      }
      posed.push(Q); hips.push(hip);
    }
    data.bones.forEach((b, k) => {
      const i = at[k]; if (i === undefined || !nodes.has(b)) return;
      let was = null;
      track(nodes.get(b), 'rotationQuaternion', Animation.ANIMATIONTYPE_QUATERNION, frames.map((frame) => { const value = posed[frame][i].clone(); if (was && Quaternion.Dot(was, value) < 0) value.scaleInPlace(-1); was = value; return { frame, value }; }));
    });
    track(nodes.get('pelvis'), 'position', Animation.ANIMATIONTYPE_VECTOR3, frames.map((frame) => ({ frame, value: hips[frame] })));
    for (const [node, q] of loose) track(node, 'rotationQuaternion', Animation.ANIMATIONTYPE_QUATERNION, [{ frame: 0, value: q }, { frame: c.n, value: q.clone() }]);
    g.normalize(0, c.n); clips.set(name, g); captured.set(name, { speed: c.speed || 0, down: c.down || null, fps: c.fps });
    clipMeta.set(name, { from: 0, to: c.n, frames: c.n, fps: c.fps, duration: c.n / c.fps, targets: g.targetedAnimations.length, source: 'captured' });
  }
}
