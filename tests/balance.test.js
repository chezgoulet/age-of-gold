// Statistical balance of the duel: bots of two abilities against captains of
// three, on every difficulty and with every starting specialty.
import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { DuelState, duelSkill } from '../src/sim/duel.js';
import { effectiveLoadout } from '../src/sim/weapons.js';
import { RNG } from '../src/core/rng.js';

function bout(du, rng, good) {
  let cd = 0, answered = false;
  for (let i = 0; i < 6000 && du.active; i++) {
    cd -= 0.05; const e = du.enemy;
    if (e.attackQueued && e.windup < (good ? 0.32 : 0.4) && e.windup > 0 && !answered) { answered = true; const r = rng.next(); if (r < (good ? 0.72 : 0.38)) { du.setGuard(e.telegraphStance); du.parry(); } else if (r < (good ? 0.85 : 0.5)) du.setGuard(e.telegraphStance); }
    if (!e.attackQueued) { answered = false; du.setGuard('mid'); }
    if (cd <= 0 && !(good && e.attackQueued) && du.player.stamina > (good ? 35 : 22)) {
      cd = (good ? 0.6 : 0.5) + rng.next() * (good ? 0.3 : 0.7); const s = ['high', 'mid', 'low', 'left', 'right'].filter((q) => q !== e.guard);
      if (good && rng.next() < 0.22 && e.guardBroken <= 0) { du.feint(); cd = 0.25; } else du.attack(s[Math.floor(rng.next() * 4)]);
    }
    du.update(0.05);
  }
  return du;
}
function rate(specialty, foe, difficulty, good, n = 120) {
  const w = new World({ seed: 3, player: { name: 'x', specialty, nation: 'England' } }); w.giveStartingShip('sloop'); const m = w.modifiers; let wins = 0, time = 0;
  for (let k = 0; k < n; k++) {
    const rng = new RNG(`${specialty}${k}${foe}`), du = bout(new DuelState({ player: { skill: duelSkill(w.player, m), stamina: m.stamina }, enemy: { skill: foe, hp: 105 }, difficulty, rng: rng.next.bind(rng), loadout: effectiveLoadout(w.player, m) }), rng, good);
    wins += du.outcome === 'win'; time += du.time;
  }
  return { win: wins / n, time: time / n };
}

describe('duel balance', () => {
  it('rewards skill at the keys, and punishes picking fights with masters', () => {
    expect(rate('Navigation', 3.5, 1, false).win).toBeGreaterThan(0.9);
    const even = rate('Navigation', 6, 1, false); expect(even.win).toBeGreaterThan(0.55); expect(even.win).toBeLessThan(0.97); expect(even.time).toBeGreaterThan(15);
    const master = rate('Navigation', 9, 1, false); expect(master.win).toBeLessThan(0.45); expect(rate('Navigation', 9, 1, true).win).toBeGreaterThan(master.win + 0.2);
  });
  it('gets harder with the difficulty setting', () => {
    const [e, n, h] = [0.75, 1, 1.25].map((d) => rate('Gunnery', 9, d, false).win); expect(e).toBeGreaterThan(n); expect(n).toBeGreaterThan(h);
  });
  it('makes Swordfighting the best start for a duellist without shutting out the rest', () => {
    const sword = rate('Swordfighting', 6, 1.25, false).win;
    for (const s of ['Navigation', 'Wit & Charm', 'Gunnery', 'Medicine']) { const r = rate(s, 6, 1.25, false).win; expect(sword, s).toBeGreaterThan(r); expect(r, s).toBeGreaterThan(0.3); }
  });
  it('does not pay to flail: rushed blows cost more and hurt less', () => {
    const d = new DuelState({ rng: () => 0.9 }); d.attack('high'); const a = d.enemy.hp, s = d.player.stamina; d.attack('low');
    expect(100 - a).toBeGreaterThan(a - d.enemy.hp); expect(s - d.player.stamina).toBeGreaterThan(100 - s);
  });
});
