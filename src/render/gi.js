// Runtime image-based lighting probes for ports, plus screen-space sun
// shafts. A port probe captures the actual town
// into a 128px cube once on entry and again at dusk, and feeds it to every PBR
// material in that town.
import {
  ReflectionProbe, RenderTargetTexture, Vector3, Vector4, Color4, Color3, Texture,
  PostProcess, Effect, Constants,
} from '@babylonjs/core';

export function createTownGI(scene, portVisual, { night = false } = {}) {
  if (!portVisual?.root) return null;
  const probe = new ReflectionProbe(`gi_${portVisual.layout.portId}_${Date.now()}`, 128, scene, true);
  const pos = portVisual.root.position;
  probe.position = new Vector3(pos.x, 12, pos.z);
  probe.renderList = portVisual.root.getChildMeshes().filter((m) => m.isVisible && !m.name.startsWith('sky') && !m.gaFlora);
  probe.clearColor = new Color4(night ? 0.028 : 0.58, night ? 0.045 : 0.64, night ? 0.085 : 0.68, 1);
  probe.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  probe.cubeTexture.gammaSpace = true;
  const materials = new Set();
  for (const mesh of probe.renderList) if (mesh.material) materials.add(mesh.material);
  const originals = new Map();
  let applied = 0;
  let attached = false;
  let disposed = false;
  function attach() {
    if (disposed || attached) return;
    attached = true;
    applied = 0;
    for (const m of materials) {
      try {
        if (!originals.has(m)) originals.set(m, { reflection: m.reflectionTexture ?? null, env: m.environmentIntensity });
        if (m.reflectionTexture == null || m.reflectionTexture === scene.environmentTexture || m.reflectionTexture === probe.cubeTexture) {
          m.reflectionTexture = probe.cubeTexture;
          if (m.environmentIntensity != null) m.environmentIntensity = night ? 0.4 : 0.45;
          applied++;
        }
      } catch { /* ignore exotic materials */ }
    }
  }
  function detach() {
    if (!attached) return;
    attached = false;
    for (const m of materials) {
      try {
        const orig = originals.get(m);
        if (orig && m.reflectionTexture === probe.cubeTexture) {
          m.reflectionTexture = orig.reflection;
          if (orig.env != null) m.environmentIntensity = orig.env;
        }
      } catch { /* ignore */ }
    }
  }
  // During the probe's own six-face capture the town materials must sample
  // their original IBL, never the probe target currently being rendered (a
  // framebuffer/WebGPU usage feedback loop). Detach before each capture and
  // reattach after the cube is complete; this is deterministic on both WebGL2
  // and WebGPU regardless of first-frame pipeline compilation speed.
  const onBeforeFace = probe.cubeTexture.onBeforeRenderObservable.add(() => { detach(); });
  const onAfterCube = probe.cubeTexture.onAfterUnbindObservable.add(() => { attach(); });
  attach();
  return {
    probe,
    get materials() { return applied; },
    get night() { return night; },
    get disposed() { return disposed; },
    refresh(isNight = night) {
      if (disposed || !probe.cubeTexture) return;
      night = !!isNight;
      detach();
      probe.clearColor = new Color4(night ? 0.028 : 0.58, night ? 0.045 : 0.64, night ? 0.085 : 0.68, 1);
      probe.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
      try { probe.cubeTexture.resetRefreshCounter(); } catch { /* ignore */ }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      try {
        probe.cubeTexture.onBeforeRenderObservable.remove(onBeforeFace);
        probe.cubeTexture.onAfterUnbindObservable.remove(onAfterCube);
      } catch { /* ignore */ }
      detach();
      // Babylon fills in the probe's irradiance asynchronously; let it land first.
      const pending = probe.cubeTexture._texture?._sphericalPolynomialPromise, free = () => probe.dispose();
      if (pending) pending.then(() => setTimeout(free), free); else free();
    },
  };
}

// Sun shafts: a radial march over the HDR frame towards the sun. Runs on both
// backends and needs no second scene render.
Effect.ShadersStore['gaShaftsFragmentShader'] = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec4 uSun;
uniform vec3 uTint;
void main() {
  vec4 c = texture2D(textureSampler, vUV);
  float glow = 0.0;
  if (uSun.z > 0.001) {
    vec2 d = (uSun.xy - vUV) / 22.0; vec2 p = vUV + d * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float w = 1.0;
    for (int i = 0; i < 22; i++) {
      vec3 s = texture2DLodEXT(textureSampler, clamp(p, 0.001, 0.999), 0.0).rgb;
      glow += clamp(dot(s, vec3(0.33)) - 1.05, 0.0, 2.2) * w; w *= 0.945; p += d;
    }
    vec2 q = (uSun.xy - vUV) * vec2(uSun.w, 1.0);
    glow *= uSun.z * 0.05 * exp(-dot(q, q) * 2.4);
  }
  gl_FragColor = vec4(c.rgb + uTint * glow, c.a);
}`;
export function createGodRays(scene, camera, engine) {
  const pp = new PostProcess('gaShafts', 'gaShafts', ['uSun', 'uTint'], null, 1, camera, Texture.BILINEAR_SAMPLINGMODE, engine, false, null, Constants.TEXTURETYPE_HALF_FLOAT);
  pp.samples = 4;
  const sun = new Vector4(0.5, 0.5, 0, 1.7), tint = new Color3(1, 0.85, 0.6), at = new Vector3();
  pp.onApply = (fx) => { fx.setVector4('uSun', sun); fx.setColor3('uTint', tint); };
  return {
    post: pp,
    update(sunDir, { night = 0, storm = 0, camera: cam = camera, sunColor } = {}) {
      at.copyFrom(cam.globalPosition).addInPlace(sunDir.scale(2000));
      const p = Vector3.TransformCoordinates(at, scene.getTransformMatrix()), fwd = Vector3.Dot(cam.getForwardRay(1).direction, sunDir);
      const edge = Math.max(Math.abs(p.x), Math.abs(p.y));
      sun.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, fwd > 0 ? Math.max(0, 1.5 - edge) * Math.min(1, fwd * 2) * (1 - night) * (1 - storm * 0.8) : 0, engine.getAspectRatio(cam));
      if (sunColor) tint.copyFrom(sunColor);
    },
    dispose() { pp.dispose(); },
  };
}
