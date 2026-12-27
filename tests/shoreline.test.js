import { describe, it, expect } from 'vitest';
import { PORTS } from '../src/sim/content.js';
import { generateTownLayout, walkHeightAt } from '../src/render/port.js';
import { marksOf, stairBlocks, shoreBlocks } from '../src/render/shoreline.js';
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
  it('lets a captain climb every watchtower by its stair, and only by its stair', () => {
    for (const p of PORTS.filter((q) => marksOf(q.id).includes('tower'))) {
      const l = generateTownLayout(p), f = l.shore.find((q) => q.kind === 'tower'); if (!f) continue;
      const H = (x, z) => walkHeightAt(l, x, z), seen = new Set(), todo = [], q = 0.2137; for (let a = 0; a < 6.28; a += 0.1) todo.push([Math.round(Math.cos(a) * 6 / q), Math.round(Math.sin(a) * 6 / q)]);
      const walk = (blocked) => { const at = [...todo], done = new Set(); while (at.length) { const [i, j] = at.pop(), k = i + ',' + j; if (done.has(k) || Math.hypot(i, j) * q > 7) continue; done.add(k); for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const A = { x: f.x + i * q, z: f.z + j * q }, B = { x: A.x + u * q, z: A.z + v * q }; if (!stairBlocks(l, A, B, H) && !blocked?.(B)) at.push([i + u, j + v]); } } return [...done].some((k) => { const [i, j] = k.split(',').map(Number); return Math.hypot(i, j) * q < 2 && Math.hypot(i, j) * q > 1; }); };
      expect(walk(), p.id).toBe(true);
      const half = Math.atan2(f.z, f.x) + 1.15 + 2.2; expect(walk((B) => Math.hypot(B.x - f.x, B.z - f.z) > 3.5 && Math.hypot(B.x - f.x, B.z - f.z) < 4.7 && Math.cos(Math.atan2(B.z - f.z, B.x - f.x) - half) > 0.95), `${p.id} with the stair barred`).toBe(false);
    }
  });
  it('makes the hull of a wreck something to walk round', () => {
    const l = generateTownLayout(PORTS.find((q) => q.id === 'nassau')), f = l.shore.find((q) => q.kind === 'wreck'), c = shoreBlocks(l);
    for (let u = -9; u <= 9; u += 0.5) expect(c.some((o) => Math.hypot(o.x - f.x, o.z - f.z - u) < o.r + 0.35)).toBe(true);
  });
});

describe('a colony that has hardly begun', () => {
  const at = async (eraId, id) => { const { World } = await import('../src/sim/world.js'), { generateTownLayout } = await import('../src/render/port.js'); return generateTownLayout(new World({ seed: 5, eraId }).ports[id]); };
  it('has no sugar and no windmill until it has grown', async () => {
    for (const [era, id, mill] of [['1600', 'barbados', false], ['1630', 'barbados', false], ['1630', 'nevis', false], ['1630', 'st_kitts', false], ['1660', 'barbados', true], ['1680', 'nevis', true], ['1680', 'antigua', true], ['1600', 'santo_domingo', true]]) { const l = await at(era, id); expect(l.sugar, `${era} ${id}`).toBe(mill); expect((l.shore || []).some((f) => f.kind === 'mill'), `${era} ${id}`).toBe(mill); }
  });
  it('lands its goods on the beach, then on timber, and on stone when it is grown', async () => {
    const q = async (e, id) => (await at(e, id)).quay.kind; expect(await q('1600', 'port_royale')).toBe('strand'); expect(await q('1660', 'port_royale')).toBe('wharves'); expect(await q('1680', 'port_royale')).toBe('quays'); expect(await q('1600', 'santo_domingo')).toBe(await q('1680', 'santo_domingo'));
    for (const [e, id] of [['1600', 'barbados'], ['1600', 'port_royale'], ['1600', 'martinique']]) expect((await at(e, id)).shore.filter((f) => f.kind === 'mole' || f.kind === 'tower'), id).toEqual([]);
  });
  it('makes do with a chapel and a modest house for its governor', async () => {
    const a = await at('1630', 'nevis'), b = await at('1680', 'nevis'), area = (l, t) => { const q = l.buildings.find((x) => x.type === t); return q.w * q.d; };
    expect(a.young).toBe(true); expect(b.young).toBe(false); for (const t of ['church', 'governor']) expect(area(a, t)).toBeLessThan(area(b, t) * 0.6);
    const near = (l) => { const c = l.buildings.find((x) => x.type === 'church'); return l.obstacles.filter((o) => Math.hypot(o.x - c.x, o.z - c.z) < 12 && o.w < 6).length; }; expect(near(a)).toBe(0); expect(near(b)).toBe(1); // no wall where there is no tower
  });
});
