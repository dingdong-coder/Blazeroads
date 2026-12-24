// Blazeroads — ford view (three.js): the roadside furniture for the
// pure fords in fords.js — an advance FORD board on the approach verge
// and striped depth-gauge posts standing in the water at both entry
// corners, so a driver can read how deep the crossing runs before the
// wheels get wet. The open water itself is a ribbon in roadMesh.js
// (like the gravel surface), laid out from the same fordLayout. Assemblies
// are created as fords enter the streamed window and dropped (shared
// geometry/materials kept) as they leave it.
import * as THREE from 'three';

function signTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 176;
  const g = cv.getContext('2d');
  g.fillStyle = '#1d5f8a';
  g.fillRect(0, 0, 256, 176);
  g.strokeStyle = '#f2f5f7';
  g.lineWidth = 10;
  g.strokeRect(5, 5, 246, 166);
  g.fillStyle = '#f2f5f7';
  g.textAlign = 'center';
  g.font = 'bold 58px sans-serif';
  g.fillText('FORD', 128, 76);
  g.font = 'bold 30px sans-serif';
  g.fillText('SLOW', 128, 120);
  // Wavy water line under the words.
  g.strokeStyle = '#f2f5f7';
  g.lineWidth = 6;
  g.beginPath();
  for (let x = 48; x <= 208; x += 8) {
    const y = 142 + Math.sin((x - 48) / 16) * 5;
    if (x === 48) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFords(scene) {
  const group = new THREE.Group();
  group.name = 'fords';
  group.frustumCulled = false;
  scene.add(group);

  const steel = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 0.8, metalness: 0.05 });
  const faceMat = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.55, metalness: 0 });
  const postWhite = new THREE.MeshStandardMaterial({ color: 0xf0eee6, roughness: 0.6, metalness: 0 });
  const postBand = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.6, metalness: 0 });
  const signPostGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10);
  const boardGeo = new THREE.BoxGeometry(1.5, 1.05, 0.06);
  const faceGeo = new THREE.PlaneGeometry(1.44, 0.99);
  const gaugeGeo = new THREE.BoxGeometry(0.22, 1.5, 0.22);
  const bandGeo = new THREE.BoxGeometry(0.26, 0.18, 0.26);

  function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  }

  // Blue advance board on twin posts, face toward approaching traffic.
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

  // Striped depth gauge: a white post with dark bands every 0.3 m,
  // standing at the water's edge so the depth reads at a glance.
  function createGauge() {
    const g = new THREE.Group();
    const post = mesh(gaugeGeo, postWhite, 0, 0.75, 0);
    post.castShadow = true;
    g.add(post);
    for (let i = 0; i < 4; i++) g.add(mesh(bandGeo, postBand, 0, 0.32 + i * 0.3, 0));
    return g;
  }

  const placed = new Map(); // ford id -> group

  function placeAssembly(ford, road, terrain) {
    const g = new THREE.Group();
    const at = (s, lat) => {
      const smp = road.sampleAt(s);
      const x = smp.x + smp.rightX * lat;
      const z = smp.z + smp.rightZ * lat;
      let y = smp.y;
      let hw = 3.6;
      try { hw = road.widthAt(s); } catch { /* default */ }
      if (Math.abs(lat) > hw + 0.4 && terrain && typeof terrain.heightAt === 'function') {
        try { y = terrain.heightAt(x, z); } catch { /* road height */ }
      }
      return { x, y, z, heading: smp.heading, hw };
    };

    // Advance board before the water, on the right-hand verge.
    try {
      const hw0 = (() => { try { return road.widthAt(Math.max(0, ford.s0 - 24)); } catch { return 3.6; } })();
      const sign = createSign();
      const p = at(Math.max(0, ford.s0 - 24), hw0 + 2.0);
      sign.position.set(p.x, p.y, p.z);
      sign.rotation.y = p.heading;
      g.add(sign);
    } catch { /* sign is garnish; the water is the feature */ }

    // Depth gauges at both entry corners, standing in the shallows.
    for (const lr of [-1, 1]) {
      try {
        const hw = (() => { try { return road.widthAt(ford.s0); } catch { return 3.6; } })();
        const gauge = createGauge();
        const p = at(ford.s0 + 1, lr * (hw + 0.3));
        gauge.position.set(p.x, p.y - 0.15, p.z);
        gauge.rotation.y = p.heading;
        g.add(gauge);
      } catch { /* gauge is garnish */ }
    }
    return g;
  }

  function drop(entry) { group.remove(entry); }

  function update(fords, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(fords) ? fords : [];
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [id, entry] of [...placed]) { drop(entry); placed.delete(id); }
      return;
    }
    const wanted = new Set(list.map((f) => f && f.id));
    for (const [id, entry] of [...placed]) {
      if (!wanted.has(id)) { drop(entry); placed.delete(id); }
    }
    for (const ford of list) {
      if (!ford || placed.has(ford.id)) continue;
      const entry = placeAssembly(ford, road, opts.terrain || null);
      group.add(entry);
      placed.set(ford.id, entry);
    }
  }

  function dispose() {
    for (const entry of placed.values()) drop(entry);
    placed.clear();
    faceMat.map?.dispose();
    faceMat.dispose();
    steel.dispose(); boardMat.dispose(); postWhite.dispose(); postBand.dispose();
    signPostGeo.dispose(); boardGeo.dispose(); faceGeo.dispose();
    gaugeGeo.dispose(); bandGeo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
