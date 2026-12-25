// The ways aloft. Where each hull's shrouds and ratlines run, measured from the
// scanned rigging, what has to be added to them so that a man can climb all the
// way, and where his body goes on every part of the road from deck to yardarm.
import { Quaternion, Vector3 } from '@babylonjs/core';
import { STRIDES, climbPhase, closeRungs, strideFor } from '../sim/topmen.js';

const even = (a, step, b) => { const out = []; for (let y = a; y <= b + 0.01; y += step) out.push(+y.toFixed(3)); return out; };
/** In hull metres. line: [height, half width, aft edge, fore edge]; rungs: ratlines in the scan; made: nothing there, rig it all; off: how far the scan's masts stand from the middle. */
export const NETS = {
  fluyt: { off: 0,
    fore: { low: { line: [[3.3, 1.62, 3.88, 5.06], [5.44, 1.32, 4.36, 5.2], [7.46, 1.02, 4.83, 5.32], [9.6, 0.69, 5.32, 5.46]], rungs: even(3.31, 0.335, 7.4) }, up: { line: [[10.9, 0.67, 5.28, 5.69], [17.15, 0.23, 5.65, 5.84]], rungs: even(10.9, 0.329, 17.15) }, top: [9.72, 0.8, 5.4] },
    main: { low: { line: [[3.25, 1.82, -3.07, -0.93], [5.57, 1.43, -2.67, -1.02], [7.78, 1.14, -2.25, -1.11], [10.14, 0.9, -1.8, -1.22]], rungs: even(3.25, 0.3275, 10.2) }, up: { line: [[11.84, 0.83, -1.78, -1.28], [18.1, 0.17, -1.88, -1.6]], rungs: even(11.84, 0.2841, 18.1) }, top: [10.4, 0.93, -1.5] } },
  galleon: { off: 0.155,
    fore: { low: { line: [[5.1, 2.7, 6.02, 7.25], [6.25, 2.08, 6.33, 7.4], [7.29, 1.665, 6.6, 7.57], [9.38, 1.16, 7.07, 7.82], [11.62, 0.81, 7.46, 7.98]], rungs: even(5.12, 0.499, 11.7) }, up: { line: [[13.27, 0.76, 7.49, 8.02], [20.97, 0.21, 7.95, 8.2]], rungs: even(13.27, 0.4053, 20.98) }, top: [11.8, 1.0, 7.8] },
    main: { low: { line: [[5.3, 2.6, -5.86, -3.7], [6.92, 1.915, -5.43, -3.5], [8.46, 1.6, -5.1, -3.4], [11.56, 1.205, -4.38, -3.19], [14.81, 1.02, -3.62, -2.95]], rungs: [5.3, 5.88, 6.44, 6.97, 7.5, 8.02, 8.54, 9.06, 9.58, 10.1, 10.62, 11.14, 11.66, 12.18, 12.71, 13.23, 13.76, 14.28, 14.8] }, up: { line: [[16.87, 0.97, -3.49, -2.87], [24.58, 0.155, -3.31, -2.95]], rungs: even(16.87, 0.3496, 24.6) }, top: [15.05, 1.15, -3.1] } },
  frigate: { off: 0,
    fore: { low: { line: [[5.46, 3.68, 8.5, 9.75], [6.75, 3.04, 8.63, 9.72], [7.9, 2.49, 8.69, 9.66], [9.05, 1.98, 8.73, 9.6], [10.19, 1.52, 8.73, 9.47], [11.34, 1.15, 8.74, 9.37], [12.62, 0.84, 8.77, 9.33]], rungs: [5.51, 5.99, 6.48, 6.98, 7.51, 8.07, 8.63, 9.18, 9.75, 10.31, 10.88, 11.45, 12.03, 12.62] }, up: { line: [[13.89, 0.78, 8.85, 9.39], [17.81, 0.45, 9.02, 9.39], [21.75, 0.23, 9.28, 9.53]], rungs: [13.89, 14.27, 14.66, 15.08, 15.49, 15.9, 16.31, 16.72, 17.13, 17.55, 17.96, 18.37, 18.78, 19.19, 19.61, 20.05, 20.61, 21.18, 21.75] }, top: [13.0, 0.86, 9.2] },
    // This scan's lower shrouds were lost with its yards; only the deadeyes are left.
    main: { low: { made: 6, line: [[5.86, 3.7, -4.45, -2.4], [9, 2.72, -3.6, -2.05], [12.2, 1.72, -2.8, -1.7], [15.25, 1.0, -2.25, -1.4]], rungs: even(6.1, 0.44, 15.2) }, up: { line: [[16.88, 0.96, -2.2, -1.58], [24.88, 0.2, -1.99, -1.63]], rungs: even(16.88, 0.3636, 24.9) }, top: [15.5, 1.1, -1.7] },
    mizzen: { low: { made: 4, line: [[6.72, 3.19, -11.3, -10.43], [10.4, 1.9, -11.6, -11.0], [13.95, 0.72, -11.9, -11.45]], rungs: even(6.95, 0.44, 13.8) }, top: [14.15, 0.8, -11.6] } },
};
NETS.merchant = { ...NETS.galleon, off: 0.06 };

const across = (line, y) => { let i = 0; while (i < line.length - 2 && line[i + 1][0] < y) i++; const a = line[i], b = line[i + 1], k = (y - a[0]) / (b[0] - a[0]); return [1, 2, 3].map((q) => a[q] + (b[q] - a[q]) * k); };
/** The nets of one hull at one size: every rung a man will use, and the rope that must be added to give him it. */
export function netsFor(name, masts, sy) {
  const N = NETS[name], out = {};
  for (const m of masts) {
    const src = N?.[m]; if (!src) continue; const at = (out[m] = { top: src.top, off: N.off, add: [], nets: {} });
    for (const [k, n] of Object.entries({ low: src.low, up: src.up })) {
      if (!n) continue; const line = n.line.map((p) => [...p]), have = new Set(n.made ? [] : n.rungs), rungs = [...n.rungs], gap = rungs[1] - rungs[0], end = line[line.length - 1][0], first = line[0][0];
      while (rungs[rungs.length - 1] + gap < end) rungs.push(rungs[rungs.length - 1] + gap);
      if (k === 'up') { while (rungs[0] - gap > src.top[0] + 0.25) rungs.unshift(rungs[0] - gap); const foot = src.top[0] + 0.1, w = across(line, first); line.unshift([foot, Math.max(w[0] + 0.02, src.top[1] * 0.92), w[1] - 0.04, w[2] + 0.04]); } // down to the rim of the top
      const all = closeRungs(rungs, sy), net = (at.nets[k] = { line, rungs: all });
      for (const s of [-1, 1]) {
        const P = (y, f) => { const [x, a, b] = across(line, y); return [N.off + s * x, y, a + (b - a) * f]; };
        const strands = n.made || (k === 'up' ? 3 : 0), upto = n.made ? line.length - 1 : 1;
        for (let i = 0; i < strands; i++) for (let j = 0; j < upto; j++) at.add.push([P(line[j][0], i / (strands - 1)), P(line[j + 1][0], i / (strands - 1)), 0.022]);
        for (const y of all) if (!have.has(y)) at.add.push([P(y, 0), P(y, 1), 0.013]);
      }
      net.off = N.off;
    }
  }
  return out;
}

const NET = 0.33, WAIST = 0.98, BELLY = 0.25, ease = (k) => k * k * (3 - 2 * k);
export const SIDESTEP = 0.36; // metres of yard to one stride along the footrope
/** Soles to the middle of the yard he leans on, and how far he stands behind it, metres. */
export const YARDMAN = { up: WAIST, back: BELLY };
const face = (up, fwd) => { const r = Vector3.Cross(up, fwd).normalize(), f = Vector3.Cross(r, up); return Quaternion.RotationQuaternionFromAxis(r, up, f); };
const spot = () => ({ p: new Vector3(), q: new Quaternion(), state: 'idle', phase: null });

/** One ship's rigging as a place to walk about in. Everything it gives is in the ship's own space, so he heaves and rolls with her. */
export class Aloft {
  constructor(rig, nets, H, scale, floorAt) {
    this.rig = rig; this.nets = nets; this.S = (x, y, z) => new Vector3(x * scale.x, (y - 0.3) * scale.y, z * scale.z); this.scale = scale; this.floorAt = floorAt;
    this.yards = rig.sails.map((s, i) => ({ s, i })).filter(({ s }) => s.kind === 'square' && nets[s.m]?.nets.low && s.level < 2 && (s.level || s.of === 1 ? nets[s.m].nets.up : true)).map(({ s, i }) => ({ sail: i, m: s.m, y: s.a[1] + 0.14, half: s.b[0] * scale.x, high: s.level > 0 || s.of === 1 }));
    this.tops = Object.keys(nets).filter((m) => nets[m].top && nets[m].nets.up).sort((a, b) => nets[b].top[0] - nets[a].top[0]);
  }
  standing(m) { return this.rig.gone !== m; }
  /** A place in the top: 0 and 2 to larboard, 1 to starboard. */
  perch(m, n) { const { top, off } = this.nets[m], s = n % 2 ? 1 : -1; return this.S(off + s * top[1] * (n > 1 ? 0.3 : 0.56), top[0], top[2] + (n > 1 ? -0.55 : -0.12) * top[1]); }
  /** On a net with his soles so high, in hull metres. */
  onNet(net, side, y, lane, size, out, stride) {
    const P = (h) => { const [x, a, b] = across(net.line, h); return this.S(net.off + side * x, h, (a + b) / 2 + lane * (b - a) * 0.3); }, p = P(y), t = P(y + 0.4).subtract(P(y - 0.1)), rise = t.length() / 0.5; t.normalize();
    const n = new Vector3(-side, 0, 0); n.subtractInPlace(t.scale(Vector3.Dot(n, t))).normalize();
    p.subtractToRef(n.scale(NET * size), out.p); out.q.copyFrom(face(t, n)); out.state = `climb${stride}`; out.phase = climbPhase(net.rungs, y, STRIDES[stride], size, rise); return out;
  }
  /** Leaning over a yard, `along` metres out from the mast, wherever it is braced to. */
  onYard(yard, side, along, size, out) {
    const { x: sx, z: sz } = this.scale, b = this.rig.brace, ca = Math.cos(b), sa = Math.sin(b), q = side * along / sx, u = this.rig.sails[yard.sail].u;
    const p = this.S(q * ca + 0.34 * sa, yard.y, u + 0.34 * ca - q * sa), ax = ca * sx, az = -sa * sz, L = Math.hypot(ax, az), fx = -az / L, fz = ax / L;
    out.p.set(p.x - fx * BELLY * size, p.y - WAIST * size, p.z - fz * BELLY * size); Quaternion.RotationYawPitchRollToRef(Math.atan2(fx, fz), 0, 0, out.q); return out;
  }
  /** Where on deck to go up from. */
  foot(m, side) {
    const net = this.nets[m].nets.low, [x, a, b] = across(net.line, net.line[0][0]), p = this.S(net.off + side * x, net.line[0][0], (a + b) / 2);
    for (let q = Math.abs(p.x) - 0.35; q > 0.3; q -= 0.15) { const y = this.floorAt(side * q, p.z); if (y > 0 && y < p.y && Math.abs(y - this.floorAt(side * Math.max(0.2, q - 0.35), p.z)) < 0.3) return { x: side * q, y, z: p.z }; }
    return null;
  }
  /** The road from where he stands to his berth: legs for sim/topmen.js, each knowing where it puts him. */
  road(from, yard, side, along, size, lane = 0) {
    const M = this.nets[yard.m], net = yard.high ? M.nets.up : M.nets.low, sy = this.scale.y, y0 = net.rungs.find((y) => (y - 0.3) * sy > from.y + 0.35) ?? net.rungs[0], y1 = Math.max(y0 + 0.2, Math.min(yard.y - WAIST * size / sy + 0.05, net.rungs[net.rungs.length - 1] - 0.4));
    const gap = (net.rungs[net.rungs.length - 1] - net.rungs[0]) / (net.rungs.length - 1), slope = (() => { const a = across(net.line, y0), b = across(net.line, y1); return Vector3.Distance(this.S(a[0], y0, (a[1] + a[2]) / 2), this.S(b[0], y1, (b[1] + b[2]) / 2)) / (y1 - y0); })(), stride = strideFor(gap * slope, size);
    const A = spot(), B = spot(), start = new Vector3(from.x, from.y, from.z), stand = Quaternion.RotationYawPitchRoll(from.yaw || 0, 0, 0), foot = this.onNet(net, side, y0, lane, size, spot(), stride), near = Math.min(along, across(net.line, y1)[0] * this.scale.x + 0.35);
    const blend = (k, rise, out) => { const up = ease(Math.min(1, k * rise)), over = ease(k); out.p.set(A.p.x + (B.p.x - A.p.x) * over, A.p.y + (B.p.y - A.p.y) * up, A.p.z + (B.p.z - A.p.z) * over); Quaternion.SlerpToRef(A.q, B.q, over, out.q); return out; };
    const legs = [
      { kind: 'mount', len: Math.max(0.5, Vector3.Distance(start, foot.p)), at: (s, out) => { const k = s / legs[0].len; A.p.copyFrom(start); A.q.copyFrom(stand); B.p.copyFrom(foot.p); B.q.copyFrom(foot.q); blend(k, 1.35, out); out.state = `climb${stride}`; out.phase = (foot.phase + (k - 1) * Math.max(1, Math.round(legs[0].len / STRIDES[stride].rise)) + 9) % 1; } },
      { kind: 'climb', len: (y1 - y0) * slope, at: (s, out) => this.onNet(net, side, y0 + s / slope, lane, size, out, stride) },
      { kind: 'step', len: 1.1, at: (s, out) => { this.onNet(net, side, y1, lane, size, A, stride); this.onYard(yard, side, near, size, B); const k = s / legs[2].len; blend(k, 1, out); out.state = k < 0.35 ? `climb${stride}` : 'yardShift'; out.phase = k < 0.35 ? A.phase : 0; } },
      { kind: 'shift', len: Math.max(0.05, along - near), at: (s, out) => { this.onYard(yard, side, near + s, size, out); out.state = 'yardShift'; const u = side * s / (SIDESTEP * size); out.phase = u - Math.floor(u); } },
    ];
    return legs;
  }
}
/** The rope under each yard that they stand on, slung to a man's height, for the live rig to brace round with it. */
export function footropes(sail, scale) {
  const [hw, y] = [sail.b[0], sail.a[1] + 0.14], low = y - (WAIST + 0.02) / scale.y, z = 0.34 - (BELLY - 0.07) / scale.z, out = [];
  for (const s of [-1, 1]) for (const [a, b] of [[[hw * 1.06, y], [hw * 0.93, low]], [[hw * 0.93, low], [hw * 0.18, low]], [[hw * 0.18, low], [hw * 0.06, y - 0.1]], [[hw * 0.48, y], [hw * 0.48, low]]]) out.push([[s * a[0], a[1], a[1] === y ? 0.34 : z], [s * b[0], b[1], b[1] === low ? z : 0.34]]);
  return out;
}
