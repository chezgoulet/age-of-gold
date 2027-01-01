// Save/load manager. Uses IndexedDB when available and falls back to
// localStorage (private browsing, older Safari). Saves are versioned JSON with
// a migration chain so old careers keep loading. Full world state is captured;
// nothing that affects the simulation lives only in the renderer.
import { SAVE_VERSION } from '../sim/config.js';
import { migrateLegacyPoint, migrateArchipelago } from '../sim/geography.js';

const DB_NAME = 'golden-age';
const STORE = 'saves';
const LOCAL_KEY = 'golden-age:saves:v1';

const stamp = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`;
/** Every career writes its own autosave, so that beginning one never costs another. Careers begun before that share the old slot. */
export const newCareer = () => `c${stamp()}`;
export const autoSlot = (world) => (world.flags?.career ? `auto-${world.flags.career}` : 'auto');
export const newSlot = () => `save-${stamp()}`;

/** A browser told to keep nothing throws when its stores are so much as looked at. */
export const browserStore = (name) => { try { return globalThis[name] || null; } catch { return null; } };

export class SaveManager {
  constructor({ indexedDB = browserStore('indexedDB'), localStorage = browserStore('localStorage') } = {}) {
    this.idx = indexedDB;
    this.local = localStorage;
    this.db = null;
    this.ready = this._open();
  }
  async _open() {
    if (!this.idx) return null;
    try {
      this.db = await new Promise((resolve, reject) => {
        const req = this.idx.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('IndexedDB blocked'));
      });
    } catch (err) {
      console.warn('[save] IndexedDB unavailable, falling back to localStorage', err);
      this.db = null;
    }
    return this.db;
  }
  async _tx(mode, fn) {
    if (this.db) {
      return new Promise((resolve, reject) => {
        const tx = this.db.transaction(STORE, mode);
        const store = tx.objectStore(STORE);
        const req = fn(store);
        tx.oncomplete = () => resolve(req?.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('transaction aborted'));
      });
    }
    // localStorage fallback
    const all = this._readLocal();
    const result = fn({
      put: (rec) => { all[rec.id] = rec; this._writeLocal(all); return { result: rec.id }; },
      getAll: () => ({ result: Object.values(all) }),
      get: (id) => ({ result: all[id] }),
      delete: (id) => { delete all[id]; this._writeLocal(all); return { result: true }; },
    });
    return result?.result;
  }
  _readLocal() {
    try { return JSON.parse(this.local?.getItem(LOCAL_KEY) || '{}'); } catch { return {}; }
  }
  _writeLocal(all) {
    if (!this.local) throw new Error('This browser keeps nothing');
    this.local.setItem(LOCAL_KEY, JSON.stringify(all)); // a full store throws, and the captain is told
  }
  async list() {
    await this.ready;
    try {
      const rows = await this._tx('readonly', (store) => store.getAll());
      return (rows || []).sort((a, b) => b.savedAt - a.savedAt).map((r) => ({
        id: r.id, name: r.name, savedAt: r.savedAt, year: r.meta?.year, fame: r.meta?.fame,
        age: r.meta?.age, gold: r.meta?.gold, port: r.meta?.port, ship: r.meta?.ship, version: r.version, career: r.meta?.career || null, captain: r.meta?.captain || null,
      }));
    } catch (err) {
      console.warn('[save] list failed', err);
      return [];
    }
  }
  async save(state, { slot = 'auto', name = 'Career' } = {}) {
    await this.ready;
    const payload = migrate(structuredClone(state));
    payload.version = SAVE_VERSION;
    payload.savedAt = Date.now();
    payload.id = slot;
    payload.name = name;
    payload.meta = {
      year: payload.time?.year, fame: payload.player?.fame, age: payload.player?.age,
      gold: payload.player?.gold, port: payload.flags?.atPort || 'At sea',
      ship: payload.ship?.name, seed: payload.seed, career: payload.flags?.career || null, captain: payload.player?.name || null,
    };
    await this._tx('readwrite', (store) => store.put(payload));
    return payload.meta;
  }
  async load(slot = 'auto') {
    await this.ready;
    const rec = await this._tx('readonly', (store) => store.get(slot));
    if (!rec) throw new Error(`No save in slot "${slot}"`);
    if (!whole(rec)) throw new Error(`The save in slot "${slot}" is damaged`);
    return migrate(rec);
  }
  async remove(slot) {
    await this.ready;
    return this._tx('readwrite', (store) => store.delete(slot));
  }
  // File export/import for backup and QA determinism.
  export(state) {
    const payload = migrate(structuredClone(state));
    payload.version = SAVE_VERSION;
    payload.savedAt = Date.now();
    return JSON.stringify(payload, null, 1);
  }
  import(json) {
    const data = typeof json === 'string' ? JSON.parse(json) : json;
    if (!data || typeof data !== 'object' || !data.player) throw new Error('Not an Age of Gold save');
    return migrate(data);
  }
}

/** Has a save the parts without which no career can be raised? */
export const whole = (d) => ['player', 'ports', 'time'].every((k) => d?.[k] && typeof d[k] === 'object');

// Migration chain. Each step upgrades one version; add new steps at the end.
export function migrate(data) {
  let v = data.version ?? 1;
  const migrations = {
    1: (d) => {
      d.player = d.player || {};
      d.player.items = d.player.items || [];
      d.player.skills = d.player.skills || {};
      d.politics = d.politics || { reputations: {}, wars: [] };
      d.quests = d.quests || [];
      d.entities = d.entities || [];
      d.flags = d.flags || {};
      v = 2;
      return d;
    },
    2: (d) => {
      // v3: crew morale/food moved onto the flagship; specialist roster added.
      if (d.ship) {
        d.ship.morale ??= 70;
        d.ship.food ??= 20;
        d.ship.specialists ??= {};
      }
      if (d.player) { d.player.deeds ??= []; d.player.log ??= []; }
      v = 3;
      return d;
    },
    3: (d) => {
      // v4: dynasty + relations added.
      d.dynasty = d.dynasty || { generation: 1, heirs: [] };
      d.relations = d.relations || {};
      d.portStates = d.portStates || {};
      v = 4;
      return d;
    },
    4: (d) => {
      // v5: the sea grew, islands were separated and +z became north.
      for (const p of [d.playerPos, d.body, d.view, ...(d.entities || []), ...(d.fleet || [])]) migrateLegacyPoint(p);
      v = 6;
      return d;
    },
    5: (d) => {
      // v6: true coasts, and a sea more than twice as wide.
      for (const p of [d.playerPos, d.body, d.view, ...(d.entities || []), ...(d.fleet || [])]) migrateArchipelago(p);
      v = 6;
      return d;
    },
  };
  while (v < SAVE_VERSION && migrations[v]) data = migrations[v](data);
  if (data.version !== SAVE_VERSION) data.version = SAVE_VERSION;
  return data;
}
