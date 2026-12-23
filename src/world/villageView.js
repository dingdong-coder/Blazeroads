// Blazeroads — village view (three.js): the visible picture for the
// pure villages in villages.js. Each village gets houses lining both
// verges, a name board with the 30 roundel at its entry, street lamps,
// a bus shelter, zebra stripes with flashing belisha beacons, and the
// two pedestrians who wait at the kerb and cross (posed from the
// tracker snapshot main passes in). Assemblies are created as villages
// enter the streamed window and dropped (shared geometry/materials
// kept) as they leave, so a long drive allocates nothing per frame.
// Houses and the shelter report solid obstacles (getObstacles) so the
// village is as solid as it looks; the zebra itself stays drivable.
import * as THREE from 'three';
import { VILLAGE_PED_KERB_M, villageName } from './villages.js';

const WALL_COLOURS = ['#ead9b8', '#dfc9a3', '#cfe0d2', '#e8c8b8', '#d9e2ec', '#f0e3c8'];
const ROOF_COLOURS = ['#40474f', '#71382c', '#55453a', '#2f3e46', '#7a4632'];
const COAT_COLOURS = [0xb3392e, 0x2b6cb0];
const SKIN_COLOURS = [0xe8b88a, 0x8a5c3e];

function entrySignTexture(name) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#f5f2e8';
  g.fillRect(0, 0, 512, 256);
  g.strokeStyle = '#22262b';
  g.lineWidth = 10;
  g.strokeRect(5, 5, 502, 246);
  g.fillStyle = '#22262b';
  g.textAlign = 'center';
  let fontPx = 64;
  g.font = `bold ${fontPx}px sans-serif`;
  const label = String(name || 'VILLAGE').toUpperCase();
  while (g.measureText(label).width > 330 && fontPx > 20) {
    fontPx -= 4;
    g.font = `bold ${fontPx}px sans-serif`;
  }
  g.fillText(label, 190, 118);
  g.font = 'bold 34px sans-serif';
  g.fillText('VILLAGE', 190, 166);
  // 30 roundel.
  g.beginPath();
  g.arc(420, 128, 62, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  g.lineWidth = 16;
  g.strokeStyle = '#c1271b';
  g.stroke();
  g.fillStyle = '#22262b';
  g.font = 'bold 68px sans-serif';
  g.fillText('30', 420, 152);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createVillages(scene) {
  const group = new THREE.Group();
  group.name = 'villages';
  group.frustumCulled = false;
  scene.add(group);

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 0.8 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.85 });
  const zebraMat = new THREE.MeshStandardMaterial({ color: 0xf2efe4, roughness: 0.9 });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xffb020, emissive: 0xff9500, emissiveIntensity: 1.6, roughness: 0.4,
  });
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: 0xfff2cf, emissive: 0xffdf9e, emissiveIntensity: 0.4, roughness: 0.4,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x9fc4d8, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.55,
  });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xffc766, emissive: 0xcc8a2a, emissiveIntensity: 0.55, roughness: 0.4,
  });
  const wallMats = WALL_COLOURS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, flatShading: true }));
  const roofMats = ROOF_COLOURS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, flatShading: true }));
  const coatMats = COAT_COLOURS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true }));
  const skinMats = SKIN_COLOURS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, flatShading: true }));
  const legMats = [new THREE.MeshStandardMaterial({ color: 0x333a44, roughness: 0.95, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.95, flatShading: true })];
  const sharedMats = [steelMat, boardMat, darkMat, zebraMat, beaconMat, lampHeadMat,
    glassMat, windowMat, ...wallMats, ...roofMats, ...coatMats, ...skinMats, ...legMats];

  const wallGeo = new THREE.BoxGeometry(6, 3.2, 4.6);
  const roofGeo = new THREE.ConeGeometry(4.6, 2.0, 4);
  roofGeo.rotateY(Math.PI / 4);
  const doorGeo = new THREE.BoxGeometry(1.0, 2.0, 0.12);
  const winGeo = new THREE.BoxGeometry(0.85, 0.95, 0.1);
  const chimneyGeo = new THREE.BoxGeometry(0.5, 1.1, 0.5);
  const postGeo = new THREE.BoxGeometry(0.1, 2.6, 0.1);
  const boardGeo = new THREE.BoxGeometry(3.4, 1.7, 0.08);
  const faceGeo = new THREE.PlaneGeometry(3.3, 1.62);
  const lampPoleGeo = new THREE.CylinderGeometry(0.07, 0.1, 5.2, 8);
  const lampArmGeo = new THREE.BoxGeometry(1.5, 0.09, 0.09);
  const lampHeadGeo = new THREE.BoxGeometry(0.55, 0.14, 0.26);
  const shelterPostGeo = new THREE.BoxGeometry(0.12, 2.4, 0.12);
  const shelterRoofGeo = new THREE.BoxGeometry(3.4, 0.12, 1.5);
  const shelterBackGeo = new THREE.BoxGeometry(3.2, 1.7, 0.06);
  const benchGeo = new THREE.BoxGeometry(2.8, 0.1, 0.45);
  const beaconPoleGeo = new THREE.CylinderGeometry(0.05, 0.07, 2.6, 8);
  const beaconGeo = new THREE.SphereGeometry(0.19, 12, 10);
  const zebraGeo = new THREE.PlaneGeometry(0.55, 3.0);
  zebraGeo.rotateX(-Math.PI / 2);
  const torsoGeo = new THREE.BoxGeometry(0.42, 0.62, 0.24);
  const headGeo = new THREE.SphereGeometry(0.16, 10, 8);
  const legGeo = new THREE.BoxGeometry(0.15, 0.78, 0.17);
  legGeo.translate(0, -0.39, 0);
  const armGeo = new THREE.BoxGeometry(0.12, 0.58, 0.14);
  armGeo.translate(0, -0.26, 0);
  const hatGeo = new THREE.CylinderGeometry(0.17, 0.19, 0.12, 10);
  const sharedGeos = [wallGeo, roofGeo, doorGeo, winGeo, chimneyGeo, postGeo, boardGeo,
    faceGeo, lampPoleGeo, lampArmGeo, lampHeadGeo, shelterPostGeo, shelterRoofGeo,
    shelterBackGeo, benchGeo, beaconPoleGeo, beaconGeo, zebraGeo, torsoGeo, headGeo,
    legGeo, armGeo, hatGeo];

  function mesh(geo, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    return m;
  }

  function groundY(road, terrain, s, lat) {
    const smp = road.sampleAt(s);
    const x = smp.x + smp.rightX * lat;
    const z = smp.z + smp.rightZ * lat;
    let y = smp.y;
    let hw = 3.6;
    try { hw = road.widthAt(s); } catch { /* default */ }
    if (Math.abs(lat) > hw + 0.4 && terrain?.heightAt) {
      try {
        const ty = terrain.heightAt(x, z);
        if (Number.isFinite(ty)) y = ty;
      } catch { /* road height */ }
    }
    return { x, y, z, heading: smp.heading, hw, smp };
  }

  function buildHouse(spec) {
    const g = new THREE.Group();
    const wallMat = wallMats[Math.floor(spec.tone * wallMats.length) % wallMats.length];
    const roofMat = roofMats[Math.floor(spec.roofTone * roofMats.length) % roofMats.length];
    const walls = mesh(wallGeo, wallMat, 0, 1.6, 0);
    const roof = mesh(roofGeo, roofMat, 0, 4.15, 0);
    roof.scale.set(1.08, 1, 0.86);
    const door = mesh(doorGeo, darkMat, -1.4, 1.0, 2.33);
    const w1 = mesh(winGeo, windowMat, 1.3, 1.9, 2.33);
    const w2 = mesh(winGeo, windowMat, 1.3, 1.9, -2.33);
    const chimney = mesh(chimneyGeo, wallMat, 1.7, 4.9, 0.4);
    g.add(walls, roof, door, w1, w2, chimney);
    g.scale.setScalar(spec.scale || 1);
    return g;
  }

  // Drivable zebra: stripes run along the road, spaced across it.
  function buildZebra(hw) {
    const g = new THREE.Group();
    for (let lat = -hw + 0.5; lat <= hw - 0.4; lat += 1.15) {
      const stripe = new THREE.Mesh(zebraGeo, zebraMat);
      stripe.position.set(lat, 0.03, 0);
      stripe.receiveShadow = true;
      g.add(stripe);
    }
    return g;
  }

  function buildBeacon() {
    const g = new THREE.Group();
    g.add(mesh(beaconPoleGeo, steelMat, 0, 1.3, 0));
    const bulb = mesh(beaconGeo, beaconMat, 0, 2.78, 0);
    bulb.castShadow = false;
    g.add(bulb);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.7 });
    const band = mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.5, 8), bandMat, 0, 2.25, 0);
    band.name = 'beacon-band';
    g.add(band);
    g.userData.bandMat = bandMat;
    return g;
  }

  function buildLamp() {
    const g = new THREE.Group();
    g.add(mesh(lampPoleGeo, steelMat, 0, 2.6, 0));
    const arm = mesh(lampArmGeo, steelMat, 0.7, 5.15, 0);
    const head = mesh(lampHeadGeo, lampHeadMat, 1.45, 5.08, 0);
    head.castShadow = false;
    g.add(arm, head);
    return g;
  }

  function buildShelter(side) {
    const g = new THREE.Group();
    for (const dx of [-1.5, 1.5]) for (const dz of [-0.6, 0.6]) {
      g.add(mesh(shelterPostGeo, steelMat, dx, 1.2, dz));
    }
    g.add(mesh(shelterRoofGeo, darkMat, 0, 2.48, 0));
    // Back panel on the verge side (+z local is road-right after the
    // placement yaw), bench opening toward the road.
    const back = mesh(shelterBackGeo, glassMat, 0, 1.35, side * 0.62);
    back.castShadow = false;
    const bench = mesh(benchGeo, boardMat, 0, 0.55, side * 0.25);
    g.add(back, bench);
    return g;
  }

  function buildPedestrian(i) {
    const g = new THREE.Group();
    const coat = coatMats[i % coatMats.length];
    const skin = skinMats[i % skinMats.length];
    const legs = legMats[i % legMats.length];
    const torso = mesh(torsoGeo, coat, 0, 1.12, 0);
    const head = mesh(headGeo, skin, 0, 1.62, 0);
    const hat = mesh(hatGeo, darkMat, 0, 1.76, 0);
    const legL = new THREE.Group(); legL.position.set(-0.11, 0.82, 0);
    legL.add(mesh(legGeo, legs, 0, 0, 0));
    const legR = new THREE.Group(); legR.position.set(0.11, 0.82, 0);
    legR.add(mesh(legGeo, legs, 0, 0, 0));
    const armL = new THREE.Group(); armL.position.set(-0.29, 1.38, 0);
    armL.add(mesh(armGeo, coat, 0, 0, 0));
    const armR = new THREE.Group(); armR.position.set(0.29, 1.38, 0);
    armR.add(mesh(armGeo, coat, 0, 0, 0));
    g.add(torso, head, hat, legL, legR, armL, armR);
    return { group: g, legL, legR, armL, armR };
  }

  function placeAssembly(village, road, terrain, location) {
    const g = new THREE.Group();
    const obstacles = [];
    const disposables = [];
    const hw0 = groundY(road, terrain, village.sMid, 0).hw;
    const put = (unit, s, lat, yaw) => {
      const p = groundY(road, terrain, s, lat);
      unit.position.set(p.x, p.y, p.z);
      unit.rotation.y = yaw ?? p.heading;
      g.add(unit);
      return p;
    };

    // Houses on both verges (layout carries the seeded plots).
    for (const h of village.houses || []) {
      const s = village.s0 + h.dsM;
      const lat = h.side * h.latM;
      const house = buildHouse(h);
      const p = put(house, s, lat, groundY(road, terrain, s, lat).heading - h.side * (Math.PI / 2));
      obstacles.push({ x: p.x, z: p.z, radius: 3.1 * (h.scale || 1), kind: 'house' });
    }

    // Entry board on the driver's verge: village name + 30 roundel,
    // face toward approaching traffic (unit +Z under road heading).
    const tex = entrySignTexture(villageName(village, location));
    const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 });
    const sign = new THREE.Group();
    sign.add(mesh(postGeo, steelMat, -1.2, 1.3, 0), mesh(postGeo, steelMat, 1.2, 1.3, 0));
    sign.add(mesh(boardGeo, boardMat, 0, 2.35, 0));
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.position.set(0, 2.35, 0.05);
    sign.add(face);
    put(sign, village.s0 - 8, hw0 + 2.3);
    disposables.push(tex, faceMat);

    // Street lamps down the stretch, alternating verges; arms reach
    // back over the road (local +x after the yaw below).
    const lampYs = [0.14, 0.38, 0.62, 0.86];
    lampYs.forEach((f, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      const lamp = buildLamp();
      const s = village.s0 + village.lengthM * f;
      const p = groundY(road, terrain, s, side * (hw0 + 1.1));
      lamp.position.set(p.x, p.y, p.z);
      // Arm (+x local) points along ∓right, i.e. toward the centreline.
      lamp.rotation.y = p.heading + (side > 0 ? Math.PI : 0);
      g.add(lamp);
    });

    // Bus shelter on one verge, mid-way to the crossing.
    const shelterSide = (village.bucket % 2 === 0) ? -1 : 1;
    const shelter = buildShelter(shelterSide);
    // Long axis along the road: local +x maps to road forward.
    const sp = put(shelter, village.s0 + village.lengthM * 0.3, shelterSide * (hw0 + 2.6),
      groundY(road, terrain, village.s0 + village.lengthM * 0.3, 0).heading + Math.PI / 2);
    obstacles.push({ x: sp.x, z: sp.z, radius: 1.7, kind: 'shelter' });

    // Zebra + belisha beacons at the crossing.
    const zebra = buildZebra(Math.max(2.4, hw0 - 0.3));
    const zp = groundY(road, terrain, village.crossingS, 0);
    zebra.position.set(zp.smp.x, zp.smp.y + 0.02, zp.smp.z);
    // Local +x across the road (stripes spaced by lat), +z along it.
    zebra.rotation.y = zp.heading;
    g.add(zebra);
    const beacons = [];
    for (const side of [-1, 1]) {
      const b = buildBeacon();
      put(b, village.crossingS, side * (hw0 + 1.0));
      beacons.push(b);
      disposables.push(b.userData.bandMat);
    }

    // The two pedestrians, waiting at their kerb for now.
    const peds = [];
    for (let i = 0; i < 2; i++) {
      const ped = buildPedestrian(i);
      const lat = (village.pedFromSide ?? 1) * (hw0 + VILLAGE_PED_KERB_M);
      const s = village.crossingS - i * 1.3;
      const p = groundY(road, terrain, s, lat);
      ped.group.position.set(p.x, p.y, p.z);
      ped.group.rotation.y = p.heading + (lat >= 0 ? -Math.PI / 2 : Math.PI / 2);
      g.add(ped.group);
      peds.push(ped);
    }

    return { group: g, obstacles, disposables, peds, beacons };
  }

  function drop(entry) {
    group.remove(entry.group);
    for (const d of entry.disposables) d.dispose?.();
  }

  const placed = new Map(); // village id -> entry
  let obstacleCache = [];
  function rebuildObstacles() {
    obstacleCache = [];
    for (const e of placed.values()) obstacleCache.push(...e.obstacles);
  }

  function posePedestrian(ped, road, s, latM, yaw, moving, time, phase) {
    const p = groundY(road, null, s, latM);
    const swing = moving ? Math.sin(time * 5.6 + phase) * 0.55 : 0;
    const bob = moving ? Math.abs(Math.sin(time * 5.6 + phase)) * 0.045 : 0;
    ped.group.position.set(p.x, p.y + bob, p.z);
    ped.group.rotation.y = yaw;
    ped.legL.rotation.x = swing;
    ped.legR.rotation.x = -swing;
    ped.armL.rotation.x = -swing * 0.6;
    ped.armR.rotation.x = swing * 0.6;
  }

  function update(list, opts = {}) {
    const road = opts.road || null;
    const arr = Array.isArray(list) ? list : [];
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [id, e] of [...placed]) { drop(e); placed.delete(id); }
      rebuildObstacles();
      return;
    }
    const location = opts.location || 'hills';
    const wanted = new Set(arr.filter(Boolean).map((v) => v.id));
    let changed = false;
    for (const [id, e] of [...placed]) {
      if (!wanted.has(id)) { drop(e); placed.delete(id); changed = true; }
    }
    for (const v of arr) {
      if (!v || placed.has(v.id)) continue;
      try {
        const entry = placeAssembly(v, road, opts.terrain || null, location);
        group.add(entry.group);
        placed.set(v.id, entry);
        changed = true;
      } catch { /* a village that fails to build is garnish, not a crash */ }
    }
    if (changed) rebuildObstacles();

    const t = Number.isFinite(opts.time) ? opts.time : 0;
    // Belisha beacons flash in turn; lamp heads glow after dark.
    beaconMat.emissiveIntensity = 1.1 + Math.sin(t * 4.4) * 1.1;
    const glow = Number.isFinite(opts.lampGlow) ? opts.lampGlow : 0;
    lampHeadMat.emissiveIntensity = 0.25 + glow * 2.2;

    // Pose the active village's pedestrians from the tracker snapshot;
    // every other village keeps its pair waiting at the kerb.
    const activeId = opts.activeVillageId || null;
    const activePeds = Array.isArray(opts.activePedestrians) ? opts.activePedestrians : null;
    if (activeId && activePeds && placed.has(activeId)) {
      const entry = placed.get(activeId);
      const village = arr.find((v) => v.id === activeId);
      if (village) {
        const smp = road.sampleAt(village.crossingS);
        const dirSign = (village.pedFromSide ?? 1) < 0 ? 1 : -1; // travel in +lat terms
        const yawMoving = smp.heading + (dirSign > 0 ? Math.PI / 2 : -Math.PI / 2);
        const yawWaiting = smp.heading + ((village.pedFromSide ?? 1) >= 0 ? -Math.PI / 2 : Math.PI / 2);
        entry.peds.forEach((ped, i) => {
          const snap = activePeds[i];
          if (!snap || !Number.isFinite(snap.latM)) return;
          const moving = Boolean(snap.moving);
          posePedestrian(
            ped, road, village.crossingS - i * 1.3, snap.latM,
            moving ? yawMoving : yawWaiting, moving, t, i * 1.7,
          );
        });
      }
    }
  }

  function dispose() {
    for (const e of placed.values()) drop(e);
    placed.clear();
    obstacleCache = [];
    for (const m of sharedMats) m.dispose();
    for (const geo of sharedGeos) geo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose, getObstacles: () => obstacleCache };
}
