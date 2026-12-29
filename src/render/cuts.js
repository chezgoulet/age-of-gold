// Sword fight motion. Guards, cuts, thrusts, parries, binds, hit reactions and
// footwork are built from physical targets on the shared rig: the weapon hand,
// the edge and point of the blade, planted ball-of-foot contacts and the hips
// driving the shoulders. Guards, attacks and footwork begin and end in the guard,
// attacks pass through their contact point at a recorded strike frame, and feet
// stay on their marks through each lunge or reaction.
import { Animation, AnimationGroup, Quaternion, Vector3 } from '@babylonjs/core';
import { PoseRig, ease, mix } from './rig.js';

const FPS = 30;
const V = (a) => new Vector3(a[0], a[1], a[2]);
const clone = (o) => JSON.parse(JSON.stringify(o));
const PI = Math.PI;
/** Footwork step: metres, seconds, frames; shared with footwork.js so roots and feet keep one time. */
export const STEP = { D: 0.18, T: 15 / 30, N: 15 };
export const GUARD_LINES = ['high', 'mid', 'low', 'left', 'right'];
export const CUTS = {
  Cut_Right: { line: 'right', of: ['Sword_Regular_A'] }, Cut_Left: { line: 'left', of: ['Sword_Regular_B'] },
  Cut_High: { line: 'high', of: ['Sword_Attack'] }, Cut_Low: { line: 'low', of: ['Sword_Regular_B'] },
  Thrust_Mid: { line: 'mid', of: ['Sword_Attack'] }, Cut_Great: { line: 'high', of: ['Sword_Attack'] },
};
export const MOVES = { Kick_Front: { strike: 8 / FPS }, Spring_Back: { strike: null }, Stagger: { strike: null }, Hit_High: {}, Hit_Mid: {}, Hit_Low: {}, Hit_Left: {}, Hit_Right: {} };
export const soften = (x, most) => most * Math.tanh(x / most);
export const twist = (q, up) => { const a = 2 * Math.atan2(q.x * up.x + q.y * up.y + q.z * up.z, q.w); return Math.atan2(Math.sin(a), Math.cos(a)); };

export const GUARD_BASE = {
  pelvis:{pos:[-0.01,0.82,-0.06], yaw:0.20, lean:0.03, roll:0},
  spine:{yaw:0.42, lean:0.09, side:0, headYaw:0, headPitch:0.045, headRoll:0},
  feet:{ r:{x:-0.10,z:0.28,yaw:-0.20,pitch:0,lift:0,kneeOut:0.07}, l:{x:0.11,z:-0.26,yaw:0.62,pitch:0,lift:0,kneeOut:0.07} },
  off:{wrist:[0.36,1.02,0.02], pole:[0.6,-0.7,-0.3]},
  sword:{wrist:[-0.26,1.14,0.34], blade:[0.30,0.20,0.93], edge:[0.1,-0.95,0.2], pole:[-0.55,-0.75,-0.35]},
};
export const LINES = {
  mid:{},
  high:{sword:{wrist:[-0.20,1.26,0.24], blade:[0.26,0.30,0.92], edge:[0.0,-0.85,0.45]}, off:{wrist:[0.38,1.00,-0.02], pole:[0.6,-0.7,-0.3]}, spine:{...GUARD_BASE.spine, yaw:0.38, lean:0.05}},
  low:{sword:{wrist:[-0.26,0.88,0.30], blade:[0.30,-0.24,0.92], edge:[0.05,0.9,0.3]}, off:{wrist:[0.36,1.05,0.00], pole:[0.6,-0.7,-0.3]}, spine:{...GUARD_BASE.spine, lean:0.13}, pelvis:{...GUARD_BASE.pelvis, pos:[-0.01,0.79,-0.07]}},
  left:{sword:{wrist:[0.02,1.12,0.34], blade:[0.28,0.18,0.94], edge:[0.0,-0.95,0.2]}, off:{wrist:[0.28,1.00,-0.08], pole:[0.6,-0.7,-0.3]}, spine:{...GUARD_BASE.spine, yaw:0.34}},
  right:{sword:{wrist:[-0.36,1.12,0.30], blade:[0.14,0.18,0.97], edge:[0.1,-0.9,0.3]}, off:{wrist:[0.40,1.04,0.06], pole:[0.6,-0.7,-0.3]}, spine:{...GUARD_BASE.spine, yaw:0.50}},
};
export function spec(line='mid'){ const b=GUARD_BASE, o=LINES[line] || {}; return clone({ pelvis:{...b.pelvis,...o.pelvis}, spine:{...b.spine,...o.spine}, feet:{r:{...b.feet.r,...(o.feet?.r||{})}, l:{...b.feet.l,...(o.feet?.l||{})}}, off:{...b.off,...o.off}, sword:{...b.sword,...o.sword} }); }
export function apply(rig,f,s){
  rig.setPelvis(f,V(s.pelvis.pos),{yaw:s.pelvis.yaw,lean:s.pelvis.lean,side:s.pelvis.roll||0});
  rig.setSpine(f,s.spine);
  const err={};
  for(const side of ['l','r']){ const ft=s.feet[side]; err[side]=rig.setLeg(f,side,new Vector3(ft.x, rig.groundBallY+(ft.lift||0), ft.z),{yaw:ft.yaw,pitch:ft.pitch||0,kneeOut:ft.kneeOut??0.08}); }
  err.armL=rig.setArm(f,'l',V(s.off.wrist),{pole:V(s.off.pole)});
  err.armR=rig.setArm(f,'r',V(s.sword.wrist),{pole:V(s.sword.pole),handQ:rig.handForBlade('r',V(s.sword.blade),V(s.sword.edge))});
  return err;
}
export function blade(rig, f, side = 'r') {
  const seg = rig.bladeSegment(f, side);
  return { a: seg.a, b: seg.b, gw: seg.W, hp: rig.solve(f.Q, f.hip).P[rig.I(`hand_${side}`)].clone() };
}

const basePitch = (f) => f.pitch || 0;
export const lerp = mix, smooth = ease;
function mixSpec(a, b, k) {
  const out = {};
  for (const p of ['pelvis', 'spine', 'feet', 'off', 'sword']) { if (!a[p] || !b[p]) throw new Error('mixSpec missing '+p+' keys '+Object.keys(a)+' | '+Object.keys(b)); out[p] = mixObj(a[p], b[p], k); }
  return out;
}
function mixObj(a, b, k) {
  const out = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[key], y = b[key];
    if (Array.isArray(x) || Array.isArray(y)) { const xa = x || y, ya = y || x; out[key] = xa.map((v, i) => lerp(v, ya[i] ?? v, k)); }
    else if (typeof x === 'number' || typeof y === 'number') out[key] = lerp(x ?? y, y ?? x, k);
    else if (x && y && typeof x === 'object' && typeof y === 'object') out[key] = mixObj(x, y, k);
    else out[key] = y ?? x;
  }
  return out;
}
function deep(base, patch) {
  const out = clone(base);
  for (const p of Object.keys(patch || {})) {
    if (patch[p] && typeof patch[p] === 'object' && !Array.isArray(patch[p])) out[p] = { ...out[p], ...patch[p] };
    else out[p] = patch[p];
  }
  return out;
}
// evaluate upper-body key poses with per-key easing; feet handled separately when given
function evalKeys(keys, t) {
  if (t <= keys[0].t) return clone(keys[0].s);
  for (let i = 1; i < keys.length; i++) if (t <= keys[i].t) {
    const a = keys[i - 1], b = keys[i], k = (t - a.t) / (b.t - a.t);
    const e = b.e === 'in' ? k * k : b.e === 'out' ? 1 - (1 - k) * (1 - k) : b.e === 'linear' ? k : smooth(k);
    return mixSpec(a.s, b.s, e);
  }
  return clone(keys[keys.length - 1].s);
}
// ------------------------- guard loops -------------------------
export function guardSpec(line, u = 0) {
  const s = spec(line), w = Math.sin(u * Math.PI * 2), w2 = Math.sin(u * Math.PI * 4);
  s.pelvis.pos[1] += 0.004 * w; s.pelvis.pos[0] += 0.003 * w;
  s.spine.lean += 0.012 * w; s.spine.headPitch += 0.006 * w2;
  s.sword.wrist[1] += 0.012 * w; s.sword.wrist[2] += 0.008 * w; s.sword.blade[1] += 0.015 * w;
  s.off.wrist[1] += 0.014 * w; s.off.wrist[0] += 0.006 * w;
  return s;
}
export const guardClip = (line, N = 24) => ({ frames: Array.from({ length: N + 1 }, (_, i) => guardSpec(line, i / N)), fps: 30, meta: { strike: null, guardLine: line, loop: true } });

// ------------------------- attacks -------------------------
export { GUARD_MID };
const GUARD_MID = specMid();
function specMid() { return spec('mid'); }

// helper: given contact point C, blade dir, fraction t along blade (0..0.74) and patch, set sword wrist = C - dir*t
function withContact(base, C, bladeDir, edgeDir, along, patch = {}) {
  const d = V(bladeDir).normalize(); const w = V(C).subtract(d.scale(along));
  return deep(deep(base, patch), { sword: { wrist: [w.x, w.y, w.z], blade: d.asArray(), edge: edgeDir, ...(patch.sword || {}) } });
}

const ATTACK_CFG = {
  Cut_Right: {
    N: 22, s: 8, w: 4, f: 11, line: 'right', frontStep: 0.27, frontDx: 0.03, frontYaw: -0.12, rearPitch: 0.50,
    windup: deep(GUARD_MID, { pelvis: { pos: [-0.02, 0.81, -0.10], yaw: 0.04, lean: 0.02, roll: 0.02 }, spine: { yaw: -0.02, lean: 0.06, side: 0.04, headYaw: 0, headPitch: 0.04, headRoll: 0 },
      sword: { wrist: [-0.36, 1.44, 0.06], blade: [-0.05, 0.55, 0.83], edge: [-0.4, -0.5, 0.3], pole: [-0.5, -0.8, -0.3] }, off: { wrist: [0.38, 1.06, 0.10], pole: [0.6, -0.7, -0.3] } }),
    contact: (() => { const C = [0.26, 1.22, 0.96], dir = [0.62, 0.02, 0.78]; return withContact(GUARD_MID, C, dir, [0.75, -0.1, 0.65], 0.48, {
      pelvis: { pos: [0.02, 0.77, 0.22], yaw: 0.38, lean: 0.12, roll: -0.03 }, spine: { yaw: 0.85, lean: 0.15, side: -0.05, headYaw: 0, headPitch: 0.03, headRoll: 0 },
      off: { wrist: [0.42, 1.08, -0.06], pole: [0.6, -0.7, -0.3] },
      sword: { pole: [-0.35, -0.85, -0.35] } }); })(),
    follow: (() => { return deep(GUARD_MID, {
      pelvis: { pos: [0.03, 0.77, 0.23], yaw: 0.40, lean: 0.13, roll: -0.03 }, spine: { yaw: 0.92, lean: 0.16, side: -0.05, headYaw: 0, headPitch: 0.03, headRoll: 0 },
      sword: { wrist: [0.16, 1.10, 0.56], blade: [0.86, -0.06, 0.50], edge: [0.5, -0.15, 0.85], pole: [-0.3, -0.9, -0.3] }, off: { wrist: [0.44, 1.06, -0.08], pole: [0.6, -0.7, -0.3] } }); })(),
  },
  Cut_Left: {
    N: 22, s: 8, w: 4, f: 11, line: 'left', frontStep: 0.27, frontDx: -0.03, frontYaw: -0.22, rearPitch: 0.50,
    windup: deep(GUARD_MID, { pelvis: { pos: [0.0, 0.82, -0.09], yaw: 0.34, lean: 0.04, roll: 0.02 }, spine: { yaw: 0.74, lean: 0.07, side: -0.03, headYaw: 0, headPitch: 0.04, headRoll: 0 },
      sword: { wrist: [0.12, 1.42, 0.08], blade: [-0.20, 0.52, 0.83], edge: [0.45, -0.55, 0.4], pole: [-0.1, -0.85, -0.45] }, off: { wrist: [0.26, 1.00, -0.06], pole: [0.6, -0.7, -0.3] } }),
    contact: withContact(GUARD_MID, [-0.26, 1.22, 0.96], [-0.62, 0.02, 0.78], [-0.75, -0.1, 0.65], 0.48, {
      pelvis: { pos: [-0.02, 0.77, 0.22], yaw: 0.02, lean: 0.12, roll: 0.02 }, spine: { yaw: -0.16, lean: 0.15, side: 0.05, headYaw: 0, headPitch: 0.03, headRoll: 0 },
      off: { wrist: [0.34, 1.12, 0.12], pole: [0.6, -0.7, -0.3] }, sword: { pole: [-0.4, -0.8, -0.35] } }),
    follow: deep(GUARD_MID, { pelvis: { pos: [-0.03, 0.77, 0.23], yaw: -0.02, lean: 0.13, roll: 0.02 }, spine: { yaw: -0.24, lean: 0.16, side: 0.05, headYaw: 0, headPitch: 0.03, headRoll: 0 },
      sword: { wrist: [-0.14, 1.12, 0.52], blade: [-0.86, -0.06, 0.50], edge: [-0.5, -0.15, 0.85], pole: [-0.45, -0.8, -0.3] }, off: { wrist: [0.32, 1.14, 0.16], pole: [0.6, -0.7, -0.3] } }),
  },
  Cut_High: {
    N: 23, s: 8, w: 4, f: 11, line: 'high', frontStep: 0.25, frontDx: 0.0, frontYaw: -0.16, rearPitch: 0.48,
    windup: deep(GUARD_MID, { pelvis: { pos: [-0.01, 0.82, -0.09], yaw: 0.12, lean: -0.01, roll: 0 }, spine: { yaw: 0.10, lean: -0.02, side: 0.03, headYaw: 0, headPitch: 0.02, headRoll: 0 },
      sword: { wrist: [-0.16, 1.50, 0.02], blade: [0.08, 0.55, 0.83], edge: [-0.2, -0.4, 0.5], pole: [-0.5, -0.7, -0.5] }, off: { wrist: [0.34, 1.12, 0.14], pole: [0.6, -0.7, -0.3] } }),
    contact: withContact(GUARD_MID, [0.0, 1.44, 0.95], [0.12, -0.16, 0.98], [0.1, -0.95, 0.2], 0.53, {
      pelvis: { pos: [0.0, 0.77, 0.21], yaw: 0.30, lean: 0.12, roll: 0 }, spine: { yaw: 0.55, lean: 0.16, side: 0, headYaw: 0, headPitch: 0.04, headRoll: 0 },
      off: { wrist: [0.42, 1.04, -0.08], pole: [0.6, -0.7, -0.3] }, sword: { pole: [-0.4, -0.8, -0.4] } }),
    follow: deep(GUARD_MID, { pelvis: { pos: [0.0, 0.76, 0.22], yaw: 0.32, lean: 0.14, roll: 0 }, spine: { yaw: 0.52, lean: 0.20, side: 0, headYaw: 0, headPitch: 0.04, headRoll: 0 },
      sword: { wrist: [-0.02, 1.16, 0.54], blade: [0.05, -0.72, 0.69], edge: [0.1, -0.5, 0.85], pole: [-0.4, -0.8, -0.35] }, off: { wrist: [0.42, 1.02, -0.10], pole: [0.6, -0.7, -0.3] } }),
  },
  Cut_Low: {
    N: 23, s: 8, w: 4, f: 11, line: 'low', frontStep: 0.26, frontDx: 0.02, frontYaw: -0.14, rearPitch: 0.55,
    windup: deep(GUARD_MID, { pelvis: { pos: [-0.01, 0.82, -0.09], yaw: 0.12, lean: 0.02, roll: 0 }, spine: { yaw: 0.12, lean: 0.04, side: 0.04, headYaw: 0, headPitch: 0.04, headRoll: 0 },
      sword: { wrist: [-0.28, 1.38, 0.06], blade: [0.10, 0.45, 0.89], edge: [0.2, -0.5, 0.5], pole: [-0.5, -0.75, -0.4] }, off: { wrist: [0.36, 1.10, 0.10], pole: [0.6, -0.7, -0.3] } }),
    contact: withContact(GUARD_MID, [0.0, 0.74, 0.95], [0.46, -0.52, 0.72], [0.45, -0.35, 0.82], 0.52, {
      pelvis: { pos: [0.0, 0.75, 0.21], yaw: 0.36, lean: 0.17, roll: -0.03 }, spine: { yaw: 0.74, lean: 0.20, side: -0.06, headYaw: 0, headPitch: 0.05, headRoll: 0 },
      off: { wrist: [0.44, 1.06, -0.06], pole: [0.6, -0.7, -0.3] }, sword: { pole: [-0.4, -0.8, -0.35] } }),
    follow: deep(GUARD_MID, { pelvis: { pos: [0.01, 0.74, 0.22], yaw: 0.38, lean: 0.19, roll: -0.03 }, spine: { yaw: 0.84, lean: 0.23, side: -0.06, headYaw: 0, headPitch: 0.05, headRoll: 0 },
      sword: { wrist: [0.04, 0.88, 0.50], blade: [0.72, -0.34, 0.60], edge: [0.55, -0.4, 0.73], pole: [-0.4, -0.8, -0.35] }, off: { wrist: [0.44, 1.04, -0.08], pole: [0.6, -0.7, -0.3] } }),
  },
  Thrust_Mid: {
    N: 20, s: 7, w: 4, f: 10, line: 'mid', frontStep: 0.32, frontDx: 0.0, frontYaw: -0.16, rearPitch: 0.60,
    windup: deep(GUARD_MID, { pelvis: { pos: [-0.02, 0.81, -0.10], yaw: 0.12, lean: 0.02, roll: 0 }, spine: { yaw: 0.24, lean: 0.05, side: 0, headYaw: 0, headPitch: 0.04, headRoll: 0 },
      sword: { wrist: [-0.24, 1.12, 0.16], blade: [0.12, 0.05, 0.99], edge: [0.0, -1, 0], pole: [-0.55, -0.75, -0.35] }, off: { wrist: [0.32, 1.12, 0.20], pole: [0.6, -0.7, -0.3] } }),
    contact: withContact(GUARD_MID, [0.0, 1.22, 0.97], [0.12, 0.0, 0.99], [0.0, -1, 0], 0.40, {
      pelvis: { pos: [0.0, 0.76, 0.28], yaw: 0.26, lean: 0.14, roll: 0 }, spine: { yaw: 0.42, lean: 0.16, side: 0, headYaw: 0, headPitch: 0.03, headRoll: 0 },
      off: { wrist: [0.44, 1.02, -0.10], pole: [0.6, -0.7, -0.3] }, sword: { pole: [-0.45, -0.85, -0.25] } }),
    follow: deep(GUARD_MID, { pelvis: { pos: [0.0, 0.76, 0.29], yaw: 0.27, lean: 0.15, roll: 0 }, spine: { yaw: 0.44, lean: 0.17, side: 0, headYaw: 0, headPitch: 0.03, headRoll: 0 },
      sword: { wrist: [-0.04, 1.21, 0.60], blade: [0.12, 0.0, 0.99], edge: [0.0, -1, 0], pole: [-0.45, -0.85, -0.25] }, off: { wrist: [0.44, 1.02, -0.12], pole: [0.6, -0.7, -0.3] } }),
  },
  Cut_Great: {
    N: 32, s: 16, w: 9, f: 20, line: 'high', frontStep: 0.34, frontDx: 0.0, frontYaw: -0.14, rearPitch: 0.58,
    windup: deep(GUARD_MID, { pelvis: { pos: [-0.01, 0.82, -0.12], yaw: 0.06, lean: -0.04, roll: 0 }, spine: { yaw: -0.05, lean: -0.06, side: 0.05, headYaw: 0, headPitch: 0.02, headRoll: 0 },
      sword: { wrist: [-0.22, 1.56, -0.08], blade: [0.04, 0.48, -0.15], edge: [0.0, -0.3, 0.95], pole: [-0.5, -0.7, -0.4] }, off: { wrist: [0.30, 1.16, 0.18], pole: [0.6, -0.7, -0.3] } }),
    contact: withContact(GUARD_MID, [0.0, 1.43, 0.95], [0.12, -0.08, 0.99], [0.1, -0.9, 0.4], 0.55, {
      pelvis: { pos: [0.01, 0.74, 0.26], yaw: 0.32, lean: 0.17, roll: 0 }, spine: { yaw: 0.62, lean: 0.22, side: 0, headYaw: 0, headPitch: 0.05, headRoll: 0 },
      off: { wrist: [0.45, 1.0, -0.12], pole: [0.6, -0.7, -0.3] }, sword: { pole: [-0.4, -0.85, -0.3] } }),
    follow: deep(GUARD_MID, { pelvis: { pos: [0.01, 0.72, 0.27], yaw: 0.34, lean: 0.20, roll: 0 }, spine: { yaw: 0.66, lean: 0.26, side: 0, headYaw: 0, headPitch: 0.06, headRoll: 0 },
      sword: { wrist: [0.02, 0.98, 0.50], blade: [0.12, -0.78, 0.61], edge: [0.1, -0.45, 0.88], pole: [-0.4, -0.8, -0.35] }, off: { wrist: [0.42, 1.02, -0.08], pole: [0.6, -0.7, -0.3] } }),
  },
};

export const CUT_CLIP_NAMES = [
  ...GUARD_LINES.map((line) => `Guard_${line[0].toUpperCase() + line.slice(1)}_Loop`),
  ...Object.keys(ATTACK_CFG),
  ...GUARD_LINES.flatMap((line) => { const L = line[0].toUpperCase() + line.slice(1); return [`Parry_${L}`, `Block_${L}`, `Hit_${L}`]; }),
  'Stagger', 'Feint', 'Guard_Open', 'Spring_Back', 'Kick_Front', 'Step_Advance', 'Step_Retreat',
];

function makeAttack(name, cfg) {
  const N = cfg.N, s = cfg.s, w = cfg.w, f = cfg.f, base = GUARD_MID;
  const keys = [{ t: 0, s: base }, { t: w, s: cfg.windup, e: 'in' }, { t: s, s: cfg.contact, e: 'in' }, { t: s + 1, s: cfg.contact, e: 'out' }, { t: f, s: cfg.follow, e: 'out' }, { t: N, s: base, e: 'inout' }];
  const front = 'r';
  const f0 = base.feet[front], f1 = { ...f0, x: f0.x + cfg.frontDx, z: f0.z + cfg.frontStep, yaw: cfg.frontYaw || f0.yaw, pitch: 0, lift: 0 };
  const frames = [];
  for (let i = 0; i <= N; i++) {
    const sp = evalKeys(keys.filter(k => k.t <= N), i);
    // feet: front steps out from w..s, planted until f..? then returns during [f+1..N]
    const ft = { ...sp.feet[front] };
    const stepOutA = w, stepOutB = s, stepBackA = Math.min(N - 4, f + 2), stepBackB = N - 1;
    if (i > stepOutA && i < stepOutB) {
      const u = (i - stepOutA) / (stepOutB - stepOutA);
      ft.x = lerp(f0.x, f1.x, smooth(u)); ft.z = lerp(f0.z, f1.z, smooth(u)); ft.lift = 0.065 * Math.sin(Math.PI * u); ft.pitch = lerp(f0.pitch, f1.pitch, u);
    } else if (i >= stepOutB && i <= stepBackA) { Object.assign(ft, f1); }
    else if (i > stepBackA && i < stepBackB) {
      const u = (i - stepBackA) / (stepBackB - stepBackA);
      ft.x = lerp(f1.x, f0.x, smooth(u)); ft.z = lerp(f1.z, f0.z, smooth(u)); ft.lift = 0.055 * Math.sin(Math.PI * u); ft.pitch = lerp(f1.pitch, f0.pitch, u);
    } else if (i >= stepBackB) { ft.lift = 0; }
    sp.feet[front] = ft;
    // rear foot stays on its ball; heel lifts through the lunge
    const rear = sp.feet.l;
    const liftK = i <= w ? 0 : i <= s ? smooth((i - w) / (s - w)) : i <= stepBackA ? 1 : i <= stepBackB ? 1 - smooth((i - stepBackA) / (stepBackB - stepBackA)) : 0;
    rear.pitch = lerp(base.feet.l.pitch, cfg.rearPitch, liftK);
    frames.push(sp);
  }
  return { frames, fps: 30, meta: { strike: s / 30, line: cfg.line, loop: false, windup: w / 30, contactFrame: s, N } };
}

// ------------------------- parry / block / stagger / hit -------------------------
function beatClip(line, kind, N = 12) {
  const g = spec(line);
  // contact point on defender's own blade line at the incoming blow
  const point = {
    high: [0.0, 1.45, 0.94], mid: [0.0, 1.26, 0.95], low: [0.0, 0.76, 0.94], left: [0.24, 1.24, 0.96], right: [-0.25, 1.24, 0.95]
  }[line];
  const dirs = {
    high: [0.26, 0.30, 0.92], mid: [0.24, 0.22, 0.95], low: [0.26, -0.22, 0.94], left: [0.24, 0.20, 0.95], right: [0.12, 0.19, 0.97]
  };
  const edges = { high: [0.2, -0.9, 0.35], mid: [0.3, -0.9, 0.2], low: [0.3, 0.85, 0.3], left: [0.2, -0.92, 0.3], right: [0.2, -0.92, 0.3] };
  const along = { high: kind === 'block' ? 0.62 : 0.60, mid: kind === 'block' ? 0.60 : 0.60, low: kind === 'block' ? 0.72 : 0.70, left: kind === 'block' ? 0.72 : 0.70, right: kind === 'block' ? 0.68 : 0.62 }[line];
  let beat = withContact(g, point, dirs[line], edges[line], along, { sword: { pole: [-0.45, -0.85, -0.3] } });
  // body opposition: parry is springy and turns the line aside; block sinks and gives a little ground then pushes back
  const sideSgn = line === 'left' ? -1 : line === 'right' ? 1 : 0;
  if (kind === 'parry') {
    beat = deep(beat, { pelvis: { pos: [g.pelvis.pos[0] - 0.02 * sideSgn, g.pelvis.pos[1] - 0.015, g.pelvis.pos[2] - 0.045], yaw: g.pelvis.yaw + 0.12 * sideSgn, lean: 0.02, roll: 0 },
      spine: { yaw: g.spine.yaw + 0.18 * sideSgn, lean: 0.05, side: -0.02 * sideSgn, headYaw: 0, headPitch: 0.04, headRoll: 0 }, off: { wrist: [g.off.wrist[0] + 0.02, g.off.wrist[1] - 0.01, g.off.wrist[2]], pole: g.off.pole } });
  } else {
    beat = deep(beat, { pelvis: { pos: [g.pelvis.pos[0], g.pelvis.pos[1] - 0.025, g.pelvis.pos[2] - 0.055], yaw: g.pelvis.yaw - 0.02, lean: 0.03, roll: 0 },
      spine: { yaw: g.spine.yaw + 0.05 * sideSgn, lean: 0.02, side: 0, headYaw: 0, headPitch: 0.05, headRoll: 0 }, off: { wrist: [g.off.wrist[0], g.off.wrist[1] + 0.03, g.off.wrist[2] + 0.04], pole: g.off.pole },
      sword: { wrist: [beat.sword.wrist[0], beat.sword.wrist[1], beat.sword.wrist[2]], blade: dirs[line], edge: edges[line], pole: [-0.45, -0.85, -0.3] } });
  }
  // small prep (coil toward the line, blade drawn 2 cm in) then beat, brief bind, rebound, guard
  const prep = deep(g, { pelvis: { pos: [g.pelvis.pos[0], g.pelvis.pos[1] - 0.005, g.pelvis.pos[2] - 0.015], yaw: g.pelvis.yaw - 0.02 * sideSgn, lean: g.pelvis.lean, roll: 0 }, spine: { yaw: g.spine.yaw - 0.04 * sideSgn, lean: g.spine.lean, side: 0, headYaw: 0, headPitch: g.spine.headPitch, headRoll: 0 },
    sword: { wrist: [g.sword.wrist[0] + 0.015, g.sword.wrist[1], g.sword.wrist[2] - 0.02], blade: g.sword.blade, edge: g.sword.edge, pole: g.sword.pole } });
  const rebound = mixSpec(beat, g, kind === 'parry' ? 0.30 : 0.18);
  rebound.spine.yaw -= (kind === 'parry' ? 0.05 : 0.015) * sideSgn;
  const keys = [{ t: 0, s: beat }, { t: 2, s: beat, e: 'linear' }, { t: 4, s: rebound, e: 'out' }, { t: N, s: g, e: 'inout' }];
  const frames = Array.from({ length: N + 1 }, (_, i) => evalKeys(keys, i));
  return { frames, fps: 30, meta: { strike: null, line, loop: false, contactFrame: 0, kind, N } };
}
function staggerClip(N = 26) {
  const g = spec('mid');
  const impact = deep(g, { pelvis: { pos: [0.02, 0.80, -0.16], yaw: 0.05, lean: -0.10, roll: 0.03 }, spine: { yaw: 0.05, lean: -0.16, side: 0.08, headYaw: 0.1, headPitch: 0.02, headRoll: 0.06 },
    sword: { wrist: [-0.44, 1.30, 0.14], blade: [-0.45, 0.45, 0.77], edge: [-0.2, -0.8, 0.3], pole: [-0.6, -0.6, -0.4] }, off: { wrist: [0.44, 1.18, -0.02], pole: [0.6, -0.6, -0.3] } });
  const back = deep(impact, { pelvis: { pos: [0.03, 0.76, -0.22], yaw: -0.04, lean: -0.04, roll: -0.04 }, spine: { yaw: -0.10, lean: -0.02, side: -0.06, headYaw: 0, headPitch: 0.05, headRoll: -0.04 },
    sword: { wrist: [-0.40, 1.18, 0.10], blade: [-0.3, 0.45, 0.84], edge: [-0.2, -0.8, 0.3], pole: [-0.55, -0.7, -0.4] }, off: { wrist: [0.36, 1.06, 0.0], pole: [0.6, -0.7, -0.3] } });
  const keys = [{ t: 0, s: impact }, { t: 5, s: back, e: 'out' }, { t: 15, s: back, e: 'inout' }, { t: N, s: g, e: 'inout' }];
  // rear foot steps back at impact and returns during recovery
  const frames = [];
  for (let i = 0; i <= N; i++) {
    const sp = evalKeys(keys, i), ft = sp.feet.l, gz = g.feet.l.z, gx = g.feet.l.x;
    const outA = 0, outB = 4, backA = 15, backB = N - 2;
    if (i > outA && i < outB) { const u = (i - outA) / (outB - outA); ft.z = lerp(gz, gz - 0.16, smooth(u)); ft.lift = 0.045 * Math.sin(Math.PI * u); }
    else if (i >= outB && i <= backA) ft.z = gz - 0.16;
    else if (i > backA && i < backB) { const u = (i - backA) / (backB - backA); ft.z = lerp(gz - 0.16, gz, smooth(u)); ft.lift = 0.045 * Math.sin(Math.PI * u); }
    else { ft.z = gz; ft.lift = 0; ft.pitch = basePitch(g.feet.l); }
    ft.x = gx; frames.push(sp);
  }
  return { frames, fps: 30, meta: { strike: null, loop: false, N } };
}
function hitClip(line, N = 20) {
  const g = spec('mid'); const sgn = line === 'left' ? -1 : line === 'right' ? 1 : 0;
  const sev = { high: [0.10, 0.055], mid: [0.14, 0.07], low: [0.11, 0.09], left: [0.10, 0.055], right: [0.10, 0.055] }[line];
  const impact = deep(g, {
    pelvis: { pos: [g.pelvis.pos[0] + 0.045 * sgn, g.pelvis.pos[1] - sev[1], g.pelvis.pos[2] - sev[0]], yaw: g.pelvis.yaw - 0.10 * sgn, lean: line === 'high' ? -0.12 : line === 'mid' ? 0.04 : 0.02, roll: 0.04 * sgn },
    spine: { yaw: g.spine.yaw - 0.22 * sgn, lean: line === 'high' ? -0.20 : line === 'mid' ? 0.08 : 0.04, side: 0.12 * sgn, headYaw: 0.08 * sgn, headPitch: line === 'high' ? -0.10 : 0.10, headRoll: 0.12 * sgn },
    sword: { wrist: [g.sword.wrist[0] + 0.03 * sgn, g.sword.wrist[1] - (line === 'high' ? 0.07 : 0.03), g.sword.wrist[2] - 0.08], blade: g.sword.blade, edge: g.sword.edge, pole: g.sword.pole },
    off: { wrist: [g.off.wrist[0] + 0.015, g.off.wrist[1] + 0.025, g.off.wrist[2] + 0.01], pole: g.off.pole } });
  const recoil = deep(impact, { pelvis: { pos: [impact.pelvis.pos[0] + 0.01 * sgn, impact.pelvis.pos[1] - 0.02, impact.pelvis.pos[2] - 0.04], yaw: impact.pelvis.yaw, lean: impact.pelvis.lean * 0.6, roll: impact.pelvis.roll },
    spine: { yaw: impact.spine.yaw, lean: impact.spine.lean * 0.5, side: impact.spine.side, headYaw: impact.spine.headYaw, headPitch: impact.spine.headPitch * 0.5, headRoll: impact.spine.headRoll },
    sword: { wrist: [impact.sword.wrist[0], impact.sword.wrist[1] - 0.04, impact.sword.wrist[2] - 0.02], blade: impact.sword.blade, edge: impact.sword.edge, pole: impact.sword.pole } });
  const keys = [{ t: 0, s: impact }, { t: 3, s: recoil, e: 'out' }, { t: 8, s: recoil, e: 'inout' }, { t: N, s: g, e: 'inout' }];
  const frames = [];
  for (let i = 0; i <= N; i++) {
    const sp = evalKeys(keys, i), ft = sp.feet.l, gz = g.feet.l.z, gx = g.feet.l.x, back = line === 'low' ? 0.14 : 0.12;
    const outA = 0, outB = 4, backA = 9, backB = N - 2;
    if (i > outA && i < outB) { const u = (i - outA) / (outB - outA); ft.z = lerp(gz, gz - back, smooth(u)); ft.lift = 0.035 * Math.sin(Math.PI * u); }
    else if (i >= outB && i <= backA) ft.z = gz - back;
    else if (i > backA && i < backB) { const u = (i - backA) / (backB - backA); ft.z = lerp(gz - back, gz, smooth(u)); ft.lift = 0.04 * Math.sin(Math.PI * u); }
    else ft.z = gz;
    ft.x = gx;
    // front foot stays planted
    frames.push(sp);
  }
  return { frames, fps: 30, meta: { strike: null, line, loop: false, N } };
}
function feintClip(N = 15) {
  const g = spec('mid');
  const half = deep(GUARD_MID, { pelvis: { pos: [0.0, 0.80, 0.02], yaw: 0.30, lean: 0.09, roll: -0.02 }, spine: { yaw: 0.55, lean: 0.11, side: -0.04, headYaw: 0, headPitch: 0.04, headRoll: 0 },
    sword: { wrist: [-0.06, 1.30, 0.44], blade: [0.38, 0.22, 0.90], edge: [0.5, -0.5, 0.5], pole: [-0.4, -0.85, -0.3] }, off: { wrist: [0.40, 1.06, 0.0], pole: [0.6, -0.7, -0.3] } });
  const pull = deep(g, { pelvis: { pos: [-0.01, 0.82, -0.09], yaw: 0.14, lean: 0.04, roll: 0 }, spine: { yaw: 0.30, lean: 0.07, side: 0.02, headYaw: 0, headPitch: 0.04, headRoll: 0 },
    sword: { wrist: [-0.34, 1.34, 0.16], blade: [0.10, 0.42, 0.90], edge: [0.2, -0.8, 0.4], pole: [-0.5, -0.8, -0.3] } });
  const keys = [{ t: 0, s: g }, { t: 3, s: pull, e: 'in' }, { t: 6, s: half, e: 'in' }, { t: 9, s: pull, e: 'out' }, { t: N, s: g, e: 'inout' }];
  return { frames: Array.from({ length: N + 1 }, (_, i) => evalKeys(keys, i)), fps: 30, meta: { strike: null, loop: false, N } };
}
function springBack(N = 18) {
  const g = spec('mid');
  const airborne = deep(g, { pelvis: { pos: [0.0, 0.86, -0.22], yaw: g.pelvis.yaw - 0.05, lean: -0.06, roll: 0 }, spine: { yaw: g.spine.yaw - 0.05, lean: 0.0, side: 0, headYaw: 0, headPitch: 0.03, headRoll: 0 },
    sword: { wrist: [-0.28, 1.24, 0.26], blade: g.sword.blade, edge: g.sword.edge, pole: g.sword.pole }, off: { wrist: [0.34, 1.08, 0.04], pole: g.off.pole } });
  const land = deep(g, { pelvis: { pos: [0.0, 0.76, -0.34], yaw: g.pelvis.yaw, lean: 0.08, roll: 0 }, spine: { yaw: g.spine.yaw, lean: 0.14, side: 0, headYaw: 0, headPitch: 0.04, headRoll: 0 },
    sword: { wrist: [-0.30, 1.10, 0.20], blade: g.sword.blade, edge: g.sword.edge, pole: g.sword.pole }, off: { wrist: [0.30, 1.02, -0.10], pole: g.off.pole } });
  const keys = [{ t: 0, s: g }, { t: 3, s: airborne, e: 'out' }, { t: 7, s: land, e: 'out' }, { t: 10, s: land, e: 'inout' }, { t: N, s: g, e: 'inout' }];
  const frames = [];
  for (let i = 0; i <= N; i++) {
    const sp = evalKeys(keys, i);
    const hop = i <= 1 ? 0 : i <= 6 ? Math.sin(Math.PI * (i - 1) / 5) * 0.16 : 0; // both feet leave the deck in the spring
    const shift = i <= 7 ? smooth(Math.min(1, i / 6)) * -0.34 : i <= 10 ? -0.34 : lerp(-0.34, 0, smooth((i - 10) / (N - 10)));
    const backPhase = i > 10 ? smooth((i - 10) / (N - 10)) : 0;
    for (const s of ['r', 'l']) {
      const base = g.feet[s], ft = sp.feet[s];
      if (i <= 7) { ft.z = base.z - 0.30 * smooth(Math.min(1, i / 6)); ft.lift = hop; ft.pitch = s === 'r' ? 0.15 : 0.25; }
      else if (i <= 10) { ft.z = base.z - 0.30; ft.lift = 0; ft.pitch = s === 'r' ? 0.15 : 0.25; }
      else {
        const u = smooth((i - 10) / (N - 10));
        ft.z = lerp(base.z - 0.30, base.z, u); ft.lift = 0.04 * Math.sin(Math.PI * u); ft.pitch = lerp(s === 'r' ? 0.15 : 0.25, base.pitch, u);
      }
      ft.x = base.x; ft.yaw = base.yaw; if (i >= N) { ft.z = base.z; ft.lift = 0; ft.pitch = base.pitch || 0; }
    }
    frames.push(sp);
  }
  return { frames, fps: 30, meta: { strike: null, loop: false, N } };
}
function kickClip(N = 22) {
  const g = spec('mid');
  const chamber = deep(g, { pelvis: { pos: [0.02, 0.84, -0.08], yaw: 0.18, lean: -0.04, roll: 0.02 }, spine: { yaw: 0.36, lean: -0.02, side: 0.03, headYaw: 0, headPitch: 0.04, headRoll: 0 },
    sword: { wrist: [-0.36, 1.28, 0.16], blade: [-0.1, 0.35, 0.93], edge: g.sword.edge, pole: [-0.6, -0.7, -0.35] }, off: { wrist: [0.34, 1.16, 0.10], pole: g.off.pole } });
  const strike = deep(g, { pelvis: { pos: [0.02, 0.83, -0.02], yaw: 0.10, lean: -0.16, roll: 0.03 }, spine: { yaw: 0.28, lean: -0.10, side: 0.04, headYaw: 0, headPitch: 0.04, headRoll: 0 },
    sword: { wrist: [-0.38, 1.20, 0.06], blade: [-0.2, 0.25, 0.95], edge: g.sword.edge, pole: [-0.6, -0.7, -0.35] }, off: { wrist: [0.40, 1.20, 0.16], pole: g.off.pole } });
  const keys = [{ t: 0, s: g }, { t: 4, s: chamber, e: 'out' }, { t: 8, s: strike, e: 'out' }, { t: 11, s: strike, e: 'inout' }, { t: 15, s: chamber, e: 'out' }, { t: N, s: g, e: 'inout' }];
  const frames = [];
  for (let i = 0; i <= N; i++) {
    const sp = evalKeys(keys, i), ft = sp.feet.r, base = g.feet.r;
    // lead-leg snap kick: chamber, extend forward at waist height, retract, plant
    let ball;
    const ph1 = i <= 4 ? i / 4 : null;
    if (i <= 8) {
      const u = i <= 4 ? 0.35 * smooth(i / 4) : 1;
      const ext = i <= 4 ? 0 : smooth((i - 4) / 4);
      ft.x = lerp(base.x, base.x + 0.02, ext); ft.z = lerp(base.z, base.z + 0.26, smooth(i <= 4 ? i / 4 : 1)) + 0.34 * ext;
      ft.lift = lerp(0, 0.19, smooth(i / 4)) + 0.20 * ext; ft.yaw = base.yaw; ft.pitch = i <= 4 ? 0.25 * smooth(i / 4) : -0.10 * ext;
    } else if (i <= 11) {
      ft.z = base.z + 0.26 + 0.34; ft.lift = 0.39; ft.x = base.x + 0.02; ft.pitch = -0.10;
    } else if (i < 16) {
      const u = smooth((i - 11) / 5);
      ft.z = lerp(base.z + 0.60, base.z, u); ft.lift = lerp(0.39, 0.0, u) + 0.12 * Math.sin(Math.PI * u); ft.x = lerp(base.x + 0.02, base.x, u); ft.pitch = lerp(-0.10, 0, u);
    } else { Object.assign(ft, base); }
    sp.feet.r = ft;
    // rear foot stays planted
    frames.push(sp);
  }
  return { frames, fps: 30, meta: { strike: 8 / 30, contactFrame: 8, loop: false, N } };
}
// step clips with root motion compensation: STEP={D,T,N}
function stepClip(dir) {
  const N = STEP.N, D = STEP.D * dir, g = spec('mid'), frames = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, rootShift = D * smooth(u);
    const sp = guardSpec('mid', 0);
    // subtle body settle/weight shift while stepping
    const moveA = dir > 0 ? 'r' : 'l', moveB = dir > 0 ? 'l' : 'r';
    const p1a = 0.02, p1b = 0.55, p2a = 0.55, p2b = 0.95;
    for (const s of ['r', 'l']) {
      const base = g.feet[s], ft = sp.feet[s];
      const lead = dir > 0 ? s === 'r' : s === 'l';
      const a0 = lead ? p1a : p2a, a1 = lead ? p1b : p2b;
      const fromOff = 0, toOff = D;
      if (u <= a0) { ft.z = base.z - rootShift; ft.lift = 0; }
      else if (u < a1) { const k = smooth((u - a0) / (a1 - a0)); ft.z = base.z + lerp(fromOff, toOff, k) - rootShift; ft.lift = 0.065 * Math.sin(Math.PI * k); }
      else { ft.z = base.z + toOff - rootShift; ft.lift = 0; }
      ft.x = base.x;
    }
    sp.pelvis.pos[1] += 0.012 * Math.sin(Math.PI * Math.min(1, u / 0.9)) * (u < 0.9 ? 1 : 0) - 0.006;
    frames.push(sp);
  }
  return { frames, fps: 30, meta: { strike: null, loop: false, N, rootMotion: { D, T: STEP.T } } };
}



function openedClip(N = 14) {
  const g = spec('mid');
  const open = deep(g, { pelvis: { pos: [-0.01, 0.79, -0.12], yaw: 0.08, lean: 0.0, roll: 0.03 }, spine: { yaw: 0.12, lean: -0.02, side: 0.10, headYaw: 0.06, headPitch: 0.04, headRoll: 0.05 },
    sword: { wrist: [-0.40, 1.00, 0.12], blade: [-0.10, 0.50, 0.86], edge: [0.2, -0.8, 0.4], pole: [-0.55, -0.75, -0.35] }, off: { wrist: [0.44, 1.14, 0.08], pole: [0.6, -0.7, -0.3] } });
  const keys = [{ t: 0, s: g }, { t: 3, s: open, e: 'out' }, { t: 7, s: open, e: 'linear' }, { t: N, s: g, e: 'inout' }];
  return { frames: Array.from({ length: N + 1 }, (_, i) => evalKeys(keys, i)), fps: 30, meta: { strike: null, loop: false, N } };
}

export function buildAll(rig) {
  const clips = {};
  for (const line of GUARD_LINES) clips[`Guard_${line[0].toUpperCase() + line.slice(1)}_Loop`] = guardClip(line);
  for (const [name, cfg] of Object.entries(ATTACK_CFG)) clips[name] = makeAttack(name, cfg);
  for (const line of GUARD_LINES) for (const kind of ['Parry', 'Block']) {
    const L = line[0].toUpperCase() + line.slice(1); clips[`${kind}_${L}`] = beatClip(line, kind.toLowerCase());
  }
  clips.Stagger = staggerClip(); clips.Feint = feintClip(); clips.Guard_Open = openedClip(); clips.Spring_Back = springBack(); clips.Kick_Front = kickClip();
  clips.Step_Advance = stepClip(1); clips.Step_Retreat = stepClip(-1);
  for (const line of GUARD_LINES) { const L = line[0].toUpperCase() + line.slice(1); clips[`Hit_${L}`] = hitClip(line); }
  return clips;
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** Build the fencing clips and register them beside the library clips. */
export function makeCuts(scene, clips, clipMeta, restSkeleton = null) {
  const guard = clips.get('Guard_Stand_Loop') || clips.get('Idle_Stand_Loop'); if (!guard) return;
  // Right hand grips the hilt (from the library's sword idle); the off hand relaxes as in the standing idle.
  const gripPose = new Map(), swordIdle = clips.get('Sword_Idle') || guard, idle = clips.get('Idle_Stand_Loop') || clips.get('Cap_idle');
  for (const ta of swordIdle.targetedAnimations || []) if (ta.animation?.targetProperty === 'rotationQuaternion' && /^(index|middle|ring|pinky|thumb|hand)_.*_r$/.test(ta.target?.name || '')) gripPose.set(ta.target.name, ta.animation.evaluate(swordIdle.from).clone());
  if (idle) for (const ta of idle.targetedAnimations || []) if (ta.animation?.targetProperty === 'rotationQuaternion' && /^(index|middle|ring|pinky|thumb|hand)_.*_l$/.test(ta.target?.name || '')) gripPose.set(ta.target.name, ta.animation.evaluate(idle.from).clone());
  const rig = new PoseRig(guard, { restSkeleton, gripPose });
  const all = buildAll(rig);
  const put = (name, clip, meta = {}) => {
    const frames = clip.frames.map((sp) => { if (sp && sp.Q && sp.hip) return sp; const f = rig.reset(); apply(rig, f, sp); return f; });
    const N = frames.length - 1, out = new AnimationGroup(name, scene);
    const track = (b, prop, type, keys) => { const a = new Animation(`${name}_${b}_${prop}`, prop, FPS, type, Animation.ANIMATIONLOOPMODE_CYCLE); a.setKeys(keys); out.addTargetedAnimation(a, rig.nodes.get(b)); };
    rig.bones.forEach((r, j) => { let last = null; track(r.name, 'rotationQuaternion', Animation.ANIMATIONTYPE_QUATERNION, frames.map(({ Q }, i) => { const q = Q[j].clone(); if (last && Quaternion.Dot(last, q) < 0) q.scaleInPlace(-1); last = q; return { frame: i, value: q }; })); });
    track('pelvis', 'position', Animation.ANIMATIONTYPE_VECTOR3, frames.map(({ hip }, i) => ({ frame: i, value: hip.clone() })));
    out.normalize(0, N); clips.set(name, out);
    clipMeta.set(name, { from: 0, to: N, frames: N, fps: FPS, duration: N / FPS, targets: out.targetedAnimations.length, source: 'cut', ...meta, ...(clip.meta || {}) });
  };
  for (const [name, clip] of Object.entries(all)) put(name, clip);
  // compatibility names used by older code/tests
  const mid = clips.get('Guard_Mid_Loop');
  if (mid) { clips.set('Guard_Stand_Loop', mid); clipMeta.set('Guard_Stand_Loop', { ...clipMeta.get('Guard_Mid_Loop'), aliasOf: 'Guard_Mid_Loop' }); clips.set('Block_Stand_Loop', mid); clipMeta.set('Block_Stand_Loop', { ...clipMeta.get('Guard_Mid_Loop'), aliasOf: 'Guard_Mid_Loop' }); }
  clips.set('Cut_Down', clips.get('Cut_High')); clipMeta.set('Cut_Down', { ...clipMeta.get('Cut_High'), aliasOf: 'Cut_High' });
  clips.set('Take_Blow', clips.get('Hit_Mid')); clipMeta.set('Take_Blow', { ...clipMeta.get('Hit_Mid'), aliasOf: 'Hit_Mid' });
  return rig;
}
