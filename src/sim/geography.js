// Physical geography of the playable Caribbean. Latitude/longitude from the
// content files is projected so that +x is east and +z is north (Babylon is
// left-handed, so compass headings then increase clockwise exactly like a real
// compass card). The Leewards are far too tightly packed for walkable islands
// at true scale, so settlements are relaxed apart deterministically until every
// island has navigable water around it. Everything that needs a position asks
// this module; nothing else should project coordinates itself.
import { WORLD } from './config.js';
import { PORTS, CITIES, TREASURES } from './content.js';
import { clamp } from '../core/rng.js';

const CHANNEL = 190; // minimum navigable water between two shorelines

export function islandRadiusFor(port) {
  return 236 + (port?.size || 2) * 32;
}
// Furthest reach of dry land including headlands (the coast wobbles by ~14%).
export function islandReach(port) { return islandRadiusFor(port) * 1.12; }

function relax() {
  const nodes = [];
  const add = (kind, item, radius, mobility) => {
    const x = WORLD.lonToX(item.lon), z = WORLD.latToZ(item.lat);
    nodes.push({ kind, id: item.id, x, z, hx: x, hz: z, r: radius, m: mobility });
  };
  for (const p of PORTS) add('port', p, islandReach(p), 1);
  for (const c of CITIES) add('city', c, 150, 1);
  for (const t of TREASURES) add('treasure', t, 60, 1.6);
  for (let it = 0; it < 900; it++) {
    const cool = 1 - it / 900;
    let moved = 0;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        const need = a.r + b.r + CHANNEL * (a.kind === 'treasure' || b.kind === 'treasure' ? 0.45 : 1);
        let dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (d >= need) continue;
        if (d < 1) { const ang = (i * 2.399 + j) % 6.283; dx = Math.cos(ang); dz = Math.sin(ang); d = 1; }
        const push = (need - d) * 0.5, sum = a.m + b.m;
        const ux = dx / d, uz = dz / d;
        a.x -= ux * push * (2 * a.m / sum); a.z -= uz * push * (2 * a.m / sum);
        b.x += ux * push * (2 * b.m / sum); b.z += uz * push * (2 * b.m / sum);
        moved = Math.max(moved, push);
      }
    }
    for (const n of nodes) {
      // A weak spring home keeps the chart recognisable while overlaps resolve.
      n.x += (n.hx - n.x) * 0.012 * cool; n.z += (n.hz - n.z) * 0.012 * cool;
      n.x = clamp(n.x, 420, WORLD.xMax - 420); n.z = clamp(n.z, 420, WORLD.zMax - 420);
    }
    if (moved < 0.05 && it > 60) break;
  }
  const out = { port: new Map(), city: new Map(), treasure: new Map() };
  for (const n of nodes) out[n.kind].set(n.id, { x: Math.round(n.x * 10) / 10, z: Math.round(n.z * 10) / 10 });
  return out;
}

const PLACES = relax();

export function projectLonLat(lon, lat) { return { x: WORLD.lonToX(lon), z: WORLD.latToZ(lat) }; }

export function portPosition(port) {
  const p = PLACES.port.get(port.id);
  return p ? { x: p.x, z: p.z } : projectLonLat(port.lon, port.lat); // modded ports
}
export function treasurePosition(t) {
  const p = PLACES.treasure.get(t.id);
  return p ? { x: p.x, z: p.z } : projectLonLat(t.lon, t.lat);
}
export function cityPosition(c) {
  const p = PLACES.city.get(c.id);
  return p ? { x: p.x, z: p.z } : projectLonLat(c.lon, c.lat);
}

// Push a point out of any island so spawns, arrivals and migrated saves always
// float. Returns the same object for convenience.
export function toOpenWater(pos, margin = 60, ports = PORTS) {
  for (let pass = 0; pass < 4; pass++) {
    let hit = false;
    for (const port of ports) {
      const p = portPosition(port);
      const need = islandReach(port) + margin;
      let dx = pos.x - p.x, dz = pos.z - p.z, d = Math.hypot(dx, dz);
      if (d >= need) continue;
      if (d < 0.01) { dx = 0; dz = 1; d = 1; }
      pos.x = p.x + (dx / d) * (need + 1); pos.z = p.z + (dz / d) * (need + 1);
      hit = true;
    }
    if (!hit) break;
  }
  pos.x = clamp(pos.x, WORLD.margin, WORLD.xMax - WORLD.margin);
  pos.z = clamp(pos.z, WORLD.margin, WORLD.zMax - WORLD.margin);
  return pos;
}

// Steering offset that bends a course around the nearest island in the way.
export function avoidIslands(x, z, tx, tz, goalId = null) {
  const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz) || 1;
  const ux = dx / d, uz = dz / d;
  let best = null, bestAlong = Infinity;
  for (const port of PORTS) {
    if (port.id === goalId) continue;
    const p = portPosition(port), clear = islandReach(port) + 90;
    const rx = p.x - x, rz = p.z - z;
    const along = rx * ux + rz * uz;
    if (along < 0 || along > Math.min(d, 1100) + clear) continue;
    const side = rx * uz - rz * ux; // + when the island lies to starboard
    if (Math.abs(side) < clear && along < bestAlong) { best = { p, side, clear }; bestAlong = along; }
  }
  if (!best) return { x: tx, z: tz };
  const s = best.side >= 0 ? -1 : 1; // pass on the nearer side
  return { x: best.p.x + s * uz * best.clear * 1.1, z: best.p.z - s * ux * best.clear * 1.1 };
}

// Saves before v5 used a 4200x2800 chart with z running south.
export function migrateLegacyPoint(p) {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return p;
  const lon = p.x / 100 - 100, lat = 32 - p.z / 112;
  const n = projectLonLat(lon, lat);
  p.x = n.x; p.z = n.z;
  return toOpenWater(p);
}
