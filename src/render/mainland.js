// The long shores between the ports: Cuba, Hispaniola, the Main and the rest, raised in square tiles as they come in
// sight. They stand on the same height field as the towns (terrain.js), so a coast runs on past the last house and
// round the next cape. Tiles are built a few milliseconds a frame, nearest first.
import { Mesh, VertexData, VertexBuffer, TransformNode } from '@babylonjs/core';
import { advance, finish } from '../core/steps.js';
import { WORLD } from '../sim/config.js';
import { PORTS } from '../sim/content.js';
import { isIsle, portPosition, islandRadiusFor, shoreDistance } from '../sim/geography.js';
import { mainCoast, mainHeight, countryAt, drynessAt, forestDensity, terrainMaterial, terrainReady, terrainParams } from './terrain.js';
import { tallestNear } from '../sim/ranges.js';
import { plantSteps, foliageSteps } from './foliage.js';

export const TILE = 600; const NEAR = 1500, SIGHT = 3300;
/** Beyond the tiles the land goes on, bare of leaves, in great blocks: the blue line of a coast or a mountain a day's sail off. */
export const BLOCK = 4; const FAR = 5600, BN = 64, SUB = BN / BLOCK;
const towns = PORTS.filter((p) => !isIsle(p.id)).map((p) => ({ id: p.id, ...portPosition(p), half: islandRadiusFor(p) * 1.36 }));
/** How far inside the square a town's own ground covers, or below zero outside them all. */
const covered = (x, z) => { let d = -1e9; for (const t of towns) d = Math.max(d, t.half - Math.max(Math.abs(x - t.x), Math.abs(z - t.z))); return d; };
/** The town whose ground reaches furthest over this place. */
const ownerOf = (x, z) => { let d = -1e9, id = null; for (const t of towns) { const k = t.half - Math.max(Math.abs(x - t.x), Math.abs(z - t.z)); if (k > d) { d = k; id = t.id; } } return id; };
/** Is there anything to raise here: a shore, or hills near enough to one to be seen over it? */
export function worthRaising(i, j) { const s = shoreDistance((i + 0.5) * TILE, (j + 0.5) * TILE), r = TILE * 0.72; return s > -r - 60 && (s < 950 || (s < 1900 && tallestNear((i + 0.5) * TILE, (j + 0.5) * TILE, TILE / 2) > 60)); }
let shared = null;
function material(scene) { if (!shared || shared.getScene() !== scene) { shared = terrainMaterial(scene, 'terrain_main', null, 1, 0, true); shared.gaShared = true; } return shared; }

function* tileSteps(scene, i, j, fine) {
  const ox = (i + 0.5) * TILE, oz = (j + 0.5) * TILE, root = new TransformNode(`main_${i}_${j}`, scene); root.position.set(ox, 0, oz); yield root;
  const n = fine ? 88 : 34, w = n + 1, cell = TILE / n, pos = new Float32Array(w * w * 3), nrm = new Float32Array(w * w * 3), info = new Float32Array(w * w * 3), H = new Float32Array((w + 2) * (w + 2)), S = new Float32Array(w * w), hid = new Uint8Array(w * w);
  const { land } = countryAt(ox, oz), K = terrainParams({ id: 'mainland', size: 1 }), t = { ...K, main: { x: ox, z: oz }, tile: true, plateau: 0, islandRadius: TILE / 2 / 1.1, land, p1: ox * 0.045 % 6.283, p2: oz * 0.052 % 6.283 };
  let top = -99, any = false;
  for (let b = -1; b <= w; b++) { for (let a = -1; a <= w; a++) {
    const X = ox - TILE / 2 + a * cell, Z = oz - TILE / 2 + b * cell, s = mainCoast(X, Z), y = mainHeight(X, Z, s); H[(b + 1) * (w + 2) + a + 1] = y;
    if (a < 0 || b < 0 || a >= w || b >= w) continue; const k = b * w + a, c = covered(X, Z); S[k] = s; hid[k] = c > cell * 1.6 ? 1 : 0; any ||= s > -150; top = Math.max(top, y);
    pos[k * 3] = a * cell - TILE / 2; pos[k * 3 + 1] = y - (c > 0 ? Math.min(3, c * 0.25) : 0); pos[k * 3 + 2] = b * cell - TILE / 2; info[k * 3 + 1] = Math.max(-60, Math.min(120, s)); info[k * 3] = s > 24 ? forestDensity(t, X - ox, Z - oz) : 0; info[k * 3 + 2] = drynessAt(X, Z);
  } if (b % 5 === 4) yield; }
  if (!any) return { root, flora: null, dispose: () => root.dispose() };
  for (let b = 0; b < w; b++) for (let a = 0; a < w; a++) { const k = b * w + a, q = (b + 1) * (w + 2) + a + 1, nx = H[q - 1] - H[q + 1], nz = H[q - w - 2] - H[q + w + 2], l = 1 / Math.hypot(nx, 2 * cell, nz); nrm[k * 3] = nx * l; nrm[k * 3 + 1] = 2 * cell * l; nrm[k * 3 + 2] = nz * l; }
  const idx = [], room = new Map(); // room: the ground left out for a town, by town, to be shown for as long as the town itself is not
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    const k = b * w + a; if (Math.max(S[k], S[k + 1], S[k + w], S[k + w + 1]) < -150) continue; let into = idx;
    if (hid[k] & hid[k + 1] & hid[k + w] & hid[k + w + 1]) { const id = ownerOf(ox + pos[k * 3] + cell / 2, oz + pos[k * 3 + 2] + cell / 2); into = room.get(id); if (!into) room.set(id, into = []); }
    into.push(k, k + 1, k + w, k + 1, k + w + 1, k + w);
  }
  yield; const plugs = [];
  // A plug is seen only from afar and has no trees: it is given the height and colour of their crowns.
  const far = room.size ? { pos: pos.slice(), info: info.slice() } : null; if (far) for (let k = 0; k < w * w; k++) if (S[k] > 40) { far.pos[k * 3 + 1] += crowns(S[k]); far.info[k * 3 + 1] = 200; far.info[k * 3] = Math.max(0.5, info[k * 3]); }
  const lay = (name, list, from = { pos, info }) => { const mesh = new Mesh(name, scene), v = new VertexData(); v.positions = from.pos; v.normals = nrm; v.indices = new Uint32Array(list); v.applyToMesh(mesh); mesh.setVerticesBuffer(new VertexBuffer(scene.getEngine(), from.info, 'terrInfo', false, false, 3)); mesh.material = material(scene); mesh.receiveShadows = fine; mesh.isPickable = false; mesh.parent = root; return mesh; };
  for (const [id, list] of room) { plugs.push({ id, mesh: lay(`plug_${id}_${i}_${j}`, list, far) }); yield; }
  const strip = () => { for (const q of plugs) q.mesh.material = null; };
  if (!idx.length) return { root, flora: null, plugs, dispose() { strip(); root.dispose(false, false); } };
  const mesh = lay(`island_main_${i}_${j}`, idx); yield;
  const layout = { portId: `main_${i}_${j}`, terra: t, islandRadius: t.islandRadius, plateau: 0, buildings: [], paths: [], plan: { squares: [], streets: [], trees: [] }, heightAt: (x, z) => mainHeight(ox + x, oz + z) };
  const plan = (yield* plantSteps(layout, { distant: true, density: fine ? 0.62 : 0.3 })).filter((p) => covered(ox + p.x, oz + p.z) < -2);
  if (!fine) for (const p of plan) p.s *= 1.35;
  const flora = plan.length ? yield* foliageSteps(scene, plan, root, { distant: true }) : null;
  return { root, flora, plugs, dispose() { flora?.dispose?.(); strip(); mesh.material = null; root.dispose(false, false); } };
}

/** The height of the trees that far land goes without, rising from nothing behind the beach. */
const crowns = (s) => 6 * Math.max(0, Math.min(1, (s - 30) / 45));
/** A far block: one mesh, with a square left out wherever a nearer tile stands. */
function* blockSteps(scene, I, J) {
  const size = TILE * BLOCK, x0 = I * size, z0 = J * size, root = new TransformNode(`far_${I}_${J}`, scene); root.position.set(x0, 0, z0); yield root;
  const w = BN + 1, cell = size / BN, pos = new Float32Array(w * w * 3), nrm = new Float32Array(w * w * 3), info = new Float32Array(w * w * 3), H = new Float32Array((w + 2) * (w + 2)), S = new Float32Array(w * w), ground = { tile: true, main: { x: x0, z: z0 }, plateau: 0 };
  for (let b = -1; b <= w; b++) { for (let a = -1; a <= w; a++) {
    const X = x0 + a * cell, Z = z0 + b * cell, s = mainCoast(X, Z), y = mainHeight(X, Z, s), q = (b + 1) * (w + 2) + a + 1; H[q] = y; if (a < 0 || b < 0 || a >= w || b >= w) continue;
    const k = b * w + a; S[k] = s; pos[k * 3] = a * cell; pos[k * 3 + 1] = y + crowns(s); pos[k * 3 + 2] = b * cell;
    info[k * 3] = s > 24 ? Math.max(0.5, forestDensity(ground, a * cell, b * cell)) : 0; info[k * 3 + 1] = s > 40 ? 200 : Math.max(-60, s); info[k * 3 + 2] = drynessAt(X, Z);
  } if (b & 1) yield; }
  for (let b = 0; b < w; b++) for (let a = 0; a < w; a++) { const k = b * w + a, q = (b + 1) * (w + 2) + a + 1, nx = H[q - 1] - H[q + 1], nz = H[q - w - 2] - H[q + w + 2], l = 1 / Math.hypot(nx, 2 * cell, nz); nrm[k * 3] = nx * l; nrm[k * 3 + 1] = 2 * cell * l; nrm[k * 3 + 2] = nz * l; }
  yield; const parts = [], N = w * w, twice = (a, drop = 0) => { const b = new Float32Array(a.length * 2); b.set(a); b.set(a, a.length); if (drop) for (let k = a.length + 1; k < b.length; k += 3) b[k] -= drop; return b; }; let any = false;
  for (let v = 0; v < BLOCK; v++) for (let u = 0; u < BLOCK; u++) { const idx = []; for (let b = v * SUB; b < (v + 1) * SUB; b++) for (let a = u * SUB; a < (u + 1) * SUB; a++) { const k = b * w + a; if (Math.max(S[k], S[k + 1], S[k + w], S[k + w + 1]) > -20) idx.push(k, k + 1, k + w, k + 1, k + w + 1, k + w); }
    any ||= idx.length > 0; // and a skirt round the square, so that no sky shows under its lip where finer ground lies beside it
    const hem = (p, q) => { if (Math.max(S[p], S[q]) > -20) idx.push(p, q, p + N, q, q + N, p + N, q, p, p + N, q + N, q, p + N); };
    for (let e = 0; e < SUB; e++) for (const g of [0, SUB]) { hem((v * SUB + g) * w + u * SUB + e, (v * SUB + g) * w + u * SUB + e + 1); hem((v * SUB + e) * w + u * SUB + g, (v * SUB + e + 1) * w + u * SUB + g); } parts.push(idx); }
  if (!any) return { root, dispose: () => root.dispose(), show() {} }; yield;
  const mesh = new Mesh(`far_land_${I}_${J}`, scene), v = new VertexData(); v.positions = twice(pos, 45); v.normals = twice(nrm); v.indices = new Uint32Array(parts.flat()); v.applyToMesh(mesh, true);
  mesh.setVerticesBuffer(new VertexBuffer(scene.getEngine(), twice(info), 'terrInfo', false, false, 3)); mesh.material = material(scene); mesh.isPickable = false; mesh.parent = root; let last = -1;
  return { root, show(standing) { // standing: one bit for each square already raised in full
    if (standing === last) return; last = standing; const idx = parts.filter((_, n) => !(standing >> n & 1)).flat(); mesh.setEnabled(idx.length > 0); if (idx.length) mesh.setIndices(new Uint32Array(idx), N * 2, true);
  }, dispose() { mesh.material = null; root.dispose(false, false); } };
}

export class Mainland {
  constructor(scene, quality = 'high') { this.scene = scene; this.tiles = new Map(); this.job = null; this.sight = { low: 1900, medium: 2600, high: SIGHT }[quality] ?? SIGHT; this.near = quality === 'low' ? 0 : NEAR; this.far = quality === 'low' ? 3600 : FAR; this.blocks = new Map(); this.due = 0; }
  /** Raise what is near, a few milliseconds at a time; hurry when the sea is behind a title card. */
  update(x, z, { budget = 2, hurry = false, sight = this.sight } = {}) { // `sight`: how far off the country is raised tree by tree
    if (!terrainReady()) return; const at = this.settled; if (at && at.sight === sight && Math.hypot(at.x - x, at.z - z) < 20) return; // all of it stands, and nobody has moved
    const want = [], keep = new Set(), R = Math.ceil(sight / TILE), i0 = Math.floor(x / TILE), j0 = Math.floor(z / TILE);
    for (let j = j0 - R; j <= j0 + R; j++) for (let i = i0 - R; i <= i0 + R; i++) {
      if (i < -1 || j < -1 || i * TILE > WORLD.xMax || j * TILE > WORLD.zMax) continue; const d = Math.hypot((i + 0.5) * TILE - x, (j + 0.5) * TILE - z); if (d > sight + TILE) continue;
      const key = `${i}:${j}`, had = this.tiles.get(key); if (had) keep.add(key); if (d > sight || (!had && !worthRaising(i, j))) continue;
      const fine = d < this.near + (had?.fine ? 260 : 0); if (!had || had.fine !== fine) want.push({ key, i, j, fine, d: had ? d + 1200 : d }); // something standing can wait
    }
    for (const [key, t] of this.tiles) if (!keep.has(key)) { t.dispose(); this.tiles.delete(key); }
    const size = TILE * BLOCK, F = Math.ceil(this.far / size), I0 = Math.floor(x / size), J0 = Math.floor(z / size), near = new Set();
    for (let J = J0 - F; J <= J0 + F; J++) for (let I = I0 - F; I <= I0 + F; I++) {
      if (I < 0 || J < 0 || I * size > WORLD.xMax || J * size > WORLD.zMax) continue; const d = Math.hypot(Math.max(I * size - x, 0, x - (I + 1) * size), Math.max(J * size - z, 0, z - (J + 1) * size)); if (d > this.far + 500) continue;
      const key = `${I}:${J}`, b = this.blocks.get(key); if (b || d < this.far) near.add(key); if (!b && d < this.far) want.push({ key, i: I, j: J, block: true, d: d * 0.6 });
      // the coarse land never stands close to: it would bury a town
      if (b) { let bits = 0; for (let n = 0; n < BLOCK * BLOCK; n++) { const u = I * BLOCK + n % BLOCK, v = J * BLOCK + (n / BLOCK | 0); if (this.tiles.has(`${u}:${v}`) || Math.hypot((u + 0.5) * TILE - x, (v + 0.5) * TILE - z) < 1000) bits |= 1 << n; } b.show(bits); }
    }
    for (const [key, b] of this.blocks) if (!near.has(key)) { b.dispose(); this.blocks.delete(key); }
    for (const t of this.tiles.values()) t.flora?.farOff?.(Math.hypot(t.root.position.x - x, t.root.position.z - z));
    for (const t of this.tiles.values()) { // a few palms on a shore a mile off are nobody's business
      t.stray ||= t.root.getChildMeshes().filter((q) => q.name.startsWith('flora_') && q.thinInstanceCount < 14); if (!t.stray.length) continue;
      const c = t.root.absolutePosition, on = Math.hypot(c.x - x, c.z - z) < 1400; if (t.strayOn !== on) { t.strayOn = on; for (const q of t.stray) q.setEnabled(on); }
    }
    want.sort((a, b) => a.d - b.d); const lacking = (q) => q.block || !this.tiles.has(q.key);
    const until = performance.now() + (hurry ? 60 : budget);
    do {
      if (!this.job && want.length) { const q = want.shift(), steps = q.block ? blockSteps(this.scene, q.i, q.j) : tileSteps(this.scene, q.i, q.j, q.fine); this.job = { ...q, steps, root: steps.next().value }; }
      if (!this.job) break; const s = hurry ? { done: true, value: finish(this.job.steps) } : advance(this.job.steps, budget); if (!s.done) break;
      const t = s.value; t.fine = this.job.fine; t.root.computeWorldMatrix(true); for (const m of t.root.getChildMeshes()) { m.computeWorldMatrix(true); m.freezeWorldMatrix(); } const into = this.job.block ? this.blocks : this.tiles; into.get(this.job.key)?.dispose(); into.set(this.job.key, t); this.job = null;
    } while (performance.now() < until);
    this.due = want.filter(lacking).length + (this.job && lacking(this.job) ? 1 : 0); // counted once the work is done: a title card waits on it
    this.settled = this.job || want.length ? null : { x, z, sight };
  }
  /** Told which towns stand on ground of their own at the moment, by id; everywhere else the country closes over the place. */
  make(standing) { for (const t of this.tiles.values()) for (const q of t.plugs || []) { const on = !standing(q.id); if (q.on !== on) { q.on = on; q.mesh.setEnabled(on); } } }
  show(on) { for (const t of [...this.tiles.values(), ...this.blocks.values()]) t.root.setEnabled(on); this.job?.root.setEnabled(on); }
  dispose() { this.job?.root.dispose(); this.job = null; for (const t of [...this.tiles.values(), ...this.blocks.values()]) t.dispose(); this.tiles.clear(); this.blocks.clear(); }
}
