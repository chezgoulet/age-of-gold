// Interiors and wild places away from the ports: the governor's ballroom, the
// lost cities and the treasure beaches. Lost cities and beaches are real
// islands made by the same terrain, forest and rock systems as the towns.
import { Vector3, Mesh, VertexData, TransformNode, PBRMaterial, PointLight, Color3, DynamicTexture, MeshBuilder, StandardMaterial, Texture } from '@babylonjs/core';
import { RNG } from '../core/rng.js';
import { Kit, surfaceMaterial } from './architecture.js';
import { Mat } from './materials.js';
import { createCharacter } from './character.js';
import { Crowd, peopleReady, daughterLook } from './people.js';
import { PropField, propsReady } from './dressing.js';
import { dugout } from './commons.js';
import { buildFoliage, plantIsland } from './foliage.js';
import { rocksReady, scatterRocks } from './rocks.js';
import { buildTerrain, gridHeight, paintTownMask, terrainParams, terrainReady, coastDistance, rawHeight } from './terrain.js';
import { gallery, canvasUrl } from './gallery.js';
import { planHunt } from '../sim/hunt.js';
import { danceAt, DANCES, LEAD_IN } from '../sim/dance.js';
import { planRuin, standGlyphs, FLANK, GAP } from '../sim/ruins.js';
import { planAscent, Ascent, shapeOf } from '../sim/ascent.js';
import { dressAscent, ledgeGreen } from './ascent.js';
import { Mason } from './masonry.js';
import { lookOf, layCity, groundsOf, clearOf, sink, stepsAt, hearthsOf, rooted, glyphTextures } from './cities.js';
import { Wilds } from './wilds.js';
import { country } from '../sim/wilds.js';

const TAU = Math.PI * 2, lin = (hex) => { const c = Color3.FromHexString(hex).toLinearSpace(); return [c.r, c.g, c.b]; };
const mul = (c, k) => c.map((v) => v * k);
// Off the western edge of the chart, where no ship can sail.
const FAR = -4000;

export const wildTerrain = (id, plateau) => ({ ...terrainParams({ id, size: 1, lat: 17, lon: -85 }), plateau });
const WOOD = /palm|tree|banana|pine|divi|mangrove|cotton|cedar|mahog/;
/** An uninhabited island. `plan` and `buildings` keep the forest off clearings. */
function wildIsland(scene, id, origin, { plateau, plan, buildings = [], rocks = [], density = 1, keep = () => true, extra = () => [], clear = [], dig = null }) {
  const root = new TransformNode(`wild_${id}`, scene); root.position.copyFrom(origin);
  const terra = wildTerrain(id, plateau);
  const layout = { portId: id, terra, islandRadius: terra.islandRadius, plateau, buildings, rocks, clear, seaStacks: [], paths: [], plan: { squares: [], streets: [], trees: [], dirt: true, ...plan } };
  const mask = paintTownMask(scene, layout), terrain = buildTerrain(scene, layout, { mask }); terrain.parent = root; dig?.(layout.grid, terrain);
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
  const daughterChar = place(createCharacter(scene, { ...daughterLook(daughter?.id || port.daughterId), minimalGear: false }), 0, 0, -1, 0, 'idle');
  const playerChar = place(createCharacter(scene, { kind: 'captain', name: 'dancePlayer', walk: 'Cap_walkProud', minimalGear: true }), 0, 0, 1, Math.PI, 'idle');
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
  let t = 0, slip = 0, spun = 0; const hand = new Vector3(); const glance = { you: new Vector3(), she: new Vector3() }, wrist = new Vector3();
  /** The wrist stops a palm's length short of where the hands meet. */
  const palm = (w, yaw, s) => { const e = s === 'r' ? 0.18 : -0.18; wrist.set(origin.x + w.x + Math.cos(yaw) * e, origin.y + 1.4, origin.z + w.z - Math.sin(yaw) * e).subtractInPlace(hand).normalize(); return wrist.scaleInPlace(0.085).addInPlace(hand); };
  return {
    root, origin, floor: meshes[0], daughterChar, playerChar, musicians, guests, throng, interior: true, couple: new Vector3(),
    camera: { alpha: -Math.PI / 2, beta: 1.18, radius: 9.5, target: origin.add(new Vector3(0, 1.6, 0)) },
    /** A step missed: the captain is a moment behind until he finds it again. */
    stumble() { slip = 1; },
    /** Everybody down both sides of the floor, her father behind the two of them. */
    gather() {
      let row = 0; const father = guests.find((g) => g.pair == null); for (const g of guests) { const e = row % 2 ? 1 : -1, n = row >> 1; if (g === father) { place(g.c, 0, 0, 1.75, Math.PI, 'idle'); continue; } row++; const x = e * (1.75 + (n % 2) * 0.75), z = 0.1 + n * 0.62; place(g.c, x, 0, z, Math.atan2(-x, 0.2 - z), 'idle'); g.turns = row % 3 ? 0 : 1.5 + (row * 0.37) % 1.4; }
      for (const m of marks) m.setEnabled(false); place(playerChar, -0.36, 0, 0.35, 2.55, 'idle'); place(daughterChar, 0.36, 0, 0.35, -2.55, 'idle'); this.gathered = 0;
    },
    update(dt, dance, quarrel = false) {
      if (dance?.wedding) {
        if (this.gathered == null) this.gather(); t += dt; const was = this.gathered; this.gathered += dt;
        for (const g of guests) { if (g.turns && was < g.turns && this.gathered >= g.turns) g.c.setBaseState?.('talk'); // here and there somebody has a remark to make
          g.c.update(dt, 0, 0); } for (const m of musicians) m.update(dt, 0, 0);
        hand.set(0, 1.02, 0.12).addInPlace(origin); playerChar.reach?.('l', hand); daughterChar.reach?.('r', hand); playerChar.update(dt, 0, 0); daughterChar.update(dt, 0, 0); throng?.render(scene.activeCamera, 60); return;
      }
      t += dt; slip = Math.max(0, slip - dt * 1.4); const on = dance?.phase === 'dancing';
      const q = on ? dance.dance : DANCES[0], clock = on ? dance.time : LEAD_IN + (t % 24), F = danceAt(q, clock, { mirror: dance?.mirror || 1 });
      for (const g of guests) {
        if (g.pair != null) { // the other couples dance the same figure, each about its own spot
          const [cx, cz] = PAIRS[g.pair], P = g.e ? F.her : F.me, O = g.e ? F.me : F.her, k = 0.82;
          if (dance?.asked) tread(g.w, g.w.x, g.w.z, 0, 0, dt); // they have stopped to listen
          else if (quarrel) { const e = g.e ? 1 : -1; if (!g.stood) { g.stood = true; g.w.x = cx + e * 0.6; g.w.z = cz; } tread(g.w, g.w.x, g.w.z, 0, 0, dt); } else tread(g.w, cx + P.x * k, cz + P.z * k, cx + O.x * k, cz + O.z * k, dt);
        }
        g.c.update(dt, 0, 0);
      }
      for (const m of musicians) m.update(dt, 0, 0);
      playerChar.root.setEnabled(!quarrel);
      if (quarrel) { tread(she, 0.4, 3.1, 0, 0, dt); say(she, 'idle'); daughterChar.reach?.('l', null); daughterChar.reach?.('r', null); } else {
        const late = on && slip > 0 ? danceAt(q, clock - 0.32 * slip, { mirror: dance.mirror }) : F, me = on ? late.me : { x: -0.62, z: 0 }, her = on ? F.her : { x: 0.62, z: 0 }, turn = on && dance.holding;
        if (turn) spun = Math.min(1, (dance.time - turn.time) / turn.hold); else if (spun > 0) spun = spun > 0.5 ? Math.min(1, spun + dt * 2.5) : Math.max(0, spun - dt * 2.5); if (!turn && spun >= 1) spun = 0;
        const ease = spun * spun * (3 - 2 * spun);
        playerChar.watch = glance.you.set(origin.x + her.x, origin.y + 1.5, origin.z + her.z); daughterChar.watch = glance.she.set(origin.x + me.x, origin.y + 1.62, origin.z + me.z); // eyes on one another, whichever way the figure takes them
        tread(you, me.x, me.z, her.x, her.z, dt); tread(she, her.x, her.z, me.x, me.z, dt, ease * TAU);
        if (!on) { say(you, dance?.phase === 'dialogue' ? 'idle' : 'talk'); say(she, dance?.phase === 'dialogue' ? 'talk' : 'idle'); }
        // Hands joined between them, and lifted over her head for a turn.
        const join = on && (F.hands || spun > 0) && Math.hypot(me.x - her.x, me.z - her.z) < 1.75; hand.set((me.x + her.x) / 2, 1.3, (me.z + her.z) / 2); if (spun > 0) { hand.set(me.x * 0.3 + her.x * 0.7, 1.3 + Math.sin(Math.min(1, spun * 1.2) * Math.PI) * 0.62, me.z * 0.3 + her.z * 0.7); } hand.addInPlace(origin);
        for (const [w, o] of [[you, her], [she, me]]) { const yaw = w.yaw + (w === she ? ease * TAU : 0), side = (o.x - w.x) * Math.cos(yaw) - (o.z - w.z) * Math.sin(yaw) >= 0 ? 'r' : 'l'; if (!w.side || spun === 0 && Math.abs((o.x - w.x) * Math.cos(yaw) - (o.z - w.z) * Math.sin(yaw)) > 0.5) w.side = side; for (const s of ['l', 'r']) w.c.reach?.(s, join && s === w.side ? palm(w, yaw, s) : null); }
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
const GLYPHS = ['jaguar', 'serpent', 'sun', 'moon', 'rain', 'maize'];

// Each glyph is drawn as itself, so the carvings can be told apart in play.
function carveGlyph(c, name) {
  const cut = (draw) => { c.save(); c.strokeStyle = c.fillStyle = '#000'; c.lineWidth = 12; c.lineCap = c.lineJoin = 'round'; c.beginPath(); draw(); c.restore(); };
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

export function buildRuinScene(scene, city, { door = null, quality = 'high', relicTaken = false } = {}) {
  const r = new RNG(city.id, 'ruin'), look = lookOf(city), S = [1, 1, 1], mason = () => new Mason(look, r), route = planAscent(city), shape = shapeOf(city);
  const PZ = -10.5 - shape.foot, B = shape.out * 2 + 1.1, walls = groundsOf(city), solid = (x, z, w, d, h) => walls.push({ x, z, w, d, h });
  solid(0, PZ, B, B); solid(0, -6, 3, 1.6, 1.3); for (const e of [-1, 1]) solid(e * 11, 4.6, 17, 2.2, 4.4);
  const traps = planRuin(city); for (const w of traps.walls) solid(w.x, w.z, w.w, w.d, 3);
  const columns = []; for (let i = 0; i < 5; i++) for (const e of [-1, 1]) { const c = { x: e * 7.4, z: [14, 18.4, 26.8, 31.7, 36.9][i], h: r.next() < 0.4 ? r.float(0.9, 2.6) : 5.2 }; columns.push(c); solid(c.x, c.z, 1.3, 1.3); }
  const stelae = standGlyphs(GLYPHS, door || GLYPHS.slice(0, 3), city.id); for (const q of stelae) solid(q.x, q.z, 1.2, 2.2);
  const trees = []; for (let i = 0; i < 400 && trees.length < 46; i++) { const a = r.float(0, TAU), d = r.float(16, 60), x = Math.cos(a) * d, z = Math.sin(a) * d; if (z > 47 || (Math.abs(x) < 15 && z > -12) || (Math.abs(x) < 39 && z > -11 && z < 7.5) || walls.some((o) => Math.abs(x - o.x) < o.w / 2 + 3 && Math.abs(z - o.z) < o.d / 2 + 3) || trees.some((q) => Math.hypot(q.x - x, q.z - z) < 4.6)) continue; trees.push({ x, z, bed: false }); }
  const rocks = []; for (let i = 0; i < 26; i++) { const a = r.float(0, TAU), d = r.float(17, 52); const x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.abs(x) > 14 && z < 46 && !(z > -11 && z < 7) && !walls.some((o) => Math.abs(x - o.x) < o.w / 2 + 1.5 && Math.abs(z - o.z) < o.d / 2 + 1.5)) rocks.push({ x, z, s: r.float(0.4, 1.5), yaw: r.float(0, 6), kind: r.int(0, 5) }); }
  const origin = new Vector3(FAR, 0, 3400), isle = wildIsland(scene, `city_${city.id}`, origin, { plateau: 62, rocks, buildings: walls, clear: clearOf(city), dig: (grid, mesh) => sink(city, grid, mesh), plan: { trees, squares: [{ x: 0, z: -5, w: 20, d: 14 }, ...[-1, 1].map((e) => ({ x: e * 26, z: -3, w: 21, d: 9 }))], streets: [{ x0: 0, z0: 48, x1: 0, z1: 6, w: 7 }], dirt: true }, extra: (_, h) => [...ledgeGreen(shape, route, new RNG(city.id, 'ledges'), h(0, 0) - 0.3, PZ, look.green), ...rooted(city, shape, h(0, 0), PZ)] });
  const { root } = isle, Y = isle.heightAt(0, 0), cell = isle.layout.grid.cell, heightAt = (x, z) => stepsAt(city, cell, Y, x, z) ?? isle.heightAt(x, z), k = mason(), tone = () => mul(S, r.float(0.72, 1.06)), ascent = new Ascent(city, { relicTaken });
  const fires = [[-4.6, 7.4], [4.6, 7.4], [-3.4, -6], [3.4, -6]]; layCity(k, { city, ascent, Y, PZ, columns, traps, fires, stelae, cell }); k.build(scene, root, `ruin_${city.id}`);
  const part = (name, x, y, z, draw) => { const n = new TransformNode(name, scene), q = mason(); n.parent = root; draw(q); q.build(scene, n, name); n.position.set(x, y, z); return n; };
  const slabs = traps.slabs.map((s, i) => { // a loose slab stands proud, with a clean pale edge and no moss
    const y = Math.max(...[-0.7, 0.7].flatMap((u) => [-0.7, 0.7].map((v) => heightAt(s.x + u, s.z + v)))) + (s.trapped ? 0.07 : 0.015);
    return { y, node: part(`slab${i}`, s.x, y, s.z, (q) => { const t = s.trapped ? mul(S, 1.12) : mul(S, r.float(0.6, 0.8)); q.box('ashlar', 0, -0.15, 0, 1.52, 0.3, 1.52, t); if (s.trapped) for (const e of [-1, 1]) { q.box('coral', e * 0.5, 0.004, 0, 0.09, 0.02, 1.1, mul(S, 0.42)); q.box('coral', 0, 0.004, e * 0.5, 1.1, 0.02, 0.09, mul(S, 0.42)); } }) };
  });
  const stones = traps.stones.map((s, i) => part(`stone${i}`, 0, Y + 6.8, s.z, (q) => { q.box('coral', 0, -5.35, 0, 1.7, 1.7, 0.9, mul(S, 0.62)); for (const e of [-1, 1]) { q.beam('cloth', [e * 0.5, 0, 0], [e * 0.6, -4.5, 0], 0.09, [0.4, 0.3, 0.18]); for (const v of [-0.45, 0.45]) q.beam('iron', [e * 0.85, -5.35 + v, 0], [e * 1.12, -5.35 + v, 0], 0.13, [0.35, 0.3, 0.26]); } for (const e of [-1, 1]) sunDisc(q, 0, -5.35, e * 0.46, e, 0.52); }));
  const jets = traps.fires.map((f, i) => part(`jet${i}`, 0, Y + 0.12, f.z, (q) => { for (let j = 0; j < 6; j++) for (let c = 0; c < 3; c++) q.cyl('flame', -2.6 + j * 1.04 + (c - 1) * 0.13, 0, (c % 2) * 0.12 - 0.05, 0.13, 0.015, 1.5 + ((j * 0.618 + c * 0.37) % 1) * 1.1, 7); }));
  const darts = part('darts', 0, Y + 1.1, 0, (q) => { for (let i = 0; i < 9; i++) q.beam('timber', [(i % 3) * 0.7, (i % 2) * 0.45 - 0.2, (i / 9 - 0.5) * 1.5], [(i % 3) * 0.7 + 0.55, (i % 2) * 0.45 - 0.2, (i / 9 - 0.5) * 1.5], 0.035, [1.6, 1.3, 0.9]); }); darts.setEnabled(false); let flight = null;
  const gate = new TransformNode('gate', scene); gate.parent = root; const g = mason(); g.block(0, 2.35, 0, 3.4, 4.7, 0.55, { tint: mul(S, 0.8), damp: 0.1 }); g.disc(city.id === 'xibalba' ? 'c' : city.id === 'ciudad_oro' ? 'd' : 'c', 0, 2.95, 0.3, 1.25, 0.12, 1, mul(S, 1.1)); for (let i = 0; i < 3; i++) sunDisc(g, (i - 1) * 0.95, 0.95, 0.29, 1, 0.3); g.build(scene, gate, 'gate'); gate.position.set(0, Y, 4.6);
  const glyphs = stelae.map((s, i) => {
    const m = MeshBuilder.CreateBox(`glyph${i}`, { width: 1.9, height: 2.9, depth: 0.5 }, scene), { a, n } = glyphTextures(scene, city.id, s.g, (c) => carveGlyph(c, s.g)), mat = new PBRMaterial(`glyphMat_${s.g}`, scene);
    mat.albedoTexture = a; mat.bumpTexture = n; mat.metallic = 0; mat.roughness = 0.92; mat.environmentIntensity = 0.55; m.material = mat; m.parent = root; m.position.set(s.x, Y + 1.9, s.z); m.rotation.y = s.yaw; m.rotation.z = r.float(-0.04, 0.04); m.receiveShadows = true;
    return { mesh: m, glyph: s.g, material: mat };
  });
  const fk = new Kit(); for (const [x, z, y = 0] of [...fires, ...hearthsOf(city, ascent, 0, PZ).map((h) => [h.x, h.z, h.y - 1.25])]) for (let i = 0; i < 5; i++) { const a = i * 1.26; fk.cyl('flame', x + Math.cos(a) * 0.16 * (i > 0), y + 1.2, z + Math.sin(a) * 0.16 * (i > 0), 0.1, 0.01, i ? 0.4 : 0.75, 6); } const flames = new TransformNode('flames', scene); flames.parent = root; flames.position.y = Y; fk.build(scene, flames, 'flames');
  if (propsReady()) { const f = new PropField(); f.add('chest', 0, Y + 1.29, -6, 0, 1); f.add('pot', 1.1, Y + 1.29, -5.8, 1, 0.8); f.add('bowl', -1.1, Y + 1.29, -5.8, 0, 1); f.build(scene, root, 'altar'); }
  const light = new PointLight('ruinLight', new Vector3(0, Y + 2.6, 1), scene); light.parent = root; light.intensity = 40; light.range = 26; light.diffuse = new Color3(1, 0.55, 0.22);
  const guardian = createCharacter(scene, { kind: 'guardian', name: 'guardian', scale: 1.35, color: '#3a4a3a' }); guardian.root.parent = root; guardian.setPosition(0, Y, 1.6); guardian.setRotation(0); guardian.setBaseState?.('swordIdle');
  const walled = (x, z, pad) => walls.some((o) => Math.abs(x - o.x) < o.w / 2 + pad && Math.abs(z - o.z) < o.d / 2 + pad);
  const wilds = new Wilds(scene, root, { id: `city_${city.id}`, life: 'ruin', heightAt, quality, trees: isle.trees, bushes: isle.bushes, about: { x: 0, z: 26, r: 34 }, clear: [{ x: 0, z: 41, r: 8 }], open: (x, z) => !walled(x, z, 0.5) && (Math.abs(x) > 4.4 || z > 38) });
  /** Whether a body could run straight from one place to the other. */
  const clearRun = (ax, az, bx, bz) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5); for (let i = 0; i <= n; i++) if (walled(ax + (bx - ax) * i / n, az + (bz - az) * i / n, 0.35)) return false; return true; };
  const climb = dressAscent(scene, root, { ascent, y: Y - 0.3, z: PZ, stone: S, r, kit: mason }), mass = ascent.mass.bind(ascent), TOP = ascent.top;
  ascent.mass = (x, z) => walls.reduce((h, o) => (o.h > 0 && Math.abs(x - o.x) < o.w / 2 && Math.abs(z + PZ - o.z) < o.d / 2 ? Math.max(h, o.h + 0.3) : h), mass(x, z)); // the lens keeps out of every building
  const hearths = hearthsOf(city, ascent, Y, PZ); let breath = 0;
  let open = 0;
  return {
    ascent, climb, summit: { x: 0, z: PZ, y: Y - 0.3 }, wilds, clearRun, root, origin, glyphs, guardian, light, flora: isle.flora, heightAt, layout: isle.layout, spawn: { x: 0, z: 41 }, stelae,
    points: { entrance: { x: 0, z: 41 }, hall: { x: 0, z: 18 }, door: { x: 0, z: 6.4 }, guardian: { x: 0, z: 4 }, altar: { x: 0, z: -4 } },
    /** Keep a walker out of the masonry, the forest and (until solved) the gate. */
    resolve(p, status) {
      const shut = status === 'exploring' || status === 'puzzle' || status === 'beaten', all = shut ? [...walls, { x: 0, z: 4.6, w: 5, d: 2.2 }] : walls; let { x, z } = p;
      for (const o of all) { const a = o.w / 2 + 0.4, b = o.d / 2 + 0.4, dx = x - o.x, dz = z - o.z; if (Math.abs(dx) < a && Math.abs(dz) < b) { if (a - Math.abs(dx) < b - Math.abs(dz)) x = o.x + Math.sign(dx || 1) * a; else z = o.z + Math.sign(dz || 1) * b; } }
      const side = z < 3.45 ? 37.4 : FLANK; x = Math.max(-side, Math.min(side, x)); const d = Math.hypot(x, z); return d > 46 ? { x: x * 46 / d, z: z * 46 / d } : { x, z };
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
    /** Smoke from the fires that are still fed. */
    smoke(dt, naval) { if (hearths.length && (breath -= dt) < 0) { breath = 0.35; for (const h of hearths) naval.smoulder(new Vector3(origin.x + h.x, h.y, origin.z + h.z)); } },
    dispose() { wilds.dispose(); guardian.dispose?.(); light.dispose(); for (const q of glyphs) { q.material.albedoTexture.dispose(); q.material.bumpTexture.dispose(); q.material.dispose(); } root.dispose(false, false); },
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
  // A pit whose rim of spoil grows as the captain digs: thrown sand, highest where the spade has thrown most, crumbling at its foot.
  const mound = new TransformNode('mound', scene); mound.parent = spot; { const N = 48, M = 26, R = 2.75, high = [r.float(0, TAU), r.float(0, TAU), r.float(0, TAU)], P = [], C = [], I = [], NN = [], UV = [];
    const step = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); }, dry = [0.3, 0.225, 0.15], wet = [0.085, 0.055, 0.034];
    for (let q = 0; q <= M; q++) for (let n = 0; n <= N; n++) {
      const a = n / N * TAU, edge = 1 + 0.07 * Math.sin(a * 3 + high[0]) + 0.05 * Math.sin(a * 7 + high[1]), d = q / M * R, u = d / edge, thrown = 0.8 + 0.28 * Math.sin(a + high[2]) + 0.12 * Math.sin(a * 4 + high[0]), clod = 0.028 * Math.sin(d * 13 + Math.sin(a * 5) * 2) * Math.sin(a * 11 + d * 5) + 0.018 * Math.sin(a * 23 + d * 17);
      const y = 0.05 + 0.44 * thrown * step(0.62, 1.3, u) * (1 - step(1.4, 2.5, u)) + clod * step(0.6, 1.1, u) * (1 - step(2, 2.6, u)) - 0.2 * step(2.15, 2.75, u), k = step(0.6, 1.7, u), shade = 1 + clod * 5;
      P.push(Math.cos(a) * d, y, Math.sin(a) * d); UV.push(Math.cos(a) * d * 0.6, Math.sin(a) * d * 0.6); C.push(...wet.map((w, c) => (w + (dry[c] - w) * k) * shade), 1);
      if (q < M && n < N) { const o = q * (N + 1) + n, e = o + N + 1; I.push(o, o + 1, e, o + 1, e + 1, e); }
    }
    VertexData.ComputeNormals(P, I, NN); if (NN[(M >> 1) * (N + 1) * 3 + 1] < 0) { for (let t = 0; t < I.length; t += 3) [I[t], I[t + 1]] = [I[t + 1], I[t]]; VertexData.ComputeNormals(P, I, NN); }
    for (let q = 0; q <= M; q++) for (let c = 0; c < 3; c++) { const o = q * (N + 1) * 3 + c, e = o + N * 3, v = (NN[o] + NN[e]) / 2; NN[o] = NN[e] = v; } // no seam where the ring closes
    const m = new Mesh('pit', scene), vd = new VertexData(); vd.positions = P; vd.indices = I; vd.normals = NN; vd.uvs = UV; vd.colors = C; vd.applyToMesh(m); m.material = surfaceMaterial(scene, 'plaster', ''); m.useVertexColors = true; m.hasVertexAlpha = false; m.parent = mound; m.isPickable = false; m.receiveShadows = true; m.metadata = { noMerge: true }; m.gaArch = true; }
  mound.scaling.setAll(0.01);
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
