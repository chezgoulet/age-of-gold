import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { World } from '../src/sim/world.js';
import { REPLIES, townNews, townTalk } from '../src/sim/gossip.js';

describe('talk in the street', () => {
  it('has an answer for every subject anybody can raise', () => {
    const src = ['gossip', 'chases', 'history'].map((f) => readFileSync(`src/sim/${f}.js`, 'utf8')).join('\n'), topics = new Set([...src.matchAll(/topic: '([a-z]+)'/g), ...src.matchAll(/\badd\('([a-z]+)',/g)].map((m) => m[1])); expect(topics.size).toBeGreaterThan(9); for (const t of topics) expect(REPLIES, t).toContain(t);
  });
  it('can take in the news of a plundered ship', () => {
    const w = new World({ seed: 4, eraId: '1660', player: { name: 'A', specialty: 'Navigation', nation: 'Netherlands' } }); w.giveStartingShip('sloop'); const p = w.ports.st_kitts; w.flags.seaNews = [{ day: w.time.totalDays, what: 'plundered', ship: 'The Lucky Martha', to: p.id, of: p.owner, by: 'Pirate' }]; expect(townNews(w, p).some((n) => n.topic === 'sea')).toBe(true);
    for (let i = 0; i < 400; i++) for (const l of townTalk(w, p, w.rng)) expect(typeof l).toBe('string');
  });
});
