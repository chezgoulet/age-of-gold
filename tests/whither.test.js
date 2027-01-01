import { describe, it, expect } from 'vitest';
import { whither } from '../src/sim/quests.js';

describe('the way to a commission', () => {
  it('is given by the compass and in round yards', () => { expect(whither({ x: 0, z: 0 }, { x: -3000, z: 0 })).toEqual({ to: 'west', yards: 3300 }); expect(whither({ x: 0, z: 0 }, { x: 500, z: 500 }).to).toBe('north-east'); expect(whither({ x: 0, z: 0 }, { x: 0, z: -9 })).toEqual({ to: 'south', yards: 100 }); });
  it('is not given for a thing with no place', () => { expect(whither({ x: 0, z: 0 }, null)).toBe(null); });
});
