// Hoards and lost cities can be found by looking for them: every fragment is held
// where its clue says, every chart leads to its beach, and no contract is a lie.
import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { CITIES, TREASURES, QUEST_TEMPLATES, PORTS } from '../src/sim/content.js';
import { TRAIL, askAt, fragmentsAt, recoverFragment, knownLeads, rumourLead, doorNotes, doorOf, chartForSale, buyChart, directions, hoardDirections } from '../src/sim/clues.js';
import { cityChainStatus, claimTreasure, knownMaps, DigState, LostCityRun } from '../src/sim/treasure.js';
import { generateQuest, acceptQuest, notifyQuest, questTick } from '../src/sim/quests.js';
import { generateTownLayout } from '../src/render/port.js';

const fresh = () => { const w = new World({ seed: 11 }); w.player.gold = 50000; return w; };
const visit = (w, id) => { w.flags.atPort = id; };

describe('the trail to a lost city', () => {
  it('starts with a rumour and runs, clue by clue, to the city', () => {
    const w = fresh(); visit(w, 'tortuga'); const first = rumourLead(w, 'tortuga'); let f = first, steps = 0;
    expect(first.part).toBe(1);
    while (f && steps++ < 3) { visit(w, f.port); w.addReputation(w.ports[f.port].owner, 100); const r = recoverFragment(w, f.id); expect(r.ok).toBe(true); f = r.next; }
    expect(w.cityState[first.city].discovered).toBe(true); expect(cityChainStatus(w, first.city).found).toBe(3);
    expect(doorNotes(w, first.city)).toEqual(doorOf(w, first.city));
    const run = new LostCityRun(CITIES.find((c) => c.id === first.city), { rng: () => 0.9, door: doorOf(w, first.city) }); for (let i = 0; i < 3; i++) run.advance();
    for (const g of doorNotes(w, first.city)) expect(run.attemptGlyph(g).correct).toBe(true); expect(run.puzzle.solved).toBe(true);
  });
  it('has somewhere to ask for every part', () => {
    const w = fresh(); expect(TRAIL).toHaveLength(36);
    for (const f of TRAIL) { const port = w.ports[f.port], room = askAt(f, port.type), L = generateTownLayout(port).points; expect(L[{ quay: 'dock', governor: port.type === 'village' ? 'chief' : port.type === 'mission' ? 'mission' : 'governor', church: 'church', tavern: 'tavern' }[room]], f.clue).toBeTruthy(); expect(fragmentsAt(w, f.port, room).map((x) => x.id)).toContain(f.id); }
  });
  it('gives nothing away from another town, without the price, or to an enemy', () => {
    const w = fresh(), keeper = TRAIL.find((f) => f.holder === 'keeper'), gov = TRAIL.find((f) => f.holder === 'governor' && w.ports[f.port].type === 'port');
    visit(w, 'havana'); expect(recoverFragment(w, keeper.id).ok).toBe(false);
    visit(w, keeper.port); w.player.gold = 10; expect(recoverFragment(w, keeper.id).ok).toBe(false); w.player.gold = 5000;
    visit(w, gov.port); w.addReputation(w.ports[gov.port].owner, -200); expect(recoverFragment(w, gov.id).ok).toBe(false);
  });
  it('charts a city once and pays for it once', () => {
    const w = fresh(), mine = TRAIL.filter((f) => f.city === 'xibalba'); let charted = 0; const f0 = w.player.fame;
    for (const f of mine) { visit(w, f.port); w.addReputation(w.ports[f.port].owner, 100); charted += recoverFragment(w, f.id).charted ? 1 : 0; }
    expect(charted).toBe(1); expect(w.player.fame - f0).toBe(9 + 4); expect(cityChainStatus(w, 'xibalba').sets).toBe(3);
  });
});

describe('buried money', () => {
  it('is sold by the chart, one to a port each year', () => {
    const w = fresh(); visit(w, 'tortuga'); const r = buyChart(w, 'tortuga'); expect(r.ok).toBe(true); expect(r.price).toBeLessThan(r.treasure.gold * 0.3);
    expect(knownMaps(w)[0].treasure.id).toBe(r.treasure.id); expect(chartForSale(w, 'tortuga')).toBe(null); w.time.year++; expect(chartForSale(w, 'tortuga').treasure.id).not.toBe(r.treasure.id);
  });
  it('lies where the clue says it does', () => { for (const t of TREASURES) { const d = hoardDirections(t); expect(d.port).toBe(t.nearPort); expect(t.clue).toContain(PORTS.find((p) => p.id === d.port).name); expect(d.distance).toBeLessThan(1300); } expect(directions({ x: 0, z: 0 }).text).toMatch(/west/); });
  it('comes up to a good eye much sooner than to a wild one', () => {
    const dig = (when) => { const d = new DigState({ depth: 2 }); let t = 0; while (d.status === 'digging' && t < 600) { d.update(1 / 30); t += 1 / 30; if (when(d, t)) d.strike(); } return [t, d.strikes]; };
    let next = 0; const eye = dig((d) => Math.abs(d.swing) < 0.2), wild = dig((d, t) => t >= next && (next = t + 0.31)); expect(eye[1]).toBeLessThan(10); expect(wild[1]).toBeGreaterThan(eye[1] * 1.5); expect(wild[0]).toBeLessThan(300);
  });
});

describe('contracts to go and look', () => {
  const make = (w, id) => { const q = generateQuest(w, QUEST_TEMPLATES.find((t) => t.id === id)); w.quests.available.push(q); return q; };
  it('hand over the chart, and are done when that hoard is up and not before', () => {
    const w = fresh(), a = make(w, 'treasure_voyage'), b = make(w, 'treasure_voyage'); let guard = 0; while (b.treasureId === a.treasureId && guard++ < 50) Object.assign(b, make(w, 'treasure_voyage'), { id: b.id });
    expect(acceptQuest(w, a.id).ok).toBe(true); expect(acceptQuest(w, b.id).ok).toBe(true); expect(knownMaps(w)).toHaveLength(2);
    const t = TREASURES.find((x) => x.id === a.treasureId); claimTreasure(w, t); notifyQuest(w, 'treasureFound', { treasure: t }); questTick(w, 1);
    expect(w.quests.active.map((q) => q.id)).toEqual([b.id]);
  });
  it('point at a fragment that is really there', () => {
    const w = fresh(), q = make(w, 'chart_fragment'); acceptQuest(w, q.id); const lead = knownLeads(w)[0]; expect(lead.port).toBe(q.origin);
    visit(w, lead.port); w.addReputation(w.ports[lead.port].owner, 100); const r = recoverFragment(w, lead.id); notifyQuest(w, 'fragmentFound', { fragment: r.fragment }); expect(w.quests.active).toHaveLength(0);
  });
  it('are not offered for what has been found already', () => { const w = fresh(); for (const t of TREASURES) claimTreasure(w, t); expect(generateQuest(w, QUEST_TEMPLATES.find((t) => t.id === 'treasure_voyage')).type).toBe('bounty'); });
});
