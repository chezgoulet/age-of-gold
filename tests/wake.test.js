import { describe, it, expect } from 'vitest';
import { FFTOcean } from '../src/render/ocean.js';

/** follow() with no GPU: feed it a track and read what the shader would be told. */
function sail(turn, seconds = 6, speed = 10) {
  const sent = {}, o = Object.assign(Object.create(FFTOcean.prototype), { meshes: [{ material: { setVector2() {}, setArray4(k, v) { sent[k] = [...v]; } } }], _wake: 0, _wakeDirX: 0, _wakeDirZ: 1, _lastDt: 1 / 60, _size: [24, 6], _updateDepth() {} });
  let x = 0, z = 0, heading = 0; for (let i = 0; i < seconds * 60; i++) { heading += turn / 60; x += Math.sin(heading) * speed / 60; z += Math.cos(heading) * speed / 60; o.follow({ x, z, heading }); }
  return { wake: sent.uHulls[2], bend: sent.uHulls[3] };
}
describe('the wake', () => {
  it('runs straight behind a steady ship and dies when she stops', () => { const s = sail(0); expect(s.wake).toBeGreaterThan(0.9); expect(s.bend).toBeCloseTo(0, 6); expect(sail(0, 6, 1).wake).toBeLessThan(0.05); });
  it('bends the way she has turned, by the curve of her track', () => { const r = sail(0.1).bend, l = sail(-0.1).bend; expect(r).toBeGreaterThan(0.008); expect(r).toBeLessThan(0.0105); expect(l).toBeCloseTo(-r, 5); });
  it('never bends past what the shader can draw', () => { expect(Math.abs(sail(3).bend)).toBeLessThanOrEqual(0.022); });
});
