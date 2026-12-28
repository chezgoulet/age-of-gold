import { describe, it, expect } from 'vitest';
import { Mainland } from '../src/render/mainland.js';

describe('the country closes over a town that is not there', () => {
  it('shows a plug for each missing town, and takes it away when the town stands', () => {
    const plug = (id) => ({ id, mesh: { on: true, setEnabled(v) { this.on = v; } } }), m = Object.create(Mainland.prototype), a = plug('tolu'), b = plug('cartagena'); m.tiles = new Map([['1:1', { plugs: [a, b] }], ['1:2', {}]]);
    m.make((id) => id === 'cartagena'); expect([a.mesh.on, b.mesh.on]).toEqual([true, false]); m.make(() => true); expect(a.mesh.on).toBe(false); m.make(() => false); expect([a.mesh.on, b.mesh.on]).toEqual([true, true]);
  });
});
