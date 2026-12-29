// Babylon bootstrap: WebGPU where available, WebGL2 fallback, adaptive quality,
// lighting, fog, shadow and post-processing. Everything else (ocean, sky,
// ships, towns) attaches to the scene created here.
import { createEnvironment } from './materials.js';
import { sortCasters } from './shade.js';
import { steadyDepth } from './depth.js';
import {
  Engine, Scene, Vector3, Color3, Color4, HemisphericLight, DirectionalLight,
  ShadowGenerator, CascadedShadowGenerator, ArcRotateCamera, DefaultRenderingPipeline, GlowLayer, ImageProcessingConfiguration, ColorCurves, SubMesh, Effect,
} from '@babylonjs/core';
// A compiled shader is kept when the last thing using it goes: a room left and entered again would build it all over.
Effect.PersistentMode = true;
// WebGPU needs these two to translate shaders. The engine would fetch them from its maker's server; carried with the game, it plays without the internet.
import glslangJs from '@babylonjs/core/assets/glslang/glslang.js?url';
import glslangWasm from '@babylonjs/core/assets/glslang/glslang.wasm?url';
import twgslJs from '@babylonjs/core/assets/twgsl/twgsl.js?url';
import twgslWasm from '@babylonjs/core/assets/twgsl/twgsl.wasm?url';

// Every town's light probe takes six render passes, whose numbers are never used again. When one is let go the engine writes an empty
// place at its number in every mesh there is, and those lists only grow: tens of megabytes in an evening ashore. A mesh that never drew the pass has nothing to forget.
const forget = SubMesh.prototype._removeDrawWrapper;
SubMesh.prototype._removeDrawWrapper = function (id, ...rest) { if (id < this._drawWrappers.length || id < this._currentMaterials.length) forget.call(this, id, ...rest); };

/** WebGPU remembers how it bound every mesh it ever drew, long after the mesh is gone. Past this many it starts afresh; what is being drawn keeps its own. */

export function trimBindings(cache, most = 12000) { if (cache && cache.NumBindGroupsCreatedTotal > most) { cache.ResetCache(); return true; } return false; }

/** Every compiled shader keeps half a dozen drafts of its own text, two thirds of a megabyte for one coat of paint. One copy is enough to begin again if the graphics card is lost; returns how many were lightened. */
export function shedDrafts(engine) {
  let n = 0; for (const e of Object.values(engine._compiledEffects || {})) { if (e.__lean || !e.isReady?.()) continue; e.__lean = true; n++;
    e._vertexSourceCodeBeforeMigration = e._fragmentSourceCodeBeforeMigration = e._rawVertexSourceCode = e._rawFragmentSourceCode = ''; if (e._pipelineContext?.sources && e._fragmentSourceCode) e._pipelineContext.sources = undefined; }
  return n;
}

/** This browser can draw with neither WebGPU nor WebGL2. */
export class NoGraphics extends Error { constructor(why) { super(why); this.name = 'NoGraphics'; } }

/** New materials, about to be drawn: light them for six lamps, let them speak up again, and refresh whatever wears them in one pass. */
export function introduce(scene, fresh) {
  const set = new Set(fresh); for (const m of set) { if (m.maxSimultaneousLights === 4) m.maxSimultaneousLights = 6; m._blockDirtyMechanism = false; }
  for (const mesh of scene.meshes) if (mesh.material && (set.has(mesh.material) || mesh.material.subMaterials)) for (const sub of mesh.subMeshes || []) for (const w of sub._drawWrappers || []) w?.defines?.markAllAsDirty?.();
}

/** Meshes worth the engine's attention this frame: all that are enabled, and `warm` of the rest by rotation. */
export function candidates(scene, warm = 24) {
  const live = { data: [], length: 0 }; let next = 0;
  return () => {
    const all = scene.meshes, n = all.length, d = live.data; let k = 0; const from = next < n ? next : 0, to = from + warm; next = to;
    for (let i = 0; i < n; i++) { const m = all[i]; if ((i >= from && i < to) || m.isEnabled()) d[k++] = m; }
    d.length = live.length = k; return live;
  };
}

export function autoQualityFor(backend) {
  return backend === 'webgpu' ? 'high' : 'medium';
}

/** Some drivers give a device and then refuse to take a drawn canvas into a texture, which half the game is painted with. Better to know before the first sail is cut. */
export async function takesCanvases(device, doc = document) {
  const c = doc.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#c93'; x.fillRect(0, 0, 512, 512);
  const t = device.createTexture({ size: [512, 512], format: 'rgba8unorm', usage: 0x02 | 0x04 | 0x10 }); device.pushErrorScope('validation'); // to be copied into, read, and drawn to
  try { device.queue.copyExternalImageToTexture({ source: c }, { texture: t }, [512, 512]); return !(await device.popErrorScope()); } catch { await device.popErrorScope().catch(() => {}); return false; } finally { t.destroy(); }
}

/** Solid things are drawn before the ground, the ground before the sea, and the sky last of all, so that what is hidden is never painted. */
export const layerOf = (name) => name.startsWith('skyDome') ? 3 : name.startsWith('ocean') ? 2 : /^(island_|plug_|far_land_|terrain)/.test(name) ? 1 : 0;
const layers = new WeakMap(), layer = (m) => { let k = layers.get(m); if (k === undefined) layers.set(m, k = layerOf(m.name)); return k; };
export function drawFirst(a, b) { const m = a.getMesh(), n = b.getMesh(); return layer(m) - layer(n) || (m.material?.uniqueId ?? 0) - (n.material?.uniqueId ?? 0) || m.uniqueId - n.uniqueId; }
/** Leaves and other cut-out things: beds of plants after the rest, the near ones before the far (`gaSlot`, foliage.js). */
export function nearFirst(a, b) { const m = a.getMesh(), n = b.getMesh(); return (m.gaSlot ?? -1) - (n.gaSlot ?? -1) || (m.material?.uniqueId ?? 0) - (n.material?.uniqueId ?? 0) || m.uniqueId - n.uniqueId; }

/** WebGPU worked out by the processor instead of the card: right, and a hundred times too slow. WebGL2 on the card is far better. */
export const isPainted = (adapter) => !!(adapter?.isFallbackAdapter || adapter?.info?.isFallbackAdapter || /swiftshader|llvmpipe|lavapipe|basic render/i.test(`${adapter?.info?.vendor} ${adapter?.info?.architecture} ${adapter?.info?.device} ${adapter?.info?.description}`));

export async function createRenderer(canvas, { quality = 'auto' } = {}) {
  let engine = null;
  let backend = 'webgl2';
  const wantWebGPU = quality !== 'low' && typeof navigator !== 'undefined' && navigator.gpu;
  if (wantWebGPU) {
    let gpu = null;
    try {
      // Probe for an adapter first: `navigator.gpu` can exist on a machine
      // with no usable WebGPU adapter, and constructing WebGPUEngine in that
      // case logs a fatal error before we can fall back to WebGL2.
      const ask = (how) => Promise.race([navigator.gpu.requestAdapter?.(how), new Promise((_, no) => setTimeout(() => no(new Error('no answer from WebGPU')), 6000))]);
      const adapter = (await ask()) || (await ask({ powerPreference: 'high-performance' }));
      if (!adapter) throw new Error('No WebGPU adapter');
      if (isPainted(adapter)) throw new Error('only a software WebGPU adapter');
      const { WebGPUEngine } = await import('@babylonjs/core/Engines/webgpuEngine');
      gpu = new WebGPUEngine(canvas, { antialias: true, stencil: true, adaptToDeviceRatio: true });
      await Promise.race([
        gpu.initAsync({ jsPath: glslangJs, wasmPath: glslangWasm }, { jsPath: twgslJs, wasmPath: twgslWasm }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('WebGPU init timeout')), 4000)),
      ]);
      if (!await takesCanvases(gpu._device)) throw new Error('the driver will not copy a canvas');
      // Cached per-draw bind groups: roughly halves CPU cost per draw call.
      gpu.compatibilityMode = false;
      const { WebGPUCacheBindGroups } = await import('@babylonjs/core/Engines/WebGPU/webgpuCacheBindGroups'); gpu.onEndFrameObservable.add(() => trimBindings(WebGPUCacheBindGroups));
      engine = gpu;
      backend = 'webgpu';
    } catch (err) {
      console.info('[render] WebGPU unavailable, falling back to WebGL2:', err?.message);
      try { gpu?.dispose?.(); } catch { /* ignore cleanup errors */ }
      engine = null;
      if (gpu && canvas.replaceWith) { const fresh = canvas.cloneNode(false); canvas.replaceWith(fresh); canvas = fresh; } // a canvas once promised to WebGPU will not give WebGL a context
    }
  }
  if (!engine) {
    try { engine = new Engine(canvas, true, {
      preserveDrawingBuffer: false, stencil: true, antialias: true,
      powerPreference: 'high-performance', adaptToDeviceRatio: true,
      doNotHandleContextLost: false,
    }); } catch (err) { throw new NoGraphics(err?.message || String(err)); }
    if (engine.webGLVersion < 2) { engine.dispose(); throw new NoGraphics('Only WebGL 1 is available'); }
  }
  let frames = 0; engine.onEndFrameObservable.add(() => { if (++frames % 300 === 0) shedDrafts(engine); });
  const scene = new Scene(engine);
  scene.setRenderingOrder(0, drawFirst, nearFirst, null);
  scene.autoClear = true;
  scene.autoClearColor = true;
  scene.autoClearDepthAndStencil = true;
  scene.clearColor = new Color4(0.16, 0.27, 0.36, 1);
  scene.ambientColor = new Color3(0.16, 0.19, 0.22);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.00011;
  scene.fogColor = new Color3(0.74, 0.74, 0.68);
  const env = createEnvironment(scene);
  const ip = scene.imageProcessingConfiguration;
  ip.toneMappingEnabled = true;
  ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  ip.exposure = 1.22;
  ip.contrast = 1.14;
  const curves = new ColorCurves();
  curves.globalSaturation = 14; curves.shadowsHue = 220; curves.shadowsDensity = 14; curves.highlightsHue = 38; curves.highlightsDensity = 18;
  ip.colorCurves = curves; ip.colorCurvesEnabled = true;
  // Dithering avoids banding in the golden-hour sky/haze gradient on PBR
  // materials; sky/ocean are custom shaders and grade themselves.
  ip.ditheringEnabled = true;

  const camera = new ArcRotateCamera('playerCamera', -Math.PI / 2, 1.18, 38, new Vector3(0, 6, 0), scene);
  camera.minZ = 0.4;
  camera.maxZ = 12000;
  steadyDepth(scene, camera, engine);
  camera.lowerBetaLimit = 0.15;
  camera.upperBetaLimit = 1.52;
  camera.lowerRadiusLimit = 6;
  camera.upperRadiusLimit = 600;
  camera.wheelPrecision = 2.2;
  camera.panningSensibility = 0;
  camera.fov = 0.92;
  camera.attachControl(canvas, true);
  // Babylon cancels pointer presses by default, and a cancelled press never becomes the mousedown the game listens for.
  scene.preventDefaultOnPointerDown = false; scene.preventDefaultOnPointerUp = false;

  const hemi = new HemisphericLight('hemi', new Vector3(0.3, 1, -0.2), scene);
  hemi.intensity = 0.82;
  hemi.diffuse = new Color3(0.66, 0.79, 1);
  hemi.groundColor = new Color3(0.30, 0.25, 0.18);

  const sun = new DirectionalLight('sun', new Vector3(-0.4, -1, -0.3), scene);
  sun.intensity = 1.72;
  sun.diffuse = new Color3(1, 0.84, 0.62);
  sun.position = new Vector3(200, 400, 200);
  // Casters outlive the generator so quality changes keep them.
  const casters = new Set();
  const createShadows = () => {
    const generator = new CascadedShadowGenerator(2048, sun, false, camera);
    generator.numCascades = 2;
    generator.shadowMaxZ = 95;
    generator.lambda = 0.55; // the sharp near layer reaches 25 m, so people across a square keep their shadows
    generator.stabilizeCascades = true;
    generator.cascadeBlendPercentage = 0.06;
    generator.usePercentageCloserFiltering = true;
    generator.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    generator.bias = 0.0008; generator.normalBias = 0.02; // bias is a share of the layer’s depth: 4 cm in the near one, 17 in the far. At 0.0022 shadows began a hand’s breadth from the boots
    generator.transparencyShadow = false;
    for (const c of casters) if (!c.isDisposed()) generator.addShadowCaster(c, false);
    return generator;
  };
  const shadows = createShadows(), sorted = sortCasters(shadows);

  // Glow is the single largest per-frame cost on mid-range GPUs when run at
  // full resolution. Render its intermediate target at 0.4x and a small blur
  // kernel; it stays subtle and off on low/medium presets.
  const glow = new GlowLayer('glow', scene, { mainTextureRatio: 0.25, blurKernelSize: 8 });
  glow.intensity = 0.28;
  // Only emissive meshes (lanterns, lit windows, muzzle flashes, gallery glass)
  // need to enter the glow pass. By default GlowLayer re-renders the entire
  // scene into its target (~1.5 ms/frame at 1080p WebGPU); restricting it to
  // lit materials keeps the bloom while drawing a handful of meshes.
  glow.setExcludedByDefault(true);
  const glowIncluded = new Set();
  const considerGlow = (mesh) => {
    const mat = mesh?.material;
    if (!mat) return;
    const e = mat.emissiveColor;
    const lit = !!mat.emissiveTexture || (e && Math.max(e.r, e.g, e.b) > 0.05);
    if (lit) {
      if (!glowIncluded.has(mesh.uniqueId)) { glowIncluded.add(mesh.uniqueId); glow.addIncludedOnlyMesh(mesh); }
    } else if (glowIncluded.has(mesh.uniqueId)) {
      glowIncluded.delete(mesh.uniqueId); glow.removeIncludedOnlyMesh(mesh);
    }
  };
  for (const m of scene.meshes) considerGlow(m);
  scene.onNewMeshAddedObservable.add((mesh) => {
    considerGlow(mesh);
    mesh.onMaterialChangedObservable?.add?.(() => considerGlow(mesh));
  });
  glow.isEnabled = false;

  // The DefaultRenderingPipeline in Babylon 9 can leave scene.autoClear
  // disabled after a rebuild, producing a stale framebuffer in some drivers.
  // We prefer the engine's MSAA and a clean, always-cleared backbuffer.
  let pipeline = null;
  // HDR scene -> sun shafts -> bloom -> filmic tone map -> FXAA. Low renders
  // straight to the backbuffer with tone mapping inside each material.
  const buildPipeline = () => {
    const p = new DefaultRenderingPipeline('gaPost', true, scene, [camera]);
    p.samples = 4;
    p.bloomEnabled = true; p.bloomThreshold = 1.05; p.bloomWeight = 0.28; p.bloomKernel = 56; p.bloomScale = 0.4;
    p.fxaaEnabled = true;
    p.imageProcessingEnabled = true;
    p.imageProcessing.imageProcessingConfiguration = ip;
    scene.autoClear = scene.autoClearDepthAndStencil = true;
    return p;
  };

  // Particles would otherwise be drawn before the (blended) sea and vanish under it.
  scene.setRenderingAutoClearDepthStencil(1, false);
  scene.onNewParticleSystemAddedObservable?.add((p) => { p.renderingGroupId = 1; });
  // Sun, sky and four lamps. The engine's own notice of a new material comes a tick late, after it may have been
  // drawn: it would compile for four lights and again for six, a fifth of a second each time.
  const fresh = [], enrol = scene.addMaterial; scene.addMaterial = function (m) { enrol.call(this, m); m._blockDirtyMechanism = true; fresh.push(m); };
  scene.onBeforeRenderObservable.add(() => { if (fresh.length) introduce(scene, fresh.splice(0)); });
  // (Every setting of a new material would send the engine round all six thousand meshes to tell them. It keeps quiet until drawn, then tells them once.)
  // A town holds six thousand meshes with some seven hundred showing. The engine would ask every one whether it is ready
  // before asking whether it is on, so it is given the ones that are on, and a few of the others in turn to keep them warm.
  scene.getActiveMeshCandidates = candidates(scene);
  scene.__gaSun = sun; // foliage translucency reads the live sun
  // Scenery materials never change from frame to frame, so their uniforms are
  // left alone; one is thawed each frame to pick up lamps, fog and window glow.
  const STATIC = /^(arch_|prop|merged|town|rock|foliage|flora)/; let turn = 0, known = 0, still = [], lamps = 0, hold = 0;
  scene.onLightRemovedObservable.add(() => { hold = 4; }); scene.onNewLightAddedObservable.add(() => { hold = 4; });
  const thaw = () => {
    if (scene.materials.length !== known) { known = scene.materials.length; still = scene.materials.filter((m) => STATIC.test(m.name)); }
    // A lamp coming or going rebuilds light buffers: let everything rebind.
    if (scene.lights.length !== lamps) { lamps = scene.lights.length; hold = 4; }
    if (!still.length) return;
    if (hold > 0) { hold--; for (const m of still) m.checkReadyOnlyOnce = false; if (!hold) for (const m of still) m.checkReadyOnlyOnce = true; return; }
    // (freeze() itself walks every mesh in the scene; the flag is all we need.)
    still[turn % still.length].checkReadyOnlyOnce = true; turn++; still[turn % still.length].checkReadyOnlyOnce = false;
  };
  // Only things switched on are worth testing against the view.
  const awake = { data: [], length: 0 }; let look = 0;
  scene.getActiveMeshCandidates = () => {
    if (look-- <= 0 || awake.total !== scene.meshes.length) {
      look = 12; awake.total = scene.meshes.length; awake.data.length = 0;
      for (const m of scene.meshes) if (m.isEnabled() || m._gaBlink) awake.data.push(m);
      awake.length = awake.data.length;
    }
    return awake;
  };
  const renderer = {
    /** Something large was just shown or hidden: look again this frame. */
    wake() { look = 0; },
    addCasters(list) {
      for (const m of list) if (m && !casters.has(m)) { casters.add(m); shadows.addShadowCaster(m, false); }
    },
    // Replaces the group of casters registered under a key.
    casterGroups: new Map(),
    setCasters(key, list) {
      const next = new Set(list.filter((m) => m && !m.isDisposed?.())), prev = renderer.casterGroups.get(key) || new Set();
      for (const m of prev) if (!next.has(m)) { casters.delete(m); shadows.removeShadowCaster(m, false); }
      for (const m of next) if (!prev.has(m)) { casters.add(m); shadows.addShadowCaster(m, false); }
      renderer.casterGroups.set(key, next);
    },
    engine, scene, camera, sun, hemi, shadows, glow, pipeline, backend, env,
    quality: 'high',
    glowWanted: true,
    autoQuality() { return autoQualityFor(backend); },
    applyQuality(level) {
      renderer.quality = level; hold = 6; look = 0;

      const scale = { low: 0.6, medium: 0.8, high: 1 }[level] ?? 1;
      engine.setHardwareScalingLevel(1 / scale);
      scene.fogDensity = level === 'low' ? 0.00024 : 0.00011;
      // Keep the glow layer available on high (low-res target) for emissive
      // lanterns/glints, but leave it off on low/medium where it costs frames.
      glow.isEnabled = false; // HDR bloom covers emissive glow
      renderer.hdr = level !== 'low';
      if (renderer.hdr && !pipeline) pipeline = renderer.pipeline = buildPipeline();
      else if (!renderer.hdr && pipeline) { pipeline.dispose(); pipeline = renderer.pipeline = null; ip.applyByPostProcess = false; scene.autoClear = true; }
      // The shadow map is never disposed: frozen scenery and its shaders hold on to it. On low it goes blank instead.
      const map = shadows.getShadowMap(); map.getCustomRenderList = level === 'low' ? () => [] : sorted; map.refreshRate = level === 'low' ? 60 : renderer.shadowsRest ? 2 : 1;
    },
    /** Ashore the shadow maps are drawn every second frame: nobody there moves far in a sixtieth of a second, and the woods need the time. */
    restShadows(on) { if (!!renderer.shadowsRest === on) return; renderer.shadowsRest = on; if (renderer.quality !== 'low') shadows.getShadowMap().refreshRate = on ? 2 : 1; },
    setQuality: (level) => renderer.applyQuality(level),
    setGlow: (v) => { renderer.glowWanted = !!v; if (pipeline) pipeline.bloomEnabled = !!v; },
    resize() { engine.resize(); },
    render() { thaw(); scene.render(); },
    dispose() { scene.dispose(); engine.dispose(); },
  };
  renderer.applyQuality(quality === 'auto' ? renderer.autoQuality() : quality);
  window.addEventListener('resize', () => engine.resize());
  return renderer;
}

// Adaptive quality by measured frame time. Never drops below 30 fps target.
export class QualityController {
  constructor(renderer, { target = 60, floor = 30 } = {}) {
    this.renderer = renderer;
    this.target = target;
    this.floor = floor;
    this.samples = [];
    this.level = renderer.quality || 'high';
    this.timer = 0;
  }
  update(dt) {
    this.samples.push(dt);
    if (this.samples.length > 90) this.samples.shift();
    this.timer += dt;
    if (this.timer < 2.5) return this.level;
    this.timer = 0;
    // The typical frame, not the average: one long hitch while a town loads is not a slow machine.
    const fps = 1 / [...this.samples].sort((a, b) => a - b)[this.samples.length >> 1];
    this.slow = fps < 48 ? (this.slow || 0) + 1 : 0;
    if (this.slow >= 2 && this.level !== 'low') {
      this.slow = 0;
      this.level = this.level === 'high' ? 'medium' : 'low';
      this.renderer.setQuality(this.level);
    } else if (fps > 58 && this.level !== 'high' && this.samples.length > 60) {
      this.level = this.level === 'low' ? 'medium' : 'high';
      this.renderer.setQuality(this.level);
    }
    return this.level;
  }
}

export function colorFromHex(hex, alpha = 1) {
  return Color4.FromHexString(hex.length === 7 ? hex + 'ff' : hex);
}
export function c3(hex) { return Color3.FromHexString(hex); }
