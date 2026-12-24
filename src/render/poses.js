// Working poses the motion library has no clip for: rowing, paddling and sitting
// with a rod. Each starts from the seated clip; the back is bent and the arms are
// solved to where the hands have to be, frame by frame.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core';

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
/** Arms and back laid over a standing or walking clip; the legs keep their own time. Hands are measured from the ground between the feet. */
export const BEARING = { wheel: { on: 'walk', lean: 0.1, hands: WRIST }, workCarry: { on: 'walk', lean: -0.05, hands: [0.23, 1.02, 0.36] }, wheelStand: { on: 'idle', lean: 0.03, hands: WRIST } };
const SECONDS = { row: 2.8, paddle: 2.2, angle: 7 };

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
  });
  let axes = null, square = null, level = null;
  for (const { name, stroke, N, g, b } of [...seated, ...borne]) {
    const frames = []; level = null;
    for (let i = 0; i <= N; i++) {
      const pose = new Map([...base].map(([k, e]) => [k, { ...e, rotationQuaternion: e.rotationQuaternion.clone() }]));
      if (g) for (const [n, e] of at(g, g.from + (g.to - g.from) * (i / N))) { const o = pose.get(n); if (!o || /thumb|index|middle|ring|pinky/.test(n)) continue; if (e.rotationQuaternion) o.rotationQuaternion = e.rotationQuaternion; if (e.position && /^(root|pelvis)$/i.test(n)) o.position = e.position; }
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
      const { lean, l, r } = b ? { lean: b.lean, l: b.hands, r: b.hands } : stroke(i / N), sense = Vector3.Dot(Vector3.Cross(up, fwd), side) > 0 ? 1 : -1;
      const tip = (n, a) => { const q = Quaternion.RotationAxis(side.scale(sense), a); spin(n, q); };
      tip('spine_01', lean * 0.55); tip('spine_02', lean * 0.45); tip('neck_01', -lean * 0.6);
      for (const [s, h, sg] of [['r', r, 1], ['l', l, -1]]) {
        const A = pos(`upperarm_${s}`), E = pos(`lowerarm_${s}`), W = pos(`hand_${s}`), a = E.subtract(A).length(), b = W.subtract(E).length(), T = hips.add(side.scale(sg * h[0])).add(up.scale(h[1])).add(fwd.scale(h[2])), to = T.subtract(A), d = Math.min(a + b - 0.01, Math.max(0.12, to.length())), dir = to.normalizeToNew();
        const pole = up.scale(-1).add(side.scale(sg * 0.55)), perp = pole.subtract(dir.scale(Vector3.Dot(pole, dir))).normalize(), c = (a * a + d * d - b * b) / (2 * d), elbow = A.add(dir.scale(c)).add(perp.scale(Math.sqrt(Math.max(0, a * a - c * c))));
        spin(`upperarm_${s}`, turnTo(E.subtract(A), elbow.subtract(A)));
        spin(`lowerarm_${s}`, turnTo(pos(`hand_${s}`).subtract(pos(`lowerarm_${s}`)), A.add(dir.scale(d)).subtract(pos(`lowerarm_${s}`))));
        // Knuckles forward over a handle, or thumb uppermost round a rod.
        const knuckle = (f) => pos(`${f}_01_${s}`), want = name === 'angle' || b ? up : side.scale(-sg);
        spin(`hand_${s}`, turnTo(knuckle('middle').subtract(pos(`hand_${s}`)), fwd.subtract(up.scale(0.25))));
        spin(`hand_${s}`, turnTo(knuckle('index').subtract(knuckle('pinky')), want));
      }
      frames.push(pose);
    }
    out[name] = frames;
  }
  return out;
}
