import { describe, it, expect } from 'vitest';
import { drawFirst, nearFirst, layerOf } from '../src/render/scene.js';
import { withReach } from '../src/render/lampreach.js';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore.js';

describe('draw order', () => {
  it('leaves ground, sea and sky until what stands before them is down', () => {
    const sub = (name, mat, id) => { const m = { name, uniqueId: id, material: { uniqueId: mat } }; return { getMesh: () => m }; };
    const list = [sub('skyDome', 1, 1), sub('oceanSheet', 2, 2), sub('house', 9, 3), sub('island_havana', 3, 4), sub('hull', 5, 5), sub('house', 9, 6), sub('plug_tolu_1_2', 3, 7)];
    expect(list.sort(drawFirst).map((s) => s.getMesh().uniqueId)).toEqual([5, 3, 6, 4, 7, 2, 1]);
  });
  it('knows the ground by its names', () => { expect(['island_main_1_2', 'far_land_0_0', 'plug_x', 'oceanSheet', 'skyDome', 'flora_tree0'].map(layerOf)).toEqual([1, 1, 1, 2, 3, 0]); });
  it('puts near trees before far ones, whatever their kind', () => {
    const bed = (gaSlot, id) => { const m = { gaSlot, uniqueId: id, material: { uniqueId: 1 } }; return { getMesh: () => m }; }; expect([bed(3, 1), bed(0, 2), bed(undefined, 3), bed(2, 4), bed(0, 5)].sort(nearFirst).map((s) => s.getMesh().uniqueId)).toEqual([3, 2, 5, 4, 1]);
  });
});
describe('lamps', () => {
  it('are skipped beyond their reach in both shader languages, with every brace closed', () => {
    for (const store of [ShaderStore.IncludesShadersStore, ShaderStore.IncludesShadersStoreWGSL]) { const s = store.lightFragment; expect(s).toContain('gaReach{X}'); expect(s.split('{').length).toBe(s.split('}').length); expect(withReach(s)).toBe(s); }
    expect(withReach('something else', false)).toBe(null);
  });
});
