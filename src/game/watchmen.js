// The watch, called out: guards who leave their beat, the sergeant's terms, and
// the fight if you will not have them.
import { Vector3 } from '@babylonjs/core';
import { TIME } from '../sim/config.js';
import { comeRound } from '../render/townlife.js';
import { AFFRAY, struck, fineFor, payFine, resisted } from '../sim/affray.js';
import { DuelState, duelSkill } from '../sim/duel.js';
import { effectiveLoadout } from '../sim/weapons.js';

export class Watchmen {
  constructor(game) { this.g = game; this.on = false; this.calm = 0; }
  get port() { return this.g.world.ports[this.g.world.flags.atPort]; }

  /** Somebody has been hit in a town that had no quarrel with you. */
  outrage(target, shot = false) {
    const g = this.g, r = struck(g.world, this.port, { guard: !!target.guard, shot }); this.calm = 0;
    if (!this.on) { this.on = true; g.audio.setMode('tense', 0.7); setTimeout(() => g.ui.toast(this.hunters().length ? 'Murder! Somebody is shouting for the watch. Get to your boat, or put up your blade and pay.' : 'People stop and stare. They will not forget your face.', 'bad', 7000), 900); }
    return r;
  }
  /** Three of the nearest answer the shout. */
  hunters() { const g = this.g, at = g.charPos; return (g.portVisual?.guards || []).map((q) => ({ q, d: Math.hypot(q.x - at.x, q.z - at.z) })).filter((o) => o.d < AFFRAY.hear).sort((a, b) => a.d - b.d).slice(0, 3).map((o) => o.q); }

  update(dt) {
    if (!this.on) return; const g = this.g, all = g.portVisual?.guards || [], now = this.hunters(); this.calm += dt;
    for (const q of all) if (q.led && !now.includes(q)) this.release(q);
    let near = Infinity;
    for (const q of now) {
      q.led = true; q.pause = Math.max(0, (q.pause || 0) - dt); const dx = g.charPos.x - q.x, dz = g.charPos.z - q.z, d = Math.hypot(dx, dz) || 1; near = Math.min(near, d); if (q.pause > 0) { q.character.update(dt, 0, 0); continue; }
      if (d < AFFRAY.reach) { this.challenge(q); return; }
      const step = Math.min(d, 3.5 * dt), a = Math.atan2(dx, dz), turn = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9].map((o) => ({ x: q.x + Math.sin(a + o) * step, z: q.z + Math.cos(a + o) * step })).find((p) => { const r = g.resolveWalkCollision({ ...p }); return Math.hypot(r.x - p.x, r.z - p.z) < 0.12 || Math.hypot(p.x - g.charPos.x, p.z - g.charPos.z) < 2.4; });
      if (turn) { q.x = turn.x; q.z = turn.z; } q.character.setRotation(q.yaw = comeRound(q.yaw ?? a, a, dt, 7)); q.character.setPosition(q.x, 2.26, q.z); q.character.update(dt, 0.95, 0);
    }
    if (near > AFFRAY.far || this.calm > AFFRAY.cool * 3) { this.stop(); g.ui.toast('They have lost you, for now.', 'info', 4000); }
  }
  release(q) { q.led = false; q.stationary = false; q.pause = 1; }
  /** Ashore again: the watch has a memory of about a month. */
  enter() { this.on = false; const a = this.port?.affray; if (a && a.heat >= 6 && this.g.world.time.totalDays - a.day < 30 && (this.g.portVisual?.guards || []).length) setTimeout(() => { if (this.g.mode !== 'port') return; this.on = true; this.calm = 0; this.g.ui.toast('The watch remembers you, and somebody is already pointing.', 'bad', 6000); }, 5000); }
  stop() { this.on = false; for (const q of this.g.portVisual?.guards || []) if (q.led) this.release(q); }

  challenge(q) {
    const g = this.g, w = g.world, port = this.port, fee = fineFor(w, port); this.sergeant = q; this.on = false;
    g.ui.showScreen(`${g.ui.panelHeader('Stand!', 'The sergeant of the watch has a hand on your collar.')}<p class="flavor">There are witnesses, and there is a fine. There is also a cell.</p>${g.ui.actions([{ action: 'watch', value: 'pay', label: `Pay the fine \u00b7 ${fee}g`, kind: 'primary', disabled: w.player.gold < fee }, { action: 'watch', value: 'fight', label: 'Cut your way out' }, { action: 'watch', value: 'yield', label: 'Go quietly' }])}`, { id: 'watch', closeable: false });
  }
  answer(value) {
    const g = this.g, w = g.world, port = this.port;
    if (value === 'pay') { const r = payFine(w, port); if (!r.ok) { g.ui.toast(r.reason, 'bad'); return; } this.stop(); g.holsterPortWeapon(); g.ui.hideScreen(); g.ui.toast('He counts it twice and forgets your name.', 'info', 5000); g.audio.setMode('port', 0.4); return; }
    if (value === 'yield') { g.ui.hideScreen(); this.cells(); return; }
    const c = g.playerChar, at = c.root.position.clone(), yaw = c.root.rotation.y;
    const duel = new DuelState({ player: { skill: duelSkill(w.player, w.modifiers), stamina: w.modifiers.stamina }, modifiers: w.modifiers, loadout: effectiveLoadout(w.player, w.modifiers), crateAvailable: false, enemy: { skill: 5.5, hp: 85, name: 'the sergeant of the watch' }, rng: w.rng.next.bind(w.rng), difficulty: w.difficultyData.enemyAccuracy });
    c.root.setEnabled(false);
    g.startDuelMode({ duel, context: 'watch', title: 'The Watch', stage: { player: at, enemy: new Vector3(at.x + Math.sin(yaw) * 2.3, at.y, at.z + Math.cos(yaw) * 2.3) }, onEnd: (res) => {
      if (res.outcome !== 'win') { this.cells(); return; }
      resisted(w, port, true); this.stop(); g.mode = 'port'; g.cross(w.ship.name, 'The bells ring behind you.', () => g.leavePort());
    } });
  }
  cells() {
    const g = this.g, w = g.world, r = resisted(w, this.port, false); this.stop(); g.mode = 'port'; w.time.hour = 8; w.advanceClock(TIME.secondsPerDay * r.days);
    g.ui.toast(`Two nights in the cells, and ${r.taken} gold to the parish.`, 'bad', 7000); g.cross(w.ship.name, 'Two nights later.', () => g.leavePort());
  }
}
