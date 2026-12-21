// Blazeroads — scenic viewpoint view (three.js): the roadside picture
// for the pure pull-outs in viewpoints.js. Each viewpoint gets a
// gravel pad stepped along the road's curve, a brown bordered sign
// naming the place ahead of the pad, and on the pad's outer edge a
// bench, a picnic table and a coin telescope aimed out over the
// verge — the furniture of someone being invited to stop. Assemblies
// are created as viewpoints enter the streamed window and dropped
// (shared geometry/materials kept, per-name sign faces cached) as
// they leave it, so a long drive allocates nothing per frame.
import * as THREE from 'three';

const PAD_SEGMENTS = 6;

function signTexture(name) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 320;
  const g = cv.getContext('2d');
  g.fillStyle = '#6d4c2f';
  g.fillRect(0, 0, 512, 320);
  g.strokeStyle = '#f5eedd';
  g.lineWidth = 10;
  g.strokeRect(14, 14, 484, 292);
  g.fillStyle = '#f5eedd';
  g.textAlign = 'center';
  g.font = 'bold 54px sans-serif';
  g.fillText('VIEWPOINT', 256, 92);
  // The place name, wrapped to fit the board (two lines for long ones).
  const words = String(name || '').split(/\s+/).filter(Boolean);
  g.font = 'bold 44px sans-serif';
  const lines = [];
  let line = '';
  for (const w of words) {
    const trial = line ? `${line} ${w}` : w;
    if (g.measureText(trial).width > 440 && line) { lines.push(line); line = w; }
    else line = trial;
  }
  if (line) lines.push(line);
  lines.slice(0, 2).forEach((l, i) => g.fillText(l, 256, 172 + i * 52));
  // A little lookout glyph: horizon hill and a rising sun.
  g.beginPath();
  g.arc(256, 262, 26, Math.PI, 0);
  g.fill();
  g.fillRect(176, 262, 160, 8);
  g.beginPath();
  g.moveTo(150, 292); g.lineTo(230, 244); g.lineTo(300, 292);
  g.lineTo(362, 252); g.lineTo(400, 292); g.closePath();
  g.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createViewpoints(scene) {
  const group = new THREE.Group();
  group.name = 'viewpoints';
  group.frustumCulled = false;
  scene.add(group);

  const steel = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5f3c, roughness: 0.85, metalness: 0 });
  const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x64432a, roughness: 0.9, metalness: 0 });
  const gravelMat = new THREE.MeshStandardMaterial({ color: 0xb8a888, roughness: 1, metalness: 0 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9a958c, roughness: 0.95, metalness: 0 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0x5d4128, roughness: 0.85, metalness: 0 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.5, metalness: 0.4 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb08a3e, roughness: 0.35, metalness: 0.8 });

  const postGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10);
  const boardGeo = new THREE.BoxGeometry(2.0, 1.25, 0.07);
  const faceGeo = new THREE.PlaneGeometry(1.92, 1.17);
  const padGeo = new THREE.BoxGeometry(1, 0.14, 1); // scaled per segment
  const stoneGeo = new THREE.BoxGeometry(0.5, 0.32, 0.9);
  const benchSeatGeo = new THREE.BoxGeometry(0.55, 0.09, 2.3);
  const benchBackGeo = new THREE.BoxGeometry(0.09, 0.5, 2.3);
  const legGeo = new THREE.BoxGeometry(0.09, 0.45, 0.09);
  const tableTopGeo = new THREE.BoxGeometry(1.1, 0.08, 1.9);
  const tableBenchGeo = new THREE.BoxGeometry(0.32, 0.07, 1.9);
  const tableLegGeo = new THREE.BoxGeometry(0.1, 0.72, 1.5);
  const scopePostGeo = new THREE.CylinderGeometry(0.07, 0.1, 1.15, 10);
  const scopeTubeGeo = new THREE.CylinderGeometry(0.07, 0.11, 0.85, 12);
  const signTextures = new Map();

  function signFace(name) {
    const key = String(name || '');
    if (!signTextures.has(key)) {
      signTextures.set(key, new THREE.MeshStandardMaterial({
        map: signTexture(key), roughness: 0.6, metalness: 0,
      }));
    }
    return signTextures.get(key);
  }

  function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    return m;
  }

  // Brown bordered sign on twin posts, face toward approaching
  // traffic (+Z local — the contracts heading convention).
  function createSign(name) {
    const g = new THREE.Group();
    g.add(mesh(postGeo, steel, -0.7, 1.3, 0), mesh(postGeo, steel, 0.7, 1.3, 0));
    const board = mesh(boardGeo, boardMat, 0, 2.0, 0);
    const face = new THREE.Mesh(faceGeo, signFace(name));
    face.position.set(0, 2.0, 0.045);
    g.add(board, face);
    return g;
  }

  // Bench facing away from the road (+X local when the pad opens on
  // the right; flipped by the caller's lateral sign): length along
  // the road (local Z), backrest toward the tarmac.
  function createBench() {
    const g = new THREE.Group();
    g.add(mesh(benchSeatGeo, woodMat, 0, 0.48, 0));
    g.add(mesh(benchBackGeo, woodMat, -0.28, 0.82, 0));
    for (const z of [-0.95, 0.95]) {
      g.add(mesh(legGeo, darkMat, 0.18, 0.22, z));
      g.add(mesh(legGeo, darkMat, -0.2, 0.22, z));
    }
    return g;
  }

  // Picnic table: top, two benches and slab ends, long side along Z.
  function createPicnicTable() {
    const g = new THREE.Group();
    g.add(mesh(tableTopGeo, woodDarkMat, 0, 0.76, 0));
    g.add(mesh(tableBenchGeo, woodMat, -0.78, 0.46, 0));
    g.add(mesh(tableBenchGeo, woodMat, 0.78, 0.46, 0));
    for (const z of [-0.62, 0.62]) g.add(mesh(tableLegGeo, woodDarkMat, 0, 0.36, z));
    return g;
  }

  // Coin telescope on a post, tube tipped up and aimed outward (+X).
  function createTelescope() {
    const g = new THREE.Group();
    g.add(mesh(scopePostGeo, steel, 0, 0.57, 0));
    const head = new THREE.Group();
    head.position.set(0, 1.22, 0);
    const tube = mesh(scopeTubeGeo, brassMat, 0.12, 0.1, 0);
    tube.rotation.z = -Math.PI / 2 + 0.32; // along +X, slight upward tilt
    const eye = mesh(scopeTubeGeo, darkMat, -0.28, -0.02, 0);
    eye.rotation.z = -Math.PI / 2 + 0.32;
    eye.scale.set(1, 0.35, 1);
    head.add(tube, eye);
    g.add(head);
    return g;
  }

  const placed = new Map(); // viewpoint id -> assembly group

  function placeAssembly(vp, road, terrain) {
    const g = new THREE.Group();
    const at = (s, lat) => {
      const smp = road.sampleAt(s);
      const x = smp.x + smp.rightX * lat;
      const z = smp.z + smp.rightZ * lat;
      let y = smp.y;
      let hw = 3.6;
      try { hw = road.widthAt(s); } catch { /* default */ }
      if (Math.abs(lat) > hw + 0.2 && terrain && typeof terrain.heightAt === 'function') {
        try { y = terrain.heightAt(x, z); } catch { /* road height */ }
      }
      return { x, y, z, heading: smp.heading, hw };
    };
    const put = (unit, s, lat) => {
      const p = at(s, lat);
      unit.position.set(p.x, p.y, p.z);
      unit.rotation.y = p.heading;
      g.add(unit);
      return p;
    };

    const side = vp.side > 0 ? 1 : -1;
    const hwMid = (() => { try { return road.widthAt(vp.sMid); } catch { return 3.6; } })();
    const padWidth = vp.padWidthM || 5.6;
    const padInner = vp.padInnerM ?? -0.6;
    const padCentreLat = side * (hwMid + padInner + padWidth / 2);
    const outerLat = side * (hwMid + padInner + padWidth + 0.9);

    // Gravel pad: short segments stepped along the road's curve so
    // the pull-out follows the bend instead of cutting across it.
    const segLen = (vp.lengthM / PAD_SEGMENTS) * 1.12; // slight overlap
    for (let i = 0; i < PAD_SEGMENTS; i++) {
      const s = vp.s0 + (i + 0.5) * (vp.lengthM / PAD_SEGMENTS);
      const p = at(s, padCentreLat);
      const seg = new THREE.Mesh(padGeo, gravelMat);
      seg.scale.set(padWidth, 1, segLen);
      seg.position.set(p.x, p.y - 0.02, p.z);
      seg.rotation.y = p.heading;
      seg.receiveShadow = true;
      g.add(seg);
      // A low stone along the pad's outer edge marks where the
      // gravel ends and the view begins.
      const st = at(s, side * (hwMid + padInner + padWidth + 0.25));
      const stone = new THREE.Mesh(stoneGeo, stoneMat);
      stone.position.set(st.x, st.y + 0.14, st.z);
      stone.rotation.y = p.heading;
      stone.castShadow = true;
      g.add(stone);
    }

    // Named sign ahead of the pad, on the pad's own verge.
    put(createSign(vp.name), Math.max(0, vp.s0 - 20), side * (hwMid + 2.2));

    // Furniture on the outer edge, facing (and aimed at) the view:
    // bench near the middle, picnic table toward the far end,
    // telescope toward the near end. Mirroring the lateral sign
    // flips the bench/telescope to face the pad's outward side.
    const bench = createBench();
    bench.scale.x = side;
    put(bench, vp.sMid, outerLat);
    put(createPicnicTable(), Math.min(vp.s1 - 6, vp.sMid + vp.lengthM * 0.3), outerLat - side * 0.4);
    const scope = createTelescope();
    scope.scale.x = side;
    put(scope, Math.max(vp.s0 + 6, vp.sMid - vp.lengthM * 0.3), outerLat);

    return g;
  }

  function drop(assembly) {
    group.remove(assembly);
    // Pad segments are scaled shared geometry (never disposed); sign
    // face planes share faceGeo. Everything here is pooled, so drop
    // is just unparenting.
  }

  function update(viewpoints, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(viewpoints) ? viewpoints : [];
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [id, a] of [...placed]) { drop(a); placed.delete(id); }
      return;
    }
    const wanted = new Set(list.map((v) => v && v.id));
    for (const [id, a] of [...placed]) {
      if (!wanted.has(id)) { drop(a); placed.delete(id); }
    }
    for (const vp of list) {
      if (!vp || placed.has(vp.id)) continue;
      let assembly = null;
      try { assembly = placeAssembly(vp, road, opts.terrain || null); } catch { assembly = null; }
      if (!assembly) continue;
      group.add(assembly);
      placed.set(vp.id, assembly);
    }
  }

  function dispose() {
    for (const a of placed.values()) drop(a);
    placed.clear();
    for (const tex of signTextures.values()) { tex.map?.dispose(); tex.dispose(); }
    signTextures.clear();
    for (const m of [steel, woodMat, woodDarkMat, gravelMat, stoneMat, boardMat, darkMat, brassMat]) m.dispose();
    for (const geo of [postGeo, boardGeo, faceGeo, padGeo, stoneGeo, benchSeatGeo, benchBackGeo,
      legGeo, tableTopGeo, tableBenchGeo, tableLegGeo, scopePostGeo, scopeTubeGeo]) geo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
