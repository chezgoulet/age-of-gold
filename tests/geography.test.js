import { describe, it, expect } from 'vitest';
import { PORTS, PORT_BY_ID, CITIES, TREASURES } from '../src/sim/content.js';
import { WORLD } from '../src/sim/config.js';
import { portPosition, isIsle, roadstead, landDistance, navigable, passage, avoidIslands, toOpenWater, projectLonLat, treasurePosition, cityPosition } from '../src/sim/geography.js';
import { migrate as migrateSave } from '../src/core/save.js';

const land = (lon, lat) => { const p = projectLonLat(lon, lat); return landDistance(p.x, p.z); }, port = (id) => PORT_BY_ID.get(id), at = (id) => portPosition(port(id));
describe('the Caribbean as it is', () => {
  it('has its great lands where they belong, and sea between them', () => {
    for (const [name, lon, lat] of [['Cuba', -79, 22], ['Hispaniola', -70.8, 19], ['Jamaica', -77.4, 18.15], ['Puerto Rico', -66.4, 18.2], ['Florida', -81.4, 28], ['Yucatan', -89, 20], ['Honduras', -86.5, 14.6], ['Venezuela', -66, 9], ['Colombia', -74.5, 9.5], ['Mexico', -98, 19.5]]) expect(land(lon, lat), name).toBeGreaterThan(50);
    for (const [name, lon, lat] of [['the Gulf', -90, 25], ['the Caribbean', -75, 15], ['the Windward Passage', -74, 20.1], ['the Florida Straits', -80.6, 24], ['the Yucatan Channel', -86, 21.7], ['the Atlantic', -68, 26]]) expect(land(lon, lat), name).toBeLessThan(-100);
  });
  it('sets each port on its own shore', () => {
    for (const id of ['havana', 'santiago', 'cartagena', 'vera_cruz', 'santo_domingo', 'port_royale', 'san_juan', 'st_augustine', 'maracaibo', 'campeche', 'puerto_bello']) expect(isIsle(id), id).toBe(false);
    for (const id of ['tortuga', 'barbados', 'curacao', 'bermuda', 'martinique', 'margarita', 'nassau']) expect(isIsle(id), id).toBe(true);
    expect(at('havana').z).toBeGreaterThan(at('santiago').z); expect(at('tortuga').z).toBeGreaterThan(at('port_de_paix').z); expect(at('barbados').x).toBeGreaterThan(at('martinique').x); expect(at('vera_cruz').x).toBe(Math.min(...PORTS.map((p) => portPosition(p).x)));
    for (const p of PORTS) for (const q of PORTS) if (p !== q) { const a = portPosition(p), b = portPosition(q); expect(Math.hypot(a.x - b.x, a.z - b.z), `${p.id} ${q.id}`).toBeGreaterThan(500); }
  });
  it('can be sailed from any harbour to any other, round the land', () => {
    for (const p of PORTS) { const r = roadstead(p); expect(navigable(r.x, r.z), p.id).toBe(true); expect(-landDistance(r.x, r.z), p.id).toBeGreaterThan(40); expect(passage(p, port('havana')), p.id).toBeLessThan(30000); }
    const a = at('campeche'), b = at('yucatan_village'); expect(passage(port('campeche'), port('yucatan_village'))).toBeGreaterThan(Math.hypot(a.x - b.x, a.z - b.z) * 1.8);
  });
  it('gives a pilot a course that never crosses a beach', () => {
    for (const [from, to] of [['gibraltar', 'santiago'], ['vera_cruz', 'st_augustine'], ['port_royale', 'san_juan'], ['santo_domingo', 'cartagena'], ['mission_san_xavier', 'puerto_bello'], ['orinoco_village', 'curacao']]) {
      const e = roadstead(port(from)), t = roadstead(port(to)); let n = 0, worst = 1e9;
      for (; n < 6000 && Math.hypot(e.x - t.x, e.z - t.z) > 30; n++) { const v = avoidIslands(e.x, e.z, t.x, t.z, to), d = Math.hypot(v.x - e.x, v.z - e.z) || 1; e.x += (v.x - e.x) / d * 10; e.z += (v.z - e.z) / d * 10; worst = Math.min(worst, -landDistance(e.x, e.z)); }
      expect(n, `${from} to ${to}`).toBeLessThan(6000); expect(worst, `${from} to ${to}`).toBeGreaterThan(12);
    }
  });
  it('floats whatever is put down on land, and lets boats reach every hoard and city', () => {
    for (const [lon, lat] of [[-79, 22], [-100, 20], [-66, 8], [-83, 29], [-70.8, 19]]) { const p = toOpenWater(projectLonLat(lon, lat)); expect(landDistance(p.x, p.z)).toBeLessThan(-40); expect(navigable(p.x, p.z)).toBe(true); }
    for (const p of [...TREASURES.map(treasurePosition), ...CITIES.map(cityPosition)]) { expect(navigable(p.x, p.z)).toBe(true); expect(p.x).toBeLessThan(WORLD.xMax); }
  });
  it('brings ships of the old chart to the same waters', () => {
    const d = migrateSave({ version: 5, playerPos: { x: (-75 + 100) * 250, z: (15 - 6.5) * 270 }, entities: [], fleet: [] }), w = projectLonLat(-75, 15); expect(Math.hypot(d.playerPos.x - w.x, d.playerPos.z - w.z)).toBeLessThan(80);
  });
  it('joins every town on a longer shore to its country', () => {
    const lone = []; for (const p of PORTS) { if (isIsle(p.id) || ['florida_keys', 'san_juan', 'trinidad'].includes(p.id)) continue; // islands in truth
      const o = portPosition(p), S = 20, seen = new Set(['0,0']), todo = [[0, 0]]; let far = 0; while (todo.length && far < 700) { const [i, j] = todo.pop(); far = Math.max(far, Math.hypot(i, j) * S); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${i + a},${j + b}`; if (seen.has(k) || landDistance(o.x + (i + a) * S, o.z + (j + b) * S) <= 0) continue; seen.add(k); todo.push([i + a, j + b]); } }
      if (far < 700) lone.push(p.id); }
    expect(lone).toEqual([]);
  });
});
