// Blazeroads — environment: sky dome, sun/hemi lights, fog, clouds, stars,
// precipitation. Implements the frozen contract in src/contracts.js
// (Environment section). createEnvironment(scene, renderer?) — renderer is
// optional; when given, toneMappingExposure is driven from the palettes.

import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Palettes: PALETTES[season][time][weather], complete 4 x 4 x 2.
// Colours are hex numbers. sunDir points TOWARD the sun, normalised.
// Cloudy entries are derived from the clear entry of the same season/time:
// sky/horizon/fog/cloud desaturated and darkened, fogDensity x1.8,
// sunIntensity x0.35, stars 0.
// ---------------------------------------------------------------------------

function dir(x, y, z) {
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}

function dull(hex, saturationKeep, multiplier) {
  const c = new THREE.Color(hex);
  const grey = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  c.lerp(new THREE.Color(grey, grey, grey), 1 - saturationKeep);
  c.multiplyScalar(multiplier);
  return c.getHex();
}

const CLEAR_PALETTES = {
  spring: {
    sunrise: {
      sky: 0x6fa8dc, horizon: 0xffc98a, fog: 0xf2c99b, fogDensity: 0.0016,
      sunColor: 0xffb36b, sunIntensity: 2.2, sunDir: dir(0.86, 0.16, -0.18),
      hemiSky: 0x9fc4e8, hemiGround: 0x7d8f6a, hemiIntensity: 0.55,
      cloud: 0xffe3c2, exposure: 1.05, stars: 0, waterTint: 0x5f9a8a,
    },
    midday: {
      sky: 0x3f8fe0, horizon: 0xbfe3f2, fog: 0xcfe4ee, fogDensity: 0.0009,
      sunColor: 0xfff2d8, sunIntensity: 2.8, sunDir: dir(0.28, 0.82, 0.32),
      hemiSky: 0xbfe0ff, hemiGround: 0x86a870, hemiIntensity: 0.75,
      cloud: 0xffffff, exposure: 1.0, stars: 0, waterTint: 0x3f9db0,
    },
    sunset: {
      sky: 0x5a6fb8, horizon: 0xff8a4d, fog: 0xe09a72, fogDensity: 0.0018,
      sunColor: 0xff7a33, sunIntensity: 2.0, sunDir: dir(-0.88, 0.14, 0.18),
      hemiSky: 0x8a9fd0, hemiGround: 0x6f6455, hemiIntensity: 0.45,
      cloud: 0xffb183, exposure: 1.05, stars: 0.05, waterTint: 0x5a7a84,
    },
    night: {
      sky: 0x0b1633, horizon: 0x23365e, fog: 0x1a273f, fogDensity: 0.0022,
      sunColor: 0xaac4f0, sunIntensity: 0.35, sunDir: dir(-0.38, 0.68, -0.42),
      hemiSky: 0x33477a, hemiGround: 0x1c2420, hemiIntensity: 0.25,
      cloud: 0x2a3a5c, exposure: 0.9, stars: 1, waterTint: 0x1c3048,
    },
  },
  summer: {
    sunrise: {
      sky: 0x6db3e8, horizon: 0xffd9a0, fog: 0xeed9b5, fogDensity: 0.0011,
      sunColor: 0xffc37d, sunIntensity: 2.4, sunDir: dir(0.88, 0.2, -0.1),
      hemiSky: 0xaed6f5, hemiGround: 0x8aa06a, hemiIntensity: 0.6,
      cloud: 0xfff0d0, exposure: 1.05, stars: 0, waterTint: 0x45a8b8,
    },
    midday: {
      sky: 0x2f8fe8, horizon: 0xc4ecf5, fog: 0xd8eef2, fogDensity: 0.00055,
      sunColor: 0xfff6e0, sunIntensity: 3.0, sunDir: dir(0.18, 0.92, 0.22),
      hemiSky: 0xcfeaff, hemiGround: 0x93aa6e, hemiIntensity: 0.8,
      cloud: 0xffffff, exposure: 1.0, stars: 0, waterTint: 0x2fa8c0,
    },
    sunset: {
      sky: 0x6678c8, horizon: 0xff954f, fog: 0xe8a678, fogDensity: 0.0012,
      sunColor: 0xff8438, sunIntensity: 2.2, sunDir: dir(-0.9, 0.16, 0.05),
      hemiSky: 0x9db1e0, hemiGround: 0x77705a, hemiIntensity: 0.5,
      cloud: 0xffc094, exposure: 1.05, stars: 0.04, waterTint: 0x3d8b96,
    },
    night: {
      sky: 0x08122e, horizon: 0x1d3260, fog: 0x16263f, fogDensity: 0.0016,
      sunColor: 0xb4cdf5, sunIntensity: 0.35, sunDir: dir(0.42, 0.72, -0.3),
      hemiSky: 0x3a5085, hemiGround: 0x20261e, hemiIntensity: 0.26,
      cloud: 0x273a5e, exposure: 0.92, stars: 1, waterTint: 0x173a52,
    },
  },
  autumn: {
    sunrise: {
      sky: 0x7d9cb8, horizon: 0xf0bd85, fog: 0xdcc0a0, fogDensity: 0.002,
      sunColor: 0xf5a65e, sunIntensity: 1.9, sunDir: dir(0.84, 0.14, -0.22),
      hemiSky: 0xa8bcd0, hemiGround: 0x8a7a5c, hemiIntensity: 0.5,
      cloud: 0xe8c8a8, exposure: 1.0, stars: 0, waterTint: 0x6a7d70,
    },
    midday: {
      sky: 0x6f9fc4, horizon: 0xc8d8dc, fog: 0xcfd8d2, fogDensity: 0.0018,
      sunColor: 0xffe8c4, sunIntensity: 2.2, sunDir: dir(0.3, 0.62, 0.4),
      hemiSky: 0xb8c8d4, hemiGround: 0x97855f, hemiIntensity: 0.6,
      cloud: 0xe8e4da, exposure: 0.98, stars: 0, waterTint: 0x5f7f78,
    },
    sunset: {
      sky: 0x5d6fa0, horizon: 0xe67f45, fog: 0xc99a78, fogDensity: 0.0022,
      sunColor: 0xff7434, sunIntensity: 1.8, sunDir: dir(-0.86, 0.1, 0.22),
      hemiSky: 0x8698bd, hemiGround: 0x6b5f4e, hemiIntensity: 0.42,
      cloud: 0xe8a078, exposure: 1.02, stars: 0.08, waterTint: 0x556e66,
    },
    night: {
      sky: 0x0d172e, horizon: 0x263754, fog: 0x1e2a3c, fogDensity: 0.0028,
      sunColor: 0xa9bfe8, sunIntensity: 0.35, sunDir: dir(-0.34, 0.64, 0.38),
      hemiSky: 0x354a72, hemiGround: 0x25211c, hemiIntensity: 0.24,
      cloud: 0x2d3d55, exposure: 0.88, stars: 1, waterTint: 0x22343a,
    },
  },
  winter: {
    sunrise: {
      sky: 0x8fb0d0, horizon: 0xf5d9b8, fog: 0xdfe4e8, fogDensity: 0.0024,
      sunColor: 0xffc490, sunIntensity: 1.7, sunDir: dir(0.9, 0.07, -0.12),
      hemiSky: 0xbdd2e6, hemiGround: 0xdfe6ea, hemiIntensity: 0.55,
      cloud: 0xf0e8dc, exposure: 1.02, stars: 0, waterTint: 0x7d9bb0,
    },
    midday: {
      sky: 0x9db8d8, horizon: 0xe3eef2, fog: 0xe2e9ec, fogDensity: 0.0016,
      sunColor: 0xfff0da, sunIntensity: 2.0, sunDir: dir(0.15, 0.34, 0.6),
      hemiSky: 0xcfe0ee, hemiGround: 0xe8eef0, hemiIntensity: 0.65,
      cloud: 0xf4f6f6, exposure: 1.03, stars: 0, waterTint: 0x86a8bc,
    },
    sunset: {
      sky: 0x6d84b4, horizon: 0xf79a68, fog: 0xd8c8bc, fogDensity: 0.0026,
      sunColor: 0xff8f4d, sunIntensity: 1.6, sunDir: dir(-0.9, 0.06, 0.18),
      hemiSky: 0x9db4cc, hemiGround: 0xd4dde2, hemiIntensity: 0.45,
      cloud: 0xefc0a0, exposure: 1.0, stars: 0.1, waterTint: 0x6d8b9e,
    },
    night: {
      sky: 0x0a1526, horizon: 0x223850, fog: 0x1c2c3e, fogDensity: 0.003,
      sunColor: 0xbdd2f2, sunIntensity: 0.35, sunDir: dir(0.36, 0.66, -0.4),
      hemiSky: 0x3d5578, hemiGround: 0x394650, hemiIntensity: 0.27,
      cloud: 0x2c3f58, exposure: 0.95, stars: 1, waterTint: 0x243c4e,
    },
  },
};

function makeCloudy(clear) {
  return {
    sky: dull(clear.sky, 0.32, 0.62),
    horizon: dull(clear.horizon, 0.38, 0.72),
    fog: dull(clear.fog, 0.5, 0.82),
    fogDensity: clear.fogDensity * 1.8,
    sunColor: dull(clear.sunColor, 0.45, 0.6),
    sunIntensity: clear.sunIntensity * 0.35,
    sunDir: { ...clear.sunDir },
    hemiSky: dull(clear.hemiSky, 0.35, 0.72),
    hemiGround: dull(clear.hemiGround, 0.45, 0.78),
    hemiIntensity: clear.hemiIntensity * 0.9,
    cloud: dull(clear.cloud, 0.18, 0.6),
    exposure: clear.exposure * 0.95,
    stars: 0,
    waterTint: dull(clear.waterTint, 0.35, 0.62),
  };
}

export const PALETTES = {};
for (const season of Object.keys(CLEAR_PALETTES)) {
  PALETTES[season] = {};
  for (const time of Object.keys(CLEAR_PALETTES[season])) {
    const clear = { ...CLEAR_PALETTES[season][time] };
    clear.sunDir = { ...clear.sunDir };
    PALETTES[season][time] = { clear, cloudy: makeCloudy(clear) };
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapRange(v, min, max) {
  const range = max - min;
  let w = (v - min) % range;
  if (w < 0) w += range;
  return min + w;
}

const SKY_VERTEX = /* glsl */ `
varying vec3 vWorldPos;
void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform vec3 sunDirection;
uniform vec3 sunColor;
varying vec3 vWorldPos;
void main() {
  vec3 dir = normalize(vWorldPos - cameraPosition);
  float h = pow(max(dir.y, 0.0), 0.55);
  vec3 col = mix(horizonColor, topColor, h);
  float sunAmount = max(dot(dir, normalize(sunDirection)), 0.0);
  col += sunColor * pow(sunAmount, 180.0) * 1.2;
  col += sunColor * pow(sunAmount, 6.0) * 0.15;
  float hazeBand = 1.0 - smoothstep(0.0, 0.16, abs(dir.y));
  col = mix(col, horizonColor, hazeBand * 0.25);
  col = mix(col, horizonColor, 1.0 - smoothstep(-0.18, 0.0, dir.y));
  gl_FragColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------

const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const TIMES = ['sunrise', 'midday', 'sunset', 'night'];
const WEATHERS = ['clear', 'cloudy'];

const CLOUD_COUNT = 42;
const CLOUD_WRAP = 650;
const STAR_COUNT = 900;
const PRECIP_COUNT = 1600;
const PRECIP_HALF_X = 65;
const PRECIP_HALF_Z = 65;
const PRECIP_MIN_Y = -5;
const PRECIP_HEIGHT = 70;

function paletteToState(raw) {
  return {
    sky: new THREE.Color(raw.sky),
    horizon: new THREE.Color(raw.horizon),
    fog: new THREE.Color(raw.fog),
    sunColor: new THREE.Color(raw.sunColor),
    hemiSky: new THREE.Color(raw.hemiSky),
    hemiGround: new THREE.Color(raw.hemiGround),
    cloud: new THREE.Color(raw.cloud),
    waterTint: new THREE.Color(raw.waterTint ?? 0xffffff),
    fogDensity: raw.fogDensity,
    sunIntensity: raw.sunIntensity,
    hemiIntensity: raw.hemiIntensity,
    exposure: raw.exposure ?? 1,
    stars: raw.stars ?? 0,
    sunDir: new THREE.Vector3(raw.sunDir.x, raw.sunDir.y, raw.sunDir.z).normalize(),
  };
}

export function createEnvironment(scene, renderer = null) {
  let season = 'spring';
  let timeOfDay = 'midday';
  let weather = 'clear';
  let targetState = paletteToState(PALETTES[season][timeOfDay][weather]);
  let currentState = paletteToState(PALETTES[season][timeOfDay][weather]);
  let elapsed = 0;
  let lastPrecipMode = 'none';
  let disposed = false;

  const group = new THREE.Group();
  group.name = 'environment';

  // Fog + background (created once).
  const backgroundColor = currentState.horizon.clone();
  scene.fog = new THREE.FogExp2(currentState.fog, currentState.fogDensity);
  scene.background = backgroundColor;

  // Lights go straight onto the scene (group is for dome/clouds/stars/precip).
  const hemi = new THREE.HemisphereLight(
    currentState.hemiSky, currentState.hemiGround, currentState.hemiIntensity,
  );
  hemi.name = 'hemi';
  const sun = new THREE.DirectionalLight(currentState.sunColor, currentState.sunIntensity);
  sun.name = 'sun';
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -95;
  sun.shadow.camera.right = 95;
  sun.shadow.camera.top = 95;
  sun.shadow.camera.bottom = -95;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 480;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 1.2;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(hemi);
  scene.add(sun);
  scene.add(sun.target);

  // Sky dome.
  const skyUniforms = {
    topColor: { value: currentState.sky.clone() },
    horizonColor: { value: currentState.horizon.clone() },
    sunDirection: { value: currentState.sunDir.clone() },
    sunColor: { value: currentState.sunColor.clone() },
  };
  const skyMaterial = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 16), skyMaterial);
  dome.name = 'skyDome';
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  group.add(dome);

  // Stars.
  const starRng = mulberry32(0x57a2);
  const starPositions = new Float32Array(STAR_COUNT * 3);
  for (let i = 0; i < STAR_COUNT; i++) {
    const y = starRng();
    const angle = starRng() * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    starPositions[i * 3] = Math.cos(angle) * r * 1300;
    starPositions[i * 3 + 1] = y * 1300;
    starPositions[i * 3 + 2] = Math.sin(angle) * r * 1300;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMaterial = new THREE.PointsMaterial({
    color: 0xffffff, size: 1.6, sizeAttenuation: false,
    transparent: true, opacity: 0, depthWrite: false, fog: false,
  });
  const stars = new THREE.Points(starGeometry, starMaterial);
  stars.name = 'stars';
  stars.frustumCulled = false;
  group.add(stars);

  // Clouds (instanced low-poly puffs drifting east, wrapping around focus).
  const cloudRng = mulberry32(987654321);
  const cloudData = [];
  for (let i = 0; i < CLOUD_COUNT; i++) {
    const sx = 34 + cloudRng() * 44;
    cloudData.push({
      dx: (cloudRng() * 2 - 1) * CLOUD_WRAP,
      dz: (cloudRng() * 2 - 1) * CLOUD_WRAP,
      y: 115 + cloudRng() * 75,
      sx,
      // Puffy, not discs (lead Pass-1 fix): height ≈ 45% of width.
      sy: sx * (0.38 + cloudRng() * 0.18),
      sz: sx * (0.55 + cloudRng() * 0.3),
      speed: 2 + cloudRng() * 3.5,
    });
  }
  const cloudGeometry = new THREE.SphereGeometry(1, 18, 12);
  // Unlit-ish puffs: standard material undersides shaded grey-green and
  // read as solid discs; emissive lift keeps them cloud-white.
  const cloudMaterial = new THREE.MeshStandardMaterial({
    color: currentState.cloud, roughness: 1,
    transparent: true, opacity: 0.88, flatShading: false,
    emissive: currentState.cloud, emissiveIntensity: 0.38,
  });
  const clouds = new THREE.InstancedMesh(cloudGeometry, cloudMaterial, CLOUD_COUNT);
  clouds.name = 'clouds';
  clouds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  clouds.frustumCulled = false;
  clouds.castShadow = false;
  clouds.receiveShadow = false;
  group.add(clouds);
  const _cloudM = new THREE.Matrix4();
  const _cloudP = new THREE.Vector3();
  const _cloudQ = new THREE.Quaternion();
  const _cloudS = new THREE.Vector3();

  // Precipitation (one Points cloud, restyled for rain vs snow).
  const precipRng = mulberry32(424242);
  const precipRel = new Float32Array(PRECIP_COUNT * 3);
  const precipPos = new Float32Array(PRECIP_COUNT * 3);
  for (let i = 0; i < PRECIP_COUNT; i++) {
    precipRel[i * 3] = (precipRng() - 0.5) * PRECIP_HALF_X * 2;
    precipRel[i * 3 + 1] = PRECIP_MIN_Y + precipRng() * PRECIP_HEIGHT;
    precipRel[i * 3 + 2] = (precipRng() - 0.5) * PRECIP_HALF_Z * 2;
  }
  precipPos.set(precipRel);
  const precipGeometry = new THREE.BufferGeometry();
  const precipAttribute = new THREE.BufferAttribute(precipPos, 3);
  precipAttribute.setUsage(THREE.DynamicDrawUsage);
  precipGeometry.setAttribute('position', precipAttribute);
  const precipMaterial = new THREE.PointsMaterial({
    color: 0xaac4de, size: 0.12, sizeAttenuation: true,
    transparent: true, opacity: 0.55, depthWrite: false,
  });
  const precip = new THREE.Points(precipGeometry, precipMaterial);
  precip.name = 'precipitation';
  precip.frustumCulled = false;
  precip.visible = false;
  group.add(precip);

  // --- Internal helpers ----------------------------------------------------

  function retarget() {
    targetState = paletteToState(PALETTES[season][timeOfDay][weather]);
  }

  function precipMode() {
    if (weather !== 'cloudy') return 'none';
    if (season === 'winter') return 'snow';
    if (season === 'spring' || season === 'autumn') return 'rain';
    return 'none'; // cloudy summer: warm overcast, no precipitation
  }

  function getSurface() {
    let grip = 1;
    let drag = 0;
    if (weather === 'cloudy') {
      if (season === 'winter') { grip = 0.55; drag = 0.35; }
      else if (season === 'spring' || season === 'autumn') { grip = 0.72; drag = 0.18; }
      else { grip = 0.92; drag = 0.05; }
    }
    return { grip, drag, precipitation: precipMode(), fogDensity: currentState.fogDensity };
  }

  function applyState() {
    hemi.color.copy(currentState.hemiSky);
    hemi.groundColor.copy(currentState.hemiGround);
    hemi.intensity = currentState.hemiIntensity;
    sun.color.copy(currentState.sunColor);
    sun.intensity = currentState.sunIntensity;
    scene.fog.color.copy(currentState.fog);
    scene.fog.density = currentState.fogDensity;
    backgroundColor.copy(currentState.horizon);
    skyUniforms.topColor.value.copy(currentState.sky);
    skyUniforms.horizonColor.value.copy(currentState.horizon);
    skyUniforms.sunDirection.value.copy(currentState.sunDir);
    skyUniforms.sunColor.value.copy(currentState.sunColor);
    cloudMaterial.color.copy(currentState.cloud);
    cloudMaterial.emissive.copy(currentState.cloud);
    // Night clouds should mostly vanish into the sky, not glow.
    cloudMaterial.emissiveIntensity = Math.max(0.02, Math.min(0.38, currentState.sunIntensity * 0.16));
    starMaterial.opacity = currentState.stars;
    if (renderer) renderer.toneMappingExposure = currentState.exposure;
  }

  function updatePrecipitation(dt, fx, fy, fz) {
    const mode = precipMode();
    if (mode === 'none') {
      precip.visible = false;
      lastPrecipMode = 'none';
      return;
    }
    precip.visible = true;
    if (mode !== lastPrecipMode) {
      if (mode === 'rain') {
        precipMaterial.color.setHex(0xaac4de);
        precipMaterial.size = 0.12;
        precipMaterial.opacity = 0.55;
      } else {
        precipMaterial.color.setHex(0xffffff);
        precipMaterial.size = 0.2;
        precipMaterial.opacity = 0.85;
      }
      precipMaterial.needsUpdate = true;
      lastPrecipMode = mode;
    }
    const fall = mode === 'rain' ? 26 : 3.2;
    const windX = mode === 'rain' ? -4 : 0;
    for (let i = 0; i < PRECIP_COUNT; i++) {
      const idx = i * 3;
      let rx = precipRel[idx] + windX * dt;
      let ry = precipRel[idx + 1] - fall * dt;
      let rz = precipRel[idx + 2];
      rx = wrapRange(rx, -PRECIP_HALF_X, PRECIP_HALF_X);
      ry = wrapRange(ry, PRECIP_MIN_Y, PRECIP_MIN_Y + PRECIP_HEIGHT);
      rz = wrapRange(rz, -PRECIP_HALF_Z, PRECIP_HALF_Z);
      precipRel[idx] = rx;
      precipRel[idx + 1] = ry;
      precipRel[idx + 2] = rz;
      let ox = rx;
      if (mode === 'snow') {
        ox += Math.sin(elapsed * 1.8 + i * 1.71) * 1.4;
        ox = wrapRange(ox, -PRECIP_HALF_X, PRECIP_HALF_X);
      }
      precipPos[idx] = fx + ox;
      precipPos[idx + 1] = fy + ry;
      precipPos[idx + 2] = fz + rz;
    }
    precipAttribute.needsUpdate = true;
  }

  // --- API -----------------------------------------------------------------

  function setSeason(s) {
    if (!SEASONS.includes(s)) return;
    season = s;
    retarget();
  }

  function setTimeOfDay(t) {
    if (!TIMES.includes(t)) return;
    timeOfDay = t;
    retarget();
  }

  function setWeather(w) {
    if (!WEATHERS.includes(w)) return;
    weather = w;
    retarget();
  }

  function update(dt, focus) {
    const safeDt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    elapsed += safeDt;
    const fx = focus && Number.isFinite(focus.x) ? focus.x : 0;
    const fy = focus && Number.isFinite(focus.y) ? focus.y : 0;
    const fz = focus && Number.isFinite(focus.z) ? focus.z : 0;

    // Smooth palette transition toward target.
    const k = safeDt > 0 ? 1 - Math.exp(-1.8 * safeDt) : 0;
    if (k > 0) {
      currentState.sky.lerp(targetState.sky, k);
      currentState.horizon.lerp(targetState.horizon, k);
      currentState.fog.lerp(targetState.fog, k);
      currentState.sunColor.lerp(targetState.sunColor, k);
      currentState.hemiSky.lerp(targetState.hemiSky, k);
      currentState.hemiGround.lerp(targetState.hemiGround, k);
      currentState.cloud.lerp(targetState.cloud, k);
      currentState.waterTint.lerp(targetState.waterTint, k);
      currentState.fogDensity += (targetState.fogDensity - currentState.fogDensity) * k;
      currentState.sunIntensity += (targetState.sunIntensity - currentState.sunIntensity) * k;
      currentState.hemiIntensity += (targetState.hemiIntensity - currentState.hemiIntensity) * k;
      currentState.exposure += (targetState.exposure - currentState.exposure) * k;
      currentState.stars += (targetState.stars - currentState.stars) * k;
      currentState.sunDir.lerp(targetState.sunDir, k);
      if (currentState.sunDir.lengthSq() < 1e-8) currentState.sunDir.copy(targetState.sunDir);
      else currentState.sunDir.normalize();
    }
    applyState();

    dome.position.set(fx, fy, fz);
    stars.position.set(fx, fy, fz);

    const sd = currentState.sunDir;
    sun.position.set(fx + sd.x * 260, fy + sd.y * 260, fz + sd.z * 260);
    sun.target.position.set(fx, fy, fz);
    sun.target.updateMatrixWorld();

    for (let i = 0; i < CLOUD_COUNT; i++) {
      const c = cloudData[i];
      c.dx = wrapRange(c.dx + c.speed * safeDt, -CLOUD_WRAP, CLOUD_WRAP);
      _cloudP.set(fx + c.dx, fy + c.y, fz + c.dz);
      _cloudS.set(c.sx, c.sy, c.sz);
      _cloudM.compose(_cloudP, _cloudQ, _cloudS);
      clouds.setMatrixAt(i, _cloudM);
    }
    clouds.instanceMatrix.needsUpdate = true;

    updatePrecipitation(safeDt, fx, fy, fz);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of materials) m.dispose();
      }
    });
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
    scene.remove(hemi);
    scene.remove(sun);
    scene.remove(sun.target);
    scene.remove(group);
    scene.fog = null;
    if (scene.background === backgroundColor) scene.background = null;
  }

  // Lay everything out coherently at the origin before the first frame.
  applyState();
  update(0, { x: 0, y: 0, z: 0 });

  return {
    group,
    sun,
    hemi,
    get season() { return season; },
    get timeOfDay() { return timeOfDay; },
    get weather() { return weather; },
    setSeason,
    setTimeOfDay,
    setWeather,
    getSurface,
    // Live sun picture for the low-sun glare (sunGlare.js): direction
    // TOWARD the sun plus its current (weather-dulled, mid-transition
    // lerped) intensity. A fresh copy each call — callers may not
    // mutate the sky by holding onto it.
    getSun: () => ({
      dir: { x: currentState.sunDir.x, y: currentState.sunDir.y, z: currentState.sunDir.z },
      intensity: currentState.sunIntensity,
    }),
    getExposure: () => currentState.exposure,
    update,
    dispose,
  };
}
