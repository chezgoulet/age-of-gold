import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { SaveManager } from '../src/core/save.js';
import { World } from '../src/sim/world.js';
import { SAVE_VERSION, TIME } from '../src/sim/config.js';

// Careers written by the builds of those days, not made up here: eight days at sea off Port Royale, with 53 or 54 ports.
const dir = new URL('./fixtures/', import.meta.url), old = readdirSync(dir).filter((f) => f.startsWith('career-'));
describe('careers from older builds', () => {
  it.each(old)('%s opens and lives on', (f) => {
    const data = new SaveManager({ indexedDB: null, localStorage: null }).import(gunzipSync(readFileSync(new URL(f, dir))).toString()), gold = data.player.gold;
    expect(data.version).toBe(SAVE_VERSION); const w = World.deserialize(data), day = w.time.totalDays; w.playerPos = { x: data.view.x, z: data.view.z };
    expect(w.player.gold).toBe(gold); expect(Object.keys(w.ports).length).toBeGreaterThanOrEqual(53); for (const p of Object.values(w.ports)) expect(Number.isFinite(p.lat) && Number.isFinite(p.lon), p.id).toBe(true);
    for (let t = 0; t < TIME.secondsPerDay * 3; t += 0.25) w.advance(0.25);
    expect(w.time.totalDays).toBeGreaterThan(day); for (const e of w.entities) expect(Number.isFinite(e.x) && Number.isFinite(e.z), e.name).toBe(true);
    expect(() => JSON.stringify(w.serialize())).not.toThrow();
  });
});
