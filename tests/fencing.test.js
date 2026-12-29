import { describe, expect, it, afterAll } from 'vitest';
import { ANIM_STATES } from '../src/render/character.js';
import { DuelState, STANCES } from '../src/sim/duel.js';
import { buildCutLibrary } from './lib/fence.js';

describe('fencing clip timing matches the duel rules', () => {
  const lib = buildCutLibrary(); afterAll(() => { try { lib.scene.dispose(); lib.engine.dispose(); } catch { /* ignore */ } });
  it('records strike frames on the clips that the game schedules player blows against', () => {
    const expected = { swordCutRight: 'Cut_Right', swordAttackB: 'Cut_Left', swordAttackC: 'Cut_High', swordAttackD: 'Cut_Low', swordThrust: 'Thrust_Mid', swordHeavy: 'Cut_Great', parry: 'Parry_Mid', block: 'Block_Mid', stagger: 'Stagger', dodge: 'Spring_Back', kick: 'Kick_Front', stepAdvance: 'Step_Advance', stepRetreat: 'Step_Retreat', hitArmed: 'Hit_Mid' };
    for (const [state, clip] of Object.entries(expected)) {
      const meta = lib.clipMeta.get(clip), def = ANIM_STATES[state];
      expect(meta, `${state} -> ${clip}`).toBeTruthy();
      expect(def.clip, state).toBe(clip);
      expect(def.duration, `${state} duration`).toBeCloseTo(meta.duration, 6);
      if (meta.strike != null) {
        expect(meta.strike, `${clip} strike`).toBeGreaterThanOrEqual(6 / 30);
        expect(meta.strike, `${clip} strike`).toBeLessThanOrEqual(meta.duration - 6 / 30); // windup and recovery on both sides
      }
    }
    for (const clip of ['Cut_Right', 'Cut_Left', 'Cut_High', 'Cut_Low', 'Thrust_Mid']) {
      const meta = lib.clipMeta.get(clip);
      expect(meta.strike, clip).toBeCloseTo(meta.contactFrame / 30, 9);
    }
    expect(lib.clipMeta.get('Cut_Great').strike).toBeCloseTo(16 / 30, 9);
    expect(lib.clipMeta.get('Kick_Front').strike).toBeCloseTo(8 / 30, 9);
  });
});

describe('duel timing and lines', () => {
  const fixed = (v) => () => v;
  it('resolves a player cut on its guard line at the strike, not on the key press', () => {
    const d = new DuelState({ rng: fixed(0.9), enemy: { skill: 3 } });
    d.enemy.guard = d.enemy.stance = 'mid'; d.enemy.attackQueued = false; d.enemy.guardTimer = 1e9; d.enemy.actionTimer = 1e9;
    expect(d.attack('mid')).toBe('blocked'); // same line: blade meets blade, no damage
    expect(d.enemy.hp).toBe(100); expect(d.events.some((e) => e.type === 'enemyBlocked' && e.stance === 'mid')).toBe(true);
    d.events.length = 0; d.player.recover = 0;
    expect(d.attack('low')).toBe('hit'); // wrong line: the blow lands
    expect(d.enemy.hp).toBeLessThan(100); expect(d.events.some((e) => e.type === 'enemyHit' && e.stance === 'low')).toBe(true);
  });
  it('lets a heavy enemy blow telegraph high and break a guard, but never a parry', () => {
    const d = new DuelState({ rng: fixed(0) }); // rolls heavy on
    d.beginEnemyAttack();
    expect(d.enemy.heavy).toBe(true); expect(d.enemy.telegraphStance).toBe('high');
    expect(d.enemy.windup).toBeGreaterThan(d.enemy.windupMax / 1.2);
    const ev = d.events.at(-1); expect(ev.type).toBe('telegraph'); expect(ev.heavy).toBe(true); expect(ev.stance).toBe('high');
    d.setGuard('high'); d.enemy.windup = 0.01; d.update(0.02);
    expect(d.player.hp).toBeLessThan(100); expect(d.player.guardBroken).toBeGreaterThan(0);
    const p = new DuelState({ rng: fixed(0) }); p.beginEnemyAttack(); p.setGuard('high'); p.parry(); p.enemy.windup = 0.01; const pev = p.update(0.02);
    expect(p.player.hp).toBe(100); expect(p.enemy.stagger).toBeGreaterThan(0.9);
    expect(pev.some((e) => e.type === 'parried' && e.stance === 'high')).toBe(true);
  });
  it('resolves a normal enemy blow exactly on its windup clock, on the telegraphed line only', () => {
    for (const line of STANCES) {
      const d = new DuelState({ rng: fixed(0.9), enemy: { skill: 3 } });
      Object.assign(d.enemy, { attackQueued: true, telegraphStance: line, windup: 0.10, windupMax: 0.8, feint: false, heavy: false });
      d.setGuard(line); d.update(0.05); expect(d.player.hp, `${line} early`).toBe(100);
      const evs = d.update(0.06);
      expect(d.player.hp, `${line} blocked`).toBe(100); expect(evs.some((e) => e.type === 'blocked' && e.stance === line)).toBe(true);
      const w = new DuelState({ rng: fixed(0.9), enemy: { skill: 3 } });
      Object.assign(w.enemy, { attackQueued: true, telegraphStance: line, windup: 0.10, windupMax: 0.8, feint: false, heavy: false });
      w.setGuard(line === 'high' ? 'low' : 'high'); const hits = w.update(0.11);
      expect(w.player.hp, `${line} wrong guard`).toBeLessThan(100); expect(hits.some((e) => e.type === 'hit' && e.stance === line)).toBe(true);
    }
  });
  it('opens the guard on a feint, lands a kick in its window, and refuses a kick into a falling blade', () => {
    const d = new DuelState({ rng: fixed(0.2), enemy: { skill: 3 } });
    d.enemy.guard = d.enemy.stance = 'high'; expect(d.feint()).toBe(true); expect(d.enemy.guardBroken).toBeCloseTo(1.1, 6);
    expect(d.events.at(-1)).toMatchObject({ type: 'feint', opened: true });
    expect(d.kick()).toBe(true); expect(d.enemy.hp).toBeLessThan(100); expect(d.enemy.stagger).toBeGreaterThan(0.5);
    const w = new DuelState({ rng: fixed(0.2), enemy: { skill: 3 } });
    Object.assign(w.enemy, { attackQueued: true, windup: 0.1 }); const hp = w.enemy.hp;
    expect(w.kick()).toBe(false); expect(w.enemy.hp).toBe(hp); expect(w.events.at(-1)).toMatchObject({ type: 'kick', connected: false });
  });
});
