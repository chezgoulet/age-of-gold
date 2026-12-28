// Walks and stands taken from people: captured movement, carried over to this
// skeleton by tools/build-motion.py and closed into loops. They join the clip
// library under Cap_<name>; whoever plays one asks here how fast its feet go.
import { Animation, AnimationGroup, Quaternion, Vector3 } from '@babylonjs/core';

const FINGER = /^(index|middle|ring|pinky|thumb)_/;
/** What to play if the captures could not be had. */
export const STAND_IN = (name) => (/^Cap_walk/.test(name) ? 'Walk_Loop' : /^Cap_/.test(name) ? 'Idle_Stand_Loop' : name === RUN ? 'Jog_Fwd_Loop' : name);
/** Clip name → { speed: metres a second with the foot planted, on a body of scale 1; down: when feet land, 0 to 1 }. */
export const captured = new Map();

export function unpack(clip, bones) {
  const s = atob(clip.data), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  const v = new Int16Array(b.buffer), n = clip.n + 1, w = bones.length * 4;
  return { n, turn: (f, k) => new Quaternion(...v.subarray(f * w + k * 4, f * w + k * 4 + 4)).normalize(), hip: (f) => Vector3.FromArray(v, n * w + f * 3).scaleInPlace(1e-4) };
}

/** The library's jog is thrown forward from the waist like a sprinter's. Half of that is taken out of the back; the legs and arms are left alone. */
export function straightenRun(scene, clips, clipMeta) {
  const from = clips.get('Jog_Fwd_Loop'); if (!from || clips.has(RUN)) return; const g = new AnimationGroup(RUN, scene);
  for (const t of from.targetedAnimations) {
    let a = t.animation; if (/^(spine_0[12]|neck_01)$/.test(t.target.name) && a.targetProperty === 'rotationQuaternion') { const rest = t.target.rotationQuaternion.clone(), back = t.target.name === 'neck_01' ? 0.25 : 0.65; a = a.clone(); a.setKeys(a.getKeys().map((k) => ({ frame: k.frame, value: Quaternion.Slerp(k.value, rest, back) }))); }
    g.addTargetedAnimation(a, t.target);
  }
  g.normalize(from.from, from.to); clips.set(RUN, g); clipMeta.set(RUN, { ...clipMeta.get('Jog_Fwd_Loop'), source: 'straightened' });
}
export const RUN = 'Run_Loop';

/** Make groups of the captures and register them beside the library's own. */
export function makeMotion(scene, data, clips, clipMeta) {
  const like = clips.get('Idle_Loop'); if (!like) return; const nodes = new Map(like.targetedAnimations.map((t) => [t.target.name, t.target]));
  // The instruments did not see fingers: they hang half closed, as the library has them.
  const loose = like.targetedAnimations.filter((t) => FINGER.test(t.target.name) && t.animation.targetProperty === 'rotationQuaternion').map((t) => [t.target, Quaternion.Slerp(t.animation.evaluate(like.from), t.target.rotationQuaternion, 0.45)]);
  for (const [short, c] of Object.entries(data.clips)) {
    const name = `Cap_${short}`, m = unpack(c, data.bones), g = new AnimationGroup(name, scene);
    const track = (node, prop, type, keys) => { const a = new Animation(`${name}_${node.name}_${prop}`, prop, c.fps, type, Animation.ANIMATIONLOOPMODE_CYCLE); a.setKeys(keys); g.addTargetedAnimation(a, node); };
    const frames = Array.from({ length: m.n }, (_, f) => f);
    data.bones.forEach((b, k) => { let was = null; if (nodes.has(b)) track(nodes.get(b), 'rotationQuaternion', Animation.ANIMATIONTYPE_QUATERNION, frames.map((frame) => { const value = m.turn(frame, k); if (was && Quaternion.Dot(was, value) < 0) value.scaleInPlace(-1); was = value; return { frame, value }; })); });
    track(nodes.get('pelvis'), 'position', Animation.ANIMATIONTYPE_VECTOR3, frames.map((frame) => ({ frame, value: m.hip(frame) })));
    for (const [node, q] of loose) track(node, 'rotationQuaternion', Animation.ANIMATIONTYPE_QUATERNION, [{ frame: 0, value: q }, { frame: c.n, value: q.clone() }]);
    g.normalize(0, c.n); clips.set(name, g); captured.set(name, { speed: c.speed || 0, down: c.down || null, fps: c.fps });
    clipMeta.set(name, { from: 0, to: c.n, frames: c.n, fps: c.fps, duration: c.n / c.fps, targets: g.targetedAnimations.length, source: 'captured' });
  }
}
