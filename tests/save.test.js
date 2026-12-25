import { describe, it, expect } from 'vitest';
import { migrate, SaveManager, newCareer, autoSlot, newSlot } from '../src/core/save.js';
import { SAVE_VERSION } from '../src/sim/config.js';

class FakeStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

function baseState(version = 1) {
  return {
    version,
    seed: 7,
    eraId: '1680',
    time: { day: 4, year: 1682, hour: 9, totalDays: 3 },
    weather: {},
    player: { name: 'Save Test', gold: 1234, fame: 20 },
    ports: { tortuga: { id: 'tortuga', owner: 'France' } },
    politics: { reputations: {}, wars: [] },
    quests: { available: [], active: [], completed: [] },
    entities: [],
    ship: { classId: 'sloop', hull: 100, crew: 20 },
    fleet: [],
    flags: {},
    nemesisState: {},
    treasureState: {},
    cityState: {},
    fragmentState: {},
    relations: {},
    dynasty: { generation: 1, heirs: [] },
  };
}

describe('save migrations', () => {
  it('upgrades a v1 save to the current version', () => {
    const data = migrate(baseState(1));
    expect(data.version).toBe(SAVE_VERSION);
    expect(Array.isArray(data.player.items)).toBe(true);
    expect(data.player.skills).toBeTypeOf('object');
    expect(data.ship.morale).toBeTypeOf('number');
    expect(data.ship.food).toBeTypeOf('number');
    expect(data.dynasty.generation).toBe(1);
  });

  it('is idempotent for current-version saves', () => {
    const data = migrate(baseState(SAVE_VERSION));
    expect(data.version).toBe(SAVE_VERSION);
    expect(data.player.name).toBe('Save Test');
  });

  it('migrates partial v2/v3 saves', () => {
    const v2 = migrate({ ...baseState(2), ship: { classId: 'sloop' } });
    expect(v2.ship.specialists).toBeTypeOf('object');
    expect(v2.version).toBe(SAVE_VERSION);
  });
});

describe('SaveManager fallback storage', () => {
  it('saves, lists, loads and deletes a career', async () => {
    const local = new FakeStorage();
    const mgr = new SaveManager({ indexedDB: null, localStorage: local });
    await mgr.save(baseState(SAVE_VERSION), { slot: 'auto', name: 'Career' });
    const rows = await mgr.list();
    expect(rows.length).toBe(1);
    expect(rows[0].gold).toBe(1234);
    const loaded = await mgr.load('auto');
    expect(loaded.player.name).toBe('Save Test');
    await mgr.remove('auto');
    expect((await mgr.list()).length).toBe(0);
  });

  it('rejects non-game JSON on import', () => {
    const mgr = new SaveManager({ indexedDB: null, localStorage: new FakeStorage() });
    expect(() => mgr.import('{"hello":true}')).toThrow();
    const json = mgr.export(baseState(SAVE_VERSION));
    const restored = mgr.import(json);
    expect(restored.player.name).toBe('Save Test');
  });
});

describe('v5 chart migration', () => {
  it('moves the ship view with the rest of the old chart', () => {
    const d = migrate({ ...baseState(4), playerPos: { x: 2000, z: 1400 }, view: { x: 2000, z: 1400, heading: 1 } });
    expect({ x: d.view.x, z: d.view.z }).toEqual({ x: d.playerPos.x, z: d.playerPos.z });
    expect(d.view.x).not.toBe(2000);
    expect(d.view.heading).toBe(1);
  });
  it('leaves current saves where they are', () => {
    const d = migrate({ ...baseState(SAVE_VERSION), view: { x: 2000, z: 1400 } });
    expect(d.view).toEqual({ x: 2000, z: 1400 });
  });
});

describe('careers side by side', () => {
  it('gives each career its own autosave and each new save its own row', async () => {
    const mgr = new SaveManager({ indexedDB: null, localStorage: new FakeStorage() }), one = baseState(SAVE_VERSION), two = baseState(SAVE_VERSION);
    one.flags = { career: newCareer() }; two.flags = { career: newCareer() }; expect(autoSlot(one)).not.toBe(autoSlot(two)); expect(autoSlot({ flags: {} })).toBe('auto');
    await mgr.save(one, { slot: autoSlot(one), name: 'Autosave' }); await mgr.save(two, { slot: autoSlot(two), name: 'Autosave' }); await mgr.save(two, { slot: newSlot(), name: 'x' }); await mgr.save(two, { slot: newSlot(), name: 'y' });
    const rows = await mgr.list(); expect(rows.length).toBe(4); expect(rows.find((r) => r.id === autoSlot(one)).career).toBe(one.flags.career);
  });
});
