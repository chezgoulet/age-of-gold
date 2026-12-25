import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { RNG } from '../src/core/rng.js';
import { townProfile } from '../src/sim/towns.js';
import { priceFor } from '../src/sim/economy.js';
import { Auction, CrabRace, HAPPENINGS, askCrier, choose, headlines, likely, takePart } from '../src/sim/happenings.js';

const make = (seed = 4) => { const w = new World({ seed, nation: 'England', era: '1680' }); w.giveStartingShip('fluyt'); w.player.gold = 1e6; return w; };
describe('happenings', () => {
  it('suit the place and the hour, and there are none at night or in a storm', () => {
    const w = make(), rng = new RNG(1, 'h'); let none = 0;
    for (const p of Object.values(w.ports)) { const prof = townProfile(p, w); expect(choose(p, prof, 23, rng)).toBe(null); expect(choose(p, prof, 12, rng, { storm: 0.9 })).toBe(null); for (const h of [8, 12, 18]) { const k = choose(p, prof, h, rng); if (!k) { if (!prof.folk) none++; } else expect(HAPPENINGS[k]).toBeTruthy(); } if (prof.isVillage) expect(likely(p, prof, 12).auction).toBeUndefined(); }
    expect(none).toBe(0);
  });
  it('do not repeat one another in the same visit', () => { const w = make(), p = w.ports.havana, prof = townProfile(p, w), rng = new RNG(2, 'h'); let last = null; for (let i = 0; i < 60; i++) { const k = choose(p, prof, 12, rng, { last }); expect(k).not.toBe(last); last = k; } });
  it('give the crier something true to shout and something useful to whisper', () => {
    const w = make(), p = w.ports.havana; expect(headlines(w, p).length).toBeGreaterThan(0); const before = w.player.gold, r = askCrier(w, p); expect(r.ok).toBe(true); expect(w.player.gold).toBe(before - 8); expect(w.priceBook[r.port].heard).toBe(true); w.player.gold = 0; expect(askCrier(w, p).ok).toBe(false);
  });
  it('pay a bidder who looks first, and punish one who only wants to win', () => {
    const play = (limit) => { let net = 0, won = 0; for (let s = 0; s < 12; s++) { const w = make(s), A = new Auction(w, w.ports.havana, new RNG(s, 'lot')); let lots = 0; for (let t = 0; t < 40000 && lots < 30; t++) { const e = A.tick(0.5); if (e?.got) { w.ship.cargo = {}; net += priceFor(A.port, e.got.good.id, 'buy') * e.got.qty - e.got.price; won++; } if (e?.type === 'sold' || e?.type === 'unsold') lots++; if (!A.sold && A.holder !== 'you' && A.ask <= limit(A)) A.bid('you'); } } return { net: net / 360, won }; };
    const looks = play((A) => A.list * ({ taint: 0.38, plain: 0.85, fine: 1.1 })[A.state]), mad = play(() => 1e9), blind = play((A) => A.list * 0.95);
    if (process.env.OUT) require('fs').writeFileSync(process.env.OUT, JSON.stringify({ looks, mad, blind })); expect(looks.net).toBeGreaterThan(blind.net); expect(looks.net).toBeGreaterThan(5); expect(mad.net).toBeLessThan(looks.net * 0.5);
  });
  it('will not sell to a captain with no money, or no room', () => { const w = make(), A = new Auction(w, w.ports.havana, new RNG(3, 'lot')); w.player.gold = 0; expect(A.bid('you').ok).toBe(false); w.player.gold = 1e5; w.ship.cargo = { sugar: 1e4 }; expect(A.bid('you').ok).toBe(false); });
  it('run crabs that a stranger loses on and a careful eye does not', () => {
    const run = (pick) => { const w = make(), R = new CrabRace(new RNG(9, 'crab')), start = w.player.gold; let n = 0; while (n < 4000) { if (R.phase === 'betting' && !R.bet) { const i = pick(R); if (i != null) R.wager(w, i, 10); R.clock = 0; } if (R.tick(0.05, w)?.type === 'won') { n++; R.clock = 0; } } return (w.player.gold - start) / 40000; };
    let k = 0; const stranger = run(() => k++ % 4), fav = (R) => R.field.reduce((b, c, i) => (c.odds < R.field[b].odds ? i : b), 0), eye = run((R) => { const i = fav(R); R.look(i); return R.field[i].mood === 'lively' ? i : R.field[i].mood === 'fed' ? R.field.map((c, j) => [c.odds, j]).filter(([, j]) => j !== i).sort((a, b) => a[0] - b[0])[0][1] : null; });
    if (process.env.OUT) require('fs').appendFileSync(process.env.OUT, JSON.stringify({ stranger, eye })); expect(stranger).toBeLessThan(-0.05); expect(eye).toBeGreaterThan(0.02);
  }, 60000);
  it('are kind once a visit', () => { const w = make(), p = w.ports.havana; expect(takePart(w, p, 'fiddle').ok).toBe(true); expect(takePart(w, p, 'fiddle').ok).toBe(false); w.time.totalDays += 7; expect(takePart(w, p, 'fiddle').ok).toBe(true); expect(takePart(w, p, 'drill').text).toMatch(/men in the garrison/); });
});
