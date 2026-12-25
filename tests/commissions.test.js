import { describe, it, expect } from 'vitest';
import { homePort } from '../src/sim/settlements.js';
import { World } from '../src/sim/world.js';
import { QUEST_TEMPLATES, PORT_BY_ID } from '../src/sim/content.js';
import { generateQuest, acceptQuest, questTick, notifyQuest, refreshBoard, governorMissions, questMarkers } from '../src/sim/quests.js';
import { openFire } from '../src/sim/piracy.js';
import { roadstead } from '../src/sim/geography.js';
import { offence } from '../src/game/jailbreak.js';

const T = (id) => QUEST_TEMPLATES.find((t) => t.id === id);
const make = (nation = 'England', era = '1680', seed = 5) => {
  const w = new World({ seed, eraId: era, player: { name: 'T', nation } }); w.giveStartingShip('brig'); for (const n of ['England', 'France', 'Spain', 'Netherlands']) w.politics.reputations[n] = n === nation ? 25 : w.isHostile(n, nation) ? -25 : 0;
  const home = homePort(w, nation), at = roadstead(home); w.playerPos = { ...at }; return w;
};
const take = (w, id, opts) => { const q = generateQuest(w, T(id), opts); w.quests.available.push(q); expect(acceptQuest(w, q.id).ok).toBe(true); return q; };
/** Sail beside her, a little astern, until something is settled. */
function voyage(w, q, { stay = false, limit = 9000 } = {}) {
  w.politics.wars = []; let raided = 0, far = 0; w.events.on("convoy", (e) => { if (/pirate/i.test(e.text)) raided++; });
  for (let t = 0; t < limit && w.quests.active.includes(q); t += 0.25) {
    const e = w.entities.find((x) => x.id === q.escortEntityId); if (!e) break;
    for (const p of w.entities) if (p.kind === 'pirate' && p.ai.foe === e.id) p.alive = false; // the captain does his part
    if (!stay) { const d = Math.hypot(e.x - w.playerPos.x, e.z - w.playerPos.z); far = Math.max(far, d); if (d > 90) { w.playerPos.x += (e.x - w.playerPos.x) / d * 3; w.playerPos.z += (e.z - w.playerPos.z) / d * 3; } }
    w.ai.update(0.25); w.time.totalDays += 0.25 / 240; questTick(w, 0.25);
  }
  return { raided, far };
}

describe('escorts', () => {
  it('sail with the captain, draw pirates, and are paid for on arrival', () => {
    const w = make(), q = take(w, 'escort_merchant'), r = voyage(w, q); expect(q.status).toBe('completed'); expect(r.raided).toBeGreaterThan(0); expect(r.far).toBeLessThan(1000);
  }, 240000); // a whole passage, tick by tick
  it('wait for a captain who does not come', () => { const w = make(), q = take(w, 'escort_merchant'), e = w.entities.find((x) => x.id === q.escortEntityId); voyage(w, q, { stay: true, limit: 900 }); expect(e.alive).toBe(true); expect(Math.hypot(e.x - w.playerPos.x, e.z - w.playerPos.z)).toBeLessThan(1000); expect(q.status).toBe('active'); });
  it('are not paid by turning up at the port alone, and fail with the ship', () => {
    const w = make(), q = take(w, 'escort_merchant'), g = w.player.gold; w.flags.atPort = q.dest; questTick(w, 0.1); expect(q.status).toBe('active'); expect(w.player.gold).toBe(g);
    w.flags.atPort = null; w.entities.find((x) => x.id === q.escortEntityId).alive = false; questTick(w, 0.1); expect(q.status).toBe('failed');
  });
  it('fail if you fire on her yourself', () => { const w = make(), q = take(w, 'escort_merchant'); openFire(w, w.entities.find((x) => x.id === q.escortEntityId)); expect(q.status).toBe('failed'); });
});

describe('other commissions', () => {
  it('never offer a town that is not an enemy of the captain', () => {
    for (const [n, era] of [['England', '1680'], ['France', '1660'], ['Netherlands', '1630']]) { const w = make(n, era); for (let i = 0; i < 60; i++) { const q = generateQuest(w, T('take_port')); if (q.type === 'conquest') { expect(w.shunned(w.ports[q.dest].owner)).toBe(true); expect(q.origin).not.toBe(q.dest); } } for (const p of Object.values(w.ports)) for (const q of governorMissions(w, p.id)) if (q.type === 'conquest') expect(w.ports[q.dest].owner).not.toBe(n); }
  });
  it('pay for a town only to the man who took it', () => {
    const w = make(), foe = Object.values(w.ports).find((p) => p.isPort && w.shunned(p.owner)) || Object.values(w.ports).find((p) => p.isPort && p.owner !== 'England'), q = take(w, 'take_port', { dest: PORT_BY_ID.get(foe.id), origin: PORT_BY_ID.get('port_royale') }), g = w.player.gold;
    foe.owner = 'England'; questTick(w, 0.1); expect(q.status).toBe('failed'); expect(w.player.gold).toBe(g);
    const w2 = make(), q2 = take(w2, 'take_port', { dest: PORT_BY_ID.get(foe.id), origin: PORT_BY_ID.get('port_royale') }); notifyQuest(w2, 'portCaptured', { portId: foe.id }); expect(q2.status).toBe('completed');
  });
  it('clear settled business off the board', () => { const w = make(); for (const p of Object.values(w.ports)) if (p.isPort) p.owner = 'England'; refreshBoard(w); expect(w.quests.available.some((q) => q.type === 'conquest')).toBe(false); expect(w.quests.available.length).toBeGreaterThan(30); });
  it('put a courier to sea who can be met, and who gets there if nobody meets him', () => {
    const w = make(), q = take(w, 'intercept_dispatch'), e = w.entities.find((x) => x.id === q.targetEntityId); expect(e.nation).toBe(w.ports[q.dest].owner); expect(questMarkers(w).find((m) => m.quest === q).pos.x).toBe(e.x);
    openFire(w, e); expect(w.ai.isHostileToPlayer(e)).toBe(true); notifyQuest(w, 'shipDefeated', { entityId: e.id }); expect(q.status).toBe('completed');
    const q2 = take(w, 'intercept_dispatch'), e2 = w.entities.find((x) => x.id === q2.targetEntityId), to = roadstead(w.ports[q2.dest]); e2.x = to.x + 40; e2.z = to.z; questTick(w, 0.1); expect(q2.failReason).toMatch(/delivered/);
  });
  it('name the man they mean', () => { const w = make(), q = generateQuest(w, T('bounty_nemesis')); expect(q.targetNemesis).toBeTruthy(); expect(q.objective).toContain(q.targetName); for (const s of Object.values(w.nemesisState)) s.defeated = true; expect(generateQuest(w, T('bounty_nemesis')).type).toBe('bounty'); });
  it('send you to a gaol that has a door, and a friendly crown minds', () => {
    const w = make(); for (let i = 0; i < 40; i++) expect(PORT_BY_ID.get(generateQuest(w, T('rescue_prisoner')).dest).type).toBe('port');
    const before = w.reputation('England'); expect(offence(w, Object.values(w.ports).find((p) => p.owner === 'England')).length).toBe(1); expect(w.reputation('England')).toBe(before - 8);
  });
});
