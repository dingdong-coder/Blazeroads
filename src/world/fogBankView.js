// Blazeroads — fog bank view (three.js): the visible murk for the pure
// banks in fogBanks.js. Each bank gets a run of soft translucent slices
// across the road (plus a low sheet lying over the tarmac) and an
// amber FOG board on its verge ahead of the murk. Slices are shared
// geometry with a per-bank material so a bank's opacity follows its
// thickness and today's suitability; assemblies are created as banks
// enter the streamed window and dropped (shared geometry/materials
// kept) as they leave it, so a long drive allocates nothing per frame.
// Slice opacity is deliberately gentle beside the scene-fog density
// main.js raises inside a bank (fogBanks.js): the slices give the murk
// a body you drive through, the fog closes the distance down.
import * as THREE from 'three';

const SLICE_SPACING_M = 16;
const SLICE_MAX = 12;
const SLICE_WIDTH_M = 36;
const SLICE_HEIGHT_M = 8;

function mistTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 128;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, 256, 128);
  // Soft horizontal band, densest low, feathered at every edge so the
  // slice never shows a hard rectangle against the sky or the road.
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.85)');
  grad.addColorStop(1, 'rgba(255,255,255,0.35)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 128);
  // Feather the left/right edges back out, and chew the top with a few
  // soft drifting blobs so the wall reads as weather, not wallpaper.
  g.globalCompositeOperation = 'destination-out';
  const side = g.createLinearGradient(0, 0, 256, 0);
  side.addColorStop(0, 'rgba(0,0,0,1)');
  side.addColorStop(0.22, 'rgba(0,0,0,0)');
  side.addColorStop(0.78, 'rgba(0,0,0,0)');
  side.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = side;
  g.fillRect(0, 0, 256, 128);
  let rngState = 987654321;
  const rand = () => {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 4294967296;
  };
  for (let i = 0; i < 26; i++) {
    const x = rand() * 256;
    const y = 18 + rand() * 60;
    const r = 12 + rand() * 30;
    const blob = g.createRadialGradient(x, y, 0, x, y, r);
    blob.addColorStop(0, 'rgba(0,0,0,0.5)');
    blob.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = blob;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function signTexture() {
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
  g.font = 'bold 52px sans-serif';
  g.fillText('FOG', 128, 72);
  g.font = 'bold 34px sans-serif';
  g.fillText('SLOW DOWN', 128, 126);
  // Three murk wisps under the words.
  g.fillRect(58, 146, 140, 7);
  g.fillRect(84, 160, 88, 6);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFogBanks(scene) {
  const group = new THREE.Group();
  group.name = 'fog-banks';
  group.frustumCulled = false;
  scene.add(group);

  const mistTex = mistTexture();
  const sliceGeo = new THREE.PlaneGeometry(SLICE_WIDTH_M, SLICE_HEIGHT_M);
  const sheetGeo = new THREE.PlaneGeometry(SLICE_WIDTH_M, SLICE_SPACING_M * 1.4);
  const steel = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 0.8, metalness: 0.05 });
  const faceMat = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.55, metalness: 0 });
  const postGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10);
  const boardGeo = new THREE.BoxGeometry(1.5, 1.05, 0.06);
  const faceGeo = new THREE.PlaneGeometry(1.44, 0.99);

  function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  }

  // Amber advance board on twin posts, face toward approaching
  // traffic (+Z local — the contracts heading convention).
  function createSign() {
    const g = new THREE.Group();
    g.add(mesh(postGeo, steel, -0.5, 1.3, 0), mesh(postGeo, steel, 0.5, 1.3, 0));
    const board = mesh(boardGeo, boardMat, 0, 2.1, 0);
    board.castShadow = true;
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.position.set(0, 2.1, 0.04);
    g.add(board, face);
    return g;
  }

  const placed = new Map(); // bank id -> { group, mats }

  function placeAssembly(bank, road, terrain, opacityScale) {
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

    // Per-bank materials: opacity follows how thick this bank sits and
    // how misty today's scene runs (main passes the suitability scale).
    const wallMat = new THREE.MeshBasicMaterial({
      map: mistTex, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, fog: false,
      opacity: (0.10 + 0.30 * bank.peak) * opacityScale,
      color: 0xe8edf2,
    });
    const sheetMat = new THREE.MeshBasicMaterial({
      map: mistTex, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, fog: false,
      opacity: (0.06 + 0.18 * bank.peak) * opacityScale,
      color: 0xe8edf2,
    });

    const count = Math.max(2, Math.min(SLICE_MAX, Math.floor(bank.lengthM / SLICE_SPACING_M)));
    for (let i = 0; i < count; i++) {
      const s = bank.s0 + (i + 0.5) * (bank.lengthM / count);
      let p;
      try { p = at(s, 0); } catch { continue; }
      const wall = new THREE.Mesh(sliceGeo, wallMat);
      wall.position.set(p.x, p.y + SLICE_HEIGHT_M / 2 - 0.6, p.z);
      wall.rotation.y = p.heading;
      wall.renderOrder = 20;
      const sheet = new THREE.Mesh(sheetGeo, sheetMat);
      // Narrow the sheet to the road corridor: a full-width flat sheet
      // floats visibly over falling verges, edges showing as straight
      // lines across the terrain (the feathered walls can stay wide).
      sheet.scale.x = Math.min(1, (p.hw * 2 + 6) / SLICE_WIDTH_M);
      sheet.position.set(p.x, p.y + 1.1, p.z);
      sheet.rotation.set(-Math.PI / 2, 0, -p.heading);
      sheet.renderOrder = 19;
      g.add(wall, sheet);
    }

    // Advance board before the murk, on the bank's seeded verge.
    try {
      const hw0 = (() => { try { return road.widthAt(bank.s0); } catch { return 3.6; } })();
      const sign = createSign();
      const p = at(Math.max(0, bank.s0 - 24), bank.side * (hw0 + 2.0));
      sign.position.set(p.x, p.y, p.z);
      sign.rotation.y = p.heading;
      g.add(sign);
    } catch { /* sign is garnish; the murk is the feature */ }

    return { group: g, mats: [wallMat, sheetMat] };
  }

  function drop(entry) {
    group.remove(entry.group);
    for (const m of entry.mats) m.dispose();
  }

  function update(banks, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(banks) ? banks : [];
    const opacityScale = Number.isFinite(opts.opacityScale)
      ? Math.max(0, Math.min(1.2, opts.opacityScale)) : 0;
    if (!road || typeof road.sampleAt !== 'function' || opacityScale <= 0.01) {
      for (const [id, entry] of [...placed]) { drop(entry); placed.delete(id); }
      return;
    }
    const wanted = new Set(list.map((b) => b && b.id));
    for (const [id, entry] of [...placed]) {
      if (!wanted.has(id)) { drop(entry); placed.delete(id); }
    }
    for (const bank of list) {
      if (!bank || placed.has(bank.id)) continue;
      const entry = placeAssembly(bank, road, opts.terrain || null, opacityScale);
      group.add(entry.group);
      placed.set(bank.id, entry);
    }
  }

  function dispose() {
    for (const entry of placed.values()) drop(entry);
    placed.clear();
    mistTex.dispose();
    faceMat.map?.dispose();
    faceMat.dispose();
    steel.dispose();
    boardMat.dispose();
    sliceGeo.dispose();
    sheetGeo.dispose();
    postGeo.dispose();
    boardGeo.dispose();
    faceGeo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
