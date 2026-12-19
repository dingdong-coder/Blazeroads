// tests/ambience.test.js — natural soundscape (src/world/ambience.js):
// dawn chorus, daytime birds, night crickets, rain, offworld chimes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeAmbience, AMBIENCE } from '../src/world/ambience.js';

const scene = (overrides = {}) => ({
  timeOfDay: 'midday', season: 'summer', weather: 'clear',
  location: 'hills', precipitation: 'none', speedMps: 0, ...overrides,
});

test('ambience: sunrise sings loudest, midday sparser, night silent birds', () => {
  const dawn = computeAmbience(scene({ timeOfDay: 'sunrise', season: 'spring' }));
  assert.equal(dawn.kind, 'dawn-chorus');
  assert.ok(dawn.birdLevel >= 0.9, 'the dawn chorus is at full voice');
  const midday = computeAmbience(scene());
  assert.ok(midday.birdLevel > 0 && midday.birdLevel < dawn.birdLevel,
    'midday birdsong is sparser than the chorus');
  const night = computeAmbience(scene({ timeOfDay: 'night' }));
  assert.equal(night.birdLevel, 0, 'birds sleep after dark');
  assert.equal(night.kind, 'crickets');
});

test('ambience: seasons scale the life in the scene', () => {
  const spring = computeAmbience(scene({ season: 'spring' }));
  const summer = computeAmbience(scene());
  const autumn = computeAmbience(scene({ season: 'autumn' }));
  const winter = computeAmbience(scene({ season: 'winter' }));
  assert.ok(spring.birdLevel > summer.birdLevel, 'spring is loudest');
  assert.ok(summer.birdLevel > autumn.birdLevel, 'autumn thins out');
  assert.ok(autumn.birdLevel > winter.birdLevel, 'winter is nearly quiet');
  // Crickets follow the same seasonal life after dark.
  const summerNight = computeAmbience(scene({ timeOfDay: 'night' }));
  const winterNight = computeAmbience(scene({ timeOfDay: 'night', season: 'winter' }));
  assert.ok(summerNight.cricketLevel > winterNight.cricketLevel);
});

test('ambience: speed masks birds and crickets, rain partly survives', () => {
  const parked = computeAmbience(scene());
  const rolling = computeAmbience(scene({ speedMps: 8 }));
  const fast = computeAmbience(scene({ speedMps: 25 }));
  assert.ok(rolling.birdLevel < parked.birdLevel, 'wind noise covers the birds');
  assert.equal(fast.birdLevel, 0, '…and at cruising speed they are gone');
  assert.equal(fast.kind, 'quiet');
  const parkedNight = computeAmbience(scene({ timeOfDay: 'night' }));
  const movingNight = computeAmbience(scene({ timeOfDay: 'night', speedMps: 25 }));
  assert.ok(parkedNight.cricketLevel > 0 && movingNight.cricketLevel === 0);
  // Rain on the roof is still partly heard at speed…
  const fastRain = computeAmbience(scene({
    weather: 'cloudy', season: 'spring', precipitation: 'rain', speedMps: 25,
  }));
  assert.ok(fastRain.rainLevel > 0, 'rain patter survives the wind');
  assert.ok(fastRain.rainLevel < computeAmbience(scene({
    weather: 'cloudy', season: 'spring', precipitation: 'rain',
  })).rainLevel, '…but quieter than parked');
});

test('ambience: rain only in wet weather, snow muffles instead', () => {
  assert.equal(computeAmbience(scene()).rainLevel, 0, 'clear summer has no patter');
  const front = computeAmbience(scene({ weather: 'cloudy', season: 'autumn' }));
  assert.ok(front.rainLevel > 0.5, 'a cloudy autumn front patters');
  assert.equal(front.kind, 'rain');
  const snow = computeAmbience(scene({
    weather: 'cloudy', season: 'winter', precipitation: 'snow',
  }));
  assert.equal(snow.rainLevel, 0, 'snow is not rain');
  const clearWinter = computeAmbience(scene({ season: 'winter' }));
  assert.ok(snow.birdLevel < clearWinter.birdLevel, 'falling snow muffles the birds');
  assert.equal(computeAmbience(scene({ precipitation: 'rain' })).rainLevel > 0, true,
    'explicit rain always patters');
});

test('ambience: offworld has chimes, never birds or crickets', () => {
  const day = computeAmbience(scene({ location: 'offworld' }));
  assert.equal(day.birdLevel, 0);
  assert.equal(day.cricketLevel, 0);
  assert.ok(day.chimeLevel > 0, 'mineral chimes ride the wind');
  assert.equal(day.kind, 'chimes');
  const night = computeAmbience(scene({ location: 'offworld', timeOfDay: 'night', speedMps: 25 }));
  assert.ok(night.chimeLevel > 0, 'chimes fade only partly with speed');
  const cloudy = computeAmbience(scene({ location: 'offworld', weather: 'cloudy' }));
  assert.ok(cloudy.chimeLevel > day.chimeLevel, 'cloud carries them louder');
});

test('ambience: garbage in, quiet out', () => {
  for (const bad of [null, undefined, 42, 'night', {}]) {
    const a = computeAmbience(bad);
    assert.equal(a.birdLevel, 0);
    assert.equal(a.cricketLevel, 0);
    assert.equal(a.rainLevel, 0);
    assert.equal(a.chimeLevel, 0);
    assert.equal(a.kind, 'quiet');
  }
  const broken = computeAmbience(scene({ speedMps: NaN, timeOfDay: 'brunch', season: 'monsoon' }));
  assert.ok(broken.birdLevel >= 0 && broken.kind !== undefined,
    'unknown scene words fall back to a sane default');
  assert.ok(AMBIENCE.maskToMps > AMBIENCE.maskFromMps, 'mask window is sane');
});
