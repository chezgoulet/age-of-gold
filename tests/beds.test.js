import { describe, it, expect } from 'vitest';
import { NullEngine, Scene, TransformNode, FreeCamera, Vector3, Frustum, Plane } from '@babylonjs/core';
import { generateTownLayout } from '../src/render/port.js';
import { buildFoliage, plantIsland } from '../src/render/foliage.js';

const REACH = { grass0: 30, grass1: 30, fern: 60, shrub0: 120, shrub1: 120, banana: 120 };
describe('plants drawn from beds', () => {
  const scene = new Scene(new NullEngine({ renderWidth: 1920, renderHeight: 1080 })), root = new TransformNode('isle', scene); root.position.set(5000, 0, -3000); root.computeWorldMatrix(true);
  const plan = plantIsland(generateTownLayout({ id: 'caracas', size: 4, wealth: 0.6, owner: 'Spain' })), flora = buildFoliage(scene, plan, root), cam = new FreeCamera('eye', Vector3.Zero(), scene); cam.fov = 0.92; cam.minZ = 0.4; cam.maxZ = 12000;
  const look = (x, z, yaw) => { cam.position.set(5000 + x, 7, -3000 + z); cam.setTarget(new Vector3(5000 + x + Math.sin(yaw) * 10, 6, -3000 + z + Math.cos(yaw) * 10)); cam.computeWorldMatrix(true); scene.setTransformMatrix(cam.getViewMatrix(true), cam.getProjectionMatrix(true)); return flora.update(cam.position.x, cam.position.z, 1); };
  const drawn = () => { const at = new Map(); for (const b of flora.beds) if (b.mesh?.isEnabled(false)) for (let i = 0; i < b.mesh.thinInstanceCount; i++) { const k = `${b.sp}:${b.mat[i * 16 + 12].toFixed(1)}:${b.mat[i * 16 + 14].toFixed(1)}`; at.set(k, (at.get(k) || 0) + 1); } return at; };
  it('leaves nothing in view undrawn as the captain walks and turns, and draws nothing twice', () => {
    const planes = Array.from({ length: 6 }, () => new Plane(0, 0, 0, 0)), p3 = new Vector3(), same = {}; for (const p of plan) { const k = `${p.sp}:${Math.fround(p.x).toFixed(1)}:${Math.fround(p.z).toFixed(1)}`; same[k] = (same[k] || 0) + 1; }
    for (let i = 0; i < 24; i++) {
      look(Math.sin(i) * 20, 80 - i * 6, i * 0.7); const at = drawn(); Frustum.GetPlanesToRef(scene.getTransformMatrix(), planes); let lost = 0;
      for (const p of plan) { const far = /^(palm|tree|divi|pine|scrub)/.test(p.sp) ? 1e9 : REACH[p.sp]; if (!far) continue; p3.set(5000 + p.x, p.y + 1, -3000 + p.z); if (Math.hypot(p3.x - cam.position.x, p3.z - cam.position.z) > far || planes.some((q) => q.dotCoordinate(p3) < 0)) continue; if (!at.has(`${p.sp}:${Math.fround(p.x).toFixed(1)}:${Math.fround(p.z).toFixed(1)}`)) lost++; }
      expect(lost, `look ${i}`).toBe(0); for (const [k, n] of at) expect(n, k).toBeLessThanOrEqual(same[k]);
    }
  });
  it('is a few dozen meshes, and keeps the trees behind him for their shadows', () => {
    look(0, 40, Math.PI); expect(scene.meshes.filter((m) => m.gaFlora).length).toBeLessThan(75); const at = drawn();
    const back = plan.filter((p) => /^(palm|tree)/.test(p.sp) && p.z > 40 && Math.hypot(p.x, p.z - 40) < 40); for (const p of back) expect(at.has(`${p.sp}:${Math.fround(p.x).toFixed(1)}:${Math.fround(p.z).toFixed(1)}`)).toBe(true);
    expect(flora.shadowCasters().length).toBeGreaterThan(1); expect(look(0, 40, Math.PI)).toBe(false);
  });
});
