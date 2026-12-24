// Blazeroads — drift view (three.js): the visible piles for the pure
// drifts in drifts.js — low feathered mounds banked across part of
// the tarmac (snow white, leaf-brown, or offworld tan by kind) with a
// small amber DRIFT board on the approach verge, so a driver can read
// where the pile lies and how high it stands before the wheels sink.
// Assemblies are created as drifts enter the streamed window and
// dropped (shared geometry/materials kept) as they leave it; a change
// of kind (season/location) rebuilds the placement in the new material.
import * as THREE from 'three';
import { createRNG } from './rng.js';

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
  g.font = 'bold 54px sans-serif';
  g.fillText('DRIFT', 128, 74);
  g.font = 'bold 30px sans-serif';
  g.fillText('SLOW', 128, 118);
  // A little banked mound under the words.
  g.beginPath();
  g.moveTo(48, 150);
  g.quadraticCurveTo(128, 112, 208, 150);
  g.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Per-kind pile material: snow is bright and soft, leaves are a dull
// rust-brown, offworld dust a pale mineral tan.
const KIND_STYLE = {
  snow: { color: 0xe8eef2, roughness: 0.95 },
  leaves: { color: 0x9a6428, roughness: 1 },
  dust: { color: 0xc7a26b, roughness: 1 },
};

export function createDrifts(scene) {
  const group = new THREE.Group();
  group.name = 'drifts';
  group.frustumCulled = false;
  scene.add(group);

  const steel = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 0.8, metalness: 0.05 });
  const faceMat = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.55, metalness: 0 });
  const pileMats = {};
  for (const [kind, style] of Object.entries(KIND_STYLE)) {
    pileMats[kind] = new THREE.MeshStandardMaterial({
      color: style.color, roughness: style.roughness, metalness: 0,
    });
  }
  const signPostGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10);
  const boardGeo = new THREE.BoxGeometry(1.5, 1.05, 0.06);
  const faceGeo = new THREE.PlaneGeometry(1.44, 0.99);
  // Unit mound: a sphere squashed by per-mesh scale into a feathered
  // bank. The bottom half sinks below the tarmac, so only the crest
  // of the pile ever shows.
  const moundGeo = new THREE.SphereGeometry(1, 14, 10);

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

  const placed = new Map(); // `${kind}:${id}` -> group

  function placeAssembly(drift, road, kind, suitability = 1) {
    const g = new THREE.Group();
    const mat = pileMats[kind] || pileMats.snow;
    const rng = createRNG(0).fork(`driftview:${drift.id}`);
    let hw = 3.6;
    try { hw = road.widthAt(drift.sMid); } catch { /* default */ }
    if (!Number.isFinite(hw) || hw <= 0.6) hw = 3.6;
    const latM = drift.latFrac * hw;
    const latHalfM = Math.max(0.7, drift.latHalfFrac * hw);
    // The piles stand as deep as they lie today: a bare-summer dusting
    // is a low feathering, a winter bank is the full crest.
    const suitK = Math.min(1, Math.max(0.15, Number.isFinite(suitability) ? suitability : 1));
    const heightM = Math.max(0.05, (drift.heightM || 0.2) * suitK);

    // The pile itself: three overlapping feathered mounds along the
    // drift's run, tallest at its heart, spilling a little past the
    // band on the lee side — banks, not blobs.
    const lumps = [
      { sOff: -0.3, latOff: 0.15, hK: 0.65 },
      { sOff: 0, latOff: 0, hK: 1 },
      { sOff: 0.3, latOff: -0.15, hK: 0.7 },
    ];
    for (const lump of lumps) {
      try {
        const s = drift.sMid + lump.sOff * drift.lengthM;
        const smp = road.sampleAt(s);
        const lat = latM + lump.latOff * latHalfM + (rng.next() - 0.5) * 0.3;
        const x = smp.x + smp.rightX * lat;
        const z = smp.z + smp.rightZ * lat;
        const mound = new THREE.Mesh(moundGeo, mat);
        mound.position.set(x, smp.y - heightM * lump.hK * 0.35, z);
        mound.rotation.y = smp.heading + (rng.next() - 0.5) * 0.25;
        mound.scale.set(
          latHalfM * (1.5 + rng.next() * 0.4),
          heightM * lump.hK * 1.6,
          drift.lengthM * 0.34,
        );
        mound.castShadow = true;
        mound.receiveShadow = true;
        g.add(mound);
      } catch { /* a mound is garnish; the physics is the feature */ }
    }

    // A scatter of small clumps feathering off the pile's edges, so
    // the tail of the drift reads as blown material, not a cut edge.
    for (let i = 0; i < 5; i++) {
      try {
        const s = drift.s0 + rng.next() * drift.lengthM;
        const smp = road.sampleAt(s);
        const lat = latM + (rng.next() * 2 - 1) * latHalfM * 1.5;
        const x = smp.x + smp.rightX * lat;
        const z = smp.z + smp.rightZ * lat;
        const clump = new THREE.Mesh(moundGeo, mat);
        clump.position.set(x, smp.y - 0.03, z);
        clump.rotation.y = smp.heading + (rng.next() - 0.5) * 0.6;
        const r = 0.25 + rng.next() * 0.5;
        clump.scale.set(r * 1.6, heightM * 0.5, r * (1.4 + rng.next()));
        clump.receiveShadow = true;
        g.add(clump);
      } catch { /* clumps are garnish */ }
    }

    // Advance board before the pile, on the right-hand verge.
    try {
      const signS = Math.max(0, drift.s0 - 26);
      const smp = road.sampleAt(signS);
      let hw0 = 3.6;
      try { hw0 = road.widthAt(signS); } catch { /* default */ }
      const lat = hw0 + 2.0;
      const sign = createSign();
      sign.position.set(smp.x + smp.rightX * lat, smp.y, smp.z + smp.rightZ * lat);
      sign.rotation.y = smp.heading;
      g.add(sign);
    } catch { /* sign is garnish; the pile is the feature */ }
    return g;
  }

  function drop(entry) { group.remove(entry); }

  function update(drifts, opts = {}) {
    const road = opts.road || null;
    const kind = KIND_STYLE[opts.kind] ? opts.kind : 'snow';
    const suitK = Number.isFinite(opts.suitability) ? opts.suitability : 1;
    const suitBucket = Math.round(Math.min(1, Math.max(0, suitK)) * 5);
    const list = Array.isArray(drifts) ? drifts : [];
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [key, entry] of [...placed]) { drop(entry); placed.delete(key); }
      return;
    }
    const wanted = new Set(list.map((d) => d && `${kind}:${d.id}:${suitBucket}`));
    for (const [key, entry] of [...placed]) {
      if (!wanted.has(key)) { drop(entry); placed.delete(key); }
    }
    for (const drift of list) {
      if (!drift) continue;
      const key = `${kind}:${drift.id}:${suitBucket}`;
      if (placed.has(key)) continue;
      const entry = placeAssembly(drift, road, kind, suitK);
      group.add(entry);
      placed.set(key, entry);
    }
  }

  function dispose() {
    for (const entry of placed.values()) drop(entry);
    placed.clear();
    faceMat.map?.dispose();
    faceMat.dispose();
    steel.dispose(); boardMat.dispose();
    for (const mat of Object.values(pileMats)) mat.dispose();
    signPostGeo.dispose(); boardGeo.dispose(); faceGeo.dispose();
    moundGeo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
