import { describe, it, expect } from 'vitest';
import { NullEngine, Scene, MeshBuilder } from '@babylonjs/core';
import { WebGPUCacheBindGroups } from '@babylonjs/core/Engines/WebGPU/webgpuCacheBindGroups';
import { trimBindings } from '../src/render/scene.js';

describe('an evening at the game', () => {
  it('leaves nothing behind in the meshes when a town’s light probe goes', () => {
    const engine = new NullEngine(), scene = new Scene(engine), m = MeshBuilder.CreateBox('b', {}, scene), s = m.subMeshes[0], n = s._drawWrappers.length;
    for (let i = 0; i < 200; i++) engine.releaseRenderPassId(engine.createRenderPassId('gi'));
    expect(s._drawWrappers.length).toBe(n); expect(s._currentMaterials.length).toBeLessThanOrEqual(n + 1);
    s._getDrawWrapper(3, true); expect(s._drawWrappers[3]).toBeTruthy(); engine.releaseRenderPassId(3); expect(s._drawWrappers[3]).toBe(undefined); engine.dispose();
  });
  it('forgets old bindings once there are too many', () => {
    WebGPUCacheBindGroups.NumBindGroupsCreatedTotal = 50; expect(trimBindings(WebGPUCacheBindGroups, 60)).toBe(false); WebGPUCacheBindGroups.NumBindGroupsCreatedTotal = 61;
    expect(trimBindings(WebGPUCacheBindGroups, 60)).toBe(true); expect(WebGPUCacheBindGroups.NumBindGroupsCreatedTotal).toBe(0);
  });
});
