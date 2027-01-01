// Sky, sun, moon, stars, volumetric-looking clouds and weather. A single dome
// shader does gradient, sun glow, layered fBm clouds, stars, lightning flashes
// and storm darkening; particle systems add rain and spray. Lighting is driven
// from the same solar model so ocean, ships and towns stay consistent.
import {
  MeshBuilder, ShaderMaterial, Effect, Vector3, Vector4, Color3, Color4,
  ParticleSystem, DynamicTexture, Texture, TransformNode, StandardMaterial,
} from '@babylonjs/core';
import { flagsAtNight } from './flags.js';
import { ATMOS_GLSL, ATMOS_UNIFORMS, noiseTexture } from './atmosphere.js';

Effect.ShadersStore['gaSkyVertexShader'] = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}
`;

Effect.ShadersStore['gaSkyFragmentShader'] = `
precision highp float;
varying vec3 vDir;
uniform vec3 cloudColor;
uniform float cloudCover;
uniform float time;
uniform float flash;
uniform float uSteps;
uniform vec4 uHaze; // what the land fades into, and how thick it is
${ATMOS_GLSL}
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 uv = (i.xy + vec2(37.0, 17.0) * i.z + f.xy + 0.5) / 256.0;
  vec2 r = texture2DLodEXT(noiseTex, uv, 0.0).rg;
  return mix(r.x, r.y, f.z);
}
const float LO = 850.0, HI = 2300.0;
// detail is the ray step in metres (0 = shape only): noise finer than the step
// would only speckle, so each octave bows out before that.
float cloudDensity(vec3 p, float detail) {
  float h = (p.y - LO) / (HI - LO);
  if (h < 0.0 || h > 1.0) return 0.0;
  vec3 q = p * 0.00062 + vec3(time * 0.006, 0.0, time * 0.0035);
  float region = texture2DLodEXT(noiseTex, q.xz * 0.0021 + 0.31, 0.0).b;
  float n = n3(q * vec3(1.0, 1.35, 1.0)) * 0.55 + n3(q * 2.6 + 5.1) * 0.28;
  float e1 = detail > 0.5 ? 1.0 - smoothstep(160.0, 420.0, detail) : 0.0, e2 = detail > 0.5 ? 1.0 - smoothstep(45.0, 130.0, detail) : 0.0;
  n += 0.085; if (e1 > 0.01) n += (n3(q * 6.8) - 0.5) * 0.115 * e1; if (e2 > 0.01) n += (n3(q * 17.0) - 0.5) * 0.055 * e2;
  // Flat condensation base, billowing tops.
  float shape = smoothstep(0.0, 0.07 + min(detail * 0.0006, 0.12), h) * (1.0 - smoothstep(0.25 + region * 0.35, 1.0, h));
  float cover = mix(0.66, 0.30, cloudCover) - region * 0.12;
  return clamp((n * shape - cover) * 4.6, 0.0, 1.0);
}
void main() {
  vec3 dir = normalize(vDir);
  vec3 col = atmosphere(dir);
  float sd = max(dot(dir, sunDir), 0.0);
  float sunVis = smoothstep(-0.05, 0.02, sunDir.y) * (1.0 - storm);
  vec3 disc = sunColor * (smoothstep(0.99986, 0.99994, sd) * 26.0 + pow(sd, 900.0) * 1.6) * sunVis;
  if (night > 0.02 && dir.y > 0.0) {
    vec2 sp = vec2(atan(dir.z, dir.x), asin(clamp(dir.y, -1.0, 1.0))) * 90.0;
    vec2 c = floor(sp); vec2 r = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453);
    float star = step(0.90, r.x) * smoothstep(0.05 + 0.16 * fract(r.x * 57.0), 0.0, length(fract(sp) - 0.25 - 0.5 * r.yx)) * (0.6 + 0.4 * sin(time * 2.0 + r.y * 40.0));
    float band = exp(-abs(dir.y - 0.45 + dir.x * 0.5) * 6.0) * (0.4 + 0.6 * texture2DLodEXT(noiseTex, sp * 0.0012, 0.0).r);
    col += (vec3(0.75, 0.85, 1.0) * star * 0.7 + vec3(0.30, 0.34, 0.5) * band * 0.035) * night * (1.0 - storm) * smoothstep(0.0, 0.2, dir.y);
    // The moon rides opposite the sun.
    vec3 md = normalize(vec3(0.45, 0.33, 0.55)); float m = dot(dir, md);
    col += vec3(0.9, 0.93, 1.0) * (smoothstep(0.99955, 0.99970, m) * 1.6 * (0.7 + 0.3 * texture2DLodEXT(noiseTex, dir.xy * 0.9, 0.0).r) + pow(max(m, 0.0), 220.0) * 0.12) * night;
  }
  float trans = 1.0;
  if (dir.y > 0.012 && uSteps > 0.5) {
    float t0 = LO / dir.y, t1 = min(HI / dir.y, t0 + 5200.0), n = uSteps;
    float dt = (t1 - t0) / n;
    // Only part of a step: a whole one leaves a dotted comb along every cloud edge.
    float jit = 0.32 + 0.36 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 sum = vec3(0.0), MD = normalize(vec3(0.45, 0.33, 0.55)), L = night > 0.45 ? MD : normalize(vec3(sunDir.x, max(sunDir.y, 0.08), sunDir.z));
    vec3 amb = mix(zenith, horizon, 0.45) * 0.62 + cloudColor * 0.12;
    float phase = 0.55 + 0.9 * pow(sd, 5.0) + 1.8 * pow(sd, 28.0);
    float md2 = max(dot(dir, MD), 0.0), moonUp = smoothstep(0.45, 1.0, night);
    vec3 lightC = mix(sunColor * phase, vec3(0.050, 0.066, 0.098) * (0.55 + 1.1 * pow(md2, 6.0) + 3.2 * pow(md2, 40.0)), moonUp) * (1.0 - storm * 0.82); // the moon silvers the edges nearest to it
    float seen = 0.0;
    for (int i = 0; i < 22; i++) {
      if (float(i) >= n || trans < 0.03) break;
      float t = t0 + dt * (float(i) + jit); vec3 p = dir * t;
      float d = cloudDensity(p, max(dt, 1.0));
      if (d > 0.01) {
        float s = cloudDensity(p + L * 130.0, 0.0) * 0.9 + cloudDensity(p + L * 380.0, 0.0) * 1.3;
        float lit = exp(-s * 1.15) * 0.70 + exp(-s * 0.32) * 0.30, powder = 0.62 + 0.38 * (1.0 - exp(-d * 4.0));
        float hh = (p.y - LO) / (HI - LO);
        vec3 c = lightC * lit * powder * 1.25 + amb * (0.75 + 0.75 * hh);
        float a = 1.0 - exp(-d * dt * 0.0075);
        sum += c * a * trans; trans *= 1.0 - a; seen += t * a * trans;
      }
    }
    float far = smoothstep(0.012, 0.15, dir.y);
    // Wisps and cauliflower, cut once per pixel into what the march found.
    // Read on two shells about as far off as the cloud, one fading into the next: on a flat ceiling it would smear sideways towards the horizon.
    { float px = 1.0 / max(dir.y, 0.05), lt = log2(mix(LO, HI, 0.3) * px * 0.00062), l0 = floor(lt), lf = smoothstep(0.2, 0.8, lt - l0);
      vec3 drift = vec3(time * 0.006, 0.0, time * 0.0035), b0 = dir * exp2(l0) + drift, b1 = dir * exp2(l0 + 1.0) + drift;
      float w1 = mix(n3(b0 * 8.0), n3(b1 * 8.0), lf) - 0.5, w2 = (mix(n3(b0 * 19.0 + 3.7), n3(b1 * 19.0 + 3.7), lf) - 0.5) * (1.0 - smoothstep(7.0, 18.0, px)), w3 = (mix(n3(b0 * 43.0 + 9.1), n3(b1 * 43.0 + 9.1), lf) - 0.5) * (1.0 - smoothstep(4.0, 10.0, px));
      float w = w1 * 0.9 + w2 * 0.75 + w3 * 0.5, was = trans, edge = smoothstep(0.0, 0.12, 1.0 - trans);
      trans = clamp(trans - w * edge * (0.25 + 2.6 * was * (1.0 - was)), 0.0, 1.0); trans = mix(was, trans, 0.9);
      sum *= (1.0 - trans) / max(1.0 - was, 0.02) * (1.0 + w * 0.42); }
    sum += flash * vec3(1.6, 1.8, 2.4) * (1.0 - trans);
    // A storm shuts the sky with one low ceiling: rolls and pouches lit from the pale edge of the world, trailing rain.
    if (storm > 0.12) {
      float bow = 1.0 / (max(dir.y, 0.0) + 0.20); vec2 b = dir.xz * bow * 1.25 + vec2(time * 0.010, time * 0.006), side = vec2(0.6, 0.8);
      b += (vec2(n3(vec3(b * 0.9, 3.0 + time * 0.008)), n3(vec3(b * 0.9 + 9.0, 7.0))) - 0.5) * 0.7;
      float body = 0.0, relief = 0.0, amp = 0.52, fq = 0.75, reach = bow * 1.4;
      for (int i = 0; i < 6; i++) { // each octave bows out before it would shimmer
        float k = amp * (1.0 - smoothstep(26.0, 60.0, fq * reach)), a = n3(vec3(b * fq, float(i) * 5.0 + time * 0.012)), c = n3(vec3(b * fq + side * 0.30, float(i) * 5.0 + time * 0.012));
        body += (a - 0.5) * k; relief += (a - c) * k; amp *= 0.56; fq *= 2.13; b = vec2(0.8 * b.x - 0.6 * b.y, 0.6 * b.x + 0.8 * b.y);
      }
      // pouches hang from it: these have sides, so they stay round however low they are
      vec3 pd = dir * vec3(5.0, 8.0, 5.0) + vec3(time * 0.010, 0.0, time * 0.006);
      float pa = n3(pd) * 0.6 + n3(pd * 2.3 + 4.0) * 0.4, pb = n3(pd + vec3(0.0, 0.35, 0.0)) * 0.6 + n3(pd * 2.3 + vec3(4.0, 4.5, 4.0)) * 0.4;
      relief += (pb - pa) * 0.42; body += (pa - 0.5) * 0.30;
      float zl = dot(zenith, vec3(0.3, 0.5, 0.2)), hl = dot(horizon, vec3(0.3, 0.5, 0.2));
      float shade = clamp(0.44 + relief * 1.5 + body * 1.5, 0.0, 1.2);
      vec3 deck = mix(vec3(0.84, 0.99, 1.17) * zl * 0.62, vec3(0.94, 1.01, 1.06) * mix(hl, zl, 0.35) * 0.95, shade); deck += flash * vec3(1.2, 1.4, 1.9) * (0.6 + body);
      float shut = smoothstep(0.12, 0.62, storm); sum = mix(sum, deck, shut); trans *= 1.0 - shut;
    }
    // High cirrus.
    vec2 cu = dir.xz / (dir.y + 0.12) * 0.012 + time * 0.00002;
    float ci = texture2DLodEXT(noiseTex, cu * vec2(0.4, 1.4), 0.0).r * 0.5 + texture2DLodEXT(noiseTex, cu * vec2(1.1, 3.4) + 0.3, 0.0).r * 0.32 + texture2DLodEXT(noiseTex, cu * 7.0, 0.0).g * 0.18;
    col = mix(col, sunColor * 0.62 + horizon * 0.4, smoothstep(0.50, 0.86, ci) * 0.42 * far * (1.0 - storm) * (1.0 - night * 0.9));
    trans = mix(1.0, trans, far); sum *= far;
    col = (col + disc) * trans + sum;
  } else {
    col += disc;
    if (uSteps < 0.5 && dir.y > 0.012 && storm > 0.12) { // without clouds to march, a storm still puts a lid on the sky, stars and all
      vec2 b = dir.xz / (dir.y + 0.10) * 0.035 + time * 0.0004; float rolls = texture2DLodEXT(noiseTex, b * vec2(1.0, 1.7), 0.0).r * 0.65 + texture2DLodEXT(noiseTex, b * 3.1 + 0.4, 0.0).r * 0.35;
      vec3 w = vec3(0.3, 0.5, 0.2); col = mix(col, vec3(0.90, 1.0, 1.12) * mix(dot(zenith, w) * 0.62, dot(horizon, w) * 0.8, rolls), smoothstep(0.12, 0.62, storm) * smoothstep(0.012, 0.15, dir.y));
    }
  }
  if (storm > 0.12) { // curtains of rain under the far cloud
    float az = atan(dir.z, dir.x) * 7.0, veil = smoothstep(0.42, 0.75, n3(vec3(az, dir.y * 1.5 + az * 0.05, time * 0.01))) * smoothstep(0.24, 0.03, dir.y) * smoothstep(-0.02, 0.03, dir.y);
    col = mix(col, col * vec3(0.60, 0.64, 0.68), veil * smoothstep(0.12, 0.7, storm) * (0.75 + 0.25 * n3(vec3(az * 9.0, 0.0, 2.0))));
  }
  // Rain hangs between here and the ceiling as it does before the hills, or they stand out like cut paper.
  if (storm > 0.12) { float thick = 200.0 / max(dir.y, 0.02) * uHaze.w; col = mix(col, uHaze.rgb, (1.0 - exp(-thick * thick)) * smoothstep(0.12, 0.6, storm)); }
  col += vec3(0.8, 0.85, 1.0) * flash * 0.25;
  gl_FragColor = vec4(finishColor(col), 1.0);
}
`;

function mixC3(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return new Color3(a.r + (b.r - a.r) * k, a.g + (b.g - a.g) * k, a.b + (b.b - a.b) * k);
}

/** How the world is lit and seen between day (0) and full night (1). */
export function nightGrade(night, storm = 0) {
  const n = Math.max(0, Math.min(1, night)), q = n * n * (3 - 2 * n);
  return { env: 1 - 0.72 * q, saturation: 14 - 6 * q, shadows: -20 * q, midtones: -16 * q, density: 14 + 40 * q, blue: 34 * q * (1 - storm * 0.4) };
}

export class SkySystem {
  constructor(scene, { renderer } = {}) {
    this.scene = scene;
    this.renderer = renderer;
    this.time = 0;
    this.dome = MeshBuilder.CreateSphere('skyDome', { diameter: 9000, segments: 24, sideOrientation: 1 }, scene);
    this.dome.isPickable = false;
    this.dome.infiniteDistance = true;
    this.dome.applyFog = false;
    this.mat = new ShaderMaterial('skyMat', scene, {
      vertex: 'gaSky', fragment: 'gaSky',
      uniforms: ['worldViewProjection', 'cloudColor', 'cloudCover', 'time', 'flash', 'uSteps', 'uHaze', ...ATMOS_UNIFORMS],
      samplers: ['noiseTex'],
      attributes: ['position'],
      backFaceCulling: false,
      needAlphaBlending: false,
    }, scene);
    this.mat.setTexture('noiseTex', noiseTexture(scene));
    this.mat.setFloat('uSteps', 14); this.mat.setFloat('uLdr', 0);
    this.mat.setVector3('sunDir', new Vector3(0.4, 0.8, 0.3).normalize());
    this.mat.setColor3('zenith', new Color3(0.15, 0.36, 0.6));
    this.mat.setColor3('horizon', new Color3(0.68, 0.78, 0.82));
    this.mat.setColor3('cloudColor', new Color3(0.92, 0.94, 0.97));
    this.mat.setColor3('sunColor', new Color3(1, 0.9, 0.7));
    this.mat.setFloat('cloudCover', 0.35);
    this.mat.setFloat('time', 0);
    this.mat.setFloat('night', 0);
    this.mat.setFloat('flash', 0);
    this.mat.setFloat('storm', 0);
    this.dome.material = this.mat;

    this.sunLight = renderer?.sun;
    this.hemi = renderer?.hemi;
    this.stars = null;
    this.flash = 0;
    this._lightClock = 1;
    this._lastFogDensity = -1;
    this._rain = null;
    this._spray = null;
    this._haze = new Vector4(); this.state = { night: 0, sunDir: new Vector3(0, 1, 0), fogColor: new Color3(0.6, 0.7, 0.8), skyColor: new Color3(0.6, 0.7, 0.8) };
  }

  /** Three sleeves of falling streaks about the eye, each farther, finer and slower than the last: hundreds of drops for three draws. */
  _makeRain() {
    const tex = new DynamicTexture('rainTex', { width: 512, height: 512 }, this.scene, true), g = tex.getContext(); g.clearRect(0, 0, 512, 512); let q = 7; const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 190; i++) { const x = r() * 512, y = r() * 512, l = 34 + r() * 70, w = 0.9 + r() * 1.3, a = 0.25 + r() * 0.6; for (const o of [0, -512]) { const f = g.createLinearGradient(0, y + o, 0, y + o + l); f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(0.75, `rgba(255,255,255,${a})`); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(x, y + o, w, l); } }
    tex.hasAlpha = true; tex.update(); const root = new TransformNode('rain', this.scene);
    const sleeves = [[2.6, 3, 1.1, 0.26], [6, 7, 1.25, 0.36], [15, 15, 1.5, 0.46]].map(([rad, turns, tall, strength], i) => {
      const m = MeshBuilder.CreateCylinder(`rain${i}`, { diameter: rad * 2, height: rad * 7, tessellation: 24, cap: 0, sideOrientation: 1 }, this.scene), mat = new StandardMaterial(`rainMat${i}`, this.scene), t = i ? tex.clone() : tex; if (i) { t.getContext().drawImage(tex.getContext().canvas, 0, 0); t.update(); }
      t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.uScale = turns; t.vScale = tall * 1.6; t.hasAlpha = true; mat.opacityTexture = t; mat.disableLighting = true; mat.emissiveColor = new Color3(0.7, 0.75, 0.8); mat.backFaceCulling = false; mat.disableDepthWrite = true; mat.fogEnabled = false;
      m.material = mat; m.parent = root; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.renderingGroupId = 1; m.alphaIndex = 90 - i; m.metadata = { noMerge: true }; return { m, mat, t, strength, speed: 3.4 - i * 0.7 };
    });
    root.setEnabled(false); return { root, sleeves, tex };
  }

  _makeSpray() {
    const dt = new DynamicTexture('sprayTex', { width: 32, height: 32 }, this.scene, false);
    const ctx = dt.getContext();
    const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,0.10)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.clearRect(0, 0, 32, 32); ctx.fillStyle = grad; ctx.fillRect(0, 0, 32, 32);
    // Flecks in a faint veil of mist: torn water, not a ball of light.
    for (let i = 0; i < 7; i++) { const a = i * 2.1 + 0.5, d = 3 + (i * 5 % 7), x = 16 + Math.cos(a) * d, y = 16 + Math.sin(a) * d, q = 3.5 + i % 3 * 1.6, f = ctx.createRadialGradient(x, y, 0, x, y, q); f.addColorStop(0, 'rgba(255,255,255,0.26)'); f.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = f; ctx.fillRect(0, 0, 32, 32); }
    dt.hasAlpha = true; dt.update();
    const ps = new ParticleSystem('spray', 900, this.scene);
    ps.particleTexture = dt;
    ps.emitter = new Vector3(0, 0, 0);
    ps.minEmitBox = new Vector3(-12, 0, -12);
    ps.maxEmitBox = new Vector3(12, 1, 12);
    ps.color1 = new Color4(1, 1, 1, 0.35);
    ps.color2 = new Color4(0.8, 0.9, 1, 0.2);
    ps.minSize = 0.9; ps.maxSize = 2.8; ps.minInitialRotation = 0; ps.maxInitialRotation = 6.28; ps.colorDead = new Color4(1, 1, 1, 0);
    ps.addSizeGradient(0, 0.5, 0.9); ps.addSizeGradient(1, 2.2, 4.2);
    ps.minLifeTime = 0.5; ps.maxLifeTime = 1.4;
    ps.emitRate = 0;
    ps.gravity = new Vector3(0, -4, 0);
    ps.direction1 = new Vector3(-2, 1, -2);
    ps.direction2 = new Vector3(2, 5, 2);
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.renderingGroupId = 1; ps.start();
    return { ps, dt };
  }

  /** After dark the sky stops lighting the land as if it were noon, and the eye loses colour before it loses shape. Lamplight keeps its warmth. */
  nightEyes(night, storm = 0) {
    const s = this.scene, k = nightGrade(night, storm); if (this._eyes != null && Math.abs(this._eyes - night) < 0.004) return; this._eyes = night;
    if (this.dayEnv == null) this.dayEnv = s.environmentIntensity;
    s.environmentIntensity = this.dayEnv * k.env; const c = s.imageProcessingConfiguration?.colorCurves; if (!c) return;
    c.globalSaturation = k.saturation; c.shadowsSaturation = k.shadows; c.midtonesSaturation = k.midtones; c.shadowsDensity = k.density; c.midtonesHue = 222; c.midtonesDensity = k.blue;
  }

  update(dt, world, camera, playerPos) {
    this.time += dt;
    const w = world.weather;
    const hour = world.time.hour;
    const solar = (hour - 6) / 24 * Math.PI * 2;
    const sinElev = Math.sin(solar);
    // Slightly lower solar arc plus stronger warm bias = golden-hour feel.
    const elevation = Math.max(-0.25, sinElev * 0.9);
    const night = Math.max(0, Math.min(1, -sinElev * 4 + 0.05));
    // 1 at the horizon, 0 once the sun is a third of the way up.
    const low = Math.pow(Math.max(0, 1 - Math.max(0, sinElev) * 2.3), 1.5);
    const dir = new Vector3(Math.cos(solar) * 0.62, elevation, 0.24 + Math.max(0, sinElev) * 0.2).normalize();
    this.state.sunDir = dir;
    this.state.night = night; this.scene.__gaNight = night; flagsAtNight(night);
    const quality = this.renderer?.quality, ldr = this.renderer?.hdr === false ? 1 : 0;

    const sunColor = mixC3(new Color3(1.0, 0.95, 0.86), new Color3(1.0, 0.50, 0.20), low).scale(1 - night * 0.97);
    const stormDim = (1 - w.storm * 0.72) * (1 - (w.force || 0) * 0.6);
    let zenith = mixC3(new Color3(0.075, 0.215, 0.56), new Color3(0.085, 0.13, 0.33), low);
    let horizon = mixC3(new Color3(0.50, 0.68, 0.86), new Color3(0.95, 0.46, 0.22), low * 0.92);
    zenith = mixC3(zenith, new Color3(0.009, 0.019, 0.048), night);
    horizon = mixC3(horizon, new Color3(0.034, 0.062, 0.114), night);
    // Afterglow: the sun is gone but the sky has not heard yet.
    const dusk = Math.exp(-(((sinElev + 0.07) / 0.13) ** 2)) * (1 - w.storm * 0.8);
    zenith = zenith.add(new Color3(0.030, 0.040, 0.115).scale(dusk)); horizon = horizon.add(new Color3(0.42, 0.17, 0.10).scale(dusk * Math.min(1, night * 2.2)));
    // A hurricane shuts out the day: a low, slate-green lid with no horizon.
    const gale = Math.max(0, Math.min(1, ((w.force || 0) - 0.15) / 0.7)), lid = 1 - gale * 0.72;
    zenith = mixC3(zenith, new Color3(0.05, 0.075, 0.085), gale * 0.8).scale(lid); horizon = mixC3(horizon, new Color3(0.20, 0.245, 0.24), gale * 0.85).scale(lid);
    // By day a storm is a slate ceiling over a paler, dirty horizon.
    { const k = w.storm * (1 - night) * (1 - gale) * 0.85; zenith = mixC3(zenith, new Color3(0.085, 0.105, 0.125), k); horizon = mixC3(horizon, new Color3(0.30, 0.34, 0.35), k); }
    // Storm cloud holds a sullen grey light of its own, even at night.
    zenith = mixC3(zenith, new Color3(0.034, 0.042, 0.056), night * w.storm * 0.8); horizon = mixC3(horizon, new Color3(0.075, 0.092, 0.112), night * w.storm * 0.8);
    this.mat.setVector3('sunDir', dir);
    this.mat.setColor3('sunColor', sunColor);
    this.mat.setColor3('zenith', zenith);
    this.mat.setColor3('horizon', horizon);
    this.mat.setFloat('night', night);
    this.mat.setFloat('storm', w.storm);
    this.mat.setFloat('uLdr', ldr);
    this.mat.setFloat('uSteps', { low: 0, medium: 9, high: 20 }[quality] ?? 14);
    this.mat.setFloat('cloudCover', Math.min(1, 0.05 + w.cloud * 0.72 + w.storm * 0.5));
    this.mat.setFloat('time', this.time);
    this.mat.setColor3('cloudColor', mixC3(new Color3(0.9, 0.92, 0.95), new Color3(1.0, 0.7, 0.5), low).scale((1 - night * 0.96) * lid));
    Object.assign(this.state, { sunColor: sunColor.scale(lid), zenith, horizon, ldr });
    // Haze matches the band of sky it fades into. Babylon expects gamma space.
    const grey = (horizon.r + horizon.g + horizon.b) / 3 * 0.55;
    const haze = mixC3(horizon.scale(0.92), new Color3(grey * 0.85, grey * 0.95, grey * 1.05), w.storm * 0.85).scale(1 - w.storm * 0.24);
    this.state.fogColor = haze.toGammaSpace();
    this.state.skyColor = haze;

    // Light property setters mark every PBR sub-mesh dirty in Babylon; the sun
    // moves slowly, so refresh light colour/direction on a 0.2 s cadence (or
    // immediately during lightning).
    this._lightClock += dt;
    const refreshLights = this._lightClock >= 0.2 || w.lightning > 0.05;
    if (refreshLights) this._lightClock = 0;
    const moon = new Vector3(0.45, 0.33, 0.55).normalize(), day = Math.max(0, elevation);
    const lit = night > 0.45 ? moon : dir;
    // The golden hour: as the sun goes down the sky stays bright, and the eye opens to the land under it. Without this the land goes to mud while it is still day.
    const gold = Math.exp(-(((sinElev - 0.2) / 0.17) ** 2)) * (1 - night) * stormDim;
    if (this.sunLight && refreshLights) {
      this.sunLight.direction = new Vector3(lit.x, Math.max(lit.y, 0.09), lit.z).normalize().scale(-1);
      this.sunLight.intensity = night > 0.45 ? 2.1 * (night - 0.45) / 0.55 * stormDim : ((0.25 + Math.pow(day, 0.55) * 4.9) * stormDim + gold * 2.2) * (1 - night / 0.45);
      this.sunLight.diffuse = night > 0.45 ? new Color3(0.50, 0.60, 0.86) : mixC3(new Color3(1, 0.94, 0.84), new Color3(1.0, 0.55, 0.26), low);
    }
    if (this.sunLight) this.sunLight.position.copyFrom(camera.position).addInPlace(lit.scale(300));
    if (this.hemi && refreshLights) {
      // The afterglow: a low sun leaves the streets to the light of the whole sky.
      this.hemi.intensity = (0.16 + low * 0.42 + Math.pow(day, 0.6) * 0.36) * (1 - w.storm * 0.35) * (1 - night * 0.62) + night * (0.42 + w.storm * 0.22) + dusk * 0.26 + gold * 0.4;
      this.hemi.diffuse = mixC3(mixC3(new Color3(0.60, 0.77, 1.0), new Color3(0.78, 0.66, 0.72), low), new Color3(0.34, 0.425, 0.66), night); // paler than it looks: a bluer night turned white hair and walls to denim
      // Sunlit ground lights whatever stands in the shade beside it, and the more so the higher the sun.
      const thrown = Math.pow(day, 0.6) * (1 - night) * stormDim + gold * 0.25;
      this.hemi.groundColor = mixC3(new Color3(0.40 + 1.75 * thrown, 0.34 + 1.55 * thrown, 0.25 + 1.24 * thrown), new Color3(0.05, 0.08, 0.13), night);
    }
    this.nightEyes(this.indoors ? 0 : night, w.storm);
    // Lightning.
    if (w.lightning > 0.05) {
      this.flash = Math.max(this.flash, w.lightning);
      this.mat.setFloat('flash', this.flash);
      if (this.sunLight) this.sunLight.intensity += this.flash * 3;
    }
    this.flash = Math.max(0, this.flash - dt * 3.5);
    this.mat.setFloat('flash', this.flash);

    if (this.scene.fogColor) this.scene.fogColor.copyFrom(this.state.fogColor);
    const fogDensity = (quality === 'low' ? 0.00026 : 0.00016) + w.storm * 0.0006 + gale * 0.0042 + (w.fog || 0) * 0.0042;
    this.state.fogDensity = fogDensity;
    this.mat.setVector4('uHaze', this._haze.set(this.state.skyColor.r, this.state.skyColor.g, this.state.skyColor.b, fogDensity));
    if (Math.abs(fogDensity - this._lastFogDensity) > 1e-6) {
      this._lastFogDensity = fogDensity;
      this.scene.fogDensity = fogDensity;
    }
    // infiniteDistance already keeps the dome centred on the camera.

    // The ground soaks in half a minute and takes two or three to dry.
    this.damp = Math.max(0, Math.min(1, (this.damp || 0) + (w.rain > 0.15 ? dt * (0.012 + 0.03 * w.rain) : -dt / 150)));
    this.scene.__gaSky = { low: horizon, high: zenith }; this.scene.__gaWet = this.indoors ? 0 : this.damp; this.scene.__gaRain = this.indoors || w.rain <= 0.15 ? 0 : Math.floor((this.time % 600) * 100) + Math.min(0.99, 0.3 + w.rain * 0.7);

    // Rain.
    const wet = w.rain > 0.15 && !this.indoors && camera.position.y > 0.2 ? Math.min(1, (w.rain - 0.15) * 1.6) : 0;
    if (wet > 0 && !this._rain) this._rain = this._makeRain();
    if (this._rain) {
      const R = this._rain; R.root.setEnabled(wet > 0);
      if (wet > 0) { // it leans with the wind, and shows by whatever light there is
        const lean = Math.min(0.85, Math.max(0, w.windSpeed - 6) * 0.021), L = (0.4 + 0.48 * (1 - night)) * (1 - w.storm * 0.15) + this.flash * 0.8; R.root.position.copyFrom(camera.globalPosition || camera.position);
        R.root.rotation.set(-Math.cos(w.windDir) * -lean, 0, Math.sin(w.windDir) * -lean);
        R.sleeves.forEach((q, i) => { q.t.vOffset = (q.t.vOffset + dt * q.speed) % 1; q.t.uOffset = i * 0.37; q.mat.alpha = wet * q.strength * (0.75 + 0.25 * gale) * (1 + 0.35 * night); q.mat.emissiveColor.set(L * 0.94, L, L * 1.05); });
      }
    }

    if (w.storm > 0.3) {
      if (!this._spray) this._spray = this._makeSpray();
      this._spray.ps.emitter = new Vector3(playerPos?.x ?? 0, 1, playerPos?.z ?? 0);
      this._spray.ps.emitRate = 320 * w.storm * (1 + gale);
      { const sp = this._spray.ps, k = Math.max(4, w.windSpeed * 0.45), dx = -Math.sin(w.windDir) * k, dz = -Math.cos(w.windDir) * k, L = 0.1 + 0.8 * (1 - night) * (1 - w.storm * 0.35) + this.flash * 0.6; sp.direction1.set(dx * 0.7 - 1.5, 0.8, dz * 0.7 - 1.5); sp.direction2.set(dx * 1.3 + 1.5, 4.2, dz * 1.3 + 1.5); sp.color1.set(L, L * 1.03, L * 1.06, 0.55); sp.color2.set(L * 0.85, L * 0.9, L * 0.95, 0.35); }
      this._spray.ps.start();
    } else if (this._spray) this._spray.ps.stop();
    return this.state;
  }

  setVisible(v) {
    this.dome.setEnabled(v);
    if (!v) this._rain?.root.setEnabled(false);
  }
  dispose() {
    this.dome.dispose();
    this._rain?.root.dispose(false, true);
    this._spray?.ps.dispose();
  }
}
