// A fencing lesson ashore: the quartermaster, two blunt swords and a clear patch
// of ground by the tavern door. Nothing is won or lost, and it can be left at any time.
import { Vector3 } from '@babylonjs/core';
import { DuelState } from '../sim/duel.js';
import { FencingLesson, FENCING } from '../sim/fencing.js';

/** Which way to face so that nobody backs into a wall: the clearest of twelve headings, starting with the captain's own. */
function clearWay(g, reach = 2.3) {
  const at = g.charPos, yaw = g.playerChar.root.rotation.y, free = (x, z) => { const q = g.resolveWalkCollision({ x, z }); return Math.hypot(q.x - x, q.z - z) < 0.05; };
  for (let i = 0; i < 12; i++) { const a = yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 6, s = Math.sin(a), c = Math.cos(a); if ([-2.2, -1.1, 0.8, 1.6, reach, reach + 0.8].every((d) => free(at.x + s * d, at.z + c * d))) return a; }
  return yaw;
}
export function startPractice(g, then = null) {
  const w = g.world; if (g.mode !== 'port' || !g.playerChar) return false; g.leaveRoom?.(); g.holsterPortWeapon?.();
  const name = g.lessons.name, at = g.playerChar.root.position.clone(), yaw = clearWay(g), done = (w.flags.fencing ||= { step: 0 });
  const duel = new DuelState({ player: { skill: 5 }, enemy: { skill: 3, hp: 100, name }, crateAvailable: false, rng: Math.random, difficulty: 0.8 }), lesson = new FencingLesson(duel, { from: done.over ? 0 : done.step });
  g.playerChar.root.setEnabled(false);
  g.startDuelMode({ duel, context: 'practice', title: 'Fencing', stage: { player: at, enemy: new Vector3(at.x + Math.sin(yaw) * 2.3, at.y, at.z + Math.cos(yaw) * 2.3) }, onEnd: () => {
    g.mode = 'port'; g.playerChar.root.setEnabled(true); g.holsterPortWeapon?.(); g.atEase = 1.2; g.audio.setMode('port', 0.4); if (w.flags.voyage) w.flags.voyage.fenced = true;
    if (lesson.finished) { done.over = true; g.ui.toast(`${name}: You will do. Come back to me in any tavern when you are rusty.`, 'gold', 6000); } else { done.step = lesson.i; g.ui.toast(`${name}: Enough for today. We can go on from here in any tavern.`, 'info', 5000); }
    then?.();
  } });
  return true;
}
/** What the lesson says at this moment, for the box the quartermaster speaks in. */
export function practiceCard(g) {
  const L = g.duel?.coach; if (!L) return null; const s = L.step;
  return { id: `fence_${s.id}`, title: s.title, say: () => L.note || s.say, how: () => `${s.how} <span class="muted"><kbd>Esc</kbd> ends the lesson.</span>`, pips: [L.n, s.need], part: [L.i, FENCING.length] };
}
