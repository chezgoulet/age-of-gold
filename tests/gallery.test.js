import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { SITTERS, gallery } from '../src/render/gallery.js';
import { PORTS } from '../src/sim/content.js';

describe('portraits', () => {
  it('has a painting for every sitter', () => { for (const who of SITTERS) expect(fs.existsSync(`public/assets/world/portraits/${who}.webp`), who).toBe(true); });
  it('gives a house its own pictures and keeps them', () => {
    expect(gallery('havana', 7)).toEqual(gallery('havana', 7)); expect(new Set(gallery('havana', 12)).size).toBe(12);
    expect(new Set(PORTS.map((p) => gallery(p.id, 1)[0])).size).toBeGreaterThan(7);
  });
});
