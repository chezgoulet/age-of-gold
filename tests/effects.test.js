// Everything a skill, item, specialist or trade promises must do something, and in the right direction.
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { SKILL_NODES, ITEM_BY_ID, DAUGHTERS } from '../src/sim/content.js';
import { SPECIALISTS, crewTick, crewCasualties } from '../src/sim/crew.js';
import { startPoints } from '../src/sim/config.js';
import { derivedStats } from '../src/sim/player.js';
import { quoteFor, sundriesStock, buyItem } from '../src/sim/economy.js';
import { resolveBroadside, hullTick } from '../src/sim/combat.js';
import { DuelState, duelSkill, captainSkillFor } from '../src/sim/duel.js';
import { effectiveLoadout } from '../src/sim/weapons.js';
import { DanceState } from '../src/sim/dance.js';
import { ShipBody } from '../src/render/ship.js';
import { RNG } from '../src/core/rng.js';

const world = (specialty = 'none', difficulty = 'normal', seed = 5) => { const w = new World({ seed, eraId: '1680', difficulty, player: { name: 'T', specialty, nation: 'England' } }); w.giveStartingShip('brig'); w.player.specialty = specialty; return w; };
const prey = () => ({ classId: 'galleon', hull: 5000, hullMax: 5000, sails: 1, crew: 400, crewMax: 400 });
const salvo = (modifiers, type = 'round', range = 120, shooter = {}) => {
  let hull = 0, crew = 0, sails = 0; const rng = new RNG(9);
  for (let i = 0; i < 200; i++) { const t = prey(); resolveBroadside(null, { classId: 'brig', hull: 100, hullMax: 100, ...shooter }, t, type, { range, shots: 10, rng, modifiers }); hull += 5000 - t.hull; crew += 400 - t.crew; sails += 1 - t.sails; }
  return { hull, crew, sails };
};

describe('promised effects', () => {
  it('has a rule reading every effect that anything grants', () => {
    const keys = new Set();
    for (const n of SKILL_NODES.values()) Object.keys(n.effect || {}).forEach((k) => keys.add(k));
    for (const i of ITEM_BY_ID.values()) if (i.type !== 'weapon') Object.keys(i.effect || {}).forEach((k) => keys.add(k));
    for (const s of SPECIALISTS) Object.keys(s.effect).forEach((k) => keys.add(k));
    for (const s of Object.values(startPoints.specialty)) Object.keys(s).forEach((k) => keys.add(k));
    keys.delete('suspicion'); // disguises are read by name when you steal ashore
    const code = execSync("find src -name '*.js'").toString().trim().split('\n').map((f) => fs.readFileSync(f, 'utf8')).join('\n');
    const dead = [...keys].filter((k) => !new RegExp(`(modifiers|mods|\\bm|traits|effect)\\)?\\??\\.${k}\\b`).test(code));
    expect(dead).toEqual([]);
  });

  it('puts hired specialists and carried tools to work', () => {
    const w = world(); const before = w.modifiers;
    for (const s of SPECIALISTS) w.ship.specialists[s.id] = { name: s.name };
    w.player.items.surgeon_kit = 1; w.player.items.spyglass = 1;
    const m = w.modifiers;
    for (const k of ['reload', 'accuracy', 'speed', 'windward', 'repair', 'flooding', 'haggle', 'spoilage', 'food', 'morale']) expect(m[k], k).toBeGreaterThan(before[k] || 0);
    expect(m.heal).toBeCloseTo(0.7); expect(m.sight).toBe(2);
  });

  it('makes a haggler buy cheaper and sell dearer', () => {
    const plain = world(), sharp = world('Wit & Charm'), id = 'jewels', port = plain.ports.tortuga;
    expect(quoteFor(sharp, port, id, 'buy')).toBeLessThan(quoteFor(plain, port, id, 'buy'));
    expect(quoteFor(sharp, port, id, 'sell')).toBeGreaterThan(quoteFor(plain, port, id, 'sell'));
    expect(quoteFor(world('none', 'hard'), port, id, 'buy')).toBeGreaterThan(quoteFor(world('none', 'easy'), port, id, 'buy'));
  });

  it('makes gunnery tell', () => {
    const base = salvo({}), trained = salvo(derivedStats({ specialty: 'Gunnery', items: {}, skills: [] }, null));
    expect(trained.hull).toBeGreaterThan(base.hull * 1.1);
    expect(salvo({ chain: 0.25 }, 'chain').sails).toBeGreaterThan(salvo({}, 'chain').sails * 1.1);
    expect(salvo({ grape: 0.25 }, 'grape').crew).toBeGreaterThan(salvo({}, 'grape').crew * 1.1);
    expect(salvo({ pointBlank: 0.4 }, 'round', 30).hull).toBeGreaterThan(salvo({}, 'round', 30).hull * 1.3);
    expect(salvo({ pointBlank: 0.4 }).hull).toBeCloseTo(base.hull, 3);
    expect(salvo({ lineDamage: 0.25 }, 'round', 120, { classId: 'first_rate' }).hull).toBeGreaterThan(salvo({}, 'round', 120, { classId: 'first_rate' }).hull * 1.2);
    const t = prey(); resolveBroadside(null, { classId: 'brig', hull: 1, hullMax: 1 }, t, 'round', { range: 60, shots: 10, rng: new RNG(1), modifiers: { fire: 1 } });
    const hull = t.hull; for (let i = 0; i < 600; i++) hullTick(t, 0.1); expect(t.hull).toBeLessThan(hull * 0.95); expect(t.burning).toBe(0);
  });

  it('gives a navigator more sea in a day, above all to windward', () => {
    const run = (modifiers, heading) => { const b = new ShipBody({ heading, classId: 'sloop' }); for (let i = 0; i < 1200; i++) b.update(1 / 20, { wind: { dir: 0, speed: 14 }, modifiers }); return Math.hypot(b.x, b.z); };
    const nav = startPoints.specialty.Navigation, close = 60 * Math.PI / 180;
    expect(run(nav, 1.6)).toBeGreaterThan(run({}, 1.6) * 1.1);
    expect(run(nav, close) / run({}, close)).toBeGreaterThan(run(nav, 1.6) / run({}, 1.6));
    expect(run({ running: 0.1 }, Math.PI)).toBeGreaterThan(run({}, Math.PI) * 1.05);
    const set = (m) => { const b = new ShipBody({ classId: 'sloop' }); b.sailState = 0; b.update(0.05, {}); b.sailState = 2; let t = 0; while (b.canvas < 1 && t < 20) { b.update(0.05, { modifiers: m }); t += 0.05; } return t; };
    expect(set({ sailSpeed: 0.5 })).toBeCloseTo(set({}) / 2, 0);
  });

  it('brings more of the wounded back under a surgeon', () => {
    const after = (specialty) => { const w = world(specialty); w.ship.crew = 60; w.ship.food = 500; w.rng.next = () => 0.99; crewCasualties(w.ship, 30); for (let d = 0; d < 30; d++) crewTick(w, 1); return w.ship.crew; };
    expect(after('none')).toBeGreaterThan(30); expect(after('Medicine')).toBeGreaterThan(after('none'));
  });

  it('keeps food longer with a cooper or a rum ration, never shorter', () => {
    const left = (skills) => { const w = world(); w.player.skills = skills; w.ship.food = 40; w.ship.crew = 20; w.rng.next = () => 0.99; for (let d = 0; d < 20; d++) crewTick(w, 1); return w.ship.food; };
    expect(left(['med6'])).toBeGreaterThan(left([]));
  });

  it('pays off training in a duel', () => {
    const wins = (mods, foe, hp = 230) => { let n = 0; for (let s = 0; s < 120; s++) {
      const r = new RNG(s), pl = { skills: [], items: { cutlass: 1 }, equipped: { weapon: 'cutlass' }, stats: {} };
      const d = new DuelState({ player: { skill: duelSkill(pl, mods), stamina: mods.stamina }, enemy: { skill: foe, hp }, rng: r.next.bind(r), loadout: effectiveLoadout(pl, mods), modifiers: mods });
      for (let i = 0; i < 3000 && d.active; i++) { d.update(1 / 20); if (d.enemy.attackQueued && d.enemy.windup < 0.25 && d.player.parryTimer <= 0 && r.next() < 0.12) { d.setGuard(d.enemy.telegraphStance); d.parry(); } else if (d.player.recover <= 0 && d.player.stamina > 30 && r.next() < 0.12) d.attack(['high', 'mid', 'low', 'left', 'right'][Math.floor(r.next() * 5)]); }
      if (d.outcome === 'win') n++; } return n; };
    const foe = captainSkillFor({ kind: 'pirate' }), none = wins({}, foe);
    expect(wins(derivedStats({ specialty: 'Swordfighting', skills: [], items: {} }, null), foe)).toBeGreaterThan(none);
    expect(wins({ reflect: 0.25 }, foe)).toBeGreaterThan(none);
    const bite = (mods) => { const r = new RNG(3), d = new DuelState({ enemy: { skill: 9.5 }, rng: r.next.bind(r), modifiers: mods }); d.beginEnemyAttack(); d.enemy.feint = true; const shown = d.enemy.telegraphStance; while (d.enemy.feint) { d.player.parryTimer = 0.3; d.update(0.02); } return [d.enemy.telegraphStance === shown, d.player.stagger > 0]; };
    expect(bite({})).toEqual([false, true]); expect(bite({ feintResist: 1 })).toEqual([true, false]);
  });

  it('sells every daughter\u2019s favourite present somewhere, and she knows it when she gets it', () => {
    const w = world(), shops = Object.values(w.ports).filter((p) => p.isPort); w.player.gold = 1e5;
    for (const d of DAUGHTERS) {
      const id = d.likes === 'lute' ? 'lute' : `gift_${d.likes}`, shop = shops.find((p) => sundriesStock(p).some((i) => i.id === id));
      expect(shop, d.likes).toBeTruthy(); expect(buyItem(w, shop.id, id).ok).toBe(true);
      const dance = new DanceState({ daughter: d, rng: () => 0.5 }); expect(dance.giveGift(id.replace('gift_', '')).liked).toBe(true);
    }
  });
});
