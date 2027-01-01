import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const DIR = new URL('../public/assets/world/people/', import.meta.url), file = (n) => readFileSync(new URL(n, DIR));
const { people } = JSON.parse(file('faces.json')), shapes = file('faces.bin').length, kin = gunzipSync(file('kin.bin')).length;
const lod0 = (name) => {
  const b = file(`${name}.glb`), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))), m = j.meshes.find((x) => x.name.startsWith('lod0'));
  return { count: j.accessors[m.primitives[0].attributes.POSITION].count, bare: m.extras?.bare, rounded: m.extras?.rounded };
};

describe('the hair of the cast', () => {
  it('keeps every face table in step with its body', () => {
    let a = 0, b = 0;
    for (const [name, f] of Object.entries(people)) {
      expect(lod0(name).count, name).toBe(f.count); expect([f.offset, f.kin], name).toEqual([a, b]);
      a += f.count * 16; b += f.count * 24 + f.far * 4;
    }
    expect([shapes, kin]).toEqual([a, b]);
  });
  it('rounds every face with some thousands more points, short of what an index can count', () => {
    for (const name of Object.keys(people)) { const l = lod0(name); expect(l.count - l.rounded, name).toBeGreaterThan(2500); expect(l.count, name).toBeLessThan(65536); }
  });
  it('grows loose locks or brows on everyone with hair to match', () => {
    const smooth = Object.keys(people).filter((n) => { const l = lod0(n); return !(l.bare && l.rounded > l.bare[0] + 1000); });
    expect(smooth.sort()).toEqual(['friar', 'girl']); // tonsure, cap and wig
  });
});
