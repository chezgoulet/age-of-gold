import { gunzipSync } from 'node:zlib';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore.js';
import '../src/render/relief.js';
const DIR = 'public/assets/world/people/', faces = JSON.parse(readFileSync(`${DIR}faces.json`)), shapes = readFileSync(`${DIR}faces.bin`);
const gltf = (n) => { const b = readFileSync(`${DIR}${n}.glb`); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); };
describe('eyelashes', () => {
  it('meet the lower lid along its whole length, corners and all, when the eye shuts', () => { // tools/build-world-blink.py
    for (const [name, f] of Object.entries(faces.people)) {
      const m = gltf(name).meshes.find((q) => q.name.startsWith('lod0')), n = f.count, end = n - m.extras.lips, each = 34 + 8 * (['maid', 'market', 'goodwife', 'lady', 'daughter', 'islander', 'girl', 'boy', 'kalinago'].includes(name) ? 52 : 44), fall = (i) => -shapes.readInt8(f.offset + (n + i) * 4 + 1) * faces.range / 127;
      for (const at of [end - 2 * each, end - each]) { expect(fall(at + 16), `${name} middle`).toBeGreaterThan(0.005); for (const corner of [0, 32]) expect(fall(at + corner), `${name} corner`).toBeLessThan(fall(at + 16) * 0.75); }
    }
  });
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
describe('eyebrows and caps', () => {
  const open = (name) => { const b = readFileSync(`${DIR}${name}.glb`), j = gltf(name), m = j.meshes.find((q) => q.name.startsWith('lod0')), a = j.accessors[m.primitives[0].attributes.POSITION], v = j.bufferViews[a.bufferView], at = 28 + b.readUInt32LE(12) + (v.byteOffset || 0) + (a.byteOffset || 0); return { m, n: a.count, pos: (i, k) => b.readFloatLE(at + i * 12 + k * 4) }; };
  it('are combed into strands that lie along the arch, on both sides alike', () => {
    let combed = 0;
    for (const [name, f] of Object.entries(faces.people)) {
      const { m, n, pos } = open(name); expect(m.extras.finish, name).toBe(1); const flag = (row, i) => shapes.readInt8(f.offset + (n * row + i) * 4 + 3), eye = f.eyes; let left = 0, right = 0, flat = 0, all = 0, last = 0;
      for (let i = f.bare; i < n; i++) if (flag(1, i) >= 94) last = i;
      for (let i = last - 7; i >= f.bare && i > last - 3360; i -= 8) {
        const x = pos(i, 0), y = pos(i, 1) - eye[1]; if (flag(1, i) < 94 || flag(3, i) !== 0 || y < 0 || y > 0.04 || Math.abs(x) > 0.07) break; // four rows of two: root, middle, middle, tip
        all++; if (x < 0) left++; else right++; const out = (pos(i + 6, 0) - x) * Math.sign(x), up = Math.abs(pos(i + 6, 1) - pos(i, 1)); if (out > up * 0.7) flat++;
      }
      if (all < 60) continue; combed++; expect(all, name).toBe(420); expect(Math.min(left, right) / all, name).toBeGreaterThan(0.3); expect(flat / all, `${name} on end`).toBeGreaterThan(0.75);
    }
    expect(combed).toBeGreaterThanOrEqual(20);
  });
  it('go with moustaches grown from strands, and lips whose neighbours vary alike', () => {
    const kin = gunzipSync(readFileSync(`${DIR}kin.bin`)); let grown = 0;
    for (const [name, f] of Object.entries(faces.people)) {
      const { n } = open(name), own = (row, i, k) => kin.readInt8(f.kin + (n * row + i) * 4 + k); let strands = 0;
      for (let i = f.bare; i < n; i++) if (own(0, i, 3) === 4 && shapes.readInt8(f.offset + (n + i) * 4 + 3) >= 94) strands++;
      if (strands) { grown++; expect(strands, name).toBe(240 * 8); }
      for (let r = 4; r < 11; r++) for (let c = 2; c < 41; c++) { const i = n - 1118 + r * 43 + c; for (let k = 0; k < 6; k++) expect(Math.abs(own(k, i, 2) - own(k, i - 1, 2)), `${name} ${r} ${c}`).toBeLessThan(6); }
    }
    expect(grown).toBe(8);
  });
});
describe('relief far from the middle of the map', () => {
  it('is worked out from the camera, not from neighbouring positions, in both languages', () => {
    for (const s of [ShaderStore.IncludesShadersStore, ShaderStore.IncludesShadersStoreWGSL]) { const c = s.bumpFragmentMainFunctions; expect(c).toContain('normalize(p-'); expect(c).not.toMatch(/(dFdx|dpdx)\(p\)/); }
  });
});
describe('skin', () => {
  it('is marked as skin under every jaw, so that no dark patches show there', () => { // tools/build-world-marks.py; run it last, after any rebuild
    for (const name of Object.keys(faces.people)) expect(gltf(name).meshes.find((q) => q.name.startsWith('lod0')).extras.marked, name).toBe(1);
  });
});
