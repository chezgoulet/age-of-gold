// Keeps the sea out of an open boat. A sheet across the gunwales that draws no
// colour, only depth, just before the water does: the water behind it is hidden.
import { Mesh, StandardMaterial, VertexData } from '@babylonjs/core';

const bow = (t) => Math.max(0, t - 0.55) / 0.45, stern = (t) => Math.max(0, 0.3 - t) / 0.3;
/** Half width, height and station of the gunwale at t (0 stern, 1 bow) for the two hulls that are built here. */
export const RIMS = {
  boat: (len, beam) => (t) => [beam / 2 * (1 - bow(t) ** 2.1) * (1 - stern(t) ** 2 * 0.32), 0.72 * (1 + 0.42 * bow(t) ** 2 + 0.2 * stern(t) ** 2) - 0.05, (t - 0.5) * len + bow(t) * 0.28],
  dugout: (len) => (t) => { const e = Math.abs(t * 2 - 1); return [0.4 * (1 - e ** 3.5 * 0.55), 0.52 + e ** 4 * 0.34, (t - 0.5) * (len - 0.1)]; },
};
export function dryLid(scene, parent, rim, name) {
  const N = 12, d = new VertexData(), p = [], idx = []; for (let i = 0; i <= N; i++) { const [w, y, z] = rim(i / N); p.push(-w, y, z, w, y, z); if (i) { const b = i * 2; idx.push(b - 2, b - 1, b, b - 1, b + 1, b); } }
  d.positions = p; d.indices = idx; d.normals = p.map((_, i) => (i % 3 === 1 ? 1 : 0)); const m = new Mesh(name, scene); d.applyToMesh(m); m.parent = parent; m.isPickable = false; m.alphaIndex = 0;
  let mat = scene.getMaterialByName('dryLid'); if (!mat) { mat = new StandardMaterial('dryLid', scene); mat.disableLighting = true; mat.disableColorWrite = true; mat.forceDepthWrite = true; mat.alpha = 0.5; mat.backFaceCulling = false; }
  m.material = mat; m.metadata = { noMerge: true, afloat: true }; return m;
}
