// Normal maps on ground far from the map's middle. Babylon finds which way a
// texture runs over a surface by comparing the positions of neighbouring pixels.
// Our towns lie thousands of metres out, where a 32-bit position is only good to
// half a millimetre: at arm's length that is the size of a pixel, and the answer
// is noise, seen as ripples on hats and grain on walls. The same step can be had
// exactly from the camera's own axes laid on the surface. Import before any
// material is made.
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore.js';
import '@babylonjs/core/Shaders/ShadersInclude/bumpFragmentMainFunctions.js';
import '@babylonjs/core/ShadersWGSL/ShadersInclude/bumpFragmentMainFunctions.js';

function patch(store, from, to) {
  const s = store.bumpFragmentMainFunctions; if (s?.includes(to)) return;
  if (!s?.includes(from)) { console.warn('relief.js: the engine\'s bump code has changed; normal maps keep their stock frame'); return; }
  store.bumpFragmentMainFunctions = s.replace(from, to);
}
// A step of one pixel to the right (or up) in front of the lens, carried along the line of sight onto the surface.
patch(ShaderStore.IncludesShadersStore, 'vec3 dp1=dFdx(p);vec3 dp2=dFdy(p);',
  'vec3 rv=normalize(p-vEyePosition.xyz);float rk=dot(rv,normal);rk=(rk<0.0 ? -1.0 : 1.0)*max(abs(rk),0.06);vec3 rr=vec3(view[0][0],view[1][0],view[2][0]);vec3 ru=vec3(view[0][1],view[1][1],view[2][1]);vec3 dp1=rr-rv*(dot(rr,normal)/rk);vec3 dp2=ru-rv*(dot(ru,normal)/rk);');
patch(ShaderStore.IncludesShadersStoreWGSL, 'var dp1: vec3f=dpdx(p);var dp2: vec3f=dpdy(p);',
  'let rv: vec3f=normalize(p-scene.vEyePosition.xyz);var rk: f32=dot(rv,normal);rk=select(1.0,-1.0,rk<0.0)*max(abs(rk),0.06);let rr: vec3f=vec3f(scene.view[0][0],scene.view[1][0],scene.view[2][0]);let ru: vec3f=vec3f(scene.view[0][1],scene.view[1][1],scene.view[2][1]);let dp1: vec3f=rr-rv*(dot(rr,normal)/rk);let dp2: vec3f=ru-rv*(dot(ru,normal)/rk);');
