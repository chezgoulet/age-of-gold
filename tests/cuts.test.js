import { describe, expect, it, afterAll } from 'vitest';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CUTS, CUT_CLIP_NAMES, GUARD_LINES, STEP, soften, spec, twist, apply, blade } from '../src/render/cuts.js';
import { STAND } from '../src/render/footwork.js';
import { buildCutLibrary } from './lib/fence.js';

describe('sword cuts', () => {
  it('lets a small turn be and holds a great one', () => { expect(soften(0.1, 0.62)).toBeCloseTo(0.1, 2); expect(soften(3, 0.62)).toBeLessThan(0.63); expect(soften(-3, 1.2)).toBeGreaterThan(-1.21); });
  it('reads a turn about the upright, whatever the lean', () => { const up = new Vector3(0, 1, 0); expect(twist(Quaternion.RotationAxis(up, 0.7), up)).toBeCloseTo(0.7, 5); expect(twist(Quaternion.RotationAxis(up, 5), up)).toBeCloseTo(5 - 2 * Math.PI, 5); });
});

describe('the fencing library on the captain\'s rig', () => {
  const lib = buildCutLibrary(); afterAll(() => { try { lib.scene.dispose(); lib.engine.dispose(); } catch { /* ignore */ } });
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const segDist = (A, C) => {
    const u = A.b.subtract(A.a), v = C.b.subtract(C.a), w = A.a.subtract(C.a);
    const a = Vector3.Dot(u, u), b = Vector3.Dot(u, v), c = Vector3.Dot(v, v), dd = Vector3.Dot(u, w), e = Vector3.Dot(v, w), D = a * c - b * b;
    let s = D > 1e-9 ? (b * e - c * dd) / D : 0, t = D > 1e-9 ? (a * e - b * dd) / D : 0;
    s = Math.max(0, Math.min(1, s)); t = Math.max(0, Math.min(1, (b * s + e) / c)); s = Math.max(0, Math.min(1, (b * t - dd) / a));
    return Vector3.Distance(A.a.add(u.scale(s)), C.a.add(v.scale(t)));
  };
  const pose = (name, frame) => { const f = lib.rig.reset(); const err = apply(lib.rig, f, lib.all[name].frames[frame]); expect(Math.max(...Object.values(err))).toBeLessThan(0.01); return f; };
  const rotY = (p, yaw) => new Vector3(p.x * Math.cos(yaw) + p.z * Math.sin(yaw), p.y, -p.x * Math.sin(yaw) + p.z * Math.cos(yaw));
  const worldBlade = (name, frame, yaw, z) => { const bs = blade(lib.rig, pose(name, frame)); return { a: rotY(bs.a, yaw).add(new Vector3(0, 0, z)), b: rotY(bs.b, yaw).add(new Vector3(0, 0, z)) }; };
  // The game's duel face-off: player at z=0 facing +z, enemy at z=STAND facing back.
  const vsPlayer = (name, frame) => worldBlade(name, frame, Math.PI, STAND);
  const close = (a, b, eps = 1e-8) => {
    if (typeof a === 'number' || typeof b === 'number') { expect(a, `${a} vs ${b}`).toBeCloseTo(b, 8); return; }
    if (Array.isArray(a)) { expect(a.length).toBe(b.length); a.forEach((v, i) => close(v, b[i], eps)); return; }
    if (a && b && typeof a === 'object') { expect(Object.keys(a)).toEqual(Object.keys(b)); for (const k of Object.keys(a)) close(a[k], b[k], eps); return; }
    expect(a).toBe(b);
  };

  it('builds a guard line, attack, parry, block, hit and footwork clip for every need', () => {
    for (const name of CUT_CLIP_NAMES) { expect(lib.clips.has(name), name).toBe(true); expect(lib.clipMeta.get(name), name).toBeTruthy(); }
    for (const line of GUARD_LINES) {
      const name = `Guard_${cap(line)}_Loop`, meta = lib.clipMeta.get(name);
      expect(meta.guardLine, name).toBe(line); expect(meta.loop, name).toBe(true);
      const s0 = lib.all[name].frames[0], s1 = lib.all[name].frames.at(-1), g = spec(line);
      for (const k of ['x', 'z']) { expect(s0.feet.l[k]).toBeCloseTo(s1.feet.l[k], 9); expect(s0.feet.r[k]).toBeCloseTo(s1.feet.r[k], 9); }
      expect(g.sword.wrist[1]).toBeGreaterThan(0.8);
      // the loop breathes rather than freezing on one shared pose
      expect(Math.abs(s0.sword.wrist[1] - lib.all[name].frames[6].sword.wrist[1])).toBeGreaterThan(0.005);
      expect(Math.abs(s0.pelvis.pos[1] - lib.all[name].frames[6].pelvis.pos[1])).toBeGreaterThan(0.002);
    }
    expect(spec('low').sword.wrist[1]).toBeLessThan(spec('high').sword.wrist[1] - 0.2);
    expect(spec('left').sword.wrist[0]).toBeGreaterThan(spec('right').sword.wrist[0]);
    for (const [name, cfg] of Object.entries(CUTS)) {
      const meta = lib.clipMeta.get(name);
      expect(meta.line, name).toBe(cfg.line);
      expect(meta.source, name).toBe('cut');
      expect(meta.strike, name).toBeGreaterThan(0);
      expect(meta.strike, name).toBeCloseTo(meta.contactFrame / meta.fps, 9);
      expect(meta.strike, name).toBeLessThan(meta.duration);
    }
    for (const name of ['Cut_Right', 'Cut_Left', 'Cut_High', 'Cut_Low', 'Thrust_Mid', 'Cut_Great']) {
      const c = lib.all[name], N = c.frames.length - 1, s = c.meta.contactFrame;
      expect(c.meta.strike).toBeCloseTo(s / 30, 9);
      // starts and ends in the guard; the body drives forward into the blow and the lead foot steps out
      close(c.frames[0], spec('mid')); close(c.frames[N], spec('mid'));
      expect(c.frames[s].pelvis.pos[2]).toBeGreaterThan(c.frames[0].pelvis.pos[2] + 0.15);
      expect(c.frames[s].feet.r.z).toBeGreaterThan(c.frames[0].feet.r.z + 0.15);
      expect(c.frames[s].feet.l.lift || 0).toBe(0);
    }
    for (const line of GUARD_LINES) for (const kind of ['Parry', 'Block']) {
      const name = `${kind}_${cap(line)}`, c = lib.all[name];
      expect(c.meta.contactFrame, name).toBe(0);
      close(c.frames.at(-1), spec(line));
    }
  });

  it('meets the incoming blade at the recorded contact frame on the matching line, and only that line', () => {
    for (const [name, cfg] of Object.entries(CUTS)) {
      const s = lib.all[name].meta.contactFrame, attack = worldBlade(name, s, 0, 0), line = cfg.line;
      const dists = Object.fromEntries(GUARD_LINES.map((gl) => [gl, segDist(attack, vsPlayer(`Guard_${cap(gl)}_Loop`, 0))]));
      expect(dists[line], `${name} vs Guard_${cap(line)}`).toBeLessThan(0.12);
      for (const other of GUARD_LINES) if (other !== line) expect(dists[other], `${name} vs Guard_${cap(other)}`).toBeGreaterThan(dists[line] + 0.05);
      for (const kind of ['Block', 'Parry']) expect(segDist(attack, vsPlayer(`${kind}_${cap(line)}`, 0)), `${name} vs ${kind}_${cap(line)}`).toBeLessThan(0.12);
    }
  });

  it('keeps planted feet still in the world through a measured step and lifts the kicked leg to reach', () => {
    for (const name of ['Step_Advance', 'Step_Retreat']) {
      const c = lib.all[name], N = c.frames.length - 1, D = c.meta.rootMotion.D;
      expect(Math.abs(D)).toBe(STEP.D); expect(N).toBe(STEP.N); expect(c.meta.rootMotion.T).toBeCloseTo(STEP.T, 9);
      for (const side of ['l', 'r']) {
        const world = c.frames.map((sp, i) => { const u = i / N, rs = D * (u * u * (3 - 2 * u)); return { z: sp.feet[side].z + rs, lift: sp.feet[side].lift || 0, x: sp.feet[side].x }; });
        const planted = world.filter((w) => w.lift < 1e-9);
        expect(planted.length).toBeGreaterThan(N * 0.45);
        // planted poses fall into two world-fixed stations, the start and the end of the step
        const z0 = c.frames[0].feet[side].z, z1 = z0 + D;
        expect(Math.min(...planted.map((w) => w.z))).toBeCloseTo(Math.min(z0, z1), 2);
        expect(Math.max(...planted.map((w) => w.z))).toBeCloseTo(Math.max(z0, z1), 2);
        for (const p of planted) expect(Math.min(Math.abs(p.z - z0), Math.abs(p.z - z1))).toBeLessThan(0.02);
        expect(world.some((w) => w.lift > 0.03), `${name} ${side} swing`).toBe(true);
        expect(new Set(world.map((w) => w.x.toFixed(4))).size).toBe(1);
      }
    }
    const kick = lib.all.Kick_Front, base = kick.frames[0].feet.r, s = kick.meta.contactFrame;
    expect(kick.meta.strike).toBeCloseTo(8 / 30, 9);
    expect(kick.frames[s].feet.r.lift).toBeGreaterThan(0.3);
    expect(kick.frames[s].feet.r.z).toBeGreaterThan(base.z + 0.5);
    expect(kick.frames.at(-1).feet.r.lift).toBe(0);
    expect(kick.frames.at(-1).feet.r.z).toBeCloseTo(base.z, 9);
  });
});
