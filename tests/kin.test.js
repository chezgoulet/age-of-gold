import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { PORT_BY_ID, NEMESES } from '../src/sim/content.js';
import { portPosition } from '../src/sim/geography.js';
import { prisonerIn, deliverPrisoner } from '../src/sim/raids.js';
import { retirementSummary } from '../src/sim/player.js';
import { KIN, KIN_IDS, REUNION, RIDDLES, kinPlace, kinRows, kinAct, bearing, canAsk, letters, nemesisYields, isHome, kinKnown, bringHome, fatherBehind, kinTalk, kinNotes } from '../src/sim/kin.js';

const make = (seed = 11) => { const w = new World({ seed, nation: 'England', era: '1680' }); w.player.gold = 9000; w.shunned = () => false; return w; };
const rows = (w, id, room) => kinRows(w, w.ports[id], room).map((r) => r.id);
describe('the family', () => {
  it('is held in places that exist, the same all career, and different from one career to the next', () => {
    for (const id of KIN_IDS) { const seen = new Set(); for (let s = 0; s < 40; s++) { const w = make(s), p = kinPlace(w, id); expect(PORT_BY_ID.has(p)).toBe(true); expect(kinPlace(w, id)).toBe(p); seen.add(p); } expect(seen.size).toBeGreaterThan(2); }
  });
  it('is not freed by sinking a villain: he only says where', () => {
    for (const n of NEMESES) { const w = make(), y = nemesisYields(w, n.id); expect(y.text).toContain(PORT_BY_ID.get(kinPlace(w, n.family)).name); expect(isHome(w, n.family)).toBe(false); expect(kinKnown(w, n.family)).toBe(true); }
  });
  it('can be found by crossing lines from different towns', () => {
    const w = make(5); for (const id of ['mother', 'brother']) {
      const at = portPosition(PORT_BY_ID.get(kinPlace(w, id))); for (const from of ['havana', 'barbados', 'curacao', 'nassau']) { const p = portPosition(PORT_BY_ID.get(from)), b = bearing(w, id, from); let off = Math.abs(Math.atan2(at.x - p.x, at.z - p.z) - b.a) % (Math.PI * 2); off = Math.min(off, Math.PI * 2 - off); expect(off).toBeLessThan(0.11); }
    }
    let asks = 0; for (const p of ['bermuda', 'nassau', 'barbados', 'havana', 'vera_cruz', 'st_augustine', 'curacao', 'tortuga', 'campeche', 'antigua']) if (canAsk(w, p)) { const r = kinAct(w, p, 'ask'); expect(r.ok).toBe(true); expect(r.text.length).toBeGreaterThan(40); asks++; }
    expect(asks).toBeGreaterThan(5); expect(kinKnown(w, 'mother') && kinKnown(w, 'brother')).toBe(true);
  });
  it('sells nobody the same story twice', () => { const w = make(); kinAct(w, 'nassau', 'ask'); kinAct(w, 'nassau', 'ask'); kinAct(w, 'nassau', 'ask'); expect(canAsk(w, 'nassau')).toBe(false); expect(kinAct(w, 'nassau', 'ask').ok).toBe(false); });
  it('lets Lucia be followed by her riddles alone', () => {
    const w = make(9); kinAct(w, 'port_royale', 'ask'); expect(letters(w)).toHaveLength(1);
    expect(kinAct(w, 'port_royale', 'letter')).toMatchObject({ ok: true, miss: true });
    for (let i = 0; i < 2; i++) { const r = kinAct(w, letters(w).at(-1), 'letter'); expect(r.miss).toBeFalsy(); expect(r.text).toContain(RIDDLES[letters(w).at(-1)]); }
    const end = letters(w).at(-1); expect(end).toBe(kinPlace(w, 'sister')); expect(kinAct(w, KIN.sister.pool.find((p) => p !== end), 'sister').miss).toBe(true);
    expect(kinAct(w, end, 'sister').home.id).toBe('sister'); expect(isHome(w, 'sister')).toBe(true); expect(rows(w, end, 'governor')).not.toContain('sister');
  });
  it('sends the first letters only where you may land', () => { for (let s = 0; s < 30; s++) { const w = make(s); w.shunned = (o) => o === 'England'; kinAct(w, 'havana', 'ask'); w.shunned = (o) => o === 'France'; kinAct(w, letters(w)[0], 'letter'); expect(PORT_BY_ID.get(letters(w)[1]).nation).toBe('Netherlands'); } });
  it('charges for the mother and the brother, unless their gaoler has been beaten', () => {
    const w = make(), m = kinPlace(w, 'mother'), b = kinPlace(w, 'brother'), g = w.player.gold; expect(kinRows(w, w.ports[m], 'governor').find((r) => r.id === 'mother').cost).toBeGreaterThan(1000);
    kinAct(w, m, 'mother'); expect(w.player.gold).toBeLessThan(g - 1000); nemesisYields(w, 'black_bart'); const h = w.player.gold; expect(kinAct(w, b, 'brother').home.id).toBe('brother'); expect(w.player.gold).toBe(h);
    w.player.gold = 0; const v = make(); v.player.gold = 5; expect(kinAct(v, kinPlace(v, 'mother'), 'mother').ok).toBe(false); expect(isHome(v, 'mother')).toBe(false);
  });
  it('puts them in the cells for whoever comes over the wall', () => { const w = make(), p = kinPlace(w, 'mother'), who = prisonerIn(w, p); expect(who.kin).toBe('mother'); expect(deliverPrisoner(w, p, who).home.id).toBe('mother'); expect(prisonerIn(w, p)?.kin).toBeFalsy(); });
  it('learns where the father is once the other three are talking', () => {
    const w = make(); expect(rows(w, kinPlace(w, 'father'), 'governor')).not.toContain('father'); bringHome(w, 'mother'); expect(bringHome(w, 'brother').road).toBe(null); expect(bringHome(w, 'sister').road).toContain(PORT_BY_ID.get(kinPlace(w, 'father')).name);
    expect(fatherBehind(w, kinPlace(w, 'father'))).toBe(true); const fame = w.player.fame; expect(bringHome(w, 'father', 'storm').id).toBe('father'); expect(w.player.fame).toBeGreaterThan(fame); expect(bringHome(w, 'father')).toBe(null); expect(w.player.story.rescuedCount).toBe(4);
  });
  it('is worth something aboard, talks, and is remembered at the end', () => {
    const w = make(), was = w.modifiers.haggle || 0; bringHome(w, 'father'); expect(w.modifiers.haggle).toBeGreaterThan(was); const l = kinTalk(w, 'Tom Pike', () => 0.1); expect(l.some((x) => x.name === 'Don Álvaro')).toBe(true);
    for (const id of KIN_IDS) { bringHome(w, id); expect(REUNION[id].choices).toHaveLength(3); expect(kinNotes(w, id).length).toBeGreaterThan(20); } const s = retirementSummary(w); expect(s.familyRescued).toHaveLength(4); expect(s.narrative).toContain('riddles');
  });
  it('copes with a career saved before any of this', () => { const w = make(); w.player.family = { father: { rescued: false }, mother: { rescued: true }, sister: { rescued: false }, brother: { rescued: false } }; expect(isHome(w, 'mother')).toBe(true); expect(kinNotes(w, 'sister')).toContain('taverns'); expect(kinAct(w, 'nassau', 'ask').ok).toBe(true); });
});
