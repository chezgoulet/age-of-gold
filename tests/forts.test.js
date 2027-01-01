import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { fortTick, reachOf, salvo, offing, FORT } from '../src/sim/forts.js';
import { portPosition, islandReach } from '../src/sim/geography.js';

const make = () => { const w = new World({ seed: 3, player: { name: 'T', nation: 'England' } }); w.giveStartingShip('sloop'); w.time.hour = 12; w.weather.storm = 0; w.entities = []; const p = w.ports.havana, q = portPosition(p); return { w, p, at: (n) => ({ x: q.x, z: q.z + islandReach(p) + n }) }; };
const guns = (w, at, s = 30) => { const out = []; for (let t = 0; t < s; t += 0.5) out.push(...fortTick(w, at, 0.5)); return out.filter((o) => o.port.id === 'havana'); };
describe('forts', () => {
  it('warn an enemy once and then mean it, and let a friend by', () => { const { w, at } = make(); w.politics.reputations.Spain = -60; const f = guns(w, at(80)); expect(f[0].warn).toBe(true); expect(f.slice(1).length).toBeGreaterThan(0); expect(f.slice(1).every((x) => !x.warn)).toBe(true); expect(guns(w, at(600)).length).toBe(0); w.politics.reputations.Spain = 60; w._forts = {}; expect(guns(w, at(80)).length).toBe(0); });
  it('see less by night, and not at all when burnt', () => { const { w, p } = make(), day = reachOf(w, p); w.time.hour = 23; expect(reachOf(w, p)).toBeLessThan(day / 2); (w.flags.burned ||= {})[p.id] = 1; expect(reachOf(w, p)).toBe(0); });
  it('fire on pirates', () => { const { w, at } = make(); w.politics.reputations.Spain = 60; const a = at(90), e = w.ai.spawnShip({ kind: 'pirate', nation: 'Pirate', ...a }); expect(guns(w, at(700)).some((o) => o.entity === e)).toBe(true); });
  it('hit a still ship near by more than a fast one far off', () => { const { w, p } = make(); let near = 0, far = 0; for (let i = 0; i < 400; i++) { near += salvo(w, p, { range: 10, speed: 0 }).hits; far += salvo(w, p, { range: FORT.reach, speed: 9 }).hits; } expect(near).toBeGreaterThan(far * 2); });
});
