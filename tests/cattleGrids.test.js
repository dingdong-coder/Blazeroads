// tests/cattleGrids.test.js — cattle grids (src/world/cattleGrids.js):
// seeded farm crossings kept clear of bores/decks/villages/rails, the
// bar-by-bar rattle and grip/drag bite on the bars, the ahead warning
// and assist pace, and the once-per-grid crossing tracker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cattleGridLayout, computeCattleGrid, nextCattleGrid,
  cattleGridAssistCap, createCattleGridTracker,
  CATTLE_GRID_BUCKET_M, CATTLE_GRID_MIN_LEN_M, CATTLE_GRID_MAX_LEN_M,
  CATTLE_GRID_GRIP_CUT, CATTLE_GRID_DRAG, CATTLE_GRID_HORIZON_M,
  CATTLE_GRID_ASSIST_M,
} from '../src/world/cattleGrids.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { crossingLayout } from '../src/world/railCrossings.js';
import { createVehicleState, stepVehicle } from '../src/vehicle/dynamics.js';

function allGrids(seed = 7, s1 = 120000) {
  const list = cattleGridLayout(0, s1, seed);
  assert.ok(list.length > 0, 'seeded drive must grow some cattle grids');
  return list;
}
const onGrid = (overrides = {}) => {
  const gr = allGrids()[0];
  return {
    s: gr.sMid, seed: 7, lat: 0, halfWidth: 3.6, speed: 12, ...overrides,
  };
};

test('cattle grids: layout is seeded, bucket-stable, spaced, and never in the opening stretch', () => {
  const a = allGrids();
  assert.deepEqual(a, allGrids(), 'same seed, same grids, every window');
  assert.ok(a.length >= 30, `a 120 km seeded drive grows a proper field of grids (got ${a.length})`);
  for (let i = 0; i < a.length; i++) {
    const gr = a[i];
    assert.ok(gr.s1 > gr.s0 && gr.lengthM >= CATTLE_GRID_MIN_LEN_M - 1e-9
      && gr.lengthM <= CATTLE_GRID_MAX_LEN_M + 1e-9, 'grid length sane');
    assert.ok(gr.barCount >= 4 && gr.barSpacingM > 0.3 && gr.barSpacingM < 0.55, 'bar pitch sane');
    assert.ok(gr.recommendedMps >= 7 && gr.recommendedMps <= 9.5, 'signed pace sane (25–34 km/h)');
    assert.ok(gr.bucket >= 1, 'the opening bucket is always clear');
    if (i > 0) assert.ok(gr.s0 >= a[i - 1].s1, 'grids never overlap');
  }
  const shifted = cattleGridLayout(137, 120137, 7);
  assert.equal(shifted[0].id, a[0].id, 'window shifts never move a grid');
  const other = cattleGridLayout(0, 120000, 99);
  assert.notDeepEqual(
    other.map((p) => p.id), a.map((p) => p.id).slice(0, other.length),
    'a different seed lays different grids',
  );
});

test('cattle grids: no grid ever crosses a bore, a deck, a village or the rails', () => {
  for (const seed of [7, 42, 1234]) {
    const list = cattleGridLayout(0, 120000, seed);
    assert.ok(list.length > 0);
    for (const gr of list) {
      const kept = [
        ...tunnelLayout(gr.s0, gr.s1, seed),
        ...bridgeLayout(gr.s0, gr.s1, seed),
        ...villageLayout(gr.s0, gr.s1, seed),
        ...crossingLayout(gr.s0, gr.s1, seed),
      ];
      assert.ok(!kept.some((r) => r.s0 < gr.s1 && r.s1 > gr.s0),
        `${gr.id} (${gr.s0.toFixed(0)}..${gr.s1.toFixed(0)}) must keep clear of kept ground`);
    }
  }
});

test('cattle grids: invalid windows and inputs yield nothing, never throw', () => {
  assert.deepEqual(cattleGridLayout(10, 10, 7), []);
  assert.deepEqual(cattleGridLayout(NaN, 100, 7), []);
  assert.deepEqual(cattleGridLayout(0, -5, 7), []);
  assert.equal(computeCattleGrid(null), null);
  assert.equal(computeCattleGrid({ s: NaN, lat: 0, halfWidth: 3.6, seed: 7 }), null);
  assert.equal(nextCattleGrid({ s: NaN, seed: 7 }), null);
  assert.equal(cattleGridAssistCap(null), null);
  assert.equal(computeCattleGrid(onGrid({ halfWidth: 3.6, lat: 30 })), null,
    'off the road altogether there are no bars');
});

test('cattle grids: the heart rattles bar by bar, the edges ease off, far road is inert', () => {
  const gr = allGrids()[0];
  const heart = computeCattleGrid(onGrid());
  assert.ok(heart, 'the middle of the grid must bite to test with');
  assert.equal(heart.grid.id, gr.id);
  assert.ok(heart.strength > 0.5, 'the envelope is up at the heart');
  assert.ok(heart.gripCut > 0.03 && heart.gripCut <= CATTLE_GRID_GRIP_CUT + 1e-9, '…shedding a little grip, capped');
  assert.ok(heart.dragAdd > 0.03 && heart.dragAdd <= CATTLE_GRID_DRAG + 1e-9, '…and scrubbing a little speed');
  assert.ok(heart.rattle > 0.1 && heart.rattle <= 1, 'the bars really rattle');
  assert.ok(Math.abs(heart.recommendedMps - gr.recommendedMps) < 1e-9, 'pace named honestly');
  assert.ok(heart.barIndex >= 0 && heart.barIndex < gr.barCount, 'the bar under the car is named');

  // The rattle pulses with the bar pitch: somewhere on the grid it
  // peaks higher than at its troughs.
  let peak = 0; let trough = 1;
  for (let ds = 0; ds <= gr.lengthM; ds += 0.05) {
    const hit = computeCattleGrid(onGrid({ s: gr.s0 + ds }));
    if (hit && hit.strength > 0.5) { peak = Math.max(peak, hit.rattle); trough = Math.min(trough, hit.rattle); }
  }
  assert.ok(peak > trough + 0.08, `rattle pulses bar to bar (peak ${peak.toFixed(2)} vs trough ${trough.toFixed(2)})`);

  const edge = computeCattleGrid(onGrid({ s: gr.s0 }));
  assert.ok(!edge || edge.strength < heart.strength * 0.5, 'the first bar only ticks');
  const eitherVerge = computeCattleGrid(onGrid({ lat: -3.4 }));
  assert.ok(eitherVerge && eitherVerge.grid.id === gr.id, '…and the full width rattles — no verge to dodge to');
  const far = computeCattleGrid(onGrid({ s: gr.s1 + CATTLE_GRID_HORIZON_M + 500 }));
  assert.equal(far, null, 'road beyond every horizon stays quiet');

  // Pace wakes the rattle up, but a crawl still feels the bars.
  const crawl = computeCattleGrid(onGrid({ speed: 1 }));
  assert.ok(crawl && crawl.rattle > 0 && crawl.rattle < heart.rattle, '…just less at a crawl');
});

test('cattle grids: approach names the next grid and the assists hold its pace', () => {
  const gr = allGrids().find((x) => x.s0 > 1000);
  assert.ok(gr);
  const s = gr.s0 - 100;
  const ahead = nextCattleGrid({ s, seed: 7 });
  assert.ok(ahead && ahead.grid.id === gr.id, 'the next grid ahead is named');
  assert.ok(Math.abs(ahead.distanceM - 100) < 1e-9, '…at its honest distance');
  assert.equal(nextCattleGrid({ s: gr.s0 - CATTLE_GRID_HORIZON_M - 50, seed: 7 })?.grid.id === gr.id, false,
    '…but not from beyond the warning horizon');

  assert.equal(cattleGridAssistCap({ s: gr.sMid, lat: 0, halfWidth: 3.6, speed: 12, seed: 7 }),
    gr.recommendedMps, 'on the bars the assists hold the signed pace');
  assert.equal(cattleGridAssistCap({ s: gr.s0 - CATTLE_GRID_ASSIST_M + 5, lat: 0, halfWidth: 3.6, speed: 12, seed: 7 }),
    gr.recommendedMps, '…and settle to it while approaching');
  assert.equal(cattleGridAssistCap({ s: gr.s0 - CATTLE_GRID_ASSIST_M - 120, lat: 0, halfWidth: 3.6, speed: 12, seed: 7 }),
    null, '…but leave the cruise alone far out');
});

test('cattle grids: the tracker fires once per grid at pace, stays quiet crawling through', () => {
  const gr = allGrids()[0];
  const tracker = createCattleGridTracker();
  const hit = computeCattleGrid(onGrid());
  assert.ok(hit);
  const ev = tracker.update(hit, 14);
  assert.ok(ev && ev.kind === 'cattle-grid' && ev.grid.id === gr.id, 'entering at pace fires once');
  assert.ok(ev.severity > 0.4 && ev.severity <= 1, '…sized by pace');
  assert.equal(tracker.update(hit, 14), null, '…and not again while still on the same bars');
  assert.equal(tracker.crossings, 1);
  assert.equal(tracker.update(null, 14), null, 'leaving the grid re-arms quietly');
  assert.ok(tracker.update(hit, 14), '…so a second pass over the same grid fires again');

  const slow = createCattleGridTracker();
  assert.equal(slow.update(hit, 1.5), null, 'ticking over at a crawl is no crossing');
  assert.equal(slow.crossings, 0);
  assert.equal(slow.update(hit, 20), null, '…nor does speeding up mid-grid retro-fire it');

  const fast = createCattleGridTracker();
  const quick = fast.update(hit, 28);
  assert.ok(quick && quick.severity > ev.severity, 'motorway pace clatters harder than the signed pace');

  tracker.reset();
  assert.equal(tracker.lastCrossing, null, 'reset clears the picture (teleports never thud)');
});

test('cattle grids: the grip cut and drag really loosen and slow the car through the tyre model', () => {
  const hit = computeCattleGrid(onGrid());
  assert.ok(hit.gripCut > 0.02 && hit.dragAdd > 0.02, 'the bars must bite to test with');
  const drive = (gripCut, dragAdd) => {
    const state = createVehicleState({ speed: 12, vehicle: 'coupe' });
    const surface = {
      grip: 1 * (1 - gripCut), drag: dragAdd, slope: 0, offroad: false, vehicle: 'coupe',
    };
    for (let i = 0; i < 60; i++) stepVehicle(state, { throttle: 0.5, steer: 0.6 }, 1 / 60, surface);
    return state;
  };
  const dry = drive(0, 0);
  const barred = drive(hit.gripCut, hit.dragAdd);
  assert.ok(Math.abs(barred.heading) < Math.abs(dry.heading) - 0.001,
    `less grip turns less: dry |θ|=${Math.abs(dry.heading).toFixed(3)} grid |θ|=${Math.abs(barred.heading).toFixed(3)}`);
  const coast = (dragAdd) => {
    const state = createVehicleState({ speed: 12, vehicle: 'coupe' });
    const surface = { grip: 1, drag: dragAdd, slope: 0, offroad: false, vehicle: 'coupe' };
    for (let i = 0; i < 180; i++) stepVehicle(state, { throttle: 0, steer: 0 }, 1 / 60, surface);
    return state;
  };
  assert.ok(coast(hit.dragAdd).speed < coast(0).speed - 0.05,
    'the bars scrub speed the brakes never asked for');
});

test('cattle grids: bucket spacing keeps consecutive grids a proper drive apart', () => {
  const list = allGrids();
  for (let i = 1; i < list.length; i++) {
    assert.ok(list[i].s0 - list[i - 1].s1 >= 100,
      `grids ${list[i - 1].id} → ${list[i].id} must not crowd each other`);
    void CATTLE_GRID_BUCKET_M;
  }
});
