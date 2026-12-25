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
      const end = n - m.extras.lips; let down = 0, seen = 0; for (let i = end - 300; i < end; i++) { seen++; const y = shapes.readInt8(f.offset + (n + i) * 4 + 1) * faces.range / 127; if (y < -0.002) down++; } expect(down / seen, name).toBeGreaterThan(0.9);
    }
  });
});
describe('lips', () => {
  // The sheet from tools/build-world-lips.py: two halves of 13 rows by 43 columns, each with the line of the lips as its fourth row.
  it('meet along one line, stay shut in a smile, and part when the jaw drops', () => {
    for (const [name, f] of Object.entries(faces.people)) {
      const b = readFileSync(`${DIR}${name}.glb`), j = gltf(name), m = j.meshes.find((q) => q.name.startsWith('lod0')), a = j.accessors[m.primitives[0].attributes.POSITION], v = j.bufferViews[a.bufferView], n = a.count, at = 28 + b.readUInt32LE(12) + (v.byteOffset || 0) + (a.byteOffset || 0), step = v.byteStride || 12;
      expect(m.extras.lips, name).toBe(2 * 13 * 43);
      const pos = (i, k) => b.readFloatLE(at + i * step + k * 4), move = (row, i, k) => shapes.readInt8(f.offset + (n * row + i) * 4 + k) * faces.range / 127, up = n - 1118 + 3 * 43, low = up + 13 * 43;
      for (let c = 0; c < 43; c++) for (let k = 0; k < 3; k++) { expect(Math.abs(pos(up + c, k) - pos(low + c, k)), `${name} shut`).toBeLessThan(1e-4); expect(move(2, up + c, k), `${name} smile`).toBeCloseTo(move(2, low + c, k), 6); }
      expect(move(0, up + 21, 1) - move(0, low + 21, 1), `${name} open`).toBeGreaterThan(0.012); expect(Math.abs(move(0, up, 1) - move(0, low, 1)), `${name} corner`).toBeLessThan(0.0005);
    }
  });
});
describe('relief far from the middle of the map', () => {
  it('is worked out from the camera, not from neighbouring positions, in both languages', () => {
    for (const s of [ShaderStore.IncludesShadersStore, ShaderStore.IncludesShadersStoreWGSL]) { const c = s.bumpFragmentMainFunctions; expect(c).toContain('normalize(p-'); expect(c).not.toMatch(/(dFdx|dpdx)\(p\)/); }
  });
});
