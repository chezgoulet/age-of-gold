// Interiors and wild places away from the ports: the governor's ballroom, the
// lost cities and the treasure beaches. Lost cities and beaches are real
// islands made by the same terrain, forest and rock systems as the towns.
import { Vector3, TransformNode, PBRMaterial, PointLight, Color3, DynamicTexture, MeshBuilder, StandardMaterial, Texture } from '@babylonjs/core';
import { RNG } from '../core/rng.js';
import { Kit } from './architecture.js';
import { Mat } from './materials.js';
import { createCharacter } from './character.js';
import { Crowd, peopleReady } from './people.js';
import { PropField, propsReady } from './dressing.js';
import { dugout } from './commons.js';
import { buildFoliage, plantIsland } from './foliage.js';
import { rocksReady, scatterRocks } from './rocks.js';
import { buildTerrain, gridHeight, paintTownMask, terrainParams, terrainReady, coastDistance, rawHeight } from './terrain.js';
import { gallery, canvasUrl } from './gallery.js';
import { planHunt } from '../sim/hunt.js';
import { danceAt, DANCES, LEAD_IN } from '../sim/dance.js';
import { planRuin, FLANK, GAP } from '../sim/ruins.js';
import { planAscent, Ascent, TOP } from '../sim/ascent.js';
import { carveStair, dressAscent, ledgeGreen } from './ascent.js';
import { Wilds } from './wilds.js';
import { country } from '../sim/wilds.js';

const TAU = Math.PI * 2, lin = (hex) => { const c = Color3.FromHexString(hex).toLinearSpace(); return [c.r, c.g, c.b]; };
const mul = (c, k) => c.map((v) => v * k);
// Off the western edge of the chart, where no ship can sail.
const FAR = -4000;

export const wildTerrain = (id, plateau) => ({ ...terrainParams({ id, size: 1, lat: 17, lon: -85 }), plateau });
const WOOD = /palm|tree|banana|pine|divi|mangrove|cotton|cedar|mahog/;
/** An uninhabited island. `plan` and `buildings` keep the forest off clearings. */
function wildIsland(scene, id, origin, { plateau, plan, buildings = [], rocks = [], density = 1, keep = () => true, extra = () => [] }) {
  const root = new TransformNode(`wild_${id}`, scene); root.position.copyFrom(origin);
  const terra = wildTerrain(id, plateau);
  const layout = { portId: id, terra, islandRadius: terra.islandRadius, plateau, buildings, rocks, seaStacks: [], paths: [], plan: { squares: [], streets: [], trees: [], dirt: true, ...plan } };
  const mask = paintTownMask(scene, layout), terrain = buildTerrain(scene, layout, { mask }); terrain.parent = root;
  layout.heightAt = (x, z) => gridHeight(layout.grid, x, z);
  const planted = plantIsland(layout, { density }).filter(keep), flora = buildFoliage(scene, planted.concat(extra(planted, layout.heightAt)), root), trees = planted.filter((p) => WOOD.test(p.sp)).map((p) => ({ x: p.x, z: p.z })), bushes = planted.filter((p) => /shrub|scrub|sapling/.test(p.sp) && p.s > 0.45).map((p) => ({ x: p.x, z: p.z, r: 0.75 * p.s })); flora.freeze?.();
  if (rocksReady()) scatterRocks(scene, layout, root);
  return { root, layout, flora, trees, bushes, heightAt: layout.heightAt };
}

// A material hears six lights at most, so a set piece sends every other lamp away while it is up.
function claimLights(scene, mine) {
  const away = scene.lights.filter((l) => l.getClassName() === 'PointLight' && !mine.includes(l) && l.isEnabled()); for (const l of away) l.setEnabled(false);
  return () => { for (const l of away) if (!l.isDisposed?.()) l.setEnabled(true); };
}

// ---- The ballroom ----
const WALL = { Spain: '#c9a57c', France: '#9fb0ac', England: '#8f9f86', Netherlands: '#a8875f', Pirate: '#8a5a48' };
const DRAPE = { Spain: '#7a1f22', France: '#23406e', England: '#6e1a24', Netherlands: '#8a4a1c', Pirate: '#3d2430' };

export function buildBallroom(scene, port, daughter) {
  const root = new TransformNode(`ballroom_${port.id}`, scene), origin = new Vector3(FAR, 120, 2200); root.position.copyFrom(origin);
  const rng = new RNG(port.id, 'ball'), k = new Kit(), W = 26, D = 20, H = 7.4, hw = W / 2, hd = D / 2;
  const wall = lin(WALL[port.owner] || WALL.Spain), drape = lin(DRAPE[port.owner] || DRAPE.Spain), walnut = [0.42, 0.27, 0.17], ivory = [1.1, 1.04, 0.92];
  // Marble chequer floor with a plain border.
  for (let i = 0; i < W; i++) for (let j = 0; j < D; j++) {
    const x = i - hw, z = j - hd, edge = i === 0 || j === 0 || i === W - 1 || j === D - 1, t = edge ? [0.42, 0.26, 0.19] : (i + j) % 2 ? [0.15, 0.13, 0.12] : [0.62, 0.58, 0.51], v = 0.9 + rng.next() * 0.16;
    k.poly('marble', [[x + 0.01, 0, z + 0.01], [x + 0.99, 0, z + 0.01], [x + 0.99, 0, z + 0.99], [x + 0.01, 0, z + 0.99]], [0, 1, 0], mul(t, v));
  }
  k.box('marble', 0, -0.08, 0, W, 0.12, D, [0.1, 0.09, 0.08]);
  // Each wall is dressed in its own frame: u along the wall, `o` metres into the room.
  const pictures = [], walls = [[0, hd, W, 2], [0, -hd, W, 0], [-hw, 0, D, 1], [hw, 0, D, 3]];
  for (const [x, z, L, q] of walls) {
    k.place(x, 0, z, q); const n = [0, 0, 1], h = L / 2, bays = Math.round(L / 4.4), bay = L / bays;
    k.poly('plaster', [[-h, 1.2, 0], [h, 1.2, 0], [h, H, 0], [-h, H, 0]], n, wall);
    k.box('planks', 0, 0.6, 0.03, L, 1.2, 0.06, walnut, 'b'); k.box('timber', 0, 1.24, 0.07, L, 0.09, 0.14, mul(walnut, 1.2)); k.box('timber', 0, 0.11, 0.06, L, 0.22, 0.12, walnut);
    k.box('plaster', 0, H - 0.2, 0.16, L, 0.4, 0.32, ivory); k.box('plaster', 0, H - 0.55, 0.1, L, 0.16, 0.2, ivory); k.box('gilt', 0, H - 0.44, 0.2, L, 0.05, 0.04);
    for (let b = 0; b <= bays; b++) { // fluted pilasters
      const u = Math.max(-h + 0.3, Math.min(h - 0.3, -h + b * bay)); k.box('plaster', u, 3.9, 0.09, 0.56, 5.3, 0.18, ivory);
      for (const e of [-0.15, 0, 0.15]) k.box('plaster', u + e, 3.85, 0.19, 0.07, 4.7, 0.03, mul(ivory, 0.82));
      k.box('gilt', u, 6.5, 0.12, 0.68, 0.14, 0.26); k.box('plaster', u, 1.42, 0.12, 0.68, 0.24, 0.24, ivory);
    }
    for (let b = 0; b < bays; b++) {
      const u = -h + (b + 0.5) * bay, window = q % 2 ? b % 2 === 0 : b % 2 === 1 || bays < 4;
      if (window) {
        k.poly('glass', [[u - 0.8, 1.5, 0.02], [u + 0.8, 1.5, 0.02], [u + 0.8, 5.4, 0.02], [u - 0.8, 5.4, 0.02]], n);
        for (const e of [-0.8, 0, 0.8]) k.box('timber', u + e, 3.45, 0.05, 0.07, 3.9, 0.07, ivory); for (let r = 0; r < 6; r++) k.box('timber', u, 1.5 + r * 0.78, 0.05, 1.6, 0.05, 0.06, ivory);
        for (const e of [-1, 1]) for (let f = 0; f < 6; f++) { // hanging folds, gathered at the tie
          const at = (g, y) => { const pinch = y < 2.4 ? 0.8 : 1; return [u + e * (0.66 + 0.5 * pinch * (g / 6)) + (y < 2.4 ? e * 0.12 : 0), y, 0.14 + (g % 2) * 0.11]; };
          for (const [y0, y1] of [[1.3, 2.4], [2.4, 5.75]]) k.poly('cloth', [at(f, y0), at(f + 1, y0), at(f + 1, y1), at(f, y1)], [f % 2 ? 0.4 : -0.4, 0, 1], mul(drape, f % 2 ? 0.75 : 1.05));
        }
        for (let s = 0; s < 6; s++) { const a = u - 1.3 + s * 0.433, d = 0.2 + Math.sin((s + 0.5) / 6 * Math.PI) * 0.28; k.poly('cloth', [[a, 5.9, 0.3], [a + 0.433, 5.9, 0.3], [a + 0.433, 5.75 - d, 0.3], [a, 5.75 - d, 0.3]], n, mul(drape, 0.9)); }
        k.box('gilt', u, 5.94, 0.2, 2.75, 0.1, 0.26);
      } else { // a dark portrait between sconces
        k.box('gilt', u, 3.7, 0.05, 1.5, 1.95, 0.1);
        pictures.push([x + u * k.c + 0.17 * k.s, 3.7, z - u * k.s + 0.17 * k.c, q]);
        for (const e of [-1.2, 1.2]) { k.box('gilt', u + e, 2.9, 0.06, 0.12, 0.42, 0.12); k.beam('gilt', [u + e, 2.85, 0.08], [u + e, 2.98, 0.3], 0.035); k.cyl('cloth', u + e, 2.98, 0.3, 0.028, 0.028, 0.18, 6, [0.9, 0.85, 0.7]); k.cyl('flame', u + e, 3.17, 0.3, 0.022, 0.004, 0.09, 6); }
      }
    }
  }
  // Coffered ceiling.
  k.place(0, 0, 0); k.poly('plaster', [[-hw, H, -hd], [hw, H, -hd], [hw, H, hd], [-hw, H, hd]], [0, -1, 0], mul(ivory, 0.8));
  for (let i = 1; i < 6; i++) k.box('timber', -hw + i * W / 6, H - 0.14, 0, 0.3, 0.28, D, walnut); for (let i = 1; i < 5; i++) k.box('timber', 0, H - 0.12, -hd + i * D / 5, W, 0.24, 0.3, walnut);
  // Two-tier chandeliers.
  for (const cx of [-6.5, 6.5]) {
    k.beam('iron', [cx, H, 0], [cx, 5.6, 0], 0.035); k.cyl('gilt', cx, 4.75, 0, 0.07, 0.16, 0.5, 10); k.cyl('gilt', cx, 5.25, 0, 0.16, 0.05, 0.4, 10);
    for (const [n, R, y] of [[12, 1.05, 4.95], [6, 0.55, 5.4]]) for (let c = 0; c < n; c++) {
      const a = c / n * TAU, x = cx + Math.cos(a) * R, z = Math.sin(a) * R, b = a + TAU / n;
      k.beam('gilt', [cx, y - 0.1, 0], [x, y - 0.04, z], 0.03); k.beam('gilt', [x, y - 0.04, z], [cx + Math.cos(b) * R, y - 0.04, Math.sin(b) * R], 0.03);
      k.cyl('gilt', x, y - 0.04, z, 0.03, 0.065, 0.05, 8); k.cyl('cloth', x, y, z, 0.024, 0.024, 0.2, 6, [0.95, 0.9, 0.76]); k.cyl('flame', x, y + 0.21, z, 0.022, 0.004, 0.1, 6);
    }
  }
  // Musicians' dais under the far windows, supper table by the wall.
  k.box('planks', 0, 0.17, 8.1, 8, 0.34, 3, mul(walnut, 1.3)); k.box('gilt', 0, 0.32, 6.58, 8, 0.04, 0.04);
  k.box('cloth', -11.6, 0.46, 0, 1.3, 0.92, 6, [0.86, 0.82, 0.74]);
  // A harpsichord with its lid up, and music stands for the two who play on their feet.
  k.box('planks', 0.2, 1.02, 7.35, 1.5, 0.26, 0.75, [0.5, 0.2, 0.13]); k.box('planks', 0.45, 1.02, 6.98, 1, 0.26, 0.3, [0.5, 0.2, 0.13]); k.box('gilt', 0.2, 1.16, 7.35, 1.54, 0.03, 0.79);
  k.box('plaster', 0.2, 1.12, 7.78, 1.2, 0.05, 0.16, ivory); for (let i = 0; i < 14; i++) k.box('timber', -0.34 + i * 0.083, 1.15, 7.75, 0.035, 0.03, 0.09, [0.06, 0.05, 0.05]);
  k.poly('planks', [[-0.55, 1.18, 7.0], [0.95, 1.18, 7.0], [0.95, 1.95, 6.72], [-0.55, 1.95, 6.72]], [0, 0.3, 1], [0.62, 0.44, 0.24]); k.poly('planks', [[-0.55, 1.18, 6.98], [0.95, 1.18, 6.98], [0.95, 1.95, 6.7], [-0.55, 1.95, 6.7]], [0, -0.3, -1], [0.5, 0.2, 0.13]);
  for (const x of [-0.45, 0.85]) for (const z of [7.05, 7.65]) k.beam('gilt', [x, 0.34, z], [x, 0.9, z], 0.05);
  for (const x of [-2, 2.4]) { k.beam('iron', [x, 0.34, 7.1], [x, 1.35, 7.1], 0.03); for (const a of [0, 2.1, 4.2]) k.beam('iron', [x, 0.5, 7.1], [x + Math.cos(a) * 0.25, 0.35, 7.1 + Math.sin(a) * 0.25], 0.025); k.poly('plaster', [[x - 0.24, 1.3, 7.16], [x + 0.24, 1.3, 7.16], [x + 0.24, 1.62, 7.04], [x - 0.24, 1.62, 7.04]], [0, 0.4, 1], ivory); k.poly('timber', [[x - 0.25, 1.29, 7.15], [x + 0.25, 1.29, 7.15], [x + 0.25, 1.63, 7.03], [x - 0.25, 1.63, 7.03]], [0, -0.4, -1], walnut); }
  const meshes = k.build(scene, root, `ball_${port.id}`);
  const canvases = [], sitters = gallery(port.id, pictures.length); pictures.forEach(([x, y, z, q], i) => { // the family, by tools/build-portraits.py
    const who = sitters[i]; let mt = canvases.find((c) => c.name === `sitter_${who}`);
    if (!mt) { mt = new StandardMaterial(`sitter_${who}`, scene); mt.diffuseTexture = new Texture(canvasUrl(who), scene); mt.specularColor = Color3.Black(); mt.emissiveColor = new Color3(0.1, 0.09, 0.08); canvases.push(mt); }
    const m = MeshBuilder.CreatePlane('ballPortrait', { width: 1.24, height: 1.66 }, scene); m.material = mt; m.parent = root; m.position.set(x, y, z); m.rotation.y = Math.PI + q * Math.PI / 2; m.isPickable = false; m.metadata = { noMerge: true };
  });
  if (propsReady()) {
    const f = new PropField(); for (let i = 0; i < 9; i++) f.add(['bottles', 'bowl', 'pomegranate', 'jug', 'lime', 'apple'][i % 6], -11.6 + rng.float(-0.3, 0.3), 0.92, -2.5 + i * 0.62, rng.float(0, 6));
    for (const x of [-2, 0.2, 2.4]) f.add('stool', x, 0.34, 8.3, x); for (let i = 0; i < 3; i++) f.add('bench', 11.9, 0, -5 + i * 5, Math.PI / 2); meshes.push(...f.build(scene, root, 'ball'));
  }
  const lights = [-6.5, 6.5].map((x, i) => { const l = new PointLight(`ballLight${i}`, new Vector3(x, 4.5, 0), scene); l.parent = root; l.diffuse = new Color3(1, 0.74, 0.45); l.intensity = 95; l.range = 34; return l; });
  const giveBack = claimLights(scene, lights);

  // The ball is after dark, and the panes are seen from the lit side: they show the night, not the lamps.
  const pane = new PBRMaterial('ballPane', scene); pane.metallic = 0; pane.roughness = 0.12; pane.albedoColor = new Color3(0.012, 0.018, 0.03); pane.emissiveColor = new Color3(0.012, 0.02, 0.042); for (const m of meshes) if (m.material?.name === 'arch_glass') m.material = pane;
  const throng = peopleReady() ? new Crowd(scene) : null, person = (o) => (throng ? throng.actor(o) : createCharacter(scene, { ...o, minimalGear: true }));
  const place = (c, x, y, z, yaw, state) => { c.root.parent = root; c.setPosition(x, y, z); c.setRotation(yaw); c.setBaseState?.(state); return c; };
  const musicians = [-2, 0.2, 2.4].map((x, i) => place(person({ kind: i === 1 ? 'courtier' : 'patrician', name: `mus${i}_${port.id}`, female: i === 1 }), x, 0.34, i === 1 ? 8.3 : 7.8, Math.PI + (i - 1) * 0.25, i === 1 ? 'sit' : 'talk'));
  const guests = [];
  for (let i = 0; i < 4; i++) for (const e of [0, 1]) guests.push({ c: place(person({ kind: e ? 'courtier' : 'patrician', name: `pair${i}${e}_${port.id}`, female: !!e }), 0, 0, 0, 0, 'dance'), pair: i, e });
  const spots = [[-10.2, -2.2, -1.57], [-10.3, 0.6, -1.3], [-9.6, 2.4, 2.6], [10.2, 3.4, -1.5], [10.6, 1.2, -1.9], [10, -3.6, -1.2], [-7.6, 7.6, 2.5], [-6.6, 8.2, 3.6], [7.4, 7.7, 3.7], [8.4, 7, 3.9], [6.4, 8.3, 2.9]];
  spots.forEach(([x, z, yaw], i) => guests.push({ c: place(person({ kind: ['governor', 'courtier', 'merchant', 'patrician', 'courtier'][i % 5], name: `guest${i}_${port.id}`, female: i % 5 === 1 || i % 5 === 4 }), x, 0, z, yaw, i % 3 === 0 ? 'armsFolded' : 'talk') }));
  const daughterChar = place(createCharacter(scene, { kind: 'daughter', name: `dance_${port.id}`, female: true, minimalGear: false }), 0, 0, -1, 0, 'idle');
  const playerChar = place(createCharacter(scene, { kind: 'captain', name: 'dancePlayer' }), 0, 0, 1, Math.PI, 'idle');
  const envWas = scene.environmentIntensity; scene.environmentIntensity = envWas * 0.45;
  // Where the next steps fall, drawn on the marble in gold.
  const markMat = new StandardMaterial('stepMark', scene); markMat.disableLighting = true; markMat.emissiveColor = new Color3(1, 0.72, 0.3); markMat.backFaceCulling = false;
  const marks = Array.from({ length: 4 }, (_, i) => { const m = MeshBuilder.CreateDisc(`stepMark${i}`, { radius: 0.13, tessellation: 4 }, scene); m.rotation.x = Math.PI / 2; m.parent = root; m.material = markMat; m.isPickable = false; m.setEnabled(false); return m; });
  // One dancer: walks to where the figure puts them, faces the way they go, and turns to their partner when they stop.
  const walker = (c) => ({ c, x: 0, z: 0, yaw: 0, state: null, v: 0 });
  const you = walker(playerChar), she = walker(daughterChar); for (const g of guests) if (g.pair != null) g.w = walker(g.c);
  const tread = (w, x, z, fx, fz, dt, spin = 0) => {
    const dx = x - w.x, dz = z - w.z, v = dt > 1e-4 ? Math.hypot(dx, dz) / dt : 0; w.v += (Math.min(3, v) - w.v) * Math.min(1, dt * 9); w.x = x; w.z = z;
    const go = w.v > 0.28, want = go && v > 0.05 ? Math.atan2(dx, dz) : Math.atan2(fx - x, fz - z); let d = (want - w.yaw) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; w.yaw += d * Math.min(1, dt * 6.5);
    const st = go ? 'walk' : 'idle'; if (st !== w.state) { w.state = st; w.c.setBaseState?.(st); } w.c.setPosition(x, 0, z); w.c.setRotation(w.yaw + spin);
  };
  const say = (w, st) => { if (w.state !== st) { w.state = st; w.c.setBaseState?.(st); } };
  const PAIRS = [[-6.6, 1.6], [6.6, 1.6], [-3.7, 4.7], [3.7, 4.7]];
  for (const m of root.getChildMeshes()) m.alwaysSelectAsActiveMesh = true; // one room: compile and draw it whole, so turning round never stalls
  let t = 0, slip = 0, spun = 0; const hand = new Vector3();
  return {
    root, origin, floor: meshes[0], daughterChar, playerChar, musicians, guests, throng, interior: true, couple: new Vector3(),
    camera: { alpha: -Math.PI / 2, beta: 1.18, radius: 9.5, target: origin.add(new Vector3(0, 1.6, 0)) },
    /** A step missed: the captain is a moment behind until he finds it again. */
    stumble() { slip = 1; },
    update(dt, dance, quarrel = false) {
      t += dt; slip = Math.max(0, slip - dt * 1.4); const on = dance?.phase === 'dancing';
      const q = on ? dance.dance : DANCES[0], clock = on ? dance.time : LEAD_IN + (t % 24), F = danceAt(q, clock, { mirror: dance?.mirror || 1 });
      for (const g of guests) {
        if (g.pair != null) { // the other couples dance the same figure, each about its own spot
          const [cx, cz] = PAIRS[g.pair], P = g.e ? F.her : F.me, O = g.e ? F.me : F.her, k = 0.82;
          if (quarrel) { const e = g.e ? 1 : -1; if (!g.stood) { g.stood = true; g.w.x = cx + e * 0.6; g.w.z = cz; } tread(g.w, g.w.x, g.w.z, 0, 0, dt); } else tread(g.w, cx + P.x * k, cz + P.z * k, cx + O.x * k, cz + O.z * k, dt);
        }
        g.c.update(dt, 0, 0);
      }
      for (const m of musicians) m.update(dt, 0, 0);
      playerChar.root.setEnabled(!quarrel);
      if (quarrel) { tread(she, 0.4, 3.1, 0, 0, dt); say(she, 'idle'); daughterChar.reach?.('l', null); daughterChar.reach?.('r', null); } else {
        const late = on && slip > 0 ? danceAt(q, clock - 0.32 * slip, { mirror: dance.mirror }) : F, me = on ? late.me : { x: -0.62, z: 0 }, her = on ? F.her : { x: 0.62, z: 0 }, turn = on && dance.holding;
        if (turn) spun = Math.min(1, (dance.time - turn.time) / turn.hold); else if (spun > 0) spun = spun > 0.5 ? Math.min(1, spun + dt * 2.5) : Math.max(0, spun - dt * 2.5); if (!turn && spun >= 1) spun = 0;
        const ease = spun * spun * (3 - 2 * spun);
        tread(you, me.x, me.z, her.x, her.z, dt); tread(she, her.x, her.z, me.x, me.z, dt, ease * TAU);
        if (!on) { say(you, dance?.phase === 'dialogue' ? 'idle' : 'talk'); say(she, dance?.phase === 'dialogue' ? 'talk' : 'idle'); }
        // Hands joined between them, and lifted over her head for a turn.
        const join = on && (F.hands || spun > 0) && Math.hypot(me.x - her.x, me.z - her.z) < 1.75; hand.set((me.x + her.x) / 2, 1.3, (me.z + her.z) / 2); if (spun > 0) { hand.set(me.x * 0.3 + her.x * 0.7, 1.3 + Math.sin(Math.min(1, spun * 1.2) * Math.PI) * 0.62, me.z * 0.3 + her.z * 0.7); } hand.addInPlace(origin);
        for (const [w, o] of [[you, her], [she, me]]) { const yaw = w.yaw + (w === she ? ease * TAU : 0), side = (o.x - w.x) * Math.cos(yaw) - (o.z - w.z) * Math.sin(yaw) >= 0 ? 'r' : 'l'; if (!w.side || spun === 0 && Math.abs((o.x - w.x) * Math.cos(yaw) - (o.z - w.z) * Math.sin(yaw)) > 0.5) w.side = side; for (const s of ['l', 'r']) w.c.reach?.(s, join && s === w.side ? hand : null); }
        this.couple.set((me.x + her.x) / 2, 0, (me.z + her.z) / 2);
      }
      const next = on ? dance.notes.filter((n) => !n.judged && n.dir !== 'look' && n.time - dance.time < 2.2).slice(0, 4) : [];
      marks.forEach((m, i) => { const n = next[i]; m.setEnabled(!!n); if (!n) return; const near = 1 - Math.max(0, n.time - dance.time) / 2.2; m.position.set(n.x, 0.012 + i * 0.001, n.z); m.scaling.setAll(0.45 + near * 0.8); m.visibility = 0.12 + near * near * 0.8; });
      playerChar.update(dt, 0, 0); daughterChar.update(dt, 0, 0);
      lights.forEach((l, i) => { l.intensity = 95 * (1 + Math.sin(t * 9 + i * 2) * 0.02 + Math.sin(t * 23 + i) * 0.015); });
      throng?.render(scene.activeCamera, 60);
    },
    dispose() {
      scene.environmentIntensity = envWas; if (throng) throng.dispose(); else for (const c of [...musicians, ...guests.map((g) => g.c)]) c.dispose?.();
      daughterChar.dispose?.(); playerChar.dispose?.(); for (const m of marks) m.dispose(); markMat.dispose(); pane.dispose(); for (const l of lights) l.dispose(); giveBack(); root.dispose(false, false); for (const m of canvases) m.dispose(false, true);
    },
  };
}

// ---- Lost cities ----
// The ashlar scan is a warm brown; these lift it to limestone, basalt and granite.
const STONE = { Maya: [1.35, 1.62, 2.0], Aztec: [0.6, 0.72, 0.88], Inca: [1.05, 1.32, 1.75] };
const GLYPHS = ['jaguar', 'serpent', 'sun', 'moon', 'rain', 'maize'];

// Each glyph is drawn as itself, so the carvings can be told apart in play.
function carveGlyph(c, name) {
  c.fillStyle = '#8d8570'; c.fillRect(0, 0, 256, 256); for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${i % 2 ? '40,44,30' : '190,182,158'},.12)`; c.fillRect((i * 73) % 256, (i * 151) % 256, 5, 4); }
  const cut = (draw) => { for (const [o, col, w] of [[3, 'rgba(225,215,190,.55)', 13], [0, '#2d2a20', 12]]) { c.save(); c.translate(o, o); c.strokeStyle = c.fillStyle = col; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); draw(); c.restore(); } };
  cut(() => { c.roundRect(20, 20, 216, 216, 34); c.stroke(); });
  cut({
    sun: () => { c.arc(128, 128, 36, 0, TAU); c.stroke(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8; c.moveTo(128 + Math.cos(a) * 56, 128 + Math.sin(a) * 56); c.lineTo(128 + Math.cos(a) * 82, 128 + Math.sin(a) * 82); } c.stroke(); },
    moon: () => { c.arc(120, 128, 68, 0.9, TAU - 0.9); c.quadraticCurveTo(108, 128, 162, 181); c.stroke(); },
    rain: () => { c.moveTo(60, 86); c.bezierCurveTo(60, 48, 196, 48, 196, 86); c.closePath(); c.stroke(); c.beginPath(); for (let i = 0; i < 4; i++) { c.moveTo(74 + i * 36, 116); c.lineTo(74 + i * 36, 146); c.moveTo(74 + i * 36, 172); c.lineTo(74 + i * 36, 196); } c.stroke(); },
    maize: () => { c.ellipse(128, 116, 30, 66, 0, 0, TAU); c.stroke(); c.beginPath(); for (let i = 0; i < 4; i++) { c.moveTo(108, 78 + i * 26); c.lineTo(148, 78 + i * 26); } c.moveTo(128, 200); c.quadraticCurveTo(70, 190, 62, 126); c.moveTo(128, 200); c.quadraticCurveTo(186, 190, 194, 126); c.stroke(); },
    serpent: () => { c.moveTo(62, 192); c.bezierCurveTo(200, 206, 200, 134, 128, 130); c.bezierCurveTo(56, 126, 60, 54, 150, 62); c.lineTo(192, 78); c.lineTo(158, 94); c.stroke(); },
    jaguar: () => { c.arc(128, 136, 62, 0, TAU); c.moveTo(74, 100); c.lineTo(70, 58); c.lineTo(106, 78); c.moveTo(182, 100); c.lineTo(186, 58); c.lineTo(150, 78); c.moveTo(104, 164); c.lineTo(152, 164); c.moveTo(112, 164); c.lineTo(112, 180); c.moveTo(144, 164); c.lineTo(144, 180); c.stroke(); c.beginPath(); c.arc(104, 124, 7, 0, TAU); c.arc(152, 124, 7, 0, TAU); c.fill(); },
  }[name]);
}

/** A gilded sun with a face of dark stone, on the front of whatever faces `e`. */
function sunDisc(k, x, y, z, e, R) {
  const ring = (slot, r0, r1, d, n, tint) => { for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, P = (r, t) => [x + Math.cos(t) * r, y + Math.sin(t) * r, z + e * d]; k.poly(slot, [P(r0, a), P(r0, b), P(r1, b), P(r1, a)], [0, 0, e], tint); } };
  ring('gilt', R * 0.62, R * 0.8, 0.03, 24); ring('coral', 0.001, R * 0.62, 0.015, 24, [0.12, 0.11, 0.1]); ring('gilt', R * 0.2, R * 0.36, 0.025, 16);
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, w = 0.13; k.poly('gilt', [[x + Math.cos(a - w) * R * 0.84, y + Math.sin(a - w) * R * 0.84, z + e * 0.03], [x + Math.cos(a + w) * R * 0.84, y + Math.sin(a + w) * R * 0.84, z + e * 0.03], [x + Math.cos(a) * R * 1.18, y + Math.sin(a) * R * 1.18, z + e * 0.03]], [0, 0, e]); }
}

export function buildRuinScene(scene, city, { quality = 'high', relicTaken = false } = {}) {
  const r = new RNG(city.id, 'ruin'), S = STONE[city.culture] || STONE.Maya, inca = city.culture === 'Inca';
  const PZ = -30, B = 36, walls = [], solid = (x, z, w, d) => walls.push({ x, z, w, d });
  solid(0, PZ, B, B); solid(0, -6, 3, 1.6); for (const e of [-1, 1]) solid(e * 11, 4.6, 17, 2.2);
  const traps = planRuin(city); for (const w of traps.walls) solid(w.x, w.z, w.w, w.d);
  const columns = []; for (let i = 0; i < 5; i++) for (const e of [-1, 1]) { const c = { x: e * 7.4, z: [14, 18.4, 26.8, 31.7, 38.4][i], h: r.next() < 0.4 ? r.float(0.9, 2.6) : 5.2 }; columns.push(c); solid(c.x, c.z, 1.3, 1.3); }
  const stelae = GLYPHS.map((g, i) => { const e = i % 2 ? 1 : -1, s = { g, x: e * 12.4, z: [11, 20.8, 29][i >> 1], yaw: -e * Math.PI / 2 }; solid(s.x, s.z, 1.2, 2.2); return s; });
  const trees = []; for (let i = 0; i < 400 && trees.length < 46; i++) { const a = r.float(0, TAU), d = r.float(16, 60), x = Math.cos(a) * d, z = Math.sin(a) * d; if (z > 47 || (Math.abs(x) < 15 && z > -12) || walls.some((o) => Math.abs(x - o.x) < o.w / 2 + 3 && Math.abs(z - o.z) < o.d / 2 + 3) || trees.some((q) => Math.hypot(q.x - x, q.z - z) < 4.6)) continue; trees.push({ x, z, bed: false }); }
  const rocks = []; for (let i = 0; i < 26; i++) { const a = r.float(0, TAU), d = r.float(17, 52); const x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.abs(x) > 14 && z < 46) rocks.push({ x, z, s: r.float(0.4, 1.5), yaw: r.float(0, 6), kind: r.int(0, 5) }); }
  const route = planAscent(city), origin = new Vector3(FAR, 0, 3400), isle = wildIsland(scene, `city_${city.id}`, origin, { plateau: 62, rocks, buildings: walls, plan: { trees, squares: [{ x: 0, z: -5, w: 20, d: 14 }], streets: [{ x0: 0, z0: 48, x1: 0, z1: 6, w: 7 }], dirt: false }, extra: (_, h) => ledgeGreen(route, new RNG(city.id, 'ledges'), h(0, 0) - 0.3, PZ) });
  const { root, heightAt } = isle, Y = heightAt(0, 0), k = new Kit(), tone = () => mul(S, r.float(0.72, 1.06)), mossy = () => mul([S[0] * 0.62, S[1] * 0.78, S[2] * 0.5], r.float(0.75, 1.1));
  // Terraced pyramid, each course battered and faced with separate blocks.
  k.place(0, Y - 0.3, PZ); const tiers = 7, th = 2.5;
  for (let i = 0; i < tiers; i++) {
    const s0 = B / 2 - i * 2.05, s1 = s0 - 0.55, y0 = i * th, y1 = y0 + th, n = Math.max(6, Math.round(s0 * 1.1));
    for (let q = 0; q < 4; q++) { k.place(0, Y - 0.3, PZ, q); for (let c = 0; c < n; c++) for (let h = 0; h < 2; h++) {
      const u0 = -1 + 2 * c / n, u1 = u0 + 2 / n - 0.004, a = h / 2, b = a + 0.49, A = s0 + (s1 - s0) * a, C = s0 + (s1 - s0) * b, j = r.float(-0.09, 0.05), t = r.next() < 0.2 + i * 0.03 ? mossy() : tone();
      k.poly(r.next() < 0.04 ? 'rubble' : 'ashlar', [[u0 * A, y0 + a * th, A + j], [u1 * A, y0 + a * th, A + j], [u1 * C, y0 + b * th, C + j], [u0 * C, y0 + b * th, C + j]], [0, 0.2, 1], t);
    } k.poly('rubble', [[-s1, y1, s1], [s1, y1, s1], [s1 - 1.7, y1 + 0.02, s1 - 1.7], [-s1 + 1.7, y1 + 0.02, s1 - 1.7]], [0, 1, 0], mossy()); }
  }
  k.place(0, Y - 0.3, PZ); const top = tiers * th;
  for (let i = 0; i < tiers; i++) { const s0 = B / 2 - i * 2.05 - 0.14, s1 = s0 - 0.55; for (let q = 0; q < 4; q++) { k.place(0, Y - 0.3, PZ, q); k.poly('rubble', [[-s0, i * th, s0], [s0, i * th, s0], [s1, i * th + th, s1], [-s1, i * th + th, s1]], [0, 0.2, 1], mul(S, 0.16)); } } // earth and dark behind the joints
  k.place(0, Y - 0.3, PZ); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) k.box('ashlar', -4.2 + i * 1.7, top - 0.1, -4.2 + j * 1.7, 1.68, 0.2 + (i * 7 + j * 5) % 3 * 0.012, 1.68, r.next() < 0.35 ? mossy() : tone(), 'u');
  carveStair(k, route, r, tone, mossy);
  // Temple on the summit: three doorways and a roof comb.
  const tw = 9.5, td = 5.4, tz = -0.6; for (const [x, w] of [[-4.2, 1.5], [-1.5, 1.3], [1.5, 1.3], [4.2, 1.5]]) k.box('ashlar', x, top + 1.6, tz + td / 2, w, 3.2, 0.9, tone());
  k.box('ashlar', 0, top + 1.6, tz - td / 2, tw, 3.2, 0.9, tone()); for (const e of [-1, 1]) k.box('ashlar', e * tw / 2, top + 1.6, tz, 0.9, 3.2, td, tone());
  k.box('coral', 0, top + 3.7, tz, tw + 1.3, 1, td + 1.5, tone()); k.box('ashlar', 0, top + 4.3, tz, tw + 1.8, 0.25, td + 2, mossy()); k.box('ashlar', 0, top + 0.05, tz, tw, 0.1, td, [0.08, 0.08, 0.07]);
  if (!inca) for (let i = 0; i < 7; i++) k.box('coral', -3.9 + i * 1.3, top + 5.3 + (3 - Math.abs(i - 3)) * 0.3, tz, 0.95, 1.9 + (3 - Math.abs(i - 3)) * 0.6, 0.7, i % 2 ? mossy() : tone());
  // The glyph wall and its gate across the avenue.
  k.place(0, Y, 0); for (const e of [-1, 1]) for (let i = 0; i < 9; i++) { const w = 1.88, H = i > 6 ? r.float(1.4, 3) : r.float(4.1, 4.7), x = e * (3.4 + i * w); for (let y = 0; y < H; y += 0.75) k.box(r.next() < 0.2 ? 'rubble' : 'ashlar', x, y + 0.37, 4.6 + r.float(-0.05, 0.05), w - 0.02, 0.74, 1.7, r.next() < 0.3 ? mossy() : tone(), 'u'); }
  for (const e of [-1, 1]) k.box('ashlar', e * 2.15, 2.4, 4.6, 1, 4.8, 2.3, tone(), 'u'); k.box('ashlar', 0, 5.15, 4.6, 6.2, 0.8, 2.4, tone()); k.box('coral', 0, 5.85, 4.6, 5, 0.6, 1.9, mossy());
  for (const c of columns) { k.box('ashlar', c.x, 0.2, c.z, 1.7, 0.4, 1.7, mossy()); for (let y = 0.4; y < c.h; y += 0.8) k.cyl('ashlar', c.x + r.float(-0.05, 0.05), y, c.z, 0.56, 0.55, 0.78, 12, tone()); if (c.h > 5) k.box('coral', c.x, c.h + 0.5, c.z, 1.6, 0.45, 1.6, tone()); else for (let i = 0; i < 2; i++) { const x = c.x + Math.sign(c.x) * (1.6 + i * 0.9); k.beam('ashlar', [x, 0.42, c.z - 0.6 + i], [x + 0.3, 0.42, c.z + 0.3 + i], 0.95, mossy()); } }
  k.box('ashlar', 0, 0.2, -6, 3.8, 0.4, 2.2, mossy()); k.box('coral', 0, 0.75, -6, 2.9, 0.75, 1.5, tone()); k.box('ashlar', 0, 1.2, -6, 3.3, 0.18, 1.9, tone());
  for (const s of stelae) k.box('ashlar', s.x, 0.25, s.z, 1.5, 0.5, 2.6, mossy());
  const fires = [[-4.6, 7.4], [4.6, 7.4], [-3.4, -6], [3.4, -6]]; for (const [x, z] of fires) { k.cyl('ashlar', x, 0, z, 0.34, 0.26, 1, 10, tone()); k.cyl('coral', x, 1, z, 0.3, 0.55, 0.3, 12, tone()); }
  // The three gates: broken courses to either side, and what waits in the gap.
  for (const w of traps.walls) {
    const along = w.w > w.d, L = along ? w.w : w.d, n = Math.round(L / 1.5);
    for (let i = 0; i < n; i++) { const u = -L / 2 + (i + 0.5) * L / n, inner = !along || Math.abs(w.x + u) < 6, H = inner ? 3 : r.float(1.6, 3.2); for (let y = 0; y < H - 0.1; y += 0.75) k.box(r.next() < 0.2 ? 'rubble' : 'ashlar', w.x + (along ? u : r.float(-0.03, 0.03)), y + 0.37, w.z + (along ? r.float(-0.04, 0.04) : u), along ? L / n - 0.02 : w.w, 0.74, along ? w.d : L / n - 0.02, r.next() < 0.35 ? mossy() : tone(), 'u'); }
  }
  for (const e of [-1, 1]) for (let i = 0; i < 4; i++) for (const y of [0.9, 1.35]) k.box('timber', e * (GAP - 0.01), y, 35.4 - i * 1.6, 0.05, 0.16, 0.16, [0.02, 0.02, 0.02]); // the holes the darts come from
  for (const s of traps.stones) { for (const e of [-1, 1]) k.box('ashlar', e * 3.85, 3.4, s.z, 1.25, 6.8, 1.2, tone(), 'u'); k.box('ashlar', 0, 7.1, s.z, 9.4, 0.7, 1.4, mossy()); }
  for (const f of traps.fires) for (let i = 0; i < 6; i++) { k.box('ashlar', -2.6 + i * 1.04, 0.05, f.z, 0.8, 0.16, 0.62, tone(), 'u'); k.box('timber', -2.6 + i * 1.04, 0.135, f.z, 0.5, 0.012, 0.3, [0.015, 0.012, 0.01]); }
  k.build(scene, root, `ruin_${city.id}`);
  const part = (name, x, y, z, draw) => { const n = new TransformNode(name, scene), q = new Kit(); n.parent = root; draw(q); q.build(scene, n, name); n.position.set(x, y, z); return n; };
  const slabs = traps.slabs.map((s, i) => { // a loose slab stands proud, with a clean pale edge and no moss
    const y = Math.max(...[-0.7, 0.7].flatMap((u) => [-0.7, 0.7].map((v) => heightAt(s.x + u, s.z + v)))) + (s.trapped ? 0.07 : 0.015);
    return { y, node: part(`slab${i}`, s.x, y, s.z, (q) => { const t = s.trapped ? mul(S, 1.12) : r.next() < 0.6 ? mossy() : mul(S, r.float(0.6, 0.78)); q.box('ashlar', 0, -0.15, 0, 1.52, 0.3, 1.52, t); if (s.trapped) for (const e of [-1, 1]) { q.box('coral', e * 0.5, 0.004, 0, 0.09, 0.02, 1.1, mul(S, 0.42)); q.box('coral', 0, 0.004, e * 0.5, 1.1, 0.02, 0.09, mul(S, 0.42)); } }) };
  });
  const stones = traps.stones.map((s, i) => part(`stone${i}`, 0, Y + 6.8, s.z, (q) => { q.box('coral', 0, -5.35, 0, 1.7, 1.7, 0.9, mul(S, 0.62)); for (const e of [-1, 1]) { q.beam('cloth', [e * 0.5, 0, 0], [e * 0.6, -4.5, 0], 0.09, [0.4, 0.3, 0.18]); for (const v of [-0.45, 0.45]) q.beam('iron', [e * 0.85, -5.35 + v, 0], [e * 1.12, -5.35 + v, 0], 0.13, [0.35, 0.3, 0.26]); } for (const e of [-1, 1]) sunDisc(q, 0, -5.35, e * 0.46, e, 0.52); }));
  const jets = traps.fires.map((f, i) => part(`jet${i}`, 0, Y + 0.12, f.z, (q) => { for (let j = 0; j < 6; j++) for (let c = 0; c < 3; c++) q.cyl('flame', -2.6 + j * 1.04 + (c - 1) * 0.13, 0, (c % 2) * 0.12 - 0.05, 0.13, 0.015, 1.5 + ((j * 0.618 + c * 0.37) % 1) * 1.1, 7); }));
  const darts = part('darts', 0, Y + 1.1, 0, (q) => { for (let i = 0; i < 9; i++) q.beam('timber', [(i % 3) * 0.7, (i % 2) * 0.45 - 0.2, (i / 9 - 0.5) * 1.5], [(i % 3) * 0.7 + 0.55, (i % 2) * 0.45 - 0.2, (i / 9 - 0.5) * 1.5], 0.035, [1.6, 1.3, 0.9]); }); darts.setEnabled(false); let flight = null;
  const gate = new TransformNode('gate', scene); gate.parent = root; const g = new Kit(); g.box('coral', 0, 2.35, 0, 3.4, 4.7, 0.55, mul(S, 0.72)); for (let i = 0; i < 3; i++) sunDisc(g, 0, 1.2 + i * 1.3, 0.29, 1, 0.42); g.build(scene, gate, 'gate'); gate.position.set(0, Y, 4.6);
  const glyphs = stelae.map((s, i) => {
    const m = MeshBuilder.CreateBox(`glyph${i}`, { width: 1.9, height: 2.9, depth: 0.5 }, scene), tex = new DynamicTexture(`glyphTex_${s.g}`, 256, scene, true), mat = new Mat(`glyphMat_${s.g}`, scene);
    { const c = tex.getContext(); c.translate(256, 256); c.rotate(Math.PI); carveGlyph(c, s.g); } tex.update(); // the face towards the avenue is the box's far one, mapped upside down
    mat.diffuseTexture = tex; mat.roughness = 0.95; m.material = mat; m.parent = root; m.position.set(s.x, Y + 1.9, s.z); m.rotation.y = s.yaw; m.rotation.z = r.float(-0.04, 0.04); m.receiveShadows = true;
    return { mesh: m, glyph: s.g, material: mat };
  });
  const fk = new Kit(); for (const [x, z] of fires) for (let i = 0; i < 5; i++) { const a = i * 1.26; fk.cyl('flame', x + Math.cos(a) * 0.16 * (i > 0), 1.2, z + Math.sin(a) * 0.16 * (i > 0), 0.1, 0.01, i ? 0.4 : 0.75, 6); } const flames = new TransformNode('flames', scene); flames.parent = root; flames.position.y = Y; fk.build(scene, flames, 'flames');
  if (propsReady()) { const f = new PropField(); f.add('chest', 0, Y + 1.29, -6, 0, 1); f.add('pot', 1.1, Y + 1.29, -5.8, 1, 0.8); f.add('bowl', -1.1, Y + 1.29, -5.8, 0, 1); f.build(scene, root, 'altar'); }
  const light = new PointLight('ruinLight', new Vector3(0, Y + 2.6, 1), scene); light.parent = root; light.intensity = 40; light.range = 26; light.diffuse = new Color3(1, 0.55, 0.22);
  const guardian = createCharacter(scene, { kind: 'guardian', name: 'guardian', scale: 1.35, color: '#3a4a3a' }); guardian.root.parent = root; guardian.setPosition(0, Y, 1.6); guardian.setRotation(0); guardian.setBaseState?.('swordIdle');
  const walled = (x, z, pad) => walls.some((o) => Math.abs(x - o.x) < o.w / 2 + pad && Math.abs(z - o.z) < o.d / 2 + pad);
  const wilds = new Wilds(scene, root, { id: `city_${city.id}`, life: 'ruin', heightAt, quality, trees: isle.trees, bushes: isle.bushes, about: { x: 0, z: 26, r: 34 }, clear: [{ x: 0, z: 41, r: 8 }], open: (x, z) => !walled(x, z, 0.5) && (Math.abs(x) > 4.4 || z > 38) });
  /** Whether a body could run straight from one place to the other. */
  const clearRun = (ax, az, bx, bz) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5); for (let i = 0; i <= n; i++) if (walled(ax + (bx - ax) * i / n, az + (bz - az) * i / n, 0.35)) return false; return true; };
  const ascent = new Ascent(city, { relicTaken }), climb = dressAscent(scene, root, { ascent, y: Y - 0.3, z: PZ, stone: S, r });
  let open = 0;
  return {
    ascent, climb, summit: { x: 0, z: PZ, y: Y - 0.3 }, wilds, clearRun, root, origin, glyphs, guardian, light, flora: isle.flora, heightAt, layout: isle.layout, spawn: { x: 0, z: 41 }, stelae,
    points: { entrance: { x: 0, z: 41 }, hall: { x: 0, z: 18 }, door: { x: 0, z: 6.4 }, guardian: { x: 0, z: 4 }, altar: { x: 0, z: -4 } },
    /** Keep a walker out of the masonry, the forest and (until solved) the gate. */
    resolve(p, status) {
      const shut = status === 'exploring' || status === 'puzzle' || status === 'beaten', all = shut ? [...walls, { x: 0, z: 4.6, w: 5, d: 2.2 }] : walls; let { x, z } = p;
      for (const o of all) { const a = o.w / 2 + 0.4, b = o.d / 2 + 0.4, dx = x - o.x, dz = z - o.z; if (Math.abs(dx) < a && Math.abs(dz) < b) { if (a - Math.abs(dx) < b - Math.abs(dz)) x = o.x + Math.sign(dx || 1) * a; else z = o.z + Math.sign(dz || 1) * b; } }
      x = Math.max(-FLANK, Math.min(FLANK, x)); const d = Math.hypot(x, z); return d > 46 ? { x: x * 46 / d, z: z * 46 / d } : { x, z };
    },
    /** Set every moving stone, slab and flame to where the traps say it is. */
    showTraps(dt, m, blow) {
      slabs.forEach((s, i) => { const to = s.y - (m.down.has(i) && traps.slabs[i].trapped ? 0.1 : 0); s.node.position.y += (to - s.node.position.y) * Math.min(1, dt * 18); });
      stones.forEach((n, i) => { if (!m.asleep) n.rotation.z = Math.asin(m.swing(traps.stones[i]) / 5.35); else n.rotation.z *= Math.exp(-dt); });
      jets.forEach((n, i) => { const f = m.fire(traps.fires[i]), k = f === 2 ? 0.17 : f * 0.13; if (f === 2) for (let j = 0; j < 6; j++) blow(new Vector3(origin.x - 2.6 + j * 1.04, Y + 0.25, origin.z + traps.fires[i].z), dt); n.setEnabled(k > 0.005); n.scaling.set(1, Math.max(0.01, n.scaling.y + (k - n.scaling.y) * Math.min(1, dt * 14)), 1); });
      if (flight) { flight.t += dt; darts.position.x = flight.side * (3.2 - flight.t * 30); if (flight.t > 0.24) { flight = null; darts.setEnabled(false); } }
    },
    loose(z, side) { flight = { t: 0, side }; darts.setEnabled(true); darts.position.set(side * 3.2, Y + 1.1, z); darts.rotation.y = side > 0 ? Math.PI : 0; },
    /** A pressed glyph glows until the door opens or the order is broken. */
    lightGlyphs(cut) { for (const q of glyphs) q.material.emissiveColor = cut.includes(q.glyph) ? new Color3(0.13, 0.065, 0.012) : Color3.Black(); },
    update(dt, time, status) {
      const want = status === 'exploring' || status === 'puzzle' || status === 'beaten' ? 0 : 1; open += Math.sign(want - open) * Math.min(Math.abs(want - open), dt * 0.4); gate.position.y = Y - open * 4.75;
      climb.update(dt, time); light.position.set(0, ascent.h > TOP / 2 ? Y + TOP + 2.2 : Y + 2.6, ascent.h > TOP / 2 ? PZ + 3.9 : 1);
      guardian.root.setEnabled(status !== 'cleared' && (open > 0.02)); flames.scaling.y = 1 + Math.sin(time * 11) * 0.07 + Math.sin(time * 17) * 0.05; light.intensity = 40 * (1 + Math.sin(time * 9) * 0.06); guardian.update(dt, 0);
    },
    dispose() { wilds.dispose(); guardian.dispose?.(); light.dispose(); for (const q of glyphs) { q.material.diffuseTexture?.dispose(); q.material.dispose(); } root.dispose(false, false); },
  };
}

// ---- Treasure beaches ----
const BONE = [1.05, 0.98, 0.84];
/** The things a chart steers by, each built about its own foot. Ground heights come from `at`, relative to it. */
const LANDMARK = {
  cannon(k) { k.cyl('iron', 0, -0.4, 0, 0.36, 0.27, 2.3, 14, [0.5, 0.5, 0.52]); for (const [y, r] of [[0.5, 0.36], [1.15, 0.34], [1.72, 0.33], [1.86, 0.36]]) k.cyl('iron', 0, y, 0, r, r, 0.09, 14, [0.42, 0.42, 0.44]); k.cyl('iron', 0, 1.9, 0, 0.15, 0.15, 0.012, 12, [0.02, 0.02, 0.02]); k.beam('iron', [-0.55, 0.8, 0], [0.55, 0.8, 0], 0.15, [0.45, 0.45, 0.47]); },
  whale(k, at, r) {
    const n = 11, z0 = -5.5, spine = (i) => { const z = z0 + i * 1.05; return [Math.sin(i * 0.35) * 0.35, at(0, z) + 0.35, z]; };
    for (let i = 0; i < n + 4; i++) { const [x, y, z] = spine(i), w = i > n ? 0.2 : 0.3; k.box('plaster', x, y, z, w * 1.5, w, 0.5, BONE); k.box('plaster', x, y + 0.24, z, 0.09, 0.42, 0.24, BONE); }
    for (let i = 1; i < n; i++) for (const e of [-1, 1]) { // ribs, the middle ones tallest, a few broken off
      const [x, y, z] = spine(i), h = 1.5 + Math.sin(i / n * Math.PI) * 2.1, stop = r.next() < 0.22 ? r.int(3, 5) : 8; let was = [x + e * 0.2, y, z];
      for (let s = 1; s <= stop; s++) { const t = s / 8, p = [x + e * (0.2 + Math.sin(t * 2.5) * h * 0.52), y + h * (1 - Math.cos(t * 2.2)) * 0.62, z + t * 0.35]; k.beam('plaster', was, p, 0.17 - t * 0.09, BONE); was = p; }
    }
    const y = at(0, z0 - 2) + 0.1; k.box('plaster', 0, y + 0.5, z0 - 1, 1.5, 0.9, 1.3, BONE); for (const e of [-1, 1]) { let was = [e * 0.65, y + 0.3, z0 - 1.4]; for (let s = 1; s <= 6; s++) { const t = s / 6, p = [e * (0.65 + Math.sin(t * Math.PI) * 0.75) * (1 - t * 0.35), y + 0.3 - t * 0.15, z0 - 1.4 - t * 4]; k.beam('plaster', was, p, 0.3 - t * 0.14, BONE); was = p; } k.beam('plaster', [e * 0.3, y + 0.75, z0 - 1.4], [e * 0.08, y + 0.25, z0 - 5], 0.24, BONE); }
  },
  posts(k, at, r) {
    for (let i = 0; i < 3; i++) for (const e of [-1, 1]) { const x = e * 1.7, z = (i - 1) * 3.2, y = at(x, z), h = 2.6 + r.float(-0.5, 0.6); k.beam('timber', [x, y - 0.5, z], [x + r.float(-0.22, 0.22), y + h, z + r.float(-0.2, 0.2)], 0.36, [1.9, 1.65, 1.35]); k.cyl('cloth', x, y + 0.9, z, 0.27, 0.27, 0.34, 10, [0.62, 0.5, 0.33]); }
    const y = at(0, -3.2); k.beam('timber', [-2.1, y + 2.1, -3.2], [2.1, y + 2.2, -3.2], 0.26, [2, 1.75, 1.4]);
  },
};

/** A beach with a chest somewhere under it. The chart's landmarks stand where it says; nothing marks the place. */
export function buildDigSite(scene, treasure, { quality = 'high' } = {}) {
  const id = `dig_${treasure.id}`, terra = wildTerrain(id, 30), hunt = planHunt(treasure, (x, z) => coastDistance(terra, x, z), (x, z) => rawHeight(terra, x, z));
  const r = new RNG(treasure.id, 'dig'), { spot: { x: SX, z: SZ }, landing } = hunt, trees = [], rocks = [], blocks = [], near = (p, q, d) => Math.hypot(p.x - q.x, p.z - q.z) < d, seen = [hunt.spot, landing, ...hunt.marks];
  for (let i = 0; i < 26; i++) { const p = { x: SX + r.float(-40, 40), z: SZ + r.float(-28, 26) }; if (!seen.some((q) => near(p, q, 8))) rocks.push({ ...p, s: r.float(0.3, 1.4), yaw: r.float(0, 6), kind: r.int(0, 5) }); }
  for (const m of hunt.marks) {
    if (m.kind === 'dog') { const a = r.float(0, 6.28), at = (d, side, s, kind) => rocks.push({ x: m.x + Math.sin(a) * d + Math.cos(a) * side, z: m.z + Math.cos(a) * d - Math.sin(a) * side, s, yaw: a, kind }); at(0, 0, 2.3, 1); at(-1.7, 0.4, 1.9, 1); at(2.7, 0, 1.15, 0); at(3.4, 1, 0.6, 2); at(3.4, -1, 0.6, 2); }
    if (m.kind === 'reef') for (let i = 0; i < 13; i++) { const u = (i - 6) * 1.9; rocks.push({ x: m.x + u, z: m.z + Math.sin(i * 1.7) * 1.6, s: 1.5 + (i * 0.618 % 1) * 1.1, yaw: i * 2.1, kind: i }); }
  }
  for (const q of rocks) if (q.s > 0.5) blocks.push({ x: q.x, z: q.z, r: q.s * 0.85 }); for (const m of hunt.marks) if (m.kind === 'cannon') blocks.push({ x: m.x, z: m.z, r: 0.5 });
  const wood = WOOD, palm = hunt.marks.find((m) => m.kind === 'palm');
  const base = new Vector3(FAR, 0, 4600), isle = wildIsland(scene, id, base, { plateau: 30, rocks, buildings: [{ x: SX, z: SZ, w: 5, d: 5 }], plan: { trees },
    keep: (p) => { // open enough to take a sight through, and clear of the camera over the pit
      if (seen.some((q) => near(p, q, q.kind ? 8 : 4)) || (palm && /palm/.test(p.sp) && near(p, palm, 17))) return false;
      const tall = wood.test(p.sp); if (tall && ((p.x > SX - 5 && p.x < SX + 13 && p.z > SZ - 18 && p.z < SZ + 3) || (near(p, hunt.spot, 46) && Math.abs(p.x * 7.3 + p.z * 3.1) % 1 < 0.6))) return false;
      if (tall && near(p, hunt.spot, 60)) blocks.push({ x: p.x, z: p.z, r: 0.45 }); return true;
    },
    extra: (have, h) => (palm ? [0, 1, 2].map((i) => { const a = 0.6 + (SX % 1), x = palm.x + Math.cos(a) * i * 4.2, z = palm.z + Math.sin(a) * i * 4.2; blocks.push({ x, z, r: 0.4 }); return { ...(have.find((p) => p.sp === 'palm0') || { c: [1, 1, 1] }), sp: 'palm0', x, y: h(x, z) - 0.2, z, s: i ? 0.95 : 1.35, yaw: i * 2 + 1 }; }) : []) });
  const { root, heightAt } = isle, Y = heightAt(SX, SZ), origin = base.add(new Vector3(SX, Y, SZ)), spot = new TransformNode('digSpot', scene); spot.parent = root; spot.position.set(SX, Y, SZ);
  for (const m of hunt.marks) if (LANDMARK[m.kind]) { const n = new TransformNode(`mark_${m.kind}`, scene), k = new Kit(), y = heightAt(m.x, m.z); n.parent = root; n.position.set(m.x, y, m.z); LANDMARK[m.kind](k, (x, z) => heightAt(m.x + x, m.z + z) - y, r); k.build(scene, n, `mark_${m.kind}`); }
  // A pit whose rim of spoil grows as the captain digs.
  const mound = new TransformNode('mound', scene); mound.parent = spot; const pit = new Kit(), N = 22, ring = [[0, 0.05], [0.75, 0.07], [1.15, 0.42], [1.55, 0.5], [2.3, 0.02], [2.7, -0.15]], sand = [[0.13, 0.08, 0.045], [0.2, 0.125, 0.07], [0.4, 0.26, 0.15], [0.52, 0.35, 0.205], [0.55, 0.385, 0.235]], bump = Array.from({ length: N }, () => r.float(0.75, 1.3));
  for (let i = 0; i < N; i++) for (let j = 0; j < 5; j++) { const P = (n, q) => { const a = n / N * TAU, w = q > 1 && q < 4 ? bump[n % N] : 1; return [Math.cos(a) * ring[q][0] * (q > 2 ? 0.94 + w * 0.06 : 1), ring[q][1] * w, Math.sin(a) * ring[q][0]]; }; const m = (i + 0.5) / N * TAU, inn = j < 2 ? -1 : 1, w = 0.86 + (i * 0.618 % 1) * 0.24; pit.poly('plaster', [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], [Math.cos(m) * 0.5 * inn, 1, Math.sin(m) * 0.5 * inn], mul(sand[j], w)); }
  pit.build(scene, mound, 'pit'); mound.scaling.setAll(0.01);
  const hoard = new TransformNode('hoard', scene); hoard.parent = spot; hoard.setEnabled(false);
  if (propsReady()) { new PropField().add('chest', 0, 0, 0, 0.5, 1).build(scene, hoard, 'hoard'); const f = new PropField(), camp = { x: landing.x + (SX - landing.x) * 0.1 - 3.4, z: landing.z + (SZ - landing.z) * 0.1 + 2.4 }, at = (n, x, z, yaw, k = 1) => f.add(n, camp.x + x, heightAt(camp.x + x, camp.z + z) - 0.03, camp.z + z, yaw, k);
    at('barrel', 3.4, -2.6, 1); at('lantern', 2.5, -2.2, 0.4); at('crate', 4.4, -2.1, 0.3); at('basket', 3.6, -1.5, 1); at('bucket', -2.6, -1.4, 0.7); at('bottles', 4.1, -3.2, 2); f.build(scene, root, 'camp'); }
  { const L = Math.hypot(landing.x - SX, landing.z - SZ), ux = (landing.x - SX) / L, uz = (landing.z - SZ) / L; // the longboat that brought them, run up above the tide
    const boat = new TransformNode('longboat', scene), bx = landing.x + ux * 1.2 + uz * 4.4, bz = landing.z + uz * 1.2 - ux * 4.4, b = new Kit(); boat.parent = root; boat.position.set(bx, Math.min(heightAt(bx, bz), (heightAt(bx + 0.9, bz + 2.6) + heightAt(bx - 0.9, bz - 2.6)) / 2) - 0.2, bz); boat.scaling.setAll(1.75);
    dugout(b, 3.4); for (const z of [-0.8, 0, 0.8]) b.box('planks', 0, 0.42, z, 0.72, 0.03, 0.16, [0.9, 0.75, 0.55]); for (const e of [-1, 1]) { b.beam('timber', [e * 0.16, 0.47, -1.2], [e * 0.2, 0.47, 1.25], 0.028, [1.1, 0.92, 0.68]); b.box('timber', e * 0.21, 0.47, 1.4, 0.09, 0.015, 0.34, [1.1, 0.92, 0.68]); }
    b.build(scene, boat, 'longboat'); for (const e of [-2, 0, 2]) blocks.push({ x: bx + e * 0.34, z: bz + e * 0.94, r: 1 }); boat.rotation.set(Math.atan2(heightAt(bx, bz - 2) - heightAt(bx, bz + 2), 4), 0.35, 0.09);
  }
  const wilds = new Wilds(scene, root, { id, life: country(treasure.lat, treasure.lon), heightAt, quality, trees: isle.trees, bushes: isle.bushes, about: { x: SX, z: SZ, r: 46 }, clear: [{ ...landing, r: 15 }, { ...hunt.spot, r: 9 }], open: (x, z) => !blocks.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 0.45) });
  let shown = 0;
  return {
    root, origin, base, hunt, mound, wilds,
    /** Leave a small spoil heap where somebody dug for nothing. */
    scar(x, z) { const m = mound.clone('scar', root); m.position.set(x, heightAt(x, z), z); m.scaling.set(0.42, 0.45, 0.42); m.setEnabled(true); },
    resolve(p) {
      let { x, z } = p; for (const o of blocks) { const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), R = o.r + 0.35; if (d < R) { x = o.x + dx / (d || 1) * R; z = o.z + dz / (d || 1) * R; } }
      const d = Math.hypot(x - SX, z - SZ); if (d > 56) { x = SX + (x - SX) * 56 / d; z = SZ + (z - SZ) * 56 / d; }
      return heightAt(x, z) < 0.15 ? { ...this._dry } : (this._dry = { x, z });
    },
    _dry: { ...landing }, chest: hoard, flora: isle.flora, layout: isle.layout, heightAt,
    /** Where the digger stands, in world space, and which way they face. */
    stand: { x: origin.x + 1.7, y: base.y + heightAt(SX + 1.7, SZ - 0.6), z: origin.z - 0.6, yaw: Math.atan2(-1.7, 0.6) },
    camera: { alpha: -Math.PI / 2, beta: 1.3, radius: 9, target: origin.add(new Vector3(0, 0.9, 0)) },
    update(dt, progress = 0) {
      shown += (Math.min(1, progress) - shown) * Math.min(1, dt * 5); const s = 0.01 + 0.99 * Math.sqrt(shown); mound.scaling.set(s, Math.max(0.01, shown), s);
      hoard.setEnabled(shown > 0.55); hoard.position.y = -0.55 + Math.max(0, shown - 0.55) * 1.4;
    },
    dispose() { wilds.dispose(); root.dispose(false, false); },
  };
}
export const wildReady = () => terrainReady();
