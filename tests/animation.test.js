import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Quaternion, Vector3 } from '@babylonjs/core';
import { readSkeleton } from '../src/render/skeleton.js';
import { ARM_CLEAR, captured } from '../src/render/motion.js';
import { WRIST_LIMITS, wristAngles } from '../src/render/cuts.js';
import { STRIDE } from '../src/render/people.js';
import { DUEL_VIEW, DUEL_LOOK } from '../src/render/shipsPhoto.js';
import { buildAnimationLibrary, buildBootSkin, restFromGlb, poseOnRest, PEOPLE } from './lib/animation.js';

const DEG = 180 / Math.PI;
const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(a, b)))) * DEG;
const frameN = (g) => Math.round(g.to - g.from);

describe('character animation anatomy and continuity guards', () => {
  let lib, rest, boots;
  beforeAll(() => { lib = buildAnimationLibrary(); rest = restFromGlb(`${PEOPLE}/captain.glb`); boots = buildBootSkin(rest); });
  afterAll(() => { lib?.dispose(); });

  const capsule = (name) => {
    const g = lib.clips.get(name), N = Math.min(frameN(g), 60);
    let minUpper = 9, minFore = 9, minHand = 9;
    for (let i = 0; i <= N; i++) {
      const { P, I } = poseOnRest(g, rest, i / N);
      const a = P[I('pelvis')], b = P[I('neck_01')], ax = b.subtract(a), L = ax.length(), u = ax.scale(1 / Math.max(1e-6, L));
      const dist = (p) => { const v = p.subtract(a), t = Math.max(0, Math.min(L, Vector3.Dot(v, u))); return Vector3.Distance(p, a.add(u.scale(t))); };
      for (const s of ['l', 'r']) {
        const U = P[I(`upperarm_${s}`)], E = P[I(`lowerarm_${s}`)], H = P[I(`hand_${s}`)];
        minUpper = Math.min(minUpper, dist(Vector3.Lerp(U, E, 0.5)));
        minFore = Math.min(minFore, dist(E), dist(Vector3.Lerp(E, H, 0.5)));
        minHand = Math.min(minHand, dist(H));
      }
    }
    return { minUpper, minFore, minHand };
  };

  it('hanging arms and wrists stay clear of the torso and coat capsule in idle and walk clips', () => {
    for (const short of Object.keys(ARM_CLEAR)) {
      const name = `Cap_${short}`, g = lib.clips.get(name);
      expect(g, name).toBeTruthy();
      const c = capsule(name);
      expect(c.minUpper, `${name} upper arm clearance`).toBeGreaterThanOrEqual(0.19);
      expect(c.minFore, `${name} forearm clearance`).toBeGreaterThanOrEqual(0.22);
    }
    expect(ARM_CLEAR.idle).toBeGreaterThan(0.3);
    expect(captured.get('Cap_idle')).toBeTruthy();
  });

  it('duel guards and reactions keep forearms and hands outside the torso capsule', () => {
    for (const name of ['Guard_Stand_Loop', 'Block_Stand_Loop', 'Take_Blow', 'Kick_Front', 'Spring_Back']) {
      const c = capsule(name);
      expect(c.minFore, `${name} forearm clearance`).toBeGreaterThanOrEqual(0.23);
      expect(c.minHand, `${name} hand clearance`).toBeGreaterThanOrEqual(0.25);
    }
    for (const name of ['Cut_Right', 'Cut_Left', 'Cut_Down', 'Cut_Low', 'Cut_Great']) {
      const c = capsule(name);
      expect(c.minFore, `${name} arm stays out of torso`).toBeGreaterThan(0.08);
    }
  });

  it('holds wrists to neutral twist/bend limits with no flips or snaps in every fencing clip', () => {
    const names = ['Guard_Stand_Loop', 'Block_Stand_Loop', 'Cut_Right', 'Cut_Left', 'Cut_Down', 'Cut_Low', 'Cut_Great', 'Take_Blow', 'Kick_Front', 'Spring_Back', 'Death01'];
    for (const name of names) {
      const g = lib.clips.get(name), K = readSkeleton(g), I = K.I, R = K.R, N = frameN(g);
      const restHand = { l: K.bones[I('hand_l')].q.clone(), r: K.bones[I('hand_r')].q.clone() };
      const fore = { l: K.bones[I('hand_l')].t.clone().normalize(), r: K.bones[I('hand_r')].t.clone().normalize() };
      const prev = { l: null, r: null };
      for (let i = 0; i <= N; i++) {
        const { Q } = K.poseAt(g, g.from + (g.to - g.from) * i / N);
        for (const s of ['l', 'r']) {
          const q = Q[I(`hand_${s}`)], a = wristAngles(q, restHand[s], fore[s]);
          expect(Math.abs(a.twist), `${name} ${s} twist f${i}`).toBeLessThanOrEqual(WRIST_LIMITS.twist + 0.11);
          expect(a.bend, `${name} ${s} bend f${i}`).toBeLessThanOrEqual(WRIST_LIMITS.bend + 0.11);
          if (prev[s]) {
            const dot = Quaternion.Dot(prev[s], q);
            expect(dot, `${name} ${s} quaternion flip f${i}`).toBeGreaterThan(0);
            expect(angle(prev[s], q), `${name} ${s} wrist snap f${i}`).toBeLessThanOrEqual(WRIST_LIMITS.step + 0.11);
          }
          prev[s] = q;
        }
      }
    }
  });

  it('keeps knees and elbows inside hinge ranges (no locked knees or hyperextension) across gaits and duels', () => {
    const clips = ['Run_Loop', 'Dash_Loop', 'Guard_Stand_Loop', 'Block_Stand_Loop', 'Cut_Right', 'Cut_Left', 'Cut_Down', 'Cut_Low', 'Cut_Great', 'Take_Blow', 'Kick_Front', 'Spring_Back'];
    for (const name of clips) {
      const g = lib.clips.get(name), N = frameN(g);
      for (let i = 0; i <= N; i++) {
        const { P, I } = poseOnRest(g, rest, i / N);
        const bend = (a, b, c) => { const v1 = P[I(a)].subtract(P[I(b)]).normalize(), v2 = P[I(c)].subtract(P[I(b)]).normalize(); return Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(v1, v2)))) * DEG; };
        for (const s of ['l', 'r']) {
          const knee = bend(`thigh_${s}`, `calf_${s}`, `foot_${s}`), elbow = bend(`upperarm_${s}`, `lowerarm_${s}`, `hand_${s}`);
          expect(knee, `${name} ${s} knee f${i}`).toBeGreaterThan(30);
          expect(knee, `${name} ${s} knee f${i}`).toBeLessThanOrEqual(172);
          expect(elbow, `${name} ${s} elbow f${i}`).toBeGreaterThan(25);
          expect(elbow, `${name} ${s} elbow f${i}`).toBeLessThanOrEqual(179.5);
        }
      }
    }
    expect(frameN(lib.clips.get('Run_Loop'))).toBeGreaterThan(0);
  });

  it('plants boots on the ground without stretching feet or scaling bones', () => {
    const bootSoleMin = (name) => {
      const g = lib.clips.get(name), N = Math.max(12, frameN(g));
      let lo = 9, contact = 0; const ratios = [];
      const ref = boots.skinned(g, 0), refLen = boots.edgePairs.map(([a, b]) => Math.hypot(ref[a * 3] - ref[b * 3], ref[a * 3 + 1] - ref[b * 3 + 1], ref[a * 3 + 2] - ref[b * 3 + 2]));
      for (let i = 0; i < N; i++) {
        const p = boots.skinned(g, i / N); let min = 9;
        for (let v = 0; v < boots.count; v++) min = Math.min(min, p[v * 3 + 1]);
        lo = Math.min(lo, min); if (min < 0.015) contact++;
        if (i % 2 === 0) boots.edgePairs.forEach(([a, b], e) => { if (refLen[e] > 0.004) ratios.push(Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]) / refLen[e]); });
      }
      ratios.sort((a, b) => a - b);
      return { lo, contact: contact / N, p95: ratios[Math.floor(ratios.length * 0.95)], p99: ratios[Math.floor(ratios.length * 0.99)] };
    };
    for (const name of ['Cap_idle', 'Cap_walk', 'Cap_walkProud', 'Run_Loop', 'Dash_Loop', 'Guard_Stand_Loop', 'Cut_Right', 'Cut_Left', 'Cut_Down', 'Cut_Great']) {
      const s = bootSoleMin(name);
      expect(s.lo, `${name} sole sinks into ground`).toBeGreaterThanOrEqual(-0.025);
      expect(s.lo, `${name} sole floats above ground`).toBeLessThanOrEqual(0.025);
      expect(s.p95, `${name} boot triangles stretch`).toBeLessThan(1.15);
      expect(s.p99, `${name} boot triangles stretch badly`).toBeLessThan(1.5);
      if (/^Cap_idle|Guard/.test(name)) expect(s.contact, `${name} grounded`).toBeGreaterThan(0.8);
      if (/^Cap_walk/.test(name)) expect(s.contact, `${name} foot contact`).toBeGreaterThan(0.3);
      if (/Loop$/.test(name)) expect(s.contact, `${name} foot contact`).toBeGreaterThan(0.08);
    }
    for (const [name, g] of lib.clips) {
      for (const ta of g.targetedAnimations) expect(ta.animation.targetProperty, `${name} scaling track`).not.toBe('scaling');
    }
    expect(boots.count).toBeGreaterThan(300);
  });

  it('keeps gait stance speed matched to stride, stance stable, and swing continuous at takeoff', () => {
    for (const [name, stride] of [['Run_Loop', STRIDE.run], ['Dash_Loop', STRIDE.sprint]]) {
      const g = lib.clips.get(name), N = frameN(g), dur = (g.to - g.from) / g.targetedAnimations[0].animation.framePerSecond;
      const rows = Array.from({ length: N }, (_, i) => poseOnRest(g, rest, i / N));
      const P = (i, n) => { const r = rows[((i % N) + N) % N]; return r.P[r.I(n)]; };
      for (const s of ['l', 'r']) {
        const ys = Array.from({ length: N }, (_, i) => P(i, `ball_${s}`).y), lo = Math.min(...ys), thr = lo + 0.025;
        const contact = ys.map((y) => y < thr), speeds = [];
        for (let i = 0; i < N; i++) if (contact[i] && contact[(i + 1) % N]) speeds.push(-(P(i + 1, `ball_${s}`).z - P(i, `ball_${s}`).z) / (dur / N));
        expect(speeds.length, `${name} ${s} has a stance`).toBeGreaterThan(0);
        speeds.sort((a, b) => a - b);
        const med = speeds[Math.floor(speeds.length / 2)];
        expect(med / stride, `${name} ${s} planted speed`).toBeGreaterThan(0.93);
        expect(med / stride, `${name} ${s} planted speed`).toBeLessThan(1.07);
        const spread = (speeds[Math.floor(speeds.length * 0.9)] - speeds[Math.floor(speeds.length * 0.1)]) / med;
        expect(spread, `${name} ${s} stance drift`).toBeLessThan(0.2);
        const vel = (i) => P(i + 1, `ball_${s}`).subtract(P(i - 1, `ball_${s}`)).scale(dur / N ? 1 / (2 * dur / N) : 0);
        let take = -1; for (let i = 0; i < N; i++) if (contact[i] && !contact[(i + 1) % N]) { take = i; break; }
        expect(take, `${name} ${s} takeoff`).toBeGreaterThanOrEqual(0);
        const vBefore = vel(take - 1), vAt = vel(take), vAfter = vel(take + 1);
        const dv = (a, b) => a.subtract(b).length();
        expect(dv(vAfter, vAt), `${name} ${s} swing speed jump`).toBeLessThan(4.0);
        expect(Math.abs(vAt.y - vBefore.y), `${name} ${s} swing lift jump`).toBeLessThan(4.0);
        for (let i = 0; i < N; i++) expect(P(i, `ball_${s}`).subtract(P(i + 1, `ball_${s}`)).length(), `${name} ${s} foot teleport f${i}`).toBeLessThan(0.45);
      }
    }
    for (const n of ['Run_Loop', 'Dash_Loop']) expect(captured.get(n), `${n} metadata`).toBeUndefined();
  });

  it('closes gait loops smoothly and keeps left/right step timing symmetric', () => {
    for (const name of ['Run_Loop', 'Dash_Loop', 'Cap_walk', 'Cap_walkProud', 'Cap_idle']) {
      const g = lib.clips.get(name), K = readSkeleton(g), I = K.I, N = frameN(g), dur = (g.to - g.from) / g.targetedAnimations[0].animation.framePerSecond;
      const Q = Array.from({ length: N + 1 }, (_, i) => K.poseAt(g, g.from + (g.to - g.from) * i / N));
      let loopQ = 0, seamJump = 0, maxStep = 0;
      for (let k = 0; k < K.bones.length; k++) {
        loopQ = Math.max(loopQ, angle(Q[0].Q[k], Q[N].Q[k]));
        const steps = Array.from({ length: N }, (_, i) => angle(Q[i].Q[k], Q[(i + 1) % N].Q[k]));
        maxStep = Math.max(maxStep, ...steps);
        seamJump = Math.max(seamJump, Math.abs(steps[0] - steps[N - 1]), Math.abs(steps[N - 1] - steps[N - 2]));
      }
      expect(loopQ, `${name} loop pose gap`).toBeLessThan(2);
      expect(Vector3.Distance(Q[0].hip, Q[N].hip), `${name} hip loop`).toBeLessThan(0.002);
      expect(maxStep, `${name} fastest bone step`).toBeLessThan(45);
      expect(seamJump, `${name} loop velocity pop`).toBeLessThan(32);
      // The levelled run and sprint place right-foot contacts half a cycle from left, at matching speed.
      if (/Loop$/.test(name)) {
        const rows = Array.from({ length: N }, (_, i) => poseOnRest(g, rest, i / N));
        const P = (i, n) => rows[i].P[rows[i].I(n)];
        const phase = (s) => {
          const ys = rows.map((_, i) => P(i, `ball_${s}`).y), lo = Math.min(...ys), thr = lo + 0.025;
          let sx = 0, sy = 0, n = 0; for (let i = 0; i < N; i++) if (ys[i] < thr) { sx += Math.cos(i / N * 2 * Math.PI); sy += Math.sin(i / N * 2 * Math.PI); n++; }
          const a = Math.atan2(sy, sx); return (a < 0 ? a + 2 * Math.PI : a) / (2 * Math.PI) * N;
        };
        const dl = (phase('r') - phase('l') + N) % N, halfN = N / 2;
        expect(Math.min(Math.abs(dl - halfN), N - Math.abs(dl - halfN)), `${name} half-cycle symmetry`).toBeLessThanOrEqual(1);
        const speeds = ['l', 'r'].map((s) => { const ys = rows.map((_, i) => P(i, `ball_${s}`).y), lo = Math.min(...ys), vs = []; for (let i = 0; i < N; i++) if (ys[i] < lo + 0.025 && ys[(i + 1) % N] < lo + 0.025) vs.push(-(P((i + 1) % N, `ball_${s}`).z - P(i, `ball_${s}`).z) / (dur / N)); vs.sort((a, b) => a - b); return vs[Math.floor(vs.length / 2)]; });
        expect(Math.abs(speeds[0] - speeds[1]) / Math.max(...speeds), `${name} stride symmetry`).toBeLessThan(0.05);
      }
    }
  });

  it('makes the middle cut a grounded forward thrust with the sword arm clear of the coat', () => {
    const g = lib.clips.get('Cut_Down'), guard = lib.clips.get('Guard_Stand_Loop');
    const meta = lib.clipMeta.get('Cut_Down'), frac = meta.strike / meta.duration;
    const cut = poseOnRest(g, rest, frac), grd = poseOnRest(guard, rest, 0);
    const lean = (p) => { const v = p.P[p.I('neck_01')].subtract(p.P[p.I('pelvis')]).normalize(); return Math.acos(Math.max(-1, Math.min(1, v.y))) * DEG; };
    expect(cut.P[cut.I('Head')].y, 'thrust keeps its height').toBeGreaterThan(grd.P[grd.I('Head')].y + 0.01);
    expect(lean(cut), 'thrust is more upright than the guard').toBeLessThan(lean(grd) - 2);
    const a = cut.P[cut.I('pelvis')], b = cut.P[cut.I('neck_01')], ax = b.subtract(a), L = ax.length(), u = ax.scale(1 / L);
    const clear = (p) => { const v = p.subtract(a), t = Math.max(0, Math.min(L, Vector3.Dot(v, u))); return Vector3.Distance(p, a.add(u.scale(t))); };
    const hand = cut.P[cut.I('hand_r')], elbow = cut.P[cut.I('lowerarm_r')];
    expect(clear(hand), 'sword hand outside the coat').toBeGreaterThan(0.32);
    expect(clear(elbow), 'sword elbow outside the coat').toBeGreaterThan(0.18);
    for (const s of ['l', 'r']) {
      expect(cut.P[cut.I(`ball_${s}`)].y, `boot ${s} grounded`).toBeLessThan(0.05);
      expect(cut.P[cut.I(`ball_${s}`)].y, `boot ${s} not sunk`).toBeGreaterThan(0.0);
    }
    const sole = boots.skinned(g, frac); let low = 9; for (let v = 0; v < boots.count; v++) low = Math.min(low, sole[v * 3 + 1]);
    expect(low, 'thrust boots on the ground').toBeGreaterThanOrEqual(-0.005);
    expect(low, 'thrust boots not floating').toBeLessThan(0.025);
  });

  it('frames deck duels far enough back to show both fighters and the deck at true scale', () => {
    expect(DUEL_VIEW.back).toBeGreaterThanOrEqual(3.4);
    expect(DUEL_VIEW.out).toBeGreaterThanOrEqual(1.5);
    expect(DUEL_VIEW.up).toBeGreaterThanOrEqual(2.3);
    expect(Math.hypot(DUEL_VIEW.back, DUEL_VIEW.out, DUEL_VIEW.up)).toBeGreaterThan(4.2);
    expect(DUEL_LOOK).toBeGreaterThanOrEqual(0.4);
    expect(DUEL_LOOK).toBeLessThanOrEqual(0.65);
  });

  it('does not weaken or delete the existing animation tests', () => {
    const baseline = {
      'tests/cuts.test.js': '95d6a87f9ada59a348ce6a2f5fb9d0bc9ecc203e7015c48772b116ec6f42f801',
      'tests/stride.test.js': '4ff1876b1ed3b3fb0f33978ad324e5c04852c6c171dc507d613c1e5dcb617486',
      'tests/footwork.test.js': 'ded78c9b2a8573dca74516d93bbc7df89a6d1d0432cb5a51bf2285590950933b',
      'tests/stance.test.js': '3d1a2321daeba3f771b577fac91ec97b4a7b8b1eaa898ce2d231608eca68b73b',
      'tests/moves.test.js': '8754185b0bc57f95d3bcecd7655dbf6b53a49daa3c5cd6bcf06d6627d6607c00',
      'tests/immersion.test.js': '0e9af16c348b780265d8f2e94512a3830610a4fb439677f00325ea018d3ba06d',
      'tests/character-geometry.test.js': '09e812428c96c9a5e0a1450d7280753c296086e4a45e48831dee7a860d21cd81',
      'tests/standing.test.js': '52522781dac8a979f97bd79290d19c44770ad6851e5ff1259f400becd0411592',
      'tests/kin.test.js': 'c2e7d218a47142632ac4f3f24fb3a5296891cd2378c3cd96f51c2b94d0d2a0de',
    };
    for (const [file, sha] of Object.entries(baseline)) {
      const buf = fs.readFileSync(file);
      expect(crypto.createHash('sha256').update(buf).digest('hex'), `${file} unchanged`).toBe(sha);
    }
  });
});
