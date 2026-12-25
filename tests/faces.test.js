import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { Face, GAZE, Drape, viseme, setBreeze, breeze } from '../src/render/faces.js';
import zlib from 'node:zlib';
import { Crowd, inLens, KIN, kinOf, hashSeed } from '../src/render/people.js';
import { DuelState } from '../src/sim/duel.js';

const DIR = 'public/assets/world/people/';
const unpack = (p) => [p % 64, Math.floor(p / 64) % 64, Math.floor(p / 4096) % 64, Math.floor(p / 262144) % 32];

describe('faces', () => {
  it('has expression shapes that match every model vertex for vertex', () => {
    const { people } = JSON.parse(fs.readFileSync(`${DIR}faces.json`)), bin = fs.readFileSync(`${DIR}faces.bin`);
    for (const name of Object.keys(JSON.parse(fs.readFileSync(`${DIR}index.json`)))) {
      const b = fs.readFileSync(`${DIR}${name}.glb`), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))), m = j.meshes.find((x) => x.name === 'lod0').primitives[0];
      const f = people[name]; expect(f?.count, name).toBe(j.accessors[m.attributes.POSITION].count);
      const px = new Int8Array(bin.buffer, bin.byteOffset + f.offset, f.count * 16); let jaw = 0, lid = 0;
      for (let i = 0; i < f.count; i++) { jaw = Math.max(jaw, Math.abs(px[i * 4 + 1])); lid = Math.max(lid, Math.abs(px[(f.count + i) * 4 + 1])); }
      expect(jaw, `${name} jaw`).toBeGreaterThan(20); expect(lid, `${name} lids`).toBeGreaterThan(10);
    }
  });
  it('gives people who share a body different features, always the same ones', () => {
    const { people, kin } = JSON.parse(fs.readFileSync(`${DIR}faces.json`)), own = zlib.gunzipSync(fs.readFileSync(`${DIR}kin.bin`)), all = Object.values(people);
    expect(kin.length).toBe(KIN.length); expect(own.length).toBe(all.reduce((n, p) => n + p.count * 4 * KIN.length + p.far * 4, 0));
    const ks = Array.from({ length: 60 }, (_, i) => Math.fround(kinOf('sailor', hashSeed(`man${i}`)))); expect(new Set(ks).size).toBeGreaterThan(55);
    for (const k of ks) { expect(k).toBeGreaterThanOrEqual(0.8999); expect(k).toBeLessThan(0.9999); }
    for (const m of KIN) { const w = ks.map((k) => ((k - 0.9) * m) % 1); expect(Math.max(...w) - Math.min(...w)).toBeGreaterThan(0.7); }
    expect(kinOf('sailor', 7)).toBe(kinOf('sailor', 7)); expect(kinOf('captain', 7)).toBe(1);
  });
  it('marks hats, beards and what a hat hides, near and far', () => {
    const { people } = JSON.parse(fs.readFileSync(`${DIR}faces.json`)), own = zlib.gunzipSync(fs.readFileSync(`${DIR}kin.bin`));
    const tags = (p) => { const near = new Set(), far = new Set(); for (let i = 0; i < p.count; i++) near.add(own[p.kin + i * 4 + 3]); for (let i = 0; i < p.far; i++) far.add(own[p.kin + p.count * 24 + i * 4 + 3]); return [near, far]; };
    for (const n of ['sailor', 'docker', 'topman', 'merchant', 'gentleman', 'pirate', 'maid', 'lady']) for (const t of tags(people[n])) { expect(t.has(0), n).toBe(true); expect(t.has(1), `${n} hat`).toBe(true); expect(t.has(2), `${n} crown`).toBe(true); }
    expect(tags(people.sailor)[0].has(3)).toBe(true); expect(tags(people.sailor)[0].has(4)).toBe(true); expect([...tags(people.captain)[0]]).toEqual([0]);
  });
  it('closes the lips on m, b and p and opens them on vowels', () => {
    expect(viseme('M')).toBe(0); expect(viseme('p')).toBe(0); expect(viseme('a')).toBeGreaterThan(0.5);
    const f = new Face(3); f.say('aaaaaaaaaaaa', 1); for (let i = 0; i < 20; i++) f.update(1 / 60); const open = f.w[0];
    for (let i = 0; i < 120; i++) f.update(1 / 60); expect(open).toBeGreaterThan(0.35); expect(f.line).toBe(null); expect(f.w[0]).toBeLessThan(0.05);
  });
  it('blinks now and then, and the dead keep their eyes shut', () => {
    const f = new Face(5); let most = 0, shut = 0; for (let i = 0; i < 1200; i++) { f.update(1 / 60); most = Math.max(most, f.w[1]); shut += f.w[1] > 0.5; }
    expect(most).toBeGreaterThan(0.7); expect(shut / 1200).toBeLessThan(0.12);
    for (let i = 0; i < 60; i++) f.update(1 / 60, false, 'death'); expect(f.w[1]).toBeGreaterThan(0.95);
  });
  it('meets the eye of whoever is near, looks away now and then, and never rolls', () => {
    const f = new Face(9); let met = 0, away = 0; for (let i = 0; i < 3600; i++) { f.look(1 / 60, 0.2, 0.05, true); for (const k of [0, 1]) expect(Math.abs(f.eye[k])).toBeLessThanOrEqual(GAZE[k] + 1e-6); if (Math.abs(f.eye[0] - 0.2) < 0.02) met++; else away++; }
    expect(met).toBeGreaterThan(away * 1.5); expect(away).toBeGreaterThan(180);
    f.look(1 / 60, 2.6, 0); expect(f.meet).toBe(false); // nobody sees behind his own back
  });
  it('carries the gaze below the whole number of the oldest frame', () => {
    const f = new Face(1); for (const [x, y] of [[0, 0], [1, 1], [-1, -1], [0.5, -0.4]]) {
      f.eye.set([x * GAZE[0], y * GAZE[1]]); const v = Math.fround(4095 + f.packGaze()), q = Math.floor((v - Math.floor(v)) * 2048 + 0.5); expect(Math.floor(v)).toBe(4095);
      expect(Math.abs((q & 63) / 31 - 1 - x)).toBeLessThan(0.02); expect(Math.abs((q >> 6) / 15 - 1 - y)).toBeLessThan(0.04);
    }
  });
  it('knows where the middle of everybody\u2019s eyes is', () => {
    const { people } = JSON.parse(fs.readFileSync(`${DIR}faces.json`)); for (const [n, p] of Object.entries(people)) { expect(Math.abs(p.eyes?.[0]), n).toBeLessThan(0.002); expect(p.eyes[1]).toBeGreaterThan(1.6); expect(p.eyes[2]).toBeGreaterThan(0.1); }
  });
  it('tells the shader where on its ribbon every point of loose hair lies, and never takes an eye for hair', () => {
    const { people } = JSON.parse(fs.readFileSync(`${DIR}faces.json`)), bin = fs.readFileSync(`${DIR}faces.bin`);
    for (const [n, f] of Object.entries(people)) {
      const px = new Int8Array(bin.buffer, bin.byteOffset + f.offset, f.count * 16), w = (k, i) => px[(f.count * k + i) * 4 + 3]; let hair = 0, eye = 0;
      for (let i = 0; i < f.bare; i++) { if (w(1, i) || w(2, i) || w(3, i)) eye++; expect(Math.abs(w(1, i))).toBeLessThan(94); }
      for (let i = f.bare; i < f.count; i++) if (w(1, i) >= 94) { hair++; if (Math.abs(w(2, i)) !== 127 || w(3, i) < 0) throw new Error(`${n} ${i}`); }
      expect(eye, `${n} eyes`).toBeGreaterThan(60); expect(hair % 10, n).toBe(0); if (['sailor', 'merchant', 'docker', 'lady'].includes(n)) expect(hair, n).toBeGreaterThan(2000);
    }
  });
  it('moves nothing below the neck, which the shader does not look at', () => {
    const { people } = JSON.parse(fs.readFileSync(`${DIR}faces.json`)), bin = fs.readFileSync(`${DIR}faces.bin`), own = zlib.gunzipSync(fs.readFileSync(`${DIR}kin.bin`));
    for (const n of ['captain', 'gentleman', 'maid', 'boy', 'girl', 'docker']) {
      const b = fs.readFileSync(`${DIR}${n}.glb`), len = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + len)), m = j.meshes.find((x) => x.name.startsWith('lod0')).primitives[0], v = j.bufferViews[j.accessors[m.attributes.POSITION].bufferView], f = people[n];
      let low = 9; for (let i = 0; i < f.count; i++) { let moved = false; for (let k = 0; k < 10 && !moved; k++) for (let c = 0; c < 3; c++) if (k < 4 ? bin.readInt8(f.offset + (f.count * k + i) * 4 + c) : own.readInt8(f.kin + (f.count * (k - 4) + i) * 4 + c)) moved = true; if (moved) low = Math.min(low, b.readFloatLE(28 + len + (v.byteOffset || 0) + i * 12 + 4)); }
      expect(low, n).toBeGreaterThan(1.44);
    }
  });
  it('packs into a float32 without loss', () => {
    const f = new Face(1); f.w.set([1, 0.5, 0.25, 1]); const p = f.pack(); expect(Math.fround(p)).toBe(p); expect(unpack(p)).toEqual([63, 32, 16, 31]); expect(p).toBeGreaterThan(8388607);
  });
});

describe('camera in a crowd', () => {
  it('leaves out only whoever it is standing in', () => {
    const at = (x, z) => { const m = new Array(16).fill(0); m[12] = x; m[14] = z; return m; }, eye = { x: 0, y: 1.6, z: 0 };
    expect(inLens(at(0.3, 0.3), eye)).toBe(true); expect(inLens(at(0, 1), eye)).toBe(false); expect(inLens(at(0, 0), { ...eye, y: 6 })).toBe(false);
  });
});

describe('close-up budget', () => {
  it('draws in when the street is packed and opens out again', () => {
    const c = Object.create(Crowd.prototype); expect(c.near).toBe(12);
    for (let i = 0; i < 200; i++) c._budget(40); expect(c.near).toBe(5);
    c._budget(14); expect(c.near).toBe(5); for (let i = 0; i < 200; i++) c._budget(3); expect(c.near).toBe(12);
  });
});

describe('coat tails', () => {
  it('trail a runner, settle when they stop, and ignore teleports', () => {
    setBreeze(0, 0, 1); expect(breeze[3]).toBeGreaterThan(0); const d = new Drape(); let z = 0;
    for (let i = 0; i < 60; i++) { z += 6 / 60; d.update(1 / 60, 0, z, 0); } expect(d.v[1]).toBeLessThan(-0.1);
    for (let i = 0; i < 180; i++) d.update(1 / 60, 0, z, 0); expect(Math.abs(d.v[1])).toBeLessThan(0.01);
    d.update(1 / 60, 500, 900, 0); expect(Math.hypot(d.v[0], d.v[1])).toBeLessThan(0.03);
  });
});

describe('duel stunts', () => {
  const duel = (o = {}, r = 0) => new DuelState({ rng: () => r, ...o });
  it('swings once, then waits for another line', () => {
    const d = duel(); const hp = d.enemy.hp; expect(d.swing()).toBe('hit'); expect(d.enemy.hp).toBeLessThan(hp); expect(d.player.dodgeTimer).toBeGreaterThan(0.5);
    expect(d.swing()).toBe(false); d.player.ropeTimer = 0; d.player.stamina = 100; expect(d.swing()).toBe('hit');
    expect(duel({}, 0.99).swing()).toBe('miss');
  });
  it('has no rigging or crates in a ruin', () => { const d = duel({ crateAvailable: false }); expect(d.swing()).toBe(false); expect(d.throwCrate()).toBe(false); });
  it('cannot be won by taunting', () => { const d = duel(); expect(d.taunt()).toBe(true); expect(d.taunt()).toBe(false); });
});
