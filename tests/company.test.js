import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { SHIP_BY_ID } from '../src/sim/content.js';
import { musterHands } from '../src/sim/hands.js';
import { crewCasualties, setGoldCache } from '../src/sim/crew.js';
import { addPrizeToFleet, buyShip, sellPrize, switchFlagship } from '../src/sim/combat.js';
import { shiftFlag } from '../src/sim/fates.js';
import { Rising, accuse, answer, appoint, cruiseOdds, forHire, grievances, handled, homecoming, inCompany, maroon, postEffects, prizeCrew, robin, sendCruising, sendHands, setPost, signOn, strayRisk, troubleTick, fleetTick } from '../src/sim/company.js';

const make = (seed = 3) => { const w = new World({ seed, nation: 'England', era: '1680' }); w.giveStartingShip('brigantine'); w.player.gold = 9000; w.ship.crew = Math.min(60, w.ship.crewMax); w.ship.food = 60; musterHands(w.ship, w.rng); return w; };
const prize = (w, over = {}) => { addPrizeToFleet(w, { id: `p${w.fleet.length}`, classId: 'brig', name: `Prize ${w.fleet.length}`, crew: 20, ...over }); return w.fleet.at(-1); };
const sour = (w, m = 15, l = 30) => { w.ship.morale = m; for (const h of w.ship.hands) h.loyalty = l; };
const night = (w) => { w.time.totalDays += 1; return troubleTick(w, 1); };

describe('a mutiny', () => {
  it('is never the first anybody hears of it: a deputation, then a paper, then the night itself', () => {
    for (let s = 1; s < 25; s++) { const w = make(s), seen = []; for (let d = 0; d < 80 && !seen.includes('mutiny'); d++) { sour(w); const e = night(w); if (e) seen.push(e.type); } expect(seen, `seed ${s}`).toEqual(['deputation', 'robin', 'mutiny']); }
  });
  it('does not come to a ship that is content, nor to one with a thousand gold a hand in the cabin', () => {
    const w = make(); for (let d = 0; d < 200; d++) { w.ship.morale = 60; expect(night(w)).toBe(null); }
    const v = make(); v.player.gold = 99999; expect(setGoldCache(v, v.ship.crew * 1000).ok).toBe(true); expect(v.player.gold).toBe(99999 - v.ship.crew * 1000); for (let d = 0; d < 200; d++) { sour(v); expect(night(v)).toBe(null); }
    setGoldCache(v, 0); expect(v.player.gold).toBe(99999);
  });
  it('names the thing that is actually wrong', () => {
    const w = make(); expect(grievances(w)).toEqual([]); w.ship.owed = 2; expect(grievances(w)[0].id).toBe('unpaid'); w.ship.owed = 0; w.ship.food = 0; expect(grievances(w)[0].id).toBe('hungry'); w.ship.food = 60; crewCasualties(w.ship, 30, w.rng); expect(grievances(w)[0].id).toBe('bled');
  });
  it('can be bought off, promised off, and made worse by a promise nobody kept', () => {
    const mend = make(); mend.ship.owed = 1; sour(mend, 40); expect(night(mend).id).toBe('unpaid'); expect(answer(mend, 'unpaid', 'mend').ok).toBe(true); expect(mend.ship.owed).toBe(0); expect(mend.ship.morale).toBeGreaterThan(52);
    for (const keep of [true, false]) { const w = make(); w.ship.owed = 1; sour(w, 40); night(w); answer(w, 'unpaid', 'promise'); if (keep) w.ship.owed = 0; const before = w.ship.hands[0].loyalty; let e = null; for (let d = 0; d < 7; d++) e = night(w) || e; expect(e.type).toBe(keep ? 'kept' : 'broken'); expect(w.ship.hands[0].loyalty > before).toBe(keep); }
  });
});

describe('the round robin', () => {
  it('has clues that are true, that fit one hand only, and that a guesser cannot match', () => {
    let guess = 0, single = 0; const N = 200;
    for (let s = 0; s < N; s++) { const w = make(s); sour(w); const R = robin(w); expect(R.clues.length).toBeGreaterThan(0); expect(R.names).toContain(R.lead); expect(R.clues.some((c) => c.includes(R.lead))).toBe(false); if (R.clues.length === 1) single++; if (w.rng.pick(R.names) === R.lead) guess++; }
    expect(guess / N).toBeLessThan(0.35); expect(single / N).toBeLessThan(0.1);
  });
  it('rewards the right name and punishes the wrong one', () => {
    const a = make(); sour(a); a.ship.trouble = { stage: 2, ring: robin(a) }; const m = a.ship.morale; expect(accuse(a, a.ship.trouble.ring.lead).right).toBe(true); expect(a.ship.morale).toBeGreaterThan(m);
    const b = make(); sour(b); b.ship.trouble = { stage: 2, ring: robin(b) }; const wrong = b.ship.trouble.ring.names.find((n) => n !== b.ship.trouble.ring.lead); expect(accuse(b, wrong).right).toBe(false); expect(b.ship.morale).toBeLessThan(m);
  });
});

describe('the night of it', () => {
  const run = (knows, loyal, s) => { const w = make(s); w.ship.hands.forEach((h, i) => { h.loyalty = loyal + (i % 5) * 9; }); w.ship.morale = 16; const R = new Rising(w), start = R.share; for (const x of R.pick.slice(0, 2)) { const o = R.appeals(x.h.name); expect(o.filter((q) => q.right).length).toBe(1); R.appeal(x.h.name, knows ? true : o[0].right); } return { start, end: R.share, foe: R.foe, R }; };
  it('goes better for a captain who knows the crew', () => { let k = 0, g = 0, t = 0; for (let s = 0; s < 40; s++) { const a = run(true, 30, s); k += a.end; t += a.start; g += run(false, 30, s).end; } expect(k).toBeGreaterThan(t); expect(k).toBeGreaterThan(g); });
  it('gives the ringleader a worse arm the fewer there are behind', () => { expect(run(true, 45, 2).foe).toBeLessThan(run(true, 5, 2).foe); });
  it('ends in a beach when it is lost alone, and in a lost ship when there is one to take', () => {
    const w = make(); sour(w, 10, 10); const R = new Rising(w), r = R.settle('lost'); expect(r.kind).toBe('marooned'); maroon(w, R); expect(w.ship.name).toBe('Second Chance'); expect(w.ship.crew).toBeGreaterThan(4); expect(w.player.stats.mutinied).toBe(1);
    const v = make(); prize(v); sour(v, 10, 10); const q = new Rising(v).settle('lost'); expect(q.kind).toBe('parted'); expect(v.fleet.length).toBe(0); expect(v.ship.crew).toBeGreaterThanOrEqual(3);
  });
});

describe('prizes', () => {
  it('go nowhere without a master and enough hands, and both come off your own deck', () => {
    const w = make(), p = prize(w); p.crew = 0; expect(handled(p)).toBe(false); expect(sendCruising(w, p).ok).toBe(false); const total = w.ship.crew, h = w.ship.hands[0]; setPost(w.ship, 'guns', h.name);
    expect(appoint(w.ship, p, h.name)).toBe(true); expect(w.ship.hands).not.toContain(h); expect(w.ship.posts.guns).toBeUndefined(); expect(sendHands(w, p, prizeCrew(p.classId))).toBe(prizeCrew(p.classId)); expect(w.ship.crew + p.crew).toBe(total); expect(sendCruising(w, p).ok).toBe(true); expect(inCompany(w)).toEqual([]);
    expect(switchFlagship(w, 0).ok).toBe(false); expect(sellPrize(w, 0).ok).toBe(false); expect(shiftFlag(w)).toBe(null); expect(w.fleet).toEqual([p]);
  });
  it('come home when they said, better under a good master, and sometimes not at all under a bitter one', () => {
    const tally = (skill, loyalty, crew) => { const out = { good: 0, thin: 0, bad: 0, lost: 0, strayed: 0, gold: 0 }; for (let s = 0; s < 300; s++) { const w = make(1); w.rng = make(s).rng; const p = prize(w); p.crew = crew; p.master = { name: 'Moll Pike', trade: 'Helmsman', skill, loyalty, trait: '' }; const r = homecoming(w, p); out[r.kind]++; out.gold += r.gold || 0; } return out; };
    const good = tally(5, 80, 50), poor = tally(1, 80, 12), bitter = tally(5, 15, 50); expect(good.good).toBeGreaterThan(poor.good * 1.5); expect(good.strayed).toBe(0); expect(bitter.strayed).toBeGreaterThan(90); expect(strayRisk(null)).toBe(0);
    if (process.env.OUT) require('fs').writeFileSync(process.env.OUT, JSON.stringify({ good, poor, bitter }));
    const w = make(), p = prize(w); p.crew = 20; appoint(w.ship, p, w.ship.hands[0].name); p.master.loyalty = 90; sendCruising(w, p); let back = 0; for (let d = 1; d <= 12; d++) { w.time.totalDays += 1; if (fleetTick(w, 1, 1).length) back ||= d; } expect(back).toBe(10); expect(cruiseOdds(p)).toBeGreaterThanOrEqual(0);
  });
  it('take the whole company with the flag, and lose nobody on the way', () => {
    const w = make(), p = prize(w); w.ship.specialists.cook = { name: 'Bess Roux', k: 1.4 }; setGoldCache(w, 1000); const all = w.ship.crew + p.crew, named = w.ship.hands[0].name, old = w.ship; expect(switchFlagship(w, 0).ok).toBe(true); expect(w.ship).toBe(p); expect(w.ship.crew + old.crew).toBe(all); expect(w.ship.crew).toBeLessThanOrEqual(w.ship.crewMax); expect(w.ship.specialists.cook.name).toBe('Bess Roux'); expect(old.specialists).toEqual({}); expect(w.ship.goldCache).toBe(1000); expect([...w.ship.hands, old.master].map((h) => h?.name)).toContain(named);
    w.player.gold = 1e6; const before = w.ship.crew + w.fleet.reduce((n, q) => n + q.crew, 0); buyShip(w, 'frigate', Object.keys(w.ports)[0]); expect(w.ship.crew + w.fleet.reduce((n, q) => n + q.crew, 0)).toBe(before); expect(w.ship.crewMax).toBe(SHIP_BY_ID.get('frigate').maxCrew);
  });
});

describe('posts and specialists', () => {
  it('make the right hand worth more in the right place, and only in one', () => {
    const w = make(), h = { name: 'Nan Quill', trade: 'Gunner', skill: 3, loyalty: 60 }, o = { name: 'Abel Rees', trade: 'Fiddler', skill: 3, loyalty: 60 }; w.ship.hands = [h, o]; setPost(w.ship, 'guns', h.name); const good = postEffects(w.ship).reload; setPost(w.ship, 'guns', o.name); expect(postEffects(w.ship).reload).toBeLessThan(good); setPost(w.ship, 'helm', o.name); expect(w.ship.posts).toEqual({ helm: o.name }); o.loyalty = 10; expect(postEffects(w.ship)).toEqual({});
  });
  it('are particular people in particular taverns, who move on', () => {
    const w = make(), ports = Object.keys(w.ports), here = forHire(w, ports[0]); expect(here).toEqual(forHire(w, ports[0])); expect(here.length).toBeLessThan(6); const all = ports.map((p) => forHire(w, p).map((c) => c.id).join()); expect(new Set(all).size).toBeGreaterThan(5); w.time.totalDays += 13; expect(forHire(w, ports[0]).map((c) => c.name)).not.toEqual(here.map((c) => c.name));
    const at = ports.find((p) => forHire(w, p).length), c = forHire(w, at)[0]; expect(signOn(w, at, c.id).ok).toBe(true); expect(w.ship.specialists[c.id].name).toBe(c.name); expect(forHire(w, at).map((x) => x.name)).not.toContain(c.name); expect(signOn(w, at, c.id).ok).toBe(false);
  });
});
