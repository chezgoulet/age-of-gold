import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('public/assets/world');
const glbs = fs.readdirSync(ROOT, { recursive: true }).filter((f) => f.endsWith('.glb')).map((f) => path.join(ROOT, f));
const json = (f) => { const b = fs.readFileSync(f); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); };

describe('built world assets', () => {
  it.each(glbs.map((f) => [path.relative(ROOT, f), f]))('%s loads cheaply and completely', (_, f) => {
    const g = json(f);
    // Transmission forces a second full scene render every frame.
    expect(g.extensionsUsed || []).not.toContain('KHR_materials_transmission');
    for (const t of g.textures || []) expect(t.source ?? t.extensions?.EXT_texture_webp?.source).toBeTypeOf('number');
  });

  const people = JSON.parse(fs.readFileSync(path.join(ROOT, 'people/index.json')));
  it('dresses every townsperson on the shared 65-bone skeleton with two levels of detail', () => {
    expect(Object.keys(people).length).toBeGreaterThanOrEqual(25);
    for (const [name, info] of Object.entries(people)) {
      const g = json(path.join(ROOT, 'people', `${name}.glb`));
      const own = g.nodes.filter((n) => /^hem_[lr]$/.test(n.name)).length; expect(own, name).toBe(['maid', 'market', 'goodwife', 'lady', 'daughter', 'islander', 'girl', 'friar'].includes(name) ? 2 : 0); // gowns hang from joints of their own
      expect(g.skins[0].joints.length, name).toBe(65 + own);
      expect(g.meshes.find((m) => m.name.startsWith('lod0')).extras.eased, `${name} has had the scowl taken off (tools/build-world-brows.py)`).toBe(1);
      expect(g.meshes.map((m) => m.name), name).toEqual(['lod0', 'lod1']);
      expect(info.height, name).toBeGreaterThan(1.2); expect(info.height, name).toBeLessThan(2.05);
    }
  });
});
