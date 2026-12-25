import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { struck, fineFor, payFine, resisted } from '../src/sim/affray.js';

const make = () => { const w = new World({ seed: 3, player: { name: 'T', nation: 'England' } }); w.giveStartingShip('sloop'); w.player.gold = 5000; return { w, p: w.ports.port_royale }; };
describe('violence in a friendly town', () => {
  it('costs goodwill and makes the town wary, more for a soldier', () => { const { w, p } = make(), rep = w.reputation(p.owner); struck(w, p); const a = rep - w.reputation(p.owner); expect(a).toBeGreaterThan(0); expect(p.suspicion).toBeGreaterThan(0); struck(w, p, { guard: true, shot: true }); expect(rep - w.reputation(p.owner) - a).toBeGreaterThan(a); });
  it('has a price that grows, and is forgotten when paid', () => { const { w, p } = make(); struck(w, p); const one = fineFor(w, p); struck(w, p); expect(fineFor(w, p)).toBeGreaterThan(one); const g = w.player.gold, r = payFine(w, p); expect(g - w.player.gold).toBe(r.fee); expect(p.affray).toBeNull(); w.player.gold = 0; struck(w, p); expect(payFine(w, p).ok).toBe(false); });
  it('ends in the cells or in a grudge', () => { const { w, p } = make(); struck(w, p); const r = resisted(w, p, false); expect(r.taken).toBe(1250); expect(p.affray).toBeNull(); struck(w, p); resisted(w, p, true); expect(p.affray.heat).toBeGreaterThanOrEqual(6); });
});
