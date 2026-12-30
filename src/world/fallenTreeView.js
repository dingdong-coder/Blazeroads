// Blazeroads — fallen tree view (three.js): the roadside picture
// for the pure trees in fallenTrees.js. Each tree gets an amber
// FALLEN TREE advance board on its root verge, a splintered stump
// where it stood, and the trunk itself lying from that verge
// across the tarmac — a tapered cylinder between the pure logic's
// segment ends, with angled branches and a sprawled crown — so
// the obstacle the assists step around reads at a distance. The
// trunk is solid: getObstacles() reports circles along it to
// propCollision.js like any other roadside timber. Assemblies are
// created as trees enter the streamed window and dropped (shared
// geometry/materials kept) as they leave it.
import * as THREE from 'three';
import { fallenTreeEndpoints } from './fallenTrees.js';

function signTexture(offworld) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 176;
  const g = cv.getContext('2d');
  g.fillStyle = '#f2b32c';
  g.fillRect(0, 0, 256, 176);
  g.strokeStyle = '#22262b';
  g.lineWidth = 10;
  g.strokeRect(5, 5, 246, 166);
  g.fillStyle = '#22262b';
  g.textAlign = 'center';
  g.font = 'bold 38px sans-serif';
  g.fillText(offworld ? 'FALLEN' : 'FALLEN', 128, 58);
  g.fillText(offworld ? 'TRUNK' : 'TREE', 128, 102);
  // A little leaning trunk under the words.
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(88, 152); g.lineTo(168, 128);
  g.stroke();
  g.beginPath();
  g.moveTo(150, 134); g.lineTo(160, 118);
  g.moveTo(142, 138); g.lineTo(150, 122);
  g.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function mulberry32(a) {
  let t = a >>> 0;
  return () => {
    t = (t + 0x6D2B79F5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const UP = new THREE.Vector3(0, 1, 0);

export function createFallenTrees(scene) {
  const group = new THREE.Group();
  group.name = 'fallen-trees';
  group.frustumCulled = false;
  scene.add(group);

  const steel = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 0.8, metalness: 0.05 });
  const faceMat = new THREE.MeshStandardMaterial({ map: signTexture(false), roughness: 0.55, metalness: 0 });
  const faceMatOff = new THREE.MeshStandardMaterial({ map: signTexture(true), roughness: 0.55, metalness: 0 });
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x6b4e33, roughness: 1, metalness: 0 });
  const barkOffMat = new THREE.MeshStandardMaterial({ color: 0x7a6a9a, roughness: 1, metalness: 0, flatShading: true });
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x4a6b35, roughness: 1, metalness: 0, flatShading: true });
  const crownOffMat = new THREE.MeshStandardMaterial({ color: 0x8a6bc9, roughness: 0.9, metalness: 0, flatShading: true });

  const postGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10);
  const boardGeo = new THREE.BoxGeometry(1.5, 1.05, 0.06);
  const faceGeo = new THREE.PlaneGeometry(1.44, 0.99);
  const trunkGeo = new THREE.CylinderGeometry(0.72, 1, 1, 12, 1);
  const branchGeo = new THREE.CylinderGeometry(0.25, 0.6, 1, 8, 1);
  const crownGeo = new THREE.IcosahedronGeometry(1, 0);
  const stumpGeo = new THREE.CylinderGeometry(1, 1.25, 1, 12, 1);

  function placeInfo(road, terrain, s, lat) {
    const smp = road.sampleAt(s);
    const x = smp.x + smp.rightX * lat;
    const z = smp.z + smp.rightZ * lat;
    let hw = 3.6;
    try { hw = road.widthAt(s); } catch { /* default */ }
    let y = smp.y;
    if (Math.abs(lat) > hw + 0.2 && terrain && typeof terrain.heightAt === 'function') {
      try { y = terrain.heightAt(x, z); } catch { /* road height */ }
    }
    return { x, y, roadY: smp.y, z, heading: smp.heading, hw };
  }

  function createSign(offworld) {
    const g = new THREE.Group();
    const p1 = new THREE.Mesh(postGeo, steel); p1.position.set(-0.5, 1.3, 0);
    const p2 = new THREE.Mesh(postGeo, steel); p2.position.set(0.5, 1.3, 0);
    const board = new THREE.Mesh(boardGeo, boardMat); board.position.set(0, 2.1, 0);
    board.castShadow = true;
    const face = new THREE.Mesh(faceGeo, offworld ? faceMatOff : faceMat);
    face.position.set(0, 2.1, 0.04);
    g.add(p1, p2, board, face);
    return g;
  }

  // A unit cylinder stretched between two world points.
  function beam(a, b, r, mat, geo = trunkGeo) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = Math.max(0.01, dir.length());
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.scale.set(r, len, r);
    m.quaternion.setFromUnitVectors(UP, dir.normalize());
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  function placeAssembly(tree, road, terrain, opts) {
    const g = new THREE.Group();
    const offworld = opts.location === 'offworld';
    const hwAt = (s) => { try { return road.widthAt(s); } catch { return 3.6; } };
    const ends = fallenTreeEndpoints(tree, hwAt(tree.sCross));
    if (!ends) return null;

    // Advance board on the root verge, facing approaching traffic.
    const signS = Math.max(0, tree.sCross - 70);
    const sp = placeInfo(road, terrain, signS, tree.side * (hwAt(signS) + 2.0));
    const sign = createSign(offworld);
    sign.position.set(sp.x, sp.y, sp.z);
    sign.rotation.y = sp.heading;
    g.add(sign);

    // Stump on the root verge, splintered top toward the road.
    const rp = placeInfo(road, terrain, ends.root.s, ends.root.lat);
    const radius = Math.max(0.2, tree.radiusM || 0.4);
    const stump = new THREE.Mesh(stumpGeo, offworld ? barkOffMat : barkMat);
    stump.scale.set(radius * 1.35, 1.15, radius * 1.35);
    stump.position.set(rp.x, rp.y + 0.55, rp.z);
    stump.castShadow = true;
    g.add(stump);

    // The trunk: root end at the stump, tip sprawled across the
    // tarmac at road height (it lies on the road it fell on).
    const a = new THREE.Vector3(rp.x, rp.y + radius * 0.9, rp.z);
    const tp = placeInfo(road, terrain, ends.tip.s, ends.tip.lat);
    const b = new THREE.Vector3(tp.x, tp.roadY + radius * 0.85, tp.z);
    const bark = offworld ? barkOffMat : barkMat;
    g.add(beam(a, b, radius, bark));

    // Branches angling up off the trunk + crown sprawl near the
    // tip (bare in winter: branches only, honestly leafless).
    const rng = mulberry32(0xfa11 ^ Math.round(tree.sCross) ^ Math.round((tree.spin || 0) * 1000));
    const bare = opts.season === 'winter' && !offworld;
    const branchCount = 3 + Math.floor(rng() * 2);
    for (let i = 0; i < branchCount; i++) {
      const t = 0.35 + (i / Math.max(1, branchCount - 1)) * 0.6;
      const base = new THREE.Vector3().lerpVectors(a, b, t);
      const ang = rng() * Math.PI * 2;
      const up = 1.1 + rng() * 1.6;
      const out = 0.8 + rng() * 1.6;
      const end = base.clone();
      end.x += Math.cos(ang) * out;
      end.z += Math.sin(ang) * out;
      end.y += up;
      g.add(beam(base, end, Math.max(0.05, radius * 0.35), bark, branchGeo));
      if (!bare) {
        const crown = new THREE.Mesh(crownGeo, offworld ? crownOffMat : crownMat);
        const cs = 0.7 + rng() * 1.1;
        crown.scale.set(cs * 1.3, cs * 0.55, cs);
        crown.position.copy(end);
        crown.position.y += cs * 0.25;
        crown.rotation.set(rng() * 3, rng() * 3, rng() * 3);
        crown.castShadow = true;
        g.add(crown);
      }
    }

    // Solid circles along the trunk for prop collision.
    const obstacles = [];
    const steps = Math.max(2, Math.ceil(tree.lengthM / 1.4));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const sI = ends.root.s + (ends.tip.s - ends.root.s) * t;
      const latI = ends.root.lat + (ends.tip.lat - ends.root.lat) * t;
      const p = placeInfo(road, terrain, sI, latI);
      obstacles.push({ x: p.x, z: p.z, radius: radius * 1.25, kind: 'fallentree' });
    }

    return { group: g, tree, obstacles };
  }

  const placed = new Map(); // tree id -> entry
  let obstacleCache = [];

  function drop(entry) {
    group.remove(entry.group);
    entry.group.traverse((o) => {
      if (o.isMesh && o.geometry && o.geometry !== trunkGeo && o.geometry !== branchGeo
        && o.geometry !== crownGeo && o.geometry !== stumpGeo
        && o.geometry !== postGeo && o.geometry !== boardGeo && o.geometry !== faceGeo) {
        o.geometry.dispose();
      }
    });
  }

  function update(trees, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(trees) ? trees : [];
    const suitability = Number.isFinite(opts.suitability) ? opts.suitability : 1;
    if (!road || typeof road.sampleAt !== 'function' || suitability < 0.22) {
      for (const [id, a] of [...placed]) { drop(a); placed.delete(id); }
      obstacleCache = [];
      return;
    }
    const wanted = new Set(list.map((t) => t && t.id));
    let changed = false;
    for (const [id, a] of [...placed]) {
      if (!wanted.has(id)) { drop(a); placed.delete(id); changed = true; }
    }
    for (const tree of list) {
      if (!tree || placed.has(tree.id)) continue;
      const entry = placeAssembly(tree, road, opts.terrain || null, opts);
      if (!entry) continue;
      group.add(entry.group);
      placed.set(tree.id, entry);
      changed = true;
    }
    if (changed) {
      obstacleCache = [];
      for (const a of placed.values()) obstacleCache.push(...a.obstacles);
    }
  }

  function dispose() {
    for (const a of placed.values()) drop(a);
    placed.clear();
    obstacleCache = [];
    for (const m of [steel, boardMat, faceMat, faceMatOff, barkMat, barkOffMat, crownMat, crownOffMat]) {
      if (m.map) m.map.dispose();
      m.dispose();
    }
    postGeo.dispose(); boardGeo.dispose(); faceGeo.dispose();
    trunkGeo.dispose(); branchGeo.dispose(); crownGeo.dispose(); stumpGeo.dispose();
    scene.remove(group);
  }

  return { group, update, getObstacles: () => obstacleCache, dispose };
}
