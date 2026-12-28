// A street lamp lights nineteen metres, but the engine works it out for every
// pixel of every leaf and wall in sight, four lamps over, only to multiply the
// answer by nothing. Out of a lamp's reach the sum is skipped. Only lamps whose
// light really ends at their range (the standard falloff) are treated so: the
// physical one never quite reaches zero. Import before any material is made.
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore.js';
import '@babylonjs/core/Shaders/ShadersInclude/lightFragment.js';
import '@babylonjs/core/ShadersWGSL/ShadersInclude/lightFragment.js';

const ENDS = '#if defined(POINTLIGHT{X}) && defined(LIGHT_FALLOFF_STANDARD{X})\n';
const OPEN = '#elif defined(PBR)\n#ifdef SPOTLIGHT{X}\npreInfo=', CLOSE = '#else\n#ifdef SPOTLIGHT{X}\n#ifdef IESLIGHTTEXTURE{X}\ninfo=';
/** The include with a test of distance round its sums for one lamp, or null if the engine's code is not as it was. */
export function withReach(s, wgsl) {
  if (s?.includes('gaReach')) return s; if (!s || s.split(OPEN).length !== 2 || s.split(CLOSE).length !== 2) return null;
  const V3 = wgsl ? 'vec3f' : 'vec3', at = wgsl ? 'fragmentInputs.vPositionW' : 'vPositionW', decl = wgsl ? 'let gaReach{X}: vec3f' : 'vec3 gaReach{X}', V4 = wgsl ? 'vec4f' : 'vec4';
  return s.replace(OPEN, `#elif defined(PBR)\n${ENDS}${decl}=light{X}.vLightData.xyz-${at};if (dot(gaReach{X},gaReach{X})<light{X}.vLightFalloff.x*light{X}.vLightFalloff.x) {\n#endif\n#ifdef SPOTLIGHT{X}\npreInfo=`)
    .replace(CLOSE, `${ENDS}} else {info.diffuse=${V3}(0.0);\n#ifdef SPECULARTERM\ninfo.specular=${V3}(0.0);\n#endif\n#ifdef SS_TRANSLUCENCY\ninfo.diffuseTransmission=${V3}(0.0);\n#endif\n#ifdef SHEEN\ninfo.sheen=${V3}(0.0);\n#endif\n#ifdef CLEARCOAT\ninfo.clearCoat=${V4}(0.0,0.0,0.0,1.0);\n#endif\n}\n#endif\n${CLOSE}`);
}
for (const [store, wgsl] of [[ShaderStore.IncludesShadersStore, false], [ShaderStore.IncludesShadersStoreWGSL, true]]) {
  const s = withReach(store.lightFragment, wgsl); if (s) store.lightFragment = s; else console.warn('lampreach.js: the engine\'s light code has changed; every lamp is worked out everywhere');
}
