// The clutter that makes a street look lived in: cargo, tavern tables, produce,
// guns. Photoscanned props, one thin-instanced draw per kind for a whole town.
import { periodBottles, stoneJug } from './bottles.js';
import { localSize } from './townplan.js';
import { LoadAssetContainerAsync, VertexData, Mesh, Matrix, Quaternion, Vector3 } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/index.js';
import { RNG } from '../core/rng.js';
import { Kit } from './architecture.js';
import { buildWaterfront } from './waterfront.js';
import { deckAt } from './quays.js';

const lib = new Map();
export function propsReady() { return lib.size > 0; }
export const propParts = (id) => lib.get(id) || [];
export async function loadProps(scene) {
  if (lib.size) return;
  const c = await LoadAssetContainerAsync(`${import.meta.env?.BASE_URL || './'}assets/world/props.glb`, scene);
  for (const m of c.meshes) {
    if (!m.getTotalVertices()) continue;
    m.computeWorldMatrix(true); m.bakeTransformIntoVertices(m.getWorldMatrix());
    const id = (m.name.match(/^p_([a-z]+)/) || m.parent?.name.match(/^p_([a-z]+)/) || [])[1]; if (!id) continue;
    if (!lib.has(id)) lib.set(id, []);
    lib.get(id).push({ data: VertexData.ExtractFromMesh(m, true, true), mat: m.material });
  }
  lib.set('bottles', periodBottles(scene)); lib.set('jug', stoneJug(scene));
  for (const mat of c.materials) { mat.environmentIntensity = 0.6; mat.twoSidedLighting = false; mat.transparencyMode = 0; scene.addMaterial(mat); }
}

// Collects placements, then emits one mesh per prop part.
export class PropField {
  constructor() { this.by = new Map(); }
  add(id, x, y, z, yaw = 0, scale = 1, tilt = 0, roll = 0) {
    if (!lib.has(id)) return this;
    if (!this.by.has(id)) this.by.set(id, []);
    this.by.get(id).push(Matrix.Compose(new Vector3(scale, scale, scale), Quaternion.RotationYawPitchRoll(yaw, tilt, roll), new Vector3(x, y, z)));
    return this;
  }
  build(scene, parent, name) {
    const out = [];
    for (const [id, list] of this.by) for (const part of lib.get(id)) {
      const m = new Mesh(`prop_${id}_${name}`, scene), buf = new Float32Array(list.length * 16);
      part.data.applyToMesh(m); list.forEach((t, i) => t.copyToArray(buf, i * 16));
      m.thinInstanceSetBuffer('matrix', buf, 16, true); m.thinInstanceRefreshBoundingInfo(false);
      m.material = part.mat; m.parent = parent; m.isPickable = false; m.receiveShadows = true; m.metadata = { noMerge: true }; m.gaArch = true; out.push(m);
    }
    return out;
  }
}

export function stallSpots(b, count) {
  return Array.from({ length: Math.max(1, Math.min(7, count)) }, (_, i) => ({ x: b.x + ((i % 4) - 1.5) * 5.1, z: b.z + (i < 4 ? (i % 2 ? 1.6 : -2.4) : 6.2), i }));
}

const Y = 2.2;
export const PRODUCE = ['apple', 'lime', 'pomegranate', 'potato', 'onion'];

// How wide and tall each is, and the size it is sold at.
export const FRUIT = { apple: { d: 0.1, h: 0.084, k: 1 }, lime: { d: 0.049, h: 0.06, k: 1.35 }, pomegranate: { d: 0.09, h: 0.09, k: 1 }, potato: { d: 0.09, h: 0.07, k: 1 }, onion: { d: 0.085, h: 0.08, k: 1 } };

/** Fruit heaped in a basket of half-width `a`, half-depth `b` and height `rim`: each layer lies in the hollows of the one below. */
export function heap({ d, h, k }, [a, b, rim]) {
  const out = [], w = d * k, tall = h * k;
  for (let n = 0; n < 3; n++) {
    const A = a - w * (0.5 + n * 0.75), B = b - w * (0.5 + n * 0.75), y = rim - tall * 0.95 + n * tall * 0.72; if (A < 0 || B < 0) break;
    for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const x = (i + (j & 1) / 2 + (n % 2) / 2) * w, z = (j + (n % 2) / 3) * w * 0.87; if ((x / A) ** 2 + (z / B) ** 2 <= 1.05) out.push({ x, y, z, n }); }
  }
  return out;
}

export function dressTown(scene, layout, parent, prof, { walkable = () => true } = {}) {
  const f = new PropField(), r = new RNG(layout.portId, 'dressing'), T = Math.PI * 2, wealth = prof.wealth ?? 2, seats = [], clutter = [];
  const stack = (x, y, z, n, yaw = r.float(0, T)) => {
    // A believable pile: casks on end, crates stepped on top of each other.
    clutter.push({ x, z, r: n > 2 ? 1.35 : 0.85 });
    for (let i = 0; i < n; i++) {
      const a = yaw + i * 2.1, d = i ? 0.95 : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (r.next() < 0.55) f.add('barrel', px, y, pz, r.float(0, T));
      else { f.add('chestcrate', px, y, pz, r.float(0, T), 1.15); if (r.next() < 0.55) f.add('crate', px, y + 0.53, pz, r.float(0, T), 1.2); }
    }
    if (r.next() < 0.3) f.add('barrel', x + r.float(-1.6, 1.6), y + 0.42, z + 1.5, r.float(0, T), 1, Math.PI / 2);
  };
  // Pier and quays.
  const cargo = Math.min(9, 2 + wealth * 2);
  [[-3.6, 53], [3.6, 57.5], [3.7, 66], [-3.7, 70], [3.6, 77], [-3.5, 80], [11.6, 50.6], [-12.6, 51.4]].slice(0, cargo).forEach(([x, z]) => { const d = deckAt(layout, x, z); if (d) stack(x, d.y, z, r.int(2, 4)); });
  if (!layout.isVillage) for (const x of [-9, 17.4]) if (deckAt(layout, x, 58.6)) f.add('cannon', x, 2.27, 58.6, 0, 1.15);
  for (const b of layout.buildings) {
    const q = (b.face || 0) * Math.PI / 2, c = Math.cos(q), s = Math.sin(q);
    const at = (lx, lz) => [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
    const put = (id, lx, lz, yaw = 0, k = 1, y = 0) => { const [x, z] = at(lx, lz), ok = walkable(x, z); if (ok) f.add(id, x, Y + y, z, q + yaw, k); return ok; };
    const [bw, bd] = localSize(b), front = bd / 2, W = bw / 2;
    if (b.open) {
      for (const st of stallSpots(b, prof.stalls)) {
        for (let k = 0; k < 4; k++) {
          const x = st.x - 1.35 + k * 0.92, z = st.z + 0.35, good = PRODUCE[(st.i * 2 + k) % 5];
          f.add(k % 2 ? 'hamper' : 'basket', x, Y + 0.93, z, r.float(-0.3, 0.3), k % 2 ? 1.5 : 1.55);
for (const p of heap(FRUIT[good], k % 2 ? [0.165, 0.12, 0.25] : [0.23, 0.17, 0.17])) f.add(good, x + p.x, Y + 0.93 + p.y, z + p.z, r.float(0, T), FRUIT[good].k * r.float(0.94, 1.08), r.float(-0.5, 0.5));
        }
        if (st.i % 2) for (let k = 0; k < 4; k++) f.add('bananas', st.x - 1.2 + k * 0.8, Y + 1.95, st.z + 1.0, r.float(0, T), 1.7);
        else { f.add('jug', st.x + 1.6, Y + 0.93, st.z + 0.6, r.float(0, T), 1.2); f.add('bowl', st.x + 1.25, Y + 0.93, st.z - 0.1, 0, 1); }
        f.add('chestcrate', st.x - 1.5, Y, st.z - 1.0, r.float(-0.2, 0.2), 1); f.add('hamper', st.x + 0.4, Y, st.z - 1.0, 0, 2); f.add('barrel', st.x + 1.7, Y, st.z - 0.9, r.float(0, T));
      }
      continue;
    }
    if (b.fort) { for (let i = 0; i < 3; i++) put('cannon', -W + 3 + i * 3, front + 2.4, 0, 1.2); continue; }
    if (b.type === 'tavern') {
      for (let i = 0; i < 3; i++) {
        const lx = -W + 1.6 + i * 3.6, lz = front + 3.2 + (i % 2) * 0.7; if (!put('table', lx, lz, 0.1 * i, 0.82)) continue; { const [x, z] = at(lx, lz); clutter.push({ x, z, r: 0.85 }); } put('bottles', lx, lz + 0.2, r.float(0, T), 0.7, 0.61); put('jug', lx + 0.35, lz - 0.3, r.float(0, T), 1, 0.61); put('lantern', lx - 0.3, lz - 0.4, 0, 1, 0.61);
        const [sx, sz] = at(lx, lz); seats.push({ x: sx + 1.05 * c, z: sz - 1.05 * s, yaw: q - Math.PI / 2 }, { x: sx - 1.05 * c, z: sz + 1.05 * s, yaw: q + Math.PI / 2 });
      }
      for (let i = 0; i < 3; i++) put('barrel', W - 0.7, front + 0.7 + i * 0.92, r.float(0, T)); put('barrel', W - 0.7, front + 1.15, 1, 1, 0.98);
    } else if (b.type === 'shipwright') {
      put('ladder', W - 1, front + 0.5, 0, 1.8); put('axe', -W + 1.2, front + 0.35, 0, 1.2); for (let i = 0; i < 4; i++) put('barrel', W + 1.2 + (i % 2), front - 1 - Math.floor(i / 2), 0); put('table', -W + 0.5, front + 3, 1.57, 0.8); put('chestcrate', W - 3.1, front + 0.55, 0.06, 1.1);
      for (const [lx, lz, rad] of [[W - 3.1, front + 0.55, 0.65], [-W + 0.5, front + 3, 1.2]]) { const [x, z] = at(lx, lz); clutter.push({ x, z, r: rad }); }
    } else if (b.type === 'market' || b.type === 'merchant' || b.type === 'warehouse') { const [x, z] = at(-W + 1.2, front + 1.4); stack(x, Y, z, 4); }
    else if (b.type === 'church') { put('bench', -W + 1.4, front + 1.6, 0, 1.2); put('pot', 1.6, front + 0.7, 0, 1.9); put('pot', -1.6, front + 0.7, 0, 1.9); }
    else if (b.house && !layout.isVillage) {
      const side = r.next() < 0.5 ? -1 : 1, k = r.next(), lx = side * (W - 0.8);
      if (k < 0.24) { if (put('bench', lx * 0.8, front + 0.5, 0, 1.15)) { const [x, z] = at(lx * 0.8, front + 0.62); seats.push({ x, z, yaw: q, bench: true }); } }
      else if (k < 0.42) { put('barrel', lx, front + 0.6, r.float(0, T)); put('bucket', lx - side * 0.8, front + 0.5, r.float(0, T)); }
      else if (k < 0.58) { put('pot', lx, front + 0.4, 0, 2); put('pot', lx - side * 0.6, front + 0.45, 1, 1.5); }
      else if (k < 0.7) { put('spinwheel', lx, front + 1, r.float(0, T)); put('stool', lx - side * 0.9, front + 1.1, 0); put('basket', lx - side * 0.3, front + 1.6, 0, 1.3); }
      else if (k < 0.85) { const [x, z] = at(lx, front + 1); stack(x, Y, z, 2); }
      if (r.next() < 0.25) put('ladder', -lx, front + 0.45, 0, 1.7);
    } else if (layout.isVillage) { put('hamper', W * 0.7, front + 0.7, 0, 1.6); if (r.next() < 0.5) put('jug', -W * 0.6, front + 0.6, 1, 1.5); if (r.next() < 0.4) put('bananas', W * 0.5, front + 0.9, 0, 1.6); }
  }
  if (!layout.isVillage) { const quay = new Kit(); clutter.push(...buildWaterfront(quay, f, layout, prof, new RNG(layout.portId, 'quay'), layout.heightAt)); quay.build(scene, parent, `quay_${layout.portId}`); }
  // War footing: chevaux-de-frise either side of a clear lane.
  const k = new Kit().place(0, 0, 0);
  const lines = [40, 32].slice(0, Math.min(2, prof.warVisual?.barricades || 0));
  for (const z of lines) for (const s of [-1, 1]) {
    k.beam('timber', [s * 2.6, Y + 0.72, z], [s * 6.2, Y + 0.72, z], 0.2, [1.7, 1.5, 1.25]);
    for (let x = 3.1; x < 6.3; x += 0.75) clutter.push({ x: s * x, z, r: 0.5 });
    for (let i = 0; i < 9; i++) { const x = s * (2.8 + i * 0.4), t = i % 2 ? 1 : -1; k.beam('timber', [x, Y - 0.05, z - t * 0.62], [x, Y + 1.5, z + t * 0.62], 0.075, [2.1, 1.85, 1.5]); }
  }
  if (lines.length) k.build(scene, parent, `war_${layout.portId}`);
  return { meshes: f.build(scene, parent, layout.portId), seats, clutter };
}
