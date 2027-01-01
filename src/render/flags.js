// National colours of the 1680 Caribbean, painted once and shared by ships,
// forts and town halls.
import { DynamicTexture, PBRMaterial, Mesh, VertexData, Color3 } from '@babylonjs/core';

const cache = new Map();
const cross = (c, col, w) => { c.fillStyle = col; c.fillRect(128 - w / 2, 0, w, 160); c.fillRect(0, 80 - w / 2, 256, w); };
const PAINT = {
  England(c) { c.fillStyle = '#f2ede0'; c.fillRect(0, 0, 256, 160); cross(c, '#b3222b', 34); },
  France(c) {
    c.fillStyle = '#f4f0e4'; c.fillRect(0, 0, 256, 160); c.fillStyle = '#c79a2e';
    for (let y = 0; y < 3; y++) for (let x = 0; x < 5; x++) { const u = 30 + x * 49 + (y % 2) * 12, v = 32 + y * 48; c.beginPath(); c.ellipse(u, v, 4.5, 13, 0, 0, 7); c.fill(); for (const s of [-1, 1]) { c.beginPath(); c.ellipse(u + s * 8, v + 1, 3.6, 10, s * 0.6, 0, 7); c.fill(); } c.fillRect(u - 9, v + 5, 18, 3); }
  },
  Spain(c) { c.fillStyle = '#f1ead8'; c.fillRect(0, 0, 256, 160); c.strokeStyle = '#a8272c'; c.lineWidth = 15; for (const [a, b, d, e] of [[0, 0, 256, 160], [256, 0, 0, 160]]) { c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); c.lineWidth = 9; for (let t = 0.12; t < 0.95; t += 0.12) { const x = a + (d - a) * t, y = b + (e - b) * t; c.beginPath(); c.moveTo(x - 9, y - 15); c.lineTo(x + 9, y + 15); c.stroke(); } c.lineWidth = 15; } },
  Netherlands(c) { ['#c8502a', '#f0ece0', '#28477e'].forEach((k, i) => { c.fillStyle = k; c.fillRect(0, i * 53.4, 256, 54); }); },
  Pirate(c) {
    c.fillStyle = '#121113'; c.fillRect(0, 0, 256, 160); c.strokeStyle = c.fillStyle = '#e6e0d0'; c.lineWidth = 11; c.lineCap = 'round';
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(128 - s * 52, 98); c.lineTo(128 + s * 52, 140); c.stroke(); }
    c.beginPath(); c.arc(128, 58, 34, 0, 7); c.fill(); c.fillRect(110, 78, 36, 24); c.fillStyle = '#121113';
    for (const s of [-1, 1]) { c.beginPath(); c.arc(128 + s * 13, 60, 9, 0, 7); c.fill(); c.fillRect(126 + s * 10, 88, 3, 14); } c.beginPath(); c.moveTo(128, 68); c.lineTo(122, 80); c.lineTo(134, 80); c.fill();
  },
  Native(c) { c.fillStyle = '#a8562c'; c.fillRect(0, 0, 256, 160); c.fillStyle = '#ecdcb0'; for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(i * 32, 160); c.lineTo(i * 32 + 16, 112); c.lineTo(i * 32 + 32, 160); c.fill(); } c.beginPath(); c.arc(128, 62, 26, 0, 7); c.fill(); },
};
export function flagMaterial(scene, nation) {
  const key = PAINT[nation] ? nation : 'Pirate', hit = cache.get(key);
  if (hit && hit.getScene() === scene) return hit;
  const t = new DynamicTexture(`flag_${key}`, { width: 256, height: 160 }, scene, true), c = t.getContext();
  PAINT[key](c);
  const g = c.createLinearGradient(0, 0, 256, 0); for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, i % 2 ? 'rgba(40,30,20,.16)' : 'rgba(40,30,20,.02)'); c.fillStyle = g; c.fillRect(0, 0, 256, 160); t.update();
  const m = new PBRMaterial(`flagMat_${key}`, scene); m.albedoTexture = t; m.albedoColor = new Color3(0.55, 0.53, 0.49); m.metallic = 0; m.roughness = 0.95; m.backFaceCulling = false; m.twoSidedLighting = true; m.emissiveTexture = t; m.emissiveColor = new Color3(0.1, 0.1, 0.1);
  cache.set(key, m); return m;
}
/** Bunting lets the daylight through; after dark there is none to let. */
export function flagsAtNight(night) { const k = 0.1 * (1 - night); for (const m of cache.values()) m.emissiveColor.set(k, k, k); }
// A flag that streams from its hoist; call update(time, wind) each frame.
export function createFlag(scene, nation, { width = 3.6, height = 2.2, cols = 14 } = {}) {
  const m = new Mesh('gaFlag', scene), rows = 3, pos = [], uv = [], idx = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { pos.push((i / cols) * width, (j / rows - 0.5) * height, 0); uv.push(i / cols, j / rows); }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + cols + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const vd = new VertexData(), n = new Float32Array(pos.length); vd.positions = new Float32Array(pos); vd.uvs = uv; vd.indices = idx; VertexData.ComputeNormals(pos, idx, n); vd.normals = n; vd.applyToMesh(m, true);
  m.material = flagMaterial(scene, nation); m.isPickable = false; m.metadata = { noMerge: true }; m.name = 'gaFlag';
  const p = new Float32Array(pos);
  m.updateFlag = (t, windDir, strength = 0.7) => {
    m.rotation.y = windDir - Math.PI / 2 - (m.parent?.absoluteRotationQuaternion ? m.parent.absoluteRotationQuaternion.toEulerAngles().y : 0);
    for (let k = 0; k < p.length; k += 3) { const u = pos[k] / width, w = Math.sin(u * 7.5 - t * (4 + strength * 4)) * 0.2 * u + Math.sin(u * 13 - t * 9 + pos[k + 1]) * 0.05 * u; p[k] = pos[k] * (0.9 + 0.08 * strength); p[k + 1] = pos[k + 1] - u * u * (0.75 - 0.6 * strength) * height * 0.6; p[k + 2] = w * height * 0.6; }
    m.updateVerticesData('position', p); VertexData.ComputeNormals(p, idx, n); m.updateVerticesData('normal', n);
  };
  return m;
}
