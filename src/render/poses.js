// Working poses the motion library has no clip for: rowing, paddling and sitting
// with a rod. Each starts from the seated clip; the back is bent and the arms are
// solved to where the hands have to be, frame by frame.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core';
import { STRIDES, tread } from '../sim/topmen.js';

const TAU = Math.PI * 2, mix = (a, b, k) => a + (b - a) * k, ease = (k) => k * k * (3 - 2 * k);
/** Where the hands are and how far the back leans at phase u. Hands are [out, up, forward] in metres from the hips; out is away from the body on that hand's own side. */
export const STROKES = {
  row(u) { // drive for two fifths of the stroke, then swing forward with the blades clear
    const drive = u < 0.4, k = ease(drive ? u / 0.4 : (u - 0.4) / 0.6), out = drive ? k : 1 - k, high = Math.sin((drive ? u / 0.4 : (u - 0.4) / 0.6) * Math.PI), h = [mix(0.2, 0.26, out), 0.4 + (drive ? 0.05 : -0.05) * high, mix(0.66, 0.24, out)];
    return { lean: mix(0.42, -0.26, out), l: h, r: h };
  },
  paddle(u) { // top hand crosses the chest, lower hand draws back past the hip
    const drive = u < 0.5, k = ease(drive ? u * 2 : u * 2 - 1), back = drive ? k : 1 - k, lift = drive ? 0 : Math.sin((u * 2 - 1) * Math.PI) * 0.14;
    return { lean: mix(0.34, 0.06, back), l: [-0.16, mix(0.62, 0.52, back) + lift, mix(0.5, 0.34, back)], r: [0.5, 0.2 + lift, mix(0.52, 0.06, back)] };
  },
  angle(u) { const b = Math.sin(u * TAU), n = Math.max(0, Math.sin(u * TAU * 2 - 1)) ** 6; return { lean: 0.16 + b * 0.015, l: [0.1, 0.12, 0.36], r: [0.1, 0.2 + n * 0.07 + b * 0.008, 0.4] }; },
};
/** Grips of a handcart, from the feet of whoever wheels it: [out, up, forward]. */
export const HANDLE = [0.27, 0.9, 0.4];
const WRIST = [HANDLE[0] * 1.17, HANDLE[1] + 0.075, HANDLE[2] - 0.005]; // palm over the grip, allowing for the townsfolk's shorter arms
const OVERHEAD = [0.2, 1.74, 0.16]; // a sack held up against the rain
/** Arms and back laid over a standing or walking clip; the legs keep their own time. Hands are measured from the ground between the feet. */
export const BEARING = { hoodWalk: { on: 'walk', lean: 0.1, hands: OVERHEAD }, hoodRun: { on: 'run', lean: 0.04, hands: OVERHEAD }, wheel: { on: 'walk', lean: 0.1, hands: WRIST }, workCarry: { on: 'walk', lean: -0.05, hands: [0.23, 1.02, 0.36] }, wheelStand: { on: 'idle', lean: 0.03, hands: WRIST } };
const SECONDS = { row: 2.8, paddle: 2.2, angle: 7 };
const wave = (u, n) => Math.sin(u * TAU * n), swell = (u, a, b, c, d) => ease(Math.max(0, Math.min(1, (u - a) / (b - a)))) * (1 - ease(Math.max(0, Math.min(1, (u - c) / (d - c)))));
/** What people do with their hands while they talk. Each begins and ends as the standing clip has it, so any can follow any. For a hand: `at` as
 * above from the ground, `tip` the way the fingers point, `thumb` the side the forefinger is on, all [out, up, forward]; a hand not named hangs as it was. */
export const GESTURES = {
  talkShow: { secs: 4, at: (u) => ({ k: swell(u, 0.06, 0.26, 0.66, 0.92), lean: 0.02, turn: 0.55 * swell(u, 0.16, 0.34, 0.5, 0.66), nod: 0.05 * wave(u, 3), r: { at: [0.42 + 0.05 * wave(u, 1), 1.24 + 0.03 * wave(u, 2), 0.36], tip: [0.6, 0.12, 0.8], thumb: [0.35, 0.9, 0] } }) },
  talkShrug: { secs: 3.4, at: (u) => { const k = swell(u, 0.08, 0.3, 0.6, 0.9), h = { at: [0.33, 1.1 + 0.04 * k, 0.27], tip: [0.55, 0.15, 0.8], thumb: [0.85, 0.35, -0.5] }; return { k, lean: -0.05, turn: 0.16 * wave(u, 1.5), nod: -0.08, l: h, r: h }; } },
  talkReckon: { secs: 4.4, at: (u) => { const beat = Math.abs(wave(u, 2.5)); return { k: swell(u, 0.06, 0.22, 0.78, 0.94), lean: 0.07, turn: 0, nod: 0.2 * swell(u, 0.1, 0.25, 0.5, 0.62) + 0.03 * wave(u, 5), l: { at: [0.07, 1.06, 0.3], tip: [-0.5, 0.05, 0.85], thumb: [0.8, 0.45, 0.4] }, r: { at: [0.09, 1.13 + 0.07 * beat, 0.31], tip: [-0.75, -0.2, 0.6], thumb: [0, 0.75, 0.65] } }; } },
  talkHip: { secs: 5, at: (u) => ({ k: swell(u, 0.05, 0.2, 0.8, 0.95), lean: -0.02, turn: -0.2 * wave(u, 1), nod: 0.06 * wave(u, 4), l: { at: [0.175, 1.0, -0.01], tip: [-0.35, -0.6, 0.7], thumb: [-0.1, 0.7, 0.65] }, r: { at: [0.27 + 0.06 * wave(u, 2), 1.12 + 0.05 * wave(u, 3), 0.3], tip: [0.05, 0.35, 0.9], thumb: [0.1, 0.9, -0.3] } }) },
  talkMuse: { secs: 5, at: (u) => ({ k: swell(u, 0.08, 0.26, 0.7, 0.92), lean: 0.03, turn: 0.22 * swell(u, 0.2, 0.36, 0.55, 0.7), nod: 0.1, l: { at: [-0.05, 1.1, 0.21], tip: [-0.9, 0, 0.35], thumb: [0, 0.95, 0.2] }, r: { at: [0.05, 1.475, 0.2], tip: [-0.5, 0.84, -0.15], thumb: [0.25, 0.3, -0.9] } }) },
};
const HAND = { // where hands rest: at, tip and thumb as in GESTURES
  back: { at: [0.0, 1.0, -0.17], tip: [-0.75, -0.6, -0.1], thumb: [0.1, -0.2, 0.9] }, clasp: { at: [0.035, 1.03, 0.235], tip: [-0.85, -0.1, 0.45], thumb: [0.1, 0.85, 0.4] },
  hip: { at: [0.18, 1.0, -0.005], tip: [-0.35, -0.6, 0.7], thumb: [-0.1, 0.7, 0.65] }, belt: { at: [0.165, 1.075, 0.125], tip: [-0.3, -0.85, 0.35], thumb: [-0.85, 0.3, 0.2] },
};
const both = (h) => ({ l: h, r: h });
/** How somebody carries himself, over the walking or the standing clip, whose legs and time it keeps. `sway` tips the shoulders from side to side, `k` 1 throughout. */
export const MANNERS = {
  walkBehind: { on: 'walk', at: () => ({ k: 1, lean: -0.03, turn: 0, nod: 0.05, ...both(HAND.back) }) },
  walkClasp: { on: 'walk', at: () => ({ k: 1, lean: 0, turn: 0, nod: 0.04, ...both(HAND.clasp) }) },
  walkSwagger: { on: 'walk', at: (u) => { const arm = (p) => ({ at: [0.36, 0.945, 0.05 + 0.16 * Math.sin(u * TAU + p)], tip: [0.05, -0.9, 0.35], thumb: [-0.5, 0.2, 0.8] }); return { k: 1, lean: -0.07, turn: 0, nod: -0.05, sway: 0.07 * Math.sin(u * TAU), l: arm(Math.PI), r: arm(0) }; } },
  walkStoop: { on: 'walk', at: () => ({ k: 1, lean: 0.34, turn: 0, nod: -0.2, l: { at: [0.05, 1.03, -0.17], tip: [-0.75, -0.5, -0.2], thumb: [0.1, -0.2, 0.9] } }) },
  walkBelt: { on: 'walk', at: (u) => ({ k: 1, lean: -0.03, turn: 0, nod: 0, sway: 0.035 * Math.sin(u * TAU), ...both(HAND.belt) }) },
  walkBrisk: { on: 'walk', at: () => ({ k: 1, lean: 0.12, turn: 0, nod: -0.06 }) },
  standBehind: { on: 'idle', at: (u) => ({ k: 1, lean: -0.03, turn: 0.3 * wave(u, 1), nod: 0.03, ...both(HAND.back) }) },
  standClasp: { on: 'idle', at: (u) => ({ k: 1, lean: 0, turn: 0.35 * wave(u, 1), nod: 0.05 + 0.05 * wave(u, 2), ...both(HAND.clasp) }) },
  standAkimbo: { on: 'idle', at: (u) => ({ k: 1, lean: -0.02, turn: 0.4 * wave(u, 1), nod: 0, ...both(HAND.hip) }) },
  standBelt: { on: 'idle', at: (u) => ({ k: 1, lean: -0.02, turn: -0.35 * wave(u, 1), nod: 0.03, ...both(HAND.belt) }) },
  standLean: { on: 'idle', at: (u) => ({ k: 1, lean: 0.02, turn: 0.3 * wave(u, 1), nod: 0.08, sway: 0.05, l: HAND.hip }) },
};
/** Arms folded, one hand laid on the other arm and one round the elbow. The library's own clip put the hands inside the sleeves. */
export const FOLDED = { armsFolded: { on: 'idle', at: (u) => ({ k: 1, lean: -0.03, turn: 0.3 * wave(u, 1), nod: 0.03,
  r: { at: [-0.01, 1.2, 0.235], tip: [-0.88, 0.12, -0.42], thumb: [0.1, 0.95, 0.2], elbow: [1, -0.75, -0.1] }, l: { at: [0.02, 1.115, 0.25], tip: [-0.88, 0.05, -0.42], thumb: [0, 0.95, 0.25], elbow: [1, -0.75, -0.1] } }) } };

const GRIP = { tip: [-0.35, 0.15, 0.9], thumb: [0.1, 1, 0.1] }, YARD = { tip: [-0.25, -0.35, 0.9], thumb: [-0.95, 0.1, 0.1] };
const climb = (S) => (u) => { // each hand goes with the other foot, up the shrouds while the feet use the ratlines
  const h = S.gather ? S.rise / 2 : 0, foot = (v, up) => { const w = v - Math.floor(v); return [0.13, tread(v, S.rise) + up, 0.33 - (w > 0.6 ? 0.13 * Math.sin((w - 0.6) / 0.4 * Math.PI) : 0)]; };
  const hand = (v) => { const w = v - Math.floor(v); return { at: [0.2, 1.36 + tread(v, S.rise), 0.27 - (w > 0.6 ? 0.07 * Math.sin((w - 0.6) / 0.4 * Math.PI) : 0)], ...GRIP }; };
  return { hips: [0.9, 0.03], tilt: 0.06, lean: 0.06, turn: 0, nod: -0.22, fr: foot(u, h), fl: foot(u - 0.5, 0), l: hand(u), r: hand(u - 0.5) };
};
/** Postures for work aloft, over a body at rest, legs and all: hips [up, forward] and feet are where the balls of them go, from the soles' own ground. Hands are closed. */
export const ALOFT = {
  ...Object.fromEntries(STRIDES.map((S, i) => [`climb${i}`, { frames: 20, at: climb(S) }])),
  yardShift: { frames: 16, at: (u) => { // to his own right as u rises: planted feet and hands stay where they are on the rope and the spar
    const go = (v) => tread(v, 0.36) - 0.11, lift = (v) => { const w = v - Math.floor(v); return w > 0.6 ? 0.07 * Math.sin((w - 0.6) / 0.4 * Math.PI) : 0; };
    return { hips: [0.93, -0.02], tilt: 0.34, lean: 0.42, turn: 0, nod: -0.35, fr: [0.17 + go(u), lift(u), 0.07], fl: [0.17 - go(u - 0.5), lift(u - 0.5), 0.07], l: { at: [0.27 - go(u), 1.08, 0.24], ...YARD }, r: { at: [0.27 + go(u - 0.5), 1.08, 0.24], ...YARD } };
  } },
  yardHaul: { frames: 66, at: (u) => { const k = 0.5 - 0.5 * Math.cos(u * TAU * 2), q = 0.5 - 0.5 * Math.cos(u * TAU * 2 + 0.7), h = (v, o) => ({ at: [0.2 + 0.03 * v, mix(0.66, 1.05, v), mix(0.6, 0.4, v) + o], ...YARD }); return { hips: [0.93, -0.05], tilt: 0.5, lean: mix(0.72, 0.42, k), turn: 0, nod: -0.1, fr: [0.17, 0, 0.05], fl: [0.17, 0, 0.05], l: h(k, 0), r: h(q, 0.02) }; } },
  yardTie: { frames: 80, at: (u) => { const a = u * TAU * 2; return { hips: [0.93, -0.05], tilt: 0.48, lean: 0.5 + 0.05 * Math.sin(u * TAU), turn: 0.12 * Math.sin(u * TAU), nod: 0.05, fr: [0.2, 0, 0.05], fl: [0.13, 0, 0.03], l: { at: [0.3, 1.09, 0.25], ...YARD }, r: { at: [0.12 + 0.05 * Math.sin(a), 0.88 + 0.2 * Math.sin(a), 0.47 + 0.09 * Math.cos(a)], ...YARD } }; } },
  topWatch: { frames: 150, at: (u) => ({ hips: [0.955, 0], tilt: 0, lean: -0.04, turn: 0.55 * wave(u, 1), nod: -0.03, fr: [0.12, 0, 0.12], fl: [0.13, 0, 0.1], l: { at: [0.34, 1.3, 0.16], ...GRIP }, r: { at: [0.03, 1.7, 0.2], tip: [-0.85, 0.25, 0.3], thumb: [0.1, -0.35, -0.9] } }) },
};

const along = (v) => { const a = [v.x, v.y, v.z], i = a.reduce((m, x, k) => (Math.abs(x) > Math.abs(a[m]) ? k : m), 0); return Vector3.FromArray([0, 1, 2].map((k) => (k === i ? Math.sign(a[i]) : 0))); }; // the rig's own axis nearest to a direction
const turnTo = (a, b) => { const x = a.normalizeToNew(), y = b.normalizeToNew(), d = Vector3.Dot(x, y); if (d > 0.99999) return Quaternion.Identity(); if (d < -0.9999) return Quaternion.RotationAxis(Vector3.Up(), Math.PI); const c = Vector3.Cross(x, y), q = new Quaternion(c.x, c.y, c.z, 1 + d); return q.normalize(); };

/** Frames for each stroke as Map(bone → { rotationQuaternion, position }), like the sampled clips. `clips` supplies the seated body and closed fingers. */
export function solveStrokes(sitting, gripping, fps, bodies = {}) {
  const nodes = new Map(); for (const t of sitting.targetedAnimations) { let n = t.target; while (n && n.position && !nodes.has(n.name)) { nodes.set(n.name, n); n = n.parent; } }
  const at = (group, f) => { const m = new Map(); for (const t of group.targetedAnimations) { const p = t.animation.targetProperty; if (p === 'scaling') continue; const e = m.get(t.target.name) || {}, v = t.animation.evaluate(f); e[p] = v.clone ? v.clone() : v; m.set(t.target.name, e); } return m; };
  const seat = at(sitting, sitting.from), closed = gripping ? at(gripping, gripping.from) : new Map(), out = {};
  const base = new Map(); for (const [n, node] of nodes) if (seat.has(n)) base.set(n, { rotationQuaternion: (seat.get(n).rotationQuaternion || node.rotationQuaternion).clone(), ...(/^(root|pelvis)$/i.test(n) && seat.get(n).position ? { position: seat.get(n).position } : {}) });
  for (const [n, e] of closed) if (/_(r|l)$/.test(n) && /thumb|index|middle|ring|pinky/.test(n) && base.has(n)) base.get(n).rotationQuaternion = (closed.get(n.replace(/_l$/, '_r')) || e).rotationQuaternion.clone(); // the sword hand's fist, both sides
  const inside = (n) => seat.has(n);
  const seated = Object.entries(STROKES).map(([name, stroke]) => ({ name, stroke, N: Math.round(SECONDS[name] * fps) })), borne = Object.entries(BEARING).filter(([, b]) => bodies[b.on]).map(([name, b]) => {
    const g = bodies[b.on]; return { name, g, b, N: Math.max(2, Math.round((g.to - g.from) / g.targetedAnimations[0].animation.framePerSecond * fps)) };
  }), whole = (g) => Math.max(2, Math.round((g.to - g.from) / g.targetedAnimations[0].animation.framePerSecond * fps));
  const said = [...Object.entries(GESTURES), ...Object.entries(MANNERS), ...Object.entries(FOLDED)].filter(([, m]) => bodies[m.on || 'idle']).map(([name, say]) => { const g = bodies[say.on || 'idle']; return { name, g, b: say, say, N: say.secs ? Math.round(say.secs * fps) : whole(g) }; });
  const aloft = bodies.idle ? Object.entries(ALOFT).map(([name, say]) => ({ name, g: bodies.idle, b: say, say, N: say.frames, still: true })) : [];
  let axes = null, square = null, level = null;
  for (const { name, stroke, N, g, b, say, still } of [...seated, ...borne, ...said, ...aloft]) {
    const frames = []; level = null;
    for (let i = 0; i <= N; i++) {
      const pose = new Map([...base].map(([k, e]) => [k, { ...e, rotationQuaternion: e.rotationQuaternion.clone() }]));
      if (g) for (const [n, e] of at(g, still ? g.from : g.from + (say?.secs ? (i / fps * g.targetedAnimations[0].animation.framePerSecond) % (g.to - g.from) : (g.to - g.from) * (i / N)))) { const o = pose.get(n); if (!o || ((!say || still) && /thumb|index|middle|ring|pinky/.test(n))) continue; if (e.rotationQuaternion) o.rotationQuaternion = e.rotationQuaternion; if (e.position && /^(root|pelvis)$/i.test(n)) o.position = e.position; }
      const world = (n) => { const node = nodes.get(n), e = pose.get(n), l = Matrix.Compose(Vector3.One(), e?.rotationQuaternion || node.rotationQuaternion, e?.position || node.position); return node.parent && inside(node.parent.name) ? l.multiply(world(node.parent.name)) : l; };
      const pos = (n) => world(n).getTranslation(), rot = (n) => { const q = new Quaternion(); world(n).decompose(undefined, q); return q; };
      const spin = (n, R) => { const p = nodes.get(n).parent, P = p && inside(p.name) ? rot(p.name) : Quaternion.Identity(), W = R.multiply(rot(n)); pose.get(n).rotationQuaternion = Quaternion.Inverse(P).multiply(W).normalize(); };
      // The body's own axes, whichever way up the rig was authored.
      const hips = pos('pelvis'); if (!axes) { const side = pos('thigh_r').subtract(pos('thigh_l')).normalize(), toe = pos('calf_r').subtract(pos('thigh_r')), up = pos('calf_r').subtract(pos('foot_r')).normalize(), fwd = toe.subtract(side.scale(Vector3.Dot(toe, side))).normalize();
      up.subtractInPlace(fwd.scale(Vector3.Dot(up, fwd))).normalize(); axes = { side, up, fwd }; square = { side: along(side), up: along(up), fwd: along(fwd) }; }
      const { side, up, fwd } = b ? square : axes;
      if (b) { // the grips stay where the cart is, whatever the hips do
        const sole = Math.min(Vector3.Dot(pos('ball_l'), up), Vector3.Dot(pos('ball_r'), up)); level = level === null ? sole : Math.min(level, sole);
        hips.copyFrom(pos('root')); hips.addInPlace(up.scale(level - Vector3.Dot(hips, up)));
      }
      const plain = say && !still && new Map([...pose].map(([n, e]) => [n, e.rotationQuaternion.clone()])), told = say?.at(i / N);
      const { lean, l, r } = say ? { lean: told.lean, l: told.l?.at, r: told.r?.at } : b ? { lean: b.lean, l: b.hands, r: b.hands } : stroke(i / N), sense = Vector3.Dot(Vector3.Cross(up, fwd), side) > 0 ? 1 : -1;
      const tip = (n, a) => { const q = Quaternion.RotationAxis(side.scale(sense), a); spin(n, q); };
      if (still) { // the whole body is laid out: hips first, then each foot to its rung or rope
        const flat = { l: rot('foot_l'), r: rot('foot_r') }, P = rot(nodes.get('pelvis').parent.name), now = pos('pelvis'), to = hips.add(up.scale(told.hips[0])).add(fwd.scale(told.hips[1])).subtract(now); to.subtractInPlace(side.scale(Vector3.Dot(to, side)));
        const e = pose.get('pelvis'); e.position = (e.position || nodes.get('pelvis').position).add(to.applyRotationQuaternion(Quaternion.Inverse(P))); tip('pelvis', told.tilt); tip('spine_01', told.tilt * -0.1);
        for (const [s, f, sg] of [['r', told.fr, 1], ['l', told.fl, -1]]) {
          const ball = pos(`ball_${s}`).subtract(pos(`foot_${s}`)).length() * 0.85, A = pos(`thigh_${s}`), a = pos(`calf_${s}`).subtract(A).length(), c = pos(`foot_${s}`).subtract(pos(`calf_${s}`)).length(), T = hips.add(side.scale(sg * f[0])).add(up.scale(f[1] + 0.09)).add(fwd.scale(f[2] - ball)), v = T.subtract(A), d = Math.min(a + c - 0.004, Math.max(0.2, v.length())), dir = v.normalizeToNew();
          const pole = fwd.add(side.scale(sg * 0.3)), perp = pole.subtract(dir.scale(Vector3.Dot(pole, dir))).normalize(), h = (a * a + d * d - c * c) / (2 * d), knee = A.add(dir.scale(h)).add(perp.scale(Math.sqrt(Math.max(0, a * a - h * h))));
          spin(`thigh_${s}`, turnTo(pos(`calf_${s}`).subtract(A), knee.subtract(A))); spin(`calf_${s}`, turnTo(pos(`foot_${s}`).subtract(pos(`calf_${s}`)), A.add(dir.scale(d)).subtract(pos(`calf_${s}`)))); spin(`foot_${s}`, flat[s].multiply(Quaternion.Inverse(rot(`foot_${s}`))));
        }
      }
      tip('spine_01', lean * 0.55); tip('spine_02', lean * 0.45); tip('neck_01', -lean * 0.6);
      if (say) { if (told.sway) { const roll = (n, a) => spin(n, Quaternion.RotationAxis(fwd, a)); roll('spine_01', told.sway); roll('spine_03', told.sway * 0.5); roll('neck_01', -told.sway * 1.3); } const q = Quaternion.RotationAxis(up, told.turn * 0.35 * sense); spin('neck_01', q); spin('Head', Quaternion.RotationAxis(up, told.turn * 0.65 * sense)); tip('Head', told.nod); }
      for (const [s, h, sg] of [['r', r, 1], ['l', l, -1]]) {
        if (!h) continue;
        const A = pos(`upperarm_${s}`), E = pos(`lowerarm_${s}`), W = pos(`hand_${s}`), a = E.subtract(A).length(), b = W.subtract(E).length(), T = hips.add(side.scale(sg * h[0])).add(up.scale(h[1])).add(fwd.scale(h[2])), to = T.subtract(A), d = Math.min(a + b - 0.01, Math.max(0.12, to.length())), dir = to.normalizeToNew();
        const o = told?.[s]?.elbow || [0.55, -1, 0], pole = up.scale(o[1]).add(side.scale(sg * o[0])).add(fwd.scale(o[2])), perp = pole.subtract(dir.scale(Vector3.Dot(pole, dir))).normalize(), c = (a * a + d * d - b * b) / (2 * d), elbow = A.add(dir.scale(c)).add(perp.scale(Math.sqrt(Math.max(0, a * a - c * c))));
        spin(`upperarm_${s}`, turnTo(E.subtract(A), elbow.subtract(A)));
        spin(`lowerarm_${s}`, turnTo(pos(`hand_${s}`).subtract(pos(`lowerarm_${s}`)), A.add(dir.scale(d)).subtract(pos(`lowerarm_${s}`))));
        // Knuckles forward over a handle, or thumb uppermost round a rod.
        if (say) {
          const t = told[s], way = (v) => side.scale(sg * v[0]).add(up.scale(v[1])).add(fwd.scale(v[2])).normalize(), tipw = way(t.tip), th = way(t.thumb), nail = (f) => pos(`${f}_01_${s}`); spin(`hand_${s}`, turnTo(nail('middle').subtract(pos(`hand_${s}`)), tipw));
          const now = nail('middle').subtract(pos(`hand_${s}`)).normalize(), flat = (v) => v.subtract(now.scale(Vector3.Dot(v, now))).normalize(); spin(`hand_${s}`, turnTo(flat(nail('index').subtract(nail('pinky'))), flat(th))); continue;
        }
        const knuckle = (f) => pos(`${f}_01_${s}`), want = name === 'angle' || b ? up : side.scale(-sg);
        spin(`hand_${s}`, turnTo(knuckle('middle').subtract(pos(`hand_${s}`)), fwd.subtract(up.scale(0.25))));
        spin(`hand_${s}`, turnTo(knuckle('index').subtract(knuckle('pinky')), want));
      }
      if (plain) for (const [n, q] of plain) { const e = pose.get(n); Quaternion.SlerpToRef(q, e.rotationQuaternion.clone(), told.k, e.rotationQuaternion); }
      frames.push(pose);
    }
    out[name] = frames;
  }
  return out;
}
