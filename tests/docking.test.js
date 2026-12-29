import { describe, it, expect } from 'vitest';
import { Game } from '../src/game/game.js';
import { PORTS } from '../src/sim/content.js';
import { portPosition } from '../src/sim/geography.js';
import { generateTownLayout } from '../src/render/port.js';

describe('docking', () => {
  const layouts = new Map(PORTS.map((p) => [p.id, generateTownLayout(p)]));
  const game = { world: { ports: Object.fromEntries(PORTS.map((p) => [p.id, p])) }, layoutFor: (id) => layouts.get(id) };
  const reach = (x, z) => Game.prototype.portInReach.call(game, x, z)?.id;
  it.each(PORTS.map((p) => [p.id, p]))('offers %s from its own harbour mouth', (id, p) => {
    const c = portPosition(p); expect(reach(c.x + 60, c.z + layouts.get(id).islandRadius * 1.25)).toBe(id);
  });
  it('offers nothing in open water', () => { expect(reach(-99999, -99999)).toBeUndefined(); });
});
