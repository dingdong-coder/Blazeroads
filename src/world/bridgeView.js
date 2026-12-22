// Blazeroads — bridge view (three.js): the visible deck for the pure
// bridges in bridges.js. Stone parapets with a coping rail run the
// length of each span, a dark fascia beam carries the deck edge, and
// stone piers drop from the underside into the gorge the terrain
// carves below (terrain.js reads the same layout), with a river
// threading the floor and an amber advance board on the approach.
// Assemblies are created as bridges enter the streamed window and
// dropped (per-bridge geometry disposed, shared material kept) as
// they leave it, so a long drive allocates nothing per frame.
import * as THREE from 'three';
import { bridgeDepthAt } from './bridges.js';

const STATION_M = 10;

function boardTexture(lines, bg = '#20242a', fg = '#f5d76e') {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 160;
  const g = cv.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 160);
  g.strokeStyle = fg;
  g.lineWidth = 6;
  g.strokeRect(8, 8, 496, 144);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.font = 'bold 54px sans-serif';
  g.fillText(lines[0], 256, lines[1] ? 70 : 98);
  if (lines[1]) {
    g.font = 'bold 40px sans-serif';
    g.fillText(lines[1], 256, 128);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBridges(scene) {
  const group = new THREE.Group();
  group.name = 'bridges';
  group.frustumCulled = false;
  scene.add(group);

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8d8676, roughness: 0.95, metalness: 0 });
  const copingMat = new THREE.MeshStandardMaterial({ color: 0xa39a86, roughness: 0.9, metalness: 0 });
  const fasciaMat = new THREE.MeshStandardMaterial({ color: 0x67635a, roughness: 0.95, metalness: 0 });
  const pierMat = new THREE.MeshStandardMaterial({ color: 0x7d7668, roughness: 1, metalness: 0, flatShading: true });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  // Shared segment geometries: local +z runs along the road.
  const parapetGeo = new THREE.BoxGeometry(0.45, 1.05, STATION_M + 1.2);
  const copingGeo = new THREE.BoxGeometry(0.66, 0.16, STATION_M + 1.2);
  const fasciaGeo = new THREE.BoxGeometry(0.55, 1.15, STATION_M + 1.2);
  const postGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10);
  const boardBackGeo = new THREE.BoxGeometry(1.9, 1.2, 0.06);

  function mesh(geo, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  }

  function stationsFor(br) {
    const stations = [];
    for (let s = br.s0; s <= br.s1 + 0.5; s += STATION_M) stations.push(s);
    if (stations[stations.length - 1] < br.s1) stations.push(br.s1);
    return stations;
  }

  // Continuous parapet + coping + deck-edge fascia along both sides
  // of the span, one short segment per road station.
  function buildDeck(br, road, disposables) {
    const g = new THREE.Group();
    for (const s of stationsFor(br)) {
      const smp = road.sampleAt(s);
      const hw = road.widthAt(s) || 3.6;
      for (const side of [-1, 1]) {
        const latP = side * (hw + 0.24);
        const px = smp.x + smp.rightX * latP;
        const pz = smp.z + smp.rightZ * latP;
        const parapet = mesh(parapetGeo, stoneMat, px, smp.y + 0.52, pz);
        parapet.rotation.y = smp.heading;
        parapet.castShadow = true; parapet.receiveShadow = true;
        g.add(parapet);
        const coping = mesh(copingGeo, copingMat, px, smp.y + 1.12, pz);
        coping.rotation.y = smp.heading;
        coping.castShadow = true;
        g.add(coping);
        const latF = side * (hw - 0.05);
        const fascia = mesh(fasciaGeo, fasciaMat,
          smp.x + smp.rightX * latF, smp.y - 0.68, smp.z + smp.rightZ * latF);
        fascia.rotation.y = smp.heading;
        g.add(fascia);
      }
    }
    return g;
  }

  // Stone piers from just under the deck down into the gorge floor,
  // with a crossbeam under the fascia. Pier footing is buried a
  // little below the carved floor so no gap opens at the base.
  function buildPiers(br, road, seed, disposables) {
    const g = new THREE.Group();
    const fracs = br.lengthM > 135 ? [0.25, 0.5, 0.75] : [1 / 3, 2 / 3];
    for (const f of fracs) {
      const s = br.s0 + f * br.lengthM;
      const smp = road.sampleAt(s);
      const hw = road.widthAt(s) || 3.6;
      const depthNow = bridgeDepthAt(s, seed);
      const topY = smp.y - 0.5;
      const botY = smp.y - depthNow - 2.2;
      const height = Math.max(2, topY - botY);
      const pierGeo = new THREE.BoxGeometry(hw * 2 + 0.8, height, 2.4);
      disposables.push(pierGeo);
      const pier = mesh(pierGeo, pierMat, smp.x, (topY + botY) / 2, smp.z);
      pier.rotation.y = smp.heading;
      pier.castShadow = true; pier.receiveShadow = true;
      g.add(pier);
      const beamGeo = new THREE.BoxGeometry(hw * 2 + 1.6, 0.9, 3.2);
      disposables.push(beamGeo);
      const beam = mesh(beamGeo, pierMat, smp.x, topY - 0.2, smp.z);
      beam.rotation.y = smp.heading;
      beam.castShadow = true;
      g.add(beam);
    }
    return g;
  }

  // Abutment blocks where the deck lands: stone cheeks flanking the
  // road at both ends, half-buried in the approach embankment.
  function buildAbutments(br, road, disposables) {
    const g = new THREE.Group();
    for (const s of [br.s0, br.s1]) {
      const smp = road.sampleAt(s);
      const hw = road.widthAt(s) || 3.6;
      const blockGeo = new THREE.BoxGeometry(1.6, 2.6, 3.4);
      disposables.push(blockGeo);
      for (const side of [-1, 1]) {
        const lat = side * (hw + 1.1);
        const block = mesh(blockGeo, pierMat,
          smp.x + smp.rightX * lat, smp.y + 0.3, smp.z + smp.rightZ * lat);
        block.rotation.y = smp.heading;
        block.castShadow = true; block.receiveShadow = true;
        g.add(block);
      }
    }
    return g;
  }

  // The river threading the gorge floor, running across the road's
  // path at midspan. Frozen pale in winter, teal offworld.
  function buildRiver(br, road, opts, disposables) {
    const smp = road.sampleAt(br.sMid);
    const floorY = smp.y - br.depthM;
    const color = opts.season === 'winter' ? 0xdfe9ee
      : opts.location === 'offworld' ? 0x146b66 : 0x2f6f9a;
    const mat = new THREE.MeshStandardMaterial({
      color, roughness: opts.season === 'winter' ? 0.45 : 0.18,
      metalness: 0.1, transparent: true, opacity: 0.92,
    });
    disposables.push(mat);
    const geo = new THREE.PlaneGeometry(160, 11);
    geo.rotateX(-Math.PI / 2);
    disposables.push(geo);
    const river = new THREE.Mesh(geo, mat);
    river.position.set(smp.x, floorY + 0.8, smp.z);
    river.rotation.y = smp.heading;
    river.receiveShadow = true;
    return river;
  }

  // Advance warning board before the abutment, on the bridge's verge.
  function buildSign(br, road, disposables) {
    const sSign = Math.max(0, br.s0 - 90);
    const smp = road.sampleAt(sSign);
    const hw = road.widthAt(sSign) || 3.6;
    const lat = br.side * (hw + 2.4);
    const x = smp.x + smp.rightX * lat;
    const z = smp.z + smp.rightZ * lat;
    const g = new THREE.Group();
    g.add(
      mesh(postGeo, steelMat, -0.6, 1.3, 0),
      mesh(postGeo, steelMat, 0.6, 1.3, 0),
    );
    const back = mesh(boardBackGeo, steelMat, 0, 2.2, 0);
    back.castShadow = true;
    g.add(back);
    const tex = boardTexture(['BRIDGE', 'SLOW'], '#f2b32c', '#22262b');
    disposables.push(tex);
    const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0 });
    disposables.push(faceMat);
    const faceGeo = new THREE.PlaneGeometry(1.84, 1.14);
    disposables.push(faceGeo);
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.position.set(0, 2.2, 0.04);
    g.add(face);
    g.position.set(x, smp.y, z);
    g.rotation.y = smp.heading;
    return g;
  }

  function placeAssembly(br, road, seed, opts) {
    const disposables = [];
    const g = new THREE.Group();
    g.add(buildDeck(br, road, disposables));
    g.add(buildPiers(br, road, seed, disposables));
    g.add(buildAbutments(br, road, disposables));
    g.add(buildRiver(br, road, opts, disposables));
    g.add(buildSign(br, road, disposables));
    return { group: g, disposables };
  }

  function drop(entry) {
    group.remove(entry.group);
    for (const d of entry.disposables) d.dispose?.();
  }

  const placed = new Map(); // bridge id -> { group, disposables }

  function update(bridges, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(bridges) ? bridges : [];
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [id, entry] of [...placed]) { drop(entry); placed.delete(id); }
      return;
    }
    const seed = Number.isFinite(opts.seed) ? opts.seed >>> 0 : (road.seed ?? 0);
    const wanted = new Set(list.map((b) => b && b.id));
    for (const [id, entry] of [...placed]) {
      if (!wanted.has(id)) { drop(entry); placed.delete(id); }
    }
    for (const br of list) {
      if (!br || placed.has(br.id)) continue;
      try {
        const entry = placeAssembly(br, road, seed, opts);
        group.add(entry.group);
        placed.set(br.id, entry);
      } catch { /* a bridge that fails to build is garnish, not a crash */ }
    }
  }

  function dispose() {
    for (const entry of placed.values()) drop(entry);
    placed.clear();
    for (const m of [stoneMat, copingMat, fasciaMat, pierMat, steelMat]) m.dispose();
    for (const geo of [parapetGeo, copingGeo, fasciaGeo, postGeo, boardBackGeo]) geo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
