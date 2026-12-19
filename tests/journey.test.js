// tests/journey.test.js — journey milestones & named places (src/world/journey.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createJourneyTracker, placeNameFor, journeyPlaceAt,
  MILESTONE_SPACING_M, PLACE_SPACING_M,
} from '../src/world/journey.js';

test('journey: place names are seeded, stable and never repeat back-to-back', () => {
  assert.equal(placeNameFor(3, 42), placeNameFor(3, 42), 'same seed + index, same name');
  assert.equal(placeNameFor(3, 42, 'hills'), placeNameFor(3, 42), 'hills is the default palette');
  assert.match(placeNameFor(3, 42), /^[A-Z][a-z]+$/);
  // A different seed re-names the road (somewhere in the first stretches).
  let renamed = false;
  for (let i = 0; i < 8; i++) if (placeNameFor(i, 43) !== placeNameFor(i, 42)) renamed = true;
  assert.ok(renamed, 'a new seed tells a different journey');
  // Adjacent stretches are different places.
  for (let i = 1; i < 40; i++) {
    assert.notEqual(placeNameFor(i, 7), placeNameFor(i - 1, 7), `stretches ${i - 1} and ${i} share a name`);
  }
  // Offworld speaks its own tongue somewhere along the road.
  let offworld = false;
  for (let i = 0; i < 12; i++) if (placeNameFor(i, 42, 'offworld') !== placeNameFor(i, 42, 'hills')) offworld = true;
  assert.ok(offworld, 'offworld places are named differently');
  // Garbage in, safe name out.
  assert.equal(typeof placeNameFor(NaN, NaN), 'string');
  assert.equal(placeNameFor(-3, 1), placeNameFor(0, 1));
});

test('journey: journeyPlaceAt brackets the distance in 5 km stretches', () => {
  const a = journeyPlaceAt(0, 9);
  assert.equal(a.index, 0);
  assert.equal(a.s0, 0);
  assert.equal(a.s1, PLACE_SPACING_M);
  assert.equal(a.name, placeNameFor(0, 9));
  assert.equal(journeyPlaceAt(PLACE_SPACING_M - 1, 9).index, 0);
  const b = journeyPlaceAt(PLACE_SPACING_M, 9);
  assert.equal(b.index, 1);
  assert.equal(b.name, placeNameFor(1, 9));
  assert.equal(b.km, 10);
  assert.equal(journeyPlaceAt(-50, 9).index, 0, 'negative distance clamps to the start');
});

test('journey: tracker arms on first sight, then chimes once per kilometre', () => {
  const t = createJourneyTracker(11);
  assert.equal(t.update({ distanceM: 400 }), null, 'first sighting arms only');
  assert.equal(t.update({ distanceM: 999 }), null);
  const ev = t.update({ distanceM: 1000 });
  assert.ok(ev, 'crossing 1 km fires');
  assert.equal(ev.kind, 'milestone');
  assert.equal(ev.km, 1);
  assert.equal(ev.placeName, undefined);
  assert.equal(t.update({ distanceM: 1001 }), null, 'and never twice for the same kilometre');
  assert.equal(t.milestones, 1);
  assert.equal(t.nextInM(1001), 999);
});

test('journey: every fifth kilometre arrives as a named place', () => {
  const t = createJourneyTracker(11);
  t.update({ distanceM: 0 });
  // Drive in fine steps so no single jump trips the teleport guard.
  let placeEv = null;
  let last = null;
  for (let d = 40; d <= 5000; d += 40) {
    const ev = t.update({ distanceM: d });
    if (ev && ev.kind === 'place') placeEv = ev;
    if (ev) last = ev;
  }
  assert.ok(placeEv, 'a place event fired at 5 km');
  assert.equal(placeEv.km, 5);
  assert.equal(placeEv.placeName, placeNameFor(0, 11));
  assert.equal(last.kind, 'place');
  assert.equal(t.milestones, 5);
  assert.equal(t.places, 1);
  // The next place keeps the naming going.
  let second = null;
  for (let d = 5040; d <= 10000; d += 40) {
    const ev = t.update({ distanceM: d });
    if (ev && ev.kind === 'place') second = ev;
  }
  assert.ok(second && second.km === 10, '10 km is the second named place');
  assert.equal(second.placeName, placeNameFor(1, 11));
});

test('journey: teleports re-arm instead of bursting, reversing stays quiet', () => {
  const t = createJourneyTracker(3);
  t.update({ distanceM: 10 });
  assert.equal(t.update({ distanceM: 6000 }), null, 'a 6 km jump is a teleport, not a haul');
  assert.equal(t.milestones, 0);
  assert.equal(t.update({ distanceM: 6040 }), null, '…and the next milestone is re-armed ahead');
  let ev = null;
  for (let d = 6080; d <= 7000; d += 40) ev = t.update({ distanceM: d }) || ev;
  assert.ok(ev && ev.km === 7, 'driving on from there chimes again');
  // Backwards / still / broken updates never fire.
  assert.equal(t.update({ distanceM: 6900 }), null);
  assert.equal(t.update({ distanceM: 6900 }), null);
  assert.equal(t.update(null), null);
  assert.equal(t.update({}), null);
  assert.equal(t.update({ distanceM: NaN }), null);
  assert.equal(t.update({ distanceM: -1 }), null);
});

test('journey: reset re-arms for a new drive and elevation rides along', () => {
  const t = createJourneyTracker(5);
  t.update({ distanceM: 0 });
  let ev = null;
  for (let d = 40; d <= 1000; d += 40) ev = t.update({ distanceM: d, elevationM: 342.5 }) || ev;
  assert.ok(ev, 'the kilometre fires when driven to in steps');
  assert.equal(ev.elevationM, 342.5);
  t.reset(6);
  assert.equal(t.milestones, 0);
  assert.equal(t.places, 0);
  assert.equal(t.update({ distanceM: 20000 }), null, 'a fresh tracker arms wherever the drive now is');
  let placeEv = null;
  for (let d = 20040; d <= 25000; d += 40) {
    const e = t.update({ distanceM: d, biome: 'offworld' });
    if (e && e.kind === 'place') placeEv = e;
  }
  assert.ok(placeEv, 're-armed tracker reaches its next place');
  assert.equal(placeEv.placeName, placeNameFor(4, 6, 'offworld'));
});
