// The guns of a fort, as seen and felt from the water.
import { Vector3 } from '@babylonjs/core';
import { fortTick, salvo } from '../sim/forts.js';
import { portPosition, landDistance } from '../sim/geography.js';

const R = (a, b) => a + Math.random() * (b - a);
/** The last firm ground on the way out to the target. */
const battery = (p, x, z, d) => { let r = Math.min(d, 420); while (r > 40 && landDistance(p.x + x * r, p.z + z * r) < 6) r -= 6; return r; };
export function fortGuns(game, dt) {
  const w = game.world, b = game.body; if (!b || game.mode !== 'sail') return;
  for (const s of fortTick(w, { x: b.x, z: b.z }, dt)) {
    const p = portPosition(s.port), dx = s.at.x - p.x, dz = s.at.z - p.z, d = Math.hypot(dx, dz) || 1, edge = battery(p, dx / d, dz / d, d), from = new Vector3(p.x + dx / d * edge, 9, p.z + dz / d * edge), out = new Vector3(dx / d, 0.08, dz / d);
    const r = s.warn ? { guns: 1, hits: 0, damage: 0 } : salvo(w, s.port, { range: s.range, speed: s.player ? b.speed || 0 : s.entity.speed || 0 }), fly = d / 150, fx = game.naval;
    for (let i = 0; i < r.guns; i++) {
      const wide = (i - r.guns / 2) * 3; fx.later.push({ at: fx.t + i * 0.22, run: () => { const at = from.add(new Vector3(-dz / d * wide, 0, dx / d * wide)); fx.muzzle(at, out); game.audio.sfx('cannon', { pos: at }); } });
      fx.later.push({ at: fx.t + i * 0.22 + fly, run: () => {
        const t = s.player ? b : s.entity, hit = i < r.hits; if (hit) { const at = new Vector3(t.x + R(-2, 2), R(1.5, 3), t.z + R(-4, 4)); fx.strike(at, out.scale(-1)); game.audio.sfx('hit', { pos: at }); if (s.player) fx.shake = Math.min(1, fx.shake + 0.3); }
        else { const a = R(0, 6.3), k = s.warn ? 26 : R(9, 24), at = new Vector3(t.x + (s.warn ? Math.sin(b.heading || 0) * k : Math.cos(a) * k), 0.1, t.z + (s.warn ? Math.cos(b.heading || 0) * k : Math.sin(a) * k)); fx.splash(at); game.audio.sfx('splash', { pos: at }); }
      } });
    }
    if (s.entity) s.entity.hull = Math.max(s.entity.hullMax * 0.12, s.entity.hull - r.damage); // she will run before she sinks
    else if (s.warn) game.ui.toast('The fort puts a shot across your bows. Stand off, or come back after dark.', 'bad', 7000);
    else if (r.damage) setTimeout(() => { if (game.mode === 'sail' && game.world === w) { game.damagePlayer(r.damage, 'fort'); if (game.mode === 'sail' && !game.ui.currentPanel) game.ui.toast(`The fort has the range. Hull ${Math.round(w.ship.hull)}/${Math.round(w.ship.hullMax)}.`, 'bad', 3500); } }, (fly + 0.3) * 1000);
  }
}
