// Another ship within hail: who she is, and whether you mean to fight her.
import { greeting, LEGEND_BY_ID } from '../sim/legends.js';
import { NEMESIS_BY_ID } from '../sim/content.js';
import { nearbyShips } from '../sim/ai.js';
import { HAIL_RANGE, warning, openFire } from '../sim/piracy.js';

const TRADE = { navy: 'man-of-war', merchant: 'merchantman', smuggler: 'smuggler', pirate: 'pirate', nemesis: 'man-of-war', immigrant: 'settlers\u2019 ship', troops: 'troop transport', governor: 'governor\u2019s barge', war_declaration: 'dispatch ship' };
export const describe = (e) => (e.nemesisId ? `<b translate="no">${NEMESIS_BY_ID.get(e.nemesisId)?.name}</b>` : e.legendId ? `<b translate="no">${LEGEND_BY_ID.get(e.legendId)?.name}</b>` : e.nation === 'Native' ? 'war canoe' : e.kind === 'pirate' ? 'pirate' : `${TRADE[e.kind] || 'ship'} \u00b7 ${e.nation}`);

/** The nearest ship close enough to speak to. Dispatches and barges go by fast, so they are seen from further off. */
export const inHail = (world, foe = () => false) => nearbyShips(world, HAIL_RANGE * 1.8).sort((a, b) => !!b.green - !!a.green).find((e) => !e.sunk && Math.hypot(e.x - world.playerPos.x, e.z - world.playerPos.z) < HAIL_RANGE * (e.special || foe(e) ? 1.8 : 1)) || null;

/** The famous do not pass in silence. */
export function hailed(game, e) { const g = e?.legendId ? greeting(game.world, e) : null; if (g) setTimeout(() => game.ui.toast(`${g.name}: \u201c${g.text}\u201d`, 'gold', 9000), 900); }

/** The prompt for her, and the two presses that begin a fight with somebody who had no quarrel with you. */
export function hail(game, e = inHail(game.world, (x) => game.isEnemyEntity(x))) {
  const w = game.world; if (!e) return null; hailed(game, e);
  const foe = game.isEnemyEntity(e), sure = game._sureShip;
  if (game.input.consume('attackTown')) {
    if (!foe && !(sure?.id === e.id && performance.now() - sure.at < 6000)) { game._sureShip = { id: e.id, at: performance.now() }; game.ui.toast(`${warning(w, e)} Press again to open fire.`, 'bad', 6000); }
    else { game._sureShip = null; if (!foe) openFire(w, e).forEach((t, i) => setTimeout(() => game.ui.toast(t, 'bad', 7000), 1200 * (i + 1))); game.enterBattle(e); return null; }
  }
  return `<b translate="no">${e.name}</b> \u00b7 ${describe(e)}${e.convoy ? ' \u00b7 in your care' : ''} ${foe ? ' \u00b7 enemy' : ''} \u00b7 <kbd>X</kbd> attack her`;
}

/** A villain at home lies within his own harbour's reach: close aboard him, the fight is with him and not with the town. */
export function atHome(game) {
  const { x, z } = game.body, e = game.world.entities.find((q) => q.alive && q.lair && Math.hypot(q.x - x, q.z - z) < HAIL_RANGE * 1.8); return e ? hail(game, e) : null;
}
