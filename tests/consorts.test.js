import { describe, it, expect } from 'vitest';
import { keepStation, stationOf, Consorts } from '../src/game/consorts.js';
const sail = (turn, secs = 90) => { const lead = { x: 0, z: 0, heading: 0, speed: 9, length: 26 }, e = { classId: 'brig', x: -60, z: -200, heading: 1, way: 2 }; let d = 0; for (let i = 0; i < secs * 20; i++) { lead.heading += turn * 0.05; lead.x += Math.sin(lead.heading) * 9 * 0.05; lead.z += Math.cos(lead.heading) * 9 * 0.05; d = keepStation(e, lead, 0, 0.05); } return { d, e, lead }; };
describe('ships in company', () => {
  it('make up lost ground and hold station, straight or turning', () => { const s = sail(0); expect(s.d).toBeLessThan(25); expect(Math.cos(s.e.heading - s.lead.heading)).toBeGreaterThan(0.95); expect(sail(0.04).d).toBeLessThan(60); });
  it('have posts clear of the captain and of each other', () => { const lead = { x: 0, z: 0, heading: 0.7, speed: 0, length: 40 }, P = [0, 1, 2].map((i) => stationOf(lead, i, 40)); P.push(lead); for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) expect(Math.hypot(P[i].x - P[j].x, P[i].z - P[j].z)).toBeGreaterThan(70); });
  it('stand out of the view between the captain and the camera', () => {
    const g = { body: { x: 0, z: 0 }, scene: { activeCamera: { globalPosition: { x: 0, z: -60 } } } }, c = new Consorts(g), e = { classId: 'brig', x: 2, z: -50 }; for (let i = 0; i < 300; i++) c.clearView(e, 1 / 60);
    expect(Math.abs(e.x)).toBeGreaterThan(25); const far = { classId: 'brig', x: 80, z: -50 }; c.clearView(far, 1); expect(far.x).toBe(80);
  });
  it('draw fire only when nearer than the captain, and not once ordered off', () => {
    const near = { x: 20, z: 0, hull: 90, hullMax: 100 }, g = { world: { fleet: [near] }, body: { x: 200, z: 0 }, fleetOrder: 'engage' }, c = new Consorts(g); expect(c.target({ x: 0, z: 0 })).toBe(near); g.fleetOrder = 'hold'; expect(c.target({ x: 0, z: 0 })).toBe(null); g.fleetOrder = 'engage'; near.hull = 20; expect(c.target({ x: 0, z: 0 })).toBe(null);
  });
});
