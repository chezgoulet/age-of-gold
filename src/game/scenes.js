// Set-piece scene builders used by the non-sailing gameplay modes: a ballroom
// for courtship, a lost-city ruin, a dig site, boarding decks and land-battle
// markers. All are built inside the same Babylon scene — no loading screens.
import {
  MeshBuilder, Mesh, VertexData, StandardMaterial, Color3, Vector3, TransformNode, Quaternion,
  DynamicTexture, PointLight, ParticleSystem, Texture, Color4, GlowLayer,
} from '@babylonjs/core';
import { Mat, woodPlankTexture, sailTexture } from '../render/materials.js';
import { createCharacter } from '../render/character.js';
import { instantiateModel, assetsLoaded } from '../render/assets.js';
import { RNG } from '../core/rng.js';
import { SHIP_BY_ID } from '../sim/content.js';
import { buildPhotoShip, shipsReady } from '../render/shipsPhoto.js';
import { buildCanoe } from '../render/canoe.js';

function mat(scene, name, hex, gloss = 0.1) {
  const m = new Mat(name, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor = new Color3(gloss, gloss, gloss);
  return m;
}

export function buildSimpleShip(scene, classId, { nation = 'Spain', key = 0, quality = 'high', name = '' } = {}) {
  if (shipsReady() && classId === 'war_canoe') return buildCanoe(scene, { nation, nameKey: `ai${key}`, quality });
  if (shipsReady()) return buildPhotoShip(scene, classId, { nation, nameKey: `ai${key}`, quality, name });
  const root = new TransformNode(`simpleShip_${key}`, scene);
  const cls = SHIP_BY_ID.get(classId) || { length: 24, beam: 6, masts: 2, draft: 1.8, maxGuns: 10 };
  const L = cls.length, B = cls.beam, D = cls.draft || 1.8;
  const accent = { England: '#b23a32', France: '#3f62a8', Spain: '#c99b34', Netherlands: '#d07432', Pirate: '#8a2f2b', Native: '#5f8a4c' }[nation] || '#999';
  // Lofted hull.
  const stations = 12, ring = 10;
  const positions = [], indices = [], uvs = [];
  const widthAt = (t) => B / 2 * (t > 0.78 ? Math.max(0.03, (1 - (t - 0.78) * 3.2) * Math.sin(Math.min(1, t * 1.1) * Math.PI * 0.5)) : 0.55 + 0.45 * Math.min(1, t * 4));
  const deckH = 1.5 + L * 0.05;
  for (let si = 0; si <= stations; si++) {
    const t = si / stations, w = widthAt(t), z = (t - 0.42) * L;
    const sheer = deckH * (1 + 0.3 * Math.pow(1 - t, 2) + 0.1 * Math.sin(t * Math.PI));
    const keel = -D * (0.55 + 0.45 * Math.sin(t * Math.PI));
    for (let r = 0; r < ring; r++) {
      const a = (r / ring) * Math.PI * 2, sx = Math.cos(a), sy = Math.sin(a);
      positions.push(sx * w, sy > 0 ? deckH * 0.55 + sy * sheer * 0.45 : keel * (-sy) * 0.92 + deckH * 0.45, z);
      uvs.push(r / ring, t * 3);
    }
  }
  for (let si = 0; si < stations; si++) for (let r = 0; r < ring; r++) {
    const a = si * ring + r, b = si * ring + ((r + 1) % ring), c = (si + 1) * ring + r, d = (si + 1) * ring + ((r + 1) % ring);
    indices.push(a, c, b, b, c, d);
  }
  const normals = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const hull = new Mesh(`hull_${key}`, scene);
  const vd = new VertexData(); vd.positions = positions; vd.indices = indices; vd.normals = normals; vd.uvs = uvs; vd.applyToMesh(hull);
  const hullM = new Mat(`hullMat_${key}`, scene);
  hullM.diffuseTexture = woodPlankTexture(scene, `aiHull_${nation}`, {
    base: nation === 'Pirate' ? '#33271e' : '#5a3d27', plank: nation === 'Pirate' ? '#4a3729' : '#7d5a37', grain: '#2b1c11',
  });
  hullM.diffuseColor = new Color3(1, 1, 1); hullM.roughness = 0.62; hullM.metallic = 0; hullM.environmentIntensity = 0.5;
  hull.material = hullM; hull.parent = root; hull.position.y = 0.25; hull.receiveShadows = true;
  const accM = new Mat(`accMat_${key}`, scene); accM.diffuseColor = Color3.FromHexString(accent); accM.roughness = 0.65;
  const darkM = new Mat(`darkMat_${key}`, scene); darkM.diffuseColor = Color3.FromHexString('#2b1c12'); darkM.roughness = 0.8;
  const gunM = new Mat(`gunM_${key}`, scene); gunM.diffuseColor = Color3.FromHexString('#26282c'); gunM.roughness = 0.42; gunM.metallic = 0.7;
  const stripe = MeshBuilder.CreateBox(`stripe_${key}`, { width: B * 0.87, height: 0.42, depth: L * 0.6 }, scene);
  stripe.material = accM; stripe.parent = root; stripe.position.set(0, 0.25 + deckH * 0.72, -L * 0.02);
  const castle = MeshBuilder.CreateBox(`castle_${key}`, { width: B * 0.78, height: L * 0.065, depth: L * 0.22 }, scene);
  castle.material = hullM; castle.parent = root; castle.position.set(0, 0.25 + deckH + L * 0.02, -L * 0.29);
  const sternTrim = MeshBuilder.CreateBox(`stripeStern_${key}`, { width: B * 0.8, height: 0.28, depth: 0.22 }, scene);
  sternTrim.material = accM; sternTrim.parent = root; sternTrim.position.set(0, 0.25 + deckH * 0.9, -L * 0.44);
  const winM = new Mat(`sternWin_${key}`, scene); winM.diffuseColor = new Color3(1, 0.82, 0.5); winM.emissiveColor = new Color3(1, 0.68, 0.3).scale(0.8);
  for (let w = 0; w < 3; w++) {
    const sw = MeshBuilder.CreateSphere(`sternWin_${w}_${key}`, { diameter: 0.32, segments: 6 }, scene);
    sw.material = winM; sw.scaling.set(0.9, 1.2, 0.35); sw.parent = root; sw.position.set((w - 1) * B * 0.17, 0.25 + deckH * 0.95, -L * 0.447);
  }
  // Gun ports along both sides.
  const ports = Math.min(8, Math.max(2, Math.round((cls.maxGuns || 4) / 2)));
  for (let i = 0; i < ports; i++) {
    const z = (i / Math.max(1, ports - 1) - 0.5) * L * 0.55;
    for (const side of [-1, 1]) {
      const p = MeshBuilder.CreateBox(`port_${key}`, { width: 0.12, height: 0.42, depth: 0.65 }, scene);
      p.material = darkM; p.parent = root; p.position.set(side * (B * 0.445), 0.25 + deckH * 0.66, z);
      const g = MeshBuilder.CreateCylinder(`gun_${key}`, { height: L * 0.055, diameter: 0.16, tessellation: 6 }, scene);
      g.material = gunM; g.rotation.z = Math.PI / 2; g.parent = root; g.position.set(side * (B * 0.49), 0.25 + deckH * 0.66, z);
    }
  }
  // Masts, yards, bowsprit and curved sails.
  const masts = cls.masts || 1;
  const mastH = L * (cls.rig === 'Lateen' ? 0.92 : 1.05);
  const sails = [], mastTop = [];
  const sailMat = new Mat(`sailMat_${key}`, scene);
  sailMat.diffuseTexture = sailTexture(scene, nation); sailMat.diffuseColor = new Color3(1, 1, 1); sailMat.backFaceCulling = false;
  sailMat.emissiveColor = new Color3(0.05, 0.045, 0.035); sailMat.roughness = 0.95; sailMat.metallic = 0; sailMat.environmentIntensity = 0.35;
  const bow = MeshBuilder.CreateCylinder(`bowsprit_${key}`, { height: L * 0.42, diameterTop: 0.07, diameterBottom: 0.2, tessellation: 6 }, scene);
  bow.material = darkM; bow.rotation.x = Math.PI / 2.15; bow.parent = root; bow.position.set(0, 0.25 + deckH + 0.3, L * 0.54);
  for (let i = 0; i < masts; i++) {
    const z = masts === 1 ? L * 0.05 : (i / (masts - 1) - 0.5) * L * 0.52;
    const h = mastH * (i === masts - 1 && masts >= 3 ? 0.82 : 1) * (i === 0 ? 1.06 : 1);
    const mast = MeshBuilder.CreateCylinder(`mast_${key}_${i}`, { height: h, diameterTop: 0.16, diameterBottom: 0.42, tessellation: 7 }, scene);
    mast.material = darkM; mast.parent = root; mast.position.set(0, 0.25 + deckH + h / 2 - 0.2, z);
    mastTop.push({ z, h });
    const levels = cls.rig === 'Lateen' ? 1 : (h > 26 ? 3 : 2);
    for (let l = 0; l < levels; l++) {
      const y = 0.25 + deckH + h * (0.38 + l * 0.2), w = B * (0.98 - l * 0.13);
      if (cls.rig === 'Lateen') {
        const yard = MeshBuilder.CreateCylinder(`yard_${key}_${i}_${l}`, { height: h * 0.95, diameter: 0.13, tessellation: 5 }, scene);
        yard.material = darkM; yard.rotation.z = 1.0; yard.parent = root; yard.position.set(0, y + h * 0.28, z);
        const sail = MeshBuilder.CreatePlane(`sail_${key}_${i}`, { width: B * 1.25, height: h * 0.62, sideOrientation: Mesh.DOUBLESIDE }, scene);
        sail.material = sailMat; sail.position.set(0, y + h * 0.16, z + 0.15); sail.rotation.y = 0.15; sail.rotation.z = -0.28; sail.parent = root;
        sail.metadata = { baseZ: z + 0.15, phase: i * 1.3 + l };
        sails.push(sail);
      } else {
        const yard = MeshBuilder.CreateCylinder(`yard_${key}_${i}_${l}`, { height: w * 1.05, diameter: 0.15, tessellation: 5 }, scene);
        yard.material = darkM; yard.rotation.z = Math.PI / 2; yard.parent = root; yard.position.set(0, y, z);
        const sail = MeshBuilder.CreatePlane(`sail_${key}_${i}_${l}`, { width: w * 0.95, height: h * 0.23, sideOrientation: Mesh.DOUBLESIDE }, scene);
        sail.material = sailMat; sail.position.set(0, y - h * 0.11, z + 0.18); sail.parent = root;
        sail.metadata = { baseZ: z + 0.18, phase: i * 1.1 + l * 0.8 };
        sails.push(sail);
      }
    }
  }
  // Jib for multi-masted ships.
  if (masts >= 2 && cls.rig !== 'Lateen') {
    const jib = MeshBuilder.CreatePlane(`jib_${key}`, { width: B * 0.85, height: L * 0.35, sideOrientation: Mesh.DOUBLESIDE }, scene);
    jib.material = sailMat; jib.position.set(0, 0.25 + deckH + mastH * 0.42, L * 0.38); jib.rotation.y = Math.PI / 2 - 0.2; jib.rotation.z = 0.25; jib.parent = root;
    jib.metadata = { baseZ: L * 0.38, phase: 2.1 }; sails.push(jib);
  }
  // Rigging lines.
  const rigM = new Mat(`rigM_${key}`, scene); rigM.diffuseColor = Color3.FromHexString('#2a1d12'); rigM.roughness = 0.9;
  const line = (a, b, d = 0.05) => {
    const dir = b.subtract(a), len = dir.length();
    if (len < 0.1) return;
    const cyl = MeshBuilder.CreateCylinder('rig', { height: len, diameter: d, tessellation: 4 }, scene);
    cyl.material = rigM; cyl.position.copyFrom(a.add(b).scale(0.5)); cyl.parent = root;
    const axis = Vector3.Cross(new Vector3(0, 1, 0), dir.scale(1 / len));
    if (axis.lengthSquared() > 1e-6) cyl.rotationQuaternion = Quaternion.RotationAxis(axis.normalize(), Math.acos(Math.max(-1, Math.min(1, dir.y / len))));
  };
  for (const m of mastTop) {
    const top = new Vector3(0, 0.25 + deckH + m.h * 0.88, m.z);
    line(top, new Vector3(0, 0.25 + deckH + 0.3, L * 0.55));
    line(top, new Vector3(0, 0.25 + deckH + 0.2, -L * 0.48));
    for (const side of [-1, 1]) for (let s = 0; s < 2; s++) line(new Vector3(0, 0.25 + deckH + m.h * 0.68, m.z), new Vector3(side * B * 0.4, 0.25 + deckH + 0.1, m.z - B * 0.2 + s * B * 0.2), 0.04);
  }
  // Lanterns and nation flag.
  const lampM = new Mat(`lampM_${key}`, scene); lampM.emissiveColor = new Color3(1, 0.68, 0.28); lampM.diffuseColor = new Color3(1, 0.78, 0.4);
  for (const [lx, ly, lz, d] of [[0, 0.25 + deckH + L * 0.075, -L * 0.39, 0.42], [-B * 0.28, 0.25 + deckH + L * 0.07, -L * 0.37, 0.28], [B * 0.28, 0.25 + deckH + L * 0.07, -L * 0.37, 0.28]]) {
    const lamp = MeshBuilder.CreateSphere('lamp', { diameter: d, segments: 6 }, scene);
    lamp.material = lampM; lamp.parent = root; lamp.position.set(lx, ly, lz);
  }
  const flagMat = new Mat(`flagMat_${key}`, scene);
  flagMat.diffuseColor = Color3.FromHexString({ England: '#c9463f', France: '#3f62a8', Spain: '#d8b13c', Netherlands: '#e08a3c', Pirate: '#1e1e1e', Native: '#5f8a4c' }[nation] || '#888');
  flagMat.emissiveColor = flagMat.diffuseColor.scale(0.3); flagMat.backFaceCulling = false;
  const flag = MeshBuilder.CreatePlane(`flag_${key}`, { width: L * 0.15, height: L * 0.075, sideOrientation: Mesh.DOUBLESIDE }, scene);
  flag.material = flagMat; flag.parent = root; flag.position.set(L * 0.075, 0.25 + deckH + mastH * 0.98, -L * 0.2);
  const pennant = MeshBuilder.CreatePlane(`pennant_${key}`, { width: L * 0.06, height: L * 0.16, sideOrientation: Mesh.DOUBLESIDE }, scene);
  pennant.material = flagMat; pennant.parent = root; pennant.position.set(L * 0.03, 0.25 + deckH + mastH * 0.98, mastTop[0]?.z || 0);
  // Deck cargo and two simple deckhands for scale.
  for (const [px, pz, kind] of [[B * 0.22, -L * 0.12, 'barrel'], [-B * 0.24, L * 0.14, 'crate'], [B * 0.24, L * 0.2, 'barrel']]) {
    const m = kind === 'barrel' ? MeshBuilder.CreateCylinder('aiBarrel', { height: 0.9, diameterTop: 0.6, diameterBottom: 0.72, tessellation: 8 }, scene) : MeshBuilder.CreateBox('aiCrate', { size: 0.85 }, scene);
    m.material = darkM; m.parent = root; m.position.set(px, 0.25 + deckH + 0.5, pz);
  }
  // Merge static parts except sails/flag/pennant.
  try {
    const parts = root.getChildMeshes().filter((m) => !m.name.startsWith('sail') && !m.name.startsWith('jib') && !m.name.startsWith('flag') && !m.name.startsWith('pennant'));
    const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, true);
    if (merged) { merged.name = `simpleStatic_${key}`; merged.parent = root; merged.isPickable = false; }
  } catch { /* non-fatal */ }
  return {
    root, hull, cls,
    setNation(n) {
      hull.material = new Mat(`hullMat_${key}_${n}`, scene);
      const hm = hull.material; hm.diffuseTexture = woodPlankTexture(scene, `aiHull_${n}`, { base: n === 'Pirate' ? '#33271e' : '#5a3d27', plank: n === 'Pirate' ? '#4a3729' : '#7d5a37', grain: '#2b1c11' });
      hm.diffuseColor = new Color3(1, 1, 1); hm.roughness = 0.62;
      flagMat.diffuseColor = Color3.FromHexString({ England: '#c9463f', France: '#3f62a8', Spain: '#d8b13c', Netherlands: '#e08a3c', Pirate: '#222', Native: '#5f8a4c' }[n] || '#888');
      sailMat.diffuseTexture = sailTexture(scene, n);
    },
    update(dt, { time = 0, sailState = 2, windDir = 0.8 } = {}) {
      const billow = 0.25 + [0.1, 0.65, 1][Math.round(sailState)] * 0.75;
      for (const s of sails) {
        s.scaling.x = billow;
        s.rotation.z += Math.sin(time * 2.2 + (s.metadata?.phase || 0)) * 0.004;
        if (s.metadata?.baseZ != null) s.position.z = s.metadata.baseZ + Math.sin(time * 1.8 + (s.metadata.phase || 0)) * 0.06 + billow * 0.12;
      }
      flag.rotation.y = Math.sin(time * 4.2) * 0.35 + 0.15;
      flag.rotation.z = Math.sin(time * 3.0 + 0.5) * 0.06;
      pennant.rotation.z = Math.sin(time * 5.8) * 0.22;
    },
    dispose() { root.dispose(false, false); },
  };
}

// Boarding deck characters.
export function buildBoardingDeck(scene, enemyShipVisual, playerVisual) {
  // Uses the existing ship meshes; positions two duelists on the enemy deck.
  const deckY = (enemyShipVisual?.cls?.length || 24) * 0.12 + 1.2;
  const player = createCharacter(scene, { kind: 'captain', name: 'boardPlayer' });
  const enemy = createCharacter(scene, { kind: 'pirate', name: 'boardEnemy' });
  player.setPosition(0, deckY, 2.5);
  enemy.setPosition(0, deckY, -2.5);
  player.setRotation(Math.PI);
  enemy.setRotation(0);
  return { player, enemy, deckY };
}
