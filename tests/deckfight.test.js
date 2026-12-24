import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { DeckFight, mettleOf } from '../src/sim/deckfight.js';
import { DuelState, STANCES } from '../src/sim/duel.js';

const fight = (a, b, k, o = {}) => new DeckFight({ mine: { crew: a, nerve: 60, skill: 1, ...o.mine }, theirs: { crew: b, nerve: 60, skill: 1, ...o.theirs }, front: 8, rng: new RNG(k + 3) });
function runs(a, b, o = {}, n = 40) {
  let won = 0, time = 0, down = 0, raids = 0, aid = 0;
  for (let k = 0; k < n; k++) { const f = fight(a, b, k, o); if (o.order) f.setOrder(o.order); let c = 0; while (f.broken == null && f.t < 400) { if (o.captain && (c += 0.05) > 2) { c = 0; f.captain(0, o.captain); } for (const e of f.update(0.05)) { raids += e.type === 'raider'; aid += e.type === 'aid'; } } won += f.broken === 1; time += f.t; down += f.losses(0).down; }
  return { won: won / n, time: time / n, down: down / n, raids: raids / n, aid: aid / n };
}
describe('the fight for the deck', () => {
  it('goes to numbers, heart and a captain who fights', () => {
    const even = runs(40, 40), more = runs(55, 40), few = runs(40, 52), led = runs(40, 52, { captain: 2 });
    expect(even.won).toBeGreaterThan(0.2); expect(even.won).toBeLessThan(0.8); expect(more.won).toBeGreaterThan(0.9); expect(few.won).toBeLessThan(0.2); expect(led.won).toBeGreaterThan(0.7);
    expect(runs(40, 40, { theirs: { nerve: 30 } }).won).toBeGreaterThan(even.won + 0.1); expect(even.time).toBeGreaterThan(20); expect(even.time).toBeLessThan(120);
    expect(few.raids).toBeGreaterThan(1); expect(more.raids).toBe(0); expect(more.aid).toBeGreaterThan(1);
  });
  it('is over sooner if you press, and costs less time than it saves if you hold', () => { expect(runs(60, 60, { order: 'press' }).time).toBeLessThan(runs(60, 60).time); expect(runs(60, 60, { order: 'hold' }).time).toBeGreaterThan(runs(60, 60).time * 1.4); });
  it('counts every man, and knows the old hands by name', () => {
    const f = fight(20, 40, 1, { mine: { hands: [{ name: 'Ned Pike', trade: 'Fighter', skill: 4 }, { name: 'Moll Flood', trade: 'Topman', skill: 2 }] } }), told = []; while (f.broken == null) for (const e of f.update(0.05)) if (e.type === 'down' && e.name) told.push(e.name);
    const l = f.losses(0); expect(l.dead + l.wounded).toBe(l.down); expect(f.standing(0) + l.down).toBe(20); expect(l.named.map((n) => n.name).sort()).toEqual(told.sort());
    const g = fight(30, 10, 2), before = g.standing(1), n = g.grenado(); expect(n).toBeGreaterThan(0); expect(g.standing(1)).toBe(before - n);
  });
  it('survives a save in the middle, pairs and all', () => {
    const f = fight(30, 30, 5); for (let i = 0; i < 200; i++) f.update(0.05); const g = DeckFight.from(f.serialize(), new RNG(1)); expect(g.report()).toEqual(f.report()); const p = g.pairs.find(Boolean); expect(g.men).toContain(p.a); for (let i = 0; i < 400 && g.broken == null; i++) g.update(0.05); expect(g.t).toBeGreaterThan(f.t);
  });
  it('gives traders less stomach for it than the navy, and less again in a shattered hull', () => { expect(mettleOf({ kind: 'merchant' }).nerve).toBeLessThan(mettleOf({ kind: 'navy' }).nerve); expect(mettleOf({ kind: 'navy', hull: 20, hullMax: 100 }).nerve).toBeLessThan(mettleOf({ kind: 'navy', hull: 100, hullMax: 100 }).nerve); });
});
describe('the line of a blow', () => {
  const duel = (o = {}, k = 1) => { const r = new RNG(k); return new DuelState({ enemy: { skill: 6, hp: 100, ...o }, rng: () => r.next() }); }, strike = (d, s, heavy = false) => { d.beginEnemyAttack(); Object.assign(d.enemy, { telegraphStance: s, windup: 0.01, feint: false, heavy }); };
  it('is parried only on the line it comes down', () => {
    const a = duel(); strike(a, 'left'); a.setGuard('left'); a.parry(); a.update(0.02); expect(a.player.parries).toBe(1); expect(a.player.hp).toBe(100);
    const b = duel(); strike(b, 'left'); b.setGuard('right'); b.parry(); b.update(0.02); expect(b.player.parries).toBe(0); expect(b.player.hp).toBeLessThan(100); expect(b.parry()).toBe(false);
  });
  it('goes through a guard when it is a heavy one, but not through a parry', () => {
    const a = duel(); strike(a, 'high', true); a.setGuard('high'); a.update(0.02); expect(a.player.hp).toBeLessThan(100); expect(a.player.guardBroken).toBeGreaterThan(0);
    const b = duel(); strike(b, 'high', true); b.setGuard('high'); b.parry(); b.update(0.02); expect(b.player.hp).toBe(100);
  });
  it('beats a player who parries at everything without looking', () => {
    let won = 0; for (let k = 0; k < 60; k++) { const r = new RNG(k + 1), d = new DuelState({ enemy: { skill: 6, hp: 98 }, rng: () => r.next() }); while (d.active && d.time < 180) { if (d.enemy.attackQueued) { if (d.enemy.windup < 0.25 && d.player.parryTimer <= 0) d.parry(); } else if (d.player.recover <= 0 && d.player.stamina > 30) d.attack(STANCES[Math.floor(r.next() * 5)]); d.update(1 / 30); } won += d.outcome === 'win'; }
    expect(won / 60).toBeLessThan(0.25);
  });
  it('can come from somebody else entirely', () => {
    const a = duel(); expect(a.sendRaider('left')).toBe(true); a.setGuard('left'); let met = null; for (let i = 0; i < 60; i++) for (const e of a.update(0.02)) if (e.type.startsWith('raider') && e.type !== 'raider') met = e; expect(met).toMatchObject({ type: 'raiderMet', how: 'beaten' });
    const b = duel(); b.sendRaider('left'); b.setGuard('right'); met = null; for (let i = 0; i < 60; i++) for (const e of b.update(0.02)) if (e.type === 'raiderHit') met = e; expect(met).toBeTruthy();
  });
});
