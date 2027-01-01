// Runtime image-based lighting probes for ports, plus screen-space sun
// shafts. A port probe captures the actual town
// into a 128px cube once on entry and again at dusk, and feeds it to every PBR
// material in that town.
import {
  ReflectionProbe, RenderTargetTexture, Vector3, Vector4, Color4, Color3, Texture,
  PostProcess, Effect, Constants, Matrix,
} from '@babylonjs/core';
import { noiseTexture } from './atmosphere.js';

export function createTownGI(scene, portVisual, { night = false } = {}) {
  if (!portVisual?.root) return null;
  const probe = new ReflectionProbe(`gi_${portVisual.layout.portId}_${Date.now()}`, 128, scene, true);
  const pos = portVisual.root.position;
  probe.position = new Vector3(pos.x, 12, pos.z);
  probe.renderList = portVisual.root.getChildMeshes().filter((m) => m.isVisible && !m.name.startsWith('sky') && !m.gaFlora);
  probe.clearColor = new Color4(night ? 0.028 : 0.58, night ? 0.045 : 0.64, night ? 0.085 : 0.68, 1);
  probe.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  probe.cubeTexture.gammaSpace = true;
  // A captured cube is upside down, and the engine has a separate shader to turn it over: every material in town would be
  // built twice, with and without. Turned over in its matrix instead, the town uses the shaders it has already.
  probe.cubeTexture.coordinatesMode = Texture.CUBIC_MODE; const over = Matrix.Scaling(1, -1, 1);
  probe.cubeTexture.getReflectionTextureMatrix = () => over;
  const materials = new Set();
  for (const mesh of probe.renderList) if (mesh.material) materials.add(mesh.material);
  const originals = new Map();
  let applied = 0;
  let attached = false;
  let disposed = false;
  let held = false;
  // Changing one material's reflection sends the engine round every mesh in the scene to say so. Fifty change together here: they are told in one round.
  function together(change) {
    for (const m of materials) m._blockDirtyMechanism = true;
    try { change(); } finally { for (const m of materials) m._blockDirtyMechanism = false; }
    for (const mesh of scene.meshes) if (mesh.material && materials.has(mesh.material)) for (const sub of mesh.subMeshes || []) for (const w of sub._drawWrappers || []) w?.defines?.markAsTexturesDirty?.();
  }
  function attach() { if (!(disposed || attached || held)) together(takeUp); }
  function detach() { if (attached) together(letGo); }
  function takeUp() {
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
  function letGo() {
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
    /** Let go of the materials, or take them up again. Towns share them, and so do rooms: only the town in view may lend its reflections. */
    hold(on) { if (held === on) return; held = on; if (on) detach(); else attach(); },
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
uniform vec4 uDive;   // depth, daylight, time, aspect * tan(fov/2)
uniform vec4 uDiveF;  // forward, tan(fov/2)
uniform vec4 uDiveR;  // right, camera x
uniform vec4 uDiveU;  // up, camera z
uniform vec4 uDiveS;  // direction to the sun under water
uniform sampler2D noiseTex;
float dn(vec2 p) { return texture2DLodEXT(noiseTex, p / 256.0, 0.0).r; }
void main() {
  if (uDive.x > 0.0) {
    float t = uDive.z; vec2 w = vec2(sin(vUV.y * 21.0 + t * 1.3) + sin(vUV.x * 13.0 - t), cos(vUV.x * 19.0 + t * 1.1)) * 0.0011;
    vec3 s = texture2DLodEXT(textureSampler, clamp(vUV + w, 0.001, 0.999), 0.0).rgb;
    vec2 n = vUV * 2.0 - 1.0; vec3 ray = normalize(uDiveF.xyz + uDiveR.xyz * n.x * uDive.w + uDiveU.xyz * n.y * uDiveF.w);
    // Shafts: walk the view ray, asking at each step what light the waves let down.
    float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), sum = 0.0;
    for (int i = 0; i < 16; i++) {
      float d = 0.8 + (float(i) + j) * 1.7, below = uDive.x - ray.y * d; if (below < 0.0) break;
      vec2 at = vec2(uDiveR.w, uDiveU.w) + ray.xz * d + uDiveS.xz / uDiveS.y * below;
      float a = dn(at * 0.55 + t * 0.35), b = dn(at * 0.9 - t * 0.28 + 40.0); sum += smoothstep(0.50, 0.86, a * 0.6 + b * 0.5) * exp(-d * 0.055 - below * 0.07);
    }
    float toSun = max(dot(ray, uDiveS.xyz), 0.0);
    s += vec3(0.16, 0.50, 0.52) * sum * uDive.y * (0.045 + 0.13 * toSun * toSun);
    // Drifting motes.
    for (int i = 1; i < 4; i++) { float d = float(i) * 0.9; vec3 q = ray * d; vec2 g = vec2(dot(q, uDiveR.xyz) + uDiveR.w * 0.6 + uDiveU.w * 0.6, q.y - uDive.x) * 5.0 + vec2(t * 0.10, t * 0.06) + float(i) * 17.3, f = fract(g) - 0.5; float h = fract(sin(dot(floor(g), vec2(12.9898, 78.233))) * 43758.5453); s += vec3(0.22, 0.34, 0.34) * smoothstep(0.045, 0.0, length(f + (h - 0.5) * 0.6)) * step(0.72, h) * (0.15 + uDive.y) * 0.55; }
    s *= 1.0 - dot(n, n) * 0.20;
    gl_FragColor = vec4(s, 1.0); return;
  }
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
  const pp = new PostProcess('gaShafts', 'gaShafts', ['uSun', 'uTint', 'uDive', 'uDiveF', 'uDiveR', 'uDiveU', 'uDiveS'], ['noiseTex'], 1, camera, Texture.BILINEAR_SAMPLINGMODE, engine, false, null, Constants.TEXTURETYPE_HALF_FLOAT);
  pp.samples = 4;
  const sun = new Vector4(0.5, 0.5, 0, 1.7), tint = new Color3(1, 0.85, 0.6), at = new Vector3();
  const water = Object.fromEntries(['uDive', 'uDiveF', 'uDiveR', 'uDiveU', 'uDiveS'].map((k) => [k, new Vector4(0, 0, 0, 0)])), low = new Vector3(0, 1, 0), noise = noiseTexture(scene);
  pp.onApply = (fx) => { fx.setVector4('uSun', sun); fx.setColor3('uTint', tint); for (const k in water) fx.setVector4(k, water[k]); fx.setTexture('noiseTex', noise); };
  return {
    post: pp,
    /** Under the surface: { depth, light, camera, time }, or null once the camera is dry. */
    dive(o) {
      if (!o) { water.uDive.x = 0; return; }
      const cam = o.camera, f = cam.getDirection(Vector3.Forward()), r = cam.getDirection(Vector3.Right()), u = cam.getDirection(Vector3.Up()), tan = Math.tan(cam.fov / 2), at = cam.globalPosition;
      water.uDive.set(o.depth, o.light, o.time, tan * engine.getAspectRatio(cam)); water.uDiveF.set(f.x, f.y, f.z, tan); water.uDiveR.set(r.x, r.y, r.z, at.x); water.uDiveU.set(u.x, u.y, u.z, at.z); water.uDiveS.set(low.x, low.y, low.z, 0);
    },
    update(sunDir, { night = 0, storm = 0, camera: cam = camera, sunColor } = {}) {
      at.copyFrom(cam.globalPosition).addInPlace(sunDir.scale(2000));
      const p = Vector3.TransformCoordinates(at, scene.getTransformMatrix()), fwd = Vector3.Dot(cam.getForwardRay(1).direction, sunDir);
      const edge = Math.max(Math.abs(p.x), Math.abs(p.y));
      sun.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, fwd > 0 ? Math.max(0, 1.5 - edge) * Math.min(1, fwd * 2) * (1 - night) * (1 - storm * 0.8) : 0, engine.getAspectRatio(cam));
      if (sunColor) tint.copyFrom(sunColor);
      low.set(sunDir.x / 1.33, 1, sunDir.z / 1.33); low.y = Math.sqrt(Math.max(0.3, 1 - low.x * low.x - low.z * low.z));
    },
    dispose() { pp.dispose(); },
  };
}
