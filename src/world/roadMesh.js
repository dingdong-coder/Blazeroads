// Road ribbon + shoulder meshes with real PBR textures (Poly Haven CC0:
// asphalt_02 + gravel, downscaled to 1024px WebP in public/textures/).
// The asphalt diffuse gets worn centre/edge markings composited onto the
// photograph at load; until the photo arrives a procedural canvas texture
// is shown. Normal + ARM (roughness/metalness) maps come straight through.
import * as THREE from 'three';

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
  let currentRoad = road;
  let lastS = Number.NEGATIVE_INFINITY;

  function rebuild(s0, s1) {
    const old1 = roadMesh.geometry;
    const old2 = shoulderMesh.geometry;
    roadMesh.geometry = buildStripGeometry(currentRoad, s0, s1, 0, 0.07, 7);
    shoulderMesh.geometry = buildStripGeometry(currentRoad, s0, s1, 1.5, 0.035, 1.6);
    old1.dispose();
    old2.dispose();
  }

  return {
    group,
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
      group.remove(roadMesh, shoulderMesh);
    },
  };
}
