import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore.js';
import '../src/render/relief.js';
const DIR = 'public/assets/world/people/', faces = JSON.parse(readFileSync(`${DIR}faces.json`)), shapes = readFileSync(`${DIR}faces.bin`);
const gltf = (n) => { const b = readFileSync(`${DIR}${n}.glb`); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); };
describe('eyelashes', () => {
  it('stand on every face, and come down with the lid', () => {
    for (const [name, f] of Object.entries(faces.people)) {
      const j = gltf(name), m = j.meshes.find((q) => q.name.startsWith('lod0')), n = j.accessors[m.primitives[0].attributes.POSITION].count; expect(m.extras.lashed, name).toBe(1); expect(n, name).toBe(f.count);
      let down = 0, seen = 0; for (let i = n - 300; i < n; i++) { seen++; const y = shapes.readInt8(f.offset + (n + i) * 4 + 1) * faces.range / 127; if (y < -0.002) down++; } expect(down / seen, name).toBeGreaterThan(0.9);
    }
  });
});
describe('relief far from the middle of the map', () => {
  it('is worked out from the camera, not from neighbouring positions, in both languages', () => {
    for (const s of [ShaderStore.IncludesShadersStore, ShaderStore.IncludesShadersStoreWGSL]) { const c = s.bumpFragmentMainFunctions; expect(c).toContain('normalize(p-'); expect(c).not.toMatch(/(dFdx|dpdx)\(p\)/); }
  });
});
