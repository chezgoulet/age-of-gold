// What a save made in the middle of something can bring back. A sea fight, a
// raid by night and an assault are begun again from the top; the rest is said.
const AGAIN = { battle: 'The fight is as you left it, and the guns are empty.', stealth: 'You are back on the beach, with the night in front of you.', land: 'The boats are back on the beach, and the assault begins again.' };
const LOST = { dance: 'The ball was over before you came back to it.', city: 'You are aboard again. The ruins will wait.', treasure: 'You are aboard again. The spades are in the boat.', theatre: 'The players have gone home.' };

/** Whether this moment can be written down; if not, why not. */
export const keeps = (mode) => !(mode in LOST) && mode !== 'retire';
export function sceneOf(game) { return { mode: game.mode, port: { stealth: game.stealthPortId, land: game.landPortId }[game.mode] || null, target: game.mode === 'battle' ? game.combatTarget : null, run: !!game.stealth?.runners }; }
export function warnOf(mode) { return mode in LOST ? 'Saved from the ship: what you are doing ashore will not be kept.' : ['stealth', 'land'].includes(mode) ? 'Saved. This will begin again from the beach when you load it.' : 'Game saved'; }
export function resume(game, s) {
  if (!s) return; const w = game.world;
  if (s.mode === 'battle') { w.flags.inBattle = false; const e = w.entities.find((x) => x.id === s.target && x.alive); if (!e) return; e.engaged = false; e.inFight = false; game.enterBattle(e); }
  else if (s.mode === 'stealth' && w.ports[s.port] && !s.run) game.startStealth(s.port);
  else if (s.mode === 'land' && w.ports[s.port]) game.startLandBattle(s.port);
  const text = AGAIN[s.mode] && !s.run ? AGAIN[s.mode] : LOST[s.mode] || (s.run ? 'The cargo is still in the hold, and the beach is still dark.' : null); if (text) setTimeout(() => game.ui.toast(text, 'info', 7000), 1200);
}
