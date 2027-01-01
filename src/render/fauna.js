// Living fauna. Bodies and gaits live in herd.js; this decides what each animal
// is doing: hens scratch and scatter, pigeons and gulls burst into flight when
// walked at, goats keep together, crabs bolt sideways, turtles haul out after
// dark, pelicans hold the pier piles, macaws cross the square in pairs.
import { TransformNode, Vector3, ParticleSystem, DynamicTexture, Color4 } from '@babylonjs/core';
import { Herd, animalsReady } from './herd.js';
import { RNG, clamp } from '../core/rng.js';
import { deckAt } from './quays.js';
import { KIN, childhood } from '../sim/young.js';
import { MOTHERS, defend, roused } from '../sim/mothers.js';

const TAU = Math.PI * 2;
// What each kind of coast keeps and what lives wild on it: goats and iguanas on
// the dry main, waders in the mangrove, oxen for the cane, monkeys in the forest.
const COASTS = {
  high: { goats: 0, donkeys: 0, cows: 0, iguanas: 0, crabs: 0, monkey: 0.85, macaw: 0.8, egret: 0.7, flamingo: 0.1, manatee: 0.4, parrots: 0.6 },
  low: { goats: 0, donkeys: 0, cows: 0, iguanas: 1, crabs: 3, monkey: 0, macaw: 0, egret: 1, flamingo: 0.6, crocodile: 2, manatee: 1, parrots: 0.4 },
  dry: { goats: 11, donkeys: 2, cows: 0, iguanas: 5, crabs: 0, monkey: 0, macaw: 0, egret: 0.2, flamingo: 0.6 },
  cane: { goats: 2, donkeys: 2, cows: 5, iguanas: 1, crabs: 0, monkey: 0.3, macaw: 0.3, egret: 0.6, flamingo: 0 },
};
const JUNGLE = ['yucatan_village', 'mosquito_village', 'orinoco_village', 'villa_hermosa', 'mission_santa_cruz']; // low, but forest at its back
export const coastLife = (layout) => { const land = layout.terra?.land || 'high', c = COASTS[land]; return JUNGLE.includes(layout.portId) ? { ...c, monkey: 0.95, macaw: 1, coati: 1, parrots: 1 } : c; };
// speed walk/run (m/s), how far it strays, how near you can get, how it bolts
const WAYS = {
  hen: { walk: 0.45, run: 2.6, range: 5, shy: 1.6, feed: 0.55 }, rooster: { walk: 0.5, run: 2.4, range: 5, shy: 1.2, feed: 0.3 }, pig: { walk: 0.55, run: 2.4, range: 7, shy: 1.1, feed: 0.55 },
  goat: { walk: 0.65, run: 3.2, range: 9, shy: 1.6, feed: 0.55, lie: 0.15 }, dog: { walk: 1.0, run: 3.6, range: 16, shy: 0, feed: 0.12, lie: 0.4 }, cat: { walk: 0.6, run: 4, range: 8, shy: 2.2, feed: 0.05, lie: 0.5 }, coati: { walk: 0.8, run: 4.2, range: 7, shy: 3.5, feed: 0.6 }, crocodile: { walk: 0.3, range: 0.5, shy: 0, feed: 0 },
  donkey: { walk: 0.7, run: 2.5, range: 4, shy: 0, feed: 0.45 }, cow: { walk: 0.5, run: 1.6, range: 9, shy: 0.8, feed: 0.65, lie: 0.35 }, monkey: { walk: 0.9, run: 3.6, range: 7, shy: 4.5, feed: 0.35 },
  iguana: { walk: 0.35, run: 0.8, range: 3, shy: 3, feed: 0 }, crab: { walk: 0.3, run: 1.5, range: 3, shy: 3.2, feed: 0, sideways: true }, turtle: { walk: 0.11, run: 0.16, range: 4, shy: 0, feed: 0 },
  pigeon: { walk: 0.32, range: 4, shy: 2.6, feed: 0.6, wing: 'gull_fly', wingScale: 0.42, tint: 0.55 }, gull: { walk: 0.35, range: 5, shy: 4, feed: 0.25, wing: 'gull_fly' }, pelican: { walk: 0.3, range: 0.4, shy: 3.6, feed: 0, wing: 'pelican_fly' },
  egret: { walk: 0.32, range: 7, shy: 6, feed: 0.4, wing: 'egret_fly' }, flamingo: { walk: 0.35, range: 6, shy: 3, feed: 0.55, wing: 'egret_fly', wingScale: 1.25, wingDye: [1, 0.42, 0.36] }, macaw: { walk: 0.15, range: 0.3, shy: 3, feed: 0.1, wing: 'macaw_fly' },
};
for (const [y, of, walk, run] of [['kid', 'goat', 0.7, 3.4], ['calf', 'cow', 0.6, 2.4], ['foal', 'donkey', 0.8, 3.4], ['piglet', 'pig', 0.5, 2.6], ['puppy', 'dog', 0.6, 2.4]]) WAYS[y] = { ...WAYS[of], walk, run, lie: 0, milk: true };
WAYS.chick = { walk: 0.3, run: 1.3, range: 2, shy: 0, feed: 0.8 };
const turn = (a, to, k) => { let d = (to - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return a + clamp(d, -k, k); };

export function createTownFauna(scene, root, layout, profile, { quality = 'high' } = {}) {
  const base = new TransformNode(`fauna_${layout.portId}`, scene); base.metadata = { noMerge: true, fauna: true }; base.parent = root;
  const rng = new RNG(layout.portId, `fauna-${profile.wealth}-${profile.defense}`), counts = profile.animalsCount || {}, local = coastLife(layout), cap = quality === 'high' ? 1 : quality === 'medium' ? 0.65 : 0.4;
  const herd = animalsReady() ? new Herd(scene) : null, animals = [], seaLife = [], town = !layout.isVillage && !layout.isMission, H = (x, z) => layout.heightAt(x, z);
  const inside = (x, z, pad) => layout.buildings.some((b) => !b.open && Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad) || (layout.clutter || []).some((c) => Math.hypot(x - c.x, z - c.z) < c.r + pad * 0.5);
  const ground = (x, z) => deckAt(layout, x, z)?.y ?? H(x, z);
  const P = layout.plateau || 78;

  const add = (kind, x, z, { y = null, name = animals.length, ...o } = {}) => {
    if (!herd) return null;
    const w = WAYS[kind] || {}, c = herd.animal(kind, `${layout.portId}_${kind}_${name}`, { tint: w.tint || 1, ...o }); c.root.parent = base;
    const a = { kind, c, way: w, x, z, y: y ?? ground(x, z), perch: y != null, hx: x, hz: z, tx: x, tz: z, yaw: rng.float(0, TAU), rootNode: c.root, state: 'idle', timer: rng.float(0, 4), speed: 0 };
    c.setPosition(x, a.y, z); c.setRotation(a.yaw); animals.push(a); return a;
  };
  const fly = (kind, cx, cz, y, r, speed, { scale = 1, flap = 0.4, name = animals.length } = {}) => {
    if (!herd) return null;
    const c = herd.animal(kind, `${layout.portId}_${kind}_${name}`, { scale }); c.root.parent = base;
    const a = { kind, c, x: cx, z: cz, y, rootNode: c.root, fly: { cx, cz, y, r, speed, phase: rng.float(0, TAU), flap, clock: rng.float(0, 6) } }; animals.push(a); return a;
  };
  // Somewhere on land in a ring, clear of walls and off the harbour road.
  const spot = (r0, r1, { near = null, open = 1.4, min = 1.3, max = 9 } = {}) => {
    for (let i = 0; i < 60; i++) {
      const a = rng.float(0, TAU), r = near ? rng.float(0, r1) : rng.float(r0, r1), x = (near?.x || 0) + Math.cos(a) * r, z = (near?.z || 0) + Math.sin(a) * r, y = H(x, z);
      if (y > min && y < max && !inside(x, z, open) && !(Math.abs(x) < 6 && z > 0)) return { x, z };
    }
    return null;
  };
  const flock = (kind, n, r0, r1, spread, o) => { const c = spot(r0, r1, o); if (!c) return; for (let i = 0; i < n; i++) { const s = i ? spot(0, spread, { ...o, near: c }) || c : c, a = add(kind, s.x, s.z); if (a) { a.hx = c.x; a.hz = c.z; a.herd = c; brood(a, i, n); } } };
  // Young at foot: the first of a flock always has some, so that there is something to see.
  const brood = (a, i, n) => {
    const k = KIN[a.kind]; if (!k || (n > 2 && i === 0 && k.litter[1] < 3) || !(i === (n > 2 ? 1 : 0) ? a.kind !== 'dog' || rng.next() < 0.5 : rng.next() < k.chance * 0.5)) return; if (a.kind === 'hen' && i > 1) return;
    for (let q = Math.ceil(rng.int(...k.litter) * cap), nth = 0; nth < q; nth++) { const s = spot(0, 1.4, { near: a, open: 0.4 }) || a, y = add(k.young, s.x, s.z); if (y) { y.dam = a; y.nth = nth; (a.brood ||= []).push(y); } }
  };
  const N = (n) => Math.ceil((n || 0) * cap);

  if (counts.chickens) { flock('hen', N(counts.chickens * 2 + 2), 14, P * 0.8, 3.2); flock('rooster', 1, 14, P * 0.8, 1); if (!town) flock('hen', N(4), 14, P * 0.8, 3); }
  if (counts.pigs) flock('pig', N(counts.pigs + 1), P * 0.4, P * 0.95, 4);
  if (counts.goats || local.goats) flock('goat', N((counts.goats || 0) * 2 + 1 + local.goats), P * 0.5, P * 1.02, 6);
  for (let i = 0; i < N(counts.dogs); i++) flock('dog', 1, 10, P * 0.6, 1);
  for (let i = 0; i < N(counts.cats); i++) flock('cat', 1, 14, P * 0.7, 1);
  if (counts.horses || town || local.donkeys) flock('donkey', N((counts.horses || 0) + 1 + local.donkeys), 16, P * 0.7, 3);
  if (!town || profile.wealth <= 2 || local.cows) flock('cow', N((layout.isMission ? 3 : 2) + local.cows), P * 0.6, P * 1.05, 7);
  for (let i = 0; i < N((counts.iguanas || 0) + local.iguanas); i++) flock('iguana', 1, 26, P * 1.05, 1, { min: 0.9 });
  if (rng.next() < local.monkey) flock('monkey', N(3), P * 0.85, P * 1.1, 4, { max: 16 });
  if (local.coati) flock('coati', N(5), P * 0.75, P * 1.05, 3, { max: 16 });
  if (town) { const q = layout.plan.square, c = spot(0, Math.min(q.w, q.d) * 0.4, { near: q, open: 0.8 }); if (c) for (let i = 0; i < N(9); i++) { const s = spot(0, 3.2, { near: c, open: 0.5 }) || c, a = add('pigeon', s.x, s.z); if (a) { a.hx = c.x; a.hz = c.z; } } flock('pigeon', N(5), 10, P * 0.6, 3, { open: 0.8 }); }

  // The strand: walk bearings out to the tide line for things that live there.
  const shore = (level) => { for (let i = 0; i < 30; i++) { const a = rng.float(-1.45, 1.45), sx = Math.sin(a), sz = Math.cos(a); if (Math.abs(sx) < 0.4) continue; let d = 30; while (d < 300 && H(sx * d, sz * d) > level) d += 0.8; if (d < 300 && !(Math.abs(sx * d) < 21 && sz * d > 42)) return { x: sx * d, z: sz * d, a }; } return null; };
  for (let i = 0; i < N((counts.crabs || 1) * 2 + 1 + local.crabs); i++) { const s = shore(rng.float(0.35, 0.9)); if (s) add('crab', s.x, s.z); }
  for (let g = 0; g < (quality === 'low' ? 1 : 2); g++) { const s = shore(0.75); if (s) for (let i = 0; i < N(4); i++) { const a = add('gull', s.x + rng.float(-3, 3), s.z + rng.float(-2, 1)); if (a) a.wet = true; } }
  { const s = shore(0.02); if (s && rng.next() < local.egret) for (let i = 0; i < N(local.egret === 1 ? 5 : 2); i++) { const a = add('egret', s.x + rng.float(-5, 5), s.z + rng.float(-1, 1)); if (a) a.wet = true; } }
  for (let i = 0; i < N(local.crocodile); i++) { const s = shore(0.28); if (s && Math.abs(s.x) > 45) { const a = add('crocodile', s.x, s.z); if (a) { a.wet = true; a.yaw = s.a + Math.PI + rng.float(-0.7, 0.7); } } }
  const pans = layout.shore?.find((f) => f.kind === 'salt'); // brine shrimp bring them to the salt pans
  if (pans) for (let i = 0; i < N(9); i++) { const a = add('flamingo', pans.x + rng.float(-10, 10), pans.z + rng.float(-8, 8), { y: pans.y + 0.12 }); if (a) { a.perch = false; a.wet = true; a.y0 = pans.y; } }
  else if (rng.next() < local.flamingo) { const s = shore(-0.12); if (s) for (let i = 0; i < N(7); i++) { const a = add('flamingo', s.x + rng.float(-6, 6), s.z + rng.float(-2, 2)); if (a) a.wet = true; } }
  for (let i = 0; i < N(2); i++) { const s = shore(0.95); if (s) { const a = add('turtle', s.x, s.z); if (a) { a.night = true; a.yaw = s.a + Math.PI; } } }
  if (!layout.isVillage) [[4.55, 74.6], [-4.55, 65], [4.55, 55.4]].slice(0, N(3)).forEach(([x, z], i) => { const a = add('pelican', x, z, { y: 2.42 - (i % 2 ? 0.35 : 0) * 0 }); if (a) a.yaw = x > 0 ? 1.6 : -1.6; });
  // Aloft.
  for (let i = 0; i < N(Math.min(6, counts.gulls || 3)); i++) fly('gull_fly', rng.float(-40, 40), rng.float(20, 90), 11 + i * 2.6, 12 + i * 4, 0.24 + i * 0.02, { flap: 0.35 });
  for (let i = 0; i < N(2); i++) fly('frigate_fly', rng.float(-60, 60), rng.float(-20, 80), 55 + i * 14, 45 + i * 18, 0.07, { flap: 0.04 });
  for (let i = 0; i < N(3); i++) { const a = fly('pelican_fly', 0, 120, 3.2, 95, 0.055, { flap: 0.3, name: `v${i}` }); if (a) { a.fly.phase = 0.4 - i * 0.032; a.fly.r += i * 1.5; } }
  if (rng.next() < local.macaw) for (let i = 0; i < N(2); i++) { const a = fly('macaw_fly', 0, -20, 21, P * 0.8, 0.1, { flap: 0.85, name: `m${i}` }); if (a) { a.fly.phase = 2 - i * 0.035; a.fly.y += i * 0.7; } }
  if (rng.next() < (local.parrots || 0)) for (let i = 0; i < N(7); i++) { const a = fly('parrot_fly', 10, -P * 0.55, 15, P * 0.45, 0.2, { flap: 0.85, name: `p${i}`, scale: 1.4 }); if (a) { a.fly.phase = 1 - i * 0.05 - (i % 2) * 0.03; a.fly.r += (i % 3) * 1.6; a.fly.y += (i % 2) * 0.9; } }
  { const s = spot(12, 40); if (s && (profile.wealth >= 3 || layout.isVillage)) { const t = layout.clutter?.find((c) => c.r === 1.55); const a = t ? add('macaw', t.x + 1.35, t.z, { y: H(t.x, t.z) + 0.44 }) : add('macaw', s.x, s.z); if (a) a.tame = true; } }

  // Offshore.
  const R = (layout.islandRadius || 120), swim = (kind, r, y, speed, o = {}) => { if (!herd) return; const c = herd.animal(kind, `${layout.portId}_${kind}_s${seaLife.length}`, o); c.root.parent = base; seaLife.push({ key: kind, kind, c, root: c.root, r, y, speed, phase: o.phase ?? rng.float(-0.6, 0.6), clock: rng.float(0, 9), leap: kind === 'dolphin' }); };
  const pod = rng.float(-0.5, 0.5); for (let i = 0; i < N(4); i++) swim('dolphin', R + 46 + i * 4, -0.8, 0.034, { phase: pod - i * 0.022 });
  swim('shark', R + 24, -0.75, -0.025); swim('manta', R + 18, -1.0, 0.018); swim('turtle', R + 9, -0.55, 0.012); if (rng.next() < (local.manatee || 0)) for (let i = 0; i < 2; i++) swim('manatee', R + 13 + i * 3.5, -0.42, 0.006, { phase: 0.9 - i * 0.02, scale: i ? 0.7 : 1 }); if (quality !== 'low') swim('whale', R + 150, -1.9, 0.007);

  // A startled bird leaves on the wing, circles, and comes down again.
  const takeOff = (a, px, pz) => {
    if (!a.wings) { a.wings = herd.animal(a.way.wing, `${a.c.root.name}_w`, { scale: a.way.wingScale || 1, tint: a.way.tint || 1 }); a.wings.root.parent = base; if (a.way.wingDye) a.wings.dye.set(...a.way.wingDye); }
    a.state = 'air'; a.air = 0; a.dir = Math.atan2(a.x - px, a.z - pz) + rng.float(-0.6, 0.6); a.yaw = a.dir; a.c.setEnabled(false); a.wings.setEnabled(true); a.wings.play('flap'); a.long = rng.float(7, 12);
  };
  const airborne = (a, dt) => {
    a.air += dt; const k = a.air / a.long, back = k > 0.45, dx = a.hx - a.x, dz = a.hz - a.z, d = Math.hypot(dx, dz), v = 6.5; if (back) a.dir = turn(a.dir, Math.atan2(dx, dz), dt * 1.6); else a.dir += dt * 0.25;
    const roll = clamp((a.dir - (a.pd ?? a.dir)) / Math.max(dt, 1e-3) * -0.4, -0.6, 0.6); a.pd = a.dir; const sp = back ? Math.min(v, 1.5 + d * 0.8) : v; a.x += Math.sin(a.dir) * sp * dt; a.z += Math.cos(a.dir) * sp * dt;
    const g = a.perch ? a.y0 : Math.max(0, ground(a.x, a.z)), top = g + 9; a.y += clamp((back ? g + Math.min(9, d * 0.35) : top) - a.y, -2.6 * dt, 3.4 * dt); a.wings.setPosition(a.x, a.y, a.z); a.wings.root.rotation.set(back ? 0.12 : -0.3, a.dir, a.roll = (a.roll || 0) * 0.9 + roll * 0.1); a.wings.play(back && d > 6 ? 'glide' : 'flap'); a.wings.update(dt);
    if ((back && d < 0.7) || k > 3) { if (a.perch) { a.x = a.hx; a.z = a.hz; a.y = a.y0; } else a.y = ground(a.x, a.z); a.state = 'idle'; a.timer = 2; a.yaw = a.dir; a.wings.setEnabled(false); a.c.setEnabled(true); }
  };
  for (const a of animals) a.y0 = a.y;

  let t = 0; const events = [];
  const api = {
    /** What the beasts have done to be noticed since this was last asked. */
    drain: () => events.splice(0),
    root: base, animals, seaLife, profile, herd,
    info: { land: animals.filter((a) => !a.fly).length, air: animals.filter((a) => a.fly).length, sea: seaLife.length, kinds: [...new Set([...animals, ...seaLife].map((a) => a.kind))], counts },
    casters: () => herd?.casters() || [],
    update(dt, time = 0, ctx = null, camera = null) {
      if (!herd) return;
      t += dt; const p = ctx?.player, night = ctx?.night, storm = ctx?.storm || 0;
      for (const a of animals) {
        if (a.fly) {
          const f = a.fly; f.phase += dt * f.speed; f.clock += dt; const x = f.cx + Math.cos(f.phase) * f.r, z = f.cz + Math.sin(f.phase) * f.r * 0.75, y = f.y + Math.sin(f.phase * 2.3) * 1.3; a.x = x; a.z = z; a.y = y;
          const hide = storm > 0.6 || (night && a.kind !== 'frigate_fly'); a.c.setEnabled(!hide); if (hide) continue;
          a.c.setPosition(x, y, z); a.c.root.rotation.set(0, -f.phase, 0.12 + 1.1 * f.speed); a.c.play((f.clock % 7) / 7 < f.flap ? 'flap' : 'glide'); a.c.update(dt); continue;
        }
        if (a.state === 'air') { airborne(a, dt); continue; }
        if (a.night) { const on = !!night; a.c.setEnabled(on); if (!on) continue; }
        const w = a.way, dx = p ? a.x - p.x : 99, dz = p ? a.z - p.z : 99, pd = Math.hypot(dx, dz); a.timer -= dt;
        if (a.dam) { // chicks behind a hen, a calf at the flank
          const m = a.dam, y = childhood(a, dt, rng, { night, trouble: roused(m) ? p : null }); a.skirt = (a.skirt || 0) - dt; const go = y.head + (a.skirt > 0 ? (a.side ||= rng.next() < 0.5 ? -1 : 1) * 1.1 : 0); a.yaw = turn(a.yaw, go, dt * (y.v ? 8 : 3)); a.state = y.clip === 'run' ? 'bolt' : 'child';
          if (y.v) { const at = y.v < 0.45 ? go : a.yaw, nx = a.x + Math.sin(at) * y.v * dt, nz = a.z + Math.cos(at) * y.v * dt, h = ground(nx, nz); if (h < 0.3 || inside(nx, nz, 0.15) || Math.abs(h - a.y) > 0.6) a.skirt = 0.7; else { a.x = nx; a.z = nz; a.y = h; } }
          for (const o of animals) { if (o === a || (o.dam !== m && o !== m) || a.mind.do === 'suck') continue; const ex = a.x - o.x, ez = a.z - o.z, e = Math.hypot(ex, ez), room = (a.c.length + o.c.length) * 0.34; if (e < room && e > 1e-3) { const k = Math.min(room - e, dt * 0.7) / e; a.x += ex * k; a.z += ez * k; } }
          const c = a.c, n = c.length * 0.3, s = Math.sin(a.yaw), q = Math.cos(a.yaw); c.play(y.clip); if (c.state !== y.clip) c.play(y.clip === 'lie' ? 'idle' : 'walk'); c.setPosition(a.x, a.y, a.z); c.root.rotation.set(clamp(Math.atan2(ground(a.x - s * n, a.z - q * n) - ground(a.x + s * n, a.z + q * n), n * 2), -0.5, 0.5), a.yaw, 0); if (c.distance < 90) c.update(dt); continue;
        }
        const ward = a.brood && ctx?.sky !== 'storm' ? defend(a, dt, p, { scale: 0.62, spare: ctx?.lame }) : null; // town beasts are used to people, up to a point
        if (ward) {
          if (ward.say) events.push({ kind: ward.say, beast: a, x: a.x, z: a.z, call: MOTHERS[a.kind].call }); a.state = 'ward'; a.timer = 1; a.yaw = ward.yaw;
          const nx = a.x + Math.sin(a.yaw) * ward.v * dt, nz = a.z + Math.cos(a.yaw) * ward.v * dt, y = ground(nx, nz); if (ward.v && (y < 0.3 || inside(nx, nz, 0.35) || Math.abs(y - a.y) > 0.6)) a.ward.t += 0.1; else { a.x = nx; a.z = nz; a.y = y; }
        } else if (a.state === 'ward') { a.state = 'idle'; a.timer = 1.5; }
        const scare = w.shy * (a.tame ? 0.5 : 1) * (ctx?.armed ? 1.8 : 1);
        if (ward) ; else if (pd < scare && a.state !== 'bolt') {
          if (w.wing) { takeOff(a, p.x, p.z); continue; }
          const ang = Math.atan2(dx, dz) + rng.float(-0.5, 0.5), d = scare + 2.5; a.tx = a.x + Math.sin(ang) * d; a.tz = a.z + Math.cos(ang) * d; a.state = 'bolt'; a.timer = 2.4;
        } else if (a.timer <= 0) {
          const k = rng.next(); a.timer = rng.float(2.5, 8);
          if (a.perch || k > 0.62) a.state = !a.perch && rng.next() < 0.75 ? (w.feed > rng.next() ? 'feed' : 'idle') : 'idle';
          if (a.state === 'idle' && !a.perch && w.lie && rng.next() < w.lie * (night ? 2 : 1)) { a.state = 'lie'; a.timer = rng.float(20, 60); } // dogs in doorways, cats in the sun
          else if (a.kind === 'dog' && p && pd < 14 && rng.next() < 0.5) { a.state = 'walk'; const q = rng.float(0, TAU); a.tx = p.x + Math.sin(q) * 1.8; a.tz = p.z + Math.cos(q) * 1.8; } // comes to see who you are
          else { const q = rng.float(0, TAU), d = rng.float(0.2, 1) * w.range; a.tx = a.hx + Math.sin(q) * d; a.tz = a.hz + Math.cos(q) * d; a.state = 'walk'; }
          if (a.state === 'feed' && night) a.state = 'idle';
        }
        if (a.state === 'walk' || a.state === 'bolt') {
          const ex = a.tx - a.x, ez = a.tz - a.z, d = Math.hypot(ex, ez), v = a.state === 'bolt' ? w.run || w.walk : w.walk;
          if (d < 0.2) { a.state = w.feed > rng.next() && !night ? 'feed' : 'idle'; a.timer = rng.float(2, 7); } else {
            a.yaw = turn(a.yaw, Math.atan2(ex, ez) + (w.sideways ? Math.PI / 2 : 0), dt * (a.state === 'bolt' ? 9 : 3.2));
            const go = w.sideways ? Math.atan2(ex, ez) : a.yaw, nx = a.x + Math.sin(go) * v * dt, nz = a.z + Math.cos(go) * v * dt, y = ground(nx, nz), floor = a.wet ? -0.35 : 0.3;
            if (y < floor || inside(nx, nz, 0.35) || Math.abs(y - a.y) > 0.6) { a.state = 'idle'; a.timer = rng.float(0.3, 1.5); } else { a.x = nx; a.z = nz; a.y = y; }
          }
        }
        const c = a.c; if (ward) { c.play(ward.clip); if (c.state !== ward.clip) c.play(ward.clip === 'run' ? 'walk' : ward.clip === 'walk' ? 'walk' : 'idle'); } else c.play(a.state === 'bolt' ? 'run' : a.state === 'walk' ? 'walk' : a.state === 'feed' ? 'feed' : a.state === 'lie' ? 'lie' : 'idle'); if (a.state === 'bolt' && c.state !== 'run') c.play('walk');
        // Feet keep to the slope.
        const n = c.length * 0.3, s = Math.sin(a.yaw), q = Math.cos(a.yaw), pitch = a.perch || a.wet ? 0 : clamp(Math.atan2(ground(a.x - s * n, a.z - q * n) - ground(a.x + s * n, a.z + q * n), n * 2), -0.5, 0.5);
        c.setPosition(a.x, Math.max(a.y, a.wet ? -0.35 : a.y), a.z); c.root.rotation.set(c.root.rotation.x + (pitch - c.root.rotation.x) * Math.min(1, dt * 6), a.yaw, 0); if (c.distance < 90) c.update(dt * (a.state === 'bolt' ? 1.4 : 1));
      }
      for (const s of seaLife) {
        s.phase += dt * s.speed; s.clock += dt; const x = Math.sin(s.phase) * s.r, z = Math.cos(s.phase) * s.r; let y = s.y, pitch = 0;
        if (s.leap) { const q = (s.clock % 7) / 7; if (q < 0.26) { const u = q / 0.26; y = s.y + Math.sin(u * Math.PI) * 2.5; pitch = -Math.cos(u * Math.PI) * 0.8; } }
        else if (s.key === 'whale') { const q = (s.clock % 26) / 26; y = s.y + (q < 0.3 ? Math.sin(q / 0.3 * Math.PI) * 1.5 : 0); pitch = q < 0.3 ? -Math.cos(q / 0.3 * Math.PI) * 0.12 : 0; } else y += Math.sin(s.clock * 0.5) * 0.15;
        s.x = x; s.z = z; s.c.setPosition(x, y, z); s.c.root.rotation.set(pitch, s.phase + (s.speed > 0 ? Math.PI / 2 : -Math.PI / 2), 0); s.c.play('swim'); s.c.update(dt);
      }
      if (camera) herd.render(camera, quality === 'low' ? 120 : 320);
    },
    dispose() { herd?.dispose(); base.dispose(false, false); },
  };
  return api;
}

// Vapour from a surfacing whale.
function spout(scene) {
  const tex = new DynamicTexture('spoutTex', 64, scene, false), g = tex.getContext(), r = g.createRadialGradient(32, 32, 1, 32, 32, 31); r.addColorStop(0, 'rgba(255,255,255,0.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); tex.hasAlpha = true; tex.update();
  const p = new ParticleSystem('spout', 160, scene); p.particleTexture = tex; p.emitter = new Vector3(0, -50, 0); p.minSize = 0.5; p.maxSize = 1.9; p.minLifeTime = 0.7; p.maxLifeTime = 1.7; p.direction1 = new Vector3(-0.7, 6, -0.7); p.direction2 = new Vector3(0.7, 9, 0.7); p.gravity = new Vector3(0, -7, 0); p.color1 = p.color2 = new Color4(0.95, 0.98, 1, 0.42); p.colorDead = new Color4(1, 1, 1, 0); p.renderingGroupId = 1; p.blendMode = ParticleSystem.BLENDMODE_STANDARD; p.emitRate = 0; p.start(); return p;
}

// Open-sea company: a pod riding the bow wave, gulls over the masts, a shark
// astern, rays and turtles near the surface, and now and then a whale.
export function createOceanWildlife(scene, ocean, { quality = 'high' } = {}) {
  const root = new TransformNode('oceanWildlife', scene), herd = animalsReady() ? new Herd(scene) : null, pod = [], birds = [], rng = new RNG('sea', 'life');
  const add = (kind, o) => { if (!herd) return; const c = herd.animal(kind, `sea_${kind}_${pod.length}`); pod.push({ key: kind, c, phase: rng.float(0, 9), ...o }); };
  for (let i = 0; i < (quality === 'low' ? 2 : 5); i++) add('dolphin', { off: [(i % 2 ? 1 : -1) * (9 + i * 2.2), 14 - i * 4.5] });
  add('shark', { off: [22, -20], r: 9 }); add('manta', { off: [-26, -4], r: 10 }); add('turtle', { off: [17, 26], r: 6 }); if (quality !== 'low') { add('whale', { off: [70, 40], r: 26 }); add('whale', { off: [82, 26], r: 24, scale: 0.6 }); }
  // Flying fish: a shoal breaks from under the forefoot and skims away downwind.
  const skim = herd && quality !== 'low' ? Array.from({ length: 11 }, (_, i) => { const c = herd.animal('flyfish', `sea_fly_${i}`, { scale: 1.7 }); c.setEnabled(false); return { c, i }; }) : [], leap = { t: 12, on: false };
  const kinds = ['gull_fly', 'gull_fly', 'gull_fly', 'frigate_fly', 'gull_fly', 'pelican_fly'].slice(0, quality === 'low' ? 3 : 6);
  if (herd) kinds.forEach((k, i) => birds.push({ c: herd.animal(k, `sea_bird_${i}`), kind: k, phase: i * 1.7, r: k === 'frigate_fly' ? 48 : 15 + i * 6, h: k === 'frigate_fly' ? 46 : k === 'pelican_fly' ? 3.5 : 17 + i * 2.5, speed: k === 'frigate_fly' ? 0.1 : 0.32 + i * 0.03 }));
  const blow = herd && quality !== 'low' ? spout(scene) : null;
  let shown = true;
  const show = (on) => { if (on === shown) return; shown = on; for (const e of [...pod, ...birds]) e.c.setEnabled(on); if (!on) { for (const f of skim) f.c.setEnabled(false); leap.on = false; leap.t = 10; } if (!on) { herd?.render(scene.activeCamera, 0); if (blow) blow.emitRate = 0; } };
  show(false);
  return {
    root, herd, pod, birds,
    skim, leap,
    update(dt, { x = 0, z = 0, heading = 0, speed = 0, visible = true } = {}) {
      if (!herd) return; show(visible); if (!visible) return;
      const s = Math.sin(heading), c = Math.cos(heading), wave = (a, b) => ocean?.sampleHeight?.(a, b) ?? 0; let spray = 0;
      for (const e of pod) {
        e.phase += dt; let ox = e.off[0], oz = e.off[1], yaw = heading, y, pitch = 0;
        if (e.r) { const q = e.phase * (e.key === 'whale' ? 0.045 : 0.12); ox += Math.cos(q) * e.r; oz += Math.sin(q) * e.r; } else oz += Math.sin(e.phase * 0.3) * 6;
        const wx = x + s * oz + c * ox, wz = z + c * oz - s * ox, w = wave(wx, wz);
        if (e.px != null && Math.hypot(wx - e.px, wz - e.pz) > 0.002) yaw = Math.atan2(wx - e.px, wz - e.pz); e.yaw = turn(e.yaw ?? yaw, yaw, dt * 2); e.px = wx; e.pz = wz;
        if (e.key === 'dolphin') { const q = (e.phase % 5.4) / 5.4; y = w - 0.75; if (q < 0.3) { const u = q / 0.3; y = w - 0.75 + Math.sin(u * Math.PI) * 2.7; pitch = -Math.cos(u * Math.PI) * 0.85; } }
        else if (e.key === 'whale') { const q = (e.phase % 30) / 30, u = clamp(q / 0.35, 0, 1); y = w - 2.4 + Math.sin(u * Math.PI) * 2.1; pitch = -Math.cos(u * Math.PI) * 0.12; if (blow && u > 0.4 && u < 0.52 && e.off[0] === 70) { spray = 130; blow.emitter.set(wx + Math.sin(e.yaw) * 3.6, w + 0.7, wz + Math.cos(e.yaw) * 3.6); } }
        else y = w - (e.key === 'shark' ? 0.55 : 0.8) + Math.sin(e.phase * 0.6) * 0.2;
        e.c.setPosition(wx, y, wz); e.c.root.rotation.set(pitch, e.yaw, 0); e.c.play('swim'); e.c.update(dt);
      }
      if (blow) blow.emitRate = spray;
      leap.t -= dt; if (leap.t < 0 && !leap.on && Math.abs(speed) > 2.5) { leap.on = true; leap.t = 0; const e = rng.next() < 0.5 ? -1 : 1; for (const f of skim) { const a = heading + e * rng.float(0.35, 0.8), ahead = rng.float(9, 20), out = e * rng.float(3, 7); Object.assign(f, { x: x + s * ahead + c * out, z: z + c * ahead - s * out, a, v: rng.float(11, 15), wait: rng.float(0, 1.3), far: rng.float(2.2, 4.4), age: 0, h: rng.float(0.5, 1.1), curl: rng.float(-0.12, 0.12) }); } }
      if (leap.on) { leap.t = 0; let up = 0; for (const f of skim) {
        f.age += dt; const q = (f.age - f.wait) / f.far, on = q > 0 && q < 1; if (q < 1) up++; f.c.setEnabled(on && shown); if (!on) continue; f.a += f.curl * dt; f.x += Math.sin(f.a) * f.v * dt; f.z += Math.cos(f.a) * f.v * dt;
        f.c.setPosition(f.x, wave(f.x, f.z) + Math.sin(Math.min(1, q * 1.15) * Math.PI * 0.87) * f.h - 0.05, f.z); f.c.root.rotation.set(q < 0.15 ? -0.35 : q > 0.88 ? 0.35 : -0.05, f.a, f.curl * 2); f.c.play('glide'); f.c.update(dt);
      } if (!up) { leap.on = false; leap.t = rng.float(16, 45); } }
      for (const b of birds) {
        b.phase += dt * b.speed; const ox = Math.cos(b.phase) * b.r, oz = Math.sin(b.phase) * b.r * 0.8 - 4, wx = x + s * oz + c * ox, wz = z + c * oz - s * ox;
        b.c.setPosition(wx, b.h + Math.sin(b.phase * 1.7) * 1.4 + (b.kind === 'pelican_fly' ? wave(wx, wz) * 0.5 : 0), wz); b.c.root.rotation.set(0, heading - b.phase, 0.2); b.c.play((b.phase * 3) % 6 < (b.kind === 'frigate_fly' ? 0.3 : 2.4) ? 'flap' : 'glide'); b.c.update(dt);
      }
      if (scene.activeCamera) herd.render(scene.activeCamera, 420);
    },
    info() { return { entries: pod.map((e) => e.key), gulls: birds.length, enabled: shown }; },
    dispose() { herd?.dispose(); blow?.dispose(); root.dispose(false, false); },
  };
}
