// How people stand when nobody is fighting. The animation library's idles are a
// brawler's crouch: feet wide, knees bent, fists up. These clips are made from
// them at load: the breathing and gestures stay, the crouch goes.
import { Animation, AnimationGroup, Quaternion, Vector3 } from '@babylonjs/core';

const FINGER = /^(index|middle|ring|pinky|thumb)_/, SPINE = /^(spine_0[123]|neck_01|Head)$/;
/** Standing clips are fitted to the library skeleton; lift the soles back onto the game bodies' ground. */
const STANCE_LIFT = 0.068;
// clip made: [from, how upright the back, whether the arms hang]
export const STANCES = {
  Idle_Stand_Loop: ['Idle_Loop', 0.75, true], Talk_Stand_Loop: ['Idle_Talking_Loop', 0.45, false], FoldArms_Stand_Loop: ['Idle_FoldArms_Loop', 0.45, false],
  // On guard: knees bent and ready, not squatting. Half the crouch goes.
  Guard_Stand_Loop: ['Sword_Idle', 0.5, false, 0.55], Block_Stand_Loop: ['Sword_Block', 0.5, false, 0.55],
  Lantern_Stand_Loop: ['Idle_Lantern_Loop', 0.5, false], Torch_Stand_Loop: ['Idle_Torch_Loop', 0.5, false],
};
const swing = (from, to) => { // shortest turn from one direction to another
  const d = Vector3.Dot(from, to); if (d < -0.9999) return Quaternion.RotationAxis(new Vector3(1, 0, 0), Math.PI);
  const c = Vector3.Cross(from, to); return new Quaternion(c.x, c.y, c.z, 1 + d).normalize();
};

/** Straighten one frame. rest: bones parent-first, {name, parent, q, t}; pose: name -> {rotationQuaternion, position}. Returns a new pose. */
export function straighten(rest, pose, back, arms, part = 1, lift = 0) {
  const at = new Map(rest.map((r, i) => [r.name, i])), n = rest.length, zero = Vector3.Zero();
  const solve = (qs, hip) => { const W = [], P = []; rest.forEach((r, i) => { const t = r.name === 'pelvis' ? hip : r.t; if (r.parent < 0) { W[i] = qs[i].clone(); P[i] = t.clone(); } else { W[i] = W[r.parent].multiply(qs[i]); P[i] = P[r.parent].add(t.applyRotationQuaternion(W[r.parent])); } }); return { W, P }; };
  const restQ = rest.map((r) => r.q), R = solve(restQ, rest[at.get('pelvis')].t), I = (k) => at.get(k);
  const up = R.P[I('Head')].subtract(R.P[I('pelvis')]).normalize(), side = R.P[I('thigh_l')].subtract(R.P[I('thigh_r')]); side.subtractInPlace(up.scale(Vector3.Dot(side, up))).normalize();
  const fwd = R.P[I('ball_l')].subtract(R.P[I('foot_l')]); fwd.subtractInPlace(up.scale(Vector3.Dot(fwd, up))).normalize();
  const dir = (u, s, f) => up.scale(u).add(side.scale(s)).add(fwd.scale(f)).normalize();
  const Q = rest.map((r) => (pose.get(r.name)?.rotationQuaternion || r.q).clone());
  rest.forEach((r, i) => { const k = r.name === 'pelvis' ? 0.8 : SPINE.test(r.name) ? back : arms && FINGER.test(r.name) ? 0.55 : arms && /^(hand|clavicle)_/.test(r.name) ? 0.7 : 0; if (k) Q[i] = Quaternion.Slerp(Q[i], r.q, k); });
  const aim = (bone, child, want, keep) => { // turn a bone so its child lies along `want`, keeping its own twist and a little of its motion
    const { W, P } = solve(Q, rest[I('pelvis')].t), b = I(bone), now = P[I(child)].subtract(P[b]).normalize(), to = want.scale(1 - keep).add(now.scale(keep)).normalize(), w = swing(now, to).multiply(W[b]);
    Q[b] = Quaternion.Inverse(W[rest[b].parent]).multiply(w).normalize();
  };
  for (const [s, k, ahead] of [['l', 1, 0.05], ['r', -1, -0.03]]) { // weight on one leg, the other eased forward
    aim(`thigh_${s}`, `calf_${s}`, dir(-1, k * 0.075, ahead + 0.03), 0.05); aim(`calf_${s}`, `foot_${s}`, dir(-1, k * 0.035, ahead - 0.07), 0.05);
    const { W } = solve(Q, rest[I('pelvis')].t), f = I(`foot_${s}`); Q[f] = Quaternion.Inverse(W[rest[f].parent]).multiply(Quaternion.RotationAxis(up, k * 0.2 * Math.sign(Vector3.Dot(Vector3.Cross(up, fwd), side) || 1)).multiply(R.W[f])).normalize(); Q[I(`ball_${s}`)] = rest[I(`ball_${s}`)].q.clone();
    if (arms) { aim(`upperarm_${s}`, `lowerarm_${s}`, dir(-1, k * 0.17, -0.04), 0.1); aim(`lowerarm_${s}`, `hand_${s}`, dir(-1, k * 0.05, 0.24), 0.1); }
  }
  if (part < 1) rest.forEach((r, i) => { Q[i] = Quaternion.Slerp(pose.get(r.name)?.rotationQuaternion || r.q, Q[i], part); });
  // Set the soles back on the ground.
  const hip = rest[I('pelvis')].t.clone(), S = solve(Q, hip), low = (o) => Math.min(Vector3.Dot(o.P[I('foot_l')], up), Vector3.Dot(o.P[I('foot_r')], up)), par = rest[I('pelvis')].parent;
  const settle = up.scale(low(R) - low(S) + lift); hip.addInPlace(par < 0 ? settle : settle.applyRotationQuaternion(Quaternion.Inverse(S.W[par])));
  const out = new Map(); for (let i = 0; i < n; i++) out.set(rest[i].name, { rotationQuaternion: Q[i] }); out.get('pelvis').position = hip; if (rest[0].name === 'root') out.get('root').position = zero.add(rest[0].t); return out;
}

/** Make the standing clips and register them beside the library's own. */
export function makeStances(scene, clips, clipMeta) {
  for (const [name, [from, back, arms, part]] of Object.entries(STANCES)) {
    const g = clips.get(from); if (!g || clips.has(name)) continue;
    const nodes = new Map(); for (const ta of g.targetedAnimations) nodes.set(ta.target.name, ta.target); if (!nodes.has('pelvis') || !nodes.has('ball_l')) continue;
    const order = [], seen = new Map(), visit = (node) => { if (seen.has(node.name)) return seen.get(node.name); const p = nodes.get(node.parent?.name), parent = p ? visit(p) : -1; seen.set(node.name, order.length); order.push({ name: node.name, parent, q: node.rotationQuaternion.clone(), t: node.position.clone() }); return order.length - 1; };
    for (const node of nodes.values()) visit(node);
    const fps = g.targetedAnimations[0].animation.framePerSecond, step = Math.max(1, fps / 15), N = Math.max(2, Math.round((g.to - g.from) / step)), keys = new Map(order.map((r) => [r.name, []])), hip = [];
    for (let i = 0; i <= N; i++) {
      const f = g.from + (g.to - g.from) * (i / N), pose = new Map(); for (const ta of g.targetedAnimations) if (ta.animation.targetProperty === 'rotationQuaternion') pose.set(ta.target.name, { rotationQuaternion: ta.animation.evaluate(f).clone() });
      const p = straighten(order, pose, back, arms, part, STANCE_LIFT); for (const [b, v] of p) { const K = keys.get(b), last = K[K.length - 1]?.value; if (last && Quaternion.Dot(last, v.rotationQuaternion) < 0) v.rotationQuaternion.scaleInPlace(-1); K.push({ frame: f, value: v.rotationQuaternion }); } hip.push({ frame: f, value: p.get('pelvis').position });
    }
    const out = new AnimationGroup(name, scene); const track = (b, prop, type, K) => { const a = new Animation(`${name}_${b}_${prop}`, prop, fps, type, Animation.ANIMATIONLOOPMODE_CYCLE); a.setKeys(K); out.addTargetedAnimation(a, nodes.get(b)); };
    for (const [b, K] of keys) track(b, 'rotationQuaternion', Animation.ANIMATIONTYPE_QUATERNION, K); track('pelvis', 'position', Animation.ANIMATIONTYPE_VECTOR3, hip);
    out.normalize(g.from, g.to); clips.set(name, out); clipMeta.set(name, { ...clipMeta.get(from), targets: out.targetedAnimations.length, source: 'stance' });
  }
}
