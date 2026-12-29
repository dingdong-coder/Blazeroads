// Road ribbon + shoulder meshes with real PBR textures (Poly Haven CC0:
// asphalt_02 + gravel, downscaled to 1024px WebP in public/textures/).
// The asphalt diffuse gets worn centre/edge markings composited onto the
// photograph at load; until the photo arrives a procedural canvas texture
// is shown. Normal + ARM (roughness/metalness) maps come straight through.
import * as THREE from 'three';
import { reflectorLayout } from './reflectors.js';
import { puddleLayout } from './puddles.js';
import { potholeLayout } from './potholes.js';
import { blackIceLayout } from './blackIce.js';
import { gravelLayout } from './gravel.js';
import { fordLayout } from './fords.js';
import { mudLayout } from './mud.js';
import { oilLayout } from './oilSpills.js';

const TEX = {
  asphaltDiff: '/textures/asphalt_02/Diffuse_2k.webp',
  asphaltNor: '/textures/asphalt_02/nor_gl_2k.webp',
  asphaltArm: '/textures/asphalt_02/arm_2k.webp',
  gravelDiff: '/textures/gravel/Diffuse_2k.webp',
  gravelNor: '/textures/gravel/nor_gl_2k.webp',
  gravelArm: '/textures/gravel/arm_2k.webp',
};

function fallbackRoadTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#3d4148';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = 52 + Math.random() * 26;
    g.fillStyle = `rgb(${v | 0},${(v + 3) | 0},${(v + 7) | 0})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1.6, 1.6);
  }
  // Milled shoulder rumble strips just inside the edge lines (the strip
  // the tyres buzz on — see vehicle/rumble.js).
  g.fillStyle = 'rgba(150,62,52,0.65)';
  g.fillRect(0, 0, 10, 256);
  g.fillRect(246, 0, 10, 256);
  g.fillStyle = 'rgba(40,36,34,0.5)';
  for (let y = 0; y < 256; y += 18) { g.fillRect(0, y, 10, 5); g.fillRect(246, y, 10, 5); }
  g.fillStyle = 'rgba(232,232,226,0.85)';
  g.fillRect(10, 0, 5, 256);
  g.fillRect(241, 0, 5, 256);
  g.fillStyle = 'rgba(240,240,235,0.9)';
  g.fillRect(124, 26, 8, 108);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Composite worn markings over the asphalt photograph (1024² canvas;
// u = across the road, v = along it; one tile = 7 m × road width).
function compositeRoadTexture(img) {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, S, S);
  // tyre-polished darker bands where wheels run
  for (const bx of [245, 640]) {
    const grad = g.createLinearGradient(bx, 0, bx + 140, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0.13)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(bx, 0, 140, S);
  }
  // edge lines + centre dash (worn off-white)
  g.fillStyle = 'rgba(238,238,232,0.88)';
  g.fillRect(30, 0, 11, S);
  g.fillRect(S - 41, 0, 11, S);
  // Milled shoulder rumble strips just outside the edge lines: muted red
  // bands cut with dark transverse grooves (the gravel-shoulder strip
  // the tyres buzz on — see vehicle/rumble.js).
  g.fillStyle = 'rgba(158,64,54,0.5)';
  g.fillRect(2, 0, 26, S);
  g.fillRect(S - 28, 0, 26, S);
  g.fillStyle = 'rgba(38,34,32,0.45)';
  for (let y = 0; y < S; y += 44) {
    g.fillRect(2, y, 26, 10);
    g.fillRect(S - 28, y, 26, 10);
  }
  g.fillRect(S / 2 - 10, 70, 20, 420);
  // wear: knock speckles out of the paint
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 2600; i++) {
    const inLine = Math.random();
    let x;
    if (inLine < 0.4) x = 28 + Math.random() * 16;
    else if (inLine < 0.8) x = S - 44 + Math.random() * 16;
    else x = S / 2 - 12 + Math.random() * 24;
    const y = Math.random() * S;
    g.globalAlpha = 0.25 + Math.random() * 0.6;
    g.fillRect(x, y, 2 + Math.random() * 5, 1.5 + Math.random() * 4);
  }
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function loadPbrSet(material, { diff, nor, arm }, { srgbDiff = true } = {}) {
  const tl = new THREE.TextureLoader();
  if (nor) {
    const t = tl.load(nor);
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    material.normalMap = t;
    material.normalScale = new THREE.Vector2(0.75, 0.75);
  }
  if (arm) {
    const t = tl.load(arm);
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    material.roughnessMap = t; // G channel
    material.metalnessMap = t; // B channel (~0 for asphalt/gravel)
    material.roughness = 1;
    material.metalness = 1;
  }
  if (diff) {
    const t = tl.load(diff);
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgbDiff) t.colorSpace = THREE.SRGBColorSpace;
    material.map = t;
  }
  material.needsUpdate = true;
}

const _dir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _n = new THREE.Vector3();

function buildStripGeometry(road, s0, s1, extraWidth, yOff, vDivisor) {
  const step = 5;
  const rows = Math.max(2, Math.ceil((s1 - s0) / step) + 1);
  const positions = new Float32Array(rows * 2 * 3);
  const normals = new Float32Array(rows * 2 * 3);
  const uvs = new Float32Array(rows * 2 * 2);
  const indices = [];
  for (let i = 0; i < rows; i++) {
    const s = s0 + i * step;
    const smp = road.sampleAt(s);
    const hw = road.widthAt(s) + extraWidth;
    _dir.set(smp.dirX, smp.slope || 0, smp.dirZ).normalize();
    _right.set(smp.rightX, 0, smp.rightZ);
    _n.crossVectors(_right, _dir).normalize();
    if (_n.y < 0) _n.negate();
    const y = smp.y + yOff;
    const o = i * 6;
    positions[o] = smp.x - smp.rightX * hw;
    positions[o + 1] = y;
    positions[o + 2] = smp.z - smp.rightZ * hw;
    positions[o + 3] = smp.x + smp.rightX * hw;
    positions[o + 4] = y;
    positions[o + 5] = smp.z + smp.rightZ * hw;
    normals[o] = _n.x; normals[o + 1] = _n.y; normals[o + 2] = _n.z;
    normals[o + 3] = _n.x; normals[o + 4] = _n.y; normals[o + 5] = _n.z;
    const uo = i * 4;
    uvs[uo] = 0; uvs[uo + 1] = s / vDivisor;
    uvs[uo + 2] = 1; uvs[uo + 3] = s / vDivisor;
    if (i > 0) {
      const a = (i - 1) * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

export function createRoadMesh(road) {
  const group = new THREE.Group();
  const fallbackTex = fallbackRoadTexture();
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: fallbackTex, roughness: 0.96, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const shoulderMat = new THREE.MeshStandardMaterial({
    color: 0x9a8c74, roughness: 1, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  // Photographic PBR set (async; fallback shows until ready).
  loadPbrSet(asphaltMat, {
    diff: null, // diffuse handled below via marking composite
    nor: TEX.asphaltNor,
    arm: TEX.asphaltArm,
  });
  loadPbrSet(shoulderMat, {
    diff: TEX.gravelDiff,
    nor: TEX.gravelNor,
    arm: TEX.gravelArm,
  });
  shoulderMat.color.setHex(0xbfae94); // lighten: gravel photo is dark at grazing angles
  const img = new Image();
  img.onload = () => {
    const old = asphaltMat.map;
    asphaltMat.map = compositeRoadTexture(img);
    asphaltMat.needsUpdate = true;
    if (old && old !== fallbackTex) old.dispose?.();
  };
  img.src = TEX.asphaltDiff;

  const roadMesh = new THREE.Mesh(new THREE.BufferGeometry(), asphaltMat);
  const shoulderMesh = new THREE.Mesh(new THREE.BufferGeometry(), shoulderMat);
  for (const m of [roadMesh, shoulderMesh]) {
    m.frustumCulled = false;
    m.receiveShadow = true;
    group.add(m);
  }

  // Reflector studs ("cat's eyes", reflectors.js): one InstancedMesh per
  // row — red left, white right, amber centre — laid out by the same
  // rebuild window as the strips. Unlit material so the row reads at
  // night; setReflectorGlow scales brightness from faint daylight paint
  // to a bright after-dark glint.
  const STUD_GEO = new THREE.BoxGeometry(0.13, 0.03, 0.34);
  const STUD_CAP = 256;
  const studRows = [
    { kind: 'left', color: new THREE.Color(0xd63a2e), mesh: null },
    { kind: 'right', color: new THREE.Color(0xf2f0e6), mesh: null },
    { kind: 'centre', color: new THREE.Color(0xf5a623), mesh: null },
  ];
  for (const row of studRows) {
    const mat = new THREE.MeshBasicMaterial({ color: row.color.clone().multiplyScalar(0.4) });
    row.mesh = new THREE.InstancedMesh(STUD_GEO, mat, STUD_CAP);
    row.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    row.mesh.frustumCulled = false;
    row.mesh.count = 0;
    row.mesh.name = `reflectors-${row.kind}`;
    group.add(row.mesh);
  }
  let glowLevel = -1; // last applied 0..1 (guarded writes below)
  function setReflectorGlow(v) {
    const g = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
    if (Math.abs(g - glowLevel) < 0.02) return;
    glowLevel = g;
    const k = 0.35 + 2.1 * g;
    for (const row of studRows) row.mesh.material.color.copy(row.color).multiplyScalar(k);
  }

  const _studM = new THREE.Matrix4();
  const _studQ = new THREE.Quaternion();
  const _studE = new THREE.Euler();
  const _studP = new THREE.Vector3();
  const _studS = new THREE.Vector3(1, 1, 1);
  function layoutStuds(s0, s1) {
    const counts = { left: 0, right: 0, centre: 0 };
    for (const st of reflectorLayout(s0, s1, (s) => currentRoad.widthAt(s))) {
      const row = studRows.find((r) => r.kind === st.kind);
      if (!row || counts[st.kind] >= STUD_CAP) continue;
      const smp = currentRoad.sampleAt(st.s);
      _studP.set(
        smp.x + smp.rightX * st.lat,
        smp.y + 0.09,
        smp.z + smp.rightZ * st.lat,
      );
      // Local -z is forward: yaw by heading, pitch the nose up the slope.
      _studE.set(Math.atan(smp.slope || 0), smp.heading, 0, 'YXZ');
      _studQ.setFromEuler(_studE);
      _studM.compose(_studP, _studQ, _studS);
      row.mesh.setMatrixAt(counts[st.kind]++, _studM);
    }
    for (const row of studRows) {
      row.mesh.count = counts[row.kind];
      row.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // Standing water (puddles.js): reflective ellipse decals in the wheel
  // tracks — dark pooling water in rain, pale slush in snow. One
  // InstancedMesh per kind over the same rebuild window as the studs;
  // the kind/seed come from the scene (setPuddleKind from main.js) and
  // the road's own seed, so car physics and picture always agree.
  const PUDDLE_GEO = new THREE.CircleGeometry(1, 20);
  PUDDLE_GEO.rotateX(-Math.PI / 2); // lie flat: local x = across, z = along
  const PUDDLE_CAP = 24;
  const puddleRows = [
    {
      kind: 'water',
      mesh: new THREE.InstancedMesh(PUDDLE_GEO, new THREE.MeshStandardMaterial({
        color: 0x24384a, roughness: 0.06, metalness: 0.0,
        transparent: true, opacity: 0.82, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      }), PUDDLE_CAP),
    },
    {
      kind: 'slush',
      mesh: new THREE.InstancedMesh(PUDDLE_GEO, new THREE.MeshStandardMaterial({
        color: 0xdfe7ea, roughness: 0.55, metalness: 0.0,
        transparent: true, opacity: 0.9, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      }), PUDDLE_CAP),
    },
  ];
  for (const row of puddleRows) {
    row.mesh.material.envMapIntensity = row.kind === 'water' ? 1.6 : 0.5;
    row.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    row.mesh.frustumCulled = false;
    row.mesh.renderOrder = 2;
    row.mesh.count = 0;
    row.mesh.name = `puddles-${row.kind}`;
    group.add(row.mesh);
  }
  let puddleKindLevel = null;
  function setPuddleKind(kind) {
    const k = kind === 'water' || kind === 'slush' ? kind : null;
    if (k === puddleKindLevel) return;
    puddleKindLevel = k;
    lastS = Number.NEGATIVE_INFINITY; // force a rebuild with the new water
  }

  function layoutPuddles(s0, s1) {
    const counts = { water: 0, slush: 0 };
    if (puddleKindLevel) {
      const seed = Number.isFinite(currentRoad.seed) ? currentRoad.seed : 0;
      for (const p of puddleLayout(s0, s1, (s) => currentRoad.widthAt(s), seed, puddleKindLevel)) {
        const row = puddleRows.find((r) => r.kind === p.kind);
        if (!row || counts[p.kind] >= PUDDLE_CAP) continue;
        const smp = currentRoad.sampleAt(p.sMid);
        _studP.set(
          smp.x + smp.rightX * p.lat,
          smp.y + 0.1,
          smp.z + smp.rightZ * p.lat,
        );
        _studE.set(Math.atan(smp.slope || 0), smp.heading, 0, 'YXZ');
        _studQ.setFromEuler(_studE);
        _studS.set(Math.max(0.3, p.latHalfM), 1, Math.max(1, p.lengthM / 2));
        _studM.compose(_studP, _studQ, _studS);
        _studS.set(1, 1, 1);
        row.mesh.setMatrixAt(counts[p.kind]++, _studM);
      }
    }
    for (const row of puddleRows) {
      row.mesh.count = counts[row.kind];
      row.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // Black ice (blackIce.js): wide, glassy sheen patches on cold clear
  // scenes — paler and far more reflective than puddle water, and never
  // up at the same time (frost needs clear skies, puddles need rain or
  // snow), so the two glazes never paint over each other. The layout
  // comes from the road's own seed with the scene suitability, so the
  // patch the physics slips on is the patch in the picture.
  const ICE_CAP = 20;
  const iceMesh = new THREE.InstancedMesh(PUDDLE_GEO, new THREE.MeshStandardMaterial({
    color: 0xa9c9dc, roughness: 0.04, metalness: 0.0,
    transparent: true, opacity: 0.42, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  }), ICE_CAP);
  iceMesh.material.envMapIntensity = 2.2; // glassy: it throws the sky back at you
  iceMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  iceMesh.frustumCulled = false;
  iceMesh.renderOrder = 2;
  iceMesh.count = 0;
  iceMesh.name = 'black-ice';
  group.add(iceMesh);
  let blackIceSuitabilityLevel = 0;
  function setBlackIceSuitability(suitability) {
    const k = Number.isFinite(suitability) ? Math.max(0, Math.min(1, suitability)) : 0;
    if (k === blackIceSuitabilityLevel) return;
    blackIceSuitabilityLevel = k;
    lastS = Number.NEGATIVE_INFINITY; // force a rebuild with the new glaze
  }

  function layoutBlackIce(s0, s1) {
    let count = 0;
    if (blackIceSuitabilityLevel > 0) {
      const seed = Number.isFinite(currentRoad.seed) ? currentRoad.seed : 0;
      for (const p of blackIceLayout(s0, s1, (s) => currentRoad.widthAt(s), seed, blackIceSuitabilityLevel)) {
        if (count >= ICE_CAP) break;
        const smp = currentRoad.sampleAt(p.sMid);
        _studP.set(
          smp.x + smp.rightX * p.lat,
          smp.y + 0.1,
          smp.z + smp.rightZ * p.lat,
        );
        _studE.set(Math.atan(smp.slope || 0), smp.heading, 0, 'YXZ');
        _studQ.setFromEuler(_studE);
        _studS.set(Math.max(0.3, p.latHalfM), 1, Math.max(1, p.lengthM / 2));
        _studM.compose(_studP, _studQ, _studS);
        _studS.set(1, 1, 1);
        iceMesh.setMatrixAt(count++, _studM);
      }
    }
    iceMesh.count = count;
    iceMesh.instanceMatrix.needsUpdate = true;
  }

  // Farm-gate mud (mud.js): brown smears dragged down one lane where
  // tractors turn out of field gates — a broad rough ellipse plus the
  // two darker wheel ruts through it. Same layout/seed as the physics
  // (mudLayout), so the slick the tyres slip on is the slick in the
  // picture; suitability follows the wetness of the fields.
  const MUD_CAP = 20;
  const mudMesh = new THREE.InstancedMesh(PUDDLE_GEO, new THREE.MeshStandardMaterial({
    color: 0x5d4830, roughness: 0.85, metalness: 0.0,
    transparent: true, opacity: 0.88, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  }), MUD_CAP);
  mudMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mudMesh.frustumCulled = false;
  mudMesh.renderOrder = 2;
  mudMesh.count = 0;
  mudMesh.name = 'farm-gate-mud';
  group.add(mudMesh);
  const rutMesh = new THREE.InstancedMesh(PUDDLE_GEO, new THREE.MeshStandardMaterial({
    color: 0x3d2f1e, roughness: 0.95, metalness: 0.0,
    transparent: true, opacity: 0.8, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }), MUD_CAP * 2);
  rutMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rutMesh.frustumCulled = false;
  rutMesh.renderOrder = 2;
  rutMesh.count = 0;
  rutMesh.name = 'farm-gate-mud-ruts';
  group.add(rutMesh);
  let mudSuitabilityLevel = 0;
  function setMudSuitability(suitability) {
    const k = Number.isFinite(suitability) ? Math.max(0, Math.min(1, suitability)) : 0;
    if (k === mudSuitabilityLevel) return;
    mudSuitabilityLevel = k;
    lastS = Number.NEGATIVE_INFINITY; // force a rebuild with the new smears
  }

  function layoutMud(s0, s1) {
    let count = 0;
    let rutCount = 0;
    if (mudSuitabilityLevel > 0) {
      const seed = Number.isFinite(currentRoad.seed) ? currentRoad.seed : 0;
      for (const p of mudLayout(s0, s1, (s) => currentRoad.widthAt(s), seed, mudSuitabilityLevel)) {
        if (count >= MUD_CAP) break;
        const smp = currentRoad.sampleAt(p.sMid);
        _studE.set(Math.atan(smp.slope || 0), smp.heading, 0, 'YXZ');
        _studQ.setFromEuler(_studE);
        _studP.set(
          smp.x + smp.rightX * p.lat,
          smp.y + 0.1,
          smp.z + smp.rightZ * p.lat,
        );
        _studS.set(Math.max(0.3, p.latHalfM), 1, Math.max(1, p.lengthM / 2));
        _studM.compose(_studP, _studQ, _studS);
        _studS.set(1, 1, 1);
        mudMesh.setMatrixAt(count++, _studM);
        // The tractor's two wheel lines, darker and narrower.
        for (const off of [-0.75, 0.75]) {
          if (rutCount >= MUD_CAP * 2) break;
          const lat = p.lat + off;
          _studP.set(
            smp.x + smp.rightX * lat,
            smp.y + 0.12,
            smp.z + smp.rightZ * lat,
          );
          _studS.set(0.28, 1, Math.max(1, p.lengthM / 2));
          _studM.compose(_studP, _studQ, _studS);
          _studS.set(1, 1, 1);
          rutMesh.setMatrixAt(rutCount++, _studM);
        }
      }
    }
    mudMesh.count = count;
    mudMesh.instanceMatrix.needsUpdate = true;
    rutMesh.count = rutCount;
    rutMesh.instanceMatrix.needsUpdate = true;
  }

  // Diesel/oil spills (oilSpills.js): short rainbow sheens drifting
  // down one wheel track — a dark, glossy, iridescent film barely
  // dragging but throwing its grip away. Same layout/seed as the
  // physics (oilLayout), so the spill the tyres slip on is the spill
  // in the picture; suitability follows the wetness of the road.
  const OIL_CAP = 16;
  const oilMesh = new THREE.InstancedMesh(PUDDLE_GEO, new THREE.MeshPhysicalMaterial({
    color: 0x241a33, roughness: 0.12, metalness: 0.1,
    transparent: true, opacity: 0.62, depthWrite: false,
    iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [120, 620],
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  }), OIL_CAP);
  oilMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  oilMesh.frustumCulled = false;
  oilMesh.renderOrder = 2;
  oilMesh.count = 0;
  oilMesh.name = 'diesel-oil-spills';
  group.add(oilMesh);
  let oilSuitabilityLevel = 0;
  function setOilSuitability(suitability) {
    const k = Number.isFinite(suitability) ? Math.max(0, Math.min(1, suitability)) : 0;
    if (k === oilSuitabilityLevel) return;
    oilSuitabilityLevel = k;
    lastS = Number.NEGATIVE_INFINITY; // force a rebuild with the new sheens
  }

  function layoutOil(s0, s1) {
    let count = 0;
    if (oilSuitabilityLevel > 0) {
      const seed = Number.isFinite(currentRoad.seed) ? currentRoad.seed : 0;
      for (const p of oilLayout(s0, s1, (s) => currentRoad.widthAt(s), seed, oilSuitabilityLevel)) {
        if (count >= OIL_CAP) break;
        const smp = currentRoad.sampleAt(p.sMid);
        _studE.set(Math.atan(smp.slope || 0), smp.heading, 0, 'YXZ');
        _studQ.setFromEuler(_studE);
        _studP.set(
          smp.x + smp.rightX * p.lat,
          smp.y + 0.1,
          smp.z + smp.rightZ * p.lat,
        );
        _studS.set(Math.max(0.3, p.latHalfM), 1, Math.max(1, p.lengthM / 2));
        _studM.compose(_studP, _studQ, _studS);
        _studS.set(1, 1, 1);
        oilMesh.setMatrixAt(count++, _studM);
      }
    }
    oilMesh.count = count;
    oilMesh.instanceMatrix.needsUpdate = true;
  }

  // Loose gravel stretches (gravel.js): where the seal gives out the
  // road loses its asphalt markings and runs as packed stone across
  // the full width. One ribbon mesh, its geometry rebuilt with the
  // road window: a row every 5 m along each stretch in the window
  // (clipped to it), following the road's curve and slope like the
  // tarmac ribbon itself, textured with the shoulder gravel photo at
  // the same tiling so loose stone reads as loose stone. The layout
  // comes from the road's own seed with the scene suitability, so the
  // dusty surface the physics loosens on is the surface in the picture.
  const gravelMat = new THREE.MeshStandardMaterial({
    color: 0xbfae94, roughness: 1, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  loadPbrSet(gravelMat, {
    diff: TEX.gravelDiff,
    nor: TEX.gravelNor,
    arm: TEX.gravelArm,
  });
  const gravelMesh = new THREE.Mesh(new THREE.BufferGeometry(), gravelMat);
  gravelMesh.frustumCulled = false;
  gravelMesh.receiveShadow = true;
  gravelMesh.renderOrder = 1;
  gravelMesh.name = 'gravel-stretches';
  group.add(gravelMesh);
  let gravelSuitabilityLevel = null;
  function setGravelSuitability(suitability) {
    const k = Number.isFinite(suitability) ? Math.max(0, Math.min(1, suitability)) : 0;
    if (k === gravelSuitabilityLevel) return;
    gravelSuitabilityLevel = k;
    lastS = Number.NEGATIVE_INFINITY; // force a rebuild with the new surface
  }

  function layoutGravel(s0, s1) {
    const old = gravelMesh.geometry;
    if (!(gravelSuitabilityLevel > 0)) {
      gravelMesh.geometry = new THREE.BufferGeometry();
      old.dispose();
      return;
    }
    const seed = Number.isFinite(currentRoad.seed) ? currentRoad.seed : 0;
    const stretches = gravelLayout(s0, s1, seed);
    const step = 5;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    let rowBase = 0;
    for (const p of stretches) {
      const a = Math.max(s0, p.s0);
      const b = Math.min(s1, p.s1);
      if (b - a < step) continue;
      const rows = Math.max(2, Math.ceil((b - a) / step) + 1);
      for (let i = 0; i < rows; i++) {
        const s = Math.min(b, a + i * step);
        const smp = currentRoad.sampleAt(s);
        const hw = currentRoad.widthAt(s) + 0.15;
        _dir.set(smp.dirX, smp.slope || 0, smp.dirZ).normalize();
        _right.set(smp.rightX, 0, smp.rightZ);
        _n.crossVectors(_right, _dir).normalize();
        if (_n.y < 0) _n.negate();
        const y = smp.y + 0.09;
        positions.push(
          smp.x - smp.rightX * hw, y, smp.z - smp.rightZ * hw,
          smp.x + smp.rightX * hw, y, smp.z + smp.rightZ * hw,
        );
        normals.push(_n.x, _n.y, _n.z, _n.x, _n.y, _n.z);
        uvs.push(0, s / 1.6, 1, s / 1.6); // same tiling as the gravel shoulder
        if (i > 0) {
          const q = rowBase + (i - 1) * 2;
          indices.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
        }
      }
      rowBase += rows * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    gravelMesh.geometry = geo;
    old.dispose();
  }

  // Road fords (fords.js): where a stream crosses at grade the road
  // runs under open water — a reflective ribbon lying across the full
  // width of the tarmac and spilling a few metres onto both verges,
  // following the road's curve and slope. One ribbon mesh rebuilt with
  // the road window; the layout comes from the road's own seed with
  // the scene suitability, so the water the physics wades through is
  // the water in the picture.
  const fordMat = new THREE.MeshStandardMaterial({
    color: 0x2e5a6e, roughness: 0.08, metalness: 0.0,
    transparent: true, opacity: 0.78, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  fordMat.envMapIntensity = 1.5; // open water throws the sky back at you
  const fordMesh = new THREE.Mesh(new THREE.BufferGeometry(), fordMat);
  fordMesh.frustumCulled = false;
  fordMesh.receiveShadow = true;
  fordMesh.renderOrder = 2;
  fordMesh.name = 'fords';
  group.add(fordMesh);
  let fordSuitabilityLevel = 0;
  function setFordSuitability(suitability) {
    const k = Number.isFinite(suitability) ? Math.max(0, Math.min(1, suitability)) : 0;
    if (k === fordSuitabilityLevel) return;
    fordSuitabilityLevel = k;
    lastS = Number.NEGATIVE_INFINITY; // force a rebuild with the new water level
  }

  function layoutFords(s0, s1) {
    const old = fordMesh.geometry;
    if (!(fordSuitabilityLevel > 0)) {
      fordMesh.geometry = new THREE.BufferGeometry();
      old.dispose();
      return;
    }
    const seed = Number.isFinite(currentRoad.seed) ? currentRoad.seed : 0;
    const crossings = fordLayout(s0, s1, seed);
    const step = 3;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    let rowBase = 0;
    for (const f of crossings) {
      const a = Math.max(s0, f.s0);
      const b = Math.min(s1, f.s1);
      if (b - a < step) continue;
      const rows = Math.max(2, Math.ceil((b - a) / step) + 1);
      for (let i = 0; i < rows; i++) {
        const s = Math.min(b, a + i * step);
        const smp = currentRoad.sampleAt(s);
        const hw = currentRoad.widthAt(s) + 7; // the stream spills onto both verges
        _dir.set(smp.dirX, smp.slope || 0, smp.dirZ).normalize();
        _right.set(smp.rightX, 0, smp.rightZ);
        _n.crossVectors(_right, _dir).normalize();
        if (_n.y < 0) _n.negate();
        const y = smp.y + 0.13;
        positions.push(
          smp.x - smp.rightX * hw, y, smp.z - smp.rightZ * hw,
          smp.x + smp.rightX * hw, y, smp.z + smp.rightZ * hw,
        );
        normals.push(_n.x, _n.y, _n.z, _n.x, _n.y, _n.z);
        uvs.push(0, s / 4, 1, s / 4);
        if (i > 0) {
          const q = rowBase + (i - 1) * 2;
          indices.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
        }
      }
      rowBase += rows * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    fordMesh.geometry = geo;
    old.dispose();
  }

  // Potholes (potholes.js): jagged dark craters with a dusty cracked
  // rim, instanced over the same rebuild window as the puddles. The
  // layout comes from the road's own seed, so the hole the physics
  // jolts on is the hole in the picture.
  const POTHOLE_GEO = new THREE.CircleGeometry(1, 16);
  {
    // Jitter the perimeter so no two-scaled disc reads as a perfect
    // ellipse — a crater, not a decal shape from a pool.
    const pos = POTHOLE_GEO.attributes.position;
    for (let i = 1; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const r = Math.hypot(x, y);
      if (r < 0.01) continue;
      const k = 0.78 + 0.34 * (0.5 + 0.5 * Math.sin(i * 12.9898) * Math.sin(i * 3.7 + 1.3));
      pos.setXY(i, x * k, y * k);
    }
    POTHOLE_GEO.rotateX(-Math.PI / 2); // lie flat: local x = across, z = along
  }
  const POTHOLE_CAP = 28;
  const potholeRows = [
    {
      kind: 'rim',
      mesh: new THREE.InstancedMesh(POTHOLE_GEO, new THREE.MeshStandardMaterial({
        color: 0x6f6459, roughness: 0.95, metalness: 0.0,
        transparent: true, opacity: 0.75, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      }), POTHOLE_CAP),
    },
    {
      kind: 'crater',
      mesh: new THREE.InstancedMesh(POTHOLE_GEO, new THREE.MeshStandardMaterial({
        color: 0x161719, roughness: 1.0, metalness: 0.0,
        transparent: true, opacity: 0.96, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      }), POTHOLE_CAP),
    },
  ];
  for (const row of potholeRows) {
    row.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    row.mesh.frustumCulled = false;
    row.mesh.renderOrder = 2;
    row.mesh.count = 0;
    row.mesh.name = `potholes-${row.kind}`;
    group.add(row.mesh);
  }

  function layoutPotholes(s0, s1) {
    const counts = { rim: 0, crater: 0 };
    const seed = Number.isFinite(currentRoad.seed) ? currentRoad.seed : 0;
    for (const p of potholeLayout(s0, s1, (s) => currentRoad.widthAt(s), seed)) {
      if (counts.crater >= POTHOLE_CAP) break;
      const smp = currentRoad.sampleAt(p.sMid);
      _studE.set(Math.atan(smp.slope || 0), smp.heading, 0, 'YXZ');
      _studQ.setFromEuler(_studE);
      // Dusty cracked rim first (wider, a touch lower)…
      _studP.set(
        smp.x + smp.rightX * p.lat,
        smp.y + 0.07,
        smp.z + smp.rightZ * p.lat,
      );
      _studS.set(p.latHalfM * 1.45, 1, Math.max(0.7, (p.lengthM / 2) * 1.35));
      _studM.compose(_studP, _studQ, _studS);
      for (const row of potholeRows) {
        if (row.kind === 'rim') row.mesh.setMatrixAt(counts.rim++, _studM);
      }
      // …then the dark crater mouth itself.
      _studP.set(
        smp.x + smp.rightX * p.lat,
        smp.y + 0.09,
        smp.z + smp.rightZ * p.lat,
      );
      _studS.set(p.latHalfM, 1, Math.max(0.55, p.lengthM / 2));
      _studM.compose(_studP, _studQ, _studS);
      potholeRows[1].mesh.setMatrixAt(counts.crater++, _studM);
    }
    _studS.set(1, 1, 1);
    for (const row of potholeRows) {
      row.mesh.count = counts[row.kind];
      row.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  let currentRoad = road;
  let lastS = Number.NEGATIVE_INFINITY;

  function rebuild(s0, s1) {
    const old1 = roadMesh.geometry;
    const old2 = shoulderMesh.geometry;
    roadMesh.geometry = buildStripGeometry(currentRoad, s0, s1, 0, 0.07, 7);
    shoulderMesh.geometry = buildStripGeometry(currentRoad, s0, s1, 1.5, 0.035, 1.6);
    old1.dispose();
    old2.dispose();
    layoutStuds(s0, s1);
    layoutPuddles(s0, s1);
    layoutBlackIce(s0, s1);
    layoutMud(s0, s1);
    layoutOil(s0, s1);
    layoutPotholes(s0, s1);
    layoutGravel(s0, s1);
    layoutFords(s0, s1);
  }

  return {
    group,
    setReflectorGlow,
    setPuddleKind,
    setBlackIceSuitability,
    setMudSuitability,
    setOilSuitability,
    setGravelSuitability,
    setFordSuitability,
    update(focusS) {
      if (focusS - lastS > 25 || focusS < lastS - 25 || !Number.isFinite(lastS)) {
        lastS = focusS;
        rebuild(focusS - 140, focusS + 680);
      }
    },
    setRoad(newRoad) {
      currentRoad = newRoad;
      lastS = Number.NEGATIVE_INFINITY;
    },
    dispose() {
      roadMesh.geometry.dispose();
      shoulderMesh.geometry.dispose();
      asphaltMat.map?.dispose();
      asphaltMat.dispose();
      shoulderMat.dispose();
      for (const row of studRows) {
        row.mesh.material.dispose();
        group.remove(row.mesh);
      }
      for (const row of puddleRows) {
        row.mesh.material.dispose();
        group.remove(row.mesh);
      }
      for (const row of potholeRows) {
        row.mesh.material.dispose();
        group.remove(row.mesh);
      }
      iceMesh.material.dispose();
      group.remove(iceMesh);
      mudMesh.material.dispose();
      group.remove(mudMesh);
      rutMesh.material.dispose();
      group.remove(rutMesh);
      oilMesh.material.dispose();
      group.remove(oilMesh);
      gravelMesh.geometry.dispose();
      gravelMat.map?.dispose();
      gravelMat.dispose();
      group.remove(gravelMesh);
      fordMesh.geometry.dispose();
      fordMat.dispose();
      group.remove(fordMesh);
      POTHOLE_GEO.dispose();
      PUDDLE_GEO.dispose();
      STUD_GEO.dispose();
      group.remove(roadMesh, shoulderMesh);
    },
  };
}
