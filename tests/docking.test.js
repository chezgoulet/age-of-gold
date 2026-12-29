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
    const c = portPosition(p), dock = layouts.get(id).points.dock;
    expect(reach(c.x + dock.x, c.z + dock.z + 80)).toBe(id);
    expect(reach(c.x + dock.x + 20, c.z + dock.z + 90)).toBe(id);
    // No prompt hundreds of yards offshore: the old island-radius trigger is gone.
    expect(reach(c.x + 60, c.z + layouts.get(id).islandRadius * 1.25)).toBeUndefined();
  });
  it('offers nothing in open water', () => { expect(reach(-99999, -99999)).toBeUndefined(); });
});
