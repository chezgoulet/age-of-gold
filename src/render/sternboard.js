import { DynamicTexture, Mesh, PBRMaterial, VertexData } from '@babylonjs/core';

/**
 * The scanned frigate has the name of a real ship painted across her stern, the
 * Leusden, a slaver in which hundreds of captives were left to drown. No ship
 * here carries it: a board covers it, with her own name if she has one.
 */
const SPAN = 1.98, LOW = 5.5, HIGH = 6.0, STEPS = 16;

/** The aftermost planking over the old name, from the hull's own triangles: one [x, z] at each step across. */
export function sternLine(meshes) {
  const y = (LOW + HIGH) / 2, line = Array.from({ length: STEPS + 1 }, (_, i) => [(i / STEPS * 2 - 1) * SPAN, 0]);
  for (const { positions: P, indices: I } of meshes) for (let i = 0; i < I.length; i += 3) {
    const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3]; if (P[a + 2] > -10) continue;
    const det = (P[b + 1] - P[c + 1]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 1] - P[c + 1]); if (Math.abs(det) < 1e-9) continue;
    for (const q of line) for (const h of [y - 0.15, y, y + 0.15]) {
      const u = ((P[b + 1] - P[c + 1]) * (q[0] - P[c]) + (P[c] - P[b]) * (h - P[c + 1])) / det, v = ((P[c + 1] - P[a + 1]) * (q[0] - P[c]) + (P[a] - P[c]) * (h - P[c + 1])) / det;
      if (u >= 0 && v >= 0 && u + v <= 1) q[1] = Math.min(q[1], P[a + 2] * u + P[b + 2] * v + P[c + 2] * (1 - u - v));
    }
  }
  return line;
}

function paint(scene, key, name) {
  const W = 1024, H = 128, t = new DynamicTexture(`sternboard_${key}`, { width: W, height: H }, scene, true), c = t.getContext();
  c.fillStyle = '#4b5228'; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) { const x = (i * 397) % W, y = (i * 211) % H; c.fillStyle = i % 3 ? 'rgba(24,26,12,.16)' : 'rgba(132,138,78,.10)'; c.fillRect(x, y, 40 + (i * 53) % 150, 1 + i % 3); }
  c.strokeStyle = '#7a4a1e'; c.lineWidth = 12; c.strokeRect(6, 6, W - 12, H - 12); c.strokeStyle = 'rgba(20,12,4,.55)'; c.lineWidth = 3; c.strokeRect(14, 14, W - 28, H - 28);
  if (name) {
    const text = name.toUpperCase(); let size = 70; const gap = () => { c.font = `${size}px Georgia, 'Times New Roman', serif`; return [...text].reduce((w, q) => w + c.measureText(q).width, 0); };
    while (gap() + text.length * size * 0.12 > W - 90 && size > 24) size -= 2;
    const wide = gap(), room = Math.min(size * 0.75, (W - 90 - wide) / Math.max(1, text.length - 1)); let x = (W - wide - room * (text.length - 1)) / 2; c.textBaseline = 'middle';
    for (const q of text) { c.fillStyle = 'rgba(14,10,4,.8)'; c.fillText(q, x + 3, H / 2 + 6); c.fillStyle = '#c99a55'; c.fillText(q, x, H / 2 + 3); x += c.measureText(q).width + room; }
  }
  t.update(); t.anisotropicFilteringLevel = 8;
  const m = new PBRMaterial(`sternboard_${key}`, scene); m.albedoTexture = t; m.metallic = 0; m.roughness = 0.75; m.environmentIntensity = 0.6; m.backFaceCulling = false; return m;
}

/** Laid on in the hull's own metres. Without a name of her own, a ship shows a plain board, shared by all such. */
export function sternboard(scene, H, parent, nameKey, name) {
  const line = H.sternLine ||= sternLine(Object.entries(H.parts).filter(([k]) => k.startsWith('hull') && !k.endsWith('_lod')).map(([, p]) => p.data));
  const vd = new VertexData(); vd.positions = []; vd.normals = []; vd.uvs = []; vd.indices = [];
  line.forEach(([x, z], i) => {
    const q = line[Math.min(i + 1, STEPS)], p = line[Math.max(i - 1, 0)], nx = q[1] - p[1], nz = -(q[0] - p[0]), l = Math.hypot(nx, nz), bow = 0.09 * (1 - (x / SPAN) ** 2);
    for (const [y, v] of [[LOW, 0], [HIGH, 1]]) { vd.positions.push(x, y - 0.05 + bow, z - 0.05); vd.normals.push(nx / l, 0, nz / l); vd.uvs.push(i / STEPS, v); }
    if (i) { const o = i * 2; vd.indices.push(o - 2, o - 1, o, o, o - 1, o + 1); }
  });
  const m = new Mesh(`sternboard_${nameKey}`, scene, parent); vd.applyToMesh(m); m.isPickable = false; m.receiveShadows = true;
  let plain = H.plainBoard; if (!name && (!plain || plain.getScene() !== scene)) plain = H.plainBoard = paint(scene, 'plain', '');
  const own = name ? paint(scene, nameKey, name) : null; m.material = own || plain; return { mesh: m, dispose: () => own?.dispose(false, true) };
}
