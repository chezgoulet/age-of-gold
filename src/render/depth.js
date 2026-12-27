import { Matrix, Frustum } from '@babylonjs/core';

/** The same lens with no far limit. The near one is taken to a step that is exact in every sum of this size, or it would be rounded itself. */
export function boundless(proj, minZ, half, out) {
  const near = Math.max(1, Math.round(minZ * 256)) / 256, m = proj.m; out.copyFrom(proj);
  out.setRowFromFloats(2, m[8], m[9], 1, 1); out.setRowFromFloats(3, m[12], m[13], half ? -near : -2 * near, 0); return out;
}

/**
 * Places here run to 13,000 metres from the middle of the map, where a graphics card rounds to the millimetre. A far
 * limit scales a point's depth and its distance by slightly different numbers, so the two round differently, and coats
 * showed through shirts a few steps away. Drawn with no far limit they are the same sum but for one constant, and the
 * rounding cancels. Shadows and culling keep the limit: they need the corners of the view.
 */
export function steadyDepth(scene, camera, engine) {
  const set = scene.setTransformMatrix.bind(scene), far = new Matrix(), whole = new Matrix();
  scene.setTransformMatrix = (view, proj, ...rest) => {
    if (proj !== camera._projectionMatrix || camera.mode !== 0) { set(view, proj, ...rest); return; }
    boundless(proj, camera.minZ, engine.isNDCHalfZRange, far);
    set(view, far, ...rest); view.multiplyToRef(proj, whole); Frustum.GetPlanesToRef(whole, scene.frustumPlanes);
  };
}
