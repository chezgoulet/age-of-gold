// Photoscanned boulders, thin-instanced along headlands and hillsides.
import { MaterialPluginBase, PBRMaterial, Texture, LoadAssetContainerAsync, VertexData, Mesh, Matrix, Quaternion, Vector3 } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/index.js';

// Close grain for the scans, laid on from three sides so it never stretches however a
// rock is scaled, and stone in reach of the waves dark with wet and weed.
class StonePlugin extends MaterialPluginBase {
  constructor(m, grain, bump) { super(m, 'GaStone', 180, { GASTONE: false }, true, true); this.grain = grain; this.bump = bump; }
  getClassName() { return 'StonePlugin'; }
  prepareDefines(d) { d.GASTONE = true; }
  isReadyForSubMesh() { return this.grain.isReady() && this.bump.isReady(); }
  getSamplers(s) { s.push('stoneAlb', 'stoneNrm'); }
  bindForSubMesh(ubo) { ubo.setTexture('stoneAlb', this.grain); ubo.setTexture('stoneNrm', this.bump); }
  getCustomCode(type) {
    if (type === 'vertex') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: 'uniform sampler2D stoneAlb; uniform sampler2D stoneNrm; vec3 gStone = vec3(1.0); vec3 gStoneCol = vec3(0.2);',
      '!albedoOpacityOutParams albedoOpacityOut;': `{
        vec3 sw = pow(abs(normalW), vec3(4.0)); sw /= sw.x + sw.y + sw.z;
        vec3 sp = vPositionW * 0.42;
        vec3 fine = texture2D(stoneAlb, sp.zy).rgb * sw.x + texture2D(stoneAlb, sp.xz).rgb * sw.y + texture2D(stoneAlb, sp.xy).rgb * sw.z;
        vec3 wide = texture2D(stoneAlb, sp.zy * 0.13).rgb * sw.x + texture2D(stoneAlb, sp.xz * 0.13).rgb * sw.y + texture2D(stoneAlb, sp.xy * 0.13).rgb * sw.z;
        fine = pow(fine, vec3(2.2)); wide = pow(wide, vec3(2.2)); // the sampler hands back the picture as painted
        float sd = length(vPositionW - vEyePosition.xyz), sn = 1.0 - smoothstep(60.0, 260.0, sd);
        float fl = dot(fine, vec3(0.3333)) / 0.15, wl = dot(wide, vec3(0.3333)) / 0.15;
        gStoneCol = mix(wide, fine, 0.55 + 0.25 * sn) * vec3(1.8, 1.64, 1.55) * clamp(wl, 0.55, 1.6); gStone = vec3(mix(1.0, clamp(fl, 0.25, 2.2), 0.75 * sn) * mix(1.0, clamp(wl, 0.4, 1.8), 0.5));
        vec2 bx = texture2D(stoneNrm, sp.zy).rg * 2.0 - 1.0, by = texture2D(stoneNrm, sp.xz).rg * 2.0 - 1.0, bz = texture2D(stoneNrm, sp.xy).rg * 2.0 - 1.0;
        normalW = normalize(normalW + (vec3(0.0, bx.y, bx.x) * sw.x + vec3(by.x, 0.0, by.y) * sw.y + vec3(bz.x, bz.y, 0.0) * sw.z) * 0.9 * sn);
      }
      albedoOpacityOutParams albedoOpacityOut;`,
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: 'surfaceAlbedo = mix(surfaceAlbedo * gStone, gStoneCol, 0.62) * mix(vec3(0.26, 0.30, 0.24), vec3(1.0), smoothstep(0.5, 1.7, vPositionW.y));',
    };
  }
}

/** Close the cracks a scan leaves: every loop of open edges gets a fan, a long one about a new point at its middle
 * (added to the arrays of d). A flat open base is left alone: it is never seen. */
export function closeHoles(d) {
  const { positions, indices, normals, uvs } = d, H = positions.reduce((h, v, i) => (i % 3 === 1 ? Math.max(h, v) : h), -1e9);
  const ids = new Map(), at = []; for (let i = 0; i < positions.length; i += 3) { const k = `${Math.round(positions[i] * 2000)},${Math.round(positions[i + 1] * 2000)},${Math.round(positions[i + 2] * 2000)}`; if (!ids.has(k)) ids.set(k, i / 3); at.push(ids.get(k)); }
  const edges = new Map(), out = []; for (let t = 0; t < indices.length; t += 3) for (let e = 0; e < 3; e++) { const a = at[indices[t + e]], b = at[indices[t + (e + 1) % 3]]; if (a !== b) edges.set(`${a},${b}`, [a, b]); }
  const next = new Map(); for (const [a, b] of edges.values()) if (!edges.has(`${b},${a}`)) next.has(b) ? next.get(b).push(a) : next.set(b, [a]); // walked backwards, so the fill faces out
  for (const start of [...next.keys()]) {
    const loop = [start], seen = new Map([[start, 0]]);
    for (let v = next.get(start)?.pop(); v != null; v = next.get(v)?.pop()) {
      if (seen.has(v)) { // a loop closed: fill it, and carry on from where it was joined
        const ring = loop.splice(seen.get(v)); for (const q of ring) seen.delete(q);
        if (ring.length < 3 || ring.every((q) => positions[q * 3 + 1] < H * 0.12)) continue;
        if (ring.length <= 12) { for (let i = 1; i < ring.length - 1; i++) out.push(ring[0], ring[i], ring[i + 1]); seen.set(v, loop.length); loop.push(v); continue; }
        const m = d.positions.length / 3, mean = (a, n) => Array.from({ length: n }, (_, k) => ring.reduce((s, q) => s + a[q * n + k], 0) / ring.length);
        d.positions = [...d.positions, ...mean(positions, 3)]; if (normals) { const n = mean(normals, 3), l = Math.hypot(...n) || 1; d.normals = [...d.normals, ...n.map((x) => x / l)]; } if (uvs) d.uvs = [...d.uvs, ...mean(uvs, 2)];
        for (let i = 0; i < ring.length; i++) out.push(m, ring[i], ring[(i + 1) % ring.length]);
      }
      seen.set(v, loop.length); loop.push(v); if (loop.length > 6000) break;
    }
  }
  return out;
}

let src = null;
export function rocksReady() { return !!src; }
export async function loadRocks(scene) {
  if (src) return;
  const c = await LoadAssetContainerAsync(`${import.meta.env?.BASE_URL || './'}assets/world/rocks.glb`, scene);
  const meshes = c.meshes.filter((m) => m.getTotalVertices() > 0).sort((a, b) => a.name.localeCompare(b.name));
  const data = meshes.map((m) => {
    m.computeWorldMatrix(true); m.bakeTransformIntoVertices(m.getWorldMatrix());
    const d = VertexData.ExtractFromMesh(m, true, true), fill = closeHoles(d); if (fill.length) d.indices = [...d.indices, ...fill]; return d;
  });
  const g = meshes[0].material, material = new PBRMaterial('gaRocks', scene, true); // GLSL source on both backends, which the plugin is written in
  Object.assign(material, { albedoTexture: g.albedoTexture, bumpTexture: g.bumpTexture, metallicTexture: g.metallicTexture, useRoughnessFromMetallicTextureGreen: true, useRoughnessFromMetallicTextureAlpha: false, invertNormalMapX: g.invertNormalMapX, invertNormalMapY: g.invertNormalMapY, roughness: g.roughness ?? 1 });
  material.environmentIntensity = 0.5; material.metallic = 0; material.backFaceCulling = false; material.twoSidedLighting = false; material.albedoColor.set(1.5, 1.45, 1.35);
  const tex = (n) => { const t = new Texture(`${import.meta.env?.BASE_URL || './'}assets/world/tex/mossrock_${n}.webp`, scene); t.anisotropicFilteringLevel = 8; t.gammaSpace = n === 'a'; return t; };
  new StonePlugin(material, tex('a'), tex('n'));
  for (const t of [g.albedoTexture, g.bumpTexture, g.metallicTexture]) if (t && !scene.textures.includes(t)) scene.addTexture(t);
  src = { data, material };
}
export function scatterRocks(scene, layout, parent) {
  const by = new Map();
  const add = (r, y, k) => { const id = r.kind % src.data.length; if (!by.has(id)) by.set(id, []); by.get(id).push([r, y, k]); };
  for (const r of layout.rocks || []) { // where a boulder could lie, bedded on its downhill side
    const e = r.s * 0.8, hs = [[e, 0], [-e, 0], [0, e], [0, -e]].map(([x, z]) => layout.heightAt(r.x + x, r.z + z)), lo = Math.min(...hs), hi = Math.max(...hs);
    if (hi - lo < e * 1.5) add(r, (layout.heightAt(r.x, r.z) + lo) / 2 - 0.32 * r.s, 1);
  }
  for (const r of layout.seaStacks || []) { // one that stands, and what has fallen off it
    add({ ...r, kind: Math.floor(r.yaw * 2) }, -3.1 * r.s, 3.4); // sunk to its widest part
    const f = (i, k) => (((i + 1) * k + r.yaw) % 1), out = (a, d) => ({ x: r.x + Math.cos(a) * d, z: r.z + Math.sin(a) * d });
    const b = r.yaw * 2.7, h = 1.9 + f(3, 0.41) * 0.7; add({ ...out(b, r.s * 4.6), s: r.s, yaw: b, kind: Math.floor(r.yaw * 2) + 1 }, -h * 1.15 * r.s, h); // a lesser one beside it
    // Fallen blocks round the foot, awash: big ones close in, small ones further off.
    for (let i = 0; i < 15; i++) { const a = r.yaw + i * 2.4, o = f(i, 0.618), s = r.s * (1.35 - o * 0.85); add({ ...out(a, r.s * (3.5 + o * 3.4)), s, yaw: a * 2.3, kind: i + Math.floor(r.yaw * 3) }, 0.25 + f(i, 0.37) * 1.3 * (1 - o * 0.6) - 1.15 * s, 1); }
  }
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
    m.gaBoulders = list.filter(([, , k]) => k === 1).map(([r]) => r); // where they lie, for whoever asks which are near enough to need a shadow
  }
}
