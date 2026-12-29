// Every port is a real 3D place. Islands are generated from deterministic
// seeded noise, towns are laid out around a harbour plaza and styled by nation
// (English brick, French mansard, Spanish arcades and tile, Dutch stepped
// gables, native thatch, mission chapels, pirate shacks). Buildings, docks,
// forts, NPCs and night lighting are all built here. The layout object is also
// used by stealth (obstacles, guard posts) and by interactions.
import { strangers, hutsAt } from '../sim/settlements.js';
import {
  MeshBuilder, Mesh, VertexData, VertexBuffer, Color3, Vector3, TransformNode, Matrix, Quaternion,
  DynamicTexture, Texture, PointLight, Light, Color4, PBRMaterial,
} from '@babylonjs/core';
import {
  Mat, plasterTexture, stoneTexture, roofTileTexture, thatchTexture, woodPlankTexture,
  woodGrainTexture, foliageTexture, grassTexture, windowTexture, cobbleTexture, awningTexture,
} from './materials.js';
import { RNG, hashString, clamp } from '../core/rng.js';
import { createCharacter, createCrowd } from './character.js';
import { createTownFauna } from './fauna.js';
import { terrainParams, rawHeight, gridHeight, coastDistance, buildTerrain, terrainSteps, paintTownMask, TOWN_Y } from './terrain.js';
import { plantIsland, plantSteps, buildFoliage, foliageSteps, NearFade } from './foliage.js';
import { Kit, buildArchitecture, architectureSteps, surfaceMaterial } from './architecture.js';
import { planQuays, gateBlocks, deckAt, buildHarbour } from './quays.js';
import { createFlag, flagMaterial } from './flags.js';
import { propsReady, dressTown } from './dressing.js';
import { Crowd, peopleReady, governorLook, parsonLook, daughterLook } from './people.js';
import { lie } from '../sim/buoyancy.js';
import { comeRound, createTownLife, gather } from './townlife.js';
import { Stage } from './happenings.js';
import { furnishTown } from './furnish.js';
import { Hearths } from './commons.js';
import { planTown, planCommons, frontOf, localSize } from './townplan.js';
import { townName } from '../sim/gossip.js';
import { rocksReady, scatterRocks } from './rocks.js';
import { HarbourBoats, planHarbour } from './harbourlife.js';
import { overhead, shelters } from './cover.js';
import { giveWay, steer } from '../sim/steer.js';
import { planShore, sugarAt, buildShore, shoreDeck, shoreHands, shoreBlocks } from './shoreline.js';
import { reformed, townProfile, ROLE_BEHAVIOUR, NATION_UNIFORMS, DRESS_TIERS } from '../sim/towns.js';

const MAT_CACHE = new Map();
// One set of real lamps for the whole scene, lent to the town the camera is in.
// Towns stay loaded once seen, and lamps of their own would crowd each other out.
const LAMP_POOL = new WeakMap();
function lampPool(scene, count) {
  let pool = LAMP_POOL.get(scene); if (!pool) LAMP_POOL.set(scene, pool = { lights: [], owner: null });
  while (pool.lights.length < count) {
    const l = new PointLight(`townLight_${pool.lights.length}`, new Vector3(0, -500, 0), scene);
    // A soft pool of light: inverse-square falloff burns the lamp's own post white.
    l.intensity = 0; l.range = 19; l.falloffType = Light.FALLOFF_STANDARD; pool.lights.push(l);
  }
  return pool;
}
/** The same lamps, lent to a ship's own lanterns while she is at sea after dark. Pass null to put them out. */
const SHIP_LAMPS = {};
/** Hang every lamp before the first material is drawn: one more light in the scene later on retranslates every shader in it. */
export function hangLamps(scene, quality) { lampPool(scene, quality === 'low' ? 2 : 4); }
export function shipLamps(scene, spots) {
  const pool = LAMP_POOL.get(scene) || (spots ? lampPool(scene, 2) : null); if (!pool) return;
  if (!spots) { if (pool.owner === SHIP_LAMPS) { pool.owner = null; for (const l of pool.lights) l.intensity = 0; } return; }
  if (pool.owner !== SHIP_LAMPS) { pool.owner = SHIP_LAMPS; for (const l of pool.lights) { l.intensity = 0; l.diffuse = new Color3(1, 0.62, 0.30); } }
  spots.forEach((p, i) => { const l = pool.lights[i]; if (l) { l.position.copyFrom(p); l.intensity = p.power; } });
}
const sharedMat = (key, make) => { if (!MAT_CACHE.has(key)) MAT_CACHE.set(key, make()); return MAT_CACHE.get(key); };

const NATION_FLAG = { England: '#c9463f', France: '#4a6fbf', Spain: '#d8b13c', Netherlands: '#e08a3c', Pirate: '#333333', Native: '#5f8a4c' };

const STYLES = {
  english: { wall: '#c8b7a2', wall2: '#8f6a4e', roof: '#7a3b32', trim: '#e6dcc8', road: '#8a7d68', awning: '#7a2f2f' },
  french: { wall: '#d8cdb8', wall2: '#b9a98c', roof: '#4a5568', trim: '#f0e6cf', road: '#9a8f7a', awning: '#34506a' },
  spanish: { wall: '#e6d9c0', wall2: '#d6c09a', roof: '#b0552f', trim: '#8a5a32', road: '#b8a88a', awning: '#a8452f' },
  dutch: { wall: '#b06a52', wall2: '#8a4a3a', roof: '#3a3a42', trim: '#e8ddc8', road: '#8f8470', awning: '#b0602f' },
  native: { wall: '#9a8a5a', wall2: '#7a6a42', roof: '#5a4a2a', trim: '#c8b88a', road: '#7a6a4a', awning: '#4a5a32' },
  mission: { wall: '#e8e0cc', wall2: '#d0c4a8', roof: '#8a4a32', trim: '#c8b088', road: '#a89878', awning: '#8a3a2f' },
  haven: { wall: '#6a5a46', wall2: '#4a3f32', roof: '#3a3028', trim: '#8a7a5a', road: '#6a5a45', awning: '#5a2a2a' },
};

function hexToRgb(hex) {
  const h = String(hex).replace('#', '');
  const s = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}
function mixHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  const f = (i) => Math.round(A[i] + (B[i] - A[i]) * t).toString(16).padStart(2, '0');
  return `#${f(0)}${f(1)}${f(2)}`;
}
function shadeHex(hex, amount) {
  const [r, g, b] = hexToRgb(hex);
  const f = (v) => Math.max(0, Math.min(255, Math.round(amount >= 0 ? v + (255 - v) * amount : v * (1 + amount))));
  return `#${[f(r), f(g), f(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function hasNoMergeAncestor(m, stopAt) {
  let n = m;
  while (n && n !== stopAt) {
    if (n.metadata?.noMerge) return true;
    n = n.parent;
  }
  return false;
}

// Collapse the static town geometry into a handful of merged meshes. Pieces
// whose only material difference is albedo colour (untextured produce/ropes/
// flags, Quaternius colour materials, or building walls/roofs sharing one
// procedural texture) are merged into a vertex-coloured batch using a cloned
// white material; everything else groups by shared material object. This cuts
// the 1080p high-town static batches dramatically without changing colours.
function bakedColorKey(m) {
  const mat = m.material;
  if (!mat || typeof mat.needAlphaBlending !== 'function') return null;
  if (mat.needAlphaBlending() || mat.needAlphaTesting?.() || mat.useAlphaFromAlbedoTexture) return null;
  if ((mat.alpha ?? 1) < 0.999 || mat.backFaceCulling === false) return null;
  if (mat.emissiveTexture) return null;
  const e = mat.emissiveColor;
  if (e && Math.max(e.r, e.g, e.b) > 0.05) return null;
  const col = mat.albedoColor || mat.diffuseColor;
  if (!col || typeof col.r !== 'number') return null;
  const tex = (t) => (t ? (t.uniqueId ?? t.url ?? t.name ?? 0) : 0);
  const rBucket = Math.round((mat.roughness ?? 0.76) / 0.15);
  const mBucket = Math.round((mat.metallic ?? 0) * 10);
  const tBucket = Math.round((mat.transparencyMode ?? 0));
  const kinds = (m.getVerticesDataKinds?.() || []).slice().sort().join(',');
  return ['vc', kinds, tex(mat.albedoTexture), tex(mat.bumpTexture), tex(mat.metallicTexture), mBucket, rBucket, tBucket, mat.twoSidedLighting ? 1 : 0].join('|');
}

function bakeVertexColors(m, mat) {
  const col = mat.albedoColor || mat.diffuseColor || new Color3(1, 1, 1);
  const pos = m.getVerticesData(VertexBuffer.PositionKind);
  const n = pos ? pos.length / 3 : 0;
  const colors = new Float32Array(n * 4);
  // Write (not multiply) the material colour: cloned Quaternius meshes share
  // geometry across town builds and ports, so the bake must be idempotent.
  // (Models with genuine COLOR_0 — the alpha-tested foliage/trees — stay out
  // of the baked batches via the alpha/double-sided eligibility checks.)
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    colors[o] = col.r; colors[o + 1] = col.g; colors[o + 2] = col.b; colors[o + 3] = 1;
  }
  m.setVerticesData(VertexBuffer.ColorKind, colors, false, 4);
}

function mergeStaticTown(root, portId, extraMaterials = []) {
  const targets = root.getChildMeshes().filter((m) => m.getTotalVertices() > 0 && m.material && m.isEnabled()
    && !m.skeleton && !hasNoMergeAncestor(m, root) && !m.gaFlora && !m.name.startsWith('island_') && !m.name.startsWith('merged_'));
  if (targets.length < 2) return [];
  const groups = new Map();
  for (const m of targets) {
    const baked = bakedColorKey(m);
    const key = baked || `m:${m.material?.uniqueId ?? m.material?.name ?? 'mat'}`;
    if (!groups.has(key)) groups.set(key, { baked: !!baked, list: [] });
    groups.get(key).list.push(m);
  }
  const mergedList = [];
  let mergedCount = 0;
  const bakedGeoms = new Map(); // geometry uniqueId -> baked colour signature
  for (const { baked, list } of groups.values()) {
    if (list.length < 2) continue;
    const firstMat = list[0].material;
    const addedColors = [];
    if (baked) {
      for (const m of list) {
        const col = m.material.albedoColor || m.material.diffuseColor || new Color3(1, 1, 1);
        const colKey = [col.r, col.g, col.b, m.material.alpha ?? 1].map((v) => Math.round(v * 10000) / 10000).join(',');
        const gk = m.geometry?.uniqueId ?? `u${m.uniqueId}`;
        const prev = bakedGeoms.get(gk);
        if (prev) {
          if (prev.colKey !== colKey) console.warn('[mergeStaticTown] shared geometry colour conflict', portId, m.name, prev.colKey, colKey);
          continue; // shared geometry already coloured once in this build
        }
        bakedGeoms.set(gk, { colKey });
        const had = m.isVerticesDataPresent(VertexBuffer.ColorKind);
        const existing = had ? m.getVerticesData(VertexBuffer.ColorKind) : null;
        const existingCopy = existing ? existing.slice() : null;
        bakeVertexColors(m, m.material);
        addedColors.push({ m, had, existingCopy });
      }
    }
    try {
      const merged = Mesh.MergeMeshes(list, false, true, undefined, false, false);
      if (!merged) {
        if (baked) {
          for (const { m, had, existingCopy } of addedColors) {
            try { if (had && existingCopy) m.setVerticesData(VertexBuffer.ColorKind, existingCopy, false, 4); else m.removeVerticesData(VertexBuffer.ColorKind); } catch { /* ignore */ }
          }
          for (const { m } of addedColors) {
            const gk = m.geometry?.uniqueId ?? `u${m.uniqueId}`;
            bakedGeoms.delete(gk);
          }
        }
        continue;
      }
      let mat = firstMat;
      if (baked) {
        if (firstMat instanceof Mat) {
          // Fresh white Mat sharing the source GPU textures. Cloning a Mat
          // subclass (with its texture-less auto material hooks) can leave the
          // clone not-ready; constructing and copying keeps it render-ready.
          mat = new Mat(`mergedVC_${portId}_${mergedCount}`, firstMat.getScene?.() || root.getScene?.());
          mat.albedoColor = new Color3(1, 1, 1);
          mat.emissiveColor = new Color3(0, 0, 0);
          mat.albedoTexture = firstMat.albedoTexture || null;
          mat.bumpTexture = firstMat.bumpTexture || null;
          if (firstMat.metallicTexture) {
            mat.metallicTexture = firstMat.metallicTexture;
            mat.useRoughnessFromMetallicTextureAlpha = firstMat.useRoughnessFromMetallicTextureAlpha;
            mat.useRoughnessFromMetallicTextureGreen = firstMat.useRoughnessFromMetallicTextureGreen;
            mat.useMetallnessFromMetallicTextureBlue = firstMat.useMetallnessFromMetallicTextureBlue;
            mat.useAmbientOcclusionFromMetallicTextureRed = firstMat.useAmbientOcclusionFromMetallicTextureRed;
          }
          mat.roughness = firstMat.roughness;
          mat.metallic = firstMat.metallic;
          mat.environmentIntensity = firstMat.environmentIntensity;
          mat.backFaceCulling = firstMat.backFaceCulling;
          mat.sideOrientation = firstMat.sideOrientation;
          mat.alpha = 1;
        } else {
          try { mat = firstMat.clone(`${firstMat.name}_vc_${mergedCount}`) || firstMat; } catch { mat = firstMat; }
          mat.albedoColor = new Color3(1, 1, 1);
          mat.emissiveColor = new Color3(0, 0, 0);
          mat.alpha = 1;
        }
        mat.metadata = { ...(mat.metadata || {}), vertexColorMerged: true };
        extraMaterials.push(mat);
      }
      merged.material = mat;
      for (const m of list) { try { m.dispose(false, false); } catch { /* ignore */ } }
      merged.name = `merged_${portId}_${mergedCount++}`;
      merged.parent = root;
      merged.isPickable = false;
      merged.receiveShadows = true;
      if (baked) { merged.useVertexColors = true; merged.hasVertexAlpha = false; }
      merged.metadata = { noMerge: true };
      mergedList.push(merged);
    } catch (err) {
      if (baked) {
        for (const { m, had, existingCopy } of addedColors) {
          try { if (had && existingCopy) m.setVerticesData(VertexBuffer.ColorKind, existingCopy, false, 4); else m.removeVerticesData(VertexBuffer.ColorKind); } catch { /* ignore */ }
        }
        for (const { m } of addedColors) {
          const gk = m.geometry?.uniqueId ?? `u${m.uniqueId}`;
          bakedGeoms.delete(gk);
        }
      }
      // Leave this material group unmerged; correctness beats draw-call count.
    }
  }
  return mergedList;
}

function styleFor(port) {
  if (port.type === 'mission') return STYLES.mission;
  if (port.type === 'village') return STYLES.native;
  if (port.type === 'haven' || port.style === 'haven') return STYLES.haven;
  return STYLES[port.style] || STYLES.spanish;
}

// ---- Deterministic island + town layout ----
const LOCAL = { hunters: 'scoundrel', castaways: 'beggar', cimarrons: 'dockworker', smugglers: 'smuggler', soldiers: 'soldier' };
export function generateTownLayout(port) {
  const rng = new RNG(port.id, 'layout');
  const deco = new RNG(port.id, 'deco');
  const style = styleFor(port);
  const size = port.size || 2;
  const terra = terrainParams(port);
  const { islandRadius, plateau } = terra;
  const buildings = [];
  const points = {};

  const add = (type, label, x, z, w, d, h, extra = {}) => {
    const b = { id: type, type, label, x, z, w, d, h, ...extra };
    buildings.push(b);
    return b;
  };
  const isVillage = port.type === 'village';
  const isMission = port.type === 'mission';
  const isHaven = port.type === 'haven' || port.isHaven, folk = strangers(port), huts = isVillage ? hutsAt(port) : null;

  let plan;
  const jig = () => rng.float(-4, 4), side = rng.next() < 0.5 ? -1 : 1;
  if (folk) { // a fire, somewhere dry for the goods, and whatever roofs they have had time for
    add('chief', 'The Fire', jig(), -14 + jig(), 9, 7.5, 4.6, { roof: 'thatch', kind: 'native' });
    add('market', 'The Stores', -17 * side + jig(), jig(), 8, 6.5, 4, { roof: 'thatch', kind: 'native' });
  } else if (isVillage) {
    add('chief', 'Chief\u2019s Longhouse', jig() * 2, -30 + jig(), 16, 12, 6, { roof: 'thatch', kind: 'native' });
    add('market', 'Village Market', -23 * side + jig(), jig(), 14, 10, 4, { roof: 'thatch', kind: 'native' });
    add('shaman', 'Shaman\u2019s Hut', 25 * side + jig(), -10 + jig() * 2, 9, 9, 5, { roof: 'thatch', kind: 'native' });
  } else if (isMission) {
    add('church', 'Mission Church', jig(), -27 + jig(), 13, 22, 11, { roof: 'gable', kind: 'mission', tower: true });
    add('mission', 'Mission House', -25 * side + jig(), -6 + jig(), 14, 11, 7, { roof: 'tile', kind: 'mission' });
    add('market', 'Mission Store', 23 * side + jig(), 4 + jig(), 12, 9, 5, { roof: 'tile', kind: 'mission' });
  } else {
    plan = planTown(port, terra, { size, isHaven }); buildings.push(...plan.buildings);
  }
  // Huts and mission houses stand where they please, clear of one another.
  // Rejection-sampled so no house overlaps another building, a street or the sea.
  const houseCount = plan ? 0 : isVillage ? huts ?? 10 + size * 2 : 8 + size * 4;
  for (let i = 0, tries = 0; i < houseCount && tries < 900; tries++) {
    const a = rng.float(0, Math.PI * 2), r = rng.float(isVillage ? 20 : 31, huts && huts < 9 ? 38 : plateau * 0.9);
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.92 - 4;
    const w = rng.float(7, 12), d = rng.float(6, 10);
    if (Math.abs(x) < 9 + w / 2 && z > -14) continue; // harbour road and plaza axis
    if (Math.hypot(x, z) < plateau * 0.36 + Math.max(w, d) / 2 && !isVillage) continue;
    if (buildings.some((b) => Math.abs(x - b.x) < (b.w + w) / 2 + 2.6 && Math.abs(z - b.z) < (b.d + d) / 2 + 2.6)) continue;
    if ([-1, 1].some((sx) => [-1, 1].some((sz) => Math.abs(rawHeight(terra, x + sx * (w / 2 + 1), z + sz * (d / 2 + 1)) - TOWN_Y) > 0.12))) continue;
    add(`house${i}`, 'House', x, z, w, d, rng.float(4.5, 7.5), {
      roof: isVillage ? 'thatch' : rng.pick(['gable', 'hip', 'tile']),
      house: true,
    });
    i++;
  }

  plan ||= planCommons(port, buildings, isMission ? 'mission' : 'village');
  const props = [];
  if (!isVillage) {
    for (let i = 0; i < 6; i++) {
      props.push({ type: rng.pick(['barrel', 'crate', 'barrel', 'cannon', 'crate']), x: rng.float(-50, 50), z: rng.float(-35, 40) });
    }
  }
  // Guards walk the streets.
  const guards = plan.beats;

  // Houses turn their fronts to the plaza.
  for (const b of buildings) if (b.house && b.face == null && !isVillage) b.face = Math.abs(b.x) > Math.abs(b.z) * 1.15 ? (b.x > 0 ? 3 : 1) : b.z > 14 ? 2 : 0;
  // ---- Visual dressing (separate RNG stream so gameplay layout stays put) ----
  for (const b of buildings) {
    b.wallVariant = deco.int(0, 2);
    b.roofVariant = deco.int(0, 1);
    b.chimney = b.roof !== 'flat' && b.roof !== 'thatch' && deco.next() < 0.72;
    b.timber = !b.open && b.kind !== 'native' && (b.type === 'tavern' || b.type === 'shipwright' || (b.house && deco.next() < 0.38));
    b.awning = !b.open && (b.type === 'tavern' || b.type === 'shipwright' || (b.house && deco.next() < 0.28));
    b.doorX = b.type === 'church' ? b.w * 0.08 : deco.float(-0.18, 0.18) * b.w;
    // You call at the door, not the middle of the roof.
    if (!b.house) { const f = b.open ? { x: b.x, z: b.z } : frontOf(b, 0, 2.2); points[b.type] = { x: f.x, z: f.z, yaw: f.yaw || 0, label: b.label }; }
  }
  points.plaza = { x: plan.square.x, z: plan.square.z, label: isVillage ? 'Commons' : 'Plaza' };
  points.dock = { x: 0, z: isVillage ? 58 : isMission ? 56 : 62, label: isVillage || isMission ? 'Landing' : 'Harbour' };
  if (points.governor) { const g = buildings.find((b) => b.type === 'governor'), f = frontOf(g, 5.2, 2.6); points.daughter = { x: f.x, z: f.z, yaw: f.yaw, label: 'Garden door', hidden: true }; }
  if (!isVillage) {
    const market = buildings.find((b) => b.type === 'market');
    const mx = market?.x ?? -28, mz = market?.z ?? 12;
    const spots = [
      [mx - 8, mz + 7], [mx + 8, mz + 7], [mx - 8, mz - 7], [mx + 8, mz - 7],
      [mx - 1, mz + 8], [mx - 1, mz - 8], [-9, 30], [9, 26], [-6, 40], [12, 18],
    ];
    for (const [x, z] of spots) {
      props.push({ type: deco.pick(['barrel', 'crate', 'crate', 'barrel']), x: x + deco.float(-1.2, 1.2), z: z + deco.float(-1.2, 1.2) });
    }
  }
  const lanterns = plan.lanterns;
  // Geology and shoreline flotsam (separate RNG stream).
  const rocks = [];
  // Boulders cluster on headlands along the waterline and litter steep slopes.
  for (let i = 0; i < 900 && rocks.length < 90 + size * 14; i++) {
    const a = deco.float(0, Math.PI * 2), r = islandRadius * deco.float(0.32, 1.1);
    const x = Math.cos(a) * r, z = Math.sin(a) * r, s = coastDistance(terra, x, z);
    if (Math.hypot(x, z) < plateau * 1.02 || (Math.abs(x) < 26 && z > 0)) continue;
    const headland = Math.sin(a * 7 + terra.p2) > 0.15;
    if (s > -14 && s < 9 ? !headland : s < 40 || deco.next() > 0.22) continue;
    const cluster = s < 9 ? deco.int(2, 5) : 1;
    for (let k = 0; k < cluster; k++) {
      rocks.push({ x: x + deco.float(-4, 4) * (k > 0), z: z + deco.float(-4, 4) * (k > 0), s: deco.float(0.5, k ? 1.3 : 2.4), yaw: deco.float(0, 6.28), kind: deco.int(0, 5) });
    }
  }
  const seaStacks = [];
  for (let i = 0; i < 3; i++) {
    const a = (i % 2 ? Math.PI : 0) + (deco.next() - 0.5) * 1.5 - 0.2 * (i % 2 ? -1 : 1); // off the headlands, clear of the roadstead
    const r = islandRadius * deco.float(1.16, 1.34);
    seaStacks.push({ x: Math.cos(a) * r, z: Math.sin(a) * r * 0.95, s: deco.float(1.8, 3.4), yaw: deco.float(0, 6.28), kind: deco.pick(['rock_a', 'rock_b']) });
  }
  terra.stacks = seaStacks.map((q) => ({ x: q.x, z: q.z, r: q.s * 3.4 }));
  const flotsam = [];
  for (let i = 0; i < 5; i++) {
    const sx = deco.next() < 0.5 ? -1 : 1;
    const x = sx * deco.float(21, 30), z = deco.float(48, 57);
    flotsam.push({ x, z, kind: deco.pick(['driftwood']), yaw: deco.float(0, 6.28), s: deco.float(0.8, 1.2) });
  }
  // Trodden ways to buildings the streets don't reach.
  const paths = [];
  for (const b of buildings) if (b.fort || b.type === 'shipwright' || !plan.squares.length) {
    if (b.house) continue; const d = frontOf(b, 0, 1.5); let best = { x: 0, z: 8 }, bd = 1e9;
    for (const q of plan.streets) for (let t = 0; t <= 1; t += 0.05) { const x = q.x0 + (q.x1 - q.x0) * t, z = q.z0 + (q.z1 - q.z0) * t, e = Math.hypot(x - d.x, z - d.z); if (e < bd) { bd = e; best = { x, z }; } }
    paths.push([best, { x: (best.x + d.x) / 2 + deco.float(-2, 2), z: (best.z + d.z) / 2 + deco.float(-2, 2) }, { x: d.x, z: d.z }]);
  }
  const layout = {
    sugar: sugarAt(port), young: !!plan.young, stage: plan.young ? 'young' : (port.built ?? size) < Math.min(size, 3) ? 'growing' : 'grown', bare: huts != null,
    portId: port.id, name: port.name, style, isVillage, isMission, isHaven, folk, few: huts != null && huts < 9, local: LOCAL[folk] || 'native',
    plan, styleId: Object.keys(STYLES).find((k) => STYLES[k] === style) || 'spanish', terra, islandRadius, plateau, buildings, points, props, guards, lanterns,
    rocks, seaStacks, flotsam, paths,
    houses: buildings.filter((b) => b.house),
    obstacles: buildings.filter((b) => !b.open && b.h > 2).map((b) => ({ x: b.x, z: b.z, w: b.w + 1, d: b.d + 1 }))
      .concat(buildings.filter((b) => b.type === 'church' && b.kind !== 'mission' && !plan.young).map((b) => { // the tower stands off one corner
        const [W, D] = localSize(b), f = frontOf(b, W * 0.71 - 0.4, -W * 0.21 + 0.3), s = W * 0.42 + 0.4; return { x: f.x, z: f.z, w: s, d: s };
      })),
  };
  layout.heightAt = (x, z) => islandHeightAt(layout, x, z);
  layout.quay = planQuays(port.id, isVillage || isMission, layout.stage); layout.obstacles.push(...gateBlocks(layout.quay));
  layout.shore = planShore(layout);
  layout.rocks = rocks.filter((q) => !layout.clear.some((c) => Math.hypot(q.x - c.x, q.z - c.z) < c.r + 3));
  return layout;
}

// Terrain height in island-local space. Uses the baked grid once a mesh exists
// so characters stand exactly on the rendered ground.
export function islandHeightAt(layout, x, z) {
  return layout.grid ? gridHeight(layout.grid, x, z) : rawHeight(layout.terra || layout, x, z);
}

// Ground height used for walking: deck planks and quays are solid.
export function walkHeightAt(layout, x, z) {
  const deck = deckAt(layout, x, z); if (deck) return Math.max(deck.y, islandHeightAt(layout, x, z)); // or the shore where it still stands higher
  return Math.max(0.05, shoreDeck(layout, x, z) ?? -9, islandHeightAt(layout, x, z));
}

const SIMPLE_MAT_CACHE = new Map();
function hangingSign(scene, root, sg, mats) {
  const dt = new DynamicTexture(`sign_${sg.type}`, { width: 512, height: 320 }, scene, true), c = dt.getContext();
  c.fillStyle = '#33221a'; c.fillRect(0, 0, 512, 320); c.strokeStyle = '#c99b3f'; c.lineWidth = 12; c.strokeRect(14, 14, 484, 292);
  c.fillStyle = '#ead7a8'; c.textAlign = 'center';
  const words = String(sg.label).split(' '), half = Math.ceil(words.length / 2), lines = words.length > 2 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [words.join(' ')];
  c.font = `bold ${lines.some((l) => l.length > 11) ? 50 : 66}px Georgia`; lines.forEach((l, i) => c.fillText(l, 256, lines.length > 1 ? 140 + i * 84 : 180, 440)); dt.update();
  const m = new Mat(`signMat_${sg.type}`, scene); m.diffuseTexture = dt; m.roughness = 0.8; root.onDisposeObservable.addOnce(() => m.dispose(false, true));
  const dx = Math.cos(sg.ry), dz = -Math.sin(sg.ry);
  // Two back-to-back faces, so the lettering reads correctly from either side.
  for (const s of [0, Math.PI]) {
    const p = MeshBuilder.CreatePlane('sign', { width: 1.5, height: 0.94 }, scene); p.material = m; p.metadata = { noMerge: true };
    p.rotation.y = sg.ry + Math.PI / 2 + s; const o = s ? 0.035 : -0.035; p.position.set(sg.x + dx * o, sg.y, sg.z + dz * o); p.parent = root;
  }
  const arm = MeshBuilder.CreateBox('signArm', { width: 0.07, height: 0.07, depth: 1.7 }, scene); arm.material = mats.iron; arm.rotation.y = sg.ry; arm.position.set(sg.x, sg.y + 0.56, sg.z); arm.parent = root;
}

function mat(scene, name, hex, gloss = 0.08, opts = {}) {
  // Unlit/texture-free decorative materials (produce, blooms, rope, flags) are
  // cached by colour so identical parts can merge into single draw calls.
  const textured = !!(opts.texture || opts.roughness != null || opts.metallic != null || opts.emissive);
  const cacheKey = textured ? null : `${scene.uid || 0}|${hex}|${gloss}`;
  if (cacheKey && SIMPLE_MAT_CACHE.has(cacheKey)) return SIMPLE_MAT_CACHE.get(cacheKey);
  const m = new Mat(name, scene);
  m.diffuseColor = opts.tintWhite ? new Color3(1, 1, 1) : Color3.FromHexString(hex);
  if (opts.texture) m.diffuseTexture = opts.texture;
  if (opts.roughness != null) m.roughness = opts.roughness;
  if (opts.metallic != null) m.metallic = opts.metallic;
  if (opts.roughness == null && opts.metallic == null) {
    m.specularColor = new Color3(gloss, gloss, gloss);
    m.specularPower = 32;
  }
  if (opts.environmentIntensity != null) m.environmentIntensity = opts.environmentIntensity;
  if (cacheKey) SIMPLE_MAT_CACHE.set(cacheKey, m);
  return m;
}

/** Raise an island on the horizon a little at a time. The first thing yielded is its root, to be put in place. */
export function* distantIslandSteps(scene, port) {
  const layout = generateTownLayout(port);
  layout.nation = port.owner || port.nation;
  const root = new TransformNode(`far_${port.id}`, scene);
  yield root;
  const style = layout.style;
  const terrain = yield* terrainSteps(scene, layout, { segments: 104, name: `farTerrain_${port.id}` });
  terrain.parent = root; yield;
  // The same buildings that stand ashore, at reduced detail, so nothing pops.
  const prof = townProfile(port);
  const town = new TransformNode(`farTown_${port.id}`, scene); town.parent = root;
  const arch = yield* architectureSteps(scene, layout, town, { wealth: prof.wealth, defense: prof.defense, detail: 0, breach: port.breach || 0 });
  buildHarbour(scene, layout, town, { detail: 0 }); yield;
  const shore = buildShore(scene, layout, root, { detail: 0 }); yield;
  const flora = yield* foliageSteps(scene, yield* plantSteps(layout, { distant: true }), root, { distant: true });
  yield;
  const stacks = new TransformNode(`farStacks_${port.id}`, scene); stacks.parent = root;
  if (rocksReady()) scatterRocks(scene, { ...layout, rocks: [] }, stacks); // a pilot must see what the surf is breaking on
  return {
    root, layout, flora,
    // Houses are a pixel or two beyond this; the painted ground carries the town.
    setDistance(d) { flora.farOff?.(d); const near = d < 1700; if (town.isEnabled(false) !== near) town.setEnabled(near); if (stacks.isEnabled(false) !== d < 1300) stacks.setEnabled(d < 1300); if (near) shore.update(scene.getEngine().getDeltaTime() / 1000); },
    position: port,
    /** The state of the fort's walls, for those who pass by sea. */
    breachFort(level) { for (const f of arch?.forts || []) if (f.breach !== level) for (const m of f.set(level)) { m.computeWorldMatrix(true); m.freezeWorldMatrix(); } },
    dispose() { root.dispose(false, false); },
  };
}

export function buildPortVisuals(scene, port, { quality = 'high', deferPeople = false, profile = null, camera = null } = {}) {
  const layout = generateTownLayout(port);
  const prof = profile || townProfile(port);
  layout.profile = prof;
  layout.nation = prof.owner || port.nation;
  const root = new TransformNode(`port_${port.id}`, scene);
  let disposedFlag = false;
  const baseStyle = styleFor(port);
  const wealth = prof.wealth;
  const wealthTag = prof.poor ? 'poor' : wealth === 4 ? 'opulent' : wealth === 3 ? 'rich' : 'modest';
  // Wealth reshapes the town palette: patched and weathered when poor, limewashed
  // and gilt-trimmed when rich.
  const style = {
    ...baseStyle,
    wall: mixHex(baseStyle.wall, wealth >= 3 ? '#f4ead8' : '#5f584c', wealth >= 3 ? 0.18 : wealth <= 1 ? 0.24 : 0),
    wall2: shadeHex(baseStyle.wall2, wealth <= 1 ? -0.2 : wealth >= 3 ? 0.08 : 0),
    roof: shadeHex(baseStyle.roof, wealth <= 1 ? -0.16 : wealth >= 3 ? 0.08 : 0),
    trim: wealth >= 3 ? mixHex(baseStyle.trim, '#e8c26a', 0.22) : wealth <= 1 ? mixHex(baseStyle.trim, '#7e7462', 0.35) : baseStyle.trim,
    road: shadeHex(baseStyle.road, wealth <= 1 ? -0.22 : wealth >= 3 ? 0.06 : 0),
    awning: wealth <= 1 ? mixHex(baseStyle.awning, '#6e6253', 0.5) : wealth >= 4 ? mixHex(baseStyle.awning, '#e8c26a', 0.18) : baseStyle.awning,
  };
  const key = layout.style;
  const woodTex = woodPlankTexture(scene, 'townwood', { base: '#5a4128', plank: '#7a5a36', grain: '#2e1e12' });
  const woodTex2 = woodPlankTexture(scene, 'towndock', { base: '#7a6246', plank: '#98805c', grain: '#3a2a19' });
  const cobble = cobbleTexture(scene, `${key}_${wealthTag}`, style.road);
  cobble.uScale = 10; cobble.vScale = 10;
  const lightsCfg = prof.lights;
  const mats = {
    wall: sharedMat(`${key}_${wealthTag}_wall`, () => mat(scene, `wall_${key}_${wealthTag}`, style.wall, 0.07, { texture: plasterTexture(scene), roughness: 0.86, environmentIntensity: 0.5 })),
    wall2: sharedMat(`${key}_${wealthTag}_wall2`, () => mat(scene, `wall2_${key}_${wealthTag}`, style.wall2, 0.07, { texture: plasterTexture(scene), roughness: 0.88, environmentIntensity: 0.45 })),
    wall3: sharedMat(`${key}_${wealthTag}_wall3`, () => mat(scene, `wall3_${key}_${wealthTag}`, mixHex(style.wall, style.trim, 0.32), 0.07, { texture: plasterTexture(scene), roughness: 0.84, environmentIntensity: 0.5 })),
    roof: sharedMat(`${key}_${wealthTag}_roof`, () => mat(scene, `roof_${key}_${wealthTag}`, style.roof, 0.07, { texture: roofTileTexture(scene), roughness: 0.8, environmentIntensity: 0.45 })),
    roof2: sharedMat(`${key}_${wealthTag}_roof2`, () => mat(scene, `roof2_${key}_${wealthTag}`, shadeHex(style.roof, -0.15), 0.07, { texture: roofTileTexture(scene), roughness: 0.82, environmentIntensity: 0.45 })),
    trim: sharedMat(`${key}_${wealthTag}_trim`, () => mat(scene, `trim_${key}_${wealthTag}`, style.trim, 0.18, { texture: plasterTexture(scene), roughness: 0.62, environmentIntensity: 0.55 })),
    stone: sharedMat(`stone_${wealthTag}`, () => mat(scene, `townStone_${wealthTag}`, shadeHex('#8a8272', wealth <= 1 ? -0.14 : 0), 0.05, { texture: stoneTexture(scene), roughness: 0.9, environmentIntensity: 0.45 })),
    wood: sharedMat('wood', () => mat(scene, 'townWood', '#5a4128', 0.04, { texture: woodTex, tintWhite: true, roughness: 0.72, environmentIntensity: 0.45 })),
    wood2: sharedMat('wood2', () => mat(scene, 'townWood2', '#7a5a36', 0.04, { texture: woodTex2, tintWhite: true, roughness: 0.74, environmentIntensity: 0.45 })),
    thatch: sharedMat('thatch', () => mat(scene, 'townThatch', '#8a7442', 0.02, { texture: thatchTexture(scene), roughness: 0.96, environmentIntensity: 0.35 })),
    awning: sharedMat(`${key}_${wealthTag}_awning`, () => mat(scene, `awn_${key}_${wealthTag}`, style.awning, 0.04, { texture: awningTexture(scene, `${key}_${wealthTag}`, style.awning), tintWhite: true, roughness: 0.82, environmentIntensity: 0.4 })),
    awningAlt: sharedMat(`${key}_${wealthTag}_awning2`, () => mat(scene, `awn2_${key}_${wealthTag}`, style.awning, 0.04, { texture: awningTexture(scene, `${key}2_${wealthTag}`, shadeHex(style.awning, -0.3)), tintWhite: true, roughness: 0.82, environmentIntensity: 0.4 })),
    iron: sharedMat('iron', () => mat(scene, 'townIron', '#2c2c30', 0.6, { roughness: 0.42, metallic: 0.72, environmentIntensity: 0.6 })),
    dirt: sharedMat(`dirt_${wealthTag}`, () => mat(scene, `townDirt_${wealthTag}`, shadeHex('#9a835e', wealth <= 1 ? -0.18 : 0.04), 0.03, { texture: woodGrainTexture(scene), roughness: 0.96, environmentIntensity: 0.3 })),
    window: sharedMat(`window_${wealthTag}`, () => {
      const dt = windowTexture(scene);
      const m = new Mat(`townWindow_${wealthTag}`, scene);
      m.diffuseColor = new Color3(1, 1, 1);
      m.diffuseTexture = dt;
      m.emissiveTexture = dt;
      m.emissiveColor = new Color3(1, 0.82, 0.5).scale(0.16 * (0.6 + lightsCfg.windowsLit));
      m.roughness = 0.28;
      m.metallic = 0;
      m.environmentIntensity = 0.7;
      return m;
    }),
    lantern: sharedMat(`lantern_${wealthTag}`, () => {
      const m = new Mat(`townLantern_${wealthTag}`, scene);
      const c = Color3.FromHexString(lightsCfg.color);
      m.diffuseColor = c.scale(0.9);
      m.emissiveColor = c.scale(0.55 + lightsCfg.intensity * 0.35);
      m.roughness = 0.45;
      m.metallic = 0;
      return m;
    }),
    leaf: sharedMat('leaf', () => {
      const m = new Mat('townLeaf', scene);
      m.diffuseColor = new Color3(1, 1, 1);
      m.diffuseTexture = foliageTexture(scene);
      m.roughness = 0.86;
      m.metallic = 0;
      m.backFaceCulling = false;
      return m;
    }),
    road: sharedMat(`${key}_${wealthTag}_road`, () => {
      const m = mat(scene, `road_${key}_${wealthTag}`, style.road, 0.04, { texture: cobble, tintWhite: true, roughness: 0.9, environmentIntensity: 0.4 });
      return m;
    }),
  };
  let curfew = false;
  const timings = {}; let _t = performance.now();
  const nightLights = [];
  const townMask = paintTownMask(scene, layout);
  const island = buildTerrain(scene, layout, { segments: quality === 'low' ? 150 : 240, mask: townMask });
  timings.island = performance.now() - _t; _t = performance.now();
  island.parent = root;

  // ---- Plaza, harbour road, ramps and scenic paths ----
  const plazaR = layout.plateau * 0.36;
  // ---- Dock: weathered planks, piles, ropes, lanterns, cargo and moored boats ----
  const dock = new TransformNode(`dock_${port.id}`, scene);
  buildHarbour(scene, layout, root, { detail: quality === 'low' ? 0 : 2 });
  const shore = buildShore(scene, layout, root, { detail: quality === 'low' ? 0 : 2 });
  for (const f of shore.fires) nightLights.push(new Vector3(f.x, f.y, f.z));
  // Dock lantern posts at the head and foot of the pier.
  for (const dz of [46, 81]) for (const s of [-1, 1]) {
    const post = MeshBuilder.CreateCylinder('dockLampPost', { height: 3.4, diameter: 0.16, tessellation: 6 }, scene);
    post.material = mats.wood; post.position.set(s * 4.4, 3.2, dz); post.parent = dock;
    const arm = MeshBuilder.CreateBox('dockLampArm', { width: 0.9, height: 0.1, depth: 0.1 }, scene);
    arm.material = mats.wood; arm.position.set(s * 4.0, 4.78, dz); arm.parent = dock;
    const lamp = MeshBuilder.CreateCylinder('dockLamp', { height: 0.3, diameterTop: 0.24, diameterBottom: 0.17, tessellation: 4 }, scene);
    lamp.material = mats.lantern; lamp.position.set(s * 3.65, 4.55, dz); lamp.parent = dock;
    const cap = MeshBuilder.CreateCylinder('dockLampCap', { height: 0.16, diameterTop: 0.06, diameterBottom: 0.42, tessellation: 6 }, scene);
    cap.material = mats.iron; cap.position.set(s * 3.65, 4.7, dz); cap.parent = dock;
    nightLights.push(new Vector3(s * 3.65, 4.4, dz));
  }
  dock.parent = root;

  timings.roads = performance.now() - _t; _t = performance.now();
  const arch = buildArchitecture(scene, layout, root, { wealth, defense: prof.defense, stalls: prof.stalls, detail: quality === 'low' ? 1 : 2, breach: port.breach || 0 });
  for (const l of arch.lamps) {
    const lamp = MeshBuilder.CreateCylinder('wallLamp', { height: 0.26, diameterTop: 0.2, diameterBottom: 0.13, tessellation: 4 }, scene);
    lamp.material = mats.lantern; lamp.position.set(l.x, l.y, l.z); lamp.parent = root;
    const hood = MeshBuilder.CreateCylinder('wallLampHood', { height: 0.12, diameterTop: 0.03, diameterBottom: 0.3, tessellation: 4 }, scene);
    hood.material = mats.iron; hood.position.set(l.x, l.y + 0.18, l.z); hood.parent = root; nightLights.push(new Vector3(l.x, l.y, l.z));
  }
  for (const sg of arch.signs) hangingSign(scene, root, sg, mats);
  const flags = layout.buildings.filter((b) => b.grand || b.fort).map((b) => {
    const at = b.flag || { x: b.x, y: TOWN_Y + b.top, z: b.z }, h = b.fort ? 11 : 6;
    const pole = MeshBuilder.CreateCylinder('flagpole', { height: h, diameterBottom: 0.16, diameterTop: 0.08, tessellation: 7 }, scene);
    pole.material = mats.wood; pole.position.set(at.x, at.y + h / 2 - 0.3, at.z); pole.parent = root;
    const flag = createFlag(scene, layout.nation, { width: b.fort ? 5 : 3.6, height: b.fort ? 3.1 : 2.2 });
    flag.position.set(at.x, at.y + h - (b.fort ? 2.1 : 1.6), at.z); flag.parent = root;
    return flag;
  });
  timings.buildings = performance.now() - _t; _t = performance.now();
  // Lantern posts around the plaza and harbour road, driven by town wealth/defence.
  if (!layout.isVillage) for (const l of (layout.lanterns || []).slice(0, Math.max(3, lightsCfg ? prof.lanternCount : 8))) {
    const base = MeshBuilder.CreateCylinder('lampBase', { height: 0.32, diameter: 0.46, tessellation: 8 }, scene);
    base.material = mats.iron; base.position.set(l.x, 2.36, l.z); base.parent = root;
    const post = MeshBuilder.CreateCylinder('lampPost', { height: 3.3, diameter: 0.14, tessellation: 6 }, scene);
    post.material = mats.wood; post.position.set(l.x, 2.2 + 1.65, l.z); post.parent = root;
    const arm = MeshBuilder.CreateBox('lampArm', { width: 0.56, height: 0.08, depth: 0.08 }, scene);
    arm.material = mats.iron; arm.position.set(l.x, 2.2 + 3.26, l.z); arm.parent = root;
    const lamp = MeshBuilder.CreateCylinder('lamp', { height: 0.3, diameterTop: 0.24, diameterBottom: 0.17, tessellation: 4 }, scene);
    lamp.material = mats.lantern; lamp.position.set(l.x, 2.2 + 3.12, l.z); lamp.parent = root;
    const cap = MeshBuilder.CreateCylinder('lampCap', { height: 0.18, diameterTop: 0.06, diameterBottom: 0.46, tessellation: 6 }, scene);
    cap.material = mats.iron; cap.position.set(l.x, 2.2 + 3.27, l.z); cap.parent = root;
    nightLights.push(new Vector3(l.x, 4.4, l.z));
  }
  // ---- Island dressing: palms, broadleaf trees, ferns, flowers, grass, rocks, flotsam ----
  const dressRoot = new TransformNode(`dress_${port.id}`, scene);
  dressRoot.parent = root;
  if (rocksReady()) scatterRocks(scene, layout, dressRoot);
  timings.palms = performance.now() - _t; _t = performance.now();

  // ---- Props, well, flotsam, war barricades, bunting and banners ----
  const dressing = propsReady() ? dressTown(scene, layout, root, prof, { walkable: (x, z) => !(Math.abs(x) < 2.4 && z > 0) && walkHeightAt(layout, x, z) > 1 }) : { meshes: [], seats: [], clutter: [] };
  const inHouse = (x, z, pad) => layout.obstacles.some((o) => Math.abs(x - o.x) < o.w / 2 + pad && Math.abs(z - o.z) < o.d / 2 + pad);
  const furniture = furnishTown(scene, layout, root, prof, {
    heightAt: (x, z) => walkHeightAt(layout, x, z),
    free: (x, z, r) => !inHouse(x, z, r) && !(Math.abs(x) < 3 + r && z > -8) && !dressing.clutter.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r),
  });
  layout.clutter = [...dressing.clutter, ...furniture.clutter, ...shoreBlocks(layout)]; dressing.seats.push(...furniture.seats);
  layout.spots = furniture.spots; layout.beds = furniture.beds; layout.crops = furniture.crops;
  const flora = buildFoliage(scene, plantIsland(layout, { density: { low: 0.35, medium: 0.7, high: 1 }[quality] ?? 1 }), dressRoot); // after the beds, so that nothing wild comes up in them
  const palmsPlanted = flora.count;
  // Hearths: camp and kitchen fires, and smoke from the chimneys of northern towns.
  for (const h of furniture.hearths) if (h.fire) nightLights.push(new Vector3(h.x, h.y + 0.7, h.z));
  const chimneys = layout.buildings.filter((b) => b.stack).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).filter((b, i) => i % 3 === 0).slice(0, 6).map((b) => ({ ...b.stack, fire: 0, smoke: 1.3 }));
  const hearths = new Hearths(scene, root, [...furniture.hearths, ...chimneys, ...shore.fires.map((f) => ({ ...f, fire: 1, smoke: 0.4, night: true }))], quality);
  timings.props = performance.now() - _t; _t = performance.now();
  if (!layout.isVillage && !layout.isMission) {
    const k = new Kit().place(0, 0, 0);
    k.box('rubble', 0, 4.1, -72, 114, 4.2, 1.5, [0.92, 0.88, 0.8]); k.box('ashlar', 0, 6.28, -72, 114.4, 0.18, 1.8);
    for (let i = 0; i < 29; i++) k.box('rubble', -56 + i * 4, 6.85, -71.5, 2.3, 1, 0.55, [0.95, 0.91, 0.84]);
    for (let i = 0; i < 6; i++) { k.box('rubble', -55 + i * 22, 3.9, -71, 1.5, 4.4, 1.1, [0.86, 0.82, 0.74]); }
    k.build(scene, root, `townwall_${port.id}`);
  }
  // Bunting strings across the plaza / market for rich or wartime towns.
  const pennantMeshes = [], clothMats = [];
  if (lightsCfg.bunting) {
    const flagCols = [prof.ownerColors.coat, prof.ownerColors.trim, '#f3e7cf', '#7b2f35'];
    const spans = layout.plan.lines;
    const [cord, ...cloths] = ['#2a2119', ...flagCols].map((hex, i) => { const m = new PBRMaterial(`pennant_${i}`, scene, true); m.albedoColor = Color3.FromHexString(hex).toLinearSpace(); m.metallic = 0; m.roughness = 0.85; m.environmentIntensity = 0.4; m.nearFade = new NearFade(m); clothMats.push(m); return m; });
    let pi = 0;
    for (const [a, b] of spans) {
      const ax = a[0], ay = a[1], az = a[2], bx = b[0], by = b[1], bz = b[2];
      const hang = Array.from({ length: 13 }, (_, k) => { const t = k / 12; return new Vector3(ax + (bx - ax) * t, ay + (by - ay) * t - Math.sin(t * Math.PI) * 1.15 + 0.1, az + (bz - az) * t); });
      const rope = MeshBuilder.CreateTube('buntingRope', { path: hang, radius: 0.011, tessellation: 4 }, scene); rope.material = cord;
      const dir = new Vector3(bx - ax, by - ay, bz - az).normalize();
      rope.parent = root;
      for (let k = 1; k <= 8; k++) {
        const t = k / 9;
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        const y = ay + (by - ay) * t - Math.sin(t * Math.PI) * 1.15;
        const fm = cloths[pi % cloths.length];
        const p = new Mesh(`pennant${pi}`, scene), vd = new VertexData(), ux = dir.x * 0.17, uz = dir.z * 0.17;
        vd.positions = [-ux, 0, -uz, ux, 0, uz, 0, -0.46, 0, -ux, 0, -uz, ux, 0, uz, 0, -0.46, 0]; vd.indices = [0, 1, 2, 3, 5, 4]; vd.normals = [-uz, 0, ux, -uz, 0, ux, -uz, 0, ux, uz, 0, -ux, uz, 0, -ux, uz, 0, -ux].map((v) => v * 5.88); vd.uvs = new Array(12).fill(0); vd.applyToMesh(p);
        p.material = fm; p.position.set(x, y + 0.1, z); p.parent = root;
        pennantMeshes.push(p);
        pi++;
      }
    }
  }
  // Cloth banners with nation/port heraldry around the plaza and dock.
  const bannerMeshes = [];
  const bannerSpots = layout.folk && layout.folk !== 'soldiers' ? [] : layout.plan.banners.slice(0, Math.max(2, lightsCfg.banners));
  bannerSpots.forEach(([bx, bz], bi) => {
    const pole = MeshBuilder.CreateCylinder('bannerPole', { height: 5.6, diameter: 0.13, tessellation: 6 }, scene);
    pole.material = mats.wood; pole.position.set(bx, 2.2 + 2.8, bz); pole.parent = root;
    const cloth = MeshBuilder.CreatePlane(`bannerCloth_${bi}`, { width: 2.1, height: 1.35, sideOrientation: Mesh.DOUBLESIDE }, scene);
    cloth.bakeTransformIntoVertices(Matrix.RotationZ(Math.PI / 2)); cloth.material = flagMaterial(scene, layout.nation);
    cloth.position.set(bx + 0.8, 2.2 + 4.3, bz); cloth.rotation.y = Math.PI + 0.12 + bi * 0.08; cloth.parent = root;
    cloth.metadata = { noMerge: true };
    bannerMeshes.push({ mesh: cloth, phase: bi * 1.3 });
  });

  // Merge static town geometry by material (characters/fauna/banners/island
  // opt out via metadata.noMerge). Cuts draw calls dramatically.
  const townMadeMats = [...clothMats];
  const mergedStatic = mergeStaticTown(root, port.id, townMadeMats);
  timings.merge = performance.now() - _t; _t = performance.now();

  timings.walls = performance.now() - _t; _t = performance.now();
  // ---- Living population: key NPCs, nation/wealth-driven ambient crowd, patrols & fauna ----
  const lodRecords = [];
  const animRecords = [];
  let lodClock = 0;
  let lampClock = 0; let lamps = null; const tenant = {}; // our name on the shared lamps
  let animClock = 0.25; // apply animation LOD on the first update
  const lodDist = quality === 'high' ? 7 : quality === 'medium' ? 5 : 0;
  const collectGear = (rec) => {
    const ch = rec.character;
    if (!ch?.root) return rec;
    rec.gearNodes = ch.root.getChildMeshes().filter((m) => !m.skeleton && m.getTotalVertices() > 0).map((m) => ({ m, on: m.isEnabled() }));
    if (lodDist > 0 && rec.gearNodes.length) lodRecords.push(rec);
    if (quality !== 'low') { rec._animActive = true; animRecords.push(rec); }
    return rec;
  };
  const popRng = new RNG(port.id, `npcs-${prof.wealth}-${prof.defense}-${prof.owner}-${prof.atWar ? 'w' : 'p'}-${prof.ambientCount}`);
  const lights = [];
  let portVisualNight = false;
  const npcDefs = [];
  let npcs = {};
  const crowd = [];
  const guards = [];
  const peopleTasks = [];
  let peopleMade = false;
  let peopleProgress = 0;
  let peopleTotal = 0;
  const yAt = (x, z) => {
    if (Math.abs(x) < 5 && z > 42) return 1.64;
    return 2.26;
  };
  const hitsBuilding = (x, z, pad = 0.9) => (layout.obstacles || []).some((o) => Math.abs(x - o.x) < o.w / 2 + pad && Math.abs(z - o.z) < o.d / 2 + pad);
  const p = layout.points;
  // Townsfolk are drawn by one GPU crowd; the old per-skeleton path only covers missing assets.
  const throng = peopleReady() ? new Crowd(scene) : null;
  const makePerson = (o) => { if (o.kind === 'priest' && reformed(port)) o = { ...o, ...parsonLook(port) }; return throng ? throng.actor(o) : createCharacter(scene, o); }; // a parson in black, where there are no friars
  const fixedList = [];
  const castOf = (kind, female) => (kind === 'governor' && port.governor ? { kind, ...governorLook(port.governor) } : kind === 'daughter' ? daughterLook(port.daughterId) : { kind, name: `${port.id}_${kind}`, female }); // the governor at the door is the one behind the desk
  fixedList.push(['governor', port.governor, p.governor, false, 'armsFolded']);
  if (port.daughterId) fixedList.push(['daughter', port.daughterName || 'The Governor\u2019s Daughter', p.daughter, true, 'idle']);
  fixedList.push(['tavern', 'Tavern Keeper', p.tavern, false, 'workLantern']);
  fixedList.push(['merchant', 'Merchant', p.market && { ...p.market, z: p.market.z + (layout.buildings.find((b) => b.type === 'market')?.open ? 9 : 0) }, false, 'talk']);
  fixedList.push(['shipwright', 'Shipwright', p.shipwright, false, 'armsFolded']);
  fixedList.push(['priest', reformed(port) ? 'Parson' : 'Priest', p.church, false, 'armsFolded']);
  fixedList.push(['guard', 'Jailer', p.prison, false, 'armsFolded']);
  if (layout.isVillage) {
    fixedList.push([layout.local, layout.folk ? port.governor : 'Cacique', p.chief, false, 'armsFolded']);
    if (!layout.folk || prof.ambientCount > 3) fixedList.push([layout.local, 'Trader', p.market, !layout.folk, 'talk']);
  }
  if (layout.isMission) fixedList.push(['native', 'Mission Guide', p.mission, false, 'talk']);

  // Quality scaling: keep every role systemic, but cap how many of the ambient
  // roster are individually rigged/animated on medium/low presets.
  // Draw-call budget: full UAL rigs everywhere are costly at 1080p high, so the
  // visible rigged roster is capped per preset while the profile still carries
  // the full simulation target (ambientTarget). Proportional caps preserve the
  // wealth/war signal (rich > poor) on every preset.
  const crowdCap = throng ? { low: 14, medium: 40 }[quality] ?? 120 : quality === 'high' ? 10 : quality === 'medium' ? 8 : 6;
  const guardCap = throng ? 8 : quality === 'high' ? 4 : quality === 'medium' ? 3 : 2;
  const richScale = clamp(prof.ambientCount / 26, 0.3, 1) * (layout.young ? 0.25 + 0.25 * (port.built ?? 1) : 1); // two hundred settlers do not fill a street
  const visibleCrowdCap = Math.max(3, Math.round(crowdCap * richScale));
  const visibleGuardCap = Math.max(1, Math.round(guardCap * clamp(prof.guards / 9, 0.25, 1)));
  // The town's notables stand at their doors as they always have, but they are not made of stone: rain sends them under the eaves and a storm indoors.
  const residence = (n, yaw) => life?.add({ character: n.character, role: n.kind, kind: n.kind, name: n.label, x: n.x, z: n.z, fixed: true, awake: true, basket: false, posts: [{ x: n.x, z: n.z, yaw, state: n.state, long: true }] });
  // Fixed NPCs first so interactions exist as soon as the town appears.
  let fixedBatch = [];
  const pushFixedTask = (def) => {
    fixedBatch.push(def);
    if (fixedBatch.length >= 2) {
      const batch = fixedBatch; fixedBatch = [];
      peopleTasks.push(() => {
        for (const [kind, label, point, female, state] of batch) {
          if (!point) continue;
          const x = point.x + Math.cos(point.yaw || 0) * 1.3, z = point.z - Math.sin(point.yaw || 0) * 1.3;
          const c = makePerson({ ...castOf(kind, female), scale: 1, quality, minimalGear: true, static: quality === 'low' });
          c.setPosition(x, yAt(x, z), z);
          c.setRotation(point.yaw || 0);
          c.root.parent = root;
          c.setBaseState?.(state || 'idle');
          npcDefs.push(collectGear({ kind, label, x, z, character: c, state: state || 'idle', role: kind }));
          npcs[kind] = c; residence(npcDefs.at(-1), point.yaw || 0);
        }
      });
    }
  };
  for (const def of fixedList) pushFixedTask(def);
  if (fixedBatch.length) { const batch = fixedBatch; fixedBatch = []; peopleTasks.push(() => { for (const [kind, label, point, female, state] of batch) { if (!point) continue; const x = point.x + Math.cos(point.yaw || 0) * 1.3, z = point.z - Math.sin(point.yaw || 0) * 1.3; const c = makePerson({ ...castOf(kind, female), scale: 1, quality, minimalGear: true, static: quality === 'low' }); c.setPosition(x, yAt(x, z), z); c.setRotation(point.yaw || 0); c.root.parent = root; c.setBaseState?.(state || 'idle'); npcDefs.push(collectGear({ kind, label, x, z, character: c, state: state || 'idle', role: kind })); npcs[kind] = c; residence(npcDefs.at(-1), point.yaw || 0); } }); }

  const harbour = throng ? planHarbour(layout, { rich: prof.wealth }) : null; if (harbour) layout.clutter.push(...harbour.clutter);
  const cover = throng ? shelters(layout, overhead(arch.meshes, TOWN_Y), {
    stalls: prof.stalls, rng: new RNG(port.id, 'cover'),
    clear: (x, z) => Math.abs(walkHeightAt(layout, x, z) - TOWN_Y) < 0.5 && !layout.buildings.some((b) => !b.open && !(b.kind === 'native' || (layout.isVillage && b.house)) && Math.abs(x - b.x) < b.w / 2 + 0.3 && Math.abs(z - b.z) < b.d / 2 + 0.3) && !layout.clutter.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 0.18),
  }) : [];
  const life = throng ? createTownLife({ cover, pieces: harbour.pieces,  scene, root, layout, prof, port, seats: dressing.seats, heightAt: (x, z) => walkHeightAt(layout, x, z), hits: hitsBuilding }) : null;
  if (life) life.ctx.others = guards;
  // Zones where ambient townsfolk gather.
  const mkB = layout.buildings.find((b) => b.type === 'market');
  const zones = {
    market: mkB ? { x: mkB.x, z: mkB.z + 3, xr: 15, zr: 12 } : { x: 0, z: 10, xr: 12, zr: 10 },
    plaza: { x: layout.plan.square.x, z: layout.plan.square.z, xr: layout.plan.square.w * 0.42, zr: layout.plan.square.d * 0.42 },
    road: { x: 0, z: 27, xr: 4.2, zr: 12 },
    dock: { x: 0, z: 60, xr: 3.2, zr: 16 },
    church: p.church ? { x: p.church.x, z: p.church.z, xr: 6, zr: 5 } : { x: -8, z: 14, xr: 8, zr: 8 },
    tavern: p.tavern ? { x: p.tavern.x, z: p.tavern.z, xr: 6, zr: 5 } : { x: 10, z: 14, xr: 8, zr: 6 },
    governor: p.governor ? { x: p.governor.x, z: p.governor.z, xr: 9, zr: 6 } : { x: 0, z: 16, xr: 10, zr: 8 },
    shipwright: p.shipwright ? { x: p.shipwright.x, z: p.shipwright.z, xr: 7, zr: 5 } : { x: 16, z: 24, xr: 8, zr: 8 },
  };
  const roleZone = (role, rng) => {
    if (layout.isVillage) return rng.next() < 0.5 ? zones.market : zones.plaza;
    switch (role) {
      case 'merchant': case 'vendor': case 'pickpocket': case 'smuggler': return zones.market;
      case 'patrician': case 'courtier': case 'musician': case 'child': return rng.next() < 0.7 ? zones.plaza : zones.governor;
      case 'dockworker': case 'sailor': return rng.next() < 0.72 ? zones.dock : zones.road;
      case 'beggar': case 'refugee': return rng.next() < 0.5 ? zones.church : zones.road;
      case 'drunk': case 'tavern': case 'scoundrel': return rng.next() < 0.65 ? zones.tavern : zones.dock;
      case 'blacksmith': case 'carpenter': case 'shipwright': return zones.shipwright;
      case 'native': return rng.next() < 0.5 ? zones.market : zones.plaza;
      default: return rng.next() < 0.5 ? zones.plaza : zones.road;
    }
  };
  const sampleSpot = (zone, rng) => {
    for (let k = 0; k < 10; k++) {
      const x = zone.x + rng.float(-1, 1) * zone.xr;
      const z = zone.z + rng.float(-1, 1) * zone.zr;
      if (hitsBuilding(x, z, 1.1)) continue;
      if (walkHeightAt(layout, x, z) < 1.0) continue;
      return { x, z };
    }
    return { x: zone.x, z: zone.z };
  };
  // Guard patrol roster from the profile (war adds soldiers and checkpoints).
  const guardRoster = [];
  const gCount = Math.max(1, Math.min(prof.guards, visibleGuardCap));
  for (let i = 0; i < gCount; i++) {
    const kind = layout.isVillage ? layout.local : (prof.atWar && i % 2 === 1 ? 'soldier' : 'guard');
    const gpost = layout.guards[i % layout.guards.length];
    const isCheckpoint = prof.atWar && i < prof.warVisual.checkpoints && !layout.isVillage;
    let sx = gpost.patrol[0].x, sz = gpost.patrol[0].z;
    if (isCheckpoint) { sx = i === 0 ? 0 : i % 2 ? -2.2 : 2.2; sz = i === 0 ? 37.5 : 20.5 - Math.floor((i - 1) / 2) * 7; }
    // More men than beats: the spare ones walk at a comrade's shoulder, not inside him.
    const lap = isCheckpoint ? 0 : Math.floor(i / layout.guards.length), abreast = lap * 0.85;
    guardRoster.push({ kind, x: sx + abreast, z: sz + abreast, patrolIndex: i % layout.guards.length, stationary: isCheckpoint, abreast });
  }
  // Guard creation tasks (2 per task), before the general crowd.
  for (let b = 0; b < guardRoster.length; b += 2) {
    const batch = guardRoster.slice(b, b + 2).map((gr, j) => ({ ...gr, idx: b + j }));
    peopleTasks.push(() => {
      for (const gr of batch) {
        const c = makePerson({ kind: gr.kind, name: `${port.id}_${gr.kind}${gr.idx}`, color: layout.isVillage ? null : prof.ownerColors.coat, scale: gr.kind === 'soldier' ? 1.02 : 1, quality, minimalGear: true, static: quality === 'low' });
        c.setPosition(gr.x, yAt(gr.x, gr.z), gr.z);
        c.setRotation(popRng.float(0, 6.28));
        c.root.parent = root;
        if (gr.stationary) c.setBaseState?.('armsFolded');
        guards.push(collectGear({
          character: c, kind: gr.kind, role: gr.kind, x: gr.x, z: gr.z, homeX: gr.x, homeZ: gr.z,
          patrolIndex: gr.patrolIndex, pointIndex: 0, stationary: gr.stationary, abreast: gr.abreast, pause: gr.patrolIndex * 0.7, speed: 1.3,
          guard: true, state: gr.stationary ? 'stand' : 'patrol',
        }));
      }
    });
  }
  // Ambient crowd roster from the simulation-driven profile.
  const crowdRoster = [];
  const civil = prof.ambient.filter((r) => r !== 'guard' && r !== 'soldier');
  // The simulated roster names the mix of trades; a full-size street repeats it.
  const crowdRoles = (throng && !layout.folk && !layout.few ? Array.from({ length: 9 }, () => civil).flat() : civil).slice(0, visibleCrowdCap);
  const crowdRng = new RNG(port.id, `crowd-${prof.wealth}-${prof.defense}-${prof.owner}-${prof.atWar ? 'w' : 'p'}-${prof.ambientCount}-${prof.blockade ? 'b' : 'o'}`);
  for (let i = 0; i < crowdRoles.length; i++) {
    const role = crowdRoles[i];
    const beh = ROLE_BEHAVIOUR[role] || { state: 'idle', stationary: false };
    const zone = roleZone(role, crowdRng);
    const spot = sampleSpot(zone, crowdRng);
    const female = ['courtier', 'daughter'].includes(role) || (['vendor', 'merchant', 'musician', 'pickpocket', 'child', 'smuggler', 'tavern', 'native', 'sailor'].includes(role) && crowdRng.next() < 0.38);
    const isChild = role === 'child';
    // Dress quality: richer ports put their people in finer colours.
    let color = null;
    if (!['native', 'patriarch', 'patrician', 'courtier'].includes(role) && crowdRng.next() < 0.72) {
      const cols = prof.dressTier.colors;
      color = cols[Math.floor(crowdRng.next() * cols.length)];
    }
    const stationary = beh.stationary || role === 'beggar' || role === 'refugee' || role === 'musician' || role === 'vendor' || role === 'merchant' || role === 'drunk';
    const rng2 = new RNG(port.id, `crowd-ai-${i}`);
    crowdRoster.push({
      role, x: spot.x, z: spot.z, homeX: spot.x, homeZ: spot.z, zone, female, color,
      stationary, range: role === 'child' ? 6 : role === 'pickpocket' ? 8 : 5 + crowdRng.next() * 4,
      speed: role === 'child' ? 1.9 : role === 'dockworker' || role === 'sailor' ? 1.25 : 1.0 + crowdRng.next() * 0.35,
      state: beh.state, rng2,
    });
  }
  for (let b = 0; b < crowdRoster.length; b += 3) {
    const batch = crowdRoster.slice(b, b + 3).map((c, j) => ({ ...c, idx: b + j }));
    peopleTasks.push(() => {
      for (const cr of batch) {
        const c = makePerson({ kind: cr.role, name: `${port.id}_${cr.role}${cr.idx}`, female: cr.female, color: cr.color, scale: cr.role === 'child' ? 1 : 0.96 + (cr.idx % 3) * 0.025, quality, minimalGear: true, static: quality === 'low' });
        c.setPosition(cr.x, yAt(cr.x, cr.z), cr.z);
        c.setRotation(cr.rng2.float(0, 6.28));
        c.root.parent = root;
        if (cr.stationary) c.setBaseState?.(cr.state);
        const person = collectGear({
          character: c, role: cr.role, kind: cr.role, x: cr.x, z: cr.z, homeX: cr.homeX, homeZ: cr.homeZ,
          zone: cr.zone, stationary: cr.stationary, range: cr.range, speed: cr.speed, moving: 0,
          tx: cr.x, tz: cr.z, pause: cr.rng2.float(0.2, 4), idle: cr.rng2.float(0, 10), state: cr.state,
          rng: cr.rng2, dressColor: cr.color, name: townName(prof.owner, cr.female, cr.idx * 5 + 3),
        });
        crowd.push(person); life?.add(person);
      }
    });
  }
  peopleTotal = peopleTasks.length;
  // Lights + finalization task.
  peopleTasks.push(() => {
    const nl = quality === 'low' ? 2 : 4;
    lamps = lampPool(scene, nl); lights.push(...lamps.lights);
    applyNight(portVisualNight);
  });
  let peopleTimer = null;
  const runPeople = () => {
    peopleTimer = null; if (disposedFlag) return;
    const task = peopleTasks.shift();
    if (task) { task(); peopleProgress++; setTimeout(runPeople, 0); }
  };
  // A town sighted from sea is peopled at leisure; one you land in, at once.
  const makePeople = (now = true) => {
    if (peopleMade) { if (now && peopleTimer) { clearTimeout(peopleTimer); runPeople(); } return; }
    peopleMade = true;
    peopleTotal = peopleTasks.length;
    if (deferPeople && !now) peopleTimer = setTimeout(runPeople, 5000); else runPeople();
  };
  // Fauna lives immediately so animals are visible from the first frame.
  if (life) for (const [i, h] of [...shoreHands(layout), ...(quality === 'low' ? harbour.hands.slice(-5) : harbour.hands)].entries()) peopleTasks.push(() => { // the hands who work the landmarks
    if (!h.posts.length) return; const kind = h.kind ? h.kind : h.role === 'lookout' ? 'guard' : layout.isVillage ? layout.local : h.role, p0 = h.posts[0], c = makePerson({ kind, name: `${port.id}_${h.role}${i}`, female: !!h.female, scale: h.scale || 1, quality, minimalGear: true, static: quality === 'low' });
    c.setPosition(p0.x, walkHeightAt(layout, p0.x, p0.z), p0.z); c.root.parent = root;
    c.laden = h.role === 'clerk' || !!h.basket; crowd.push(life.add({ character: c, role: h.role, kind, x: p0.x, z: p0.z, homeX: p0.x, homeZ: p0.z, stationary: true, posts: h.posts, awake: h.awake, hails: h.hails, basket: h.basket, keeps: h.kind, name: townName(prof.owner, !!h.female, i * 11 + 5) }));
  });
  const boats = life && quality !== 'low' ? new HarbourBoats({ scene, root, layout, plan: harbour, makePerson, heightAt: (x, z) => walkHeightAt(layout, x, z) }) : null;
  const fauna = createTownFauna(scene, root, layout, prof, { quality });
  const stage = life ? new Stage({ scene, root, layout, prof, port, life, fauna, makePerson, heightAt: (x, z) => walkHeightAt(layout, x, z) }) : null;
  timings.fauna = performance.now() - _t; _t = performance.now();

  function applyNight(night) {
    portVisualNight = !!night;
    const cols = Color3.FromHexString(lightsCfg.color).toLinearSpace();
    const lit = night ? (0.75 + lightsCfg.windowsLit * 1.4) : (0.14 + lightsCfg.windowsLit * 0.08);
    mats.window.emissiveColor = cols.scale(lit);
    surfaceMaterial(scene, 'glass').emissiveColor = night ? cols.scale(0.5 + lightsCfg.windowsLit * 1.1) : new Color3(0, 0, 0);
    mats.lantern.emissiveColor = cols.scale(night ? 3.2 : 0.25);
    lampClock = 0; if (!night && lamps?.owner === tenant) for (const l of lights) l.intensity = 0;
  }

  const PROFILE_SIG = `${prof.owner}|${prof.wealth}|${prof.defense}|${prof.atWar ? 'w' : 'p'}|${prof.blockade ? 'b' : 'o'}|${Math.round(prof.unrest * 5)}|${prof.isHaven ? 'h' : ''}`;
  let t = 0;
  let lastNight = null;
  // People and beasts are drawn by the scene, not under the town's root: hiding the town must hide them too.
  root.onEnabledStateChangedObservable.add(() => { if (root.isEnabled()) return; throng?.hide(); fauna?.herd?.hide(); if (stage?.blades) { stage.blades.begin(); stage.blades.end(); } });
  const api = {
    buildTimings: timings,
    root, layout, island, flora, flags, throng, life, stage, fires: furniture.hearths.filter((h) => h.fire), seats: dressing.seats, layoutPoints: layout.points, npcs, crowd, guards, lights, fauna, boats,
    profile: prof, profileSignature: PROFILE_SIG, reachable: true,
    get peopleReady() { return peopleMade && peopleProgress >= peopleTotal; },
    /** Knock the fort about: 0 whole, 1 cracked, 2 breached. */
    breachFort(level) { return arch.forts.flatMap((f) => (f.breach === level ? [] : f.set(level))); },
    get peopleCounts() { return { fixed: npcDefs.length, crowd: crowd.length, guards: guards.length, total: npcDefs.length + crowd.length + guards.length }; },
    townInfo() {
      return {
        portId: port.id, owner: prof.owner, wealth: prof.wealth, defense: prof.defense, wealthTier: prof.wealthTier,
        dress: prof.dress, dressId: prof.dressId, atWar: prof.atWar, warTension: prof.warTension, blockade: prof.blockade, isHaven: prof.isHaven,
        guards: prof.guards, stalls: prof.stalls, lanternCount: prof.lanternCount, ambientTarget: prof.ambientCount,
        ambient: prof.ambient, roleCounts: prof.roleCounts, traits: prof.traits, signature: PROFILE_SIG,
        people: { fixed: npcDefs.length, crowd: crowd.length, guards: guards.length, rosterFixed: fixedList.filter((d) => d[2]).length, rosterCrowd: crowdRoles.length, rosterGuards: guardRoster.length },
        crowdRoles: crowd.map((c) => c.role), guardRoles: guards.map((g) => g.role),
        fauna: fauna?.info || null, palms: palmsPlanted, bunting: pennantMeshes.length, banners: bannerMeshes.length,
        warBarricades: prof.warVisual.barricades, mergedMeshes: mergedStatic.length + arch.meshes.length + furniture.meshes.length + dressing.meshes.length, quality, crowdCap: visibleCrowdCap, guardCap: visibleGuardCap, lodDist, ready: peopleMade && peopleProgress >= peopleTotal,
      };
    },
    setNight(night) { applyNight(night); },
    populatePeople: makePeople,
    /** Streets cleared for a raid or a landing. */
    get curfew() { return curfew; }, set curfew(v) { curfew = v; },
    update(dt, time, night) {
      t += dt;
      if (night != null && night !== lastNight) { lastNight = night; applyNight(night); }
      // The few real lights hop to the lamps nearest the player.
      lampClock -= dt;
      if (portVisualNight && lampClock <= 0 && camera && lights.length) {
        lampClock = 0.35;
        const here = Math.hypot(camera.position.x - root.position.x, camera.position.z - root.position.z) < 170;
        if (here && lamps.owner !== tenant) { lamps.owner = tenant; const warm = Color3.FromHexString(lightsCfg.color).toLinearSpace(); for (const l of lights) l.diffuse = warm; }
        if (!here && lamps.owner === tenant) { lamps.owner = null; for (const l of lights) l.intensity = 0; }
        if (here) {
        const cx = camera.position.x - root.position.x, cz = camera.position.z - root.position.z, fw = camera.getForwardRay(1).direction;
        const near = nightLights.map((v) => ({ v, d: Math.hypot(v.x - cx - fw.x * 9, v.z - cz - fw.z * 9) })).sort((a, b) => a.d - b.d);
        lights.forEach((l, i) => { const n = near[i]; if (n) l.position.set(root.position.x + n.v.x, n.v.y, root.position.z + n.v.z); l.intensity = n ? 3.2 + lightsCfg.intensity * 1.3 : 0; });
        }
      }
      // Gear LOD: distant townsfolk keep their rigged body (and dress colour)
      // but drop small hat/coat/trim sub-meshes, keeping 1080p towns near 60 fps.
      if (lodDist > 0 && camera && lodRecords.length) {
        lodClock += dt;
        if (lodClock >= 0.3) {
          lodClock = 0;
          const camX = camera.position.x - root.position.x, camZ = camera.position.z - root.position.z;
          const maxD2 = lodDist * lodDist;
          for (const rec of lodRecords) {
            const dx = rec.x - camX, dz = rec.z - camZ;
            const near = dx * dx + dz * dz <= maxD2;
            for (const g of rec.gearNodes) {
              if (g.on && !!g.m.isEnabled() !== near) g.m.setEnabled(near);
            }
          }
        }
      }
      // Animation LOD: only the nearest in-view rigged townsfolk tick their
      // 65-bone UAL clips; hidden/far rigs pause their animatables. This keeps
      // the visible street alive while avoiding tens of MB/s of keyframe GC
      // churn (and keeps 1080p port pacing smooth on WebGPU).
      if (!throng && quality !== 'low' && camera && animRecords.length) {
        animClock += dt;
        if (animClock >= 0.2) {
          animClock = 0;
          const animCap = quality === 'high' ? 5 : 3;
          const cand = [];
          for (const rec of animRecords) {
            const wx = root.position.x + rec.x, wz = root.position.z + rec.z;
            const dx = wx - camera.position.x, dz = wz - camera.position.z;
            cand.push({ rec, d2: dx * dx + dz * dz });
          }
          cand.sort((a, b) => a.d2 - b.d2);
          const chosen = new Set();
          for (let i = 0; i < cand.length && i < animCap; i++) chosen.add(cand[i].rec);
          for (const rec of animRecords) {
            const on = chosen.has(rec);
            if (rec._animActive !== on) {
              rec._animActive = on;
              try { rec.character.setAnimationActive?.(on); } catch { /* ignore */ }
            }
          }
        }
      }
      // Ambient crowd.
      if (!curfew) life?.update(dt); if (stage) this.staged = curfew || !api.peopleReady ? null : stage.update(dt);
      if (!life && !curfew) for (const person of crowd) {
        if (person._animActive === false) continue; // frozen until near the camera
        const c = person.character;
        if (person.stationary) {
          c.update(dt, 0, 0);
          if (person.role === 'drunk' && (Math.floor(t + person.idle) % 9 === 0)) { /* occasional sway handled by clip */ }
          continue;
        }
        person.pause -= dt;
        if (person.pause <= 0) {
          const a = person.rng.float(0, Math.PI * 2), d = person.rng.float(1.5, person.range);
          let tx = person.homeX + Math.cos(a) * d, tz = person.homeZ + Math.sin(a) * d;
          // Clamp dock walkers to the pier; reject spots inside buildings.
          if (person.zone === zones.dock) { tx = clamp(tx, -3.4, 3.4); tz = clamp(tz, 45, 80); }
          if (hitsBuilding(tx, tz, 0.8) || walkHeightAt(layout, tx, tz) < 1.0) { tx = person.homeX; tz = person.homeZ; }
          person.tx = tx; person.tz = tz;
          person.pause = person.rng.float(2.2, 6.5);
        }
        const dx = person.tx - person.x, dz = person.tz - person.z, d = Math.hypot(dx, dz);
        if (d > 0.12) {
          const step = Math.min(d, person.speed * dt);
          person.x += (dx / d) * step; person.z += (dz / d) * step;
          c.setRotation(person.yaw = comeRound(person.yaw ?? c.root?.rotation.y ?? 0, Math.atan2(dx, dz), dt, 4));
          person.moving = person.speed > 1.5 ? 0.92 : 0.45;
        } else person.moving = 0;
        c.setPosition(person.x, yAt(person.x, person.z), person.z);
        if (person._animActive !== false) c.update(dt, person.moving, 0);
      }
      // Guards: patrol points, or stand at a wartime checkpoint.
      if (!curfew) for (const g of guards) {
        if (g.led || g._animActive === false) continue; // called off the beat (watchmen.js), or frozen until near the camera
        const c = g.character;
        if (g.stationary) { c.update(dt, 0, 0); continue; }
        const post = layout.guards[g.patrolIndex]?.patrol || [{ x: 0, z: 10 }];
        g.pause -= dt;
        if (g.pause <= 0) {
          const target = post[g.pointIndex % post.length];
          const dx = target.x + g.abreast - g.x, dz = target.z + g.abreast - g.z, d = Math.hypot(dx, dz);
          const there = (o) => o !== g && !o.inside && Math.hypot(o.x - target.x - g.abreast, o.z - target.z - g.abreast) < 1, bout = life?.ctx.bout; // a comrade, or townsfolk with something to discuss: he stops short of them
          if (bout && Math.hypot(target.x - bout.x, target.z - bout.z) < bout.r + 0.6 || d < (guards.some(there) || d < 1.6 && life?.agents.some(there) ? 1.5 : 0.4)) { g.pointIndex = (g.pointIndex + 1) % post.length; g.pause = 1.1 + (g.pointIndex % 3) * 0.4; }
          else {
            g.yaw ??= c.root.rotation.y; const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - g.yaw), Math.cos(Math.atan2(dx, dz) - g.yaw))); g.way = gather(g.moving ? g.way ?? 0 : 0, g.speed, d, off, dt);
            const step = Math.min(d, g.way * dt);
            // Round anybody on the way: a comrade, a porter, the captain.
            const hx = dx / d, hz = dz / d; g.look = (g.look || 0) - dt; if (g.look <= 0 || !g.near) { g.look = 0.2; const you = life?.ctx.player && life.ctx.self; g.near = [...guards, ...(life?.agents || []), ...(you ? [you] : []), ...(bout ? [{ x: bout.x, z: bout.z, r: bout.r / 0.72 }] : [])].filter((o) => o !== g && !o.inside && Math.abs(o.x - g.x) < 4.5 && Math.abs(o.z - g.z) < 4.5); }
            const w = steer(g, hx, hz, g.speed, g.near), give = giveWay(g, g.near, dt), nx = g.x + w.x * step * w.slow + give.x, nz = g.z + w.z * step * w.slow + give.z;
            g.vx = w.x * g.speed * w.slow; g.vz = w.z * g.speed * w.slow;
            if (!hitsBuilding(nx, nz, 0.7)) { g.x = nx; g.z = nz; }
            else { g.pointIndex = (g.pointIndex + 1) % post.length; }
            c.setRotation(g.yaw = comeRound(g.yaw ?? c.root.rotation.y, Math.atan2(w.x, w.z), dt, 3.4)); // a man under a musket does not spin on his heel
            c.setPosition(g.x, 2.26, g.z);
            if (g._animActive !== false) c.update(dt, 0.62, 0);
            g.moving = true;
            continue;
          }
        }
        g.vx = g.vz = 0; g.moving = false; c.setPosition(g.x, 2.26, g.z);
        if (g._animActive !== false) c.update(dt, 0, 0);
      }
      // Key NPCs.
      if (!life || curfew) for (const n of npcDefs) if (n._animActive !== false) n.character.update(dt, 0, 0);
      if (throng && camera) throng.render(camera, quality === 'low' ? 90 : 170);
      // Ambient life: fauna, pennants and banners.
      fauna?.update(dt, t, life?.ctx, camera);
      shore.update(dt); boats?.update(dt, life.ctx, camera);
      hearths.update(dt, portVisualNight, camera);
      for (const b of furniture.afloat) { const on = lie(boats?.sea || (() => 0), root.position.x + b.x, root.position.z + b.z, b.yaw, 1.4); for (const m of b.meshes) { m.position.set(b.x, on.y * 0.85 - 0.2, b.z); m.rotation.set(on.pitch, b.yaw, on.heel); } }
      for (const b of bannerMeshes) { b.mesh.rotation.y = 0.12 + Math.sin(t * 1.4 + b.phase) * 0.16; b.mesh.rotation.z = Math.sin(t * 2.1 + b.phase) * 0.025; }
    },
    get isDisposed() { return disposedFlag; },
    dispose() {
      disposedFlag = true;
      try { stage?.dispose(); life?.dispose(); } catch { /* ignore */ }
      try { boats?.dispose(); throng?.dispose(); } catch { /* ignore */ }
      try { fauna?.dispose(); } catch { /* ignore */ }
      hearths.dispose();
      root.dispose(false, false);
      for (const m of townMadeMats) { try { m.dispose(false, false); } catch { /* ignore */ } }
      if (lamps?.owner === tenant) { lamps.owner = null; for (const l of lights) l.intensity = 0; }
    },
  };
  return api;
}

export { NATION_FLAG };
