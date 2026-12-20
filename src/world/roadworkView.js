// Blazeroads — roadworks view (three.js): the roadside picture for the
// pure sites in roadworks.js. Each site gets an advance sign board, a
// cone taper guiding traffic off the closed shoulder, striped barriers
// along the work area, a parked works van (its roof beacon pulsing) and
// two hi-vis crew figures behind the barriers — all on the closed
// verge, outside the edge line, so live lanes stay clear. Assemblies
// are created as sites enter the streamed window and dropped (shared
// geometry/materials kept) as they leave it, so a long drive allocates
// nothing per frame. The van is solid: getObstacles() reports it to
// propCollision.js like any other roadside prop.
import * as THREE from 'three';
import { ROADWORK_TAPER_M } from './roadworks.js';

function signTexture(limitKmh) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 192;
  const g = cv.getContext('2d');
  g.fillStyle = '#f7f3e6';
  g.fillRect(0, 0, 256, 192);
  g.strokeStyle = '#b3392e';
  g.lineWidth = 10;
  g.strokeRect(5, 5, 246, 182);
  g.fillStyle = '#22262b';
  g.font = 'bold 34px sans-serif';
  g.textAlign = 'center';
  g.fillText('ROAD', 128, 48);
  g.fillText('WORKS', 128, 86);
  // Worker glyph: triangle of cones + a hard-hat figure.
  g.fillStyle = '#e8681c';
  g.beginPath();
  g.moveTo(52, 168); g.lineTo(76, 112); g.lineTo(100, 168); g.closePath(); g.fill();
  g.fillStyle = '#22262b';
  g.beginPath(); g.arc(128, 118, 11, 0, Math.PI * 2); g.fill();
  g.fillRect(112, 130, 32, 38);
  g.fillStyle = '#f2b32c';
  g.fillRect(110, 104, 36, 9);
  g.fillRect(122, 96, 12, 9);
  // Limit roundel.
  g.beginPath();
  g.arc(196, 140, 40, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  g.lineWidth = 11;
  g.strokeStyle = '#c1271b';
  g.stroke();
  g.fillStyle = '#22262b';
  g.font = 'bold 44px sans-serif';
  g.fillText(String(limitKmh), 196, 156);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function stripeTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 32;
  const g = cv.getContext('2d');
  g.fillStyle = '#f5f2e8';
  g.fillRect(0, 0, 128, 32);
  g.fillStyle = '#d8542a';
  for (let x = -32; x < 160; x += 32) {
    g.beginPath();
    g.moveTo(x, 32); g.lineTo(x + 16, 0); g.lineTo(x + 32, 0); g.lineTo(x + 16, 32);
    g.closePath(); g.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRoadworks(scene) {
  const group = new THREE.Group();
  group.name = 'roadworks';
  group.frustumCulled = false;
  scene.add(group);

  const steel = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 0.8, metalness: 0.05 });
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xe85d17, roughness: 0.6 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xf5f2e8, roughness: 0.5 });
  const barrierMat = new THREE.MeshStandardMaterial({
    map: stripeTexture(), roughness: 0.6, side: THREE.DoubleSide,
  });
  const vanPaint = new THREE.MeshStandardMaterial({ color: 0xf0ead8, roughness: 0.45, metalness: 0.15 });
  const vanStripe = new THREE.MeshStandardMaterial({ color: 0xe85d17, roughness: 0.5 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x141c26, roughness: 0.2, metalness: 0.4 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.95 });
  const hivisMat = new THREE.MeshStandardMaterial({
    color: 0xc8e64a, roughness: 0.75, emissive: 0x33400a, emissiveIntensity: 0.5,
  });
  const darkClothMat = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.9 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf5f2e8, roughness: 0.4 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc9a17e, roughness: 0.8 });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xf2a81c, roughness: 0.3, emissive: 0xff9a00, emissiveIntensity: 0.4,
  });
  const postGeo = new THREE.BoxGeometry(0.09, 2.5, 0.09);
  const boardGeo = new THREE.BoxGeometry(2.3, 1.7, 0.07);
  const coneGeo = new THREE.ConeGeometry(0.17, 0.58, 10);
  const bandGeo = new THREE.CylinderGeometry(0.105, 0.13, 0.13, 10);
  const barrierGeo = new THREE.BoxGeometry(2.4, 0.3, 0.06);
  const legGeo = new THREE.BoxGeometry(0.07, 0.85, 0.07);
  const vanBodyGeo = new THREE.BoxGeometry(1.95, 1.85, 4.5);
  const vanCabGeo = new THREE.BoxGeometry(1.85, 0.85, 1.1);
  const vanGlassGeo = new THREE.BoxGeometry(1.7, 0.5, 0.06);
  const vanStripeGeo = new THREE.BoxGeometry(1.97, 0.4, 4.52);
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const beaconGeo = new THREE.CylinderGeometry(0.13, 0.16, 0.18, 10);
  const torsoGeo = new THREE.CapsuleGeometry(0.17, 0.42, 3, 8);
  const legFigureGeo = new THREE.CylinderGeometry(0.07, 0.08, 0.62, 8);
  const headGeo = new THREE.SphereGeometry(0.13, 10, 8);
  const helmetGeo = new THREE.SphereGeometry(0.155, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const signTextures = new Map();

  function signFace(limitKmh) {
    if (!signTextures.has(limitKmh)) {
      signTextures.set(limitKmh, new THREE.MeshStandardMaterial({
        map: signTexture(limitKmh), roughness: 0.55, metalness: 0,
      }));
    }
    return signTextures.get(limitKmh);
  }

  function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    return m;
  }

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _one = new THREE.Vector3(1, 1, 1);

  function placeInfo(road, terrain, s, lat) {
    const smp = road.sampleAt(s);
    const x = smp.x + smp.rightX * lat;
    const z = smp.z + smp.rightZ * lat;
    let y = smp.y;
    let hw = 3.6;
    try { hw = road.widthAt(s); } catch { /* default */ }
    if (Math.abs(lat) > hw + 0.3 && terrain && typeof terrain.heightAt === 'function') {
      try { y = terrain.heightAt(x, z); } catch { /* road height */ }
    }
    return { x, y, z, heading: smp.heading, hw };
  }

  function createSign(limitKmh) {
    const g = new THREE.Group();
    g.add(mesh(postGeo, steel, -0.85, 1.25, 0), mesh(postGeo, steel, 0.85, 1.25, 0));
    g.add(mesh(boardGeo, cabinetMat, 0, 2.15, 0));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.62), signFace(limitKmh));
    face.position.set(0, 2.15, 0.045);
    g.add(face);
    return g;
  }

  function createWorker() {
    const g = new THREE.Group();
    g.add(mesh(legFigureGeo, darkClothMat, -0.1, 0.31, 0));
    g.add(mesh(legFigureGeo, darkClothMat, 0.1, 0.31, 0));
    g.add(mesh(torsoGeo, hivisMat, 0, 0.95, 0));
    g.add(mesh(headGeo, skinMat, 0, 1.55, 0));
    const helmet = mesh(helmetGeo, helmetMat, 0, 1.58, 0);
    g.add(helmet);
    return g;
  }

  function createVan() {
    const g = new THREE.Group();
    g.add(mesh(vanBodyGeo, vanPaint, 0, 1.35, 0.55));
    g.add(mesh(vanStripeGeo, vanStripe, 0, 0.95, 0.55));
    g.add(mesh(vanCabGeo, vanPaint, 0, 0.95, -2.2));
    const glass = mesh(vanGlassGeo, glassMat, 0, 1.12, -2.76);
    g.add(glass);
    g.add(mesh(beaconGeo, beaconMat, 0, 2.42, 0.4));
    for (const sx of [-0.9, 0.9]) for (const sz of [-1.95, 1.9]) {
      g.add(mesh(wheelGeo, tyreMat, sx, 0.36, sz));
    }
    return g;
  }

  // Cone positions (road-space) for a site: entry taper along the edge
  // line closing onto the shoulder strip, a row behind the barriers,
  // and a short exit taper back to the edge line.
  function coneSpots(site, hwAt) {
    const spots = [];
    const side = site.side;
    for (let d = ROADWORK_TAPER_M; d >= 0; d -= 7.5) {
      const s = site.s0 - d;
      const k = 1 - d / ROADWORK_TAPER_M;
      spots.push({ s, lat: side * (hwAt(s) + 0.15 + k * 0.95) });
    }
    for (let s = site.s0 + 4; s < site.s1; s += 9) {
      spots.push({ s, lat: side * (hwAt(s) + 1.05) });
    }
    for (let d = 4; d <= 30; d += 7) {
      const s = site.s1 + d;
      spots.push({ s, lat: side * (hwAt(s) + 1.0 - (d / 34) * 0.85) });
    }
    return spots;
  }

  function placeAssembly(site, road, terrain) {
    const g = new THREE.Group();
    const hwAt = (s) => { try { return road.widthAt(s); } catch { return 3.6; } };
    const side = site.side;
    const put = (unit, s, lat, extraYaw = 0) => {
      const p = placeInfo(road, terrain, s, lat);
      unit.position.set(p.x, p.y, p.z);
      unit.rotation.y = p.heading + extraYaw;
      g.add(unit);
      return p;
    };

    // Advance board 80 m out, on the closed verge, facing the traffic
    // it warns (a unit facing +Z reads correctly under rotation.y =
    // road heading, as in speedZoneView).
    put(createSign(site.limitKmh), site.s0 - 80, side * (hwAt(site.s0 - 80) + 2.5));

    // Cones: one instanced cone + reflective band per spot.
    const spots = coneSpots(site, hwAt);
    const cones = new THREE.InstancedMesh(coneGeo, coneMat, spots.length);
    const bands = new THREE.InstancedMesh(bandGeo, bandMat, spots.length);
    cones.castShadow = true;
    spots.forEach((sp, i) => {
      const p = placeInfo(road, terrain, sp.s, sp.lat);
      _e.set(0, p.heading, 0); _q.setFromEuler(_e);
      _p.set(p.x, p.y + 0.29, p.z);
      _m.compose(_p, _q, _one);
      cones.setMatrixAt(i, _m);
      _p.set(p.x, p.y + 0.36, p.z);
      _m.compose(_p, _q, _one);
      bands.setMatrixAt(i, _m);
    });
    g.add(cones, bands);

    // Striped barriers along the work area, boards running along the
    // road (local +x swung onto the road-forward axis).
    const boardSs = [];
    for (let s = site.s0 + 8; s < site.s1 - 4; s += 22) boardSs.push(s);
    const boards = new THREE.InstancedMesh(barrierGeo, barrierMat, Math.max(1, boardSs.length));
    const legs = new THREE.InstancedMesh(legGeo, steel, Math.max(1, boardSs.length * 2));
    boards.castShadow = true;
    let legCount = 0;
    boardSs.forEach((s, i) => {
      const lat = side * (hwAt(s) + 1.25);
      const p = placeInfo(road, terrain, s, lat);
      _e.set(0, p.heading + Math.PI / 2, 0); _q.setFromEuler(_e);
      _p.set(p.x, p.y + 0.95, p.z);
      _m.compose(_p, _q, _one);
      boards.setMatrixAt(i, _m);
      for (const off of [-0.95, 0.95]) {
        // Legs step along the road from the board centre.
        const lp = placeInfo(road, terrain, s + off, lat);
        _p.set(lp.x, lp.y + 0.42, lp.z);
        _m.compose(_p, _q, _one);
        legs.setMatrixAt(legCount++, _m);
      }
    });
    boards.count = boardSs.length;
    legs.count = legCount;
    g.add(boards, legs);

    // Works van on the verge behind the barriers, crew beside it.
    const vanS = site.sMid + 24;
    const vanP = put(createVan(), vanS, side * (hwAt(vanS) + 2.3));
    const w1 = createWorker();
    put(w1, site.sMid - 14, side * (hwAt(site.sMid - 14) + 1.9), 0.6);
    const w2 = createWorker();
    put(w2, site.sMid + 44, side * (hwAt(site.sMid + 44) + 1.85), -0.8);

    return {
      group: g,
      obstacles: [{ x: vanP.x, z: vanP.z, radius: 2.1, kind: 'van' }],
    };
  }

  const placed = new Map(); // site id -> { group, obstacles }
  let obstacleCache = [];
  let lastBeacon = -1;

  function refreshObstacles() {
    obstacleCache = [];
    for (const a of placed.values()) obstacleCache.push(...a.obstacles);
  }

  function drop(entry) {
    group.remove(entry.group);
    entry.group.traverse((o) => {
      if (o.isInstancedMesh) o.dispose?.();
      if (o.isMesh && o.geometry && o.geometry.type === 'PlaneGeometry') o.geometry.dispose();
    });
  }

  function update(sites, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(sites) ? sites : [];
    // Pulse the van beacons (shared material) a couple of times a
    // second — a still amber lamp reads as parked trim, a flashing
    // one reads as somebody at work.
    const t = Number.isFinite(opts.time) ? opts.time : 0;
    const beacon = Math.sin(t * 6.5) > 0 ? 2.4 : 0.25;
    if (Math.abs(beacon - lastBeacon) > 0.01) {
      lastBeacon = beacon;
      beaconMat.emissiveIntensity = beacon;
    }
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [id, a] of [...placed]) { drop(a); placed.delete(id); }
      refreshObstacles();
      return;
    }
    const wanted = new Set(list.map((w) => w.id));
    let changed = false;
    for (const [id, a] of [...placed]) {
      if (!wanted.has(id)) { drop(a); placed.delete(id); changed = true; }
    }
    for (const site of list) {
      if (!site || placed.has(site.id)) continue;
      const entry = placeAssembly(site, road, opts.terrain || null);
      group.add(entry.group);
      placed.set(site.id, entry);
      changed = true;
    }
    if (changed) refreshObstacles();
  }

  function dispose() {
    for (const a of placed.values()) drop(a);
    placed.clear();
    obstacleCache = [];
    for (const tex of signTextures.values()) { tex.map?.dispose(); tex.dispose(); }
    signTextures.clear();
    barrierMat.map?.dispose();
    for (const m of [steel, cabinetMat, coneMat, bandMat, barrierMat, vanPaint,
      vanStripe, glassMat, tyreMat, hivisMat, darkClothMat, helmetMat, skinMat, beaconMat]) m.dispose();
    for (const geo of [postGeo, boardGeo, coneGeo, bandGeo, barrierGeo, legGeo,
      vanBodyGeo, vanCabGeo, vanGlassGeo, vanStripeGeo, wheelGeo, beaconGeo,
      torsoGeo, legFigureGeo, headGeo, helmetGeo]) geo.dispose();
    scene.remove(group);
  }

  return {
    group,
    update,
    getObstacles: () => obstacleCache,
    dispose,
  };
}
