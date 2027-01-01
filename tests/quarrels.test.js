import { describe, it, expect } from 'vitest';
import { seeksFight, christen } from '../src/sim/ai.js';

describe('who begins a fight at sea', () => {
  it('is never a trader', () => { for (const kind of ['merchant', 'smuggler', 'immigrant', 'treasure']) expect(seeksFight({ kind })).toBe(false); });
  it('is a man-of-war, a pirate or somebody with a grudge', () => { for (const kind of ['navy', 'pirate', 'nemesis', 'raiders']) expect(seeksFight({ kind })).toBe(true); });
});
describe('the name of a ship', () => { it('is in the tongue of her owners', () => { expect(christen('France', 0)).toBe('Le Soleil'); expect(christen('Spain', 0.99)).toBe('San Martín'); expect(christen('Nowhere', 0)).toBe('Revenge'); }); });
