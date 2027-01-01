import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { governorMissions } from '../src/sim/quests.js';
import { strangers } from '../src/sim/settlements.js';

describe('missions offered at the seat of power', () => {
  it('never offers the same errand twice, anywhere, on any day', () => {
    const w = new World({ seed: 11 });
    for (let day = 0; day < 6; day++) for (const p of Object.values(w.ports)) {
      w.time.totalDays = day; const m = governorMissions(w, p.id).map((q) => q.template);
      expect(new Set(m).size, `${p.id} day ${day}: ${m}`).toBe(m.length); expect(m.length).toBe(strangers(p) ? 1 : 3);
    }
  });
});
