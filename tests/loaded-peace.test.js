import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';

describe('a career opened beside an enemy', () => {
  it('gives a breathing space before the first tick, not only after it', () => {
    const w = new World({ seed: 5, eraId: '1680', nation: 'England', captainName: 'Test' });
    w.giveStartingShip?.('sloop');
    expect(w.ai.encounterCooldown).toBeGreaterThan(30);
    w.ai.encounterCooldown = 0; // the peace had run out when the log was written
    const again = World.deserialize(JSON.parse(JSON.stringify(w.serialize())));
    expect(again.ai.encounterCooldown).toBeGreaterThan(30);
  });
});
