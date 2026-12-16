// Blazeroads — endless seeded road (PURE: no three.js, runs in node).
//
// Heading convention (frozen contract):
//   forward(x,z) = (-sin θ, -cos θ), right(x,z) = (cos θ, -sin θ)
//   steering right decreases θ; curvature κ > 0 turns right, so
//   dθ/ds = -κ.
//
// Generation: samples every STEP=10 m along arc length s. Curvature and
// elevation target and width multiplier are smooth 1D value noise:
// control points (drawn sequentially from independent forked RNG
// streams, so widthAt()/guard retries never perturb the road streams)
// interpolated with smoothstep. Heading integrates the midpoint
// curvature with |Δheading| clamped to 0.22 rad/step; the stored
// sample curv is the (clamped) pointwise noise curvature at that s,
// so |curv| <= 0.022 always. Elevation moves halfway toward the noise
// target per step, clamped to maxSlope*STEP per step, hence
// |slope| <= preset.maxSlope everywhere.
//
// Self-intersection guard: a Map grid (25 m cells) holds accepted
// samples. A candidate too close to any accepted sample at least
// 250 m behind in s is rejected in favour of the best of up to 6
// retries with rng-perturbed curvature. Intervention starts at
// GUARD_TRIGGER_DIST (50 m), not only at the 20 m rejection
// threshold: with |Δheading| <= 0.22 per 10 m step the tightest
// turning radius is ~45 m, so waiting until 20 m makes a head-on
// approach to an old segment physically unavoidable — starting at
// 50 m lets the per-step retry actually steer away. Candidates are
// scored lexicographically by (1) segment-to-segment distance from
// the candidate step segment to old road segments, then (2) that
// distance along a 100 m open-loop rollout on the nominal curvature
// (a pure one-point score is myopic and misses crossings between
// old sample points). Accepted candidates satisfy the spec's 20 m
// rule whenever a retry achieves it. Only samples in neighbouring
// grid cells are examined — never O(n^2).

import { createRNG, hashSeed } from './rng.js';

export const ROAD_STEP = 10;
const STEP = ROAD_STEP;
const MAX_DHEADING = 0.22;
const MAX_CURV = MAX_DHEADING / STEP; // 0.022
const ELEV_SPACING = 90; // m between elevation control points
const ELEV_SMOOTH = 0.5; // fraction of remaining gap closed per step
const WIDTH_SPACING = 180; // m between width control points
const GUARD_CELL = 25;
const GUARD_TRIGGER_DIST = 50; // start steering away at this distance (spec rejection threshold: 20 m)
const GUARD_CELL_RINGS = 2; // ceil(50/25): cells that can hold a <50 m point
const GUARD_MIN_S = 250; // only samples >=250 m behind can trigger
const GUARD_RETRIES = 6;
const GUARD_LOOKAHEAD_STEPS = 10; // 100 m rollout when scoring guard retries
const NEAREST_CELL = 20;
const NEAREST_MAX_RING = 24; // tried-cells radius before linear fallback
const PRUNE_KEEP = 250;

export const ROAD_PRESETS = {
  // springLen: mean-reversion length (m) toward drifting target headings —
  // without it heading is an unbounded random walk and the road loops into
  // itself (measured: winding crossed itself within 2 km on some seeds).
  straight: {
    name: 'straight', label: 'Straight',
    curvAmp: 0.0016, curvFreqPts: 260, slopeAmp: 6,
    maxSlope: 0.035, halfWidth: 3.6, fences: true,
    springLen: 400, anchorRange: 0.6, anchorDecay: 0.65,
  },
  casual: {
    name: 'casual', label: 'Casual',
    curvAmp: 0.0045, curvFreqPts: 200, slopeAmp: 9,
    maxSlope: 0.045, halfWidth: 4.3, fences: false,
    springLen: 320, anchorRange: 0.7, anchorDecay: 0.7,
  },
  normal: {
    name: 'normal', label: 'Normal',
    curvAmp: 0.0095, curvFreqPts: 150, slopeAmp: 13,
    maxSlope: 0.06, halfWidth: 3.5, fences: true,
    springLen: 230, anchorRange: 0.85, anchorDecay: 0.72,
  },
  winding: {
    name: 'winding', label: 'Winding',
    curvAmp: 0.021, curvFreqPts: 110, slopeAmp: 17,
    maxSlope: 0.085, halfWidth: 3.1, fences: true,
    springLen: 110, anchorRange: 1.15, anchorDecay: 0.78,
  },
};
const HEADING_ANCHOR_SPACING = 700; // m between target-heading anchors

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
function wrapPi(d) {
  d %= Math.PI * 2;
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function angleLerp(a, b, t) {
  return a + wrapPi(b - a) * t;
}

function gridInsert(grid, sample, cellSize) {
  const key = Math.floor(sample.x / cellSize) + ',' + Math.floor(sample.z / cellSize);
  let bucket = grid.get(key);
  if (!bucket) {
    bucket = [];
    grid.set(key, bucket);
  }
  bucket.push(sample);
}

function gridRemove(grid, sample, cellSize) {
  const key = Math.floor(sample.x / cellSize) + ',' + Math.floor(sample.z / cellSize);
  const bucket = grid.get(key);
  if (!bucket) return;
  const i = bucket.indexOf(sample);
  if (i >= 0) bucket.splice(i, 1);
  if (bucket.length === 0) grid.delete(key);
}

export function createRoad(seed, styleName) {
  // Unknown/missing styles fall back to 'normal' rather than throwing.
  const preset = ROAD_PRESETS[styleName] || ROAD_PRESETS.normal;
  const seedU32 = hashSeed(seed) >>> 0;

  // Independent streams per noise channel, forked at construction
  // (parent state = hashSeed(seed) for every fork).
  const root = createRNG(seedU32);
  const curvRng = root.fork('curv');
  const elevRng = root.fork('elev');
  const widthRng = root.fork('width');
  const guardRng = root.fork('guard');
  const headingRng = root.fork('heading');

  const samples = [{ s: 0, x: 0, y: 0, z: 0, heading: 0, curv: 0 }];
  let baseIndex = 0; // samples pruned so far; samples[0].s ~= baseIndex*STEP
  let pruneAnchor = null; // last pruned sample, kept only so sampleAt stays
                          // exact across [anchor.s, samples[0].s) after a prune
  const guardGrid = new Map();
  const nearestGrid = new Map();
  gridInsert(guardGrid, samples[0], GUARD_CELL);
  gridInsert(nearestGrid, samples[0], NEAREST_CELL);

  // --- 1D value-noise control points (filled lazily, in index order) ---
  const curvCtrl = [];
  const elevCtrl = [];
  const widthCtrl = [];
  const headingCtrl = [];

  function ensureCurvCtrl(upto) {
    while (curvCtrl.length <= upto) {
      const i = curvCtrl.length;
      if (i === 0) { curvCtrl.push(0); continue; }
      let v = (curvRng.next() * 2 - 1) * preset.curvAmp;
      if (curvRng.next() < 0.12) v *= 1.8; // occasional stronger bend
      curvCtrl.push(v);
    }
  }
  function ensureElevCtrl(upto) {
    while (elevCtrl.length <= upto) {
      const i = elevCtrl.length;
      elevCtrl.push(i === 0 ? 0 : (elevRng.next() * 2 - 1) * preset.slopeAmp);
    }
  }
  function ensureHeadingCtrl(upto) {
    while (headingCtrl.length <= upto) {
      const i = headingCtrl.length;
      if (i === 0) { headingCtrl.push(0); continue; }
      // Decaying random walk: bounded target headings, road keeps a
      // general direction instead of circling back over itself.
      const prev = headingCtrl[i - 1];
      headingCtrl.push(prev * preset.anchorDecay + headingRng.range(-preset.anchorRange, preset.anchorRange));
    }
  }
  function ensureWidthCtrl(upto) {
    while (widthCtrl.length <= upto) {
      const i = widthCtrl.length;
      widthCtrl.push(i === 0 ? 0 : widthRng.next() * 2 - 1);
    }
  }

  function noiseAt(ctrl, ensure, spacing, s) {
    if (s <= 0) { ensure(0); return ctrl[0]; }
    const i = Math.floor(s / spacing);
    ensure(i + 1);
    const t = (s - i * spacing) / spacing;
    const u = t * t * (3 - 2 * t); // smoothstep
    return ctrl[i] + (ctrl[i + 1] - ctrl[i]) * u;
  }

  function rawCurvAt(s) {
    return s <= 0 ? 0 : noiseAt(curvCtrl, ensureCurvCtrl, preset.curvFreqPts, s);
  }
  function elevTargetAt(s) {
    if (s <= 0) return 0;
    // Floor above every biome water level (hills -3.5, offworld -5):
    // without it the road dips underwater and floods (seen in playtest).
    return Math.max(noiseAt(elevCtrl, ensureElevCtrl, ELEV_SPACING, s), -1.8);
  }
  function targetHeadingAt(s) {
    return s <= 0 ? 0 : noiseAt(headingCtrl, ensureHeadingCtrl, HEADING_ANCHOR_SPACING, s);
  }
  // Mean-reversion correction for one step: pull heading toward the target
  // heading for this s, over preset.springLen metres, max 0.07 rad/step.
  function springCorr(heading, s) {
    const len = preset.springLen || 360;
    return clamp(wrapPi(targetHeadingAt(s) - heading) * (STEP / len), -0.13, 0.13);
  }

  // --- self-intersection guard ------------------------------------------
  // Distances are segment-to-segment (candidate step segment vs old
  // road segments), not just point-to-point: a point-only check lets
  // the new road cross an old segment midway between two old samples
  // while staying ~5 m from every old sample point.
  function pointSegDist(px, pz, ax, az, bx, bz) {
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    let t = 0;
    if (len2 > 0) t = clamp(((px - ax) * dx + (pz - az) * dz) / len2, 0, 1);
    return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
  }
  function segSegDist(x1, z1, x2, z2, x3, z3, x4, z4) {
    const orient = (ax, az, bx, bz, cx, cz) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    const sign = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
    const onSeg = (px, pz, ax, az, bx, bz) =>
      px >= Math.min(ax, bx) && px <= Math.max(ax, bx) &&
      pz >= Math.min(az, bz) && pz <= Math.max(az, bz);
    const o1 = sign(orient(x1, z1, x2, z2, x3, z3));
    const o2 = sign(orient(x1, z1, x2, z2, x4, z4));
    const o3 = sign(orient(x3, z3, x4, z4, x1, z1));
    const o4 = sign(orient(x3, z3, x4, z4, x2, z2));
    if (o1 !== o2 && o3 !== o4 && o1 !== 0 && o3 !== 0) return 0;
    if (o1 === 0 && onSeg(x3, z3, x1, z1, x2, z2)) return 0;
    if (o2 === 0 && onSeg(x4, z4, x1, z1, x2, z2)) return 0;
    if (o3 === 0 && onSeg(x1, z1, x3, z3, x4, z4)) return 0;
    if (o4 === 0 && onSeg(x2, z2, x3, z3, x4, z4)) return 0;
    return Math.min(
      pointSegDist(x1, z1, x3, z3, x4, z4),
      pointSegDist(x2, z2, x3, z3, x4, z4),
      pointSegDist(x3, z3, x1, z1, x2, z2),
      pointSegDist(x4, z4, x1, z1, x2, z2),
    );
  }

  // Min distance from segment (ax,az)-(bx,bz) to old road segments
  // whose samples are at least GUARD_MIN_S behind candidateS.
  // Searching the cells within GUARD_CELL_RINGS of the segment
  // midpoint suffices for any distance < GUARD_TRIGGER_DIST (an old
  // segment that close has an endpoint within ~20 m of the midpoint,
  // and the searched cells extend >= 50 m around it).
  function minSegDistToOld(ax, az, bx, bz, candidateS) {
    const minS = candidateS - GUARD_MIN_S;
    const cx = Math.floor((ax + bx) * 0.5 / GUARD_CELL);
    const cz = Math.floor((az + bz) * 0.5 / GUARD_CELL);
    let best = Infinity;
    for (let dcx = -GUARD_CELL_RINGS; dcx <= GUARD_CELL_RINGS; dcx++) {
      for (let dcz = -GUARD_CELL_RINGS; dcz <= GUARD_CELL_RINGS; dcz++) {
        const bucket = guardGrid.get((cx + dcx) + ',' + (cz + dcz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const p = bucket[i];
          if (p.s > minS) continue;
          const idx = Math.floor(p.s / STEP) - baseIndex;
          if (idx < 0 || idx >= samples.length || samples[idx] !== p) continue;
          if (idx > 0) {
            const a = samples[idx - 1];
            const d = segSegDist(ax, az, bx, bz, a.x, a.z, p.x, p.z);
            if (d < best) best = d;
          }
          if (idx < samples.length - 1) {
            const b = samples[idx + 1];
            const d = segSegDist(ax, az, bx, bz, p.x, p.z, b.x, b.z);
            if (d < best) best = d;
          }
          if (best === 0) return 0;
        }
      }
    }
    return best;
  }

  // Score a guard candidate lexicographically: primary key is its
  // immediate step segment's distance to old segments (a candidate
  // that crosses an old segment now must never tie with one that
  // does not, whatever happens later), secondary key is the worst
  // segment-to-old distance along a nominal-curvature rollout ahead
  // of it. Combined as immediate*1000 + rollout (both capped at the
  // trigger distance), so any immediate gap > 0.05 m dominates.
  function rolloutScore(x, z, heading, s, firstMd) {
    const immediate = Math.min(firstMd, GUARD_TRIGGER_DIST);
    let rolloutMin = GUARD_TRIGGER_DIST;
    let px = x;
    let pz = z;
    let ph = heading;
    for (let i = 1; i <= GUARD_LOOKAHEAD_STEPS; i++) {
      const stepS = s + i * STEP;
      const nh0 = ph - clamp(rawCurvAt(stepS - STEP / 2) * STEP, -MAX_DHEADING, MAX_DHEADING);
      const nh = nh0 + springCorr(nh0, stepS);
      const mh = (ph + nh) * 0.5;
      const nx = px - Math.sin(mh) * STEP;
      const nz = pz - Math.cos(mh) * STEP;
      const md = minSegDistToOld(px, pz, nx, nz, stepS);
      if (md < rolloutMin) rolloutMin = md;
      px = nx;
      pz = nz;
      ph = nh;
    }
    return immediate * 1000 + Math.min(rolloutMin, GUARD_TRIGGER_DIST);
  }

  function generateStep() {
    const prev = samples[samples.length - 1];
    const newS = prev.s + STEP;
    const stepCurv = rawCurvAt(prev.s + STEP / 2);
    const headingFromCurv = (curv) => {
      const h = prev.heading - clamp(curv * STEP, -MAX_DHEADING, MAX_DHEADING);
      return h + springCorr(h, newS);
    };

    let heading = headingFromCurv(stepCurv);
    let midHeading = (prev.heading + heading) * 0.5;
    let candX = prev.x - Math.sin(midHeading) * STEP;
    let candZ = prev.z - Math.cos(midHeading) * STEP;

    const maxDy = preset.maxSlope * STEP;
    const candY = prev.y + clamp((elevTargetAt(newS) - prev.y) * ELEV_SMOOTH, -maxDy, maxDy);

    let bestMin = minSegDistToOld(prev.x, prev.z, candX, candZ, newS);
    if (bestMin < GUARD_TRIGGER_DIST) {
      // Wide enough that retries explore the full allowed heading
      // range [prev.heading-0.22, prev.heading+0.22] (clamped), not
      // just a nudge around the nominal curvature — but not wider:
      // saturating ±0.22 turns at every trigger (measured) creates
      // fresh pockets and more crossings downstream.
      const perturbAmp = Math.max(0.045, preset.curvAmp * 2);
      let bestScore = rolloutScore(candX, candZ, heading, newS, bestMin);
      for (let r = 0; r < GUARD_RETRIES; r++) {
        const h = headingFromCurv(stepCurv + guardRng.range(-perturbAmp, perturbAmp));
        const mh = (prev.heading + h) * 0.5;
        const x = prev.x - Math.sin(mh) * STEP;
        const z = prev.z - Math.cos(mh) * STEP;
        const md = minSegDistToOld(prev.x, prev.z, x, z, newS);
        const score = rolloutScore(x, z, h, newS, md);
        if (score > bestScore) {
          bestScore = score;
          heading = h;
          candX = x;
          candZ = z;
        }
      }
    }

    const sample = {
      s: newS,
      x: candX,
      y: candY,
      z: candZ,
      heading,
      curv: clamp(rawCurvAt(newS), -MAX_CURV, MAX_CURV),
    };
    samples.push(sample);
    gridInsert(guardGrid, sample, GUARD_CELL);
    gridInsert(nearestGrid, sample, NEAREST_CELL);
    return sample;
  }

  function ensureAhead(s, aheadMeters) {
    const target = (Number.isFinite(s) ? s : 0) + (Number.isFinite(aheadMeters) ? aheadMeters : 0);
    while (samples[samples.length - 1].s < target) generateStep();
  }

  function pruneBefore(s) {
    if (!Number.isFinite(s) || samples.length <= 2) return;
    const cutoff = s - PRUNE_KEEP;
    // First index with sample.s >= cutoff (binary search).
    let lo = 0;
    let hi = samples.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].s < cutoff) lo = mid + 1;
      else hi = mid;
    }
    let keepFrom = lo;
    if (keepFrom > samples.length - 2) keepFrom = samples.length - 2; // keep >=2
    if (keepFrom <= 0) return;
    pruneAnchor = samples[keepFrom - 1];
    const removed = samples.splice(0, keepFrom); // in place: samples ref is stable
    baseIndex += keepFrom;
    for (let i = 0; i < removed.length; i++) {
      gridRemove(guardGrid, removed[i], GUARD_CELL);
      gridRemove(nearestGrid, removed[i], NEAREST_CELL);
    }
  }

  function segmentIndexAt(s) {
    let idx = Math.floor(s / STEP) - baseIndex;
    const maxIdx = samples.length - 2;
    if (idx < 0) idx = 0;
    else if (idx > maxIdx) idx = maxIdx;
    while (idx > 0 && samples[idx].s > s) idx--;
    while (idx < maxIdx && samples[idx + 1].s <= s) idx++;
    return idx;
  }

  function sampleAt(s) {
    if (!Number.isFinite(s)) s = samples[0].s;
    while (samples.length < 2) generateStep();
    if (s > samples[samples.length - 1].s) ensureAhead(s, 0);

    let a;
    let b;
    let t;
    if (pruneAnchor && s >= pruneAnchor.s && s < samples[0].s) {
      a = pruneAnchor;
      b = samples[0];
      t = (s - a.s) / (b.s - a.s);
    } else if (s <= samples[0].s) {
      // Extrapolate the first retained segment (covers s < 0 before any prune).
      a = samples[0];
      b = samples[1];
      t = (s - a.s) / (b.s - a.s);
    } else {
      const idx = segmentIndexAt(s);
      a = samples[idx];
      b = samples[idx + 1];
      t = clamp((s - a.s) / (b.s - a.s), 0, 1);
    }

    const heading = angleLerp(a.heading, b.heading, t);
    return {
      s,
      x: lerp(a.x, b.x, t),
      y: lerp(a.y, b.y, t),
      z: lerp(a.z, b.z, t),
      heading,
      dirX: -Math.sin(heading),
      dirZ: -Math.cos(heading),
      rightX: Math.cos(heading),
      rightZ: -Math.sin(heading),
      curv: lerp(a.curv, b.curv, t),
      slope: (b.y - a.y) / (b.s - a.s),
    };
  }

  function pointAhead(s, dist) {
    return sampleAt(s + dist);
  }

  function widthAt(s) {
    const ss = Number.isFinite(s) && s > 0 ? s : 0;
    return preset.halfWidth * (1 + 0.12 * noiseAt(widthCtrl, ensureWidthCtrl, WIDTH_SPACING, ss));
  }

  function nearest(x, z, hintS) {
    if (!Number.isFinite(x)) x = 0;
    if (!Number.isFinite(z)) z = 0;
    while (samples.length < 2) generateStep();
    ensureAhead(samples[0].s, STEP * 4); // a newly created road: seed the grid search

    const best = { dist2: Infinity, idx: -1, t: 0, px: 0, pz: 0 };
    function considerSegment(idx) {
      if (idx < 0 || idx >= samples.length - 1) return;
      const a = samples[idx];
      const b = samples[idx + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len2 = dx * dx + dz * dz;
      let t = 0;
      if (len2 > 0) t = clamp(((x - a.x) * dx + (z - a.z) * dz) / len2, 0, 1);
      const px = a.x + dx * t;
      const pz = a.z + dz * t;
      const ddx = x - px;
      const ddz = z - pz;
      const d2 = ddx * ddx + ddz * ddz;
      if (d2 < best.dist2) {
        best.dist2 = d2;
        best.idx = idx;
        best.t = t;
        best.px = px;
        best.pz = pz;
      }
    }

    const hintValid = Number.isFinite(hintS);
    if (hintValid) {
      // Local window around the hint (±20 samples = ±200 m).
      let hintIdx = Math.floor(hintS / STEP) - baseIndex;
      if (hintIdx < 0) hintIdx = 0;
      const maxIdx = samples.length - 2;
      if (hintIdx > maxIdx) hintIdx = maxIdx;
      const from = Math.max(0, hintIdx - 20);
      const to = Math.min(maxIdx, hintIdx + 20);
      for (let i = from; i <= to; i++) considerSegment(i);
    }

    // Grid search: expand square rings of NEAREST_CELL cells around the
    // query cell, refining segments adjacent to every sample found.
    // Stop once the searched area extends beyond bestDist + STEP: any
    // unexplored segment is then provably farther than the incumbent
    // (an unexplored point is >= ring*cell from the query, and a
    // segment's closest point is within STEP of one of its endpoints).
    const qcx = Math.floor(x / NEAREST_CELL);
    const qcz = Math.floor(z / NEAREST_CELL);
    let guaranteed = false;
    for (let ring = 0; ring <= NEAREST_MAX_RING; ring++) {
      const ringSamples = [];
      for (let dcx = -ring; dcx <= ring; dcx++) {
        for (let dcz = -ring; dcz <= ring; dcz++) {
          if (Math.max(Math.abs(dcx), Math.abs(dcz)) !== ring) continue;
          const bucket = nearestGrid.get((qcx + dcx) + ',' + (qcz + dcz));
          if (bucket) for (let i = 0; i < bucket.length; i++) ringSamples.push(bucket[i]);
        }
      }
      for (let i = 0; i < ringSamples.length; i++) {
        const sIdx = Math.floor(ringSamples[i].s / STEP) - baseIndex;
        if (sIdx < 0 || sIdx >= samples.length || samples[sIdx] !== ringSamples[i]) continue;
        considerSegment(sIdx - 1);
        considerSegment(sIdx);
      }
      if (best.dist2 !== Infinity &&
          ring * NEAREST_CELL > Math.sqrt(best.dist2) + STEP) {
        guaranteed = true;
        break;
      }
    }

    if (!guaranteed && !hintValid) {
      // Far-away query with no hint: fall back to an exact full scan.
      for (let i = 0; i < samples.length - 1; i++) considerSegment(i);
    }
    // With a hint and no guarantee (query far from everything searched),
    // the best hint-window/grid candidate is the intended local answer.
    if (best.idx < 0) {
      for (let i = 0; i < samples.length - 1; i++) considerSegment(i);
    }

    const a = samples[best.idx];
    const b = samples[best.idx + 1];
    const heading = angleLerp(a.heading, b.heading, best.t);
    const rightX = Math.cos(heading);
    const rightZ = -Math.sin(heading);
    return {
      s: a.s + (b.s - a.s) * best.t,
      x: best.px,
      y: lerp(a.y, b.y, best.t),
      z: best.pz,
      heading,
      lat: (x - best.px) * rightX + (z - best.pz) * rightZ,
      dist: Math.sqrt(best.dist2),
    };
  }

  return {
    style: preset.name,
    preset,
    seed: seedU32,
    step: STEP,
    samples,
    ensureAhead,
    pruneBefore,
    sampleAt,
    pointAhead,
    nearest,
    widthAt,
  };
}
