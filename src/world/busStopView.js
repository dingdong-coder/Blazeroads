// Blazeroads — bus stop view (three.js): the roadside picture for the
// pure timetable stops in buses.js. Each stop gets a glass shelter
// (posts, roof, bench against the back panel) and a BUS sign pole on
// the driver's verge, centred exactly where the bus's timetable says
// it stops, so the dwell and the shelter line up. Assemblies are
// created as stops enter the streamed window and dropped (shared
// geometry/materials kept) as they leave it, so a long drive allocates
// nothing per frame. Assemblies face +Z local under rotation.y =
// roadHeading, like the other views, so the sign reads to traffic
// approaching from behind.
import * as THREE from 'three';

function signTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 320;
  const g = cv.getContext('2d');
  g.fillStyle = '#f5f2e8';
  g.fillRect(0, 0, 256, 320);
  g.strokeStyle = '#1f7a6d';
  g.lineWidth = 12;
  g.strokeRect(6, 6, 244, 308);
  g.fillStyle = '#1f7a6d';
  // Bus glyph: a tall slab with a window band and two wheels.
  g.fillRect(58, 66, 140, 130);
  g.fillStyle = '#f5f2e8';
  g.fillRect(72, 82, 112, 42);
  g.fillStyle = '#1f7a6d';
  g.beginPath(); g.arc(92, 202, 20, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(164, 202, 20, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#22262b';
  g.font = 'bold 54px sans-serif';
  g.textAlign = 'center';
  g.fillText('BUS', 128, 282);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBusStops(scene) {
  const group = new THREE.Group();
  group.name = 'bus-stops';
  group.frustumCulled = false;
  scene.add(group);

  const steel = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  const tealMat = new THREE.MeshStandardMaterial({ color: 0x1f7a6d, roughness: 0.5, metalness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x9fc4d4, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.45,
  });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.85 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0x9a958c, roughness: 0.95 });

  const postGeo = new THREE.BoxGeometry(0.09, 2.5, 0.09);
  const roofGeo = new THREE.BoxGeometry(1.7, 0.08, 5.2);
  const backGeo = new THREE.BoxGeometry(0.05, 1.5, 5.0);
  const benchGeo = new THREE.BoxGeometry(0.45, 0.08, 4.4);
  const benchLegGeo = new THREE.BoxGeometry(0.4, 0.45, 0.08);
  const padGeo = new THREE.BoxGeometry(2.6, 0.1, 10);
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.06, 3.2, 10);
  const boardGeo = new THREE.BoxGeometry(0.85, 1.05, 0.06);

  const faceTex = signTexture();
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.55 });

  function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  // Shelter centred on the stop arclength: pad first, shelter on its
  // outer half (back panel furthest from the road, bench facing it),
  // sign pole at the approach end.
  function createShelter() {
    const g = new THREE.Group();
    g.add(mesh(padGeo, padMat, 0.4, 0.05, 0));
    for (const z of [-2.3, 0, 2.3]) {
      g.add(mesh(postGeo, steel, -0.35, 1.25, z));   // road-side posts
      g.add(mesh(postGeo, steel, 0.95, 1.25, z));    // back posts
    }
    const roof = mesh(roofGeo, tealMat, 0.3, 2.55, 0);
    roof.rotation.z = -0.06;
    g.add(roof);
    g.add(mesh(backGeo, glassMat, 0.95, 1.55, 0));   // glass back panel
    g.add(mesh(benchGeo, benchMat, 0.62, 0.62, 0));  // bench seat, facing the road
    for (const z of [-1.8, 1.8]) g.add(mesh(benchLegGeo, steel, 0.62, 0.3, z));
    // Sign pole at the approach end, face toward +Z local (traffic
    // coming from behind reads it under rotation.y = roadHeading).
    const pole = mesh(poleGeo, steel, -0.5, 1.6, 3.4);
    const board = mesh(boardGeo, tealMat, -0.5, 2.75, 3.4);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.98), faceMat);
    face.position.set(-0.5, 2.75, 3.44);
    g.add(pole, board, face);
    return g;
  }

  const placed = new Map(); // stop id -> assembly group

  function placeAssembly(stop, road, terrain) {
    const g = new THREE.Group();
    const smp = road.sampleAt(stop.s);
    let hw = 3.6;
    try { hw = road.widthAt(stop.s); } catch { /* default */ }
    const lat = hw + 1.7;
    const x = smp.x + smp.rightX * lat;
    const z = smp.z + smp.rightZ * lat;
    let y = smp.y;
    if (terrain && typeof terrain.heightAt === 'function') {
      try { y = terrain.heightAt(x, z); } catch { /* road height */ }
    }
    const unit = createShelter();
    unit.position.set(x, y, z);
    unit.rotation.y = smp.heading;
    g.add(unit);
    return g;
  }

  function drop(assembly) {
    group.remove(assembly);
    assembly.traverse((o) => {
      if (o.isMesh && o.geometry && o.geometry.type === 'PlaneGeometry') o.geometry.dispose();
    });
  }

  function update(stops, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(stops) ? stops : [];
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [id, a] of placed) { drop(a); placed.delete(id); }
      return;
    }
    const wanted = new Set(list.map((st) => st.id));
    for (const [id, a] of [...placed]) {
      if (!wanted.has(id)) { drop(a); placed.delete(id); }
    }
    for (const stop of list) {
      if (!stop || placed.has(stop.id)) continue;
      let assembly = null;
      try { assembly = placeAssembly(stop, road, opts.terrain || null); } catch { assembly = null; }
      if (assembly) { group.add(assembly); placed.set(stop.id, assembly); }
    }
  }

  function dispose() {
    for (const a of placed.values()) drop(a);
    placed.clear();
    faceTex.dispose();
    faceMat.dispose();
    for (const m of [steel, tealMat, glassMat, benchMat, padMat]) m.dispose();
    for (const geo of [postGeo, roofGeo, backGeo, benchGeo, benchLegGeo, padGeo, poleGeo, boardGeo]) geo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
