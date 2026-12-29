import { describe, expect, it, afterAll } from 'vitest';
import { GAITS, GAIT_CLIP_NAMES, footTarget, footfallPhases } from '../src/render/gait.js';
import { captured } from '../src/render/motion.js';
import { buildCutLibrary } from './lib/fence.js';

describe('procedural gait mechanics', () => {
  const names = ['walk', 'run', 'sprint'];
  const BALL = 0.017;
  it('locks natural speed to cadence, stride and duty for every gait', () => {
    let lastSpeed = 0, lastCadence = 0, lastDuty = 1, lastLean = -1, lastSwing = -1, lastStride = 0;
    for (const name of names) {
      const g = GAITS[name], T = g.frames / 30;
      expect(g.cadence, name).toBeCloseTo(2 / T, 9); // one full cycle is two footfalls
      expect(g.speed, name).toBeGreaterThan(lastSpeed);
      expect(g.cadence, name).toBeGreaterThan(lastCadence);
      expect(g.duty, name).toBeLessThan(lastDuty); expect(g.duty, name).toBeGreaterThan(0.05);
      expect(g.lean, name).toBeGreaterThan(lastLean);
      expect(g.armSwing, name).toBeGreaterThan(lastSwing);
      expect(g.pelvisYaw, name).toBeGreaterThan(0); expect(g.chestYaw, name).toBeGreaterThan(1);
      const phases = footfallPhases(g);
      expect(phases.down).toEqual([0, 0.5]); expect(phases.duty).toBe(g.duty);
      // the feet land half a cycle (one step) apart; stride = speed / cadence and increases with gait
      const stride = g.speed / g.cadence;
      expect(stride, name).toBeCloseTo(g.speed * T / 2, 9);
      expect(stride, name).toBeGreaterThan(lastStride);
      const l0 = footTarget(g, 'l', 0, BALL), r0 = footTarget(g, 'r', 0, BALL);
      expect(l0.planted).toBe(true); expect(l0.ball.z).toBeCloseTo(g.zFront, 9); expect(l0.ball.y).toBeCloseTo(BALL, 9);
      expect(r0.ball.x).toBeCloseTo(-l0.ball.x, 9); // left/right stance widths mirror
      lastSpeed = g.speed; lastCadence = g.cadence; lastDuty = g.duty; lastLean = g.lean; lastSwing = g.armSwing; lastStride = stride;
    }
    expect(GAIT_CLIP_NAMES).toEqual(['Pro_Walk', 'Pro_Run', 'Pro_Sprint']);
    expect(GAITS.sprint.speed / GAITS.sprint.cadence).toBeCloseTo(2.145, 3);
  });
  it('keeps the stance foot fixed in the world while the body passes over it', () => {
    for (const name of names) {
      const g = GAITS[name], T = g.frames / 30;
      for (const side of ['l', 'r']) for (let k = 0; k <= 20; k++) {
        const p = (k / 20) * g.duty * (1 - 1e-9);
        const t = footTarget(g, side, p, BALL);
        expect(t.planted, `${name} ${side} ${p}`).toBe(true);
        // root advances by speed * p*T while the local ball runs straight back: world ball stays put
        const worldZ = t.ball.z + g.speed * p * T;
        expect(worldZ, `${name} ${side} p=${p}`).toBeCloseTo(g.zFront, 9);
        expect(t.ball.y, `${name} stance height`).toBeCloseTo(BALL, 9);
        expect(t.swingU).toBeUndefined();
      }
    }
  });
  it('keeps the swing foot within a short kick of its stance marks (no rubber-legged overshoot)', () => {
    for (const name of names) {
      const g = GAITS[name], T = g.frames / 30, zBack = g.zFront - g.speed * g.duty * T, kick = g.swingKick;
      expect(kick, `${name} swingKick`).toBeGreaterThan(0); expect(kick).toBeLessThan(0.12);
      let lo = Infinity, hi = -Infinity;
      for (const side of ['l', 'r']) for (let k = 0; k <= 60; k++) {
        const u = k / 60, t = footTarget(g, side, g.duty + u * (1 - g.duty), BALL);
        lo = Math.min(lo, t.ball.z); hi = Math.max(hi, t.ball.z);
      }
      expect(zBack - lo, `${name} backward overshoot`).toBeLessThanOrEqual(kick + 1e-6);
      expect(hi - g.zFront, `${name} forward overshoot`).toBeLessThanOrEqual(kick + 1e-6);
      expect(lo, `${name} still swings behind`).toBeLessThan(-0.25);
    }
  });
  it('swings the free foot forward on a lifted arc with continuous contacts', () => {
    for (const name of names) {
      const g = GAITS[name], T = g.frames / 30;
      for (const side of ['l', 'r']) {
        const atOff = footTarget(g, side, g.duty - 1e-7, BALL), afterOff = footTarget(g, side, g.duty + 1e-7, BALL);
        expect(afterOff.planted).toBe(false);
        expect(afterOff.ball.z).toBeCloseTo(atOff.ball.z, 3); expect(afterOff.ball.y).toBeCloseTo(BALL, 3);
        const beforeLand = footTarget(g, side, 1 - 1e-7, BALL), atLand = footTarget(g, side, 0, BALL);
        expect(beforeLand.ball.z).toBeCloseTo(atLand.ball.z, 3); expect(beforeLand.ball.y).toBeCloseTo(atLand.ball.y, 3);
        let peak = 0, prevWorld = g.zFront;
        for (let k = 0; k <= 40; k++) {
          const u = k / 40, t = footTarget(g, side, g.duty + u * (1 - g.duty), BALL);
          const time = (g.duty + u * (1 - g.duty)) * T, worldZ = t.ball.z + g.speed * time;
          peak = Math.max(peak, t.ball.y - BALL);
          if (k > 0) expect(worldZ, `${name} swing world z`).toBeGreaterThanOrEqual(prevWorld - 1e-9);
          prevWorld = worldZ;
        }
        expect(peak, `${name} lift`).toBeGreaterThan(g.lift * 0.75);
        // the foot lands one full cycle (two steps) ahead of where it last touched down
        expect(prevWorld).toBeCloseTo(g.zFront + g.speed * T, 3);
      }
    }
  });
});

describe('baked gait clips on the captain rig', () => {
  const lib = buildCutLibrary(); afterAll(() => { try { lib.scene.dispose(); lib.engine.dispose(); } catch { /* ignore */ } });
  it('builds Pro_Walk, Pro_Run and Pro_Sprint on the rest skeleton with planted-foot IK solved', () => {
    for (const [state, name] of [['walk', 'Pro_Walk'], ['run', 'Pro_Run'], ['sprint', 'Pro_Sprint']]) {
      const g = GAITS[state], clip = lib.clips.get(name), meta = lib.clipMeta.get(name), cap = captured.get(name);
      expect(clip, name).toBeTruthy(); expect(meta, name).toBeTruthy();
      expect(meta.source).toBe('gait'); expect(meta.duration).toBeCloseTo(g.frames / 30, 9);
      expect(meta.footError, `${name} leg IK error`).toBeLessThan(0.002);
      expect(meta.ground).toBe(g.speed);
      expect(cap).toMatchObject({ speed: g.speed, duty: g.duty, down: [0, 0.5], fps: 30 });
      expect(clip.targetedAnimations.some((t) => t.animation?.targetProperty === 'position')).toBe(true);
    }
  });
});
