// tests/curveAdvisory.test.js — upcoming-bend speed advisory (src/world/curveAdvisory.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeCurveAdvisory, CURVE_ADVISORY } from '../src/world/curveAdvisory.js';
import { createRoad } from '../src/world/road.js';

// A fake road whose curvature is `curv` inside [bendFrom, bendTo] and gentle
// (but nonzero) elsewhere, so the scan always has something to measure.
function fakeRoad({ bendFrom, bendTo, curv, slope = 0, gentle = 0.001 }) {
  return {
    sampleAt(s) {
      const inBend = s >= bendFrom && s <= bendTo;
      return { s, curv: inBend ? curv : gentle, slope };
    },
  };
}

const fastRightBend = fakeRoad({ bendFrom: 100, bendTo: 180, curv: 0.018 });

test('curveAdvisory: silent on straights, when slow, off-road and on garbage', () => {
  const straight = fakeRoad({ bendFrom: 0, bendTo: 0, curv: 0 });
  // Gentle curvature at speed is still a comfortable bend: no warning.
  const gentle = fakeRoad({ bendFrom: 0, bendTo: 500, curv: 0.001 });
  assert.equal(computeCurveAdvisory({ s: 0, speedMps: 30, road: gentle }), null);
  assert.equal(computeCurveAdvisory({ s: 0, speedMps: 30, road: straight }), null);
  // Crawling through town: every bend is slow enough already.
  assert.equal(computeCurveAdvisory({ s: 0, speedMps: 6, road: fastRightBend }), null);
  // Off the road the advisory has nothing useful to say.
  assert.equal(computeCurveAdvisory({ s: 0, speedMps: 30, road: fastRightBend, onRoad: false }), null);
  assert.equal(computeCurveAdvisory(null), null);
  assert.equal(computeCurveAdvisory({}), null);
  assert.equal(computeCurveAdvisory({ s: NaN, speedMps: 30, road: fastRightBend }), null);
  assert.equal(computeCurveAdvisory({ s: 0, speedMps: NaN, road: fastRightBend }), null);
  assert.equal(computeCurveAdvisory({ s: 0, speedMps: 30 }), null, 'no road, no advice');
  assert.equal(computeCurveAdvisory({ s: 0, speedMps: 30, road: { sampleAt: () => { throw new Error('boom'); } } }), null);
});

test('curveAdvisory: a fast right bend ahead warns with its direction and pace', () => {
  const adv = computeCurveAdvisory({ s: 0, speedMps: 28, road: fastRightBend });
  assert.ok(adv, '28 m/s toward a 0.018-curvature bend must warn');
  assert.equal(adv.side, 1);
  assert.equal(adv.direction, 'right');
  assert.equal(adv.distanceM, 100, 'the bend starts 100 m ahead');
  const expected = Math.sqrt(CURVE_ADVISORY.latAccelMps2 / 0.018);
  assert.ok(Math.abs(adv.recommendedMps - expected) < 1e-9, 'recommended speed follows v²κ = a');
  assert.ok(adv.overspeedMps > 10, 'and names the overspeed');
  assert.ok(adv.brakingM > 100, 'braking distance from 28 m/s is already long past');
  assert.equal(adv.level, 'brake', 'inside comfortable braking distance it escalates');

  // The mirror bend turns left.
  const left = fakeRoad({ bendFrom: 100, bendTo: 180, curv: -0.018 });
  const advL = computeCurveAdvisory({ s: 0, speedMps: 28, road: left });
  assert.equal(advL.side, -1);
  assert.equal(advL.direction, 'left');
});

test('curveAdvisory: far bends are advisory, near bends are brake-now', () => {
  // Horizon at 28 m/s is 50 + 28·4.5 = 176 m. A bend at 170 m is just beyond
  // the ~151 m comfortable braking distance; one at 120 m is well inside it.
  const far = fakeRoad({ bendFrom: 170, bendTo: 240, curv: 0.018 });
  const advFar = computeCurveAdvisory({ s: 0, speedMps: 28, road: far });
  assert.ok(advFar);
  assert.equal(advFar.level, 'advisory');
  assert.ok(advFar.distanceM > advFar.brakingM);

  const near = fakeRoad({ bendFrom: 120, bendTo: 200, curv: 0.018 });
  const advNear = computeCurveAdvisory({ s: 0, speedMps: 28, road: near });
  assert.equal(advNear.level, 'brake');

  // A bend beyond the horizon does not exist yet, however sharp it is.
  const beyond = fakeRoad({ bendFrom: 400, bendTo: 500, curv: 0.018 });
  assert.equal(computeCurveAdvisory({ s: 0, speedMps: 28, road: beyond }), null);
});

test('curveAdvisory: at or under the recommended pace it stays silent', () => {
  // Recommended pace for κ=0.018 at grip 1 is ≈10.9 m/s; 10 m/s is under it.
  assert.equal(computeCurveAdvisory({ s: 0, speedMps: 10, road: fastRightBend }), null);
  // Barely over (within the noise floor) is also silent…
  const rec = Math.sqrt(CURVE_ADVISORY.latAccelMps2 / 0.018);
  assert.equal(computeCurveAdvisory({ s: 0, speedMps: rec + 0.5, road: fastRightBend }), null);
  // …but clearly over it speaks again.
  assert.ok(computeCurveAdvisory({ s: 0, speedMps: rec + 4, road: fastRightBend }));
});

test('curveAdvisory: grip, vehicle and slope all move the recommendation sensibly', () => {
  const dry = computeCurveAdvisory({ s: 0, speedMps: 28, road: fastRightBend, grip: 1 });
  const wet = computeCurveAdvisory({ s: 0, speedMps: 28, road: fastRightBend, grip: 0.5 });
  assert.ok(wet.recommendedMps < dry.recommendedMps, 'a slippery road recommends slower');
  assert.ok(Math.abs(wet.recommendedMps / dry.recommendedMps - Math.sqrt(0.5)) < 0.02);

  const coupe = computeCurveAdvisory({ s: 0, speedMps: 28, road: fastRightBend, vehicle: 'coupe' });
  const bike = computeCurveAdvisory({ s: 0, speedMps: 28, road: fastRightBend, vehicle: 'bike' });
  const coach = computeCurveAdvisory({ s: 0, speedMps: 28, road: fastRightBend, vehicle: 'coach' });
  assert.ok(bike.recommendedMps > coupe.recommendedMps, 'a leaning bike is trusted further');
  assert.ok(coach.recommendedMps < coupe.recommendedMps, 'a tall coach is cupped gently');

  // Downhill into the bend: the same speed needs more road to shed.
  const flat = computeCurveAdvisory({ s: 0, speedMps: 28, road: fastRightBend });
  const down = computeCurveAdvisory({
    s: 0, speedMps: 28,
    road: fakeRoad({ bendFrom: 100, bendTo: 180, curv: 0.018, slope: -0.06 }),
  });
  const up = computeCurveAdvisory({
    s: 0, speedMps: 28,
    road: fakeRoad({ bendFrom: 100, bendTo: 180, curv: 0.018, slope: 0.06 }),
  });
  assert.equal(down.recommendedMps, flat.recommendedMps, 'slope changes braking, not the target pace');
  assert.ok(down.brakingM > flat.brakingM && flat.brakingM > up.brakingM);
});

test('curveAdvisory: accepts a bare sampleAt function and works on a real road', () => {
  const fn = (s) => ({ curv: s >= 100 && s <= 180 ? 0.018 : 0.001 });
  const adv = computeCurveAdvisory({ s: 0, speedMps: 28, road: fn });
  assert.ok(adv && adv.direction === 'right');

  // On a real winding road at a fast pace the advisory must fire somewhere
  // in the first kilometres — and stand down somewhere too.
  const road = createRoad(20261220, 'winding');
  road.ensureAhead(0, 4000);
  let warned = 0;
  let silent = 0;
  for (let s = 0; s < 4000; s += 50) {
    const a = computeCurveAdvisory({ s, speedMps: 32, road });
    if (a) {
      warned++;
      assert.ok(a.recommendedMps > 0 && a.recommendedMps < 32, 'recommendation is below the pace');
      assert.ok(a.side === 1 || a.side === -1);
      assert.ok(a.distanceM >= 0 && a.distanceM <= a.horizonM);
    } else silent++;
  }
  assert.ok(warned > 10, `winding roads should warn often, saw ${warned}`);
  // At a gentle pace the same road stands down most of the time (32 m/s is
  // simply faster than a winding road ever recommends, so it warns nearly
  // everywhere there — correctly).
  let calmSilent = 0;
  for (let s = 0; s < 4000; s += 50) {
    if (!computeCurveAdvisory({ s, speedMps: 12, road })) calmSilent++;
  }
  assert.ok(calmSilent > 20, `…but a gentle pace should mostly be left alone, saw ${calmSilent}`);
});
