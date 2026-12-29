import { describe, it, expect } from 'vitest';
import { NullEngine, Scene, Vector3 } from '@babylonjs/core';
import { Stunts, girth } from '../src/render/stunts.js';

const start = () => { const scene = new Scene(new NullEngine()); return new Stunts(scene, { marks: [new Vector3(0, 0, 0), new Vector3(0, 0, 1.95)], player: { root: { position: new Vector3(), rotation: new Vector3() } }, foe: {}, crate: false }); };
const low = (s) => { let y = Infinity; for (let i = 1; i < s._p.length; i += 3) y = Math.min(y, s._p[i]); return y; };
describe('the line a captain swings on', () => {
  it('hangs from the yards to within reach, and ends in a knot', () => {
    const s = start(); expect(low(s)).toBeCloseTo(1.8, 1); expect(girth(0.24)).toBeGreaterThan(2); expect(girth(3)).toBe(1); expect(Array.from(s._p).every(Number.isFinite)).toBe(true);
  });
  it('sways a little while nobody uses it, and runs taut to the hands in a swing', () => {
    const s = start(), was = s._p.slice(); s.update(0.5); expect(s._p).not.toEqual(was); let far = 0; for (let i = 0; i < was.length; i++) far = Math.max(far, Math.abs(s._p[i] - was[i])); expect(far).toBeLessThan(0.3);
    s.swing(true); s.update(0.4); expect(low(s)).toBeCloseTo(s.player.root.position.y + 1.95 - 0.42, 1); for (let i = 0; i < 6; i++) s.update(0.25); expect(s.busy).toBe(false); s.dispose();
  });
});
