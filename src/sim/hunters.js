// Three ways to be somebody's enemy. The hunter comes straight on; the raider
// keeps his distance until you are worth robbing, too hurt to stop him, or on top of him; the
// patrol holds a piece of water and lets you go if you leave it.
import { NEMESIS_BY_ID, SHIP_BY_ID } from './content.js';

export const WAYS = { sight: 600, shadow: 640, corner: 380, beat: 900, lose: 2200, rich: 4000 };

/** Would a man who robs people for a living bother with you today? */
export function tempted(world) {
  const s = world.ship || {}, hold = SHIP_BY_ID.get(s.classId)?.cargo || 60, tons = Object.values(s.cargo || {}).reduce((n, v) => n + (v || 0), 0);
  return tons > hold * 0.45 || world.player.gold > WAYS.rich || s.hull < s.hullMax * 0.6 || s.crew < s.crewMax * 0.4;
}

/** Where this enemy steers: a point, and whether he is only watching. `gone` means he has given you up. */
export function course(world, e, at) {
  const how = NEMESIS_BY_ID.get(e.nemesisId)?.behavior || 'hunter', d = Math.hypot(at.x - e.x, at.z - e.z), beaten = { x: at.x, z: at.z, waiting: false };
  // Found at home, he rides off his harbour until somebody picks the quarrel.
  if (e.lair && !e.inFight) { const b = e.beat ||= { x: e.x, z: e.z }, a = Math.atan2(e.x - b.x, e.z - b.z) + 0.6; return { x: b.x + Math.sin(a) * 110, z: b.z + Math.cos(a) * 110, waiting: true, gone: Math.hypot(at.x - b.x, at.z - b.z) > WAYS.lose }; }
  if (e.inFight || how === 'hunter') return beaten;
  if (how === 'raider') {
    if (tempted(world) || (e.waiting && d < WAYS.corner) || (world.quests?.active || []).some((q) => q.targetNemesis === e.nemesisId)) { if (e.waiting) e.pounced = true; return beaten; }
    const a = Math.atan2(e.x - at.x, e.z - at.z) + 0.35; return { x: at.x + Math.sin(a) * WAYS.shadow, z: at.z + Math.cos(a) * WAYS.shadow, waiting: true };
  }
  const beat = e.beat ||= { x: e.x, z: e.z }, off = Math.hypot(at.x - beat.x, at.z - beat.z);
  if (off > WAYS.lose) return { ...beat, waiting: true, gone: true };
  if (off < WAYS.beat && d < WAYS.sight) return beaten;
  const a = Math.atan2(e.x - beat.x, e.z - beat.z) + 0.6; return { x: beat.x + Math.sin(a) * 180, z: beat.z + Math.cos(a) * 180, waiting: true };
}
