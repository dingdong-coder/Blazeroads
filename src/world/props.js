// Blazeroads — roadside props (src/world/props.js, imports three + ./rng.js).
//
// Frozen contract: src/contracts.js (props section + heading convention).
//   forward(θ) = (-sinθ, -cosθ), right(θ) = (cosθ, -sinθ), lat > 0 = right
//   of the centreline. A box's local +z after rotation.y = ψ points along
//   (sinψ, cosψ) in xz; the road direction is ψ = θ + π for a rail.
//
// Determinism rule: every random stream is obtained fresh as
//   createRNG(seed).fork(label)
// with labels that are pure functions of tile coords / fence segment / house
// bucket. Placements are therefore regenerated identically after eviction,
// regardless of traversal order or how many forks happened in between.
// Only rng.next() is consumed (range/int semantics stay with rng.js).

import * as THREE from 'three';
import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';
import { rockfallLayout } from './rockfall.js';
import { fordLayout } from './fords.js';
import { driftLayout } from './drifts.js';
import { cattleGridLayout } from './cattleGrids.js';
import { sheepCrossingLayout } from './sheepCrossings.js';
import { dustDevilLayout } from './dustDevils.js';
import { fallenTreeLayout } from './fallenTrees.js';
import { speedCameraLayout } from './speedCameras.js';
import { breakdownLayout } from './breakdowns.js';
import { tollLayout } from './tolls.js';
import { waystoneLayout } from './waystones.js';
import { hitchhikerLayout } from './hitchhikers.js';
import { busStopLayout } from '../vehicle/buses.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TILE = 100; // metres
const TILE_RADIUS = 2; // 5x5 tiles around the focus tile
const TREE_ATTEMPTS = 22; // per tile (hills density; same in offworld)
const ROCK_ATTEMPTS = 5; // per tile

const CAP_TRUNK = 2600;
const CAP_CANOPY = 2600; // shared by canopyLow and canopyHigh pools
// Photoreal GLB trees per quality tier: tile radius + per-variant cap.
// (Full 5x5 coverage would be ~340 trees / several M tris — cones take over.)
const DETAIL_MODES = {
  off: { radius: 0, cap: 0 },
  near: { radius: 1, cap: 24 },
  full: { radius: 1, cap: 38 },
  ultra: { radius: 2, cap: 60 },
};
// Downloaded Poly Haven (CC0) trees, simplified offline with gltf-transform
// (meshopt + WebP 1024) — see ASSETS.md. `scale` grows each ~1.3 m sapling
// (or the 4.5 m broadleaf) into a roadside tree.
const TREE_MODEL_FILES = [
  { file: '/models/fir-tree.glb', scale: 5.4 },
  { file: '/models/pine-tree.glb', scale: 5.4 },
  { file: '/models/broadleaf-tree.glb', scale: 1.7 },
];
const CAP_ROCK = 700;
const CAP_FENCE_POST = 2600;
const CAP_FENCE_RAIL = 2600;

const FENCE_STEP = 4; // metres between posts
const FENCE_SEGMENT = 48; // metres per deterministic gap segment (12 posts)
const FENCE_BEHIND = 220;
const FENCE_AHEAD = 420;
const FENCE_GAP_CHANCE = 0.18;
const FENCE_BUCKET = 30; // rebuild when floor(s/30) changes

const HOUSE_BUCKET_SIZE = 700;
const HOUSE_SPAN = 600;
const HOUSE_COUNT = 5;

const PLASTER = ['#ead9b8', '#dfc9a3', '#cfe0d2', '#e8c8b8', '#d9e2ec', '#f0e3c8'];
const ROOF_BASE = ['#40474f', '#71382c', '#55453a', '#2f3e46', '#7a4632'];

function frac(v) {
  return v - Math.floor(v);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

// ---- Photoreal tree templates (downloaded GLB, instanced near the road) -----
let treeTemplatePromise = null;
function loadTreeTemplates() {
  if (!treeTemplatePromise) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    treeTemplatePromise = Promise.all(TREE_MODEL_FILES.map((f) => loader.loadAsync(f.file)));
  }
  return treeTemplatePromise;
}

function slicedGeometry(src, start, count) {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const attr = src.getAttribute(name);
    if (!attr) continue;
    const arr = attr.array.subarray(start * attr.itemSize, (start + count) * attr.itemSize);
    if (attr.normalized && !(arr instanceof Float32Array)) {
      // Quantized GLB attributes (KHR_mesh_quantization) stay raw ints on the
      // CPU — three.js only normalises them on the GPU. Dequantise here so
      // CPU-side merging/transforms see real positions.
      const divisor = arr instanceof Int16Array ? 32767
        : arr instanceof Int8Array ? 127
        : arr instanceof Uint16Array ? 65535
        : arr instanceof Uint8Array ? 255 : 1;
      const out = new Float32Array(arr.length);
      for (let i = 0; i < arr.length; i++) out[i] = Math.max(-1, arr[i] / divisor);
      g.setAttribute(name, new THREE.BufferAttribute(out, attr.itemSize));
    } else {
      g.setAttribute(name, new THREE.BufferAttribute(arr.slice(), attr.itemSize));
    }
  }
  return g;
}

function materialKind(material) {
  const n = (material && material.name ? material.name : '').toLowerCase();
  return n.includes('bark') || n.includes('branch') || n.includes('trunk') ? 'bark' : 'foliage';
}

// Split a loaded tree scene into one merged geometry per material bucket
// (bark / foliage), world-transformed and attribute-normalised so the
// results can feed InstancedMesh directly.
function extractTreeBuckets(scene) {
  scene.updateMatrixWorld(true);
  const byMaterial = new Map();
  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const src = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    const groups = src.groups && src.groups.length
      ? src.groups
      : [{ start: 0, count: src.getAttribute('position').count, materialIndex: 0 }];
    for (const group of groups) {
      const material = mats[group.materialIndex || 0];
      if (!material) continue;
      const part = slicedGeometry(src, group.start, group.count);
      part.applyMatrix4(obj.matrixWorld);
      if (!byMaterial.has(material)) byMaterial.set(material, []);
      byMaterial.get(material).push(part);
    }
  });
  const buckets = [];
  for (const [material, parts] of byMaterial) {
    const merged = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
    if (merged) buckets.push({ geometry: merged, sourceMaterial: material, kind: materialKind(material) });
  }
  return buckets;
}

function detailTint(kind, tone, season, out) {
  const v = 0.86 + frac(tone * 5.3 + 0.11) * 0.24;
  if (kind === 'bark') {
    out.setRGB(v, v, v * (season === 'winter' ? 1.04 : 1));
  } else if (season === 'autumn') {
    if (tone < 0.34) out.setRGB(1.05 * v, 0.5 * v, 0.22 * v); // orange
    else if (tone < 0.67) out.setRGB(1.05 * v, 0.38 * v, 0.3 * v); // red
    else out.setRGB(1.05 * v, 0.72 * v, 0.3 * v); // gold
  } else if (season === 'winter') {
    out.setRGB(0.72 * v, 0.8 * v, 0.85 * v); // pale, snow-dusted
  } else if (season === 'spring') {
    out.setRGB(0.82 * v, 1.06 * v, 0.8 * v); // fresh green
  } else {
    out.setRGB(0.92 * v, 1.0 * v, 0.88 * v); // summer
  }
  return out;
}

export function createProps({ road, terrain, seed, biome, season, detailTrees = 'full' } = {}) {
  if (!road || typeof road.sampleAt !== 'function' || typeof road.widthAt !== 'function' || typeof road.nearest !== 'function') {
    throw new TypeError('createProps: road {sampleAt,widthAt,nearest} is required');
  }
  if (!terrain || typeof terrain.heightAt !== 'function') {
    throw new TypeError('createProps: terrain {heightAt} is required');
  }

  const seedValue = seed ?? road.seed ?? 0;
  const waterLevel = isFiniteNumber(terrain.waterLevel) ? terrain.waterLevel : 0;

  let currentBiome = typeof biome === 'string' && biome ? biome : 'hills';
  let currentSeason = typeof season === 'string' && season ? season : 'spring';
  let disposed = false;
  let placementHeightsStale = false;

  // Fresh base per fork: stable even if a fork() implementation advances
  // its parent stream (we never draw directly from a base RNG).
  function forkRNG(label) {
    const base = createRNG(seedValue);
    if (base && typeof base.fork === 'function') return base.fork(label);
    return createRNG(`${seedValue}:${label}`);
  }

  // Tunnels (tunnels.js): no trees, rocks, fences or houses grow inside
  // a bore — the tube follows the road there, so corridor props would
  // poke through its walls. Layout seed matches main's (road.seed).
  function inTunnel(s, pad = 25) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return tunnelLayout(s - pad, s + pad, sd)
      .some((t) => s >= t.s0 - pad && s <= t.s1 + pad);
  }

  // Bridges (bridges.js): no trees, rocks, fences or houses grow on a
  // span either — the terrain falls away into the gorge there, so
  // corridor props would float beside the deck or tumble where they
  // should never have rooted. Layout seed matches main's (road.seed).
  function onBridge(s, pad = 25) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return bridgeLayout(s - pad, s + pad, sd)
      .some((b) => s >= b.s0 - pad && s <= b.s1 + pad);
  }

  // Villages (villages.js): the stretch has its own houses, lamps and
  // shelter along both verges, so random corridor trees, rocks and
  // stray houses keep clear of its plots rather than growing through
  // the village's front gardens.
  function inVillage(s, pad = 16) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return villageLayout(s - pad, s + pad, sd)
      .some((v) => s >= v.s0 - pad && s <= v.s1 + pad);
  }

  // Rockfall zones (rockfall.js): the scree slope and its fallen
  // stones own the hill verge there, so random corridor trees, rocks,
  // fences and houses keep clear rather than rooting in the scree.
  function inRockfall(s, pad = 16) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return rockfallLayout(s - pad, s + pad, sd)
      .some((z) => s >= z.s0 - pad && s <= z.s1 + pad);
  }

  // Fords (fords.js): the stream crosses the whole corridor there, so
  // random corridor trees, rocks, fences and houses keep clear rather
  // than rooting in the water.
  function inFord(s, pad = 16) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return fordLayout(s - pad, s + pad, sd)
      .some((f) => s >= f.s0 - pad && s <= f.s1 + pad);
  }

  // Wind-blown drifts (drifts.js): the pile feathers out onto the
  // verge there, so random corridor trees, rocks, fences and houses
  // keep clear rather than rooting in (or on) the banked material.
  function inDrift(s, pad = 16) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return driftLayout(s - pad, s + pad, sd)
      .some((d) => s >= d.s0 - pad && s <= d.s1 + pad);
  }

  // Cattle grids (cattleGrids.js): the steel pit and its gate posts
  // own the crossing there, so random corridor trees, rocks, fences
  // and houses keep clear rather than rooting on the bars.
  function inCattleGrid(s, pad = 16) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return cattleGridLayout(s - pad, s + pad, sd)
      .some((gr) => s >= gr.s0 - pad && s <= gr.s1 + pad);
  }

  // Sheep crossings (sheepCrossings.js): the flock owns both verges
  // there — waiting on one, gathering on the other — so random
  // corridor trees, rocks, fences and houses keep clear rather than
  // rooting through the file.
  function inSheepCrossing(s, pad = 16) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return sheepCrossingLayout(s - pad, s + pad, sd)
      .some((c) => s >= c.sCross - pad && s <= c.sCross + pad);
  }

  // Dust devils (dustDevils.js): the funnel owns both verges there —
  // spinning on one, gathering on the other, and wandering across
  // between — so random corridor trees, rocks, fences and houses keep
  // clear rather than rooting through the whirlwind.
  function inDustDevil(s, pad = 16) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return dustDevilLayout(s - pad, s + pad, sd)
      .some((d) => s >= d.sCross - pad && s <= d.sCross + pad);
  }

  // Fallen trees (fallenTrees.js): the trunk owns the crossing —
  // root on one verge, tip across the tarmac — so random corridor
  // trees, rocks, fences and houses keep clear rather than rooting
  // through the timber or building astride it.
  function inFallenTree(s, pad = 16) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return fallenTreeLayout(s - pad, s + pad, sd)
      .some((t) => s >= t.sCross - pad && s <= t.sCross + pad);
  }

  // Hitchhikers (hitchhikers.js): the traveller owns that stretch of
  // verge — thumb out where your lane's shoulder runs — so random
  // corridor trees, rocks, fences and houses keep clear rather than
  // rooting through (or building on) the waiting figure.
  function inHitchhiker(s, pad = 16) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return hitchhikerLayout(s - pad, s + pad, sd)
      .some((r) => s >= r.s - pad && s <= r.s + pad);
  }

  // Speed camera vans (speedCameras.js): the parked van and its
  // advance board own that verge — a clear sightline is the whole
  // point of the exercise — so random trees, rocks, fences and
  // houses keep clear rather than screening the van.
  function inSpeedCamera(s, pad = 16) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return speedCameraLayout(s - pad, s + pad, sd)
      .some((v) => s >= v.sAt - pad && s <= v.sAt + pad);
  }

  // Broken-down cars (breakdowns.js): the stranded car, its warning
  // triangle and its driver own that verge — a bonnet-up car is
  // already in enough trouble without a tree through it — so random
  // corridor trees, rocks, fences and houses keep clear.
  function inBreakdown(s, pad = 16) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return breakdownLayout(s - pad, s + pad, sd)
      .some((c) => s >= c.sAt - pad && s <= c.sAt + pad);
  }

  // Toll plazas (tolls.js): the booth, barrier machine and gantry
  // own that stretch of verge — a tree through the cabin window
  // would spoil the paying — so random corridor trees, rocks,
  // fences and houses keep clear.
  function inTollPlaza(s, pad = 16) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return tollLayout(s - pad, s + pad, sd)
      .some((t) => s >= t.s0 - pad && s <= t.s1 + pad);
  }

  // Waystones (waystones.js): the stone and its halo own that verge
  // patch — finding one means rolling right up to it — so random
  // corridor trees, rocks, fences and houses keep clear.
  function inWaystone(s, pad = 10) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return waystoneLayout(s - pad, s + pad, sd)
      .some((w) => s >= w.sAt - pad && s <= w.sAt + pad);
  }

  // Bus stops (buses.js): the shelter and its sign own the verge there,
  // so random trees, rocks, fences and houses keep clear rather than
  // rooting through the timetable's stop.
  function inBusStop(s, pad = 14) {
    if (!isFiniteNumber(s)) return false;
    const sd = road.seed ?? seedValue;
    return busStopLayout(s - pad, s + pad, sd)
      .some((st) => s >= st.s - 8 - pad * 0.4 && s <= st.s + 8 + pad * 0.4);
  }

  const group = new THREE.Group();
  group.name = 'props';

  // Reused temps (no per-rebuild allocation of matrices/colours).
  const _mat = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _scale = new THREE.Vector3();
  const _col = new THREE.Color();
  const _col2 = new THREE.Color();

  const disposables = new Set();
  const instancedMeshes = [];
  function track(disposable) {
    disposables.add(disposable);
    return disposable;
  }

  function makeInstanced(geometry, material, capacity, castShadow, receiveShadow) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.count = 0; // never render uninitialised instances at the origin
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.frustumCulled = false; // instances span the world; geometry bounds would cull wrongly
    instancedMeshes.push(mesh);
    group.add(mesh);
    return mesh;
  }

  // ---- Trees -------------------------------------------------------------
  const trunkGeo = track(new THREE.CylinderGeometry(0.13, 0.22, 1.7, 6));
  trunkGeo.translate(0, 0.85, 0);
  const canopyLowGeo = track(new THREE.ConeGeometry(1.7, 3.4, 7));
  canopyLowGeo.translate(0, 3.1, 0);
  const canopyHighGeo = track(new THREE.ConeGeometry(1.15, 2.6, 7));
  canopyHighGeo.translate(0, 4.6, 0);

  const trunkMat = track(new THREE.MeshStandardMaterial({ color: '#6b4a32', roughness: 0.95, flatShading: true }));
  const canopyLowMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }));
  const canopyHighMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }));

  const trunkMesh = makeInstanced(trunkGeo, trunkMat, CAP_TRUNK, true, false);
  const canopyLowMesh = makeInstanced(canopyLowGeo, canopyLowMat, CAP_CANOPY, true, false);
  const canopyHighMesh = makeInstanced(canopyHighGeo, canopyHighMat, CAP_CANOPY, true, false);

  // Photoreal detail trees: instanced GLB buckets near the focus tiles.
  // Cones above remain the LOD/fallback (also used off-world and pre-load).
  const detailCfg = DETAIL_MODES[detailTrees] || DETAIL_MODES.full;
  const detailRadius = detailCfg.radius;
  let detailVariants = null; // [{buckets:[{mesh, kind}]}] fir, pine
  if (detailRadius > 0) {
    loadTreeTemplates().then((gltfs) => {
      if (disposed) return;
      detailVariants = gltfs.map((gltf, vi) => {
        const buckets = extractTreeBuckets(gltf.scene).map(({ geometry, sourceMaterial, kind }) => {
          const material = sourceMaterial.clone();
          material.side = THREE.DoubleSide;
          track(geometry);
          track(material);
          const cast = detailTrees === 'full' || detailTrees === 'ultra';
          return { mesh: makeInstanced(geometry, material, detailCfg.cap, cast, false), kind };
        });
        return { buckets, scale: TREE_MODEL_FILES[vi].scale };
      });
      rebuildPool();
    }).catch((err) => console.warn('[blazeroads] tree models failed to load, keeping cone trees:', err));
  }

  // ---- Rocks -------------------------------------------------------------
  const rockGeo = track(new THREE.DodecahedronGeometry(1, 0));
  const rockMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }));
  const rockMesh = makeInstanced(rockGeo, rockMat, CAP_ROCK, true, true);

  // ---- Fences ------------------------------------------------------------
  const postGeo = track(new THREE.BoxGeometry(0.14, 1.05, 0.14));
  const railGeo = track(new THREE.BoxGeometry(0.05, 0.09, 4.05));
  const postMat = track(new THREE.MeshStandardMaterial({ color: '#7a5c3d', roughness: 0.9, flatShading: true }));
  const railMat = track(new THREE.MeshStandardMaterial({ color: '#665033', roughness: 0.9, flatShading: true }));
  const postMesh = makeInstanced(postGeo, postMat, CAP_FENCE_POST, false, true);
  const railMesh = makeInstanced(railGeo, railMat, CAP_FENCE_RAIL, false, true);

  // ---- Houses (pool of 5 Groups) -----------------------------------------
  const wallGeo = track(new THREE.BoxGeometry(5, 3, 4));
  const roofGeo = track(new THREE.ConeGeometry(4.2, 1.8, 4));
  roofGeo.rotateY(Math.PI / 4);
  const chimneyGeo = track(new THREE.BoxGeometry(0.45, 1.1, 0.45));
  const doorGeo = track(new THREE.BoxGeometry(0.95, 1.85, 0.1));
  const chimneyMat = track(new THREE.MeshStandardMaterial({ color: '#8a837e', roughness: 0.95, flatShading: true }));
  const doorMat = track(new THREE.MeshStandardMaterial({ color: '#3a2a1e', roughness: 0.9, flatShading: true }));

  const housePool = [];
  for (let i = 0; i < HOUSE_COUNT; i += 1) {
    const wallMat = track(new THREE.MeshStandardMaterial({ color: PLASTER[i % PLASTER.length], roughness: 0.95, flatShading: true }));
    const roofMat = track(new THREE.MeshStandardMaterial({ color: ROOF_BASE[i % ROOF_BASE.length], roughness: 0.95, flatShading: true }));

    const houseGroup = new THREE.Group();
    houseGroup.name = `house-${i}`;

    const walls = new THREE.Mesh(wallGeo, wallMat);
    walls.position.set(0, 1.5, 0);
    walls.castShadow = true;
    walls.receiveShadow = true;
    houseGroup.add(walls);

    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(0, 3.9, 0);
    roof.scale.set(1, 1, 0.8);
    roof.castShadow = true;
    roof.receiveShadow = true;
    houseGroup.add(roof);

    const chimney = new THREE.Mesh(chimneyGeo, chimneyMat);
    chimney.position.set(1.25, 4.35, 0.25);
    chimney.castShadow = true;
    houseGroup.add(chimney);

    // Door on the front (-z) face: a house modelled facing -z needs
    // rotation.y = yaw, matching the contract heading convention.
    const door = new THREE.Mesh(doorGeo, doorMat);
    door.position.set(0, 0.925, -2.02);
    door.castShadow = true;
    houseGroup.add(door);

    houseGroup.visible = false;
    group.add(houseGroup);
    housePool.push({ group: houseGroup, wallMat, roofMat, placement: null });
  }

  // ---- Colours -----------------------------------------------------------
  let canopyXZ = 1; // winter shrink
  let canopyY = 1; // winter shrink x offworld stretch

  function treeColour(tone, out, lightBias = 0) {
    const v = frac(tone * 3.731 + 0.19);
    const w = frac(tone * 7.913 + 0.57);
    let h;
    let s;
    let l;
    if (currentBiome === 'offworld') {
      // Teal -> violet across the stored tone, all seasons (winter dims it).
      h = 0.46 + tone * 0.30 + (v - 0.5) * 0.02;
      s = 0.55;
      l = 0.36 + (w - 0.5) * 0.14;
      if (currentSeason === 'winter') {
        s *= 0.65;
        l *= 0.82;
      }
    } else if (currentSeason === 'summer') {
      h = 0.30 + (tone * 2 - 1) * 0.04;
      s = 0.45;
      l = 0.26 + (w - 0.5) * 0.10;
    } else if (currentSeason === 'autumn') {
      if (tone < 0.34) {
        h = 0.065; s = 0.78; l = 0.47; // orange
      } else if (tone < 0.67) {
        h = 0.995; s = 0.72; l = 0.42; // red
      } else {
        h = 0.125; s = 0.88; l = 0.53; // gold
      }
      h += (v - 0.5) * 0.018;
      l += (w - 0.5) * 0.08;
    } else if (currentSeason === 'winter') {
      h = 0.34 + (tone - 0.5) * 0.06;
      s = 0.16 + v * 0.06;
      l = 0.20 + (w - 0.5) * 0.07;
    } else {
      // spring (default)
      h = 0.29 + (tone * 2 - 1) * 0.05;
      s = 0.5;
      l = 0.32 + (w * 2 - 1) * 0.08;
    }
    // SRGBColorSpace so the HSL is the perceived sRGB colour, not a raw
    // linear-work value that would render washed out.
    out.setHSL(h, s, clamp01(l + lightBias), THREE.SRGBColorSpace);
    return out;
  }

  function rockColour(tone, out) {
    const v = frac(tone * 3.731 + 0.19);
    const w = frac(tone * 7.913 + 0.57);
    let h;
    let s;
    let l;
    if (currentBiome === 'offworld') {
      h = 0.05 + v * 0.05; s = 0.55; l = 0.30 + w * 0.16; // rusty
    } else if (currentSeason === 'winter') {
      h = 0.58; s = 0.05; l = 0.52 + w * 0.18; // snow-dusted pale grey
    } else {
      h = 0.58 + (v - 0.5) * 0.04; s = 0.03 + v * 0.05; l = 0.36 + w * 0.26;
    }
    out.setHSL(h, s, l, THREE.SRGBColorSpace);
    return out;
  }

  function applyRoofColour(slot) {
    if (!slot.placement) return;
    slot.roofMat.color.set(slot.placement.roof);
    if (currentSeason === 'winter') {
      _col2.set('#eef3f5');
      slot.roofMat.color.lerp(_col2, 0.82); // snow tint
    }
  }

  // ---- Solid-obstacle snapshot (main.js prop collision) -------------------
  // Plan-view circles for the props the player must not ghost through:
  // tree trunks, sizeable boulders and houses. Fences are deliberately
  // excluded — they run almost continuously along both verges, so a
  // solid fence would wall the player onto the tarmac. Rebuilt only
  // when tiles stream or houses are (re)assigned; getObstacles()
  // itself never allocates, so the sim loop can call it every step.
  let obstacleList = [];
  function rebuildObstacles() {
    const list = [];
    for (const tileRef of activeTiles) {
      const tile = placements.get(tileRef.key);
      if (!tile) continue;
      for (const tree of tile.trees) {
        list.push({ x: tree.x, z: tree.z, kind: 'tree', radius: 0.38 * tree.scale });
      }
      for (const rock of tile.rocks) {
        if (rock.scale < 0.55) continue; // pebbles get driven over, not into
        list.push({ x: rock.x, z: rock.z, kind: 'rock', radius: 0.8 * rock.scale });
      }
    }
    for (const slot of housePool) {
      if (!slot.placement) continue;
      list.push({ x: slot.placement.x, z: slot.placement.z, kind: 'house', radius: 2.7 });
    }
    obstacleList = list;
  }

  // ---- Tile placements ---------------------------------------------------
  const placements = new Map(); // "cx,cz" -> {trees:[], rocks:[]}
  let activeTiles = []; // [{cx,cz,key}] in deterministic spatial order
  let lastTileKey = null;
  const _keySet = new Set();
  const _evictKeys = [];

  function roadDistAndWidth(x, z) {
    const near = road.nearest(x, z);
    if (!near || !isFiniteNumber(near.dist)) return null;
    const sNear = isFiniteNumber(near.s) ? near.s : 0;
    const width = road.widthAt(sNear);
    return { dist: near.dist, width: isFiniteNumber(width) ? width : 0, s: sNear };
  }

  function slopeMagnitude(x, z) {
    const dx = terrain.heightAt(x + 2, z) - terrain.heightAt(x - 2, z);
    const dz = terrain.heightAt(x, z + 2) - terrain.heightAt(x, z - 2);
    return Math.hypot(dx, dz) / 4;
  }

  function generateTile(cx, cz) {
    const rng = forkRNG(`tile:${cx},${cz}`);
    const ox = cx * TILE;
    const oz = cz * TILE;
    const trees = [];
    const rocks = [];

    for (let i = 0; i < TREE_ATTEMPTS; i += 1) {
      const x = ox + rng.next() * TILE;
      const z = oz + rng.next() * TILE;
      const scale = 0.8 + rng.next() * 0.7; // 0.8..1.5
      const yaw = rng.next() * Math.PI * 2;
      const tone = rng.next();

      const near = roadDistAndWidth(x, z);
      if (!near || near.dist < near.width + 5.5) continue;
      if (near.dist < near.width + 9 && (inTunnel(near.s) || onBridge(near.s))) continue;
      if (near.dist < near.width + 16 && inVillage(near.s, 4)) continue; // village gardens stay as planted
      if (near.dist < near.width + 10 && inRockfall(near.s, 4)) continue; // the scree face stays bare
      if (near.dist < near.width + 16 && inFord(near.s, 4)) continue; // nothing roots in the stream
      if (near.dist < near.width + 16 && inDrift(near.s, 4)) continue; // nothing roots in the drift
      if (near.dist < near.width + 16 && inCattleGrid(near.s, 4)) continue; // nothing roots on the grid
      if (near.dist < near.width + 16 && inSheepCrossing(near.s, 4)) continue; // nothing roots in the flock's verge
      if (near.dist < near.width + 16 && inDustDevil(near.s, 4)) continue; // nothing roots in the funnel's verge
      if (near.dist < near.width + 16 && inHitchhiker(near.s, 4)) continue; // nothing roots through the waiting traveller
      if (near.dist < near.width + 16 && inBusStop(near.s, 4)) continue; // nothing roots in the shelter
      if (near.dist < near.width + 16 && inFallenTree(near.s, 4)) continue; // nothing roots through the fallen trunk
      if (near.dist < near.width + 16 && inSpeedCamera(near.s, 4)) continue; // nothing screens the camera van
      if (near.dist < near.width + 16 && inBreakdown(near.s, 4)) continue; // nothing roots through the stranded car
      if (near.dist < near.width + 16 && inTollPlaza(near.s, 4)) continue; // nothing roots through the toll booth
      if (near.dist < near.width + 16 && inWaystone(near.s, 4)) continue; // nothing roots through the waystone
      const y = terrain.heightAt(x, z);
      if (!isFiniteNumber(y) || y < waterLevel + 0.4) continue;
      if (slopeMagnitude(x, z) > 0.55) continue;
      trees.push({ x, z, y, scale, yaw, tone });
    }

    for (let i = 0; i < ROCK_ATTEMPTS; i += 1) {
      const x = ox + rng.next() * TILE;
      const z = oz + rng.next() * TILE;
      const scale = 0.4 + rng.next() * 1.8; // 0.4..2.2
      const yaw = rng.next() * Math.PI * 2;
      const tone = rng.next();

      const near = roadDistAndWidth(x, z);
      if (!near || near.dist < near.width + 1.5) continue;
      if (near.dist < near.width + 9 && (inTunnel(near.s) || onBridge(near.s))) continue;
      if (near.dist < near.width + 16 && inVillage(near.s, 4)) continue;
      if (near.dist < near.width + 10 && inRockfall(near.s, 4)) continue; // fallen stones are the zone's own
      if (near.dist < near.width + 16 && inFord(near.s, 4)) continue; // nothing sits in the stream
      if (near.dist < near.width + 16 && inDrift(near.s, 4)) continue; // nothing sits in the drift
      if (near.dist < near.width + 16 && inCattleGrid(near.s, 4)) continue; // nothing sits on the grid
      if (near.dist < near.width + 16 && inSheepCrossing(near.s, 4)) continue; // nothing sits in the flock's verge
      if (near.dist < near.width + 16 && inDustDevil(near.s, 4)) continue; // nothing sits in the funnel's verge
      if (near.dist < near.width + 16 && inHitchhiker(near.s, 4)) continue; // nothing sits on the waiting traveller
      if (near.dist < near.width + 16 && inBusStop(near.s, 4)) continue; // nothing sits in the shelter
      if (near.dist < near.width + 16 && inFallenTree(near.s, 4)) continue; // nothing sits on the fallen trunk
      if (near.dist < near.width + 16 && inSpeedCamera(near.s, 4)) continue; // nothing parks on the camera van
      if (near.dist < near.width + 16 && inBreakdown(near.s, 4)) continue; // nothing sits on the stranded car
      if (near.dist < near.width + 16 && inTollPlaza(near.s, 4)) continue; // nothing sits on the toll booth
      if (near.dist < near.width + 16 && inWaystone(near.s, 4)) continue; // nothing sits on the waystone
      const y = terrain.heightAt(x, z);
      if (!isFiniteNumber(y) || y < waterLevel) continue;
      rocks.push({ x, z, y, scale, yaw, tone });
    }

    return { trees, rocks };
  }

  function refreshPlacementHeights() {
    for (const tile of placements.values()) {
      for (const tree of tile.trees) {
        const y = terrain.heightAt(tree.x, tree.z);
        if (isFiniteNumber(y)) tree.y = y;
      }
      for (const rock of tile.rocks) {
        const y = terrain.heightAt(rock.x, rock.z);
        if (isFiniteNumber(y)) rock.y = y;
      }
    }
  }

  function rebuildPool() {
    let treeIndex = 0;
    let rockIndex = 0;
    const detailCounts = [0, 0, 0];
    // activeTiles is sorted centre-first, so [0] is the focus tile.
    const focusTile = activeTiles[0] || { cx: 0, cz: 0 };
    const useDetail = detailRadius > 0 && detailVariants && currentBiome !== 'offworld';

    for (const tileRef of activeTiles) {
      const tile = placements.get(tileRef.key);
      if (!tile) continue;
      const tileDist = Math.max(Math.abs(tileRef.cx - focusTile.cx), Math.abs(tileRef.cz - focusTile.cz));

      for (const tree of tile.trees) {
        const s = tree.scale;
        const variantIdx = useDetail
          ? Math.min(detailVariants.length - 1, Math.floor(tree.tone * detailVariants.length))
          : 0;
        const asDetail = useDetail && tileDist <= detailRadius && detailCounts[variantIdx] < detailCfg.cap;
        if (asDetail) {
          const ds = s * detailVariants[variantIdx].scale;
          _euler.set(0, tree.yaw, 0);
          _quat.setFromEuler(_euler);
          _pos.set(tree.x, tree.y - 0.04, tree.z);
          _scale.set(ds, ds * (currentSeason === 'winter' ? 0.92 : 1), ds);
          _mat.compose(_pos, _quat, _scale);
          for (const bucket of detailVariants[variantIdx].buckets) {
            bucket.mesh.setMatrixAt(detailCounts[variantIdx], _mat);
            detailTint(bucket.kind, tree.tone, currentSeason, _col);
            bucket.mesh.setColorAt(detailCounts[variantIdx], _col);
          }
          detailCounts[variantIdx] += 1;
          // Conifer variants also keep their cone canopy: the scanned
          // saplings alone read too bare in summer, and the textured
          // trunk/branches show through/around the cone.
          if (variantIdx >= 2) continue;
        }
        if (treeIndex >= CAP_TRUNK) break;

        _euler.set(0, tree.yaw, 0);
        _quat.setFromEuler(_euler);
        _pos.set(tree.x, tree.y, tree.z);

        _scale.set(s, s, s);
        _mat.compose(_pos, _quat, _scale);
        trunkMesh.setMatrixAt(treeIndex, _mat);

        _scale.set(s * canopyXZ, s * canopyY, s * canopyXZ);
        _mat.compose(_pos, _quat, _scale);
        canopyLowMesh.setMatrixAt(treeIndex, _mat);
        canopyHighMesh.setMatrixAt(treeIndex, _mat);

        const grey = 0.82 + frac(tree.tone * 5.3 + 0.11) * 0.28;
        _col.setHSL(0, 0, grey, THREE.SRGBColorSpace);
        trunkMesh.setColorAt(treeIndex, _col);

        treeColour(tree.tone, _col, 0);
        canopyLowMesh.setColorAt(treeIndex, _col);
        treeColour(tree.tone, _col, 0.045);
        canopyHighMesh.setColorAt(treeIndex, _col);

        treeIndex += 1;
      }

      for (const rock of tile.rocks) {
        if (rockIndex >= CAP_ROCK) break;
        const v = frac(rock.tone * 3.731 + 0.19);
        const w = frac(rock.tone * 7.913 + 0.57);
        const sx = rock.scale * (0.85 + v * 0.3);
        const sz = rock.scale * (0.85 + w * 0.3);
        const sy = rock.scale * 0.6;

        _euler.set(0, rock.yaw, 0);
        _quat.setFromEuler(_euler);
        _pos.set(rock.x, rock.y + sy * 0.3, rock.z); // partially embedded
        _scale.set(sx, sy, sz);
        _mat.compose(_pos, _quat, _scale);
        rockMesh.setMatrixAt(rockIndex, _mat);

        rockColour(rock.tone, _col);
        rockMesh.setColorAt(rockIndex, _col);

        rockIndex += 1;
      }
    }

    trunkMesh.count = treeIndex;
    canopyLowMesh.count = treeIndex;
    canopyHighMesh.count = treeIndex;
    rockMesh.count = rockIndex;
    if (detailVariants) {
      detailVariants.forEach((variant, vi) => {
        for (const bucket of variant.buckets) {
          bucket.mesh.count = detailCounts[vi];
          bucket.mesh.instanceMatrix.needsUpdate = true;
          if (bucket.mesh.instanceColor) bucket.mesh.instanceColor.needsUpdate = true;
        }
      });
    }

    for (const mesh of [trunkMesh, canopyLowMesh, canopyHighMesh, rockMesh]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    rebuildObstacles();
  }

  // ---- Season / biome appearance -----------------------------------------
  function applySeason() {
    canopyXZ = currentSeason === 'winter' ? 0.82 : 1;
    canopyY = canopyXZ * (currentBiome === 'offworld' ? 1.25 : 1);

    if (currentBiome === 'offworld') trunkMat.color.set('#7d6a86'); // grey-purple
    else trunkMat.color.set('#6b4a32'); // brown

    canopyLowMat.color.set(0xffffff);
    canopyHighMat.color.set(0xffffff);

    rebuildPool(); // rewrites matrices (canopy scale) + instance colours

    for (const slot of housePool) applyRoofColour(slot);
  }

  // ---- Fences --------------------------------------------------------------
  const fenceCache = new Map(); // segIndex -> {leftGap,rightGap,leftTilts,rightTilts}
  let lastFenceBucket = null;
  let fenceDirty = true;
  const _prevLeft = { valid: false, x: 0, z: 0, y: 0, n: 0 };
  const _prevRight = { valid: false, x: 0, z: 0, y: 0, n: 0 };
  const POSTS_PER_SEGMENT = FENCE_SEGMENT / FENCE_STEP; // 12

  function getFenceSegment(seg) {
    let data = fenceCache.get(seg);
    if (data) return data;
    const rng = forkRNG(`fence:${seg}`);
    const leftGap = rng.next() < FENCE_GAP_CHANCE;
    const rightGap = rng.next() < FENCE_GAP_CHANCE;
    const leftTilts = new Float32Array(POSTS_PER_SEGMENT);
    const rightTilts = new Float32Array(POSTS_PER_SEGMENT);
    for (let i = 0; i < POSTS_PER_SEGMENT; i += 1) leftTilts[i] = (rng.next() * 2 - 1) * 0.06;
    for (let i = 0; i < POSTS_PER_SEGMENT; i += 1) rightTilts[i] = (rng.next() * 2 - 1) * 0.06;
    data = { leftGap, rightGap, leftTilts, rightTilts };
    fenceCache.set(seg, data);
    return data;
  }

  function fencesDisabled() {
    return road.preset && road.preset.fences === false;
  }

  function rebuildFences(focusS) {
    if (fencesDisabled()) {
      postMesh.count = 0;
      railMesh.count = 0;
      postMesh.instanceMatrix.needsUpdate = true;
      railMesh.instanceMatrix.needsUpdate = true;
      return;
    }

    // Steps on the global 4m grid so post s values (and their segment
    // tilts) are stable between rebuilds, not phase-shifted by focusS.
    const nStart = Math.ceil((focusS - FENCE_BEHIND) / FENCE_STEP);
    const nEnd = Math.floor((focusS + FENCE_AHEAD) / FENCE_STEP);

    const segMin = Math.floor(nStart / POSTS_PER_SEGMENT) - 1;
    const segMax = Math.floor(nEnd / POSTS_PER_SEGMENT) + 1;
    for (const seg of fenceCache.keys()) {
      if (seg < segMin || seg > segMax) fenceCache.delete(seg);
    }

    _prevLeft.valid = false;
    _prevRight.valid = false;

    let postIndex = 0;
    let railIndex = 0;

    for (let n = nStart; n <= nEnd; n += 1) {
      const s = n * FENCE_STEP;
      if (s < 0) continue; // road domain starts at s = 0
      const sample = road.sampleAt(s);
      if (!sample || !isFiniteNumber(sample.x) || !isFiniteNumber(sample.z) || !isFiniteNumber(sample.heading)) {
        _prevLeft.valid = false;
        _prevRight.valid = false;
        continue;
      }
      if (inTunnel(s, 12) || onBridge(s, 12) || inRockfall(s, 12) || inFord(s, 12) || inDrift(s, 12) || inCattleGrid(s, 12) || inSheepCrossing(s, 12) || inDustDevil(s, 12) || inHitchhiker(s, 12) || inBusStop(s, 12) || inFallenTree(s, 12) || inSpeedCamera(s, 12) || inBreakdown(s, 12) || inTollPlaza(s, 12) || inWaystone(s, 12)) { // the bore / bridge deck / scree face / stream / drift / grid / flock / funnel / traveller / shelter / trunk / van / stranded car / toll plaza replaces the fences here
        _prevLeft.valid = false;
        _prevRight.valid = false;
        continue;
      }

      const heading = sample.heading;
      const rightX = isFiniteNumber(sample.rightX) ? sample.rightX : Math.cos(heading);
      const rightZ = isFiniteNumber(sample.rightZ) ? sample.rightZ : -Math.sin(heading);
      const width = road.widthAt(s);
      const halfWidth = isFiniteNumber(width) ? width : 0;

      const seg = Math.floor(n / POSTS_PER_SEGMENT); // == floor(s/48)
      const idxInSeg = n - seg * POSTS_PER_SEGMENT;
      const segData = getFenceSegment(seg);

      let midHeading = null; // lazily sampled once per step, shared by both sides

      for (let sideIter = 0; sideIter < 2; sideIter += 1) {
        const side = sideIter === 0 ? -1 : 1; // left, then right of centreline
        const prev = side < 0 ? _prevLeft : _prevRight;
        const isGap = side < 0 ? segData.leftGap : segData.rightGap;
        if (isGap) {
          prev.valid = false;
          continue;
        }

        const offset = halfWidth + 1.7;
        const x = sample.x + rightX * side * offset;
        const z = sample.z + rightZ * side * offset;
        const groundY = terrain.heightAt(x, z);
        if (!isFiniteNumber(groundY)) {
          prev.valid = false;
          continue;
        }

        const tilt = side < 0 ? segData.leftTilts[idxInSeg] : segData.rightTilts[idxInSeg];

        if (postIndex < CAP_FENCE_POST) {
          _pos.set(x, groundY + 0.48, z); // 1.05m post, centre + slight sink
          _euler.set(tilt, heading, tilt * 0.6);
          _quat.setFromEuler(_euler);
          _scale.set(1, 1, 1);
          _mat.compose(_pos, _quat, _scale);
          postMesh.setMatrixAt(postIndex, _mat);
          postIndex += 1;
        }

        // Rail between previous contiguous post and this one.
        if (prev.valid && prev.n === n - 1 && railIndex < CAP_FENCE_RAIL) {
          if (midHeading === null) {
            const mid = road.sampleAt(s - FENCE_STEP / 2);
            midHeading = mid && isFiniteNumber(mid.heading) ? mid.heading : heading;
          }
          // Local +z after rotation.y=ψ is (sinψ, cosψ); road direction
          // (-sinθ,-cosθ) therefore needs ψ = θ+π (at the midpoint).
          const psi = midHeading + Math.PI;
          _pos.set((prev.x + x) / 2, (prev.y + groundY) / 2 + 0.62, (prev.z + z) / 2);
          _euler.set(0, psi, 0);
          _quat.setFromEuler(_euler);
          _scale.set(1, 1, 1);
          _mat.compose(_pos, _quat, _scale);
          railMesh.setMatrixAt(railIndex, _mat);
          railIndex += 1;
        }

        prev.valid = true;
        prev.x = x;
        prev.z = z;
        prev.y = groundY;
        prev.n = n;
      }
    }

    postMesh.count = postIndex;
    railMesh.count = railIndex;
    postMesh.instanceMatrix.needsUpdate = true;
    railMesh.instanceMatrix.needsUpdate = true;
  }

  // ---- Houses ---------------------------------------------------------------
  let lastHouseKey = null;
  let housesDirty = true;
  let lastFocusS = null;

  function assignHouses(focusS) {
    const minBucket = Math.floor((focusS - HOUSE_SPAN) / HOUSE_BUCKET_SIZE);
    const maxBucket = Math.floor((focusS + HOUSE_SPAN) / HOUSE_BUCKET_SIZE);
    const key = `${minBucket}:${maxBucket}`;
    if (!housesDirty && key === lastHouseKey) return;

    const found = [];
    let missingSample = false;

    for (let bucket = minBucket; bucket <= maxBucket; bucket += 1) {
      const centreS = bucket * HOUSE_BUCKET_SIZE + 300;
      if (centreS < 0) continue; // before the road's first sample
      if (inTunnel(centreS, 12) || onBridge(centreS, 12)) continue; // nobody lives inside the bore or on a span
      if (inVillage(centreS, 12)) continue; // the village view plants its own houses there
      if (inRockfall(centreS, 12)) continue; // nobody builds at the foot of a shedding face
      if (inFord(centreS, 12)) continue; // nobody builds in the stream
      if (inDrift(centreS, 12)) continue; // nobody builds in the drift
      if (inCattleGrid(centreS, 12)) continue; // nobody builds on the grid
      if (inSheepCrossing(centreS, 12)) continue; // nobody builds through the crossing
      if (inDustDevil(centreS, 12)) continue; // nobody builds through the funnel's verge
      if (inHitchhiker(centreS, 12)) continue; // nobody builds on the waiting traveller's verge
      if (inBusStop(centreS, 12)) continue; // nobody builds through the shelter
      if (inFallenTree(centreS, 12)) continue; // nobody builds astride the fallen trunk
      if (inSpeedCamera(centreS, 12)) continue; // nobody builds across the camera van's sightline
      if (inBreakdown(centreS, 12)) continue; // nobody builds through the stranded car's verge
      if (inTollPlaza(centreS, 12)) continue; // nobody builds through the toll plaza
      if (inWaystone(centreS, 12)) continue; // nobody builds through the waystone
      const rng = forkRNG(`house:${bucket}`);
      if (rng.next() >= 0.6) continue;
      const side = rng.next() < 0.5 ? -1 : 1;
      const lat = 13 + rng.next() * 4;
      const jitter = (rng.next() * 2 - 1) * 0.3;
      const wallPick = Math.floor(rng.next() * PLASTER.length) % PLASTER.length;
      const roofPick = Math.floor(rng.next() * ROOF_BASE.length) % ROOF_BASE.length;

      const sample = road.sampleAt(centreS);
      if (!sample || !isFiniteNumber(sample.x) || !isFiniteNumber(sample.z) || !isFiniteNumber(sample.heading)) {
        missingSample = true; // retry next update once the road reaches it
        continue;
      }

      const rightX = isFiniteNumber(sample.rightX) ? sample.rightX : Math.cos(sample.heading);
      const rightZ = isFiniteNumber(sample.rightZ) ? sample.rightZ : -Math.sin(sample.heading);
      const x = sample.x + rightX * side * lat;
      const z = sample.z + rightZ * side * lat;
      const y = terrain.heightAt(x, z);
      if (!isFiniteNumber(y)) continue;

      found.push({
        x,
        z,
        y,
        yaw: sample.heading + side * (Math.PI / 2) * 0.9 + jitter,
        wall: PLASTER[wallPick],
        roof: ROOF_BASE[roofPick],
      });
    }

    for (let i = 0; i < housePool.length; i += 1) {
      const slot = housePool[i];
      const placement = found[i];
      if (placement) {
        slot.placement = placement;
        slot.group.visible = true;
        slot.group.position.set(placement.x, placement.y, placement.z);
        slot.group.rotation.set(0, placement.yaw, 0);
        slot.wallMat.color.set(placement.wall);
        applyRoofColour(slot);
      } else {
        slot.placement = null;
        slot.group.visible = false;
      }
    }

    housesDirty = false;
    lastHouseKey = missingSample ? null : key; // null forces a retry
    rebuildObstacles();
  }

  // ---- Public API -------------------------------------------------------------
  function update(focus) {
    if (disposed || !focus) return;

    let fx = focus.x;
    let fz = focus.z;
    let fs = focus.s;

    if (!isFiniteNumber(fs) && isFiniteNumber(fx) && isFiniteNumber(fz)) {
      const near = road.nearest(fx, fz);
      fs = near && isFiniteNumber(near.s) ? near.s : 0;
    }
    if ((!isFiniteNumber(fx) || !isFiniteNumber(fz)) && isFiniteNumber(fs)) {
      const sample = road.sampleAt(fs);
      if (sample && isFiniteNumber(sample.x) && isFiniteNumber(sample.z)) {
        fx = sample.x;
        fz = sample.z;
      }
    }
    if (!isFiniteNumber(fx) || !isFiniteNumber(fz)) return;
    if (!isFiniteNumber(fs)) fs = 0;
    lastFocusS = fs;

    // Biome change may have swapped terrain heights under stored placements.
    if (placementHeightsStale) {
      refreshPlacementHeights();
      placementHeightsStale = false;
      rebuildPool();
    }

    // Tile streaming (5x5 around the focus tile).
    const focusCx = Math.floor(fx / TILE);
    const focusCz = Math.floor(fz / TILE);
    const tileKey = `${focusCx},${focusCz}`;
    if (tileKey !== lastTileKey) {
      lastTileKey = tileKey;

      _keySet.clear();
      const nextTiles = [];
      for (let dz = -TILE_RADIUS; dz <= TILE_RADIUS; dz += 1) {
        for (let dx = -TILE_RADIUS; dx <= TILE_RADIUS; dx += 1) {
          const cx = focusCx + dx;
          const cz = focusCz + dz;
          const key = `${cx},${cz}`;
          _keySet.add(key);
          nextTiles.push({ cx, cz, key });
          if (!placements.has(key)) placements.set(key, generateTile(cx, cz));
        }
      }
      // Centre tile first so detail-tree caps fill near the car, not at the edge.
      nextTiles.sort((a, b) => {
        const da = Math.max(Math.abs(a.cx - focusCx), Math.abs(a.cz - focusCz));
        const db = Math.max(Math.abs(b.cx - focusCx), Math.abs(b.cz - focusCz));
        return da - db || a.cz - b.cz || a.cx - b.cx;
      });
      activeTiles = nextTiles;

      _evictKeys.length = 0;
      for (const key of placements.keys()) {
        if (!_keySet.has(key)) _evictKeys.push(key);
      }
      for (const key of _evictKeys) placements.delete(key);

      rebuildPool();
    }

    // Fences: rebuild when the 30m bucket changes (or season/biome/style
    // invalidation via fenceDirty; a new road style normally recreates props).
    const fenceBucket = Math.floor(fs / FENCE_BUCKET);
    if (fenceDirty || fenceBucket !== lastFenceBucket) {
      rebuildFences(fs);
      lastFenceBucket = fenceBucket;
      fenceDirty = false;
    }

    assignHouses(fs);
  }

  function setSeason(next) {
    if (disposed) return;
    if (typeof next !== 'string' || !next || next === currentSeason) return;
    currentSeason = next;
    fenceDirty = true;
    applySeason();
  }

  function setBiome(next) {
    if (disposed) return;
    if (typeof next !== 'string' || !next || next === currentBiome) return;
    currentBiome = next;
    fenceDirty = true;
    housesDirty = true;
    refreshPlacementHeights(); // with current terrain, right away
    placementHeightsStale = true; // re-sampled again on next update in case
    // the terrain biome is swapped after props.setBiome() by the lead
    applySeason();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;

    for (const mesh of instancedMeshes) {
      mesh.count = 0;
      if (typeof mesh.dispose === 'function') mesh.dispose();
    }
    for (const slot of housePool) {
      slot.placement = null;
      slot.group.visible = false;
    }
    placements.clear();
    obstacleList = [];
    fenceCache.clear();
    activeTiles = [];
    lastTileKey = null;
    lastFenceBucket = null;
    lastHouseKey = null;
    lastFocusS = null;

    for (const disposable of disposables) disposable.dispose();
    disposables.clear();
    instancedMeshes.length = 0;
  }

  applySeason(); // initial counts are 0; sets trunk colour + canopy factors

  function getObstacles() {
    return obstacleList;
  }

  return { group, update, setSeason, setBiome, dispose, getObstacles };
}

export default createProps;
