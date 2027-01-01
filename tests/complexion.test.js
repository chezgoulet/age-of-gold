import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';

const dir = new URL('../public/assets/world/people/', import.meta.url);
const faces = JSON.parse(readFileSync(new URL('faces.json', dir))).people;

describe('face charts', () => {
  it('gives everyone with a face their own fine skin', () => {
    for (const name of Object.keys(faces)) expect(existsSync(new URL(`${name}.skin.webp`, dir)), name).toBe(true);
  });
  it('lays each chart round the head it belongs to', () => {
    for (const [name, f] of Object.entries(faces)) {
      const [axis, low, tall, mouth] = f.chart, eye = f.eyes;
      expect(eye[2] - axis, `${name}: eyes in front of the axis`).toBeGreaterThan(0.05);
      expect((eye[1] - low) / tall, `${name}: eyes near the middle`).toBeGreaterThan(0.4);
      expect((eye[1] - low) / tall, `${name}: eyes near the middle`).toBeLessThan(0.7);
      expect(eye[1] - mouth, `${name}: mouth below the eyes`).toBeGreaterThan(0.045);
      expect(eye[1] - mouth, `${name}: mouth below the eyes`).toBeLessThan(0.1);
      expect(f.lips[0], `${name}: lips redder than green`).toBeGreaterThan(f.lips[1]);
    }
  });
});
