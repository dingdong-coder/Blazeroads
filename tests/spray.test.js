// tests/spray.test.js — wheel spray decision logic (src/vehicle/spray.js):
// dust off-road, rooster tails in water, wet mist, winter slush and
// burnout/slide smoke, with clean dry tarmac staying plume-free.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeSpray, SPRAY } from '../src/vehicle/spray.js';

const cruise = (overrides = {}) => ({
  speed: 20, latSpeed: 0, wheels: [{ slipRatio: 0.05, alpha: 0.02 }],
  onRoad: true, precipitation: 'none', season: 'summer', ...overrides,
});

test('spray: clean dry-road cruising throws nothing up', () => {
  assert.equal(computeSpray(cruise()), null);
  assert.equal(computeSpray(cruise({ speed: 45 })), null, 'even fast dry cruising stays clean');
  assert.equal(computeSpray(cruise({ speed: 2 })), null, 'crawling throws nothing anywhere');
  assert.equal(computeSpray(null), null);
  assert.equal(computeSpray({ speed: NaN }), null);
});

test('spray: off-road is dust, through water is a rooster tail, winter off-road is snow', () => {
  const dust = computeSpray(cruise({ onRoad: false, speed: 10 }));
  assert.equal(dust.kind, 'dust');
  assert.equal(dust.emitters, 'all', 'every wheel kicks dust off-road');

  const water = computeSpray(cruise({ onRoad: false, inWater: true, speed: 10 }));
  assert.equal(water.kind, 'water');
  assert.ok(water.strength > dust.strength, 'water throws harder than dirt at the same speed');
  assert.ok(water.ratePerSec > dust.ratePerSec);

  const snow = computeSpray(cruise({ onRoad: false, season: 'winter' }));
  assert.equal(snow.kind, 'snow', 'winter fields kick up powder, not dust');
});

test('spray: wet and wintry roads plume from the rear tyres', () => {
  const wet = computeSpray(cruise({ precipitation: 'rain' }));
  assert.equal(wet.kind, 'spray');
  assert.equal(wet.emitters, 'rear');
  assert.equal(computeSpray(cruise({ speed: 5, precipitation: 'rain' })), null,
    'too slow for a wet-road plume');

  const slush = computeSpray(cruise({ precipitation: 'snow' }));
  assert.equal(slush.kind, 'snow');
  assert.equal(computeSpray(cruise({ season: 'winter' })).kind, 'snow',
    'a wintry road is slushy even without falling snow');
});

test('spray: strength builds with speed and is capped', () => {
  const slow = computeSpray(cruise({ onRoad: false, speed: 6 }));
  const fast = computeSpray(cruise({ onRoad: false, speed: 24 }));
  assert.ok(fast.strength > slow.strength, 'faster → thicker plume');
  const extreme = computeSpray(cruise({ onRoad: false, speed: 70, wheels: [{ slipRatio: 0.9, alpha: 0.5 }] }));
  assert.ok(extreme.strength <= 1, 'strength never exceeds 1');
  const spinning = computeSpray(cruise({ onRoad: false, speed: 12, wheels: [{ slipRatio: 0.9, alpha: 0 }] }));
  const gripping = computeSpray(cruise({ onRoad: false, speed: 12 }));
  assert.ok(spinning.ratePerSec > gripping.ratePerSec, 'spinning tyres throw more at the same speed');
});

test('spray: wheelspin, slides and handbrake smoke on dry tarmac', () => {
  const burnout = computeSpray(cruise({
    speed: 3, throttle: 1, wheels: [{ slipRatio: 0.6, alpha: 0 }],
  }));
  assert.equal(burnout.kind, 'smoke');
  assert.ok(burnout.strength > 0, 'a standstill burnout already hazes');

  const slide = computeSpray(cruise({ latSpeed: 4 }));
  assert.equal(slide.kind, 'smoke', 'a sideways slide smokes the tyres');

  const handbrake = computeSpray(cruise({ handbrake: true }));
  assert.equal(handbrake.kind, 'smoke', 'holding the handbrake at speed smokes');

  const gentle = computeSpray(cruise({ wheels: [{ slipRatio: 0.3, alpha: 0.05 }] }));
  assert.equal(gentle, null, 'a hint of slip while driving normally stays clean');
});

test('spray: a farm-gate mud slick throws brown earth off every tyre', () => {
  const inMud = computeSpray(cruise({ speed: 12, mud: 0.9 }));
  assert.equal(inMud.kind, 'mud', 'on wet earth the plume is mud, not dust or smoke');
  assert.equal(inMud.emitters, 'all', '…off every tyre in the slick');
  assert.ok(inMud.strength > 0.3, '…builds with pace through the slick');
  assert.equal(computeSpray(cruise({ speed: 12, mud: 0.02 })), null,
    '…but a trace smear at the edge throws nothing yet');
});

test('spray: reversing throws the same plume, and constants are sane', () => {
  const fwd = computeSpray(cruise({ onRoad: false, speed: 15 }));
  const rev = computeSpray(cruise({ onRoad: false, speed: -15 }));
  assert.equal(rev.kind, fwd.kind);
  assert.equal(rev.strength, fwd.strength, 'the view flips the kick by speed sign');
  assert.ok(SPRAY.minSpeedMps > 0 && SPRAY.fullWheelspinSlip > SPRAY.wheelspinSlip);
});
