import { describe, it, expect } from 'vitest';
import { STRIDES, PLANTED, tread, landing, strideFor, climbPhase, closeRungs, rungAt, Errand, watchBill, berth, furlOf, canvasFor, daring, minding, safeCanvas, sailShown, canvasPower } from '../src/sim/topmen.js';
import { restingPlace } from '../src/sim/deckfight.js';
import { galeStrain, stormWind } from '../src/sim/hurricane.js';
import { netsFor, NETS } from '../src/render/aloft.js';
import { World } from '../src/sim/world.js';

const ship = (kind, mode = 'trade', id = 1) => ({ id, kind, ai: { mode }, sails: 1 });
const blow = (e, wind, secs, force = 0) => { for (let t = 0; t < secs; t += 0.5) minding(e, { windSpeed: wind, force }, 0.5); return e; };
describe('canvas carried in a gale', () => {
  it('is all of it in a breeze, and less as it freshens', () => {
    const e = ship('merchant'); expect(canvasFor(e, { windSpeed: 14 })).toBe(1); expect(canvasFor(e, { windSpeed: 38 })).toBe(0.5); expect(canvasFor(e, { windSpeed: 30 })).toBeLessThan(1);
    for (const w of [10, 26, 30, 34, 44]) expect(galeStrain(w, safeCanvas(w))).toBeCloseTo(0);
  });
  it('is shortened in good time by a careful captain, who keeps his sails', () => { const e = blow(ship('merchant'), 12, 5); expect(e.canvas).toBe(1); blow(e, 38, 60); expect(e.canvas).toBe(0.5); expect(e.sails).toBeGreaterThan(0.9); expect(sailShown(e)).toBe(1); });
  it('is carried too long by a bold one with a chase in hand, who loses some of it and then learns', () => {
    const e = ship('pirate', 'hunt', 3); expect(daring(e)).toBeGreaterThan(daring(ship('merchant', 'trade', 3)) + 0.4); blow(e, 12, 5); blow(e, 38, 90); expect(e.canvas).toBeGreaterThan(0.5); expect(e.sails).toBeLessThan(0.9);
    blow(e, 38, 900); expect(e.canvas).toBe(0.5); expect(e.sails).toBeLessThan(0.6); expect(e.sails).toBeGreaterThan(0.25);
  });
  it('comes off nearly altogether in a hurricane, and is set again when it is over', () => { const e = blow(ship('merchant'), 40, 60, 0.8); expect(e.canvas).toBe(0.25); blow(e, 12, 90); expect(e.canvas).toBe(1); });
  it('does not flap in and out on a wavering wind', () => { const e = blow(ship('merchant', 'trade', 2), 29.5, 80); let n = 0; for (let t = 0; t < 600; t++) if (minding(e, { windSpeed: 29.5 + Math.sin(t / 9) }, 1)) n++; expect(n).toBeLessThan(2); });
  it('tells in the speed of every ship on the sea', () => {
    const run = (storm) => { const w = new World({ seed: 5, player: { name: 'x', specialty: 'Navigation', nation: 'England' } }); w.giveStartingShip?.(); w.playerPos = { x: 9000, z: 100 }; w.weather.hurricane = null; const e = w.ai.spawnShip({ kind: 'merchant', nation: 'England', x: 9300, z: 400 }); e.id = 1; e.ai.mode = 'trade'; for (let i = 0; i < 240; i++) { Object.assign(w.weather, { windSpeed: storm ? stormWind(1) : 24, storm: 0, force: 0 }); w.ai.update(0.25); } return e; };
    const fair = run(false), foul = run(true); expect(foul.canvas).toBeLessThan(fair.canvas); expect(foul.speed / canvasPower(foul.canvas)).toBeGreaterThan(0); expect(canvasPower(0.5)).toBeGreaterThan(0.5); expect(canvasPower(0.5)).toBeLessThan(0.75);
  });
  it('shows courses in first and topsails last', () => { for (let s = 0; s < 2; s += 0.25) { expect(furlOf(s, 0, 3)).toBeGreaterThanOrEqual(furlOf(s, 1, 3)); expect(furlOf(s, 1, 3)).toBeGreaterThanOrEqual(furlOf(s + 0.25, 1, 3)); } expect(furlOf(2, 0, 3) + furlOf(2, 1, 3) + furlOf(2, 2, 3)).toBe(0); expect(furlOf(0, 1, 2)).toBe(1); });
});

describe('men aloft', () => {
  it('stand on a rung with every planted foot, whatever the ship', () => {
    for (const gap of [0.29, 0.34, 0.4, 0.46, 0.55, 0.62]) for (const size of [0.95, 1.08]) {
      const rungs = Array.from({ length: 30 }, (_, i) => 3 + i * gap), i = strideFor(gap, size), S = STRIDES[i]; let worst = 0;
      for (let y = 4; y < 4 + gap * 9; y += 0.01) { const u = climbPhase(rungs, y, S, size), feet = [[u, S.gather ? S.rise / 2 : 0], [u - 0.5, 0]]; for (const [v, up] of feet) { const w = v - Math.floor(v); if (w > PLANTED) continue; const at = rungAt(rungs, y + (tread(v, S.rise) + up) * size); worst = Math.max(worst, Math.abs(at - Math.round(at)) * gap); } }
      expect(worst, `${gap} ${size}`).toBeLessThan(0.05);
    }
    expect(landing(STRIDES[0])).toBeGreaterThan(0.3);
  });
  it('never have to step further than a man can', () => { for (const [name, H] of Object.entries(NETS)) for (const sy of [0.63, 1, 1.32, 1.84]) for (const n of Object.values(netsFor(name, Object.keys(H).filter((k) => k !== 'off'), sy))) for (const { rungs, line } of Object.values(n.nets)) { for (let i = 1; i < rungs.length; i++) { const g = (rungs[i] - rungs[i - 1]) * sy; expect(g, `${name} ${sy}`).toBeGreaterThan(0.15); expect(g, `${name} ${sy}`).toBeLessThan(0.75); } expect(rungs[rungs.length - 1]).toBeLessThan(line[line.length - 1][0] + 0.8); } });
  it('climb, work and come home by the way they went', () => {
    const e = new Errand([{ kind: 'mount', len: 1 }, { kind: 'climb', len: 8 }, { kind: 'shift', len: 3 }], { work: 5 }); let t = 0, y = 0, worked = 0;
    while (e.at !== 'home' && t < 200) { e.update(0.05); t += 0.05; y = Math.max(y, e.i); if (e.at === 'working') { worked += 0.05; expect(e.i).toBe(2); expect(e.s).toBeCloseTo(3); } } expect(worked).toBeCloseTo(5, 0); expect(t).toBeGreaterThan(20); expect(t).toBeLessThan(60); expect([e.i, e.s]).toEqual([0, 0]);
    const f = new Errand([{ kind: 'climb', len: 8 }], { work: 1 }); while (f.at !== 'coming') f.update(0.1); f.again(2); expect(f.at).toBe('going');
  });
  it('share the yards evenly, a clear metre apart', () => { const b = watchBill(8, ['fore', 'main']); for (const y of ['fore', 'main']) for (const s of [-1, 1]) expect(b.filter((q) => q.yard === y && q.side === s).length).toBe(2); expect(berth(6, 0, 2)).toBeGreaterThan(berth(6, 1, 2) + 0.75); expect(berth(2, 3, 4)).toBeGreaterThan(0.7); });
  it('get another ratline between where a great ship has them a yard apart', () => { expect(closeRungs([0, 1, 2], 1)).toEqual([0, 0.5, 1, 1.5, 2]); expect(closeRungs([0, 1, 2], 0.5)).toEqual([0, 1, 2]); });
});

describe('the fallen', () => {
  it('lie apart, on the level, and out of the captains way', () => {
    let k = 1; const rnd = () => (k = (k * 16807) % 2147483647) / 2147483647, floorAt = (x) => (x > 1 ? 3 : 1), bodies = [], keep = [{ x: -1.5, z: 0 }]; for (let i = 0; i < 6; i++) bodies.push(restingPlace({ x: 0, z: 0 }, { rnd, floorAt, bodies, keep }));
    for (const b of bodies) { expect(b.y).toBe(1); expect(Math.hypot(b.x, b.z)).toBeLessThan(1.4); expect(Math.hypot(b.x + 1.5, b.z)).toBeGreaterThan(0.5); } let near = 9; bodies.forEach((a, i) => bodies.slice(0, i).forEach((b) => { near = Math.min(near, Math.hypot(a.x - b.x, a.z - b.z)); })); expect(near).toBeGreaterThan(0.3);
  });
});
