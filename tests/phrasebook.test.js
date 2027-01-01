import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Phrasebook } from '../src/core/phrasebook.js';
import { LOCALES } from '../src/core/i18n.js';
import { catalogue } from '../tools/extract-strings.mjs';

const table = (l) => JSON.parse(readFileSync(`src/locales/${l}.json`, 'utf8')), holes = (s) => [...new Set(s.match(/\{\d+\}/g) || [])].sort().join();
const others = Object.keys(LOCALES).filter((l) => l !== 'en');

describe('the languages of the game', () => {
  const now = catalogue();
  it('has a catalogue that matches the source (run node tools/extract-strings.mjs)', () => { expect(table('en')).toEqual(now); }, 60000);
  it.each(others)('%s covers every word of the interface, the messages and the people in the streets', (l) => {
    const t = table(l); for (const k of ['ui', 'game', 'scene']) expect(now[k].filter((s) => !(s in t)), k).toEqual([]);
  });
  it.each(others)('%s keeps every name and sum that the English carries', (l) => { expect(Object.entries(table(l)).filter(([a, b]) => holes(a) !== holes(b) || !b.trim())).toEqual([]); });
});

describe('the phrasebook', () => {
  const es = new Phrasebook({ Sugar: 'Azúcar', January: 'enero', England: 'Inglaterra', 'the governor': 'el gobernador', '{0} is starving.': '{0} pasa hambre.', 'By order of {0}, nobody may trade in {1} here.': 'Por orden de {0}, aquí nadie comercia con {1}.', '{0} · Wealth {1} · {2}': '{0} · Riqueza {1} · {2}', 'Go ashore.': 'Baja a tierra.' }, 'es');
  it('fills the holes in the other language, and joins the words as it does', () => { expect(es.say('By order of the governor, nobody may trade in sugar here.')).toBe('Por orden del gobernador, aquí nadie comercia con azúcar.'); });
  it('leaves names alone', () => { expect(es.say('Port Royale is starving.')).toBe('Port Royale pasa hambre.'); });
  it('never says half a sentence in each language', () => {
    const half = 'Go ashore. The old man on the quay has been waiting for you.'; expect(es.say(half)).toBe(half);
    const hole = 'the man who came with the last boat from home is starving.'; expect(es.say(hole)).toBe(hole);
  });
  it('knows a line by its parts', () => { expect(es.say('England · Wealth 4')).toBe('Inglaterra · Riqueza 4'); expect(es.say('· England')).toBe('· Inglaterra'); });
  it('writes the date as it is written there', () => { expect(es.say('1 January 1680')).toBe('1 de enero de 1680'); });
  it('keeps the space around the words, and quotes as they do', () => { expect(es.say('  “Go ashore.” ')).toBe('  «Baja a tierra.» '); });
  it('hands back what it does not know, and remembers it', () => { expect(es.say('Splice the mainbrace')).toBe('Splice the mainbrace'); expect([...es.missed]).toContain('Splice the mainbrace'); });
});
