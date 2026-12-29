// Procedural pose solver over the game's shared skeleton: explicit feet, hands and
// blade targets are turned into bone rotations by analytic two-bone IK and aim.
// Used to bake locomotion and fencing clips from physical targets rather than
// frame-by-frame tweaks of library rotations.
import { Animation, AnimationGroup, Matrix, Quaternion, Vector3 } from '@babylonjs/core';
import { readSkeleton } from './skeleton.js';

const AX = new Vector3(1, 0, 0), AY = new Vector3(0, 1, 0), AZ = new Vector3(0, 0, 1);
export const between = (a, b) => {
  const x = a.normalizeToNew(), y = b.normalizeToNew(), d = Vector3.Dot(x, y);
  if (d > 0.999999) return Quaternion.Identity();
  if (d < -0.999999) { let c = Vector3.Cross(x, AX); if (c.lengthSquared() < 1e-4) c = Vector3.Cross(x, AZ); c.normalize(); return Quaternion.RotationAxis(c, Math.PI); }
  const c = Vector3.Cross(x, y); return new Quaternion(c.x, c.y, c.z, 1 + d).normalize();
};
export const rot = (axis, angle) => Quaternion.RotationAxis(axis, angle);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
/** Smoothstep and its integral-ish helpers for bake curves. */
export const ease = (x) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
export const easeIn = (x) => { const k = clamp(x, 0, 1); return k * k * k; };
export const easeOut = (x) => { const k = 1 - clamp(x, 0, 1); return 1 - k * k * k; };
export const pulse = (x, a = 0, b = 1) => { const k = clamp((x - a) / (b - a), 0, 1); return Math.sin(k * Math.PI); };

function quatOfBasis(X, Y, Z) {
  const m = Matrix.FromValues(X.x, X.y, X.z, 0, Y.x, Y.y, Y.z, 0, Z.x, Z.y, Z.z, 0, 0, 0, 0, 1), q = new Quaternion();
  m.decompose(undefined, q, undefined); return q.normalize();
}

/** Rest local transforms by bone name from a .glb's JSON chunk (the people rigs differ slightly from the UAL master). */
export function skeletonFromGlb(buffer) {
  const dv = new DataView(buffer); if (dv.getUint32(0, true) !== 0x46546c67) return null;
  const len = dv.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, len)));
  const map = new Map();
  for (const n of json.nodes || []) if (n.name) map.set(n.name, { t: new Vector3(...(n.translation || [0, 0, 0])), q: new Quaternion(...(n.rotation || [0, 0, 0, 1])).normalize() });
  return map;
}

export class PoseRig {
  /** `baseClip` is any AnimationGroup whose targeted bones cover the skeleton (the guard clip). */
  constructor(baseClip, { gripPose = null, restSkeleton = null } = {}) {
    const K = readSkeleton(baseClip); Object.assign(this, K);
    this.nodes = K.nodes; this.bones = K.bones; this.I = K.I; this.hipBone = K.hipBone; this.solve = K.solve;
    if (restSkeleton) for (const b of this.bones) { const r = restSkeleton.get(b.name); if (r) { b.q = r.q.clone(); b.t = r.t.clone(); } }
    this.restQ = this.bones.map((r) => r.q.clone()); this.restHip = this.bones[this.hipBone].t.clone();
    this.R = this.solve(this.restQ, this.restHip);
    const P = this.R.P, W = this.R.W;
    // The rig's rest T-pose is authored Y-up, facing +Z, with its left side toward +X.
    this.left = new Vector3(1, 0, 0); this.right = new Vector3(-1, 0, 0);
    this.up = new Vector3(0, 1, 0); this.fwd = new Vector3(0, 0, 1);
    this.hipRestWorld = P[this.hipBone].clone();
    this.rootBone = this.I('root') ?? 0; this.rootQ = W[this.rootBone].clone(); this.rootP = P[this.rootBone].clone();
    const len = (a, b) => Vector3.Distance(P[this.I(a)], P[this.I(b)]);
    this.len = {
      thigh: len('thigh_l', 'calf_l'), calf: len('calf_l', 'foot_l'),
      upperarm: len('upperarm_l', 'lowerarm_l'), forearm: len('lowerarm_l', 'hand_l'),
      leg: len('thigh_l', 'calf_l') + len('calf_l', 'foot_l'),
    };
    // Weapon frame in the rest T-pose, and the glTF loader's mirrored character space
    // correction: the game's weapon attachment ends up with this local frame inside the hand.
    this.grip = {}; this.gripLocal = {}; this.weaponOffset = {}; this.handRest = {};
    for (const s of ['l', 'r']) {
      const H = W[this.I(`hand_${s}`)], wrist = P[this.I(`hand_${s}`)], mid = P[this.I(`middle_01_${s}`)], idx = P[this.I(`index_01_${s}`)], pinky = P[this.I(`pinky_01_${s}`)];
      const knuckles = mid.subtract(wrist).normalize(), thumb = idx.subtract(pinky); thumb.subtractInPlace(knuckles.scale(Vector3.Dot(thumb, knuckles))).normalize();
      const palm = Vector3.Cross(knuckles, thumb).scaleInPlace(s === 'r' ? 1 : -1);
      const Z = thumb.add(knuckles.scale(0.32)).normalize(), Y = palm.scale(-1), X = Vector3.Cross(Y, Z);
      const G = quatOfBasis(X, Y, Z), o = Vector3.Lerp(wrist, mid, 0.86).addInPlace(palm.scale(0.026));
      this.grip[s] = G; this.handRest[s] = H.clone();
      this.gripLocal[s] = Quaternion.Inverse(H).multiply(G).normalize();
      const off = o.subtract(wrist).applyRotationQuaternion(Quaternion.Inverse(H));
      this.weaponOffset[s] = new Vector3(-off.x, off.y, off.z); // the loader's mirrored X in the rest frame
    }
    // Finger local rotations: from a gripping/relaxed pose if given, else rest.
    this.fingerBase = new Map(); this.handBase = {};
    const FINGER = /^(index|middle|ring|pinky|thumb)_/;
    for (let i = 0; i < this.bones.length; i++) if (FINGER.test(this.bones[i].name)) this.fingerBase.set(this.bones[i].name, (gripPose?.get?.(this.bones[i].name) || this.restQ[i]).clone());
    for (const s of ['l', 'r']) { const hi = this.I(`hand_${s}`); this.handBase[s] = (gripPose?.get?.(`hand_${s}`) || this.restQ[hi]).clone(); }
    this.footOffset = {}; this.ballRestDelta = {};
    for (const s of ['l', 'r']) {
      const fi = this.I(`foot_${s}`), bi = this.I(`ball_${s}`);
      this.footOffset[s] = this.bones[bi].t.clone(); // ball origin in foot-local space
      this.ballRestDelta[s] = P[bi].subtract(P[fi]).clone();
    }
    this.groundBallY = P[this.I('ball_l')].y; this.groundFootY = P[this.I('foot_l')].y;
    this.axes = { AX, AY, AZ };
  }
  reset() {
    const Q = this.restQ.map((q) => q.clone());
    for (const [n, q] of this.fingerBase) { const i = this.I(n); if (i !== undefined) Q[i] = q.clone(); }
    return { Q, hip: this.restHip.clone() };
  }
  /** Set pelvis world position and orientation increments (yaw about up, lean forward about left (+X), roll about fwd). */
  setPelvis(f, pos, { yaw = 0, lean = 0, side = 0 } = {}) {
    const q = rot(this.left, lean).multiply(rot(this.up, yaw)).multiply(rot(this.fwd, side)).multiply(this.R.W[this.hipBone]);
    f.hip.copyFrom(pos.subtract(this.rootP).applyRotationQuaternion(Quaternion.Inverse(this.rootQ)));
    f.Q[this.hipBone] = Quaternion.Inverse(this.rootQ).multiply(q).normalize();
  }
  /** Set a bone's world rotation, computing from its parent's current world rotation. */
  setWorld(f, bone, qWorld) {
    const b = typeof bone === 'string' ? this.I(bone) : bone, p = this.bones[b].parent;
    f.Q[b] = (p < 0 ? qWorld.clone() : Quaternion.Inverse(this.solve(f.Q, f.hip).W[p]).multiply(qWorld)).normalize();
  }
  /** Torso: cumulative world rotation from the upright rest along the spine; head stabilised to world/forward. */
  setSpine(f, { yaw = 0, lean = 0, side = 0, headYaw = 0, headPitch = 0, headRoll = 0, neckShare = 0.35 } = {}) {
    for (const [name, k] of [['spine_01', 0.28], ['spine_02', 0.68], ['spine_03', 1]]) this.setWorld(f, name, rot(this.left, lean * k).multiply(rot(this.up, yaw * k)).multiply(rot(this.fwd, side * k)).multiply(this.R.W[this.I(name)]));
    const qHead = rot(this.left, headPitch).multiply(rot(this.up, headYaw)).multiply(rot(this.fwd, headRoll)).multiply(this.R.W[this.I('Head')]);
    const qNeck = Quaternion.Slerp(this.R.W[this.I('neck_01')], qHead, neckShare);
    this.setWorld(f, 'neck_01', qNeck); this.setWorld(f, 'Head', qHead);
  }
  /** Put a foot with its ball at `ball` (rig world), yawed and pitched about the ball. Returns the reached ball error. */
  setLeg(f, side, ball, { yaw = 0, pitch = 0, kneeOut = 0.08, kneeOutSign = side === 'l' ? 1 : -1 } = {}) {
    const T = this.I(`thigh_${side}`), C = this.I(`calf_${side}`), F = this.I(`foot_${side}`), B = this.I(`ball_${side}`);
    const qYaw = rot(this.up, yaw), lat = this.left.applyRotationQuaternion(qYaw).normalize();
    const qDelta = rot(lat, pitch).multiply(qYaw); // heel raise pivots about the yawed lateral axis
    const qFoot = qDelta.multiply(this.R.W[F]);
    const ankleT = ball.subtract(this.footOffset[side].applyRotationQuaternion(qFoot));
    const { W, P } = this.solve(f.Q, f.hip);
    const H = P[T].clone(), a = this.len.thigh, b = this.len.calf, v = ankleT.subtract(H), want = v.length(), d = clamp(want, Math.abs(a - b) + 0.004, a + b - 0.003), dir = v.scale(1 / (want || 1));
    const pole = this.fwd.applyRotationQuaternion(qYaw).add(this.left.scale(kneeOutSign * kneeOut)).normalize();
    let perp = pole.subtract(dir.scale(Vector3.Dot(pole, dir))); if (perp.lengthSquared() < 1e-6) { perp = this.fwd.subtract(dir.scale(Vector3.Dot(this.fwd, dir))); } perp.normalize();
    const x = (a * a - b * b + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, a * a - x * x));
    const knee = H.add(dir.scale(x)).add(perp.scale(hgt));
    const curThigh = P[C].subtract(P[T]).normalize();
    const Wt = between(curThigh, knee.subtract(H)).multiply(W[T]);
    f.Q[T] = Quaternion.Inverse(W[this.bones[T].parent]).multiply(Wt).normalize();
    // after rotating the thigh, its inherited calf direction is bones[C] local offset turned by Wt * localQ_C
    const qC0 = this.restQ[C]; // current calf local rotation (rest)
    const WcInherit = Wt.multiply(qC0);
    const footVec = this.bones[F].t.clone(); // calf -> foot in calf local space
    const curCalf = footVec.applyRotationQuaternion(WcInherit).normalize();
    const calfDir = ankleT.subtract(knee).normalize();
    const Wc = between(curCalf, calfDir).multiply(WcInherit);
    f.Q[C] = Quaternion.Inverse(Wt).multiply(Wc).normalize();
    f.Q[F] = Quaternion.Inverse(Wc).multiply(qFoot).normalize();
    // ball local rotation stays rest so toe follows foot
    f.Q[B] = this.restQ[B].clone();
    const reached = knee.add(calfDir.scale(b));
    return Vector3.Distance(reached, ankleT);
  }
  /** Two-bone arm IK to wrist point, optional explicit hand world rotation. Pole is a world direction for the elbow. */
  setArm(f, side, wrist, { pole = null, handQ = null } = {}) {
    const U = this.I(`upperarm_${side}`), L = this.I(`lowerarm_${side}`), Hd = this.I(`hand_${side}`);
    const { W, P } = this.solve(f.Q, f.hip);
    const A = P[U].clone(), a = this.len.upperarm, b = this.len.forearm, v = wrist.subtract(A), want = v.length(), d = clamp(want, Math.abs(a - b) + 0.005, a + b - 0.003), dir = v.scale(1 / (want || 1));
    const sideSign = side === 'l' ? 1 : -1;
    const pol = (pole || this.right.scale(sideSign * 0.7).add(this.fwd.scale(-0.4)).add(this.up.scale(-0.6))).normalize();
    let perp = pol.subtract(dir.scale(Vector3.Dot(pol, dir))); if (perp.lengthSquared() < 1e-6) perp = this.up.scale(-1).subtract(dir.scale(Vector3.Dot(this.up.scale(-1), dir))); perp.normalize();
    const x = (a * a - b * b + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, a * a - x * x));
    const elbow = A.add(dir.scale(x)).add(perp.scale(hgt));
    const curUpper = P[L].subtract(P[U]).normalize();
    const Wu = between(curUpper, elbow.subtract(A)).multiply(W[U]);
    f.Q[U] = Quaternion.Inverse(W[this.bones[U].parent]).multiply(Wu).normalize();
    const WlInherit = Wu.multiply(this.restQ[L]);
    const foreVec = this.bones[Hd].t.clone();
    const curFore = foreVec.applyRotationQuaternion(WlInherit).normalize();
    const foreDir = wrist.subtract(elbow).normalize();
    const Wl = between(curFore, foreDir).multiply(WlInherit);
    f.Q[L] = Quaternion.Inverse(Wu).multiply(Wl).normalize();
    f.Q[Hd] = handQ ? Quaternion.Inverse(Wl).multiply(handQ).normalize() : this.handBase[side].clone();
    return Vector3.Distance(elbow.add(foreDir.scale(b)), wrist);
  }
  /** World quaternion that puts the weapon frame's +Z down `bladeDir` and +X along `edgeDir`. */
  bladeFrame(bladeDir, edgeDir = null) {
    const Z = bladeDir.normalizeToNew();
    let X = edgeDir ? edgeDir.clone() : this.left.clone();
    X.subtractInPlace(Z.scale(Vector3.Dot(X, Z))); if (X.lengthSquared() < 1e-6) { X = Vector3.Cross(Z, this.up); }
    if (X.lengthSquared() < 1e-6) X = Vector3.Cross(Z, this.fwd);
    X.normalize(); const Y = Vector3.Cross(Z, X).normalize();
    return quatOfBasis(X, Y, Z);
  }
  /** World hand rotation for a sword held in the right hand pointing along a chosen weapon frame. */
  handForBlade(side, bladeDir, edgeDir = null) {
    if (typeof bladeDir === 'string') return this.handRest[side].clone();
    const G = bladeDir.isQuaternion ? bladeDir : this.bladeFrame(bladeDir, edgeDir);
    // world weapon frame in play is handWorld * inv(handRest) * grip, so solve that for the desired frame
    return G.multiply(Quaternion.Inverse(this.grip[side])).multiply(this.handRest[side]).normalize();
  }
  /** World blade segment [start, tip] (cutlass blade runs from +0.06 to +0.74 along the weapon's +Z). */
  bladeSegment(f, side = 'r', z0 = 0.06, z1 = 0.74) {
    const S = this.solve(f.Q, f.hip), hp = S.P[this.I(`hand_${side}`)], hw = S.W[this.I(`hand_${side}`)];
    const origin = hp.add(this.weaponOffset[side].applyRotationQuaternion(hw));
    const W = hw.multiply(this.gripLocal[side]);
    return { a: origin.add(new Vector3(0, 0, z0).applyRotationQuaternion(W)), b: origin.add(new Vector3(0, 0, z1).applyRotationQuaternion(W)), origin, W };
  }
  /** Wrist position from shoulder + arm direction/extension (utility for authoring hand targets). */
  shoulderPos(f, side) { return this.solve(f.Q, f.hip).P[this.I(`upperarm_${side}`)].clone(); }
  bonePos(f, name) { return this.solve(f.Q, f.hip).P[this.I(name)].clone(); }
  boneRot(f, name) { return this.solve(f.Q, f.hip).W[this.I(name)].clone(); }
}

/** Write a list of {Q, hip} frames into a looping/one-shot AnimationGroup over the master skeleton. */
export function layClip(scene, name, frames, fps, nodes, meta = {}) {
  const N = frames.length - 1, out = new AnimationGroup(name, scene), nb = frames[0].Q.length;
  const track = (b, prop, type, keys) => { const a = new Animation(`${name}_${b}_${prop}`, prop, fps, type, Animation.ANIMATIONLOOPMODE_CYCLE); a.setKeys(keys); out.addTargetedAnimation(a, nodes.get(b)); };
  const boneNames = [...nodes.keys()];
  // frames carry Q aligned with rig bones; use bone list passed in meta.bones (preferred) or infer
  const bones = meta.bones;
  bones.forEach((r, j) => {
    let last = null; track(r.name, 'rotationQuaternion', Animation.ANIMATIONTYPE_QUATERNION, frames.map(({ Q }, i) => { const q = Q[j].clone(); if (last && Quaternion.Dot(last, q) < 0) q.scaleInPlace(-1); last = q; return { frame: i, value: q }; }));
  });
  track('pelvis', 'position', Animation.ANIMATIONTYPE_VECTOR3, frames.map(({ hip }, i) => ({ frame: i, value: hip.clone() })));
  out.normalize(0, N); return out;
}

export const mix = (a, b, k) => a + (b - a) * k;
export function vlerp(a, b, k) { return new Vector3(mix(a.x, b.x, k), mix(a.y, b.y, k), mix(a.z, b.z, k)); }
export { AX, AY, AZ, clamp, lerp, Quaternion, Vector3 };
