// How a career can go wrong for good. Nothing here ends one: it only knows when
// the end is in the room, and the captain chooses whether to get up again.
export const LAST = { old: 46, duel: 50, broke: 250 };

/** What a loss has brought him to: 'death', 'destitution', 'mutiny', or null when it was only a bad day. */
export function ruin(world, cause) {
  const p = world.player, fleet = (world.fleet || []).length; if (cause === 'mutiny') return 'mutiny';
  if (cause === 'duel') return p.age >= LAST.duel ? 'death' : null;
  if (fleet) return null; if (p.age >= LAST.old) return 'death';
  return p.gold + (p.banked || 0) < LAST.broke ? 'destitution' : null;
}
/** A captain put ashore by his own crew has it behind him once he has a real ship, or a name, again. */
export const recovered = (world) => { const m = world.flags?.marooned; return !m || (world.fleet || []).length > 0 || (world.ship && world.ship.classId !== 'sloop') || world.player.fame >= m.fame + 6; };
/** Why this career counts as a failure, or null. */
export function failure(world) { return world.flags?.ruin || (world.player.stats?.shipLost ? 'death' : null) || (recovered(world) ? null : 'mutiny'); }

export const ENDING_TITLE = { revenge: 'The Debt Is Paid', family: 'All Safe Ashore', romance: 'Home Is the Sailor', retirement: 'The Sun Sets', death: 'Lost at Sea', destitution: 'The Debtor\u2019s Cell', mutiny: 'Put Ashore' };
