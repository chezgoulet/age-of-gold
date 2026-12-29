// Procedural human gait on the shared rig: distance-locked foot plants, hips and shoulders
// counter-rotating, arm swing and speed-dependent lean; exported parameters are the single
// source for both the baked loop and the runtime stride/footfall metadata.
import { Animation, AnimationGroup, Quaternion, Vector3 } from '@babylonjs/core';
import { PoseRig, ease, mix, skeletonFromGlb } from './rig.js';

const PI = Math.PI, TAU = PI * 2;
const UP = new Vector3(0, 1, 0), LEFT = new Vector3(1, 0, 0), FWD = new Vector3(0, 0, 1);
const BALL_Y = 0.017;

/**
 * Natural ground speed, cadence (steps/s), duty (stance share of one foot's cycle),
 * step geometry, bob, lean, swing, and stance heights. Angles are radians.
 */
export const GAITS = {
  walk: {
    speed: 1.8, cadence: 2.5, duty: 0.58, frames: 24,
    zFront: 0.32, stanceWidth: 0.085, toeOut: 0.07,
    hipY: 0.83, bob: 0.020, sway: 0.020, pelvisYaw: 0.11, pelvisRoll: 0.045, lean: 0.06,
    chestYaw: 1.35, chestSide: 0.02, armSwing: 0.42, armBias: 0.0, armOut: 0.07, elbow: 0.38,
    lift: 0.12, liftPeak: 0.45, pitchOff: 1.10, pitchLand: 0.02, pitchSwing: -0.10,
    swingKick: 0.06, pelvisBounce: 1, headBob: 0.01, shoulderSwing: 0.045,
  },
  run: {
    speed: 5.2, cadence: 3.0, duty: 0.22, frames: 20,
    zFront: 0.32, stanceWidth: 0.075, toeOut: 0.05,
    hipY: 0.82, bob: 0.038, sway: 0.012, pelvisYaw: 0.17, pelvisRoll: 0.05, lean: 0.14,
    chestYaw: 1.75, chestSide: 0.02, armSwing: 0.62, armBias: -0.14, armOut: 0.09, elbow: 1.42,
    lift: 0.38, liftPeak: 0.42, pitchOff: 1.08, pitchLand: 0.08, pitchSwing: -0.16,
    swingKick: 0.07, pelvisBounce: -1, headBob: 0.03, shoulderSwing: 0.08,
  },
  sprint: {
    speed: 8.58, cadence: 4.0, duty: 0.16, frames: 15,
    zFront: 0.32, stanceWidth: 0.065, toeOut: 0.035,
    hipY: 0.80, bob: 0.042, sway: 0.008, pelvisYaw: 0.21, pelvisRoll: 0.05, lean: 0.23,
    chestYaw: 1.9, chestSide: 0.015, armSwing: 0.78, armBias: -0.16, armOut: 0.11, elbow: 1.55,
    lift: 0.38, liftPeak: 0.38, pitchOff: 1.10, pitchLand: 0.07, pitchSwing: -0.16,
    swingKick: 0.08, pelvisBounce: -1, headBob: 0.035, shoulderSwing: 0.11,
  },
};

export const GAIT_CLIP_NAMES = ['Pro_Walk', 'Pro_Run', 'Pro_Sprint'];

/** Phase at which each foot lands (0..1 within the loop) and its Stance swing boundaries. */
export const footfallPhases = (g) => ({ down: [0, 0.5], duty: g.duty, left: 0, right: 0.5 });

function hermite(z0, z1, m0, m1, u) {
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * z0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * z1 + (u3 - u2) * m1;
}

/** One foot's ball target at local phase p (0 = contact forward, duty = toe-off), in rig root space. */
export function footTarget(g, side, p, ballY = BALL_Y) {
  const s = side === 'l' ? 1 : -1, yaw = s * g.toeOut, x = s * g.stanceWidth;
  const T = g.frames / 30, zBack = g.zFront - g.speed * g.duty * T; // cycle seconds (two steps)
  p = ((p % 1) + 1) % 1;
  if (p < g.duty) {
    const u = p / g.duty, z = mix(g.zFront, zBack, u);
    // heel rises through late stance; ball stays on its ground contact line
    const rise = ease((u - 0.55) / 0.45);
    const pitch = mix(g.pitchLand, g.pitchOff, rise);
    return { ball: new Vector3(x, ballY, z), yaw, pitch, planted: true, stanceU: u };
  }
  const u = (p - g.duty) / (1 - g.duty);
  // Keep the end velocity toward the ground, but cap it: an unclamped Hermite throws the
  // swing foot far past both stance marks at a run, splitting the legs (and the coat) wide.
  // The cubic's overshoot beyond either end is 0.0962 * |slope|, so cap it to swingKick.
  const rawSlope = -g.speed * T * (1 - g.duty), slope = Math.max(rawSlope, -(g.swingKick ?? 0.07) / 0.096225);
  const z = hermite(zBack, g.zFront, slope, slope, u);
  const arc = Math.pow(Math.sin(PI * Math.pow(u, Math.log(0.5) / Math.log(g.liftPeak))), 1.25);
  const y = ballY + g.lift * arc;
  const land = ease(u / 0.35), push = 1 - ease((u - 0.55) / 0.45);
  const pitch = u < 0.45 ? mix(g.pitchOff, g.pitchSwing, ease(u / 0.45)) : mix(g.pitchSwing, g.pitchLand, ease((u - 0.45) / 0.55));
  return { ball: new Vector3(x, y, z), yaw, pitch, planted: false, swingU: u };
}

/** Pose the rig into the gait at cycle phase phi (0..1). Returns per-leg IK error for verification. */
export function poseGait(rig, f, name, phi, { offset = 0 } = {}) {
  const g = GAITS[name], p = ((phi % 1) + 1) % 1;
  const c1 = Math.cos(TAU * p), s1 = Math.sin(TAU * p);
  // pelvis: bob twice a stride, shift over the stance leg, drop the swing hip, rotate into the step
  const yoff = g.pelvisBounce * g.bob * Math.cos(2 * TAU * (p - g.duty / 2));
  const sway = g.sway * Math.cos(TAU * (p - g.duty / 2));
  const yawP = -g.pelvisYaw * Math.cos(TAU * (p - 0.02));
  const rollP = g.pelvisRoll * Math.cos(TAU * (p - g.duty / 2));
  const pos = new Vector3(sway, g.hipY + yoff, -0.05);
  rig.setPelvis(f, pos, { yaw: yawP, lean: g.lean * 0.28, side: rollP });
  // chest counter-rotates against the pelvis, leans with speed, head stays level
  const yawC = -yawP * g.chestYaw;
  rig.setSpine(f, { yaw: yawC, lean: g.lean * 0.72, side: -rollP * 0.35, headYaw: 0, headPitch: g.lean * 0.55, headRoll: -rollP * 0.5 });
  // legs
  const tL = footTarget(g, 'l', p, rig.groundBallY), tR = footTarget(g, 'r', p + 0.5, rig.groundBallY);
  const eL = rig.setLeg(f, 'l', tL.ball, { yaw: tL.yaw, pitch: tL.pitch, kneeOut: 0.07 });
  const eR = rig.setLeg(f, 'r', tR.ball, { yaw: tR.yaw, pitch: tR.pitch, kneeOut: -0.07 });
  // arms: swing opposite the legs; elbows bend with speed; relaxed hands
  const swingL = g.armBias - g.armSwing * Math.cos(TAU * (p - 0.03));
  const swingR = g.armBias + g.armSwing * Math.cos(TAU * (p - 0.03));
  armSwing(rig, f, 'l', swingL, g, 1);
  armSwing(rig, f, 'r', swingR, g, -1);
  return { eL, eR, tL, tR };
}
function armSwing(rig, f, side, swing, g, sideSign) {
  const S = rig.solve(f.Q, f.hip).P[rig.I(`upperarm_${side}`)].clone();
  // upper arm hangs down and swings forward/back; elbow bends forward by g.elbow
  const upDir = new Vector3(sideSign * g.armOut, -Math.cos(swing), Math.sin(swing)).normalize();
  const axis = new Vector3(1, 0, 0);
  const foreDir = upDir.clone().applyRotationQuaternion(Quaternion.RotationAxis(axis, -g.elbow));
  foreDir.addInPlace(new Vector3(-sideSign * 0.16, 0.02 * Math.cos(swing), 0)); foreDir.normalize();
  const wrist = S.add(upDir.scale(rig.len.upperarm)).add(foreDir.scale(rig.len.forearm));
  const pole = new Vector3(sideSign * 0.38, -0.22, -0.9 / Math.max(0.45, 1 + g.elbow * 0.2)).normalize();
  return rig.setArm(f, side, wrist, { pole });
}

/** Bake a looping gait AnimationGroup onto the master UAL skeleton. */
export function makeGaitClip(scene, name, rig, gaitName, nodes) {
  const g = GAITS[gaitName], N = g.frames, frames = [];
  let worst = 0;
  for (let i = 0; i <= N; i++) {
    const f = rig.reset(); const r = poseGait(rig, f, gaitName, i / N); worst = Math.max(worst, r.eL, r.eR); frames.push(f);
  }
  const out = new AnimationGroup(name, scene), fps = 30;
  const track = (b, prop, type, keys) => { const a = new Animation(`${name}_${b}_${prop}`, prop, fps, type, Animation.ANIMATIONLOOPMODE_CYCLE); a.setKeys(keys); out.addTargetedAnimation(a, nodes.get(b)); };
  rig.bones.forEach((r, j) => { let last = null; track(r.name, 'rotationQuaternion', Animation.ANIMATIONTYPE_QUATERNION, frames.map(({ Q }, i) => { const q = Q[j].clone(); if (last && Quaternion.Dot(last, q) < 0) q.scaleInPlace(-1); last = q; return { frame: i, value: q }; })); });
  track('pelvis', 'position', Animation.ANIMATIONTYPE_VECTOR3, frames.map(({ hip }, i) => ({ frame: i, value: hip.clone() })));
  out.normalize(0, N);
  return { clip: out, worst, frames };
}


/** Build the three procedural gaits on the master skeleton and register them beside the library clips. */
export async function makeGaits(scene, clips, clipMeta, captured, restSkeleton = null) {
  const base = clips.get('Guard_Stand_Loop') || clips.get('Idle_Stand_Loop'); if (!base) return;
  const idle = clips.get('Idle_Stand_Loop') || clips.get('Cap_idle'); const gripPose = new Map();
  if (idle) for (const ta of idle.targetedAnimations) if (ta.animation?.targetProperty === 'rotationQuaternion' && /^(index|middle|ring|pinky|thumb|hand)_/.test(ta.target?.name || '')) gripPose.set(ta.target.name, ta.animation.evaluate(idle.from).clone());
  const rig = new PoseRig(base, { restSkeleton, gripPose });
  for (const [state, name] of [['walk', 'Pro_Walk'], ['run', 'Pro_Run'], ['sprint', 'Pro_Sprint']]) {
    const { clip, worst } = makeGaitClip(scene, name, rig, state, rig.nodes);
    const g = GAITS[state], frames = g.frames, fps = 30;
    clips.set(name, clip);
    clipMeta.set(name, { from: 0, to: frames, frames, fps, duration: frames / fps, targets: clip.targetedAnimations.length, source: 'gait', ground: g.speed, footError: worst });
    captured.set(name, { speed: g.speed, down: [0, 0.5], duty: g.duty, fps });
  }
}
