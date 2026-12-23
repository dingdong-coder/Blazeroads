// Blazeroads — roadside landmarks (PURE: no three.js, no DOM).
//
// An endless seeded road can blur into one long verge; now distant
// landmarks punctuate it every couple of kilometres — a ruined tower,
// a working windmill with turning sails, a church spire or a ring of
// standing stones in the hills, and obelisks, crystals and great rings
// offworld — set well back from the tarmac (65–170 m to the side) and
// tall enough to read from nearly a kilometre out. The HUD names the
// next one on the horizon with its distance while approaching, rests
// its name while you draw abeam, and the tracker fires once per
// landmark passed, so a long haul gains a string of sightings to aim
// for instead of only bends to get through. Still zen rules: nothing
// to fail, no score attached — and if you drive out to one, it is as
// solid as any house (landmarkView.js reports its obstacle).

import { createRNG } from './rng.js';
import { placeNameFor } from './journey.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';

export const LANDMARK_BUCKET_M = 2400;
export const LANDMARK_CHANCE = 0.7;          // per-bucket chance of a landmark
export const LANDMARK_HORIZON_M = 950;       // HUD naming horizon while approaching
export const LANDMARK_ABEAM_M = 60;          // "drawing level" band around sMid
export const LANDMARK_MIN_LAT_M = 65;        // closest a landmark stands to the centreline
export const LANDMARK_MAX_LAT_M = 170;       // …and the farthest
export const HILLS_KINDS = ['tower', 'windmill', 'spire', 'stones'];
export const OFFWORLD_KINDS = ['obelisk', 'crystal', 'ring', 'spire'];
export const KIND_LABELS = {
  tower: 'Tower', windmill: 'Windmill', spire: 'Spire', stones: 'Standing Stones',
  obelisk: 'Obelisk', crystal: 'Crystal', ring: 'Ring',
};
// Silhouette height range per kind (m) — tall enough to read at 950 m.
const KIND_HEIGHT = {
  tower: [16, 26], windmill: [15, 22], spire: [20, 30], stones: [7, 12],
  obelisk: [18, 30], crystal: [14, 24], ring: [16, 26],
};

function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

function bucketLandmark(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch stays unannounced
  const rng = createRNG(seed).fork(`landmark:${bucket}`);
  if (rng.next() >= LANDMARK_CHANCE) return null;
  // Keep sMid ≥600 m inside its bucket so neighbouring landmarks can
  // never crowd each other or share the horizon.
  const sMid = bucket * LANDMARK_BUCKET_M + 600
    + rng.next() * (LANDMARK_BUCKET_M - 1200);
  // A landmark looming over a tunnel portal or a bridge deck reads as
  // a mistake, not a vista: keep its abeam point clear of both.
  const clash = tunnelLayout(sMid - LANDMARK_ABEAM_M - 120, sMid + LANDMARK_ABEAM_M + 120, seed)
    .some((t) => t.s1 >= sMid - LANDMARK_ABEAM_M - 120 && t.s0 <= sMid + LANDMARK_ABEAM_M + 120)
    || bridgeLayout(sMid - LANDMARK_ABEAM_M - 120, sMid + LANDMARK_ABEAM_M + 120, seed)
      .some((b) => b.s1 >= sMid - LANDMARK_ABEAM_M - 120 && b.s0 <= sMid + LANDMARK_ABEAM_M + 120);
  if (clash) return null;
  const kind = HILLS_KINDS[rng.int(HILLS_KINDS.length)];
  const offworldKind = OFFWORLD_KINDS[rng.int(OFFWORLD_KINDS.length)];
  const [hMin, hMax] = KIND_HEIGHT[kind];
  const [ohMin, ohMax] = KIND_HEIGHT[offworldKind];
  return {
    id: `lm-${bucket}`,
    bucket,
    sMid,
    side: rng.next() < 0.5 ? -1 : 1, // verge it stands off (+1 right, -1 left)
    lateralM: LANDMARK_MIN_LAT_M
      + rng.next() * (LANDMARK_MAX_LAT_M - LANDMARK_MIN_LAT_M),
    kind,
    offworldKind,
    heightM: hMin + rng.next() * (hMax - hMin),
    offworldHeightM: ohMin + rng.next() * (ohMax - ohMin),
    name: placeNameFor(bucket, seed, 'hills'),
    offworldName: placeNameFor(bucket, seed, 'offworld'),
  };
}

/**
 * Landmarks whose abeam point falls in [s0, s1]. Returns [] for
 * empty/invalid windows, never throws. Scene-independent.
 */
export function landmarkLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / LANDMARK_BUCKET_M));
  const last = Math.floor(s1 / LANDMARK_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const lm = bucketLandmark(b, sd);
    if (lm && lm.sMid >= s0 && lm.sMid <= s1) out.push(lm);
  }
  return out;
}

/** Display name for a landmark under the current biome. */
export function landmarkName(landmark, biome) {
  if (!landmark) return 'LANDMARK';
  if (biome === 'offworld') {
    return `${landmark.offworldName || 'LANDMARK'} ${KIND_LABELS[landmark.offworldKind] || ''}`.trim();
  }
  return `${landmark.name || 'LANDMARK'} ${KIND_LABELS[landmark.kind] || ''}`.trim();
}

const EMPTY = {
  landmark: null, phase: null, inside: false, approaching: false,
  distanceM: Infinity,
};

/**
 * The landmark picture at road position `s`: the one abeam now, or the
 * next inside the naming horizon. Pure and stateless; garbage in →
 * quiet out.
 */
export function computeLandmark(input = {}) {
  if (!input || typeof input !== 'object') return { ...EMPTY };
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return { ...EMPTY };
  const seed = finiteOr(input.seed, 0) >>> 0;

  const abeam = landmarkLayout(s - LANDMARK_ABEAM_M, s + LANDMARK_ABEAM_M, seed)
    .find((lm) => Math.abs(s - lm.sMid) <= LANDMARK_ABEAM_M);
  if (abeam) {
    return {
      landmark: abeam, phase: 'abeam', inside: true, approaching: false, distanceM: 0,
    };
  }
  const ahead = landmarkLayout(s, s + LANDMARK_HORIZON_M, seed)
    .find((lm) => lm.sMid > s);
  if (!ahead) return { ...EMPTY };
  return {
    landmark: ahead,
    phase: 'approach',
    inside: false,
    approaching: true,
    distanceM: ahead.sMid - s,
  };
}

/**
 * Once-per-landmark "passed" events. Feed it the computeLandmark
 * result each frame; it fires the first frame the car draws abeam
 * and stays quiet until the next landmark. reset() re-arms
 * silently: landing abeam by teleport must not fire a stale sighting.
 */
export function createLandmarkTracker() {
  let activeId = null;
  let suppressEnter = false;
  const tracker = {
    landmarksPassed: 0,
    lastEvent: null,
    update(result) {
      const lm = result && result.landmark;
      const inside = Boolean(result && result.inside);
      if (inside && lm) {
        if (activeId === lm.id) return null;
        activeId = lm.id;
        if (suppressEnter) { suppressEnter = false; return null; }
        const event = { kind: 'passed', landmark: lm };
        tracker.landmarksPassed += 1;
        tracker.lastEvent = event;
        return event;
      }
      suppressEnter = false;
      activeId = null;
      return null;
    },
    reset() {
      activeId = null;
      suppressEnter = true;
      tracker.lastEvent = null;
    },
  };
  return tracker;
}
