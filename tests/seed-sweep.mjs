// tests/seed-sweep.mjs — standalone sweep over seeds 0..199.
// Usage: node tests/seed-sweep.mjs   (also `npm run sweep`)
// For each seed: build the road twice (determinism digest must match), check
// the max finite-difference segment slope against the preset, and check the
// centreline never comes back within 14m of itself at a point >300m earlier
// in s (hairpin self-overlap) using a 15m spatial grid bucket.
// Prints JSON {seeds, failures:[...first 10], distinctDigests}; exits 1 on any failure.
import { createRoad } from '../src/world/road.js';

const STYLES = ['straight', 'casual', 'normal', 'winding'];
const SEED_COUNT = 200;
const AHEAD = 4000;
const CELL = 15;
const MIN_SEPARATION_S = 300;
const MIN_SPATIAL_DIST = 14;

// FNV-1a (32-bit) over ordered numbers, formatted at 4dp so the digest is
// identical across processes (no object-key-order dependence).
function digestRoad(samples) {
  let hash = 0x811c9dc5;
  const feed = (n) => {
    let str = n.toFixed(4);
    if (str === '-0.0000') str = '0.0000';
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    hash ^= 124; // '|' separator between numbers
    hash = Math.imul(hash, 0x01000193) >>> 0;
  };
  for (const s of samples) {
    feed(s.x);
    feed(s.y);
    feed(s.z);
    feed(s.heading);
  }
  return hash.toString(16).padStart(8, '0');
}

function maxSegmentSlope(samples) {
  let max = 0;
  for (let i = 1; i < samples.length; i++) {
    const ds = samples[i].s - samples[i - 1].s;
    if (ds > 0) {
      const v = Math.abs(samples[i].y - samples[i - 1].y) / ds;
      if (v > max) max = v;
    }
  }
  return max;
}

// First self-proximity violation: samples i<j, s_j - s_i > 300, spatial
// distance < 14m. Bucketed on a 15m grid; only 3x3 neighbouring cells can
// contain a pair closer than 14m, so this stays near-linear.
function firstSelfProximity(samples) {
  const buckets = new Map(); // "cx,cz" -> array of {s,x,z}
  const keyOf = (cx, cz) => `${cx},${cz}`;
  for (let j = 0; j < samples.length; j++) {
    const cur = samples[j];
    const cx = Math.floor(cur.x / CELL);
    const cz = Math.floor(cur.z / CELL);
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gz = cz - 1; gz <= cz + 1; gz++) {
        const bucket = buckets.get(keyOf(gx, gz));
        if (!bucket) continue;
        for (const prev of bucket) {
          if (cur.s - prev.s <= MIN_SEPARATION_S) continue;
          const dx = cur.x - prev.x;
          const dz = cur.z - prev.z;
          const dist = Math.hypot(dx, dz);
          if (dist < MIN_SPATIAL_DIST) {
            return {
              sI: prev.s,
              sJ: cur.s,
              dist: Number(dist.toFixed(3)),
            };
          }
        }
      }
    }
    const k = keyOf(cx, cz);
    let bucket = buckets.get(k);
    if (!bucket) {
      bucket = [];
      buckets.set(k, bucket);
    }
    bucket.push(cur);
  }
  return null;
}

const failures = [];
const digests = new Set();

for (let seed = 0; seed < SEED_COUNT; seed++) {
  const style = STYLES[seed % STYLES.length];
  try {
    const road = createRoad(seed, style);
    road.ensureAhead(0, AHEAD);
    const digest = digestRoad(road.samples);
    digests.add(digest);

    // Determinism: regenerate the same road and compare digests.
    const road2 = createRoad(seed, style);
    road2.ensureAhead(0, AHEAD);
    const digest2 = digestRoad(road2.samples);
    if (digest2 !== digest) {
      failures.push({ seed, style, type: 'nondeterministic', digest, digest2 });
    }

    // Slope limit.
    const maxSlope = road.preset?.maxSlope ?? 0.09;
    const slopeLimit = maxSlope * 1.6 + 0.01;
    const segSlope = maxSegmentSlope(road.samples);
    if (segSlope > slopeLimit) {
      failures.push({
        seed,
        style,
        type: 'slope',
        maxSegmentSlope: Number(segSlope.toFixed(5)),
        maxSlope,
        limit: Number(slopeLimit.toFixed(5)),
      });
    }

    // Self-proximity (report first pair per seed).
    const prox = firstSelfProximity(road.samples);
    if (prox) {
      failures.push({ seed, style, type: 'self-proximity', ...prox });
    }
  } catch (err) {
    failures.push({ seed, style, type: 'error', message: String(err?.message ?? err) });
  }
}

const byStyleType = {};
for (const f of failures) {
  const k = `${f.style}/${f.type}`;
  byStyleType[k] = (byStyleType[k] || 0) + 1;
}
console.log(JSON.stringify({
  seeds: SEED_COUNT,
  failureCount: failures.length,
  byStyleType,
  failures: failures.slice(0, 10),
  distinctDigests: digests.size,
}, null, 2));

if (failures.length > 0) {
  process.exit(1);
}
