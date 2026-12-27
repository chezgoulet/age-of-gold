import { marry, applyDanceResult, isWife, homeDue, comeHome, answerOf } from '../src/sim/dance.js';
import { DAUGHTERS } from '../src/sim/content.js';
import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { DuelState } from '../src/sim/duel.js';
import { FencingLesson, FENCING, cueFor } from '../src/sim/fencing.js';
import { PAIRS, quarrel, grieve, mood, nextWar, carryEnvoy, chances, crownsReport, incident, affairsTick } from '../src/sim/affairs.js';
import { HONOURS, serve, confer, nextHonour, rankWith, favour } from '../src/sim/honours.js';
import { declareWar, makePeace, factionsAtWar, politicsTick, POLITICS_NIGHT } from '../src/sim/politics.js';
import { petition, petitionTerms } from '../src/sim/fates.js';
import { shipTaken, shunned } from '../src/sim/standing.js';
import { completeQuest } from '../src/sim/quests.js';
import { retirementSummary, createHeir } from '../src/sim/player.js';

const make = (seed = 5, eraId = '1680') => { const w = new World({ seed, eraId, player: { name: 'A', specialty: 'Navigation', nation: 'England' } }); w.giveStartingShip('sloop'); w.politics.wars = []; w.politics.dated = []; w.politics.quarrels = null; return w; };
const town = (w, n) => Object.values(w.ports).find((p) => p.isPort && p.owner === n);

describe('quarrels between crowns', () => {
  it('break where they are sorest, and say over what', () => {
    const w = make(), said = []; w.events.on('worldEvent', (e) => said.push(e.text)); grieve(w, 'England', 'France', 80, 'a trader seized at Nevis'); expect(mood(w, 'France', 'England')).toBe('bitter'); expect(said[0]).toContain('a trader seized at Nevis');
    let n = 0; for (let i = 0; i < 200; i++) if (nextWar(w).slice().sort().join() === 'England,France') n++; expect(n).toBeGreaterThan(110); declareWar(w, 'England', 'France'); expect(said.at(-1)).toContain('over a trader seized at Nevis');
  });
  it('are fed by the captain\u2019s own prizes, and soothed by peace', () => {
    const w = make(); w.player.nation = 'England'; const was = quarrel(w, 'England', 'Spain').sore; shipTaken(w, { nation: 'Spain', kind: 'merchant', classId: 'sloop', name: 'the San Juan' }); const q = quarrel(w, 'England', 'Spain'); expect(q.sore).toBeGreaterThan(was); expect(q.cause.mine).toBe(true);
    declareWar(w, 'England', 'Spain'); const hot = q.sore; makePeace(w, 'England', 'Spain'); expect(q.sore).toBeLessThan(hot - 30);
  });
  it('come and go over the years without running away', () => {
    let wars = 0, years = 0; for (let s = 1; s < 9; s++) { const w = make(s); let was = 0; for (let i = 0; i < 45 * 15 * 4; i++) { politicsTick(w, POLITICS_NIGHT / 4); for (const e of w.entities) if (e.special === 'war_declaration' && e.alive) { e.alive = false; declareWar(w, e.nation, e.foe); } w.entities = w.entities.filter((e) => e.alive && !e.special); if (w.politics.wars.length > was) wars += w.politics.wars.length - was; was = w.politics.wars.length; } years += 15; for (const p of PAIRS) expect(quarrel(w, ...p).sore).toBeLessThanOrEqual(100); }
    expect(wars / years).toBeGreaterThan(0.12); expect(wars / years).toBeLessThan(0.9);
  }, 60000);
  it('have incidents with a place in them', () => { const w = make(); for (let i = 0; i < 30; i++) incident(w); expect(w.politics.incidents.length).toBe(8); for (const i of w.politics.incidents) expect(i.text).not.toMatch(/undefined|\ba [AEIOU]/); affairsTick(w, 500); expect(quarrel(w, 'England', 'France').sore).toBeLessThan(40); });
});

describe('an envoy', () => {
  it('ends a war when he is landed, gets you into her harbour, and is remembered by both', () => {
    const w = make(), home = town(w, 'England'); declareWar(w, 'England', 'Spain'); w.player.gold = 9000; expect(carryEnvoy(w, home, 'Spain').ok).toBe(false); w.addReputation('England', 50); w.addReputation('Spain', -80); expect(shunned(w, 'Spain')).toBe(true);
    const r = carryEnvoy(w, home, 'Spain'); expect(r.ok).toBe(true); expect(shunned(w, 'Spain')).toBe(false); expect(carryEnvoy(w, home, 'Spain').ok).toBe(false); const fame = w.player.fame; completeQuest(w, r.quest.id); expect(factionsAtWar(w, 'England', 'Spain')).toBe(false); expect(w.player.fame).toBeGreaterThan(fame + 3); expect(rankWith(w, 'Spain')).toBe(0); expect(nextHonour(w, 'Spain').service).toBe(12);
    expect(World.deserialize(w.serialize()).player.honours.Spain.service).toBe(12);
  });
});

describe('a flag of truce', () => {
  it('does not cover piracy', () => { const w = make(), home = town(w, 'England'); declareWar(w, 'England', 'Spain'); w.player.gold = 9000; w.addReputation('England', 50); w.addReputation('Spain', -80); expect(carryEnvoy(w, home, 'Spain').ok).toBe(true); const said = shipTaken(w, { nation: 'Spain', kind: 'merchant', classId: 'sloop', name: 'the San Juan' }); expect(said.join(' ')).toContain('flag of truce'); expect(w.quests.active.some((q) => q.envoy)).toBe(false); expect(shunned(w, 'Spain')).toBe(true); });
});

it('the last page calls a wife by her name', () => { const w = make(); w.player.marriedTo = 'isabella'; expect(JSON.stringify(retirementSummary(w))).toContain('You married Isabella'); });

it('a wedding remembers whom the captain married', () => { const w = make(); w.relations.isabella = { ...(w.relations.isabella || {}), affection: 100 }; const r = marry(w, 'isabella'); expect(r.ok).toBe(true); expect(w.player.marriedTo).toBe(DAUGHTERS.find((d) => d.id === 'isabella').name); });

describe('honours', () => {
  it('are earned by service, given one at a time to a man the crown likes, and worth having', () => {
    const w = make(), home = town(w, 'England'), before = petitionTerms(w, home, 'raid').gold; serve(w, 'England', 400); w.politics.reputations.England = 0; expect(confer(w, 'England')).toBeNull(); w.addReputation('England', 90); const got = []; for (let c; (c = confer(w, 'England'));) got.push(c.id); expect(got).toEqual(HONOURS.map((h) => h.id)); expect(nextHonour(w, 'England')).toBeNull();
    expect(petitionTerms(w, home, 'raid').gold).toBeLessThan(before * 0.7); expect(favour(w, 'England').prize).toBeGreaterThan(0.5); expect(favour(w, 'France').hands).toBe(0); expect(JSON.stringify(retirementSummary(w))).toContain('Duke'); expect(w.player.fame).toBeLessThan(45);
  });
  it('and the state of the crowns can be read at any time', () => { for (let s = 1; s < 5; s++) { const w = make(s); declareWar(w, 'France', 'Spain'); w.player.gold = 9e4; w.addReputation('France', 60); petition(w, town(w, 'France'), 'war'); const c = chances(w); expect(c.length).toBeGreaterThan(1); for (const x of c) expect(x.text).not.toMatch(/undefined|null/); expect(crownsReport(w).map((r) => r.nation)).toEqual(['England', 'France', 'Spain', 'Netherlands']); } });
});

describe('the fencing lesson', () => {
  /** A pupil who does what he is told, a tenth of a second late. */
  const pupil = (d, L, skill = 1) => { const p = d.player, e = d.enemy, id = L.step.id, red = e.attackQueued ? e.telegraphStance : null, open = ['high', 'left', 'right', 'low'].find((q) => q !== e.guard); if (red) d.setGuard(red); if (red && ['parry', 'answer', 'bout'].includes(id) && e.windup < 0.3 && p.parryTimer <= 0) d.parry(); if (red && id === 'away' && e.windup < 0.3) d.dodge(); if (!red && !p.recover) { if (id === 'cut' || id === 'bout') { d.setGuard(open); d.attack(); } if (id === 'answer' && e.stagger > 0) d.attack(); if (id === 'feint') { if (e.guardBroken <= 0) d.feint(); else d.attack(); } } };
  it('can be learned in a couple of minutes, and nobody is hurt', () => {
    for (let s = 1; s < 6; s++) { let x = s * 0.137; const rng = () => (x = (x * 9301 + 0.49297) % 1), d = new DuelState({ rng, player: { skill: 5 }, enemy: { skill: 3, name: 'Tobias Wren' } }), L = new FencingLesson(d, { rng }), saw = []; let t = 0; for (; t < 400 && d.active; t += 1 / 30) { pupil(d, L); for (const ev of d.update(1 / 30)) if (L.hear(ev) === 'done') saw.push(L.step.id); }
      expect(d.outcome).toBe('win'); expect(saw).toEqual(FENCING.slice(1).map((f) => f.id)); expect(t).toBeLessThan(150); expect(d.player.hp).toBeGreaterThan(0); }
  });
  it('waits for ever for a pupil who does nothing', () => { const d = new DuelState({ rng: () => 0.4, enemy: { skill: 3 } }), L = new FencingLesson(d, { rng: Math.random }); for (let i = 0; i < 3000; i++) for (const ev of d.update(1 / 30)) L.hear(ev); expect(d.active).toBe(true); expect(L.i).toBe(0); expect(d.player.hp).toBe(100); });
  it('gives a new captain the right word in a real fight', () => { const d = new DuelState({ rng: () => 0.3, enemy: { skill: 3 } }); Object.assign(d.enemy, { attackQueued: true, telegraphStance: 'left', windup: 0.9, windupMax: 1 }); expect(cueFor(d).key).toBe('WASD'); d.setGuard('left'); d.enemy.windup = 0.2; expect(cueFor(d).word).toBe('Parry!'); d.enemy.attackQueued = false; d.enemy.stagger = 1; expect(cueFor(d).key).toBe('Space'); });
});

describe('the first dance', () => {
  it('waits for every step, counts none of them, and then the music starts', async () => {
    const { DanceState } = await import('../src/sim/dance.js'); const d = new DanceState({ rng: () => 0.4, novice: true }); d.start(); for (let i = 0; i < 1200; i++) d.update(1 / 30); expect(d.teaching).toBe(true); expect(d.lesson.dir).toBe('left'); expect(d.hits.miss).toBe(0); d.hit('up'); expect(d.grace).toBe(55);
    let turned = false; for (let i = 0; i < 2000 && d.teaching; i++) { const n = d.lesson; if (n && !d.holding && n.time - d.time < 0.05) { if (n.hold && !turned) { d.hit(n.dir); d.release(n.dir); expect(d.lesson).toBe(n); turned = true; } d.hit(n.dir); } d.update(1 / 30); }
    expect(d.teaching).toBe(false); expect(d.movement).toBe(1); expect(d.grace).toBe(55); expect(d.notes.length).toBeGreaterThan(10); expect(d.hits.good).toBe(0); const e = new DanceState({ rng: () => 0.4 }); e.start(); expect(e.movement).toBe(1);
  });
});

describe('a married captain', () => {
  const won = () => ({ success: true, affection: 60, grace: 80, info: [] }), wed = () => { const w = make(); const d = DAUGHTERS.find((q) => Object.values(w.ports).some((p) => p.daughterId === q.id && p.owner === 'England')); w.relations[d.id].affection = 100; return { w, d }; };
  it('is given a dowry and counted as family by her crown', () => { const { w, d } = wed(), g = w.player.gold, r0 = w.reputation('England'), r = marry(w, d.id); expect(r.ok).toBe(true); expect(r.dowry).toBeGreaterThan(900); expect(w.player.gold).toBe(g + r.dowry); expect(w.reputation('England')).toBeGreaterThan(r0); });
  it('may dance with his own wife, but not with anybody else', () => { const { w, d } = wed(); marry(w, d.id); const a = won(); applyDanceResult(w, d.id, a); expect(a.reputation).toBeGreaterThan(0); expect(a.scandal).toEqual([]); const b = won(); applyDanceResult(w, DAUGHTERS.find((q) => q.id !== d.id).id, b); expect(b.scandal).toContain('a married captain'); });
  it('has news waiting at home, of a different kind each time, and not every night', () => { const { w, d } = wed(); expect(comeHome(w, d.id)).toBeNull(); marry(w, d.id); const told = []; for (let i = 0; i < 3; i++) { expect(homeDue(w, d.id)).toBe(true); told.push(comeHome(w, d.id)); expect(comeHome(w, d.id)).toBeNull(); w.time.totalDays += 5; } expect(new Set(told).size).toBe(3); });
  it('leaves no wife to the heir, who cannot court her either', () => { const { w, d } = wed(); marry(w, d.id); createHeir(w, { name: 'Next', specialty: 'Navigation' }); expect(isWife(w, d.id)).toBe(false); expect(homeDue(w, d.id)).toBe(false); w.relations[d.id].affection = 100; expect(marry(w, d.id).ok).toBe(false); });
  it('is answered by every one of them', () => { for (const d of DAUGHTERS) expect(answerOf(d).length).toBeGreaterThan(20); });
});
