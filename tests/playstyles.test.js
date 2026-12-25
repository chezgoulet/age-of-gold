// Five ways to a great name, each played out as a whole career: the leagues are
// sailed, the hands fed and paid, and every fight, duel and landing can be lost.
import { describe, it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { runPlaystyle, allPlaystyles, endingMatrix } from '../src/sim/playstyles.js';
import { World } from '../src/sim/world.js';
import { trade } from '../src/sim/economy.js';
import { borrow, repay, debtTick, deposit, withdraw, victual, victualOffer } from '../src/sim/economy.js';
import { crewTick, hireCrew, storesDays } from '../src/sim/crew.js';
import { localErrand, acceptQuest } from '../src/sim/quests.js';
import { shipwreck } from '../src/sim/fates.js';
import { capturePort } from '../src/sim/politics.js';

const make = () => { const w = new World({ seed: 5 }); w.giveStartingShip('brigantine'); w.flags.atPort = 'port_royale'; w.player.gold = 20000; return w; };

describe('five careers on three difficulties', () => {
  const rows = []; for (const style of allPlaystyles()) for (const d of ['easy', 'normal', 'hard']) for (const seed of d === 'hard' ? [1, 2, 3, 4, 5, 6, 7, 8] : [1, 2, 3, 4]) rows.push(runPlaystyle(style, d, seed));
  if (process.env.CAREERS_OUT) writeFileSync(process.env.CAREERS_OUT, rows.map((r) => JSON.stringify(r)).join('\n'));
  const of = (style, d) => rows.filter((r) => r.style === style && r.difficulty === d), years = (r) => r.nights / 45;
  it('can each reach the top of the roll, on every difficulty', () => { for (const s of allPlaystyles()) for (const d of ['easy', 'normal', 'hard']) expect(Math.max(...of(s, d).map((r) => r.fame)), `${s}/${d}`).toBeGreaterThanOrEqual(110); });
  it('take years, and are not over before the captain has aged', () => { for (const r of rows) expect(years(r), `${r.style}/${r.difficulty}/${r.seed}`).toBeGreaterThan(r.difficulty === 'easy' ? 0.8 : 1); });
  it('have no single best way: the quickest is not out of sight of the slowest', () => {
    const mean = allPlaystyles().map((s) => of(s, 'normal').reduce((n, r) => n + years(r), 0) / 4); expect(Math.max(...mean) / Math.min(...mean)).toBeLessThan(9);
  });
  it('get harder with the setting', () => { const all = (d) => rows.filter((r) => r.difficulty === d), lost = (d) => all(d).reduce((n, r) => n + r.fights.lost, 0) / all(d).reduce((n, r) => n + r.fights.won, 0); expect(lost('hard')).toBeGreaterThan(lost('easy') * 2); });
  it('leave nobody in the gutter for good', () => { for (const s of allPlaystyles()) for (const d of ['easy', 'normal', 'hard']) expect(of(s, d).reduce((n, r) => n + r.mutinies, 0) / of(s, d).length, `${s}/${d}`).toBeLessThan(25); for (const r of rows) if (r.difficulty !== 'hard') expect(r.mutinies, `${r.style}/${r.difficulty}/${r.seed}`).toBeLessThan(25); }); // a hard privateer can still be broke for years: about one in ten passes 25
  it('are the same for the same seed', () => { expect(runPlaystyle('privateer', 'normal', 2)).toEqual(of('privateer', 'normal')[1]); });
}, 240000);

describe('what keeps a career honest', () => {
  it('moves the price while you are still buying, so a round trip loses money', () => {
    const w = make(), g0 = w.player.gold, few = w.ports.port_royale; const a = trade(w, 'port_royale', 'sugar', 5, 'buy'); const b = make(), c = trade(b, 'port_royale', 'sugar', 90, 'buy');
    expect(c.gold / c.qty).toBeGreaterThan(a.gold / a.qty); trade(w, 'port_royale', 'sugar', 5, 'sell'); expect(w.player.gold).toBeLessThan(g0); expect(few.market.sugar).toBeTruthy();
  });
  it('tires of the same story, and never of a new one', () => { const w = make(); w.player.fame = 0; const d = []; for (let i = 0; i < 12; i++) { const f = w.player.fame; w.awardFame(3, 'x', 'prize'); d.push(w.player.fame - f); } expect(d[0]).toBe(3); expect(d[11]).toBeLessThan(1); const f = w.player.fame; w.awardFame(8, 'rival'); expect(w.player.fame - f).toBeCloseTo(8); });
  it('has only so many seamen on a quay', () => { const w = make(); w.ship.crewMax = 400; w.ship.crew = 5; w.ports.port_royale.recruits = 12; expect(hireCrew(w, 20, 'port_royale').hired).toBe(12); expect(hireCrew(w, 5, 'port_royale').ok).toBe(false); });
  it('makes a famous name hard to make louder, harder still on the hard setting, and spares the great deeds', () => {
    const worth = (difficulty, fame, kind) => { const w = new World({ seed: 1, difficulty, player: { name: 'T', nation: 'England' } }); w.player.fame = fame; w.awardFame(4, 'x', kind); return w.player.fame - fame; };
    expect(worth('normal', 40, 'prize')).toBe(4); expect(worth('normal', 100, 'prize')).toBeLessThan(2); expect(worth('hard', 100, 'prize')).toBeLessThan(worth('easy', 100, 'prize')); expect(worth('hard', 100)).toBe(4);
  });
  it('leaves men in a taken town, and warns the others', () => { const w = make(); w.ship.crew = 70; const g = w.ports.cartagena.garrison; capturePort(w, 'santa_marta', 'England', { player: true }); expect(w.ship.crew).toBeLessThan(70); expect(w.ports.cartagena.garrison).toBeGreaterThan(g); });
});

describe('food and money', () => {
  it('sells stores that the crew then eat, and the cook goes to the hold when they run low', () => {
    const w = make(); w.ship.crew = 60; w.ship.food = 1; w.rng.next = () => 0.99; const o = victualOffer(w, 'port_royale', 90); expect(o.tons).toBeGreaterThan(3); expect(victual(w, 'port_royale', 90).ok).toBe(true); expect(storesDays(w.ship, w.modifiers)).toBeGreaterThan(85);
    w.ship.food = 0; w.ship.cargo.food = 20; crewTick(w, 1, 8); expect(w.ship.food).toBeGreaterThan(0); expect(w.ship.cargo.food).toBeLessThan(20);
  });
  it('warns once when they run short', () => { const w = make(); let n = 0; w.events.on('stores', () => n++); w.ship.crew = 60; w.ship.food = 5; crewTick(w, 1, 8); crewTick(w, 1, 8); expect(n).toBe(1); });
  it('lends against a name and remembers a bad debt', () => {
    const w = make(); w.player.gold = 0; const o = borrow(w, 'port_royale'); expect(w.player.gold).toBe(o.sum); expect(borrow(w, 'port_royale').ok).toBe(false); w.player.gold = 5000; expect(repay(w).ok).toBe(true); expect(w.player.gold).toBe(5000 - o.owed);
    borrow(w, 'port_royale'); w.player.gold = 100; const rep = w.reputation('England'); w.time.totalDays += 31; debtTick(w); expect(w.player.debt).toBe(null); expect(w.player.gold).toBe(40); expect(w.reputation('England')).toBeLessThan(rep); expect(borrow(w, 'port_royale').ok).toBe(false);
  });
  it('keeps deposits out of the wreck', () => { const w = make(); deposit(w, 15000); expect(w.player.gold).toBe(5000); shipwreck(w, w.ports.havana); expect(w.player.gold).toBe(3500); withdraw(w, 1e9); expect(w.player.gold).toBe(18500); expect(withdraw(w, 1).ok).toBe(false); });
  it('always has a letter to carry', () => { const w = make(); w.quests.available = []; const q = localErrand(w, 'port_royale'); expect(q.type).toBe('delivery'); expect(localErrand(w, 'port_royale').id).toBe(q.id); expect(acceptQuest(w, q.id).ok).toBe(true); });
  it('lets a crew that is fed and paid get over a bad month', () => { const w = make(); w.ship.morale = 35; w.ship.food = 200; w.rng.next = () => 0.99; for (let i = 0; i < 40; i++) crewTick(w, 1, 8); expect(w.ship.morale).toBeGreaterThan(50); });
});

describe('all endings are reachable', () => {
  it('produces revenge, family, romance, retirement and failure epilogues', () => {
    const endings = endingMatrix();
    console.log(Object.entries(endings).map(([k, v]) => `${k}: ${v.ending} — ${v.narrative.slice(0, 90)}`).join('\n'));
    expect(endings.revenge.ending).toBe('revenge');
    expect(endings.revenge.familyRescued).toHaveLength(4);
    expect(endings.family.ending).toBe('family');
    expect(endings.romance.ending).toBe('romance');
    expect(endings.retirement.ending).toBe('retirement');
    expect(endings.failure.ending).toBe('failure');
    for (const e of Object.values(endings)) expect(e.narrative.length).toBeGreaterThan(30);
  });
});
