// Blazeroads — broken-down car view (three.js): the roadside picture
// for the pure stranded cars in breakdowns.js. Each gets an amber
// BROKEN DOWN advance board on the right verge, then the car itself
// pulled onto that verge facing the way of travel — hazards blinking
// (amber, per assembly so a helped car can go dark), bonnet up over
// the engine bay, a warning triangle set out on the edge line behind
// it, and the driver in hi-vis standing on the road side waving if
// you stop for them. A flat tyre squashes its front wheel; stop
// beside the car long enough (breakdowns.js tracker) and the bonnet
// comes down, the hazards settle, and the arm drops. Assemblies are
// created as cars enter the streamed window and dropped (shared
// geometry/materials kept) as they leave it; the stranded car is
// solid for propCollision.
import * as THREE from 'three';

const PAINTS = [0x9e2b25, 0x2e5f8a, 0xc7c9cc, 0x3f6b4f, 0xd9a441, 0x5b4a8a];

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
  g.font = 'bold 36px sans-serif';
  g.fillText(offworld ? 'STRANDED' : 'BROKEN', 128, 60);
  g.fillText(offworld ? 'HAULER' : 'DOWN', 128, 104);
  g.font = 'bold 26px sans-serif';
  g.fillText('· · ·', 128, 146);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBreakdowns(scene) {
  const group = new THREE.Group();
  group.name = 'breakdowns';
  group.frustumCulled = false;
  scene.add(group);

  const steel = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 0.8, metalness: 0.05 });
  const faceMat = new THREE.MeshStandardMaterial({ map: signTexture(false), roughness: 0.55, metalness: 0 });
  const faceMatOff = new THREE.MeshStandardMaterial({ map: signTexture(true), roughness: 0.55, metalness: 0 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1c2733, roughness: 0.25, metalness: 0.4 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.95, metalness: 0 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.45, metalness: 0.6 });
  const hivisMat = new THREE.MeshStandardMaterial({
    color: 0xe8e33f, roughness: 0.7, metalness: 0,
    emissive: 0x6b6a12, emissiveIntensity: 0.35,
  });
  const hivisOffMat = new THREE.MeshStandardMaterial({
    color: 0xb9a8d9, roughness: 0.6, metalness: 0.1,
    emissive: 0x3d2a6b, emissiveIntensity: 0.4, flatShading: true,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc9a17a, roughness: 0.8, metalness: 0 });
  const trouserMat = new THREE.MeshStandardMaterial({ color: 0x33404f, roughness: 0.9, metalness: 0 });
  const triangleMat = new THREE.MeshStandardMaterial({
    color: 0xe85d26, roughness: 0.55, metalness: 0.05,
    emissive: 0x7c2d12, emissiveIntensity: 0.3,
  });
  const paintMats = PAINTS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.25 }));
  const paintOffMats = PAINTS.map((c) => new THREE.MeshStandardMaterial({
    color: c, roughness: 0.5, metalness: 0.2, flatShading: true,
  }));

  const postGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10);
  const boardGeo = new THREE.BoxGeometry(1.5, 1.05, 0.06);
  const faceGeo = new THREE.PlaneGeometry(1.44, 0.99);
  const bodyGeo = new THREE.BoxGeometry(1.8, 0.58, 4.4);
  const cabinGeo = new THREE.BoxGeometry(1.6, 0.52, 2.0);
  const bonnetGeo = new THREE.BoxGeometry(1.62, 0.07, 1.25);
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14);
  const hazardGeo = new THREE.BoxGeometry(0.32, 0.16, 0.08);
  const triangleGeo = new THREE.ConeGeometry(0.34, 0.66, 3);
  const torsoGeo = new THREE.BoxGeometry(0.44, 0.62, 0.24);
  const legGeo = new THREE.BoxGeometry(0.16, 0.72, 0.18);
  const armGeo = new THREE.BoxGeometry(0.11, 0.58, 0.11);
  const headGeo = new THREE.SphereGeometry(0.13, 10, 8);

  const SHARED = new Set([postGeo, boardGeo, faceGeo, bodyGeo, cabinGeo, bonnetGeo,
    wheelGeo, hazardGeo, triangleGeo, torsoGeo, legGeo, armGeo, headGeo]);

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

  function placeAssembly(car, road, terrain, opts) {
    const g = new THREE.Group();
    const offworld = opts.location === 'offworld';
    const hwAt = (s) => { try { return road.widthAt(s); } catch { return 3.6; } };

    // Advance board on the right verge, facing approaching traffic.
    const signS = Math.max(0, car.sAt - 90);
    const sp = placeInfo(road, terrain, signS, hwAt(signS) + 2.0);
    const sign = createSign(offworld);
    sign.position.set(sp.x, sp.y, sp.z);
    sign.rotation.y = sp.heading;
    g.add(sign);

    // Warning triangle on the edge line, 40 m behind the car.
    const triS = Math.max(0, car.sAt - 40);
    const tp = placeInfo(road, terrain, triS, hwAt(triS) + 0.5);
    const tri = new THREE.Mesh(triangleGeo, triangleMat);
    tri.position.set(tp.x, tp.y + 0.36, tp.z);
    tri.rotation.y = tp.heading + Math.PI / 6;
    tri.castShadow = true;
    g.add(tri);

    // The stranded car: on the verge, facing the way of travel
    // (local -Z is the nose), pulled a touch askew from straight.
    const lat = hwAt(car.sAt) + 2.4;
    const vp = placeInfo(road, terrain, car.sAt, lat);
    const carGroup = new THREE.Group();
    carGroup.position.set(vp.x, vp.y, vp.z);
    carGroup.rotation.y = vp.heading + (car.spin ? Math.sin(car.spin) * 0.07 : 0);
    const paint = offworld
      ? paintOffMats[Math.abs(car.colourIdx || 0) % paintOffMats.length]
      : paintMats[Math.abs(car.colourIdx || 0) % paintMats.length];
    const body = new THREE.Mesh(bodyGeo, paint);
    body.position.set(0, 0.62, 0);
    body.castShadow = true; body.receiveShadow = true;
    carGroup.add(body);
    const cabin = new THREE.Mesh(cabinGeo, glassMat);
    cabin.position.set(0, 1.12, 0.35);
    cabin.castShadow = true;
    carGroup.add(cabin);
    // Bonnet up over the engine bay (hinged at its rear edge); the
    // helped state settles it back down in update().
    const bonnetPivot = new THREE.Group();
    bonnetPivot.position.set(0, 0.95, -1.05);
    const bonnet = new THREE.Mesh(bonnetGeo, paint);
    bonnet.position.set(0, 0, -0.62);
    bonnet.castShadow = true;
    bonnetPivot.add(bonnet);
    bonnetPivot.rotation.x = car.causeIdx === 0 ? 0.35 : 0.95; // a flat tyre barely lifts it
    carGroup.add(bonnetPivot);
    // Hazards: front and rear lamp pairs, one material per assembly.
    const hazardMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b, roughness: 0.4, metalness: 0.1,
      emissive: 0xb45309, emissiveIntensity: 1.4,
    });
    for (const [hx, hz] of [[-0.62, -2.21], [0.62, -2.21], [-0.62, 2.21], [0.62, 2.21]]) {
      const hzMesh = new THREE.Mesh(hazardGeo, hazardMat);
      hzMesh.position.set(hx, 0.72, hz);
      carGroup.add(hzMesh);
    }
    // Wheels; a flat tyre squashes the front road-side one.
    for (const [wx, wz] of [[-0.85, -1.45], [0.85, -1.45], [-0.85, 1.45], [0.85, 1.45]]) {
      const wheel = new THREE.Mesh(wheelGeo, tyreMat);
      wheel.rotation.z = Math.PI / 2;
      const flat = car.causeIdx === 0 && wx < 0 && wz < 0;
      wheel.scale.set(1, flat ? 0.62 : 1, 1);
      wheel.position.set(wx, flat ? 0.2 : 0.32, wz);
      carGroup.add(wheel);
      const rim = new THREE.Mesh(wheelGeo, rimMat);
      rim.rotation.z = Math.PI / 2;
      rim.scale.set(0.55, 0.55, 1.05);
      rim.position.set(wx, flat ? 0.2 : 0.32, wz);
      carGroup.add(rim);
    }
    g.add(carGroup);

    // The driver, hi-vis on the road side of the car, arm up asking
    // for a stop (lowered once helped).
    const dp = placeInfo(road, terrain, car.sAt, hwAt(car.sAt) + 1.15);
    const driver = new THREE.Group();
    driver.position.set(dp.x, dp.y, dp.z);
    driver.rotation.y = dp.heading - Math.PI / 2; // face the lane
    const vest = offworld ? hivisOffMat : hivisMat;
    const torso = new THREE.Mesh(torsoGeo, vest);
    torso.position.set(0, 1.08, 0);
    torso.castShadow = true;
    driver.add(torso);
    for (const lx of [-0.11, 0.11]) {
      const leg = new THREE.Mesh(legGeo, trouserMat);
      leg.position.set(lx, 0.38, 0);
      driver.add(leg);
    }
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.set(0, 1.56, 0);
    driver.add(head);
    const armPivot = new THREE.Group();
    armPivot.position.set(offworld ? 0 : -0.28, 1.32, 0);
    const arm = new THREE.Mesh(armGeo, vest);
    arm.position.set(0, 0.26, 0);
    armPivot.add(arm);
    armPivot.rotation.z = 2.5; // raised, waving for a stop
    driver.add(armPivot);
    const armDown = new THREE.Mesh(armGeo, vest);
    armDown.position.set(0.28, 1.06, 0);
    armDown.rotation.z = 0.15;
    driver.add(armDown);
    g.add(driver);

    const obstacles = [{ x: vp.x, z: vp.z, radius: 2.4, kind: 'breakdown' }];
    return {
      group: g, car, obstacles, hazardMat, bonnetPivot, armPivot,
      openAngle: bonnetPivot.rotation.x, helped: false,
    };
  }

  const placed = new Map(); // car id -> entry
  let obstacleCache = [];

  function drop(entry) {
    group.remove(entry.group);
    entry.group.traverse((o) => {
      if (o.isMesh && o.geometry && !SHARED.has(o.geometry)) o.geometry.dispose();
    });
    if (entry.hazardMat) entry.hazardMat.dispose();
  }

  function applyHelped(entry, isHelped) {
    if (entry.helped === isHelped) return;
    entry.helped = isHelped;
    if (isHelped) {
      entry.bonnetPivot.rotation.x = 0.03; // down, bolted, on with the drive
      entry.armPivot.rotation.z = 0.2; // arm down, thanks given
    } else {
      entry.bonnetPivot.rotation.x = entry.openAngle;
      entry.armPivot.rotation.z = 2.5;
    }
  }

  function update(cars, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(cars) ? cars : [];
    const now = Number.isFinite(opts.time) ? opts.time : 0;
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [id, a] of [...placed]) { drop(a); placed.delete(id); }
      obstacleCache = [];
      return;
    }
    const helpedIds = opts.helpedIds instanceof Set
      ? opts.helpedIds
      : new Set(Array.isArray(opts.helpedIds) ? opts.helpedIds : []);
    const wanted = new Set(list.map((c) => c && c.id));
    let changed = false;
    for (const [id, a] of [...placed]) {
      if (!wanted.has(id)) { drop(a); placed.delete(id); changed = true; }
    }
    for (const car of list) {
      if (!car || placed.has(car.id)) continue;
      const entry = placeAssembly(car, road, opts.terrain || null, opts);
      if (!entry) continue;
      group.add(entry.group);
      placed.set(car.id, entry);
      changed = true;
    }
    if (changed) {
      obstacleCache = [];
      for (const a of placed.values()) obstacleCache.push(...a.obstacles);
    }
    // Hazards blink at ~1.6 Hz until helped; helped cars go dark.
    const blink = Math.sin(now * 10) > 0 ? 1.6 : 0.08;
    for (const [id, entry] of placed) {
      applyHelped(entry, helpedIds.has(id));
      entry.hazardMat.emissiveIntensity = entry.helped ? 0.05 : blink;
    }
  }

  function dispose() {
    for (const a of placed.values()) drop(a);
    placed.clear();
    obstacleCache = [];
    for (const m of [steel, boardMat, faceMat, faceMatOff, glassMat, tyreMat, rimMat,
      hivisMat, hivisOffMat, skinMat, trouserMat, triangleMat, ...paintMats, ...paintOffMats]) {
      if (m.map) m.map.dispose();
      m.dispose();
    }
    for (const geo of SHARED) geo.dispose();
    scene.remove(group);
  }

  return { group, update, getObstacles: () => obstacleCache, dispose };
}
