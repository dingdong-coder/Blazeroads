// Blazeroads — cattle grid view (three.js): the visible steel pit for
// the pure cattle grids in cattleGrids.js — parallel bars set flush
// across the full road width in a framed bed, gate posts at both
// ends, and a small advance board on the approach verge, so a driver
// can read the bars ahead and settle to the signed pace before the
// wheels find them. Assemblies are created as grids enter the
// streamed window and dropped (shared geometry/materials kept) as
// they leave it.
import * as THREE from 'three';

function signTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 176;
  const g = cv.getContext('2d');
  g.fillStyle = '#744210';
  g.fillRect(0, 0, 256, 176);
  g.strokeStyle = '#fff7ed';
  g.lineWidth = 10;
  g.strokeRect(5, 5, 246, 166);
  g.fillStyle = '#fff7ed';
  g.textAlign = 'center';
  g.font = 'bold 40px sans-serif';
  g.fillText('CATTLE', 128, 66);
  g.fillText('GRID', 128, 110);
  g.font = 'bold 26px sans-serif';
  g.fillText('SLOW', 128, 148);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCattleGrids(scene) {
  const group = new THREE.Group();
  group.name = 'cattle-grids';
  group.frustumCulled = false;
  scene.add(group);

  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.42, metalness: 0.8 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x4b5157, roughness: 0.6, metalness: 0.7 });
  const bedMat = new THREE.MeshStandardMaterial({ color: 0x2e3236, roughness: 0.95, metalness: 0.1 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9, metalness: 0 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 0.8, metalness: 0.05 });
  const faceMat = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.55, metalness: 0 });

  const barGeo = new THREE.BoxGeometry(1, 0.07, 0.16);       // scaled to span the road
  const railGeo = new THREE.BoxGeometry(0.18, 0.1, 1);       // scaled along the run
  const bedGeo = new THREE.BoxGeometry(1, 0.03, 1);          // scaled to the pit
  const postGeo = new THREE.BoxGeometry(0.16, 1.15, 0.16);
  const signPostGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10);
  const boardGeo = new THREE.BoxGeometry(1.5, 1.05, 0.06);
  const faceGeo = new THREE.PlaneGeometry(1.44, 0.99);

  function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  }

  // Brown advance board on twin posts, face toward approaching traffic.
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

  function placeAssembly(grid, road) {
    const g = new THREE.Group();
    let hw = 3.6;
    try { hw = road.widthAt(grid.sMid); } catch { /* default */ }
    if (!Number.isFinite(hw) || hw <= 0.6) hw = 3.6;
    const span = hw * 2 + 0.3;

    // Dark pit bed flush with the tarmac, then the bars on top of it:
    // a bar every barSpacingM along the run, each spanning the road.
    try {
      const smp = road.sampleAt(grid.sMid);
      const bed = new THREE.Mesh(bedGeo, bedMat);
      bed.position.set(smp.x, smp.y + 0.015, smp.z);
      bed.rotation.y = smp.heading;
      bed.scale.set(span, 1, grid.lengthM + 0.5);
      bed.receiveShadow = true;
      g.add(bed);
    } catch { /* the pit is garnish; the bars are the feature */ }

    const barCount = Math.max(1, Math.round(grid.barCount || 8));
    for (let i = 0; i < barCount; i++) {
      try {
        const s = grid.s0 + (i + 0.5) * (grid.lengthM / barCount);
        const smp = road.sampleAt(s);
        const bar = new THREE.Mesh(barGeo, steel);
        bar.position.set(smp.x, smp.y + 0.055, smp.z);
        bar.rotation.y = smp.heading;
        bar.scale.set(span, 1, 1);
        bar.castShadow = true;
        bar.receiveShadow = true;
        g.add(bar);
      } catch { /* a bar rolling is garnish; the grid is the feature */ }
    }

    // Side rails framing the pit at both verges.
    for (const side of [-1, 1]) {
      try {
        const smp = road.sampleAt(grid.sMid);
        const lat = side * (hw + 0.12);
        const rail = new THREE.Mesh(railGeo, darkSteel);
        rail.position.set(
          smp.x + smp.rightX * lat, smp.y + 0.05, smp.z + smp.rightZ * lat,
        );
        rail.rotation.y = smp.heading;
        rail.scale.set(1, 1, grid.lengthM + 0.6);
        rail.castShadow = true;
        rail.receiveShadow = true;
        g.add(rail);
      } catch { /* rails are garnish */ }
    }

    // Stout gate posts at all four corners of the crossing.
    for (const sOff of [-0.6, grid.lengthM + 0.6]) {
      for (const side of [-1, 1]) {
        try {
          const smp = road.sampleAt(grid.s0 + sOff);
          const lat = side * (hw + 0.55);
          const post = new THREE.Mesh(postGeo, postMat);
          post.position.set(
            smp.x + smp.rightX * lat, smp.y + 0.55, smp.z + smp.rightZ * lat,
          );
          post.rotation.y = smp.heading;
          post.castShadow = true;
          post.receiveShadow = true;
          g.add(post);
        } catch { /* posts are garnish */ }
      }
    }

    // Advance board before the grid, on the right-hand verge.
    try {
      const signS = Math.max(0, grid.s0 - 26);
      const smp = road.sampleAt(signS);
      let hw0 = 3.6;
      try { hw0 = road.widthAt(signS); } catch { /* default */ }
      const lat = hw0 + 2.0;
      const sign = createSign();
      sign.position.set(smp.x + smp.rightX * lat, smp.y, smp.z + smp.rightZ * lat);
      sign.rotation.y = smp.heading;
      g.add(sign);
    } catch { /* sign is garnish; the bars are the feature */ }
    return g;
  }

  function drop(entry) { group.remove(entry); }

  function update(grids, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(grids) ? grids : [];
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [key, entry] of [...placed]) { drop(entry); placed.delete(key); }
      return;
    }
    const wanted = new Set(list.map((gr) => gr && gr.id));
    for (const [key, entry] of [...placed]) {
      if (!wanted.has(key)) { drop(entry); placed.delete(key); }
    }
    for (const grid of list) {
      if (!grid || placed.has(grid.id)) continue;
      const entry = placeAssembly(grid, road);
      group.add(entry);
      placed.set(grid.id, entry);
    }
  }

  function dispose() {
    for (const entry of placed.values()) drop(entry);
    placed.clear();
    faceMat.map?.dispose();
    faceMat.dispose();
    steel.dispose(); darkSteel.dispose(); bedMat.dispose(); postMat.dispose();
    boardMat.dispose();
    barGeo.dispose(); railGeo.dispose(); bedGeo.dispose(); postGeo.dispose();
    signPostGeo.dispose(); boardGeo.dispose(); faceGeo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
