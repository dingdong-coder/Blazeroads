// Blazeroads — speed camera van view (three.js): the roadside
// picture for the pure vans in speedCameras.js. Each van gets an
// amber CAMERA VAN advance board on its verge, then the van itself
// parked nose-out on that verge — plain white shell (pale survey
// shell offworld), dark glazing band, a camera pod on the road
// side aimed across the lane and an amber beacon on the roof — so
// the stretch being watched reads from a distance. triggerFlash()
// bursts a white quad at the lens, decaying over a third of a
// second. Assemblies are created as vans enter the streamed
// window and dropped (shared geometry/materials kept) as they
// leave it; the parked van is solid for propCollision.
import * as THREE from 'three';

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
  g.fillText(offworld ? 'SPEED' : 'CAMERA', 128, 60);
  g.fillText(offworld ? 'CHECK' : 'VAN', 128, 104);
  g.font = 'bold 26px sans-serif';
  g.fillText('· · ·', 128, 146);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSpeedCameras(scene) {
  const group = new THREE.Group();
  group.name = 'speed-cameras';
  group.frustumCulled = false;
  scene.add(group);

  const steel = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 0.8, metalness: 0.05 });
  const faceMat = new THREE.MeshStandardMaterial({ map: signTexture(false), roughness: 0.55, metalness: 0 });
  const faceMatOff = new THREE.MeshStandardMaterial({ map: signTexture(true), roughness: 0.55, metalness: 0 });
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.5, metalness: 0.15 });
  const shellOffMat = new THREE.MeshStandardMaterial({ color: 0xb9a8d9, roughness: 0.55, metalness: 0.2, flatShading: true });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1c2733, roughness: 0.25, metalness: 0.4 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.95, metalness: 0 });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b, roughness: 0.4, metalness: 0.1,
    emissive: 0xb45309, emissiveIntensity: 0.7,
  });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6, metalness: 0.05 });

  const postGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10);
  const boardGeo = new THREE.BoxGeometry(1.5, 1.05, 0.06);
  const faceGeo = new THREE.PlaneGeometry(1.44, 0.99);
  const bodyGeo = new THREE.BoxGeometry(2.0, 1.75, 4.6);
  const cabGeo = new THREE.BoxGeometry(1.95, 0.85, 1.1);
  const glassGeo = new THREE.BoxGeometry(0.06, 0.62, 3.4);
  const podGeo = new THREE.BoxGeometry(0.55, 0.35, 0.8);
  const lensGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.3, 12);
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14);
  const beaconGeo = new THREE.BoxGeometry(0.5, 0.16, 0.3);
  const plateGeo = new THREE.BoxGeometry(1.2, 0.4, 0.05);
  const flashGeo = new THREE.PlaneGeometry(1, 1);

  const SHARED = new Set([postGeo, boardGeo, faceGeo, bodyGeo, cabGeo, glassGeo,
    podGeo, lensGeo, wheelGeo, beaconGeo, plateGeo, flashGeo]);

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

  function placeAssembly(van, road, terrain, opts) {
    const g = new THREE.Group();
    const offworld = opts.location === 'offworld';
    const hwAt = (s) => { try { return road.widthAt(s); } catch { return 3.6; } };
    const side = van.side === -1 ? -1 : 1;

    // Advance board on the van's verge, facing approaching traffic.
    const signS = Math.max(0, van.sAt - 90);
    const sp = placeInfo(road, terrain, signS, side * (hwAt(signS) + 2.0));
    const sign = createSign(offworld);
    sign.position.set(sp.x, sp.y, sp.z);
    sign.rotation.y = sp.heading;
    g.add(sign);

    // The van: parked on its verge, nose toward approaching
    // traffic (local -Z is the nose), camera pod on the road side.
    const lat = side * (hwAt(van.sAt) + 2.7);
    const vp = placeInfo(road, terrain, van.sAt, lat);
    const vanGroup = new THREE.Group();
    vanGroup.position.set(vp.x, vp.y, vp.z);
    vanGroup.rotation.y = vp.heading + Math.PI; // nose back down the road at the driver
    const shell = offworld ? shellOffMat : shellMat;
    const body = new THREE.Mesh(bodyGeo, shell);
    body.position.set(0, 1.22, 0.35);
    body.castShadow = true; body.receiveShadow = true;
    vanGroup.add(body);
    const cab = new THREE.Mesh(cabGeo, shell);
    cab.position.set(0, 0.78, -2.25);
    cab.castShadow = true;
    vanGroup.add(cab);
    // Glazing band on the road side (the side the lane can see).
    const glass = new THREE.Mesh(glassGeo, glassMat);
    glass.position.set(-side * 1.02, 1.55, 0.2);
    vanGroup.add(glass);
    // Camera pod + lens, aimed across the lane.
    const pod = new THREE.Mesh(podGeo, glassMat);
    pod.position.set(-side * 1.15, 1.72, -0.9);
    pod.castShadow = true;
    vanGroup.add(pod);
    const lens = new THREE.Mesh(lensGeo, tyreMat);
    lens.rotation.z = Math.PI / 2;
    lens.position.set(-side * 1.5, 1.72, -0.9);
    vanGroup.add(lens);
    // Amber beacon and rear plate.
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(0, 2.18, 0.9);
    vanGroup.add(beacon);
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.set(0, 0.95, 2.68);
    vanGroup.add(plate);
    // Wheels.
    for (const [wx, wz] of [[-0.95, -1.7], [0.95, -1.7], [-0.95, 1.7], [0.95, 1.7]]) {
      const wheel = new THREE.Mesh(wheelGeo, tyreMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.34, wz);
      vanGroup.add(wheel);
    }
    // Flash quad at the lens (fired by triggerFlash).
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const flash = new THREE.Mesh(flashGeo, flashMat);
    flash.position.set(-side * 1.75, 1.72, -0.9);
    flash.rotation.y = -side * Math.PI / 2;
    flash.scale.setScalar(0.01);
    vanGroup.add(flash);
    g.add(vanGroup);

    const obstacles = [{ x: vp.x, z: vp.z, radius: 2.4, kind: 'speedcamera' }];
    return { group: g, van, obstacles, flashMat, flashMesh: flash, flashAt: -10 };
  }

  const placed = new Map(); // van id -> entry
  let obstacleCache = [];

  function drop(entry) {
    group.remove(entry.group);
    entry.group.traverse((o) => {
      if (o.isMesh && o.geometry && !SHARED.has(o.geometry)) o.geometry.dispose();
    });
    if (entry.flashMat) entry.flashMat.dispose();
  }

  function update(vans, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(vans) ? vans : [];
    const now = Number.isFinite(opts.time) ? opts.time : 0;
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [id, a] of [...placed]) { drop(a); placed.delete(id); }
      obstacleCache = [];
      return;
    }
    const wanted = new Set(list.map((v) => v && v.id));
    let changed = false;
    for (const [id, a] of [...placed]) {
      if (!wanted.has(id)) { drop(a); placed.delete(id); changed = true; }
    }
    for (const van of list) {
      if (!van || placed.has(van.id)) continue;
      const entry = placeAssembly(van, road, opts.terrain || null, opts);
      if (!entry) continue;
      group.add(entry.group);
      placed.set(van.id, entry);
      changed = true;
    }
    if (changed) {
      obstacleCache = [];
      for (const a of placed.values()) obstacleCache.push(...a.obstacles);
    }
    // Decay any lens flash (a third of a second, swelling as it dies).
    for (const entry of placed.values()) {
      const age = now - entry.flashAt;
      if (age >= 0 && age < 0.35) {
        const k = age / 0.35;
        entry.flashMat.opacity = 0.95 * (1 - k);
        entry.flashMesh.scale.setScalar(0.6 + 2.2 * k);
      } else if (entry.flashMat.opacity !== 0) {
        entry.flashMat.opacity = 0;
        entry.flashMesh.scale.setScalar(0.01);
      }
    }
  }

  // Burst the lens flash on the van with this id (speedCameras.js
  // tracker event). Unknown or unplaced vans are a quiet no-op.
  function triggerFlash(id, timeS) {
    const entry = placed.get(id);
    if (!entry) return;
    entry.flashAt = Number.isFinite(timeS) ? timeS : 0;
  }

  function dispose() {
    for (const a of placed.values()) drop(a);
    placed.clear();
    obstacleCache = [];
    for (const m of [steel, boardMat, faceMat, faceMatOff, shellMat, shellOffMat,
      glassMat, tyreMat, beaconMat, plateMat]) {
      if (m.map) m.map.dispose();
      m.dispose();
    }
    for (const geo of SHARED) geo.dispose();
    scene.remove(group);
  }

  return { group, update, triggerFlash, getObstacles: () => obstacleCache, dispose };
}
