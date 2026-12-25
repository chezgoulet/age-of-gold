// The long shores between the ports: Cuba, Hispaniola, the Main and the rest, raised in square tiles as they come in
// sight. They stand on the same height field as the towns (terrain.js), so a coast runs on past the last house and
// round the next cape. Tiles are built a few milliseconds a frame, nearest first.
import { Mesh, VertexData, VertexBuffer, TransformNode } from '@babylonjs/core';
import { advance, finish } from '../core/steps.js';
import { WORLD } from '../sim/config.js';
import { PORTS } from '../sim/content.js';
import { isIsle, portPosition, islandRadiusFor, shoreDistance } from '../sim/geography.js';
import { mainCoast, mainHeight, countryAt, forestDensity, terrainMaterial, terrainReady, terrainParams } from './terrain.js';
import { plantSteps, foliageSteps } from './foliage.js';

export const TILE = 600; const NEAR = 1500, SIGHT = 3300;
const DRY = { high: 0, low: 0.15, dry: 1, cane: 0.25 };
const towns = PORTS.filter((p) => !isIsle(p.id)).map((p) => ({ ...portPosition(p), half: islandRadiusFor(p) * 1.36 }));
/** How far inside the square a town's own ground covers, or below zero outside them all. */
const covered = (x, z) => { let d = -1e9; for (const t of towns) d = Math.max(d, t.half - Math.max(Math.abs(x - t.x), Math.abs(z - t.z))); return d; };
/** Is there anything to raise here: a shore, or hills near enough to one to be seen over it? */
export function worthRaising(i, j) { const s = shoreDistance((i + 0.5) * TILE, (j + 0.5) * TILE), r = TILE * 0.72; return s > -r - 60 && s < 950; }
const materials = new Map();
function material(scene, land) { let m = materials.get(land); if (!m || m.getScene() !== scene) { m = terrainMaterial(scene, `terrain_main_${land}`, null, 1, DRY[land], true); m.gaShared = true; materials.set(land, m); } return m; }

function* tileSteps(scene, i, j, fine) {
  const ox = (i + 0.5) * TILE, oz = (j + 0.5) * TILE, root = new TransformNode(`main_${i}_${j}`, scene); root.position.set(ox, 0, oz); yield root;
  const n = fine ? 88 : 34, w = n + 1, cell = TILE / n, pos = new Float32Array(w * w * 3), nrm = new Float32Array(w * w * 3), info = new Float32Array(w * w * 2), H = new Float32Array((w + 2) * (w + 2)), S = new Float32Array(w * w), hid = new Uint8Array(w * w);
  const { land, h } = countryAt(ox, oz), K = terrainParams({ id: 'mainland', size: 1 }), t = { ...K, main: { x: ox, z: oz }, tile: true, plateau: 0, islandRadius: TILE / 2 / 1.1, land, clear: land === 'high' ? 0 : 0.2, dry: DRY[land], p1: ox * 0.045 % 6.283, p2: oz * 0.052 % 6.283 };
  let top = -99, any = false;
  for (let b = -1; b <= w; b++) { for (let a = -1; a <= w; a++) {
    const X = ox - TILE / 2 + a * cell, Z = oz - TILE / 2 + b * cell, s = mainCoast(X, Z), y = mainHeight(X, Z, s); H[(b + 1) * (w + 2) + a + 1] = y;
    if (a < 0 || b < 0 || a >= w || b >= w) continue; const k = b * w + a, c = covered(X, Z); S[k] = s; hid[k] = c > cell * 1.6 ? 1 : 0; any ||= s > -150; top = Math.max(top, y);
    pos[k * 3] = a * cell - TILE / 2; pos[k * 3 + 1] = y - (c > 0 ? Math.min(3, c * 0.25) : 0); pos[k * 3 + 2] = b * cell - TILE / 2; info[k * 2 + 1] = Math.max(-60, Math.min(120, s)); info[k * 2] = s > 24 ? forestDensity(t, X - ox, Z - oz) : 0;
  } if (b % 5 === 4) yield; }
  if (!any) return { root, flora: null, dispose: () => root.dispose() };
  for (let b = 0; b < w; b++) for (let a = 0; a < w; a++) { const k = b * w + a, q = (b + 1) * (w + 2) + a + 1, nx = H[q - 1] - H[q + 1], nz = H[q - w - 2] - H[q + w + 2], l = 1 / Math.hypot(nx, 2 * cell, nz); nrm[k * 3] = nx * l; nrm[k * 3 + 1] = 2 * cell * l; nrm[k * 3 + 2] = nz * l; }
  const idx = []; for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const k = b * w + a; if ((hid[k] & hid[k + 1] & hid[k + w] & hid[k + w + 1]) || Math.max(S[k], S[k + 1], S[k + w], S[k + w + 1]) < -150) continue; idx.push(k, k + 1, k + w, k + 1, k + w + 1, k + w); }
  yield; if (!idx.length) return { root, flora: null, dispose: () => root.dispose() };
  const mesh = new Mesh(`island_main_${i}_${j}`, scene), v = new VertexData(); v.positions = pos; v.normals = nrm; v.indices = new Uint32Array(idx); v.applyToMesh(mesh);
  mesh.setVerticesBuffer(new VertexBuffer(scene.getEngine(), info, 'terrInfo', false, false, 2)); mesh.material = material(scene, land); mesh.receiveShadows = fine; mesh.isPickable = false; mesh.parent = root; yield;
  const layout = { portId: `main_${i}_${j}`, terra: t, islandRadius: t.islandRadius, plateau: 0, buildings: [], paths: [], plan: { squares: [], streets: [], trees: [] }, heightAt: (x, z) => mainHeight(ox + x, oz + z) };
  const plan = (yield* plantSteps(layout, { distant: true, density: fine ? 0.62 : 0.3 })).filter((p) => covered(ox + p.x, oz + p.z) < -2);
  if (!fine) for (const p of plan) p.s *= 1.35;
  const flora = plan.length ? yield* foliageSteps(scene, plan, root, { distant: true }) : null;
  return { root, flora, dispose() { flora?.dispose?.(); mesh.material = null; root.dispose(false, false); } };
}

export class Mainland {
  constructor(scene, quality = 'high') { this.scene = scene; this.tiles = new Map(); this.job = null; this.sight = { low: 1900, medium: 2600, high: SIGHT }[quality] ?? SIGHT; this.near = quality === 'low' ? 0 : NEAR; this.due = 0; }
  /** Raise what is near, a few milliseconds at a time; hurry when the sea is behind a title card. */
  update(x, z, { budget = 2, hurry = false } = {}) {
    if (!terrainReady()) return; const want = [], keep = new Set(), R = Math.ceil(this.sight / TILE), i0 = Math.floor(x / TILE), j0 = Math.floor(z / TILE);
    for (let j = j0 - R; j <= j0 + R; j++) for (let i = i0 - R; i <= i0 + R; i++) {
      if (i < -1 || j < -1 || i * TILE > WORLD.xMax || j * TILE > WORLD.zMax) continue; const d = Math.hypot((i + 0.5) * TILE - x, (j + 0.5) * TILE - z); if (d > this.sight + TILE) continue;
      const key = `${i}:${j}`, had = this.tiles.get(key); if (had) keep.add(key); if (d > this.sight || (!had && !worthRaising(i, j))) continue;
      const fine = d < this.near + (had?.fine ? 260 : 0); if (!had || had.fine !== fine) want.push({ key, i, j, fine, d: had ? d + 1200 : d }); // something standing can wait
    }
    for (const [key, t] of this.tiles) if (!keep.has(key)) { t.dispose(); this.tiles.delete(key); }
    want.sort((a, b) => a.d - b.d); this.due = want.filter((q) => !this.tiles.has(q.key)).length;
    const until = performance.now() + (hurry ? 60 : budget);
    do {
      if (!this.job && want.length) { const q = want.shift(), steps = tileSteps(this.scene, q.i, q.j, q.fine); this.job = { ...q, steps, root: steps.next().value }; }
      if (!this.job) break; const s = hurry ? { done: true, value: finish(this.job.steps) } : advance(this.job.steps, budget); if (!s.done) break;
      const t = s.value; t.fine = this.job.fine; t.root.computeWorldMatrix(true); for (const m of t.root.getChildMeshes()) { m.computeWorldMatrix(true); m.freezeWorldMatrix(); } this.tiles.get(this.job.key)?.dispose(); this.tiles.set(this.job.key, t); this.job = null;
    } while (performance.now() < until);
  }
  show(on) { for (const t of this.tiles.values()) t.root.setEnabled(on); this.job?.root.setEnabled(on); }
  dispose() { this.job?.root.dispose(); this.job = null; for (const t of this.tiles.values()) t.dispose(); this.tiles.clear(); }
}
