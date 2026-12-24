import { describe, it, expect } from 'vitest';
import { PORTS } from '../src/sim/content.js';
import { generateTownLayout } from '../src/render/port.js';
import { marksOf } from '../src/render/shoreline.js';
import { plantIsland } from '../src/render/foliage.js';
import { rawHeight } from '../src/render/terrain.js';

describe('harbour landmarks', () => {
  it('gives every port its marks, off the road and out of the channel', () => {
    const ids = new Set(PORTS.map((p) => p.id)), missing = [], blocked = [], none = [];
    for (const port of PORTS) {
      const want = marksOf(port.id), l = generateTownLayout(port), got = l.shore.map((f) => f.kind);
      if (!want.length && !port.id.startsWith('mission_') && port.id !== 'sierra_village') none.push(port.id);
      for (const k of want) if (!got.includes(k)) missing.push(`${port.id}:${k}`);
      for (let z = 88; z < 220; z += 4) for (const x of [-14, 0, 14]) if (-rawHeight(l.terra, x, z) < 1.5 && z > 100) blocked.push(`${port.id} ${x},${z}`);
      for (const c of l.clear) for (const b of l.buildings) if (Math.hypot(b.x - c.x, b.z - c.z) < 3) blocked.push(`${port.id} on ${b.type}`);
    }
    expect(ids.size).toBeGreaterThan(30);
    expect({ missing, blocked, none }).toEqual({ missing: [], blocked: [], none: [] });
  }, 60000);

  it('keeps trees off the landmarks, near and far', () => {
    for (const id of ['barbados', 'martinique', 'curacao']) {
      const l = generateTownLayout(PORTS.find((p) => p.id === id));
      for (const distant of [false, true]) expect(plantIsland(l, { distant }).filter((p) => l.clear.some((c) => Math.hypot(p.x - c.x, p.z - c.z) < c.r)).length).toBe(0);
    }
  }, 60000);
});
