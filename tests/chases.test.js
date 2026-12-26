import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { preysOn, prospects, rescued, seaNews, way, might, the } from '../src/sim/chases.js';

const sea = (seed = 11) => { const w = new World({ seed, player: { name: 'x', specialty: 'Navigation', nation: 'England' } }); w.giveStartingShip('sloop'); w.playerPos = { x: 12300, z: 5000 }; w.ai.peopled = true; w.ai.spawnClock = -1e9; w.politics.wars = []; w.weather.storm = 0; w.weather.windSpeed = 14; return w; };
const at = (w, kind, nation, dx, dz, classId) => w.ai.spawnShip({ kind, nation, x: 14040 + dx, z: 5504 + dz, classId });
const run = (w, secs, until = () => false) => { for (let i = 0; i < secs * 30 && !until(); i++) w.ai.update(1 / 30); };

describe('captains among themselves', () => {
  it('are named decently', () => { expect(the('Le Soleil')).toBe('Le Soleil'); expect(the('Black Tern')).toBe('the Black Tern'); expect(the('Lasting Hope')).toBe('the Lasting Hope'); });
  it('know their enemies', () => {
    const w = sea(), p = at(w, 'pirate', 'Pirate', 0, 0), m = at(w, 'merchant', 'Spain', 50, 0), n = at(w, 'navy', 'France', 90, 0), m2 = at(w, 'merchant', 'France', 60, 0);
    expect(preysOn(w, p, m)).toBe(true); expect(preysOn(w, m, p)).toBe(false); expect(preysOn(w, n, p)).toBe(true); expect(preysOn(w, n, m)).toBe(false); expect(preysOn(w, n, m2)).toBe(false);
    w.politics.wars = [['France', 'Spain']]; expect(preysOn(w, n, m)).toBe(true);
  });
  it('chase, run and guard without the player', () => {
    const w = sea(), p = at(w, 'pirate', 'Pirate', 0, 0, 'brigantine'), m = at(w, 'merchant', 'Spain', 150, 0, 'fluyt'); run(w, 6);
    expect(p.ai.mode).toBe('chase'); expect(p.ai.foe).toBe(m.id); expect(m.ai.mode).toBe('evade');
    const w2 = sea(), n = at(w2, 'navy', 'Spain', 0, 0, 'frigate'), t = at(w2, 'merchant', 'Spain', 150, 0, 'fluyt'); w2.politics.wars = [['France', 'Spain']]; run(w2, 6); expect(n.ai.mode).toBe('escort'); expect(n.ai.foe).toBe(t.id);
  });
  it('rob a ship that strikes, and her port goes short', () => {
    const w = sea(6), p = at(w, 'pirate', 'Pirate', 0, 0, 'brigantine'), m = at(w, 'merchant', 'Spain', 60, 0, 'fluyt'); m.cargo = { sugar: 30 }; m.hull = m.hullMax * 0.5; m.gold = 1000; p.gold = 0; m.goalPort = 'havana'; const seen = []; w.events.on('seaAffair', (a) => seen.push(a.what)); const had = w.ports.havana.market.sugar.stock;
    run(w, 400, () => seen.includes('plundered') || !m.alive); expect(seen[0]).toBe('opens');
    if (m.alive) { expect(p.cargo.sugar).toBeGreaterThanOrEqual(30); expect(p.gold).toBe(900); expect(m.robbed).toBe(true); expect(p.rested).toBeGreaterThan(0); }
    expect(w.ports.havana.market.sugar.stock).toBeLessThan(Math.max(1, had)); expect(seaNews(w, w.ports.havana).length).toBe(1); expect(World.deserialize(w.serialize()).flags.seaNews.length).toBe(1);
  });
  it('leave alone a ship the captain has business with', () => {
    const w = sea(), p = at(w, 'pirate', 'Pirate', 0, 0), m = at(w, 'merchant', 'Spain', 80, 0); w.quests.active.push({ id: 'q', targetEntityId: m.id }); expect(prospects(w, p).length).toBe(0); w.quests.active.length = 0; m.engaged = true; expect(prospects(w, p).length).toBe(0);
  });
  it('traders run from a hostile captain and never hunt one', () => {
    const w = sea(); w.addReputation('Spain', -80); const m = w.ai.spawnShip({ kind: 'merchant', nation: 'Spain', x: 12500, z: 5000, classId: 'sloop' }); run(w, 6); expect(m.ai.mode).toBe('flee');
    for (const e of w.entities) if (e.kind === 'merchant') expect(e.ai.mode).not.toBe('hunt');
  });
  it('think better of it in a gale', () => {
    const w = sea(), p = at(w, 'pirate', 'Pirate', 0, 0, 'sloop'), m = at(w, 'merchant', 'Spain', 300, 0, 'fluyt'), s = (x) => prospects(w, p, x).find((o) => o.mode === 'chase')?.score ?? 0; expect(s(1)).toBeLessThan(s(0) - 0.5); expect(prospects(w, m, 0.9).some((o) => o.mode === 'shelter')).toBe(true);
  });
  it('sail faster with the wind than into it, and are worth less when hurt', () => {
    const w = sea(); w.weather.windDir = 0; expect(way(w, { heading: Math.PI * 0.7 })).toBeGreaterThan(way(w, { heading: 0 }) * 1.7); const e = at(w, 'navy', 'Spain', 0, 0, 'frigate'), full = might(e); e.hull *= 0.3; expect(might(e)).toBeLessThan(full * 0.7);
  });
  it('thank whoever drives a pirate off', () => {
    const w = sea(), p = at(w, 'pirate', 'Pirate', 0, 0), m = at(w, 'merchant', 'Spain', 60, 0), g = w.player.gold, r = w.reputation('Spain'); expect(rescued(w, p)).toBe(null); p.ai.wasOn = m.id; m.struck = p.id;
    expect(rescued(w, p)).toMatch(/cheese/); expect(w.player.gold).toBeGreaterThan(g); expect(w.reputation('Spain')).toBeGreaterThan(r); expect(m.struck).toBeUndefined(); expect(m.ai.mode).toBe('trade');
  });
});
