import { describe, it, expect } from 'vitest';
import { country, LIFE, WAYS, GAME, shotChance, inSights, Jaguar } from '../src/sim/wilds.js';
import { TREASURES, CITIES } from '../src/sim/content.js';
import { RNG } from '../src/core/rng.js';
import fs from 'node:fs';

const cat = (seed = 'a', o = {}) => { const r = new RNG(seed, 'cat'); return new Jaguar(() => r.next(), o); };
/** Walk about for a while with some way of looking; returns every event. */
const visit = (j, look, secs = 180) => { const out = [], pos = { x: 0, z: 38 }; for (let t = 0; t < secs; t += 1 / 30) { pos.z = 32 + Math.sin(t / 9) * 6; out.push(...j.update(1 / 30, pos, look(t, pos, j))); } return out; };

describe('wild country', () => {
  it('stocks every treasure beach from the country it lies in', () => {
    const seen = new Set(TREASURES.map((t) => country(t.lat, t.lon))); for (const c of seen) expect(LIFE[c]).toBeTruthy(); expect(seen.size).toBeGreaterThanOrEqual(5);
    expect(country(10.4, -75.5)).toBe('main'); expect(country(30.5, -84)).toBe('florida'); expect(country(12.17, -68.97)).toBe('dry'); expect(country(18.5, -69.9)).toBe('greater'); expect(country(16.8, -62.2)).toBe('lesser'); expect(country(25.1, -76.2)).toBe('cays');
    for (const c of CITIES) expect(country(c.lat, c.lon)).toBe('main');
  });
  it('has manners and a model for every animal it names', () => {
    const body = { ibis: 'egret' }, files = fs.readdirSync('public/assets/world/fauna');
    for (const set of Object.values(LIFE)) for (const k of Object.keys(set)) if (k !== 'parrots') { expect(WAYS[k], k).toBeTruthy(); expect(files).toContain(`${body[k] || k}.glb`); }
    for (const w of Object.values(WAYS)) if (w.wing) expect(files).toContain(`${w.wing}.glb`);
  });
  it('rewards getting close before you fire', () => {
    expect(shotChance('deer', 8)).toBeGreaterThan(shotChance('deer', 25)); expect(shotChance('deer', 12)).toBeGreaterThan(shotChance('deer', 12, { running: true }) * 2); expect(shotChance('deer', 80)).toBe(0); expect(shotChance('agouti', 15)).toBeLessThan(shotChance('cow', 15));
  });
  it('shoots only what is in the sights, and never a turtle', () => {
    const a = { kind: 'deer', x: 0, z: 20 }, b = { kind: 'cow', x: 15, z: 10 }, t = { kind: 'turtle', x: 0, z: 5 };
    expect(inSights({ x: 0, z: 0 }, 0, [a, b, t]).beast).toBe(a); expect(inSights({ x: 0, z: 0 }, Math.PI, [a, b])).toBeNull(); expect(inSights({ x: 0, z: 0 }, 0, [{ ...a, dead: true }])).toBeNull(); expect(GAME.cow.food).toBeGreaterThan(GAME.goat.food);
  });
});

describe('the jaguar', () => {
  it('always coughs before it comes', () => { for (let i = 0; i < 20; i++) { const ev = visit(cat(`s${i}`), () => Math.PI).map((e) => e.kind), c = ev.indexOf('charge'); if (c >= 0) expect(ev.slice(0, c)).toContain('growl'); } });
  it('gets a man who never looks round, and leaves alone one who watches it', () => {
    let blind = 0, wary = 0; const face = (t, p, j) => (['stalk', 'charge'].includes(j.state) ? Math.atan2(j.x - p.x, j.z - p.z) : Math.PI);
    for (let i = 0; i < 20; i++) { blind += visit(cat(`b${i}`), () => Math.PI).filter((e) => e.kind === 'maul').length; wary += visit(cat(`b${i}`), face).filter((e) => e.kind === 'maul').length; }
    expect(blind / 20).toBeGreaterThan(0.8); expect(blind / 20).toBeLessThan(5); expect(wary).toBe(0);
  });
  it('can be turned at the last moment, by ear', () => {
    let n = 0, hurt = 0; for (let i = 0; i < 20; i++) { let at = 0; const j = cat(`q${i}`), ev = visit(j, (t, p, q) => { if (q.state !== 'charge') { at = t; return Math.PI; } return t - at > 0.35 ? Math.atan2(q.x - p.x, q.z - p.z) : Math.PI; }); n += ev.filter((e) => e.kind === 'charge').length; hurt += ev.filter((e) => e.kind === 'maul').length; }
    expect(n).toBeGreaterThan(10); expect(hurt / n).toBeLessThan(0.35);
  });
  it('does not come through a wall, and does not come back once shot at', () => {
    const j = cat('w'), pos = { x: 0, z: 36 }; let m = 0; for (let t = 0; t < 120; t += 1 / 30) m += j.update(1 / 30, pos, Math.PI, () => false).filter((e) => e.kind === 'charge').length; expect(m).toBe(0);
    const k = cat('x'); k.flee(); expect(visit(k, () => Math.PI).length).toBe(0);
  });
});
