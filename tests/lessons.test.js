import { askAfter } from '../src/sim/kin.js';
import { questMarkers } from '../src/sim/quests.js';
import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { Lessons, STEPS, TIPS, lessonsHTML, beat } from '../src/game/lessons.js';
import { planVoyage, firstHarbour, firstStanding, spawnRogue, sheltered, neighbours, SHELTER_DAYS, LINGER } from '../src/sim/firstvoyage.js';
import { trade, quoteFor } from '../src/sim/economy.js';
import { hireCrew } from '../src/sim/crew.js';
import { portPosition, landDistance } from '../src/sim/geography.js';
import { pointOfSail } from '../src/sim/seafight.js';
import ERAS from '../src/data/eras.json';
import { TREASURES } from '../src/sim/content.js';

const eras = Object.values(ERAS.eras || ERAS).filter((e) => e && e.id);
const start = (nation = 'England', eraId = '1680', seed = 7) => { const w = new World({ seed, eraId, player: { name: 'A', specialty: 'Navigation', nation }, difficulty: 'normal' }); w.giveStartingShip(w.era.ship || 'sloop'); firstStanding(w, nation); w.homePort = firstHarbour(w, nation).id; return w; };
const gameOf = (w) => { const p = portPosition(w.ports[w.homePort]); const g = { mode: 'sail', world: w, body: { x: p.x, z: p.z + 900, heading: 0, rudder: 0, sailState: 0, speed: 0 }, ui: { currentPanel: null, toast() {}, dialogue(d) { g.asked = d; } }, audio: { sfx() {} }, uiState: {}, settings: { data: {} }, whenQuiet: (f) => f(), guns: { load: { 1: 0, '-1': 0 } } }; return g; };

describe('the first voyage', () => {
  it('has a harbour, a short passage and an honest profit for every flag in every era', () => {
    const poor = [];
    for (const e of eras) for (const n of ['England', 'France', 'Spain', 'Netherlands']) {
      const w = start(n, e.id), v = planVoyage(w, w.homePort); if (!v) { poor.push(`${e.id} ${n} none (${neighbours(w, w.ports[w.homePort]).length})`); continue; }
      w.flags.atPort = v.home; const b = trade(w, v.home, v.good, v.qty, 'buy'); w.flags.atPort = v.dest; let got = 0; for (let i = 0; i < 6; i++) { const s = trade(w, v.dest, v.good, 999, 'sell'); if (!s.ok) break; got += s.gold; }
      if (!b.ok || got < b.gold * 1.15) poor.push(`${e.id} ${n} ${v.good} ${v.home}>${v.dest} ${b.gold} ${got}`);
    }
    expect(poor).toEqual([]);
  }, 60000);
  it('waits for each deed, however long it takes, and goes right through', () => {
    const w = start(), g = gameOf(w), L = new Lessons(g); L.offer(); expect(g.asked.choices.length).toBe(2); g._choose(0); g._choose = null; const v = w.flags.voyage, at = () => (L.update(), v.step);
    for (let i = 0; i < 900; i++) L.update(); expect(v.step).toBe('sails');
    g.body.sailState = 1; expect(at()).toBe('helm'); g.body.rudder = 1; g.body.heading = Math.PI; expect(at()).toBe('shore'); expect(L.goal().label).toBe(w.ports[v.home].name);
    g.mode = 'port'; w.flags.atPort = v.home; expect(at()).toBe('tavern'); g.ui.currentPanel = 'tavern'; expect(at()).toBe('market'); expect(L.html()).toContain(w.ports[v.dest].name);
    trade(w, v.home, v.good, v.qty, 'buy'); expect(at()).toBe('chart'); expect(L.now.id).toBe('aboard'); g.ui.currentPanel = null; g.mode = 'sail'; w.flags.atPort = null; expect(at()).toBe('chart'); g.ui.currentPanel = 'map'; expect(at()).toBe('chart'); g.ui.currentPanel = null; expect(at()).toBe('passage');
    g.mode = 'port'; w.flags.atPort = v.dest; expect(at()).toBe('sell'); while (trade(w, v.dest, v.good, 999, 'sell').ok); expect(at()).toBe('hands'); expect(v.profit).toBeGreaterThan(0); hireCrew(w, 5, v.dest); expect(at()).toBe('fence'); v.fenced = true; expect(at()).toBe('rogue');
    g.mode = 'sail'; w.flags.atPort = null; L.update(); const e = w.entities.find((x) => x.id === v.rogue); expect(e.green).toBe(true); g.mode = 'battle'; expect(at()).toBe('guns'); g.guns.load[1] = 4; expect(at()).toBe('shatter'); e.crew = 6; expect(at()).toBe('board'); g.mode = 'duel'; expect(at()).toBe('duel');
    g.mode = 'sail'; w.entities = w.entities.filter((x) => x !== e); L.update(); expect(v.done).toBe(true); expect(g.asked.choices.length).toBe(3); expect(sheltered(w)).toBe(true); w.time.totalDays += 2; expect(sheltered(w)).toBe(false);
  });
  it('sends the captain after her again if she gets away, and lets it go after that', () => {
    const w = start(), g = gameOf(w), L = new Lessons(g); L.begin(true); const v = w.flags.voyage; v.step = 'rogue'; L.update(); expect(v.rogue).toBeTruthy();
    for (let i = 0; i < 2; i++) { g.mode = 'battle'; L.update(); expect(v.step).toBe('guns'); g.mode = 'sail'; L.update(); expect(v.step).toBe('rogue'); expect(v.done).toBeFalsy(); }
    g.mode = 'battle'; L.update(); g.mode = 'sail'; L.update(); expect(v.done).toBe(true); expect(v.won).toBeFalsy();
  });
  it('does not send back a captain who went ashore early', () => {
    const w = start(), g = gameOf(w), L = new Lessons(g); L.begin(true); const v = w.flags.voyage; g.mode = 'port'; w.flags.atPort = v.home; L.update(); expect(v.step).toBe('tavern'); expect(L.now.id).toBe('tavern');
    w.ship.cargo[v.good] = 5; v.step = 'chart'; w.flags.atPort = v.dest; L.update(); expect(v.step).toBe('sell');
  });
  it('ends with somewhere to go: a tavern to ask in, or a paid errand already ringed on the chart', () => {
    const w = start(), g = gameOf(w), L = new Lessons(g); L.begin(true); const v = w.flags.voyage; v.done = true;
    L.counsel(0, v); expect(g.asked.text).toContain(w.ports[v.dest].name); expect(w.quests.active.length).toBe(0); L.now = null; expect(L.goal().label).toBe(w.ports[v.dest].name); askAfter(w, v.dest); expect(L.goal()).toBeNull();
    L.counsel(1, v); expect(w.quests.active.length).toBe(1); const q = w.quests.active[0]; expect(g.asked.text).toContain(w.ports[q.dest].name); expect(q.reward.gold).toBeGreaterThan(0); expect(questMarkers(w).some((m) => m.quest === q)).toBe(true); expect(L.goal().label).toBe(w.ports[q.dest].name); w.player.stats.questsDone = 3; expect(L.goal()).toBeNull();
  });
  it('answers a captain who asks for buried gold with a paper, and a mark as far as the beach', () => {
    const w = start(), g = gameOf(w), L = new Lessons(g); L.begin(true); const v = w.flags.voyage, t = TREASURES[0]; v.done = true; g.keepsake = () => t;
    L.counsel(2, v); expect(g.asked.text).toContain(t.name); L.now = null; const at = L.goal(); expect(at.label).toBe(t.name); expect(at.d).toBeGreaterThan(0); g.mode = 'port'; expect(L.goal()).toBeNull(); g.mode = 'sail';
    w.treasureState[t.id] = { found: true }; expect(L.goal()).toBeNull(); expect(v.hoard).toBeNull();
    g.keepsake = () => null; L.counsel(2, v); expect(g.asked.text).toContain(w.ports[v.dest].name); expect(v.hoard).toBeNull();
  });
  it('shelters the captain, but not for ever, and can be declined or left', () => {
    const w = start(), L = new Lessons(gameOf(w)); L.begin(true); expect(sheltered(w)).toBe(true); w.flags.voyage.day -= SHELTER_DAYS; expect(sheltered(w)).toBe(false); w.flags.voyage.day += SHELTER_DAYS; L.dismiss(); expect(sheltered(w)).toBe(false); L.update(); expect(L.now).toBeNull();
    const w2 = start(), g2 = gameOf(w2), D = new Lessons(g2); D.begin(false); D.update(); expect(D.now).toBeNull(); expect(g2.body.sailState).toBe(1);
  });
  it('holds the afternoon for a beginner, and not for ever', () => {
    const w = start(), L = new Lessons(gameOf(w)); L.begin(true); w.time.hour = 15.2; const day = w.time.totalDays; for (let i = 0; i < 400; i++) w.advance(0.25); expect(w.time.hour).toBeCloseTo(15.2); expect(w.time.totalDays).toBe(day);
    w.flags.voyage.held = LINGER; for (let i = 0; i < 80; i++) w.advance(0.25); expect(w.time.hour).toBeGreaterThan(15.5);
  });
  it('speaks once of a new thing, then holds its tongue', () => {
    const w = start(), g = gameOf(w), L = new Lessons(g); L.begin(false); g.mode = 'duel'; L.update(); expect(L.now.id).toBe('duel'); for (let i = 0; i < 60 * 17; i++) L.update(); expect(L.now).toBeNull(); g.mode = 'sail'; L.update(); g.mode = 'duel'; L.update(); expect(L.now).toBeNull();
    const old = start(), O = new Lessons(gameOf(old)); old.time.totalDays = 9; O.skipFor(old); expect(old.flags.tutorial.guns).toBe(true);
  });
  it('can all be read again in the log, and survives a save', () => {
    const w = start(), L = new Lessons(gameOf(w)); L.begin(true); const html = lessonsHTML(w); for (const l of [...STEPS, ...TIPS]) expect(html).toContain(l.title); expect(JSON.parse(JSON.stringify(w.flags.voyage))).toEqual(w.flags.voyage);
    const e = spawnRogue(w, { x: 9000, z: 9000 }); expect(e.crew).toBeLessThan(w.ship.crew); expect(e.crew / e.crewMax).toBeGreaterThan(0.5); expect(quoteFor(w, w.ports[w.homePort], 'sugar')).toBeGreaterThan(0);
  });
});

describe('the Magpie', () => {
  it('comes to the captain instead of running, and is the ship the prompt names', () => {
    const w = start(), at = portPosition(w.ports[w.homePort]); w.playerPos = { x: at.x, z: at.z + 700 }; const e = spawnRogue(w, w.playerPos); w.ai.think?.(e); w.ai.decide?.(e);
    const d0 = Math.hypot(e.x - w.playerPos.x, e.z - w.playerPos.z); for (let i = 0; i < 160; i++) w.advance(0.25); expect(e.ai.mode).toBe('hunt'); expect(Math.hypot(e.x - w.playerPos.x, e.z - w.playerPos.z)).toBeLessThan(d0 * 0.7);
  });
});

describe('a mark to windward', () => {
  it('leads the tacks, and gets there a good deal sooner than pointing at it', () => {
    const sail = (tacking) => { const g = { body: { x: 7600, z: 1500, heading: 0 }, world: { weather: { windDir: 1.4 }, _simClock: 0 } }, m = { x: 7600 + Math.sin(1.4) * 900, z: 1500 + Math.cos(1.4) * 900, label: 'There' }; let legs = 0, was = 0, s = 0;
      for (; s < 1500 && Math.hypot(m.x - g.body.x, m.z - g.body.z) > 150; s++) { const q = tacking ? beat(g, m) : m; if (q.tack && q.tack !== was) { legs++; was = q.tack; } const b = g.body; b.heading = Math.atan2(q.x - b.x, q.z - b.z); const v = 11 * pointOfSail(b.heading, 1.4).efficiency; b.x += Math.sin(b.heading) * v; b.z += Math.cos(b.heading) * v; g.world._simClock++; } return { s, legs }; };
    const a = sail(true), b = sail(false); expect(landDistance(7600 + Math.sin(1.4) * 900, 1500 + Math.cos(1.4) * 900)).toBeLessThan(-100); expect(a.legs).toBeGreaterThan(2); expect(a.s).toBeLessThan(320); expect(b.s).toBeGreaterThan(a.s * 3);
  });
  it('is left alone when it can be laid', () => { const g = { body: { x: 8000, z: 1500, heading: 0 }, world: { weather: { windDir: 1.4 }, _simClock: 0 } }, m = { x: 7000, z: 1500 }; expect(beat(g, m)).toBe(m); });
});

describe('a captain in the first few jobs', () => {
  it('is left alone by ships that would sink them, until they start something or find their feet', async () => {
    const { fledgling, spares } = await import('../src/sim/firstvoyage.js'); const { World } = await import('../src/sim/world.js'); const w = new World({ seed: 3, eraId: '1680', player: { name: 'A', specialty: 'Navigation', nation: 'Spain' } }); w.giveStartingShip('sloop');
    const big = { kind: 'navy', nation: 'France', shipClass: 'frigate' }, small = { kind: 'pirate', nation: 'Pirate', shipClass: 'pinnace' }; expect(fledgling(w)).toBe(false); w.flags.voyage = { done: true, over: w.time.totalDays }; expect(spares(w, big)).toBe(true); expect(spares(w, small)).toBe(false); expect(spares(w, { ...big, wronged: true })).toBe(false); w.player.stats.questsDone = 7; expect(spares(w, big)).toBe(true); w.player.stats.questsDone = 8; expect(spares(w, big)).toBe(false);
  });
  it('stops talking about the guns once the swords are out', () => {
    const w = start(), g = gameOf(w), L = new Lessons(g); L.begin(false); g.mode = 'battle'; L.update(); expect(L.now.id).toBe('guns');
    g.mode = 'duel'; L.update(); expect(L.now.id).toBe('duel');
  });
});
