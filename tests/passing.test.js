// tests/passing.test.js — passing-rush detection (src/vehicle/passing.js)
// plus the headless safety of the audio whoosh it triggers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPassTracker, PASSING } from '../src/vehicle/passing.js';
import { createAudio } from '../src/audio.js';

const player = (overrides = {}) => ({ s: 100, lat: 1.75, speed: 25, length: 4.6, ...overrides });
const agent = (overrides = {}) => ({ s: 130, lane: 1.75, dir: 1, speed: 18, length: 4.6, ...overrides });

test('passing: a same-direction overtake fires exactly once, abeam', () => {
  const t = createPassTracker();
  // Agent ahead, player clearly faster (28 vs 18 m/s), same lane.
  let ev = null;
  const p = player({ speed: 28 });
  const a = agent();
  for (let i = 0; i < 300 && !ev; i++) {
    p.s += 28 / 60; a.s += 18 / 60;
    ev = t.update(p, [a]);
  }
  assert.ok(ev, 'expected a pass event as the cars drew abeam');
  assert.equal(ev.kind, 'overtake');
  assert.equal(ev.relSpeedMps, 10);
  assert.equal(ev.lateralM, 0);
  assert.ok(ev.strength > 0 && ev.strength < 0.4, `slow overtake is a mild rush, got ${ev.strength}`);
  assert.equal(t.passes, 1);
  // Continued driving past it must not re-fire.
  for (let i = 0; i < 60; i++) { p.s += 25 / 60; a.s += 18 / 60; t.update(p, [a]); }
  assert.equal(t.passes, 1, 'no repeat fire while behind the car');
});

test('passing: an oncoming flyby fires with the combined closing speed', () => {
  const t = createPassTracker();
  const p = player({ speed: 22 });
  const a = agent({ dir: -1, lane: -1.75, speed: 20 });
  let ev = null;
  for (let i = 0; i < 200 && !ev; i++) {
    p.s += 22 / 60; a.s -= 20 / 60;
    ev = t.update(p, [a]);
  }
  assert.ok(ev, 'expected an oncoming pass event');
  assert.equal(ev.kind, 'oncoming');
  assert.equal(ev.relSpeedMps, 42);
  // Lateral offset 3.5 m (opposite lane): inside the 4.2 m window, so a
  // weaker rush than a same-lane overtake at this closing speed.
  assert.ok(ev.strength > 0.3 && ev.strength < 1, `expected a strong-but-distant rush, got ${ev.strength}`);
});

test('passing: strength grows with closing speed and lateral closeness', () => {
  const run = (pSpeed, aSpeed, pLat, aLane) => {
    const t = createPassTracker();
    const p = player({ speed: pSpeed, lat: pLat });
    const a = agent({ speed: aSpeed, lane: aLane });
    let ev = null;
    for (let i = 0; i < 400 && !ev; i++) { p.s += pSpeed / 60; a.s += aSpeed / 60; ev = t.update(p, [a]); }
    return ev;
  };
  const fast = run(40, 15, 1.75, 1.75);
  const slow = run(24, 18, 1.75, 1.75);
  assert.ok(fast.strength > slow.strength, 'faster overtake → bigger rush');
  const close = run(30, 18, 1.75, 1.75);
  const wide = run(30, 18, 1.75, 3.9);
  assert.ok(close.strength > wide.strength, 'closer abeam → bigger rush');
});

test('passing: no event when too wide, too slow, or not actually closing', () => {
  // Opposite lane played wide-open: lateral 3.5 m is a pass, but pulling
  // the player off-road (lat 8) puts every car outside the window.
  const wide = createPassTracker();
  assert.equal(wide.update(player({ lat: 8 }), [agent()]), null);
  assert.equal(wide.update(player({ s: 200, lat: 8 }), [agent()]), null, 'crossing far off-line never fires');

  // Player barely faster than the car ahead: below the closing floor.
  const crawl = createPassTracker();
  const p = player({ speed: 19 });
  const a = agent({ speed: 18 });
  let fired = false;
  for (let i = 0; i < 300; i++) { p.s += 19 / 60; a.s += 18 / 60; if (crawl.update(p, [a])) fired = true; }
  assert.equal(fired, false, 'a 1 m/s creep past a car is not a rush');

  // Stationary player: traffic drawing abeam must not fire.
  const still = createPassTracker();
  const a2 = agent({ s: 105 });
  still.update(player({ speed: 0 }), [a2]);
  assert.equal(still.update(player({ speed: 0, s: 110 }), [{ ...a2, s: 104 }]), null);
});

test('passing: respawn teleports and reverse crossings never fire', () => {
  const t = createPassTracker();
  t.update(player(), [agent({ s: 90 })]); // agent behind the player
  // Agent "respawns" far ahead: a teleport, not a pass.
  assert.equal(t.update(player(), [agent({ s: 900 })]), null);
  // Agent pulls back past a slower player (reverse crossing): no event.
  const slow = player({ speed: 10 });
  const fast = agent({ s: 105, speed: 25 });
  const t2 = createPassTracker();
  t2.update(slow, [fast]);
  let fired = false;
  for (let i = 0; i < 60; i++) { fast.s += 25 / 60; slow.s += 10 / 60; if (t2.update(slow, [fast])) fired = true; }
  assert.equal(fired, false, 'being overtaken is not a passing rush');
});

test('passing: guards reject junk input and first sightings only arm', () => {
  const t = createPassTracker();
  assert.equal(t.update(null, [agent()]), null);
  assert.equal(t.update(player(), null), null);
  assert.equal(t.update(player(), []), null);
  assert.equal(t.update(player(), [null, { s: NaN }]), null);
  assert.equal(t.update(player({ s: NaN }), [agent()]), null);
  // First sighting already abeam arms the tracker without firing.
  const t2 = createPassTracker();
  assert.equal(t2.update(player(), [agent({ s: 99 })]), null);
  assert.equal(t2.passes, 0);
  t2.reset();
  assert.equal(t2.passes, 0);
  assert.ok(PASSING.maxLateralM > PASSING.fullLateralM && PASSING.fullRelSpeed > 0);
});

test('audio: whoosh is a safe no-op before unlock and when muted', () => {
  const audio = createAudio();
  assert.doesNotThrow(() => audio.whoosh(1, 40));
  assert.doesNotThrow(() => audio.whoosh(NaN, NaN));
  audio.setMuted(true);
  assert.doesNotThrow(() => audio.whoosh(0.8, 25));
  audio.dispose();
  assert.doesNotThrow(() => audio.whoosh(1, 40));
});
