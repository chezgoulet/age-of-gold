// The first landing and the first night ashore, taught as they happen: one thing
// at a time, and the next only when it has been done. The garrison keeps its posts
// until the first company has been sent somewhere, so there is time to read.
const pad = (g) => !!g.input?.usingPad, touch = (g) => !!g.input?.usingTouch;

export const DRILLS = {
  land: [
    { id: 'pick', title: 'Your companies', say: () => 'They will not stir until we do, so take your time. Choose who goes first.', how: (g) => (touch(g) ? 'Tap the card of the second company.' : '<kbd>2</kbd> chooses the second company.') + ' The plates over their heads show who is chosen.', done: (g, m) => { m.sel ??= g.landBattle.selected; return g.landBattle.selected !== m.sel || moved(g); } },
    { id: 'send', title: 'Send them', say: () => 'Now a wall, a cart, a pile of sacks. Men behind something live longer.', how: (g) => (pad(g) ? 'Look where they should go and press <kbd>click</kbd>.' : touch(g) ? 'Tap the ground where they should go. The mark jumps to cover when there is any near.' : 'Point at the ground ahead, and <kbd>click</kbd>. The mark jumps to cover when there is any near.'), done: moved },
    { id: 'guns', title: 'The ship\u2019s guns', say: () => 'We have three salvos from the ship, and no more. Use one where they stand thickest, and not near ours.', how: (g) => (touch(g) || pad(g) ? 'Look at the place, and press <kbd>E</kbd>.' : 'Point, and press <kbd>E</kbd>.') + ' The shot takes two breaths to arrive.', done: (g) => g.landBattle.salvos < 3, after: 50 },
    { id: 'charge', title: 'Go in', say: () => 'Pin them with one company and come at their side with another. When their nerve goes, go in.', how: () => 'Men marked steady save a volley for whoever runs at them. Shoot until they are wavering, then <kbd>Q</kbd> sends the chosen company in with the sword. <kbd>C</kbd> tells them to hold, and <kbd>F</kbd> to follow you.', done: (g) => g.landBattle.playerSquads.some((s) => s.order.type === 'charge'), after: 60 },
    { id: 'gate', title: 'The gate', say: () => 'The town is ours when the fort is. Break the garrison, break the wall, or put a company on the doorstep.', how: () => 'Send a company up to the fort when nobody is left in front of it, and keep it there.', done: () => false, after: 25 },
  ],
  stealth: [
    { id: 'low', title: 'Low and quiet', say: () => 'From here on we whisper. Keep low and nobody hears a thing.', how: (g) => (touch(g) ? 'Press <kbd>C</kbd> once and walk.' : 'Hold <kbd>C</kbd> and walk.') + ' <kbd>Shift</kbd> runs, and they hear that.', done: (g, m, dt) => { const p = g.input.isDown('crouch') && g.portPlayerMoving; return (m.t = (m.t || 0) + (p ? dt : 0)) > 1.2; }, after: 30 },
    { id: 'dark', title: 'Out of the light', say: () => 'Lamps are the watch\u2019s best friends. Go round them.', how: () => 'The arrow at the top points the way, and under it you can read how well you are hidden.', done: (g, m, dt) => { const q = g.charPos, s = g.stealth; return (m.t = (m.t || 0) + (s.exposure(q.x, q.z) < 0.6 && Math.hypot(q.x - s.exit.x, q.z - s.exit.z) > 14 ? dt : 0)) > 2.5; }, after: 40 },
    { id: 'stone', title: 'A stone', say: () => 'If one of them is in the way, give him something to go and look at.', how: () => 'Look past him and press <kbd>G</kbd> to throw a stone. He will walk over to it.', done: (g) => g.stealth.stoneAt > 0, after: 40 },
    { id: 'behind', title: 'From behind', say: () => 'And if there is no way round him, come up behind. He will only sleep.', how: () => '<kbd>E</kbd>, close behind him and out of his sight.', done: (g) => g.stealth.takedowns > 0, after: 45 },
    { id: 'seen', title: 'If they see you', say: () => 'If they shout, do not stand and argue. Turn two corners and get low, or run for the boat.', how: () => 'Suspicion falls again when nobody can see you.', done: () => false, after: 14 },
  ],
};
// Sent somewhere, or led there: walking the companies up the beach, or opening with the ship's guns, ends the truce as well as an order does.
function moved(g) {
  const b = g.landBattle, q = b.playerSquads, x = q.reduce((n, s) => n + s.x, 0) / q.length, z = q.reduce((n, s) => n + s.z, 0) / q.length; b.landed ??= { x, z };
  return b.salvos < 3 || Math.hypot(x - b.landed.x, z - b.landed.z) > 12 || q.some((s) => s.order.type === 'move' || s.order.type === 'charge');
}

/** The card for this moment, or null. Remembers in the save what has been taught, and says it once. */
export class Drill {
  constructor() { this.at = null; }
  card(g, dt) {
    const mode = g.mode, steps = DRILLS[mode], f = g.world?.flags; if (!steps || !f || (mode === 'stealth' ? !g.stealth || g.stealth.runners : !g.landBattle)) { this.at = null; return null; }
    const told = (f.drills ||= {}); if (told[mode] || g.settings?.data.showTutorial === false) { this.release(g); return null; }
    if (this.at?.mode !== mode || this.at.on !== (g.stealth || g.landBattle)) this.at = { mode, on: g.stealth || g.landBattle, i: 0, m: {}, t: 0 };
    const a = this.at; if (g.landBattle && mode === 'land') g.landBattle.mustering = a.i < 2;
    if (!g.uiPaused) a.t += dt; const s = steps[a.i];
    if (!g.uiPaused && (s.done(g, a.m, dt) || a.t > (s.after || 1e9))) { a.i++; a.m = {}; a.t = 0; g.audio?.sfx('ding'); if (a.i >= steps.length) { told[mode] = true; this.release(g); return null; } }
    const n = steps[a.i]; return { id: `drill_${n.id}`, title: n.title, say: () => n.say(g), how: () => n.how(g), part: [a.i, steps.length] };
  }
  release(g) { if (g.landBattle) g.landBattle.mustering = false; }
}
