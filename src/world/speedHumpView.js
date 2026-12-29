// Blazeroads — speed hump view (three.js): the visible raised ridge
// for the pure speed humps in speedHumps.js — a striped, segmented
// ramp across the full road width in each village, with a small
// advance board on the approach verge, so a driver can read the
// stripes ahead and settle to the hump's pace before the wheels
// climb. Assemblies are created as humps enter the streamed window
// and dropped (shared geometry/materials kept) as they leave it.
import * as THREE from 'three';

function signTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 176;
  const g = cv.getContext('2d');
  g.fillStyle = '#b45309';
  g.fillRect(0, 0, 256, 176);
  g.strokeStyle = '#fff7ed';
  g.lineWidth = 10;
  g.strokeRect(5, 5, 246, 166);
  g.fillStyle = '#fff7ed';
  g.textAlign = 'center';
  g.font = 'bold 40px sans-serif';
  g.fillText('SPEED', 128, 66);
  g.fillText('HUMP', 128, 110);
  g.font = 'bold 26px sans-serif';
  g.fillText('SLOW', 128, 148);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Raised-cosine profile the pure module uses, so the visible ridge
// is exactly the rise the physics lifts the car by.
function profileAt(u) {
  return Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 2;
}

export function createSpeedHumps(scene) {
  const group = new THREE.Group();
  group.name = 'speed-humps';
  group.frustumCulled = false;
  scene.add(group);

  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.75, metalness: 0 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.85, metalness: 0.05 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.42, metalness: 0.8 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 0.8, metalness: 0.05 });
  const faceMat = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.55, metalness: 0 });

  const sliceGeo = new THREE.BoxGeometry(1, 1, 1); // scaled per slice below
  const signPostGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10);
  const boardGeo = new THREE.BoxGeometry(1.5, 1.05, 0.06);
  const faceGeo = new THREE.PlaneGeometry(1.44, 0.99);

  function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  }

  // Amber advance board on twin posts, face toward approaching traffic.
  function createSign() {
    const g = new THREE.Group();
    g.add(mesh(signPostGeo, steel, -0.5, 1.3, 0), mesh(signPostGeo, steel, 0.5, 1.3, 0));
    const board = mesh(boardGeo, boardMat, 0, 2.1, 0);
    board.castShadow = true;
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.position.set(0, 2.1, 0.04);
    g.add(board, face);
    return g;
  }

  const placed = new Map(); // id -> group
  const SLICES = 9;

  function placeAssembly(hump, road) {
    const g = new THREE.Group();
    let hw = 3.6;
    try { hw = road.widthAt(hump.sMid); } catch { /* default */ }
    if (!Number.isFinite(hw) || hw <= 0.6) hw = 3.6;
    const span = hw * 2 + 0.1;
    const heightM = Number.isFinite(hump.heightM) ? hump.heightM : 0.075;

    // Stepped slices following the road's curve: each slice's top
    // sits on the raised-cosine profile, striped yellow/dark along
    // the run so the ridge reads from a distance.
    for (let i = 0; i < SLICES; i++) {
      try {
        const u = (i + 0.5) / SLICES;
        const s = hump.s0 + u * hump.lengthM;
        const smp = road.sampleAt(s);
        const h = Math.max(0.015, profileAt(u) * heightM);
        const slice = new THREE.Mesh(sliceGeo, i % 2 === 0 ? yellowMat : darkMat);
        slice.position.set(smp.x, smp.y + h / 2, smp.z);
        slice.rotation.y = smp.heading;
        slice.scale.set(span, h, hump.lengthM / SLICES + 0.02);
        slice.castShadow = true;
        slice.receiveShadow = true;
        g.add(slice);
      } catch { /* a slice rolling is garnish; the hump is the feature */ }
    }

    // Advance board before the hump, on the right-hand verge.
    try {
      const signS = Math.max(0, hump.s0 - 16);
      const smp = road.sampleAt(signS);
      let hw0 = 3.6;
      try { hw0 = road.widthAt(signS); } catch { /* default */ }
      const lat = hw0 + 1.8;
      const sign = createSign();
      sign.position.set(smp.x + smp.rightX * lat, smp.y, smp.z + smp.rightZ * lat);
      sign.rotation.y = smp.heading;
      g.add(sign);
    } catch { /* sign is garnish; the hump is the feature */ }
    return g;
  }

  function drop(entry) { group.remove(entry); }

  function update(humps, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(humps) ? humps : [];
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [key, entry] of [...placed]) { drop(entry); placed.delete(key); }
      return;
    }
    const wanted = new Set(list.map((h) => h && h.id));
    for (const [key, entry] of [...placed]) {
      if (!wanted.has(key)) { drop(entry); placed.delete(key); }
    }
    for (const hump of list) {
      if (!hump || placed.has(hump.id)) continue;
      const entry = placeAssembly(hump, road);
      group.add(entry);
      placed.set(hump.id, entry);
    }
  }

  function dispose() {
    for (const entry of placed.values()) drop(entry);
    placed.clear();
    faceMat.map?.dispose();
    faceMat.dispose();
    yellowMat.dispose(); darkMat.dispose(); steel.dispose(); boardMat.dispose();
    sliceGeo.dispose(); signPostGeo.dispose(); boardGeo.dispose(); faceGeo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
