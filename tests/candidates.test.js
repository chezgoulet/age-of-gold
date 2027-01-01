import { describe, expect, it } from 'vitest';
import { candidates, introduce } from '../src/render/scene.js';

describe('meshes offered to the engine', () => {
  const mesh = (on) => ({ on, isEnabled() { return this.on; } });
  it('are all that show, at once when one is switched on, and never a disposed one', () => {
    const scene = { meshes: Array.from({ length: 500 }, (_, i) => mesh(i % 10 === 0)) }, pick = candidates(scene, 5), has = (m) => { const l = pick(); return l.data.slice(0, l.length).includes(m); };
    for (let f = 0; f < 300; f++) { const l = pick(); expect(l.length).toBeLessThanOrEqual(55); expect(l.data.length).toBe(l.length); expect(l.data.filter((m) => m.on).length).toBe(50); }
    const m = scene.meshes[333]; m.on = true; expect(has(m)).toBe(true); scene.meshes.splice(333, 1); expect(has(m)).toBe(false);
  });
  it('take every sleeping mesh in turn, so none meets the engine cold', () => {
    const scene = { meshes: Array.from({ length: 100 }, () => mesh(false)) }, pick = candidates(scene, 7), seen = new Set(); for (let f = 0; f < 16; f++) for (const m of pick().data) seen.add(m); expect(seen.size).toBe(100);
  });
});

describe('new materials', () => {
  it('are lit for six lamps, unmuted, and refresh only the meshes that wear them', () => {
    const wear = (m) => { const o = { hits: 0, material: m }; o.subMeshes = [{ _drawWrappers: [{ defines: { markAllAsDirty() { o.hits++; } } }, null] }]; return o; };
    const a = { maxSimultaneousLights: 4, _blockDirtyMechanism: true }, b = { maxSimultaneousLights: 2, _blockDirtyMechanism: true }, old = {}, meshes = [wear(a), wear(b), wear(old), { material: null }];
    introduce({ meshes }, [a, b, a]); expect(meshes.slice(0, 3).map((m) => m.hits)).toEqual([1, 1, 0]); expect([a.maxSimultaneousLights, b.maxSimultaneousLights, a._blockDirtyMechanism]).toEqual([6, 2, false]);
  });
});
