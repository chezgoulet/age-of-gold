import { describe, expect, it } from 'vitest';
import { Matrix, Vector3 } from '@babylonjs/core';
import { HullFloat, hullCells, windLean, turnLean, lie } from '../src/sim/buoyancy.js';
import { runDown } from '../src/sim/seafight.js';
import ships from '../src/data/ships.json';

const settle = (cls, level, opts, secs = 40, dt = 1 / 60) => { const f = new HullFloat(cls); for (let t = 0; t < secs; t += dt) f.update(dt, 0, 0, 0, level, opts); return f; };
const brig = ships.ships.find((s) => s.id === 'brig'), flat = () => 0;
const rises = (f, v) => Vector3.TransformNormal(v, Matrix.RotationYawPitchRoll(0, f.pitch, f.heel)).y;

describe('buoyancy', () => {
  it('floats every class upright at her marks on flat water, and lies still there', () => {
    for (const s of ships.ships) {
      const f = settle(s, flat); expect(f.y, s.id).toBeCloseTo(-s.draft * 0.12, 2); expect(Math.abs(f.heel) + Math.abs(f.pitch), s.id).toBeLessThan(0.002);
      expect(hullCells(s).length).toBe(21);
    }
  });
  it('rights every class after a hard knock', () => {
    for (const s of ships.ships) { const f = new HullFloat(s); f.update(1 / 60, 0, 0, 0, flat); f.heel = 0.4; for (let i = 0; i < 60 * 60; i++) f.update(1 / 60, 0, 0, 0, flat); expect(Math.abs(f.heel), s.id).toBeLessThan(0.01); }
  });
  it('leans with the slope of the sea, not against it', () => {
    expect(rises(settle(brig, (x) => x * 0.1), new Vector3(1, 0, 0))).toBeGreaterThan(0.05);
    expect(rises(settle(brig, (x, z) => z * 0.1), new Vector3(0, 0, 1))).toBeGreaterThan(0.05);
  });
  it('rides over a long swell and lies steadier than a short chop', () => {
    const f = new HullFloat(brig); let top = 0; const roll = (len) => { let m = 0; const h = new HullFloat(brig); for (let t = 0; t < 60; t += 1 / 60) { h.update(1 / 60, 0, 0, 0, (x) => Math.sin(x * 2 * Math.PI / len - t * Math.sqrt(9.81 * 2 * Math.PI / len))); if (t > 30) m = Math.max(m, Math.abs(h.y + h.rest)); } return m; };
    for (let t = 0; t < 40; t += 1 / 60) { f.update(1 / 60, 0, 0, 0, () => Math.sin(t * 0.5)); if (t > 20) top = Math.max(top, f.y); }
    expect(top).toBeGreaterThan(0.6); expect(roll(4)).toBeLessThan(roll(90) * 0.4);
  });
  it('heels away from the wind, either tack, and out of a turn', () => {
    // Bow north. Wind from the east, on the starboard side: she lifts that side.
    expect(settle(brig, flat, { lean: windLean(0, Math.PI / 2, 14, 1) }).heel).toBeGreaterThan(0.03);
    expect(settle(brig, flat, { lean: windLean(0, -Math.PI / 2, 14, 1) }).heel).toBeLessThan(-0.03);
    expect(Math.abs(windLean(0, 0, 20, 1))).toBe(0); expect(turnLean(1, 8)).toBeGreaterThan(0);
  });
  it('settles lower and lists as the hold fills', () => {
    const dry = settle(brig, flat), wet = settle(brig, flat, { flood: 0.9, list: -1 }); expect(wet.y).toBeLessThan(dry.y - 0.2); expect(wet.heel).toBeLessThan(-0.02);
  });
  it('survives any frame time', () => {
    for (const dt of [0.001, 0.05, 0.25, 2]) for (const s of [ships.ships[0], brig, ships.ships.find((q) => q.id === 'first_rate')]) { const f = new HullFloat(s); for (let i = 0; i < 400; i++) f.update(dt, i, 0, 0, (x) => Math.sin(x * 0.3) * 1.5); expect(Number.isFinite(f.y) && Math.abs(f.y) < 8, `${s.id} ${dt}`).toBe(true); }
  });
  it('lays small things on the water as the water lies, and still on a calm', () => {
    expect(lie(flat, 3, 4, 1)).toEqual({ y: 0, pitch: 0, heel: 0 });
    expect(lie((x) => x * 0.1, 0, 0, 0).heel).toBeCloseTo(Math.atan(0.1)); expect(lie((x, z) => z * 0.1, 0, 0, 0).pitch).toBeCloseTo(-Math.atan(0.1));
  });
  it('sends a fire ship round like a ship, and into her mark wherever it lies or runs', () => {
    for (let k = 0; k < 12; k++) for (const run of [0, 7]) for (const far of [40, 150]) {
      const a = k * Math.PI / 6, f = { x: 0, z: 0, heading: 0, speed: 3, t: 0 }, foe = { x: Math.sin(a) * far, z: Math.cos(a) * far }; let near = 1e9;
      while (f.t < 60 && near > 11) { const h = f.heading; f.t += 1 / 30; foe.x += run / 30; runDown(f, foe, 1 / 30); expect(Math.abs(f.heading - h)).toBeLessThan(0.12); near = Math.min(near, Math.hypot(foe.x - f.x, foe.z - f.z)); }
      expect(near, `${k} ${run} ${far}`).toBeLessThanOrEqual(11); expect(f.t).toBeLessThan(35);
    }
  });
});
