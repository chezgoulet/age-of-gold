// What a save made in the middle of something can bring back. A boarding goes on
// from the same stroke; a sea fight, a raid by night, an assault, a rising and a
// quarrel with the watch are begun again from the top; the rest is said.
const AGAIN = { battle: 'The fight is as you left it, and the guns are empty.', stealth: 'You are back on the beach, with the night in front of you.', land: 'The boats are back on the beach, and the assault begins again.' };
const LOST = { dance: 'The ball was over before you came back to it.', city: 'You are aboard again. The ruins will wait.', treasure: 'You are aboard again. The spades are in the boat.', theatre: 'The players have gone home.' };
const DUELS = { practice: 'port', rival: 'dance', city: 'city', watch: 'watch', mutiny: 'mutiny' };

/** What the captain is really in the middle of: a duel belongs to whatever brought it on. */
export const momentOf = (game) => (game.mode === 'duel' ? DUELS[game.duelContext?.context] || 'duel' : game.mode);
/** Whether this moment can be written down without losing it; the log keeps itself only when it can. */
export const keeps = (moment) => !(moment in LOST) && moment !== 'retire';
export function sceneOf(game) { const mode = momentOf(game); return { mode, port: { stealth: game.stealthPortId, land: game.landPortId }[mode] || null, target: mode === 'battle' ? game.combatTarget : null, run: !!game.stealth?.runners }; }
/** Where the ship's log should say he is: still ashore, if that is where the thing was happening. */
export const ashore = (game) => ['port', 'dance', 'watch'].includes(momentOf(game)) && !!game.world.flags.atPort;
export function warnOf(moment) { return moment in LOST ? 'Saved, but what you are in the middle of will not be kept.' : moment === 'stealth' || moment === 'land' ? 'Saved. This will begin again from the beach when you load it.' : 'Game saved'; }
export function resume(game, s) {
  if (!s) return; const w = game.world;
  if (s.mode === 'battle') { w.flags.inBattle = false; const e = w.entities.find((x) => x.id === s.target && x.alive); if (!e) return; e.engaged = false; e.inFight = false; game.enterBattle(e); }
  else if (s.mode === 'stealth' && w.ports[s.port] && !s.run) game.startStealth(s.port);
  else if (s.mode === 'land' && w.ports[s.port]) game.startLandBattle(s.port);
  else if (s.mode === 'mutiny') game.company.rising();
  else if (s.mode === 'watch') { const p = w.ports[w.flags.atPort]; if (p) { p.affray = { heat: Math.max(6, p.affray?.heat || 0), day: w.time.totalDays }; game.watchmen.enter(); } }
  const text = s.run ? 'The cargo is still in the hold, and the beach is still dark.' : AGAIN[s.mode] || LOST[s.mode]; if (text) setTimeout(() => game.ui.toast(text, 'info', 7000), 1200);
}
