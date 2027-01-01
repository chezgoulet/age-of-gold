// Three captains: one sits on the beach with the ship's guns, one shouts charge,
// one uses the ground.
export const CAPTAINS = {
  beach(b) { b.bombard(); },
  charge(b) { for (const q of b.alive('player')) b.order('charge', { squadId: q.id }); },
  ground(b) {
    const mine = b.alive('player'), foes = b.alive('enemy'); if (!mine.length || !foes.length) return;
    const mid = { x: mine.reduce((n, q) => n + q.x, 0) / mine.length, z: mine.reduce((n, q) => n + q.z, 0) / mine.length };
    const mark = foes.slice().sort((a, c) => Math.hypot(a.x - mid.x, a.z - mid.z) - Math.hypot(c.x - mid.x, c.z - mid.z))[0], D = Math.hypot(mark.x - mid.x, mark.z - mid.z);
    b.captain = { x: mid.x, z: mid.z };
    if (D < 60 && b.salvos > 0 && mine.every((q) => Math.hypot(q.x - mark.x, q.z - mark.z) > 13)) b.bombard({ x: mark.x, z: mark.z });
    mine.forEach((q, i) => {
      const f = b.nearestEnemy(q), d = Math.hypot(f.x - q.x, f.z - q.z), sees = b.sees(q, f);
      if (!q.gun && f.morale < 34 && d < 22) { b.order('charge', { squadId: q.id, targetId: f.id }); return; }
      if (sees && d < (q.gun ? 50 : 30)) { if ((q.cover || 0) > 0.25 || q.gun || q.dug > b.time) { if (q.order.type !== 'hold') b.order('hold', { squadId: q.id }); return; } q.dug = b.time + 9; const c = b.coverSpot(q.x, q.z, 7); if (c && b.sees(c, f)) { b.order('move', { squadId: q.id, ...c }); return; } b.order('hold', { squadId: q.id }); return; }
      if (q.order.type === 'move' && q.goalAt > b.time && Math.hypot(q.order.x - q.x, q.order.z - q.z) > 3) return; if (!sees && Math.hypot((q.last?.x ?? 1e9) - q.x, (q.last?.z ?? 1e9) - q.z) < 6) q.press = (q.press || 0) + 4; else if (sees) q.press = 0; q.last = { x: q.x, z: q.z }; q.goalAt = b.time + 6; // no sight of them from here: closer
      // Come at them from two sides.
      const a = Math.atan2(mid.x - mark.x, mid.z - mark.z) + (i - (mine.length - 1) / 2) * 0.8, R = Math.max(7, (q.gun ? 34 : 23) - (q.press || 0)), at = b.coverSpot(mark.x + Math.sin(a) * R, mark.z + Math.cos(a) * R, 8) || mark; b.order('move', { squadId: q.id, x: at.x, z: at.z });
    });
  },
};
export function fightOut(b, captain, limit = 600) { for (let i = 0; b.status === 'active' && b.time < limit; i++) { if (i % 10 === 0) CAPTAINS[captain](b); b.update(0.05); } return b; }
