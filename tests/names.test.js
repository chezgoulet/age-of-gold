import { expect, it } from 'vitest';
import { LEGENDS, NEMESES } from '../src/sim/content.js';

it('gives every rival and every legend a name and a ship of their own', () => {
  const all = [...NEMESES.map((n) => [n.name, n.flagshipName]), ...LEGENDS.map((l) => [l.name, l.shipName])];
  for (const k of [0, 1]) { const names = all.map((a) => a[k]).filter(Boolean); expect(new Set(names).size).toBe(names.length); }
  for (const [name] of all) expect(LEGENDS.filter((l) => l.name !== name && l.desc.includes(name))).toEqual([]);
});
