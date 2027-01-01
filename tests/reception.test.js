import { it, expect } from 'vitest';
import { reception } from '../src/ui/reception.js';
import { PORTS } from '../src/sim/content.js';
const town = (id, owner, more = {}) => ({ id, owner, type: 'port', population: 2000, prosperity: 0.8, unrest: 0, ...more });
it('gives a crown more than one room, and a town its own', () => {
  for (const o of ['Spain', 'England', 'France', 'Netherlands']) { const ids = PORTS.filter((p) => p.nation === 'Spain').map((p) => p.id); expect(new Set(ids.map((id) => reception(town(id, o), false)[0])).size).toBeGreaterThan(2); }
});
it('shows the town in trouble, and the welcome you have earned', () => {
  expect(reception(town('havana', 'Spain', { blockade: true }), true)).toHaveLength(3); expect(reception(town('havana', 'Spain', { unrest: 0.6 }), false)[1]).toMatch(/window/); expect(reception(town('havana', 'Spain'), true).at(-1)).toMatch(/colder/);
  expect(reception(town('nevis', 'England', { population: 120 }), false)[0]).toMatch(/dirt floor|tent/);
});
