import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { captureNemesis, decideFate, fateTick, captives, captiveOffers, petition, intercepted, isLoose, raidTarget } from '../src/sim/fates.js';
import { factionsAtWar, politicsTick, spawnSpecial } from '../src/sim/politics.js';
import { portTick } from '../src/sim/economy.js';
import { retirementSummary } from '../src/sim/player.js';

const make = (seed = 4) => { const w = new World({ seed, eraId: '1680', player: { name: 'T', specialty: 'Navigation', nation: 'England' } }); w.giveStartingShip('brig'); w.ship.crew = 60; w.playerPos = { x: 3400, z: 400 }; w.player.gold = 20000; return w; };

describe('the fate of a beaten nemesis', () => {
  it('can still be ransomed when his own nation would hang you, for less, through somebody else', () => {
    const w = make(); captureNemesis(w, 'raymondo'); const nation = 'Spain', open = w.unwelcome.bind(w), other = Object.values(w.ports).find((p) => p.isPort && p.owner === 'France');
    const full = captiveOffers(w, Object.values(w.ports).find((p) => p.isPort && p.owner === nation))[0].gold; w.unwelcome = (p) => p.owner === nation || open(p);
    const o = captiveOffers(w, other); expect(o.map((x) => x.fate)).toEqual(['tried', 'brokered']); expect(o[1].gold).toBeLessThan(full);
    const gold = w.player.gold; expect(decideFate(w, 'raymondo', 'brokered').ok).toBe(true); expect(w.player.gold).toBe(gold + o[1].gold); expect(w.nemesisState.raymondo.fate).toBe('ransomed');
  });
  it('hangs him for head money and the thanks of the court, and for good', () => {
    const w = make(); captureNemesis(w, 'black_bart'); const at = Object.values(w.ports).find((p) => p.isPort && p.owner === 'France'); w.flags.atPort = at.id; const o = captiveOffers(w, at).find((x) => x.fate === 'tried'), gold = w.player.gold, love = (w.politics.reputations.France ?? 0);
    expect(o.gold).toBeGreaterThan(500); decideFate(w, 'black_bart', 'tried'); expect(w.player.gold).toBe(gold + o.gold); expect((w.politics.reputations.France ?? 0)).toBeGreaterThan(love); w.time.totalDays += 900; fateTick(w); expect(isLoose(w.nemesisState.black_bart)).toBe(false);
  });
  it('takes him prisoner, pays his ransom once, and sends him back with a grudge', () => {
    const w = make(); expect(captureNemesis(w, 'raymondo')).toBe(true); expect(captureNemesis(w, 'raymondo')).toBe(false); expect(captives(w).map((n) => n.id)).toEqual(['raymondo']);
    const home = Object.values(w.ports).find((p) => p.owner === 'Spain' && p.isPort), foe = Object.values(w.ports).find((p) => p.owner === 'England' && p.isPort);
    expect(captiveOffers(w, home)[0].fate).toBe('ransomed'); expect(captiveOffers(w, foe)[0].fate).toBe('tried');
    const gold = w.player.gold, r = decideFate(w, 'raymondo', 'ransomed'); expect(w.player.gold).toBe(gold + r.gold); expect(r.gold).toBeGreaterThan(2000); expect(decideFate(w, 'raymondo', 'ransomed').ok).toBe(false);
    const st = w.nemesisState.raymondo; expect(isLoose(st)).toBe(false); w.time.totalDays = st.returnDay + 1; fateTick(w); expect(isLoose(st)).toBe(true); expect(st.defeated).toBe(true);
    w.ai.updateNemeses(); const e = w.entities.find((x) => x.nemesisId === 'raymondo'); expect(e.hullMax).toBeGreaterThan(0); expect(captureNemesis(w, 'raymondo')).toBe(true); expect(st.first).toBe(false);
  });
  it('keeps the dead dead, and tells it at the end', () => {
    const w = make(); captureNemesis(w, 'montalban'); decideFate(w, 'montalban', 'killed'); for (let i = 0; i < 900; i++) { w.time.totalDays++; fateTick(w); } expect(isLoose(w.nemesisState.montalban)).toBe(false); expect(retirementSummary(w).narrative).toMatch(/Montalban died by your hand/);
  });
  it('lets some prisoners escape, and more from an unhappy ship', () => {
    const run = (morale) => { let n = 0; for (let s = 0; s < 60; s++) { const w = make(s + 1); w.ship.morale = morale; captureNemesis(w, 'mendoza'); for (let d = 0; d < 120; d++) { w.time.totalDays++; fateTick(w); if (w.nemesisState.mendoza.fate === 'escaped') { n++; break; } } } return n; };
    const happy = run(90), sour = run(5); expect(sour).toBeGreaterThan(happy); expect(happy).toBeLessThan(25);
  });
});

describe('setting the world moving', () => {
  const arrive = (w, e) => { e.alive && w.applySpecialArrival(e); e.alive = false; };
  it('sends real ships for each petition, and charges for them', () => {
    const w = make(), port = Object.values(w.ports).find((p) => p.owner === 'England' && p.isPort); w.politics.wars = []; w.addReputation('England', 60);
    for (const kind of ['raid', 'troops', 'settlers', 'war']) { const g = w.player.gold, r = petition(w, port, kind); expect(r.ok, `${kind} ${r.reason}`).toBe(true); expect(w.player.gold).toBeLessThan(g); expect(w.entities).toContain(r.entity); }
    const goal = w.ports[w.entities.find((e) => e.kind === 'pirate' && e.sponsored).goalPort]; expect(goal.owner).not.toBe('England'); expect(raidTarget(w, port).owner).not.toBe('England');
  });
  it('starts the war only when the dispatch lands', () => {
    const w = make(); w.politics.wars = []; const goal = Object.values(w.ports).find((p) => p.owner === 'France' && p.isPort), e = spawnSpecial(w, 'war_declaration', 'England', null, { goal, foe: 'France', force: true });
    expect(factionsAtWar(w, 'England', 'France')).toBe(false); expect(intercepted(w, e)).toMatch(/stay at peace/); arrive(w, e); expect(factionsAtWar(w, 'England', 'France')).toBe(true);
  });
  it('makes settlers count for longer than a day', () => {
    const w = make(), port = Object.values(w.ports).find((p) => p.isPort && p.wealth <= 3), was = port.wealth; w.applySpecialArrival({ kind: 'immigrant', goalPort: port.id }); portTick(port, 1, w); expect(port.wealth).toBeGreaterThan(was + 0.4);
  });
  it('keeps every empire on the map through ten hours of politics', () => {
    for (const seed of [1, 2, 3]) { const w = make(seed); for (let i = 0; i < 9000; i++) { politicsTick(w, 0.35); for (const e of w.entities.filter((x) => x.special)) arrive(w, e); w.entities = w.entities.filter((x) => x.alive); }
      for (const n of ['England', 'France', 'Spain', 'Netherlands']) expect(Object.values(w.ports).filter((p) => p.owner === n && p.isPort).length, `${n} seed ${seed}`).toBeGreaterThan(0); }
  });
});
