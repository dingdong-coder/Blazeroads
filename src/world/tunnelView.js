// Blazeroads — tunnel view (three.js): the visible bore for the pure
// tunnels in tunnels.js. Each tunnel is a concrete tube following the
// road centreline (sampled every 10 m), ribbed every 20 m, lit by
// ceiling lamps and amber wall guides, and closed at both ends by a
// stone portal facade carrying the tunnel's name board. Assemblies
// are created as tunnels enter the streamed window and dropped
// (per-tunnel geometry disposed, shared material kept) as they
// leave it, so a long drive allocates nothing per frame.
import * as THREE from 'three';
import { tunnelName } from './tunnels.js';

const STATION_M = 10;
const RIB_SPACING_M = 20;
// Arch profile: [lateral fraction of the bore half-width, height (m)].
const PROFILE = [
  [-1, 0], [-1, 2.4], [-0.92, 4.0], [-0.55, 5.2], [0, 5.7],
  [0.55, 5.2], [0.92, 4.0], [1, 2.4], [1, 0],
];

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

export function createTunnels(scene) {
  const group = new THREE.Group();
  group.name = 'tunnels';
  group.frustumCulled = false;
  scene.add(group);

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x9a968c, roughness: 0.95, metalness: 0, vertexColors: true, side: THREE.DoubleSide,
  });
  const ribMat = new THREE.MeshStandardMaterial({ color: 0x6e6a61, roughness: 0.95, metalness: 0 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x7d7668, roughness: 0.95, metalness: 0, flatShading: true });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b6257, roughness: 1, metalness: 0, flatShading: true });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffc978 });
  const guideMat = new THREE.MeshBasicMaterial({ color: 0xffb03a });
  const lampGeo = new THREE.BoxGeometry(0.55, 0.07, 0.28);
  const housingGeo = new THREE.BoxGeometry(0.8, 0.1, 0.42);
  const walkMat = new THREE.MeshStandardMaterial({ color: 0x8a877f, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  const guideGeo = new THREE.BoxGeometry(0.5, 0.18, 0.12);
  const postGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10);
  const boardBackGeo = new THREE.BoxGeometry(1.9, 1.2, 0.06);
  const moundGeo = new THREE.DodecahedronGeometry(1, 0);

  function mesh(geo, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  }

  // Bore half-width at a road position: road half-width plus the
  // shoulder the tube overhangs (also clears the flat terrain
  // corridor, which stays at road height out to halfW+3).
  function widthAt(road, s) {
    const W = (road.widthAt(s) || 3.6) + 2.9;
    return W;
  }

  function pointAt(road, s, latFrac, height) {
    const smp = road.sampleAt(s);
    const lat = latFrac * widthAt(road, s);
    return {
      x: smp.x + smp.rightX * lat,
      y: smp.y + height - 0.15,
      z: smp.z + smp.rightZ * lat,
      heading: smp.heading,
      smp,
    };
  }

  // Concrete walkway ribbon along one wall: covers the grass shoulder
  // the terrain corridor would otherwise show inside the bore, from
  // the road edge out to the tube wall.
  function buildWalkway(tun, road, side, disposables) {
    const stations = [];
    for (let s = tun.s0; s <= tun.s1 + 0.5; s += STATION_M) stations.push(s);
    if (stations[stations.length - 1] < tun.s1) stations.push(tun.s1);
    const pos = new Float32Array(stations.length * 2 * 3);
    const idx = [];
    stations.forEach((s, i) => {
      const smp = road.sampleAt(s);
      const hw = road.widthAt(s) || 3.6;
      for (let j = 0; j < 2; j++) {
        const lat = side * (j === 0 ? hw + 0.02 : hw + 2.9);
        const o = (i * 2 + j) * 3;
        pos[o] = smp.x + smp.rightX * lat;
        pos[o + 1] = smp.y + 0.07;
        pos[o + 2] = smp.z + smp.rightZ * lat;
      }
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    disposables.push(geo);
    const m = new THREE.Mesh(geo, walkMat);
    m.receiveShadow = true;
    return m;
  }

  // The tube: stations along the centreline × the arch profile, with
  // per-vertex shading — alternating segment bands and grime darkening
  // toward the walls — so the bore reads as built segments, not a
  // smooth pipe.
  function buildTube(tun, road, disposables) {
    const stations = [];
    for (let s = tun.s0; s <= tun.s1 + 0.5; s += STATION_M) stations.push(s);
    if (stations[stations.length - 1] < tun.s1) stations.push(tun.s1);
    const cols = PROFILE.length;
    const pos = new Float32Array(stations.length * cols * 3);
    const col = new Float32Array(stations.length * cols * 3);
    const idx = [];
    stations.forEach((s, i) => {
      const band = i % 2 === 0 ? 1 : 0.86;
      PROFILE.forEach(([frac, h], j) => {
        const p = pointAt(road, s, frac, h);
        const o = (i * cols + j) * 3;
        pos[o] = p.x; pos[o + 1] = p.y; pos[o + 2] = p.z;
        const grime = 0.55 + 0.45 * Math.min(1, h / 3);
        const v = band * grime;
        col[o] = v; col[o + 1] = v; col[o + 2] = v * 0.97;
      });
      if (i > 0) {
        for (let j = 0; j < cols - 1; j++) {
          const a = (i - 1) * cols + j;
          const b = a + cols;
          idx.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    disposables.push(geo);
    const tube = new THREE.Mesh(geo, concreteMat);
    // Casting is what keeps the sun out of the bore: the tube's shadow
    // is the tunnel darkness on the road (main dims exposure on top).
    tube.castShadow = true;
    tube.receiveShadow = true;
    return tube;
  }

  // One structural rib ring across the arch at road position s.
  function buildRib(road, s, disposables) {
    const pts = PROFILE.map(([frac, h]) => {
      const p = pointAt(road, s, frac, h);
      return new THREE.Vector3(p.x, p.y + 0.05, p.z);
    });
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 16, 0.17, 5, false);
    disposables.push(geo);
    return new THREE.Mesh(geo, ribMat);
  }

  // Stone portal facade at one end, in a group posed at the portal
  // station: twin pillars, a lintel, wing walls, the name board and
  // a rock cap suggesting the hill the bore dives into. The group's
  // +Z face looks back along the road (toward traffic approaching
  // the portal), for both ends.
  function buildPortal(tun, road, s, location, disposables) {
    const smp = road.sampleAt(s);
    const W = widthAt(road, s);
    const g = new THREE.Group();
    const pillarGeo = new THREE.BoxGeometry(1.8, 6.6, 1.4);
    const lintelGeo = new THREE.BoxGeometry(W * 2 + 3.6, 2.6, 1.4);
    const wingGeo = new THREE.BoxGeometry(4.2, 4.6, 1.1);
    disposables.push(pillarGeo, lintelGeo, wingGeo);
    for (const side of [-1, 1]) {
      const pillar = mesh(pillarGeo, stoneMat, side * (W + 0.5), 3.3, 0);
      pillar.castShadow = true; pillar.receiveShadow = true;
      g.add(pillar);
      const wing = mesh(wingGeo, stoneMat, side * (W + 2.6), 2.1, 0.9);
      wing.rotation.y = -side * 0.5;
      wing.castShadow = true; wing.receiveShadow = true;
      g.add(wing);
      // Reflector studs on the pillar faces mark the opening's edges.
      for (let i = 0; i < 3; i++) {
        const stud = mesh(guideGeo, guideMat, side * (W + 0.5), 1.2 + i * 1.6, 0.74);
        stud.scale.setScalar(1.4);
        g.add(stud);
      }
    }
    const lintel = mesh(lintelGeo, stoneMat, 0, 6.1, 0);
    lintel.castShadow = true; lintel.receiveShadow = true;
    g.add(lintel);

    const nameTex = boardTexture([
      String(tunnelName(tun, location)).toUpperCase(),
      `${Math.round(tun.lengthM)} m · ${Math.round(tun.limitMps * 3.6)}`,
    ], '#2b2f36', '#e8e4d8');
    disposables.push(nameTex);
    const faceMat = new THREE.MeshStandardMaterial({ map: nameTex, roughness: 0.7, metalness: 0 });
    disposables.push(faceMat);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(9, W * 1.5), 1.5), faceMat);
    disposables.push(face.geometry);
    face.position.set(0, 6.1, 0.73);
    g.add(face);

    // Rock cap over the portal: a broad flattened boulder whose underside
    // merges into the tube crown, selling the hill above the bore.
    const mound = mesh(moundGeo, rockMat, 0, 9.2, -1.5);
    mound.scale.set(W * 1.7, 3.4, 5.5);
    mound.rotation.y = smp.heading * 0.3;
    mound.castShadow = true;
    g.add(mound);

    g.position.set(smp.x, smp.y - 0.1, smp.z);
    g.rotation.y = smp.heading;
    return g;
  }

  // Advance warning board before the portal, on the tunnel's verge.
  function buildSign(tun, road, disposables) {
    const sSign = Math.max(0, tun.s0 - 110);
    const smp = road.sampleAt(sSign);
    const hw = road.widthAt(sSign) || 3.6;
    const lat = tun.side * (hw + 2.4);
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
    const tex = boardTexture(['TUNNEL', 'LIGHTS ON'], '#f2b32c', '#22262b');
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

  function placeAssembly(tun, road, location) {
    const disposables = [];
    const g = new THREE.Group();
    g.add(buildTube(tun, road, disposables));
    g.add(buildWalkway(tun, road, -1, disposables));
    g.add(buildWalkway(tun, road, 1, disposables));
    for (let s = tun.s0 + RIB_SPACING_M; s < tun.s1 - 2; s += RIB_SPACING_M) {
      g.add(buildRib(road, s, disposables));
    }
    // Ceiling lamps (alternating either side of the crown, so they
    // strobe past the mirrors rather than sitting on the camera) and
    // amber wall guides down the bore.
    let lampIdx = 0;
    for (let s = tun.s0 + 10; s < tun.s1 - 4; s += RIB_SPACING_M, lampIdx++) {
      const apex = pointAt(road, s, lampIdx % 2 === 0 ? -0.22 : 0.22, 5.5);
      const housing = mesh(housingGeo, steelMat, apex.x, apex.y + 0.05, apex.z);
      housing.rotation.y = apex.heading;
      g.add(housing);
      const lamp = mesh(lampGeo, lampMat, apex.x, apex.y - 0.04, apex.z);
      lamp.rotation.y = apex.heading;
      g.add(lamp);
      for (const side of [-1, 1]) {
        const p = pointAt(road, s + RIB_SPACING_M / 2 < tun.s1 ? s + RIB_SPACING_M / 2 : s, side * 0.97, 1.15);
        const guide = mesh(guideGeo, guideMat, p.x, p.y, p.z);
        guide.rotation.y = p.heading + side * Math.PI / 2;
        g.add(guide);
      }
    }
    // Portals sit just outside the tube ends so the bores recess
    // behind the facades.
    g.add(buildPortal(tun, road, Math.max(0, tun.s0 - 0.8), location, disposables));
    g.add(buildPortal(tun, road, tun.s1 + 0.8, location, disposables));
    g.add(buildSign(tun, road, disposables));
    return { group: g, disposables };
  }

  function drop(entry) {
    group.remove(entry.group);
    for (const d of entry.disposables) d.dispose?.();
  }

  const placed = new Map(); // tunnel id -> { group, disposables }

  function update(tunnels, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(tunnels) ? tunnels : [];
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [id, entry] of [...placed]) { drop(entry); placed.delete(id); }
      return;
    }
    const wanted = new Set(list.map((t) => t && t.id));
    for (const [id, entry] of [...placed]) {
      if (!wanted.has(id)) { drop(entry); placed.delete(id); }
    }
    for (const tun of list) {
      if (!tun || placed.has(tun.id)) continue;
      try {
        const entry = placeAssembly(tun, road, opts.location);
        group.add(entry.group);
        placed.set(tun.id, entry);
      } catch { /* a tunnel that fails to build is garnish, not a crash */ }
    }
  }

  function dispose() {
    for (const entry of placed.values()) drop(entry);
    placed.clear();
    for (const m of [concreteMat, ribMat, stoneMat, rockMat, steelMat, lampMat, guideMat, walkMat]) m.dispose();
    for (const geo of [lampGeo, housingGeo, guideGeo, postGeo, boardBackGeo, moundGeo]) geo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
