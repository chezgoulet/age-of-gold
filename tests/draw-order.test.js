import { describe, it, expect } from 'vitest';
import { drawFirst, layerOf } from '../src/render/scene.js';

describe('draw order', () => {
  it('leaves ground, sea and sky until what stands before them is down', () => {
    const sub = (name, mat, id) => { const m = { name, uniqueId: id, material: { uniqueId: mat } }; return { getMesh: () => m }; };
    const list = [sub('skyDome', 1, 1), sub('oceanSheet', 2, 2), sub('house', 9, 3), sub('island_havana', 3, 4), sub('hull', 5, 5), sub('house', 9, 6), sub('plug_tolu_1_2', 3, 7)];
    expect(list.sort(drawFirst).map((s) => s.getMesh().uniqueId)).toEqual([5, 3, 6, 4, 7, 2, 1]);
  });
  it('knows the ground by its names', () => { expect(['island_main_1_2', 'far_land_0_0', 'plug_x', 'oceanSheet', 'skyDome', 'flora_tree0'].map(layerOf)).toEqual([1, 1, 1, 2, 3, 0]); });
});
