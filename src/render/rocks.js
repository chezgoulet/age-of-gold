// Photoscanned boulders, thin-instanced along headlands and hillsides.
import { LoadAssetContainerAsync, VertexData, Mesh, Matrix, Quaternion, Vector3 } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/index.js';

let src = null;
export function rocksReady() { return !!src; }
export async function loadRocks(scene) {
  if (src) return;
  const c = await LoadAssetContainerAsync(`${import.meta.env?.BASE_URL || './'}assets/world/rocks.glb`, scene);
  const meshes = c.meshes.filter((m) => m.getTotalVertices() > 0).sort((a, b) => a.name.localeCompare(b.name));
  const data = meshes.map((m) => {
    m.computeWorldMatrix(true); m.bakeTransformIntoVertices(m.getWorldMatrix());
    return VertexData.ExtractFromMesh(m, true, true);
  });
  const material = meshes[0].material;
  material.environmentIntensity = 0.5; material.metallic = 0; material.backFaceCulling = false; material.twoSidedLighting = false; material.albedoColor.set(1.5, 1.45, 1.35);
  scene.addMaterial(material);
  src = { data, material };
}
export function scatterRocks(scene, layout, parent) {
  const by = new Map();
  const add = (r, y, k) => { const id = r.kind % src.data.length; if (!by.has(id)) by.set(id, []); by.get(id).push([r, y, k]); };
  for (const r of layout.rocks || []) { // where a boulder could lie, bedded on its downhill side
    const e = r.s * 0.8, hs = [[e, 0], [-e, 0], [0, e], [0, -e]].map(([x, z]) => layout.heightAt(r.x + x, r.z + z)), lo = Math.min(...hs), hi = Math.max(...hs);
    if (hi - lo < e * 1.5) add(r, (layout.heightAt(r.x, r.z) + lo) / 2 - 0.32 * r.s, 1);
  }
  for (const r of layout.seaStacks || []) add({ ...r, kind: Math.floor(r.yaw * 2) }, -5, 3.4);
  for (const [id, list] of by) {
    const m = new Mesh(`rocks_${layout.portId}_${id}`, scene);
    src.data[id].applyToMesh(m);
    const buf = new Float32Array(list.length * 16);
    list.forEach(([r, y, k], i) => {
      const s = r.s * k;
      Matrix.Compose(new Vector3(s, s * (k > 1 ? 1.9 : 1), s), Quaternion.RotationYawPitchRoll(r.yaw, k > 1 ? 0 : Math.sin(r.yaw * 7) * 0.28, 0), new Vector3(r.x, y, r.z)).copyToArray(buf, i * 16);
    });
    m.thinInstanceSetBuffer('matrix', buf, 16, true);
    m.thinInstanceRefreshBoundingInfo(false);
    m.material = src.material; m.parent = parent; m.isPickable = false; m.receiveShadows = true; m.gaFlora = true;
  }
}
