import { describe, it, expect } from 'vitest';
import { RANGES, rangeHeight, landfall } from '../src/sim/ranges.js';
import { landDistance, projectLonLat, portPosition, isIsle } from '../src/sim/geography.js';
import { PORTS } from '../src/sim/content.js';
import { mainHeight, drynessAt } from '../src/render/terrain.js';

const top = (name) => { const r = RANGES.find((q) => q.name === name); let best = 0; for (const p of r.line) for (let a = -240; a <= 240; a += 40) for (let b = -240; b <= 240; b += 40) best = Math.max(best, mainHeight(p.x + a, p.z + b)); return best; };

describe('the mountains', () => {
  it('stand on land, every one', () => {
    const wet = RANGES.flatMap((r) => r.line.filter((p) => landDistance(p.x, p.z) <= 0).map((p) => `${r.name} ${(p.x / 600 - 98.4).toFixed(2)}, ${(p.z / 640 + 6.4).toFixed(2)}`)); expect(wet).toEqual([]);
  });
  it('rank as they do in life', () => {
    const maestra = top('Sierra Maestra'), blue = top('Blue Mountains'), orizaba = top('Sierra Madre and the Pico de Orizaba'), nevada = top('Sierra Nevada de Santa Marta');
    expect(maestra).toBeGreaterThan(130); expect(blue).toBeGreaterThan(110); expect(orizaba).toBeGreaterThan(maestra); expect(nevada).toBeGreaterThan(maestra); expect(orizaba).toBeGreaterThan(400);
  });
  it('leave the low countries low', () => {
    for (const [lon, lat] of [[-81.5, 27.5], [-89, 20.5], [-91, 30], [-83.8, 14.2]]) { const p = projectLonLat(lon, lat); expect(rangeHeight(p.x, p.z)).toBe(0); expect(mainHeight(p.x, p.z)).toBeLessThan(30); }
  });
  it('keep off the streets of every town', () => {
    for (const p of PORTS) { if (isIsle(p.id)) continue; const at = portPosition(p); for (let a = 0; a < 6.28; a += 0.5) for (const r of [0, 60, 120]) expect(rangeHeight(at.x + Math.cos(a) * r, at.z + Math.sin(a) * r)).toBeLessThan(1); }
  });
  it('are called once each, by day', () => {
    const w = { flags: {}, playerPos: { ...projectLonLat(-95.6, 19.3) }, isNight: () => false, weather: {} };
    expect(landfall({ ...w, flags: {}, isNight: () => true })).toBeNull(); expect(landfall({ ...w, flags: {}, weather: { fog: 1 } })).toBeNull();
    const names = []; for (let at; (at = landfall(w));) names.push(at.name); expect(names).toContain('Sierra Madre and the Pico de Orizaba'); expect(new Set(names).size).toBe(names.length);
  });
  it('change from wet to dry without a seam', () => {
    for (let x = 14000; x < 16000; x += 5) expect(Math.abs(drynessAt(x, 2600) - drynessAt(x + 5, 2600))).toBeLessThan(0.05);
  });
});
