// Blazeroads — hailstorm view (three.js): the visible storm for the
// pure cells in hailstorms.js. Two layers, both cheap: a run of
// settled stones strewn across the tarmac inside each cell (one
// instanced mesh per cell, plus its advance HAIL board), and — while
// the car itself is inside the cell — a Points cloud of stones
// falling fast around it, wrapping top-to-bottom so the storm reads
// as weather the car is inside rather than a decal it sits on.
// Assemblies are created as cells enter the streamed window and
// dropped (shared geometry/materials kept) as they leave it, so a
// long drive allocates nothing per frame.
import * as THREE from 'three';

const STONE_COUNT = 650;          // falling points around the car
const FALL_HALF_X = 48;
const FALL_HEIGHT = 24;
const FALL_HALF_Z = 48;
const SPECKS_PER_M = 0.55;        // settled stones per metre of cell
const SPECKS_MIN = 90;
const SPECKS_MAX = 230;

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
  g.font = 'bold 54px sans-serif';
  g.fillText('HAIL', 128, 74);
  g.font = 'bold 34px sans-serif';
  g.fillText('SLOW DOWN', 128, 124);
  // A scatter of white stones under the words.
  g.fillStyle = '#ffffff';
  const dots = [[70, 146], [104, 156], [138, 144], [168, 156], [192, 146]];
  for (const [x, y] of dots) {
    g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function mulberry32(a) {
  let t = a >>> 0;
  return () => {
    t = (t + 0x6D2B79F5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function createHailstorms(scene) {
  const group = new THREE.Group();
  group.name = 'hailstorms';
  group.frustumCulled = false;
  scene.add(group);

  const steel = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 0.8, metalness: 0.05 });
  const faceMat = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.55, metalness: 0 });
  const postGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10);
  const boardGeo = new THREE.BoxGeometry(1.5, 1.05, 0.06);
  const faceGeo = new THREE.PlaneGeometry(1.44, 0.99);
  // One settled stone: a flattened pebble, instanced hundreds of times.
  const speckGeo = new THREE.SphereGeometry(0.055, 6, 4);
  speckGeo.scale(1, 0.45, 1);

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

  // Falling stones around the car: relative offsets recycled in a box
  // centred on the car, so there is no per-stone world bookkeeping.
  const fallRng = mulberry32(0x9e3779b9);
  const fallRel = new Float32Array(STONE_COUNT * 3);
  const fallPos = new Float32Array(STONE_COUNT * 3);
  const fallSpeed = new Float32Array(STONE_COUNT);
  for (let i = 0; i < STONE_COUNT; i++) {
    fallRel[i * 3] = (fallRng() - 0.5) * FALL_HALF_X * 2;
    fallRel[i * 3 + 1] = fallRng() * FALL_HEIGHT;
    fallRel[i * 3 + 2] = (fallRng() - 0.5) * FALL_HALF_Z * 2;
    fallSpeed[i] = 24 + fallRng() * 9; // stones fall faster than rain
  }
  fallPos.set(fallRel);
  const fallGeo = new THREE.BufferGeometry();
  const fallAttr = new THREE.BufferAttribute(fallPos, 3);
  fallAttr.setUsage(THREE.DynamicDrawUsage);
  fallGeo.setAttribute('position', fallAttr);
  const fallMat = new THREE.PointsMaterial({
    color: 0xf4f8ff, size: 0.24, sizeAttenuation: true,
    transparent: true, opacity: 0, depthWrite: false,
  });
  const falling = new THREE.Points(fallGeo, fallMat);
  falling.name = 'hailfall';
  falling.frustumCulled = false;
  falling.visible = false;
  group.add(falling);

  function wrap(v, half) {
    let r = v;
    while (r > half) r -= half * 2;
    while (r < -half) r += half * 2;
    return r;
  }

  function updateFall(dt, focus, strength) {
    const on = strength > 0.02 && focus
      && Number.isFinite(focus.x) && Number.isFinite(focus.y) && Number.isFinite(focus.z);
    falling.visible = on;
    if (!on) return;
    fallMat.opacity = 0.3 + 0.6 * Math.min(1, strength);
    const step = Math.max(0, Math.min(dt || 0, 0.1));
    for (let i = 0; i < STONE_COUNT; i++) {
      const idx = i * 3;
      let y = fallRel[idx + 1] - fallSpeed[i] * step;
      if (y < 0) y += FALL_HEIGHT;
      let x = fallRel[idx] - 3.5 * step; // a little wind under the cell
      x = wrap(x, FALL_HALF_X);
      fallRel[idx] = x;
      fallRel[idx + 1] = y;
      fallPos[idx] = focus.x + x;
      // Stones bounce once off the tarmac line before recycling: the
      // lowest sliver of the box folds back up briefly.
      fallPos[idx + 1] = focus.y + (y > FALL_HEIGHT - 0.7 ? FALL_HEIGHT - y : y);
      fallPos[idx + 2] = focus.z + fallRel[idx + 2];
    }
    fallAttr.needsUpdate = true;
  }

  const placed = new Map(); // cell id -> { group, mats }

  function placeAssembly(cell, road, opacityScale) {
    const g = new THREE.Group();
    const at = (s, lat) => {
      const smp = road.sampleAt(s);
      return {
        x: smp.x + smp.rightX * lat,
        y: smp.y,
        z: smp.z + smp.rightZ * lat,
        heading: smp.heading,
      };
    };

    // Settled stones strewn across the full width of the cell: the
    // picture of the grip the pure logic is cutting under the tyres.
    const count = Math.max(SPECKS_MIN,
      Math.min(SPECKS_MAX, Math.floor(cell.lengthM * SPECKS_PER_M)));
    const speckMat = new THREE.MeshStandardMaterial({
      color: 0xeef4fb, roughness: 0.35, metalness: 0.05,
      transparent: true,
      opacity: (0.35 + 0.55 * cell.peak) * opacityScale,
    });
    const specks = new THREE.InstancedMesh(speckGeo, speckMat, count);
    specks.frustumCulled = false;
    const rng = mulberry32(0x51ab3 ^ (cell.bucket * 2654435761 >>> 0));
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    let placedCount = 0;
    for (let i = 0; i < count; i++) {
      const s = cell.s0 + ((i + rng() * 0.7) / count) * cell.lengthM;
      let hw = 3.6;
      try { hw = road.widthAt(s); } catch { /* default */ }
      const lat = (rng() - 0.5) * 2 * hw * 0.96;
      let p;
      try { p = at(s, lat); } catch { continue; }
      const size = 0.7 + rng() * 0.9;
      e.set(0, rng() * Math.PI * 2, 0);
      q.setFromEuler(e);
      pos.set(p.x, p.y + 0.03, p.z);
      scl.set(size, size, size);
      m4.compose(pos, q, scl);
      specks.setMatrixAt(placedCount++, m4);
    }
    specks.count = placedCount;
    specks.instanceMatrix.needsUpdate = true;
    g.add(specks);

    // Advance board before the cell, on the cell's seeded verge.
    try {
      let hw0 = 3.6;
      try { hw0 = road.widthAt(cell.s0); } catch { /* default */ }
      const sign = createSign();
      const p = at(Math.max(0, cell.s0 - 24), cell.side * (hw0 + 2.0));
      sign.position.set(p.x, p.y, p.z);
      sign.rotation.y = p.heading;
      g.add(sign);
    } catch { /* sign is garnish; the stones are the feature */ }

    return { group: g, mats: [speckMat] };
  }

  function drop(entry) {
    group.remove(entry.group);
    for (const m of entry.mats) m.dispose();
  }

  function update(cells, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(cells) ? cells : [];
    const opacityScale = Number.isFinite(opts.opacityScale)
      ? Math.max(0, Math.min(1.2, opts.opacityScale)) : 0;
    const strength = Number.isFinite(opts.strength)
      ? Math.max(0, Math.min(1, opts.strength)) : 0;
    // The falling cloud runs even if the streamed assemblies are off
    // (suitability can dip under the placement threshold mid-cell).
    updateFall(opts.dt || 0, opts.focus || null, strength);
    if (!road || typeof road.sampleAt !== 'function' || opacityScale <= 0.01) {
      for (const [id, entry] of [...placed]) { drop(entry); placed.delete(id); }
      return;
    }
    const wanted = new Set(list.map((c) => c && c.id));
    for (const [id, entry] of [...placed]) {
      if (!wanted.has(id)) { drop(entry); placed.delete(id); }
    }
    for (const cell of list) {
      if (!cell || placed.has(cell.id)) continue;
      const entry = placeAssembly(cell, road, opacityScale);
      group.add(entry.group);
      placed.set(cell.id, entry);
    }
  }

  function dispose() {
    for (const entry of placed.values()) drop(entry);
    placed.clear();
    faceMat.map?.dispose();
    faceMat.dispose();
    steel.dispose();
    boardMat.dispose();
    fallMat.dispose();
    fallGeo.dispose();
    speckGeo.dispose();
    postGeo.dispose();
    boardGeo.dispose();
    faceGeo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
