import { describe, it, expect } from 'vitest';
import { Matrix, Vector3 } from '@babylonjs/core';
import { falls, sortCasters } from '../src/render/shade.js';

const M = Matrix.LookAtLH(new Vector3(40, 60, 0), Vector3.Zero(), Vector3.Up()).multiply(Matrix.OrthoOffCenterLH(-10, 10, -10, 10, 0, 200)), sun = new Vector3(40, 60, 0).normalize();
const caster = (x, y, z, e = 0.5, o = {}) => ({ isEnabled: () => true, getBoundingInfo: () => ({ boundingBox: { centerWorld: new Vector3(x, y, z), extendSizeWorld: new Vector3(e, e, e) } }), ...o });

describe('shadow casters by layer', () => {
  it('keeps whatever shades the ground in view, however near the sun it stands', () => {
    for (const d of [0, 5, 30, 90]) expect(falls(M.m, sun.x * d, sun.y * d, 0, 0.1, 0.1, 0.1)).toBe(true);
    expect(falls(M.m, 0, 0, 14, 1, 1, 1)).toBe(false); expect(falls(M.m, 0, 0, 14, 1, 1, 6)).toBe(true); // a long wall reaches in
  });
  it('drops the rest from that layer only, and never guesses about a crowd that has not said where it is', () => {
    const near = caster(0, 0, 0), far = caster(0, 0, 40), off = caster(0, 0, 0, 1, { isEnabled: () => false }), herd = caster(0, 0, 90, 1, { hasThinInstances: true }), crowd = caster(0, 0, 0, 1, { hasThinInstances: true, gaSpan: [0, 1, 0, 0, 60, 70] }), wood = caster(0, 0, 80, 5, { hasThinInstances: true, gaFlora: true });
    const pick = sortCasters({ getCascadeTransformMatrix: () => M }), all = [near, far, off, herd, crowd, wood]; expect(pick(0, all, all.length)).toEqual([near, herd]);
    expect(sortCasters({ getCascadeTransformMatrix: () => Matrix.Zero() })(0, all, all.length)).toBe(null); // not worked out yet: draw everything
  });
});
