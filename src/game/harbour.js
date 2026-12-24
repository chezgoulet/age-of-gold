// Ships at rest: your own alongside the pier with canvas stowed, and the
// traders that keep a port alive swinging at anchor in the roads.
import { buildSimpleShip } from './scenes.js';
import { rawHeight } from '../render/terrain.js';
import { SHIP_BY_ID } from '../sim/content.js';
import { RNG } from '../core/rng.js';

const TRADERS = { Spain: ['caravel', 'galleon', 'pinnace'], England: ['merchantman', 'sloop', 'ketch'], France: ['barque', 'lugger', 'brig'], Netherlands: ['fluyt', 'hoy', 'fluyt'], Pirate: ['schooner_raider', 'bermuda_sloop', 'brig'] };

export function moorShips({ scene, port, layout, origin, flagship, ocean, quality, detail = 3 }) {
  const rng = new RNG(`roads_${port.id}`), moored = [], depth = (x, z) => -rawHeight(layout.terra, x, z);
  const put = (vis, x, z, yaw, own) => { vis.root.setEnabled(true); moored.push({ vis, x: origin.x + x, z: origin.z + z, yaw, own, phase: rng.float(0, 9) }); };
  if (flagship) {
    const { length: L, beam: B, draft: D = 2 } = flagship.cls;
    let z = 70; while (z < 190 && depth(5 + B / 2, z - L * 0.42) < D * 0.8 + 0.8) z += 3;
    put(flagship, 6.1 + B / 2, z, 0, true);
    ocean.setShipPose(origin.x + 6.1 + B / 2, origin.z + z, 0);
  }
  const kinds = TRADERS[port.owner] || TRADERS.England, want = Math.min(detail, 1 + Math.round((port.wealth ?? 2) * 0.6));
  for (let i = 0, tries = 0; i < want && tries < 60; tries++) {
    const x = rng.pick([-1, 1]) * rng.float(34, 120), z = rng.float(105, 215), id = kinds[(i + rng.int(0, 2)) % kinds.length], cls = SHIP_BY_ID.get(id);
    if (!cls || depth(x, z) < 4 || (layout.shore || []).some((f) => f.pts?.some((p) => Math.hypot(p.x - x, p.z - z) < 14 + cls.length * 0.6)) || moored.some((m) => Math.hypot(m.x - origin.x - x, m.z - origin.z - z) < 52)) continue;
    put(buildSimpleShip(scene, id, { nation: port.owner, key: `moor_${port.id}_${i}`, quality }), x, z, rng.float(-0.5, 0.5) + (rng.next() < 0.4 ? Math.PI : 0), false); i++;
  }
  for (const m of moored) m.vis.stow?.();
  const ships = moored.filter((m) => !m.own).map((m) => ({ x: m.x, z: m.z, heading: m.yaw, length: m.vis.cls.length, beam: m.vis.cls.beam, speed: 0 })); ocean.setTraffic(ships);
  return {
    moored,
    /** Rowing boats come first: they are the ones close enough to look at. */
    attend(boats) { ocean.setTraffic([...(boats?.traffic || []), ...ships]); ocean.layHulls(); },
    update(dt, t, wind) {
      for (const m of moored) {
        const r = m.vis.root;
        r.position.set(m.x, ocean.sampleHeight(m.x, m.z) * 0.7, m.z);
        r.rotation.set(Math.sin(t * 0.6 + m.phase) * 0.008, m.yaw + (m.own ? 0 : Math.sin(t * 0.05 + m.phase) * 0.12), Math.sin(t * 0.75 + m.phase) * 0.018);
        m.vis.update?.(dt, { time: t + m.phase, sailState: 0, windDir: wind.windDir, windSpeed: wind.windSpeed });
      }
    },
    dispose() { for (const m of moored) if (!m.own) m.vis.dispose(); moored.length = 0; ocean.setTraffic([]); },
  };
}
