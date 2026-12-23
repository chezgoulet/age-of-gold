import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { TUNES, SETS, arrange, notes } from '../src/core/score.js';
import { surfaceAt, footfalls } from '../src/game/soundscape.js';
import { generateTownLayout } from '../src/render/port.js';

const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);

describe('score', () => {
  it('keeps every tune and its harmony the same length', () => {
    for (const t of Object.values(TUNES)) expect(sum(t.chords, (c) => c.beats), t.name).toBeCloseTo(sum(t.melody, (n) => n[1]), 6);
  });
  it('arranges every mode into ordered, finite, playable notes', () => {
    for (const [mode, set] of Object.entries(SETS)) for (const name of set.tunes) {
      const { events, length } = arrange(set, TUNES[name], { intensity: 0.8, seed: 3 }); expect(events.length, `${mode}/${name}`).toBeGreaterThan(20); expect(length).toBeGreaterThan(10);
      events.forEach((e, i) => { expect(e.filter((_, k) => k !== 1).every(Number.isFinite)).toBe(true); expect(e[2]).toBeGreaterThan(20); expect(e[2]).toBeLessThan(100); if (i) expect(e[0]).toBeGreaterThanOrEqual(events[i - 1][0]); });
    }
  });
  it('covers every mode the game asks for', () => {
    const asked = new Set([...readFileSync('src/game/game.js', 'utf8').matchAll(/setMode\('([a-z]+)'/g)].map((m) => m[1])); expect(asked.size).toBeGreaterThan(5);
    for (const m of asked) expect(SETS[m], m).toBeTruthy();
  });
  it('rejects a mistyped note', () => { expect(() => notes('H4:1')).toThrow(); expect(notes('A4:1 -:2')).toEqual([[69, 1], [null, 2]]); });
});

describe('recordings', () => {
  const index = JSON.parse(readFileSync('public/audio/index.json', 'utf8'));
  it('ships every take it lists, in under 6 MB, with credits', () => {
    for (const [n, i] of Object.entries(index)) for (const f of i.loop ? [n] : Array.from({ length: i.n }, (_, k) => `${n}${k + 1}`)) expect(existsSync(`public/audio/${f}.ogg`), f).toBe(true);
    expect(sum(readdirSync('public/audio'), (f) => statSync(`public/audio/${f}`).size)).toBeLessThan(6e6); expect(existsSync('public/audio/CREDITS.md')).toBe(true);
  });
  it('has a recording behind every name the engine plays', () => {
    const src = readFileSync('src/core/audio.js', 'utf8'), play = src.slice(src.indexOf('const PLAY'), src.indexOf('const BEDS')); const used = [...play.matchAll(/: \['([a-z]+)'/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(20); for (const n of used) expect(index[n], n).toBeTruthy();
  });
});

describe('footsteps', () => {
  it('knows planks from paving from sand', () => {
    const l = generateTownLayout({ id: 'port_royale', size: 5, wealth: 0.8, owner: 'England' }); expect(surfaceAt(l, 0, 60)).toBe('wood'); expect(surfaceAt(l, 12, 50)).toBe('stone'); expect(surfaceAt(l, l.islandRadius * 0.95, -20)).toBe('soft');
  });
  it('lands each foot once a stride, across the loop, and not on a change of clip', () => {
    let n = 0; for (let i = 1; i <= 200; i++) n += footfalls('run', ((i - 1) / 50) % 1, (i / 50) % 1); expect(n).toBe(8);
    expect(footfalls('run', 0.1, 0.9)).toBe(0); expect(footfalls('idle', 0.1, 0.2)).toBe(0); expect(footfalls('walk', undefined, 0.5)).toBe(0);
  });
});
