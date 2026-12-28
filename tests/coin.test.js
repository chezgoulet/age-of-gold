import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { pictureAt } from '../src/ui/coin.js';
import { aground } from '../src/ui/aground.js';

describe('the doubloon', () => {
  it('begins facing you, rocks both ways and never skips', () => {
    expect(Math.abs(pictureAt(0) - 23.5)).toBeLessThan(1); const seen = new Set(); let was = pictureAt(0);
    for (let t = 0; t < 14; t += 1 / 60) { const i = pictureAt(t); expect(Math.abs(i - was)).toBeLessThanOrEqual(1); was = i; seen.add(i); } expect(seen.size).toBe(48);
  });
  it('is the mark on the loading, title and failure screens, and its pictures ship', () => {
    const page = readFileSync('index.html', 'utf8'); expect(page).toMatch(/id="loading"[\s\S]*brand\/coin\.webp/); expect(page).toMatch(/rel="icon"[^>]*brand\/icon-48/);
    expect(readFileSync('src/ui/ui.js', 'utf8')).toMatch(/class="title-crest coin"/); expect(aground(new Error('x'))).toMatch(/brand\/coin\.webp/);
    for (const f of ['coin.webp', 'coin-turn.webp', 'icon-48.png', 'icon-180.png']) expect(existsSync(`public/brand/${f}`), f).toBe(true);
  });
});
