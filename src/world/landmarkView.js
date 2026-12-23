// Blazeroads — landmark view (three.js): the visible silhouettes for
// the pure landmarks in landmarks.js. Each assembly is created as its
// landmark enters the streamed window and dropped (per-landmark
// geometry disposed, shared materials kept) as it leaves, so a long
// drive allocates nothing per frame. Windmill sails turn with the
// `time` option. Every placed landmark reports a solid obstacle
// (getObstacles) so driving out to one meets stone, not a ghost.
import * as THREE from 'three';

export function createLandmarks(scene) {
  const group = new THREE.Group();
  group.name = 'landmarks';
  group.frustumCulled = false;
  scene.add(group);

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8d8474, roughness: 0.95, metalness: 0, flatShading: true });
  const darkStoneMat = new THREE.MeshStandardMaterial({ color: 0x6b6558, roughness: 1, metalness: 0, flatShading: true });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x4a4238, roughness: 0.9, metalness: 0, flatShading: true });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a5c3e, roughness: 0.9, metalness: 0 });
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  const windowMat = new THREE.MeshStandardMaterial({ color: 0xffc766, roughness: 0.4, metalness: 0, emissive: 0xcc8a2a, emissiveIntensity: 0.9 });
  const crystalMat = new THREE.MeshStandardMaterial({ color: 0x2fd4c4, roughness: 0.25, metalness: 0.1, emissive: 0x0d7a6e, emissiveIntensity: 0.85, flatShading: true });
  const crystalMat2 = new THREE.MeshStandardMaterial({ color: 0xb78ae0, roughness: 0.25, metalness: 0.1, emissive: 0x5b2a86, emissiveIntensity: 0.7, flatShading: true });
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.45, metalness: 0.7, emissive: 0x1c4a5e, emissiveIntensity: 0.5 });
  const sharedMats = [stoneMat, darkStoneMat, roofMat, woodMat, sailMat, windowMat, crystalMat, crystalMat2, ringMat];

  function mesh(geo, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  }

  // Flat stone plinth every landmark stands on, buried a little so no
  // gap opens where it meets un-streamed or sloping ground.
  function buildPlinth(h, disposables) {
    const r = Math.max(5, h * 0.32);
    const geo = new THREE.CylinderGeometry(r, r * 1.25, 2.4, 9);
    disposables.push(geo);
    return mesh(geo, darkStoneMat, 0, 0.4, 0);
  }

  function buildTower(h, disposables) {
    const g = new THREE.Group();
    const bodyH = h * 0.78;
    const bodyGeo = new THREE.CylinderGeometry(h * 0.11, h * 0.16, bodyH, 10);
    disposables.push(bodyGeo);
    g.add(mesh(bodyGeo, stoneMat, 0, bodyH / 2 + 1, 0));
    const roofGeo = new THREE.ConeGeometry(h * 0.17, h * 0.24, 10);
    disposables.push(roofGeo);
    g.add(mesh(roofGeo, roofMat, 0, bodyH + h * 0.12 + 1, 0));
    const winGeo = new THREE.BoxGeometry(h * 0.05, h * 0.08, 0.3);
    disposables.push(winGeo);
    const front = h * 0.13;
    g.add(mesh(winGeo, windowMat, 0, bodyH * 0.72 + 1, front));
    g.add(mesh(winGeo, windowMat, 0, bodyH * 0.45 + 1, front * 1.08));
    return { group: g, sails: null };
  }

  function buildWindmill(h, disposables) {
    const g = new THREE.Group();
    const bodyH = h * 0.72;
    const bodyGeo = new THREE.CylinderGeometry(h * 0.09, h * 0.17, bodyH, 10);
    disposables.push(bodyGeo);
    g.add(mesh(bodyGeo, stoneMat, 0, bodyH / 2 + 1, 0));
    const capGeo = new THREE.ConeGeometry(h * 0.14, h * 0.2, 10);
    disposables.push(capGeo);
    g.add(mesh(capGeo, roofMat, 0, bodyH + h * 0.1 + 1, 0));
    // Sails face the road (+z local after the group yaw): a hub with
    // four lattice blades turning about the facing axis.
    const sails = new THREE.Group();
    sails.position.set(0, bodyH * 0.88 + 1, h * 0.13);
    const bladeGeo = new THREE.BoxGeometry(h * 0.045, h * 0.42, 0.18);
    disposables.push(bladeGeo);
    const panelGeo = new THREE.BoxGeometry(h * 0.11, h * 0.34, 0.08);
    disposables.push(panelGeo);
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;
      arm.add(mesh(bladeGeo, woodMat, 0, h * 0.21, 0));
      arm.add(mesh(panelGeo, sailMat, h * 0.07, h * 0.3, -0.05));
      sails.add(arm);
    }
    const hubGeo = new THREE.SphereGeometry(h * 0.05, 10, 8);
    disposables.push(hubGeo);
    sails.add(mesh(hubGeo, woodMat));
    g.add(sails);
    return { group: g, sails };
  }

  function buildSpire(h, disposables) {
    const g = new THREE.Group();
    const naveGeo = new THREE.BoxGeometry(h * 0.34, h * 0.3, h * 0.55);
    disposables.push(naveGeo);
    g.add(mesh(naveGeo, stoneMat, 0, h * 0.15 + 1, -h * 0.1));
    const naveRoofGeo = new THREE.CylinderGeometry(0.01, h * 0.24, h * 0.34, 4, 1);
    disposables.push(naveRoofGeo);
    const naveRoof = mesh(naveRoofGeo, roofMat, 0, h * 0.47 + 1, -h * 0.1);
    naveRoof.rotation.y = Math.PI / 4;
    naveRoof.scale.set(1, 1, 1.7);
    g.add(naveRoof);
    const towerGeo = new THREE.BoxGeometry(h * 0.2, h * 0.52, h * 0.2);
    disposables.push(towerGeo);
    g.add(mesh(towerGeo, stoneMat, 0, h * 0.26 + 1, h * 0.22));
    const spireGeo = new THREE.ConeGeometry(h * 0.16, h * 0.42, 4);
    disposables.push(spireGeo);
    const spire = mesh(spireGeo, roofMat, 0, h * 0.73 + 1, h * 0.22);
    spire.rotation.y = Math.PI / 4;
    g.add(spire);
    const winGeo = new THREE.BoxGeometry(h * 0.06, h * 0.12, 0.3);
    disposables.push(winGeo);
    g.add(mesh(winGeo, windowMat, 0, h * 0.34 + 1, h * 0.33));
    return { group: g, sails: null };
  }

  function buildStones(h, disposables) {
    const g = new THREE.Group();
    const stoneGeo = new THREE.BoxGeometry(h * 0.28, h, h * 0.18);
    disposables.push(stoneGeo);
    const placements = [
      { x: -h * 0.55, tilt: 0.1 }, { x: 0, tilt: -0.06 }, { x: h * 0.55, tilt: 0.14 },
    ];
    for (const p of placements) {
      const s = mesh(stoneGeo, darkStoneMat, p.x, h / 2 + 0.8, 0);
      s.rotation.z = p.tilt;
      g.add(s);
    }
    const lintelGeo = new THREE.BoxGeometry(h * 1.5, h * 0.2, h * 0.2);
    disposables.push(lintelGeo);
    const lintel = mesh(lintelGeo, darkStoneMat, 0, h + 1.1, 0);
    lintel.rotation.z = 0.05;
    g.add(lintel);
    return { group: g, sails: null };
  }

  function buildObelisk(h, disposables) {
    const g = new THREE.Group();
    const shaftGeo = new THREE.CylinderGeometry(h * 0.07, h * 0.13, h * 0.88, 4);
    disposables.push(shaftGeo);
    const shaft = mesh(shaftGeo, darkStoneMat, 0, h * 0.44 + 1, 0);
    shaft.rotation.y = Math.PI / 4;
    g.add(shaft);
    const tipGeo = new THREE.OctahedronGeometry(h * 0.09);
    disposables.push(tipGeo);
    g.add(mesh(tipGeo, crystalMat, 0, h * 0.96 + 1, 0));
    const baseGeo = new THREE.BoxGeometry(h * 0.34, h * 0.12, h * 0.34);
    disposables.push(baseGeo);
    g.add(mesh(baseGeo, stoneMat, 0, h * 0.06 + 1, 0));
    return { group: g, sails: null };
  }

  function buildCrystal(h, disposables) {
    const g = new THREE.Group();
    const rockGeo = new THREE.DodecahedronGeometry(h * 0.24);
    disposables.push(rockGeo);
    const rock = mesh(rockGeo, darkStoneMat, 0, h * 0.1 + 0.6, 0);
    rock.scale.set(1.5, 0.55, 1.2);
    g.add(rock);
    const mainGeo = new THREE.OctahedronGeometry(h * 0.3);
    disposables.push(mainGeo);
    const main = mesh(mainGeo, crystalMat, 0, h * 0.52 + 1, 0);
    main.scale.set(0.55, 1.6, 0.55);
    main.rotation.z = 0.12;
    g.add(main);
    const sideGeo = new THREE.OctahedronGeometry(h * 0.18);
    disposables.push(sideGeo);
    const side = mesh(sideGeo, crystalMat2, h * 0.26, h * 0.34 + 1, h * 0.08);
    side.scale.set(0.5, 1.4, 0.5);
    side.rotation.z = -0.3;
    g.add(side);
    return { group: g, sails: null };
  }

  function buildRing(h, disposables) {
    const g = new THREE.Group();
    const legGeo = new THREE.BoxGeometry(h * 0.09, h * 0.42, h * 0.09);
    disposables.push(legGeo);
    g.add(mesh(legGeo, darkStoneMat, -h * 0.17, h * 0.21 + 1, 0));
    g.add(mesh(legGeo, darkStoneMat, h * 0.17, h * 0.21 + 1, 0));
    const ringGeo = new THREE.TorusGeometry(h * 0.27, h * 0.045, 10, 36);
    disposables.push(ringGeo);
    g.add(mesh(ringGeo, ringMat, 0, h * 0.62 + 1, 0));
    return { group: g, sails: null };
  }

  const BUILDERS = {
    tower: buildTower, windmill: buildWindmill, spire: buildSpire, stones: buildStones,
    obelisk: buildObelisk, crystal: buildCrystal, ring: buildRing,
  };

  function placeAssembly(lm, road, terrain, offworld) {
    const disposables = [];
    const smp = road.sampleAt(lm.sMid);
    const lat = lm.side * (lm.lateralM || 100);
    const x = smp.x + smp.rightX * lat;
    const z = smp.z + smp.rightZ * lat;
    let y = smp.y;
    try {
      const ty = terrain?.heightAt?.(x, z);
      if (Number.isFinite(ty)) y = ty;
    } catch { /* fall back to road height */ }
    const kind = offworld ? lm.offworldKind : lm.kind;
    const h = offworld ? (lm.offworldHeightM || lm.heightM || 18) : (lm.heightM || 18);
    const built = (BUILDERS[kind] || buildTower)(h, disposables);
    const root = new THREE.Group();
    root.add(buildPlinth(h, disposables));
    root.add(built.group);
    root.position.set(x, y - 1.2, z);
    // Face the road: local +z (sails, windows) toward the centreline.
    root.rotation.y = smp.heading - lm.side * (Math.PI / 2);
    const radius = kind === 'stones' ? h * 0.8 : Math.max(3.5, h * 0.22);
    return {
      group: root, disposables, sails: built.sails,
      obstacle: { x, z, radius, kind: 'landmark' },
    };
  }

  function drop(entry) {
    group.remove(entry.group);
    for (const d of entry.disposables) d.dispose?.();
  }

  const placed = new Map(); // `${id}:${kind}` -> entry
  let obstacleCache = [];

  function rebuildObstacles() {
    obstacleCache = [...placed.values()].map((e) => e.obstacle);
  }

  function update(list, opts = {}) {
    const road = opts.road || null;
    const arr = Array.isArray(list) ? list : [];
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [id, entry] of [...placed]) { drop(entry); placed.delete(id); }
      rebuildObstacles();
      return;
    }
    const offworld = opts.location === 'offworld';
    const wanted = new Set(arr.filter(Boolean).map(
      (lm) => `${lm.id}:${offworld ? lm.offworldKind : lm.kind}`,
    ));
    let changed = false;
    for (const [id, entry] of [...placed]) {
      if (!wanted.has(id)) { drop(entry); placed.delete(id); changed = true; }
    }
    for (const lm of arr) {
      if (!lm) continue;
      const key = `${lm.id}:${offworld ? lm.offworldKind : lm.kind}`;
      if (placed.has(key)) continue;
      try {
        const entry = placeAssembly(lm, road, opts.terrain || null, offworld);
        group.add(entry.group);
        placed.set(key, entry);
        changed = true;
      } catch { /* a landmark that fails to build is garnish, not a crash */ }
    }
    if (changed) rebuildObstacles();
    // Turn every standing windmill's sails; parked time never runs
    // backwards through this (performance.now is monotone).
    const t = Number.isFinite(opts.time) ? opts.time : 0;
    for (const entry of placed.values()) {
      if (entry.sails) entry.sails.rotation.z = t * 0.45;
    }
  }

  function dispose() {
    for (const entry of placed.values()) drop(entry);
    placed.clear();
    obstacleCache = [];
    for (const m of sharedMats) m.dispose();
    scene.remove(group);
  }

  return { group, update, dispose, getObstacles: () => obstacleCache };
}
