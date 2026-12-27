import { describe, it, expect } from 'vitest';
import { ShipBody, STEERAGE } from '../src/render/ship.js';
const run = (heading, sailState, wind = 3) => { const b = new ShipBody({ x: 0, z: 0, heading, classId: 'frigate' }); Object.assign(b, { sailPct: 0.6, hullPct: 0.2, mastDown: true, sailState }); for (let i = 0; i < 900; i++) b.update(1 / 30, { wind: { dir: 0, speed: wind }, ocean: null }); return b.speed; };
describe('a crippled ship in light airs', () => {
  it('still creeps towards harbour', () => { expect(run(0.9, 2)).toBeGreaterThan(STEERAGE * 0.95); });
  it('does not sail into the eye of the wind, or with nothing set', () => { expect(run(0.1, 2)).toBeLessThan(1); expect(run(0.9, 0)).toBeLessThan(0.2); });
});
