// Blazeroads terrain (src/world/terrain.js) — imports three.
// Seeded value-noise terrain streamed in 100 m chunks around the focus,
// blended flat near the road centreline. Height and colour are pure
// functions of world (x,z) (plus biome/season params), so chunks tile
// seamlessly and setSeason() only recolours stored per-vertex data.
//
// Road API consumed (duck-typed, see ../contracts.js):
//   road.nearest(x, z, hintS?) -> {s, x, y, z, heading, lat, dist}
//   road.widthAt(s) -> halfWidth (m)
//   road.sampleAt(s) -> {…, y, …}   (fallback only)
//
// RNG API consumed (see ../contracts.js, ./rng.js):
//   createRNG(seed) -> {next, range, fork, …}, hashSeed(seed) -> uint32

import * as THREE from 'three';
import { createRNG, hashSeed } from './rng.js';
import { bridgeDepthAt } from './bridges.js';

const SEGMENTS = 20; // PlaneGeometry segments per chunk edge (21x21 verts)
const MAX_BUILD_PER_UPDATE = 2; // time-sliced chunk streaming budget
const WATER_SIZE = 3000;
const ROAD_GUARD_DIST = 80; // beyond this, heightAt returns raw base height
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const BIOMES = ['hills', 'offworld'];
const SEASON_SET = new Set(SEASONS);
const BIOME_SET = new Set(BIOMES);

// ---------------------------------------------------------------------------
// Biome parameters
// ---------------------------------------------------------------------------
// amp        half-range (m) of the rolling fbm component: base height is
//            roughly +/-amp before the ridged extra.
// ridge      0..1 weight of the sharper ridged component added on top.
// baseFreq   noise-space per metre for the lowest octave (1/220 => a
//            220 m wavelength fundamental; octaves refine it).
// waterLevel y (m) of the shared water plane for this biome.
// snowLine   altitude (m) where winter snow / frost caps take over.
// patchFreq  world frequency of the low-frequency patchiness noise that
//            drives grass/ground colour variation.
// seasons[*] hex colours: low/mid/high = ground colour ramp by patch
//            noise, peak = high-altitude tint, accent = patch accent
//            (russet in autumn, bright mineral otherwise), rock/rockDark
//            by slope, sand = shoreline, snow = caps, water = plane tint.
export const BIOME_PARAMS = {
  hills: {
    amp: 11,
    ridge: 0.25,
    baseFreq: 1 / 220,
    waterLevel: -3.5,
    octaves: 5,
    lacunarity: 2,
    gain: 0.5,
    ridgeOctaves: 4,
    ridgeFreqScale: 1.7,
    ridgeAmp: 1.25,
    patchFreq: 1 / 75,
    snowLine: 8,
    waterColor: 0x2f6f9a,
    seasons: {
      spring: {
        low: 0x3f9c36, mid: 0x6cbc4c, high: 0x9fd06a, peak: 0x8a9a68,
        accent: 0x7fc85e, rock: 0x8d847a, rockDark: 0x655e57,
        sand: 0xdec691, snow: 0xf3f7fa, water: 0x4a97c4,
      },
      summer: {
        low: 0x2f7028, mid: 0x59893d, high: 0x90a855, peak: 0x9a8767,
        accent: 0xa8a052, rock: 0x8d847a, rockDark: 0x655e57,
        sand: 0xdcc48e, snow: 0xf3f7fa, water: 0x2f6f9a,
      },
      autumn: {
        low: 0x516f2b, mid: 0x8c8a35, high: 0xc9963e, peak: 0xa07a4e,
        accent: 0xa95f31, rock: 0x8d847a, rockDark: 0x655e57,
        sand: 0xdcc48e, snow: 0xf3f7fa, water: 0x3d728c,
      },
      winter: {
        low: 0x6d7f56, mid: 0xaebfab, high: 0xe8eff4, peak: 0xf3f7fa,
        accent: 0xcdd8cf, rock: 0x847c74, rockDark: 0x5d574f,
        sand: 0xcfc19f, snow: 0xf5f8fb, water: 0x7cabbf,
      },
    },
  },
  offworld: {
    amp: 17,
    ridge: 0.55,
    baseFreq: 1 / 160,
    waterLevel: -5,
    octaves: 5,
    lacunarity: 2.05,
    gain: 0.55,
    ridgeOctaves: 5,
    ridgeFreqScale: 2.1,
    ridgeAmp: 1.25,
    patchFreq: 1 / 60,
    snowLine: 10,
    waterColor: 0x115e63,
    seasons: {
      spring: {
        low: 0x1f7f71, mid: 0xba6238, high: 0x7a5370, peak: 0xd9b193,
        accent: 0x39b8a6, rock: 0x6a545e, rockDark: 0x483a44,
        sand: 0xbfae9d, snow: 0xe9e4ef, water: 0x166f68,
      },
      summer: {
        low: 0x1a6a5f, mid: 0xa9502f, high: 0x65455f, peak: 0xc99e7c,
        accent: 0x2b968a, rock: 0x6a545e, rockDark: 0x483a44,
        sand: 0xb7a58e, snow: 0xe4deeb, water: 0x115e63,
      },
      autumn: {
        low: 0x2a6d5f, mid: 0xb06a3e, high: 0x83546e, peak: 0xd9a86f,
        accent: 0xc98a3d, rock: 0x66505a, rockDark: 0x443642,
        sand: 0xc2ab8d, snow: 0xeee6e2, water: 0x186a66,
      },
      winter: {
        low: 0x3d7a70, mid: 0x936858, high: 0x7f6f7e, peak: 0xe8e2ec,
        accent: 0x9fc4bb, rock: 0x60525c, rockDark: 0x423842,
        sand: 0xaeb8ad, snow: 0xf0ecf5, water: 0x3d8b8a,
      },
    },
  },
};

// ---------------------------------------------------------------------------
// Small math helpers
// ---------------------------------------------------------------------------

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Smoothstep on [edge0, edge1]; 0 below, 1 above, cubic Hermite between. */
export function smoothstep(edge0, edge1, x) {
  if (!(edge1 > edge0)) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function normalizeSeason(season, fallback = 'summer') {
  let v = typeof season === 'string' ? season.trim().toLowerCase() : '';
  if (v === 'fall') v = 'autumn';
  return SEASON_SET.has(v) ? v : fallback;
}

function normalizeBiome(biome, fallback = 'hills') {
  const v = typeof biome === 'string' ? biome.trim().toLowerCase() : '';
  return BIOME_SET.has(v) ? v : fallback;
}

// ---------------------------------------------------------------------------
// Seeded value noise 2D + fbm
// ---------------------------------------------------------------------------
// makeNoise2D(seed) returns noise2d(x, z) -> [0, 1): value noise on the
// integer lattice with smoothstep (cubic) interpolation. It is a pure
// function of (x, z) and the seed, hence seamless across chunks. The
// returned function carries .fbm(x, z, octaves, lacunarity, gain),
// .sample/.noise aliases, and .seedU32 for inspection.

function fallbackHashSeed(value) {
  const s = String(value ?? '1337');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function resolveSeedU32(seed) {
  try {
    const u = hashSeed(seed ?? 1337) >>> 0;
    if (Number.isFinite(u)) return u;
  } catch {
    // fall through to the local FNV hash
  }
  return fallbackHashSeed(seed ?? 1337);
}

export function makeNoise2D(seed) {
  const seedU32 = resolveSeedU32(seed);

  function lattice(ix, iz) {
    let h = seedU32;
    h ^= Math.imul(ix | 0, 0x27d4eb2d);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h ^= Math.imul(iz | 0, 0x165667b1);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function noise2d(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return 0.5;
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const v00 = lattice(ix, iz);
    const v10 = lattice(ix + 1, iz);
    const v01 = lattice(ix, iz + 1);
    const v11 = lattice(ix + 1, iz + 1);
    const top = v00 + (v10 - v00) * ux;
    const bottom = v01 + (v11 - v01) * ux;
    return top + (bottom - top) * uz;
  }

  noise2d.seedU32 = seedU32;
  noise2d.seed = seedU32;
  noise2d.noise = noise2d;
  noise2d.sample = noise2d;
  noise2d.fbm = (x, y, octaves, lacunarity, gain) =>
    fbmFrom(noise2d, x, y, octaves, lacunarity, gain);
  return noise2d;
}

/**
 * Normalised fbm over a [0,1] noise function: weighted sum of octaves
 * divided by the weight sum, so the result stays in [0,1] (~0.5 mean).
 * Signature: fbmFrom(noise, x, y, octaves=4, lacunarity=2, gain=0.5);
 * an options object {octaves, lacunarity, gain} is also accepted.
 */
export function fbmFrom(noiseFn, x, y, octaves = 4, lacunarity = 2, gain = 0.5) {
  let sample = noiseFn;
  if (sample && typeof sample !== 'function') {
    sample = sample.sample || sample.noise || sample.noise2d || null;
  }
  if (typeof sample !== 'function') return 0.5;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 0.5;

  if (octaves && typeof octaves === 'object') {
    const o = octaves;
    octaves = o.octaves ?? o.layers ?? 4;
    lacunarity = o.lacunarity ?? 2;
    gain = o.gain ?? 0.5;
  }
  let layers = Math.floor(Number(octaves));
  if (!Number.isFinite(layers) || layers < 1) layers = 1;
  if (layers > 12) layers = 12;
  let lac = Number(lacunarity);
  if (!Number.isFinite(lac) || lac <= 0) lac = 2;
  let g = Number(gain);
  if (!Number.isFinite(g) || g < 0) g = 0.5;
  if (g > 0.999) g = 0.999;

  let amp = 1;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < layers; i++) {
    const v = sample(x * freq, y * freq);
    sum += amp * (Number.isFinite(v) ? v : 0.5);
    norm += amp;
    amp *= g;
    freq *= lac;
  }
  return clamp01(sum / norm);
}

export const fbm = fbmFrom;

// ---------------------------------------------------------------------------
// Colour (pure helper + internal hot-loop writer)
// ---------------------------------------------------------------------------
// Palettes above are sRGB hex. Vertex colours are stored in three.js
// working (linear-srgb) space, so hex is converted once to linear here.
// colorForHeightSlope(h, slope, noiseVal, season, biome) -> [r,g,b] in
// 0..1 (linear-srgb), where slope is rise/run (0 = flat), noiseVal is the
// 0..1 patchiness noise, and season/biome are the contract strings.
// An options object {height|h, slope, noiseVal|noise, season, biome}
// is also accepted as the single argument.

const hexLinearCache = new Map();

function hexToLinear(hex) {
  let c = hexLinearCache.get(hex);
  if (c) return c;
  const toLin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const n = Number(hex) >>> 0;
  c = [
    toLin(((n >> 16) & 255) / 255),
    toLin(((n >> 8) & 255) / 255),
    toLin((n & 255) / 255),
  ];
  hexLinearCache.set(hex, c);
  return c;
}

// LINEAR_PALETTES[biome][season][key] -> [r,g,b] linear, built once.
const LINEAR_PALETTES = {};
for (const biomeName of BIOMES) {
  LINEAR_PALETTES[biomeName] = {};
  for (const seasonName of SEASONS) {
    const src = BIOME_PARAMS[biomeName].seasons[seasonName];
    const lin = {};
    for (const key of Object.keys(src)) lin[key] = hexToLinear(src[key]);
    LINEAR_PALETTES[biomeName][seasonName] = lin;
  }
}

function blend3(c, target, t) {
  if (t <= 0 || !target) return;
  const s = 1 - t;
  c[0] = c[0] * s + target[0] * t;
  c[1] = c[1] * s + target[1] * t;
  c[2] = c[2] * s + target[2] * t;
}

// Writes one vertex colour into out[offset..offset+2]; no allocation
// beyond a single small [r,g,b] scratch array.
function writeColor(out, offset, h, slope, noiseVal, season, biome) {
  const biomeName = BIOME_PARAMS[biome] ? biome : 'hills';
  const bp = BIOME_PARAMS[biomeName];
  const seasonName = bp.seasons[season] ? season : 'summer';
  const pal = LINEAR_PALETTES[biomeName][seasonName];

  const hh = Number.isFinite(h) ? h : 0;
  const sl = Number.isFinite(slope) ? Math.max(0, slope) : 0;
  const nv = clamp01(Number.isFinite(noiseVal) ? noiseVal : 0.5);

  // Ground ramp by patch noise (winter hills: smoothed threshold so
  // dormant grass peeks through between snowfields).
  const groundT =
    biomeName === 'hills' && seasonName === 'winter'
      ? smoothstep(0.28, 0.72, nv)
      : nv * nv * (3 - 2 * nv);
  let c;
  if (groundT < 0.5) {
    const t = groundT * 2;
    c = [lerp(pal.low[0], pal.mid[0], t), lerp(pal.low[1], pal.mid[1], t), lerp(pal.low[2], pal.mid[2], t)];
  } else {
    const t = (groundT - 0.5) * 2;
    c = [lerp(pal.mid[0], pal.high[0], t), lerp(pal.mid[1], pal.high[1], t), lerp(pal.mid[2], pal.high[2], t)];
  }

  if (biomeName === 'hills') {
    // Russet patches in autumn; a gentle dry/bright accent otherwise.
    const accentT =
      seasonName === 'autumn'
        ? smoothstep(0.66, 0.9, nv) * 0.55
        : smoothstep(0.78, 0.95, nv) * 0.22;
    blend3(c, pal.accent, accentT);
    blend3(c, pal.peak, smoothstep(bp.amp * 0.55, bp.amp * 1.05, hh) * 0.45);
  } else {
    // Teal mineral valleys low down, rusty-purple ramp, pale peaks.
    blend3(c, pal.low, (1 - smoothstep(bp.waterLevel + 0.5, bp.amp * 0.28, hh)) * 0.55);
    blend3(c, pal.peak, smoothstep(bp.amp * 0.18, bp.amp * 0.88, hh) * 0.65);
    blend3(c, pal.accent, smoothstep(0.74, 0.94, nv) * 0.35);
  }

  // Shoreline sand just above water level (less on steep banks).
  const sandTop = bp.waterLevel + (biomeName === 'hills' ? 1.35 : 1.9);
  if (hh < sandTop) {
    let sandT = 1 - smoothstep(bp.waterLevel + 0.12, sandTop, hh);
    sandT *= 1 - smoothstep(0.55, 1.1, sl) * 0.45;
    blend3(c, pal.sand, sandT);
  }

  // Rock by slope (and a little by altitude); snow sheds off steep faces.
  const rockT = Math.max(
    smoothstep(0.32, 0.88, sl),
    smoothstep(bp.amp * 0.62, bp.amp * 1.02, hh) * 0.38,
  );
  if (rockT > 0) {
    const shade = clamp01(0.15 + sl * 0.5 + (nv - 0.5) * 0.3);
    blend3(
      c,
      [
        lerp(pal.rock[0], pal.rockDark[0], shade),
        lerp(pal.rock[1], pal.rockDark[1], shade),
        lerp(pal.rock[2], pal.rockDark[2], shade),
      ],
      rockT,
    );
  }

  // Snow / frost caps: lowered snowline in winter, rare caps otherwise.
  const snowLine = bp.snowLine + (seasonName === 'winter' ? 0 : biomeName === 'hills' ? 3.5 : 4.5);
  const snowT =
    smoothstep(snowLine - 1.8, snowLine + 2.4, hh) *
    (1 - rockT * 0.72) *
    (seasonName === 'winter' ? 0.96 : 0.85);
  blend3(c, pal.snow, snowT);

  // Darken submerged ground with depth (seen through the water plane).
  if (hh < bp.waterLevel) {
    const mul = 1 - clamp01((bp.waterLevel - hh) / 5) * 0.38;
    c[0] *= mul; c[1] *= mul; c[2] *= mul;
  }

  out[offset] = clamp01(c[0]);
  out[offset + 1] = clamp01(c[1]);
  out[offset + 2] = clamp01(c[2]);
}

export function colorForHeightSlope(h, slope, noiseVal, season, biome) {
  if (h && typeof h === 'object') {
    biome = h.biome;
    season = h.season;
    noiseVal = h.noiseVal ?? h.noise ?? h.value ?? 0.5;
    slope = h.slope ?? h.gradient ?? 0;
    h = h.height ?? h.h ?? h.y ?? 0;
  }
  // Tolerate the (biome, season) argument order being swapped.
  if (
    typeof season === 'string' && BIOME_SET.has(season.trim().toLowerCase()) &&
    typeof biome === 'string' && SEASON_SET.has(biome.trim().toLowerCase())
  ) {
    const tmp = season; season = biome; biome = tmp;
  }
  const out = [0, 0, 0];
  writeColor(out, 0, h, slope, noiseVal, normalizeSeason(season), normalizeBiome(biome));
  return out;
}

export const colorFor = colorForHeightSlope;

// ---------------------------------------------------------------------------
// Terrain factory
// ---------------------------------------------------------------------------

export function createTerrain(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const road = opts.road ?? null;
  const rawSeed = opts.seed ?? road?.seed ?? 1337;
  const seedU32 = resolveSeedU32(rawSeed);
  const chunkSize =
    Number.isFinite(opts.chunkSize) && opts.chunkSize > 0 ? opts.chunkSize : 100;
  const radiusChunks = Number.isFinite(opts.radiusChunks)
    ? Math.max(0, Math.floor(opts.radiusChunks))
    : 3;

  let currentBiome = normalizeBiome(opts.biome, 'hills');
  let currentSeason = normalizeSeason(opts.season, 'summer');
  let currentParams = BIOME_PARAMS[currentBiome];
  let disposed = false;
  let lastHintS = 0; // cached road.nearest() hint (also exposed below)

  // Independent noise streams: rolling base, ridged extra, colour patch.
  const baseNoise = makeNoise2D(seedU32);
  const ridgeNoise = makeNoise2D((seedU32 ^ 0x9e3779b9) >>> 0);
  const patchNoise = makeNoise2D((seedU32 ^ 0x85ebca6b) >>> 0);

  // Seeded spatial offset for the ridged component (decorrelates it
  // from the rolling component), via the contract RNG when available.
  let ridgeOffsetX = 1731.7;
  let ridgeOffsetZ = -947.3;
  try {
    const rng = createRNG(rawSeed);
    const src = rng && typeof rng.fork === 'function' ? rng.fork('terrain-ridge') : rng;
    if (src && typeof src.range === 'function') {
      ridgeOffsetX = src.range(-4096, 4096);
      ridgeOffsetZ = src.range(-4096, 4096);
    }
  } catch {
    // keep the literal defaults above
  }

  // --- heights ----------------------------------------------------------

  function baseHeightAt(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
    const p = currentParams;
    const f = fbmFrom(baseNoise, x * p.baseFreq, z * p.baseFreq, p.octaves, p.lacunarity, p.gain);
    let h = (f - 0.5) * 2 * p.amp;
    if (p.ridge > 0) {
      const rf = p.baseFreq * (p.ridgeFreqScale ?? 1.8);
      const r = fbmFrom(
        ridgeNoise,
        x * rf + ridgeOffsetX,
        z * rf + ridgeOffsetZ,
        p.ridgeOctaves ?? 4,
        p.lacunarity,
        p.gain,
      );
      let ridged = 1 - Math.abs(r * 2 - 1);
      ridged *= ridged;
      h += p.ridge * (ridged - 0.45) * (p.ridgeAmp ?? 1.25) * p.amp;
    }
    return h;
  }

  function heightAt(x, z) {
    const base = baseHeightAt(x, z);
    if (!road || typeof road.nearest !== 'function') return base;

    let n = null;
    try {
      n = road.nearest(x, z, lastHintS);
    } catch {
      return base;
    }
    if (!n || typeof n !== 'object') return base;
    if (Number.isFinite(n.s)) lastHintS = n.s;

    let d = Number.isFinite(n.dist) ? Math.abs(n.dist) : NaN;
    if (!Number.isFinite(d) && Number.isFinite(n.x) && Number.isFinite(n.z)) {
      d = Math.hypot(x - n.x, z - n.z);
    }
    // Guard: no reliable road nearby -> raw terrain.
    if (!Number.isFinite(d) || d > ROAD_GUARD_DIST) return base;

    let roadY = Number.isFinite(n.y) ? n.y : NaN;
    if (!Number.isFinite(roadY) && typeof road.sampleAt === 'function' && Number.isFinite(n.s)) {
      try {
        roadY = road.sampleAt(n.s)?.y;
      } catch {
        roadY = NaN;
      }
    }
    if (!Number.isFinite(roadY)) roadY = 0;

    let halfW = 5;
    if (typeof road.widthAt === 'function' && Number.isFinite(n.s)) {
      try {
        const w = road.widthAt(n.s);
        if (Number.isFinite(w) && w > 0) halfW = w;
      } catch {
        // keep default half width
      }
    }

    // Flat corridor at road height (+0.02 crown), fully blended to the
    // raw terrain by halfW+42; the blend itself flattens amplitude near
    // the road gradient-wise.
    const w = smoothstep(halfW + 3, halfW + 42, d);
    let h;
    if (w <= 0) h = roadY + 0.02;
    else if (w >= 1) h = base;
    else {
      const roadH = roadY + 0.02;
      h = roadH + (base - roadH) * w;
    }

    // Bridges (bridges.js): over a span the road leaves the ground —
    // the corridor beside the deck falls away into a gorge whose
    // floor is the bridge's depth profile at this s, reached over a
    // short cliff just outside the parapet line, then fading back to
    // the raw hillside far along the valley (by the guard distance
    // the fade is complete, so the raw-terrain return stays seamless).
    // The deck strip itself (|lat| within the corridor) is untouched,
    // so the road mesh still sits on its ribbon; the view's piers and
    // river read the same depth profile.
    if (Number.isFinite(n.s)) {
      let depthNow = 0;
      try {
        depthNow = bridgeDepthAt(n.s, road.seed ?? seedU32);
      } catch {
        depthNow = 0;
      }
      if (depthNow > 0.05) {
        const cliff = smoothstep(halfW + 0.8, halfW + 8, d);
        const farFade = 1 - smoothstep(48, 80, d);
        const k = cliff * farFade;
        if (k > 0) {
          const gorgeFloor = roadY - depthNow + (base - roadY) * 0.12;
          h += (gorgeFloor - h) * k;
        }
      }
    }
    return h;
  }

  function patchNoiseAt(x, z) {
    const f = currentParams.patchFreq ?? 1 / 70;
    return fbmFrom(patchNoise, x * f, z * f, 3, 2, 0.5);
  }

  // --- scene objects ------------------------------------------------------

  const group = new THREE.Group();
  group.name = 'terrain';

  // Real PBR detail (Poly Haven CC0 grass, 1024px webp): repeating normal
  // grain over the vertex-coloured macro landscape. Loaded async; the
  // material gains it when ready (no visible pop-in beyond detail).
  const detailTex = new THREE.TextureLoader().load('/textures/grass/nor_gl_2k.webp', (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(26, 26);
    t.anisotropy = 4;
  });
  detailTex.wrapS = detailTex.wrapT = THREE.RepeatWrapping;
  detailTex.repeat.set(26, 26);
  const terrainMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
  });
  terrainMaterial.normalMap = detailTex;
  terrainMaterial.normalScale = new THREE.Vector2(0.4, 0.4);
  terrainMaterial.name = 'terrainMaterial';

  const waterGeometry = new THREE.PlaneGeometry(WATER_SIZE, WATER_SIZE);
  waterGeometry.rotateX(-Math.PI / 2);
  const waterNormal = new THREE.TextureLoader().load('/textures/grass/nor_gl_2k.webp');
  waterNormal.wrapS = waterNormal.wrapT = THREE.RepeatWrapping;
  waterNormal.repeat.set(60, 60);
  const waterMaterial = new THREE.MeshStandardMaterial({
    color: 0x2f6f9a,
    transparent: true,
    opacity: 0.82,
    roughness: 0.22,
    metalness: 0.05,
    normalMap: waterNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
  });
  const waterMesh = new THREE.Mesh(waterGeometry, waterMaterial);
  waterMesh.name = 'terrainWater';
  waterMesh.position.set(0, currentParams.waterLevel, 0);
  group.add(waterMesh);

  function syncWater() {
    const bp = currentParams;
    const hex = bp.seasons?.[currentSeason]?.water ?? bp.waterColor ?? 0x2f6f9a;
    waterMaterial.color.setHex(hex);
    waterMesh.position.y = bp.waterLevel;
  }
  syncWater();

  // --- chunk pool -----------------------------------------------------------

  const chunks = new Map(); // `${cx},${cz}` -> Mesh
  const pending = []; // [{cx, cz, key, dist2}] nearest-first queue
  const pendingKeys = new Set();

  const vertsPerChunk = (SEGMENTS + 1) * (SEGMENTS + 1);
  const scratchGrid = new Float32Array(vertsPerChunk);
  const scratchIx = new Uint8Array(vertsPerChunk);
  const scratchIz = new Uint8Array(vertsPerChunk);

  function recolorChunk(mesh) {
    const data = mesh.userData;
    const colorAttr = mesh.geometry?.attributes?.color;
    if (!data || !colorAttr) return;
    const arr = colorAttr.array;
    const { heights, noiseVals, slopes } = data;
    for (let i = 0; i < data.vertexCount; i++) {
      writeColor(arr, i * 3, heights[i], slopes[i], noiseVals[i], currentSeason, currentBiome);
    }
    colorAttr.needsUpdate = true;
  }

  function buildChunk(cx, cz) {
    const centerX = (cx + 0.5) * chunkSize;
    const centerZ = (cz + 0.5) * chunkSize;

    const geometry = new THREE.PlaneGeometry(chunkSize, chunkSize, SEGMENTS, SEGMENTS);
    geometry.rotateX(-Math.PI / 2);
    const posAttr = geometry.attributes.position;
    const vertexCount = posAttr.count;
    const colors = new Float32Array(vertexCount * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const heights = new Float32Array(vertexCount);
    const noiseVals = new Float32Array(vertexCount);
    const slopes = new Float32Array(vertexCount);
    const cell = chunkSize / SEGMENTS;

    for (let i = 0; i < vertexCount; i++) {
      const lx = posAttr.getX(i);
      const lz = posAttr.getZ(i);
      const wx = centerX + lx;
      const wz = centerZ + lz;
      const h = heightAt(wx, wz);
      posAttr.setY(i, h);
      heights[i] = h;
      noiseVals[i] = patchNoiseAt(wx, wz);
      const ix = clamp(Math.round((lx / chunkSize + 0.5) * SEGMENTS), 0, SEGMENTS);
      const iz = clamp(Math.round((lz / chunkSize + 0.5) * SEGMENTS), 0, SEGMENTS);
      scratchIx[i] = ix;
      scratchIz[i] = iz;
      scratchGrid[iz * (SEGMENTS + 1) + ix] = h;
    }

    const stride = SEGMENTS + 1;
    for (let i = 0; i < vertexCount; i++) {
      const ix = scratchIx[i];
      const iz = scratchIz[i];
      const row = iz * stride;
      let dhdx;
      if (ix <= 0) dhdx = (scratchGrid[row + 1] - scratchGrid[row]) / cell;
      else if (ix >= SEGMENTS) dhdx = (scratchGrid[row + SEGMENTS] - scratchGrid[row + SEGMENTS - 1]) / cell;
      else dhdx = (scratchGrid[row + ix + 1] - scratchGrid[row + ix - 1]) / (2 * cell);
      let dhdz;
      if (iz <= 0) dhdz = (scratchGrid[stride + ix] - scratchGrid[ix]) / cell;
      else if (iz >= SEGMENTS) {
        const a = (SEGMENTS - 1) * stride + ix;
        const b = SEGMENTS * stride + ix;
        dhdz = (scratchGrid[b] - scratchGrid[a]) / cell;
      } else {
        dhdz = (scratchGrid[row + stride + ix] - scratchGrid[row - stride + ix]) / (2 * cell);
      }
      const slope = Math.sqrt(dhdx * dhdx + dhdz * dhdz);
      slopes[i] = slope;
      writeColor(colors, i * 3, heights[i], slope, noiseVals[i], currentSeason, currentBiome);
    }

    posAttr.needsUpdate = true;
    geometry.computeVertexNormals();

    const mesh = new THREE.Mesh(geometry, terrainMaterial);
    mesh.name = `terrain_${cx}_${cz}`;
    mesh.position.set(centerX, 0, centerZ);
    mesh.receiveShadow = true;
    mesh.userData = {
      cx,
      cz,
      key: `${cx},${cz}`,
      centerX,
      centerZ,
      heights,
      noiseVals,
      slopes,
      vertexCount,
      positionCount: vertexCount,
    };
    group.add(mesh);
    chunks.set(mesh.userData.key, mesh);
    return mesh;
  }

  function removeChunk(key) {
    const mesh = chunks.get(key);
    if (!mesh) return;
    chunks.delete(key);
    group.remove(mesh);
    mesh.geometry?.dispose();
  }

  // --- streaming update -----------------------------------------------------

  function update(focusX, focusZ, focusS) {
    if (disposed) return;
    // Tolerate an object form: update({x, z, s}).
    if (focusX && typeof focusX === 'object') {
      focusS = focusX.s ?? focusX.focusS ?? focusS;
      focusZ = focusX.z;
      focusX = focusX.x;
    }
    if (!Number.isFinite(focusX) || !Number.isFinite(focusZ)) return;
    if (Number.isFinite(focusS)) lastHintS = focusS;

    const focusCx = Math.floor(focusX / chunkSize);
    const focusCz = Math.floor(focusZ / chunkSize);
    const cheby = (cx, cz) => Math.max(Math.abs(cx - focusCx), Math.abs(cz - focusCz));

    // Drop tiles beyond radius+1 (one-tile hysteresis against thrash).
    if (chunks.size > 0) {
      for (const [key, mesh] of Array.from(chunks.entries())) {
        if (cheby(mesh.userData.cx, mesh.userData.cz) > radiusChunks + 1) removeChunk(key);
      }
    }

    // Prune queued tiles that fell out of the desired radius.
    for (let i = pending.length - 1; i >= 0; i--) {
      const e = pending[i];
      if (cheby(e.cx, e.cz) > radiusChunks) {
        pending.splice(i, 1);
        pendingKeys.delete(e.key);
      }
    }

    // Enqueue missing tiles in the desired (square) radius.
    for (let dz = -radiusChunks; dz <= radiusChunks; dz++) {
      for (let dx = -radiusChunks; dx <= radiusChunks; dx++) {
        const cx = focusCx + dx;
        const cz = focusCz + dz;
        const key = `${cx},${cz}`;
        if (chunks.has(key) || pendingKeys.has(key)) continue;
        const tx = (cx + 0.5) * chunkSize - focusX;
        const tz = (cz + 0.5) * chunkSize - focusZ;
        pending.push({ cx, cz, key, dist2: tx * tx + tz * tz });
        pendingKeys.add(key);
      }
    }

    // Nearest first; build at most MAX_BUILD_PER_UPDATE per call.
    pending.sort((a, b) => a.dist2 - b.dist2 || (a.key < b.key ? -1 : 1));
    let built = 0;
    while (built < MAX_BUILD_PER_UPDATE && pending.length > 0) {
      const e = pending.shift();
      pendingKeys.delete(e.key);
      if (chunks.has(e.key) || cheby(e.cx, e.cz) > radiusChunks) continue;
      buildChunk(e.cx, e.cz);
      built++;
    }

    // Water plane follows the focus, snapped to the chunk grid.
    waterMesh.position.x = (focusCx + 0.5) * chunkSize;
    waterMesh.position.z = (focusCz + 0.5) * chunkSize;
    waterMesh.position.y = currentParams.waterLevel;
  }

  // --- season / biome / dispose --------------------------------------------

  function setSeason(season) {
    const next = normalizeSeason(season, currentSeason);
    if (next === currentSeason) return;
    currentSeason = next;
    if (disposed) return;
    syncWater();
    for (const mesh of chunks.values()) recolorChunk(mesh);
  }

  function setBiome(biome) {
    const next = normalizeBiome(biome, currentBiome);
    const changed = next !== currentBiome;
    currentBiome = next;
    currentParams = BIOME_PARAMS[next];
    syncWater();
    if (!changed || disposed) return;
    // Heights change with the biome: drop the pool (geometry disposed);
    // the next update() calls rebuild nearest-first under the build cap.
    for (const key of Array.from(chunks.keys())) removeChunk(key);
    pending.length = 0;
    pendingKeys.clear();
  }

  function disposeTerrain() {
    if (disposed) return;
    disposed = true;
    for (const mesh of chunks.values()) mesh.geometry?.dispose();
    chunks.clear();
    pending.length = 0;
    pendingKeys.clear();
    waterGeometry.dispose();
    waterMaterial.dispose();
    terrainMaterial.dispose();
    group.clear();
  }

  syncWater();

  const terrain = {
    group,
    water: waterMesh,
    chunks,
    update,
    heightAt,
    baseHeightAt,
    setSeason,
    setBiome,
    dispose: disposeTerrain,
    seed: seedU32,
    chunkSize,
    radiusChunks,
    get biome() { return currentBiome; },
    get season() { return currentSeason; },
    get waterLevel() { return currentParams.waterLevel; },
    get hintS() { return lastHintS; },
    _internal: {
      get hintS() { return lastHintS; },
      get pendingCount() { return pending.length; },
      noise2D: baseNoise,
      ridgeNoise,
      patchNoise,
    },
  };
  return terrain;
}

export default createTerrain;
