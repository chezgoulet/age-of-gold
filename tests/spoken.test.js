// Whole careers are played and every line they put in the log or the news is said in the other languages.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Phrasebook } from '../src/core/phrasebook.js';
import { tradeLabel } from '../src/sim/gossip.js';
import { World } from '../src/sim/world.js';
import { runPlaystyle, allPlaystyles } from '../src/sim/playstyles.js';

describe('what a career says', () => {
  const said = new Set(), take = (o) => { for (const t of typeof o === 'string' ? [o] : [o?.text, o?.line, o?.reason, o?.quest?.brief, o?.quest?.objective]) if (typeof t === 'string' && / /.test(t)) said.add(t); };
  it('is a great deal', () => {
    const log = World.prototype.log, heard = new WeakSet();
    World.prototype.log = function (text, kind) { take(text); if (!heard.has(this)) { heard.add(this); const emit = this.events.emit; this.events.emit = function (name, o) { take(o); return emit.apply(this, arguments); }; } return log.call(this, text, kind); };
    try { for (const s of allPlaystyles()) runPlaystyle(s, 'normal', 7); } finally { World.prototype.log = log; }
    expect(said.size).toBeGreaterThan(300);
  }, 240000);
  it.each(['es', 'fr'])('is all said in %s', (l) => { const b = new Phrasebook(JSON.parse(readFileSync(`src/locales/${l}.json`, 'utf8')), l); for (const t of said) b.say(t); expect([...b.missed]).toEqual([]); });
  it.each(['es', 'fr'])('knows every trade in the street in %s', (l) => { const t = JSON.parse(readFileSync(`src/locales/${l}.json`, 'utf8')); for (const role of ['dockworker', 'vendor', 'tavern', 'patrician', 'courtier', 'scoundrel', 'native', 'refugee', 'pickpocket', 'guard', 'smuggler', 'drunk', 'fisher', 'keeper', 'salter', 'miller', 'lookout', 'clerk', 'fishwife', 'angler', 'carter', 'rower', 'sailor', 'child', 'beggar', 'soldier', 'elder', 'porter']) expect(t[tradeLabel(role)], role).toBeTruthy(); });
  it('names the towns and countries whole', () => { const b = new Phrasebook(JSON.parse(readFileSync('src/locales/es.json', 'utf8')), 'es'); expect(b.say('The governor of Port Royale mounts new guns on the wall.')).toBe('El gobernador de Port Royale monta cañones nuevos en la muralla.'); expect(b.say('Coro lies to the west. Take her there. The mark keeps to deep water.')).toContain('al oeste'); });
});
