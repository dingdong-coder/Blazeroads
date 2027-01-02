// Blazeroads — lead integration. Simulation state is plain data; meshes are views.
import * as THREE from 'three';
import { createRNG, hashSeed } from './world/rng.js';
import { createRoad } from './world/road.js';
import { createTerrain } from './world/terrain.js';
import { createProps } from './world/props.js';
import { createRoadMesh } from './world/roadMesh.js';
import { reflectorGlow as computeReflectorGlow } from './world/reflectors.js';
import { trafficGlow as computeTrafficGlow } from './vehicle/trafficLights.js';
import { createEnvironment } from './world/environment.js';
import { createVehicleState, stepVehicle, TOP_SPEED, BOOST_SPEED, VEHICLE_SPECS, DEFAULT_TUNING, wheelLayout } from './vehicle/dynamics.js';
import { createModelCar } from './vehicle/modelCar.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { createBike, createCoach } from './vehicle/vehicles.js';
import { createTraffic } from './vehicle/traffic.js';
import { createWheelSpray } from './vehicle/wheelSpray.js';
import { computeAutodrive } from './vehicle/autodrive.js';
import { computeDraft } from './vehicle/drafting.js';
import { createPassTracker } from './vehicle/passing.js';
import { resolveTrafficCollision } from './vehicle/collision.js';
import { resolvePropCollision } from './vehicle/propCollision.js';
import { computeRumble, RUMBLE_GRIP_CUT, RUMBLE_DRAG } from './vehicle/rumble.js';
import { computeWindGust } from './vehicle/windGust.js';
import { computePuddle, puddleKind as computePuddleKind } from './world/puddles.js';
import { computePothole, potholeAvoidance, createPotholeTracker } from './world/potholes.js';
import { computeBlackIce, blackIceSuitability as computeBlackIceSuitability, nextBlackIce, blackIceAvoidance } from './world/blackIce.js';
import { computeMud, mudSuitability as computeMudSuitability, nextMud, mudAvoidance, mudLabel, MUD_ASSIST_M } from './world/mud.js';
import { computeOilSpill, oilSuitability as computeOilSuitability, nextOilSpill, oilAvoidance, oilLabel, OIL_ASSIST_M } from './world/oilSpills.js';
import { computeGravel, gravelSuitability as computeGravelSuitability } from './world/gravel.js';
import { createJourneyTracker } from './world/journey.js';
import { computeAmbience } from './world/ambience.js';
import { computeCurveAdvisory } from './world/curveAdvisory.js';
import { createWildlifeTracker } from './world/wildlife.js';
import { createWildlife } from './world/wildlifeView.js';
import { createSpeedZoneTracker, speedZoneLayout, SPEED_ZONE_APPROACH_M } from './world/speedZones.js';
import { createSpeedZones } from './world/speedZoneView.js';
import { computeRoadwork, roadworkLayout } from './world/roadworks.js';
import { createRoadworks } from './world/roadworkView.js';
import { computeFogBank, fogBankLayout } from './world/fogBanks.js';
import { createFogBanks } from './world/fogBankView.js';
import { computeHail, hailLayout, hailLabel } from './world/hailstorms.js';
import { createHailstorms } from './world/hailView.js';
import { createDustDevilTracker, dustDevilLayout, dustDevilLabel, devilRecommendedMps } from './world/dustDevils.js';
import { createDustDevils } from './world/dustDevilView.js';
import { computeFallenTree, nextFallenTree, fallenTreeAvoidance, fallenTreeSuitability as computeFallenTreeSuitability, fallenTreeLayout, fallenTreeLabel, fallenTreeRecommendedMps, createFallenTreeTracker } from './world/fallenTrees.js';
import { createFallenTrees } from './world/fallenTreeView.js';
import { createViewpointTracker, viewpointLayout } from './world/viewpoints.js';
import { createViewpoints } from './world/viewpointView.js';
import { computeRailCrossing, crossingLayout, resolveCrossingBarrier } from './world/railCrossings.js';
import { createRailCrossings } from './world/railCrossingView.js';
import { createTollTracker, tollLayout, resolveTollBarrier, tollLabel } from './world/tolls.js';
import { createTollPlazas } from './world/tollView.js';
import { computeTunnel, tunnelLayout, tunnelName, createTunnelTracker } from './world/tunnels.js';
import { createTunnels } from './world/tunnelView.js';
import { computeBridge, bridgeLayout, bridgeName, createBridgeTracker, BRIDGE_WIND_GAIN } from './world/bridges.js';
import { createBridges } from './world/bridgeView.js';
import { computeLandmark, landmarkLayout, landmarkName, createLandmarkTracker } from './world/landmarks.js';
import { createLandmarks } from './world/landmarkView.js';
import { villageLayout, villageName, createVillageTracker } from './world/villages.js';
import { createVillages } from './world/villageView.js';
import { computeRockfall, rockfallLayout, rockfallSuitability as computeRockfallSuitability, createRockfallTracker } from './world/rockfall.js';
import { createRockfalls } from './world/rockfallView.js';
import { computeFord, fordLayout, fordSuitability as computeFordSuitability } from './world/fords.js';
import { createFords } from './world/fordView.js';
import { computeDrift, driftLayout, driftSuitability as computeDriftSuitability, driftKind as computeDriftKind, driftLabel, nextDrift, driftAvoidance, DRIFT_ASSIST_M } from './world/drifts.js';
import { createDrifts } from './world/driftView.js';
import { computeCattleGrid, cattleGridLayout, nextCattleGrid, createCattleGridTracker, CATTLE_GRID_ASSIST_M } from './world/cattleGrids.js';
import { createCattleGrids } from './world/cattleGridView.js';
import { computeSpeedHump, speedHumpLayout, nextSpeedHump, createSpeedHumpTracker, SPEED_HUMP_ASSIST_M } from './world/speedHumps.js';
import { createSpeedHumps } from './world/speedHumpView.js';
import { computeSpeedCamera, speedCameraLayout, nextSpeedCamera, speedCameraLabel, createSpeedCameraTracker, SPEED_CAMERA_ASSIST_M } from './world/speedCameras.js';
import { createSpeedCameras } from './world/speedCameraView.js';
import { computeBalloon, balloonLayout, balloonSuitability, balloonLabel, createBalloonTracker, BALLOON_MIN_SUITABILITY } from './world/balloons.js';
import { createBalloons } from './world/balloonView.js';
import { computeRainbow, rainbowLayout, rainbowSuitability, rainbowLabel, createRainbowTracker } from './world/rainbows.js';
import { createRainbows } from './world/rainbowView.js';
import { computeAurora, auroraLayout, auroraSuitability, auroraLabel, createAuroraTracker } from './world/aurora.js';
import { createAuroras } from './world/auroraView.js';
import { computeFireflies, fireflyLayout, fireflySuitability, fireflyLabel, createFireflyTracker } from './world/fireflies.js';
import { createFireflies } from './world/fireflyView.js';
import { computeWaystone, waystoneLayout, waystoneLabel, waystoneKindName, createWaystoneTracker } from './world/waystones.js';
import { createWaystones } from './world/waystoneView.js';
import { createBreakdownTracker, breakdownLayout, breakdownLabel, breakdownCauseLabel } from './world/breakdowns.js';
import { createBreakdowns } from './world/breakdownView.js';
import { createSheepTracker, sheepCrossingLayout, sheepLabel } from './world/sheepCrossings.js';
import { createSheepCrossings } from './world/sheepView.js';
import { createHitchhikerTracker, hitchhikerLayout, hitchhikerLabel, riderName, destinationName } from './world/hitchhikers.js';
import { createHitchhikers } from './world/hitchhikerView.js';
import { createBeamTracker, nextBeamMode } from './vehicle/headlightBeam.js';
import { createManualGearboxTracker } from './vehicle/manualGearbox.js';
import { createBrakeFadeTracker, brakeFadeAssistCap } from './vehicle/brakeFade.js';
import { createWetBrakeTracker, wetBrakeAssistCap } from './vehicle/wetBrakes.js';
import { createTyreTempTracker, ambientTyreTemp, tyreAssistCap } from './vehicle/tyreTemp.js';
import { createSunGlareTracker, glareAssistCap } from './world/sunGlare.js';
import { createWindscreenTracker, windscreenAssistCap } from './vehicle/windscreen.js';
import { createDazzleTracker, dazzleAssistCap } from './vehicle/dazzle.js';
import { nearestCyclistAhead, cyclistLabel } from './vehicle/cyclists.js';
import { nearestHorseAhead, horseLabel } from './vehicle/horses.js';
import { nearestBusAhead, busLabel, busStopLayout } from './vehicle/buses.js';
import { createBusStops } from './world/busStopView.js';
import { computeEmergencyEncounter, emergencyAssistCap, emergencyYieldLaneM, emergencyLabel, EMERGENCY_YIELD_ASSIST_M } from './vehicle/emergency.js';
import { createCameraRig } from './camera.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createUI } from './ui.js';
import { ROAD_STYLE_NAMES, SEASON_NAMES, TIME_NAMES } from './contracts.js';

const SAVE_KEY = 'blazeroads-v1';
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---------- settings + persistence ----------
const defaults = {
  location: 'hills', roadStyle: 'normal', season: 'summer', timeOfDay: 'midday',
  weather: 'clear', vehicle: 'coupe', drivetrain: 'awd',
  speedFactor: 1, gripFactor: 1, quality: 'high', units: 'kmh',
  volumeMaster: 0.8, volumeEngine: 0.7, volumeWind: 0.6, volumeTyre: 0.6,
  reduceShake: false,
  // Driving tab (1.0.1): tuning keys mirror dynamics DEFAULT_TUNING, plus camera feel.
  ...DEFAULT_TUNING,
  camDistance: 9, fovKick: 1, shakeGain: 1,
};
// Snapshot the menu-driven tuning subset for the physics surface each step.
const TUNING_KEYS = Object.keys(DEFAULT_TUNING);
function currentTuning() {
  const t = {};
  for (const k of TUNING_KEYS) t[k] = settings[k] !== undefined ? settings[k] : DEFAULT_TUNING[k];
  return t;
}
function applyCameraSettings() {
  rig?.setChaseDistance?.(settings.camDistance);
  rig?.setFovKick?.(settings.fovKick);
  rig?.setShakeGain?.(settings.shakeGain);
}
let profile = { totalDistanceM: 0, totalTimeS: 0 };
let settings = { ...defaults };
try {
  const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
  if (saved) {
    settings = { ...defaults, ...(saved.settings || {}) };
    profile = { ...profile, ...(saved.profile || {}) };
  }
} catch { /* corrupt save → defaults */ }

// ---------- seed / URL ----------
function parseHash() {
  const out = {};
  try {
    const params = new URLSearchParams(location.hash.replace(/^#/, ''));
    for (const [k, v] of params) out[k] = v;
  } catch { /* ignore */ }
  return out;
}
const hashParams = parseHash();
let seed = hashParams.seed !== undefined ? hashSeed(hashParams.seed) : (Math.random() * 0xffffffff) >>> 0;
if (hashParams.location) settings.location = hashParams.location;
if (hashParams.roadStyle) settings.roadStyle = hashParams.roadStyle;
if (hashParams.season) settings.season = hashParams.season;
if (hashParams.time) settings.timeOfDay = hashParams.time;
if (hashParams.weather) settings.weather = hashParams.weather;
if (['coupe', 'bike', 'coach'].includes(hashParams.vehicle)) settings.vehicle = hashParams.vehicle;

function seedCode() {
  const loc = settings.location === 'offworld' ? 'O' : 'H';
  const styleIdx = Math.max(0, ROAD_STYLE_NAMES.indexOf(settings.roadStyle));
  return `${loc}${styleIdx}-${(seed >>> 0).toString(16).padStart(8, '0')}`;
}
let hashTimer = 0;
function writeHash() {
  const p = new URLSearchParams({
    seed: (seed >>> 0).toString(16), location: settings.location,
    roadStyle: settings.roadStyle, season: settings.season,
    time: settings.timeOfDay, weather: settings.weather, vehicle: settings.vehicle,
  });
  history.replaceState(null, '', `#${p.toString()}`);
}

// ---------- renderer / scene ----------
const container = $('scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  $('start-seed').textContent = 'WebGL is unavailable in this browser.';
  throw e;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);
renderer.domElement.style.touchAction = 'none';

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 4000);

const QUALITY = {
  low: { pixelRatio: 1, radiusChunks: 2, ahead: 420 },
  medium: { pixelRatio: 1.25, radiusChunks: 3, ahead: 620 },
  high: { pixelRatio: 1.5, radiusChunks: 3, ahead: 800 },
  ultra: { pixelRatio: 2, radiusChunks: 4, ahead: 1050 },
};
function applyPixelRatio() {
  const q = QUALITY[settings.quality] || QUALITY.high;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
}

// ---------- environment (persists across world rebuilds) ----------
const environment = createEnvironment(scene, renderer);
if (environment.group) scene.add(environment.group);
environment.setSeason?.(settings.season);
environment.setTimeOfDay?.(settings.timeOfDay);
environment.setWeather?.(settings.weather);

// Image-based lighting from a downloaded Poly Haven HDRI (CC0): gives the
// downloaded car paint/glass something real to reflect. Intensity follows
// time-of-day/weather in the frame loop (scene.environmentIntensity).
{
  const pmrem = new THREE.PMREMGenerator(renderer);
  new HDRLoader().load('/hdri/kloofendal_43d_clear_1k.hdr', (tex) => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = pmrem.fromEquirectangular(tex).texture;
    tex.dispose();
    pmrem.dispose();
  }, undefined, (err) => console.warn('[blazeroads] HDRI failed to load:', err));
}

// ---------- world (road + terrain + props), rebuilt on seed/style/location ----------
let road = null, terrain = null, props = null, roadMesh = null, traffic = null;
// Per-vehicle physics specs live in dynamics.js (VEHICLE_SPECS): mass,
// torque curve, gearing, tyre loads. main only selects by name.
function disposeObject(root) {
  root.traverse((o) => {
    o.geometry?.dispose?.();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose?.());
  });
}
function createCarMesh() {
  if (settings.vehicle === 'bike') return createBike(0x0f766e);
  if (settings.vehicle === 'coach') return createCoach(0x2b6cb0);
  return createModelCar(0xb3392e); // downloaded Ferrari GLB (procedural fallback while loading)
}
let car = createCarMesh();
car.group.rotation.order = 'YXZ';
scene.add(car.group);
// Wheel spray/dust/smoke view (wheelSpray.js over the pure spray.js
// decision): particles are world-space, so plumes trail behind the car.
const spray = createWheelSpray(scene);
// Wildlife view (wildlifeView.js over the pure wildlife.js tracker):
// pooled herds persist across world rebuilds like the spray, repositioned
// from tracker snapshots each frame.
const wildlifeView = createWildlife(scene);
// Average-speed check view (speedZoneView.js over the pure
// speedZones.js layout): signed boards + camera pairs persist across
// world rebuilds, repositioned per zone as they enter the window.
const speedZoneView = createSpeedZones(scene);
// Bus stop view (busStopView.js over the pure timetable stops in
// buses.js): glass shelters + BUS signs on the driver's verge, centred
// where the bus dwells, persisted across world rebuilds like the others.
const busStopView = createBusStops(scene);
// Roadworks view (roadworkView.js over the pure roadworks.js layout):
// signed shoulder closures with cones, barriers and a works van,
// repositioned per site as they enter the streamed window.
const roadworkView = createRoadworks(scene);
// Fog bank view (fogBankView.js over the pure fogBanks.js layout):
// translucent mist slices + advance boards for banks in the streamed
// window, persisted across world rebuilds like the other views. The
// scene fog density it thickens lives in frame() (fog banks below).
const fogBankView = createFogBanks(scene);
// Hailstorm view (hailView.js over the pure hailstorms.js layout):
// settled stones + advance boards for cells in the streamed window,
// and a falling-stone cloud around the car while inside a cell.
const hailView = createHailstorms(scene);
// Dust devil view (dustDevilView.js over the pure dustDevils.js
// tracker): spinning funnels posed from the tracker snapshots plus
// their advance boards, persisted across world rebuilds like the
// other views.
const dustDevilView = createDustDevils(scene);
// Fallen tree view (fallenTreeView.js over the pure fallenTrees.js
// layout): amber advance boards, stumps and trunks lying across
// the tarmac, persisted across world rebuilds like the others.
const fallenTreeView = createFallenTrees(scene);
// Scenic viewpoint view (viewpointView.js over the pure viewpoints.js
// layout): gravel pull-outs with a named sign, bench, picnic table
// and telescope, persisted across world rebuilds like the other views.
const viewpointView = createViewpoints(scene);
// Railway level crossing view (railCrossingView.js over the pure
// railCrossings.js timetable): tracks, signals, barriers and trains,
// persisted across world rebuilds like the other views.
const railCrossingView = createRailCrossings(scene);
// Toll plaza view (tollView.js over the pure tolls.js tracker):
// booths, striped barrier arms and gantry signs in the streamed
// window, persisted across world rebuilds like the other views.
const tollView = createTollPlazas(scene);
// Tunnel view (tunnelView.js over the pure tunnels.js layout): ribbed
// concrete bores with stone portals and ceiling lamps, persisted
// across world rebuilds like the other views.
const tunnelView = createTunnels(scene);
// Bridge view (bridgeView.js over the pure bridges.js layout): stone
// parapets, piers and a river for the gorge spans in the streamed
// window, persisted across world rebuilds like the other views.
const bridgeView = createBridges(scene);
// Landmark view (landmarkView.js over the pure landmarks.js layout):
// distant towers, windmills, spires and stones (offworld obelisks,
// crystals and rings) on the horizon, persisted across rebuilds.
const landmarkView = createLandmarks(scene);
// Village view (villageView.js over the pure villages.js layout):
// named inhabited stretches with houses, a zebra crossing and waiting
// pedestrians, persisted across world rebuilds like the other views.
const villageView = createVillages(scene);
// Rockfall view (rockfallView.js over the pure rockfall.js layout):
// scree slopes, fallen stones and stones still posed on the face,
// persisted across world rebuilds like the other views.
const rockfallView = createRockfalls(scene);
// Ford view (fordView.js over the pure fords.js layout): advance
// boards and depth gauges for streams crossing at grade, persisted
// across world rebuilds like the other views. The water ribbon
// itself lives in roadMesh.js.
const fordView = createFords(scene);
// Drift view (driftView.js over the pure drifts.js layout): banked
// piles and advance boards for wind-blown snow/leaf/dust drifts,
// persisted across world rebuilds like the other views.
const driftView = createDrifts(scene);
// Cattle grid view (cattleGridView.js over the pure cattleGrids.js
// layout): steel bar pits and advance boards for farm crossings,
// persisted across world rebuilds like the other views.
const cattleGridView = createCattleGrids(scene);
// Speed hump view (speedHumpView.js over the pure speedHumps.js
// layout): striped village ridges and advance boards for the
// traffic-calming humps, persisted across world rebuilds like the
// other views.
const speedHumpView = createSpeedHumps(scene);
// Speed camera van view (speedCameraView.js over the pure
// speedCameras.js layout): white vans parked on a verge with the
// camera pod aimed across the lane, persisted across world
// rebuilds like the other views; triggerFlash bursts the lens.
const speedCameraView = createSpeedCameras(scene);
// Broken-down car view (breakdownView.js over the pure breakdowns.js
// layout): bonnet-up cars on the right verge with hazards blinking,
// a warning triangle and a hi-vis driver, persisted across world
// rebuilds like the other views; helped cars go dark with bonnets down.
const breakdownView = createBreakdowns(scene);
// Hot-air balloon view (balloonView.js over the pure balloons.js
// layout): striped envelopes drifting over the road in fair flying
// weather (glowing lanterns offworld), persisted across world
// rebuilds like the other views; posed per frame from the wander.
const balloonView = createBalloons(scene);
// Rainbow view (rainbowView.js over the pure rainbows.js layout):
// banded arcs standing across the road in shower weather (spectral
// prism fans offworld), persisted across world rebuilds like the
// other views; posed per frame from the road sample.
const rainbowView = createRainbows(scene);
// Aurora view (auroraView.js over the pure aurora.js layout):
// rippling curtains of night light over one verge in clear dark
// weather (violet veil lights offworld), persisted across world
// rebuilds like the other views; posed per frame from the wave.
const auroraView = createAuroras(scene);
// Firefly view (fireflyView.js over the pure fireflies.js layout):
// drifting, blinking swarms low over both verges on warm dark
// nights (cyan-violet glow motes offworld), persisted across world
// rebuilds like the other views; posed per frame from the pose.
const fireflyView = createFireflies(scene);
// Waystone view (waystoneView.js over the pure waystones.js layout):
// glowing cairns just off the verge (crystal shards offworld) with a
// ground halo at touching distance, persisted across world rebuilds
// like the other views; posed per frame, dimmed once found.
const waystoneView = createWaystones(scene);
// Sheep crossing view (sheepView.js over the pure sheepCrossings.js
// tracker): pooled woolly flocks amble the crossing line and advance
// boards stand on the approach verge, persisted across world rebuilds
// like the other views; posed per frame from the tracker snapshot.
const sheepView = createSheepCrossings(scene);
// Hitchhiker view (hitchhikerView.js over the pure hitchhikers.js
// layout): the traveller waiting on the right verge, thumb out, plus
// the board naming the current passenger's destination, persisted
// across world rebuilds like the other views; posed per frame.
const hitchhikerView = createHitchhikers(scene);
function swapVehicle() {
  const wasBeam = beamRequested;
  scene.remove(car.group);
  disposeObject(car.group);
  car = createCarMesh();
  car.group.rotation.order = 'YXZ';
  scene.add(car.group);
  car.update?.(vehicle, 0, { offroad: false, slope: 0 });
  beamRequested = wasBeam; // keep off/dipped/main across the swap
  refreshBeam(true);
  lastBrakeFade = brakeFadeTracker.reset(); // a swapped vehicle brings fresh, cold discs with it
  lastWetBrakes = wetBrakeTracker.reset(); // …and dry ones
  lastTyreTemp = tyreTempTracker.reset(ambientTyreTemp({ ...settings, precipitation: environment.getSurface?.().precipitation })); // …and fresh tyres at the air's warmth
  lastWindscreen = windscreenTracker.reset(); // …and a clean windscreen
}

function buildWorld() {
  if (terrain) { scene.remove(terrain.group); terrain.dispose?.(); terrain = null; }
  if (props) { scene.remove(props.group); props.dispose?.(); props = null; }
  if (roadMesh) { scene.remove(roadMesh.group); roadMesh.dispose?.(); roadMesh = null; }
  if (traffic) { scene.remove(traffic.group); traffic.dispose?.(); traffic = null; }
  const q = QUALITY[settings.quality] || QUALITY.high;
  road = createRoad(seed, settings.roadStyle);
  road.ensureAhead(0, q.ahead + 400);
  terrain = createTerrain({
    road, seed, biome: settings.location, season: settings.season,
    chunkSize: 100, radiusChunks: q.radiusChunks,
  });
  scene.add(terrain.group);
  props = createProps({
    road, terrain, seed, biome: settings.location, season: settings.season,
    // Photoreal GLB trees near the road on medium+ quality; cones elsewhere.
    detailTrees: settings.quality === 'low' ? 'off' : settings.quality === 'medium' ? 'near' : settings.quality === 'ultra' ? 'ultra' : 'full',
  });
  scene.add(props.group);
  roadMesh = createRoadMesh(road);
  scene.add(roadMesh.group);
  traffic = createTraffic({ road, seed, location: settings.location });
  scene.add(traffic.group);
  journeyTracker.reset(seed); // a new drive re-names its places from its seed
  sheepTracker.reset(); // …and re-gathers its flocks on their verges (stale files never follow a new seed)
  hitchhikerTracker.reset(); hitchChipTimer = 0; hitchChipText = null; // …and no passenger from the old road rides the new seed
  breakdownTracker.reset(); breakdownChipTimer = 0; breakdownChipText = null; lastBreakdown = null; // …and no stranded car from the old road keeps its bonnet up on the new one
  dustDevilTracker.reset(); // …and re-gathers its funnels on their verges (stale whirlwinds never follow a new seed)
  recreateWildlifeTracker(); // …and re-seeds its herds (biome may have changed)
  speedZoneTracker.reset(road.seed); // …and re-plants its speed-check stretches (road.seed: the same seed the view + assists lay out from)
  viewpointTracker.reset(road.seed); // …and re-plants its scenic pull-outs (road.seed: the same seed the view lays out from)
  journeyChipTimer = 0;
  journeyChipText = null;
  lastJourney = null;
  speedChipTimer = 0;
  speedChipText = null;
  lastSpeedZone = null;
  // warm the streamed chunks before first frame
  for (let i = 0; i < 30; i++) terrain.update(0, 0, 0);
  resetCarToRoad(0, 0);
}

// ---------- vehicle ----------
const vehicle = createVehicleState();
let carS = 0;
let odometerM = 0;
// Slipstream state: smoothed draft strength feeding dynamics + HUD + audio.
let draftStrength = 0;
// Shoulder rumble: smoothed strip strength (rumble.js) feeding the
// dynamics grip/drag, the rumble audio channel and a light camera buzz.
let rumbleStrength = 0;
let lastRumble = null;
// Crosswind gusts (windGust.js): the gust cell at the car's s, fed into
// dynamics as a lateral force plus HUD/audio/camera feedback.
let lastGust = null;
// Standing water (puddles.js): the patch under the car, if any — sheds
// grip (aquaplaning at speed) and drag through the dynamics surface,
// and drives the spray/audio/HUD while the tyres are in it.
let lastPuddle = null;
// Black ice (blackIce.js): the glazed patch under the car, if any — sheds
// a heavy slice of grip at any pace on cold clear scenes and almost no
// drag; the ahead picture warns the HUD, and the steering assists step
// their lane clear of a narrow patch when one can be stepped around.
let lastBlackIce = null;
let lastBlackIceAhead = null;
let lastBlackIceAvoidance = null;
// Farm-gate mud (mud.js): the slick under the car, if any — sheds grip
// and drags like wet earth, throws brown spray and coats the glass;
// the ahead picture warns the HUD, the assists hold the slick's pace,
// and the steering assists step their lane clear when one can be.
let lastMud = null;
let lastMudAhead = null;
let lastMudAvoidance = null;
// Diesel/oil spills (oilSpills.js): the rainbow film under the car, if
// any — sheds a heavy slice of grip at any pace while barely dragging,
// coats the glass with grime the washer must clear; the ahead picture
// warns the HUD, the assists hold the spill's pace, and the steering
// assists step their lane clear when one can be stepped around.
let lastOil = null;
let lastOilAhead = null;
let lastOilAvoidance = null;
// Loose gravel stretches (gravel.js): the seeded unpaved stretch at/
// near the car — its grip cut and rolling drag fold into the dynamics
// surface while on it, its recommended pace caps the assists, and the
// HUD names the next stretch ahead and the tarmac still to come.
let lastGravel = null;
// Falling-rock zones (rockfall.js): the seeded scree zone at/near the
// car — its pace caps the assists, its lane offset steps the steering
// assists away from the hill, and the tracker fires once per stone as
// it lets go (landing thud + HUD warning).
const rockfallTracker = createRockfallTracker();
let lastRockfall = null;
let lastRockfallEvent = null;
// Fallen trees (fallenTrees.js): the seeded trunk at/near the car —
// the next one ahead caps the assists' pace and feeds the HUD, the
// avoidance lane steps the steering assists past its tip, a strike
// at pace fires the tracker once (thud + jolt + shove + speed scrub
// via the shared bump feedback), and the trunk itself is solid
// under the prop collision like any roadside timber.
const fallenTreeTracker = createFallenTreeTracker();
let lastFallenTree = null;
let lastFallenTreeAhead = null;
let lastFallenTreeAvoidance = null;
let fallenTreeHits = 0;
let lastFallenTreeHit = null;
let fallenTreeSuitabilityNow = 1; // this step's scene verdict, read by the view in frame()
// Road fords (fords.js): the seeded stream crossing at/near the car —
// its grip cut and water drag fold into the dynamics surface while
// wading, its current shoves sideways through the same crosswind
// channel as the gusts, its pace caps the assists, and the HUD names
// the crossing ahead and the metres of water still to cross.
let lastFord = null;
// Wind-blown drifts (drifts.js): the seeded pile at the car — its grip
// cut and soft-ground drag fold into the dynamics surface while in
// it, its pace caps the assists, its bump feeds the camera shake, and
// the steering assists step clear of a narrow pile ahead.
let lastDrift = null;
let lastDriftAhead = null;
let lastDriftAvoidance = null;
let lastDriftKind = 'snow';
// Potholes (potholes.js): the crater under the car, if any — sheds a
// little grip and drag through the dynamics surface while in it, and
// the tracker fires once per crater at pace (thud + jolt + speed scrub
// via the shared bump feedback; potholeHits counts them for debug).
// The steering assists also step their lane clear of the next crater
// ahead (lastPotholeAvoidance) instead of driving straight in.
const potholeTracker = createPotholeTracker();
let lastPothole = null;
let potholeHits = 0;
let lastPotholeHit = null;
let lastPotholeAvoidance = null;
// Cattle grids (cattleGrids.js): the seeded steel crossing at/near
// the car — its grip cut and bar drag fold into the dynamics surface
// while on it, its rattle feeds the camera buzz, its pace caps the
// assists, and the tracker fires once per grid at pace (thud + jolt
// + speed scrub via the shared bump feedback).
const cattleGridTracker = createCattleGridTracker();
let lastCattleGrid = null;
let lastCattleGridAhead = null;
let cattleGridCrossings = 0;
let lastCattleGridCrossing = null;
// Village speed humps (speedHumps.js): the striped ridge at/near the
// car — its rise lifts the grounded car, its crest grip cut and drag
// fold into the dynamics surface, its pace caps the assists, and the
// tracker fires once per hump at pace (thud + jolt + speed scrub via
// the shared bump feedback).
const speedHumpTracker = createSpeedHumpTracker();
let lastSpeedHump = null;
let lastSpeedHumpAhead = null;
let speedHumpCrossings = 0;
let lastSpeedHumpCrossing = null;
// Speed camera vans (speedCameras.js): the van in whose sights the
// car sits — its limit caps the assists approaching and in the
// sights, and the tracker fires once per van when a pass is over
// that limit (lens flash + chirp + a HUD readout naming the pace;
// no fine, no points — still zen).
const speedCameraTracker = createSpeedCameraTracker();
let lastSpeedCamera = null;
let lastSpeedCameraAhead = null;
let speedCameraFlashes = 0;
let lastSpeedCameraFlash = null;
let speedCameraFlashUntil = 0; // performance.now() deadline for the flashed readout
// Broken-down cars (breakdowns.js): the seeded stranded car on the
// right verge — hazards, bonnet up, driver waiting. The tracker
// snapshot drives the pooled view (helped cars settle), the HUD chip,
// a grateful chime when the stop beside them lands, and the assists'
// crawl-and-settle pace past the triangle.
const breakdownTracker = createBreakdownTracker();
let lastBreakdown = null;
let lastBreakdownEvent = null;
let breakdownChipTimer = 0;
let breakdownChipText = null;
// Sheep crossings (sheepCrossings.js): the seeded flock at/near the
// car — waiting on its verge, then ambling across in a file as the
// car draws up. The tracker snapshot drives the pooled flock view,
// the HUD chip, a bleat as the file steps out, and the assists'
// crossing pace / settle-at-the-line stop pace while sheep are on
// the tarmac ahead.
const sheepTracker = createSheepTracker();
let lastSheep = null;
let lastSheepEvent = null;
// Hitchhikers (hitchhikers.js): the seeded traveller on the right
// verge — waiting, then aboard until the destination stop. The
// tracker snapshot drives the pooled figure view, the HUD chip, a
// chime on boarding/alighting, and the assists' crawl-and-settle
// pace beside the thumb and at the destination. Bikes carry nobody.
const hitchhikerTracker = createHitchhikerTracker();
let lastHitch = null;
let lastHitchEvent = null;
let hitchChipTimer = 0;
let hitchChipText = null;
// Brake fade (brakeFade.js): the discs' heat tally — hard braking at
// pace pours heat in, airflow at speed cools it back out, and past
// the warm band the pedal the driver/assist asks for is scaled down
// before it reaches the tyres (the handbrake, a separate mechanism,
// is never faded). The tracker is fed the commanded brake each step
// in simStep; the snapshot drives the HUD chip, the accept cap on
// the assists' cruise pace, and the hot-brake squeal in the tyres.
const brakeFadeTracker = createBrakeFadeTracker();
let lastBrakeFade = brakeFadeTracker.state;
// Wet brakes (wetBrakes.js): the discs' wetness tally — lakes, fords,
// puddles and rain spray soak them, light braking at speed and
// airflow dry them back out, and while soaked only part of the
// commanded pedal arrives (the handbrake never dulls). Fed each
// step in simStep from the water under the wheels; the snapshot
// scales the pedal beside the fade factor, caps the assists' pace
// while soaked, and shares the brakes HUD chip with brakeFade.
const wetBrakeTracker = createWetBrakeTracker();
let lastWetBrakes = wetBrakeTracker.state;
// Tyre temperature (tyreTemp.js): the rubber's warmth tally — tyres
// start at the scene air's warmth, rolling flex (with steering and
// pedal work) wakes them, standing still cools them back, and while
// cold they hand back only part of the road's grip. Fed each step in
// simStep just before the dynamics surface is built; the snapshot
// drives that grip fold, the assists' cold-rubber pace cap and the
// HUD chip. A reset back onto the road keeps the same tyres warm;
// only a vehicle swap arrives on fresh rubber.
const tyreTempTracker = createTyreTempTracker(ambientTyreTemp(settings));
let lastTyreTemp = tyreTempTracker.state;
// Low-sun glare (sunGlare.js): driving nose-into a low bright sun
// blooms a warm wash across the windscreen from the sun's side of
// the view, names itself on the HUD and eases every assist's held
// pace off while it lasts. Fed each step in simStep from the car's
// heading and the environment's live sun; the smoothed snapshot
// drives the overlay (ui.setGlareWash), the chip and the assist cap.
const sunGlareTracker = createSunGlareTracker();
let lastSunGlare = sunGlareTracker.state;
// Windscreen rain & snow (windscreen.js): droplets bead up in falling
// rain (snow settles slower and smears), automatic wipers sweep the
// glass clear on a schedule that hurries as coverage builds, airflow
// at pace and tunnel bores dry it. Fed each step in simStep from the
// scene precipitation; the snapshot swings the 3D wiper blades, draws
// the through-glass droplet overlay in ui.js, names itself on the HUD
// and eases every assist's held pace while the glass is buried.
const windscreenTracker = createWindscreenTracker();
let lastWindscreen = windscreenTracker.state;
// Oncoming-headlight dazzle (dazzle.js): the afterimage tally — an oncoming
// car's beam (trafficLights range/glow, lined up with the driver's lane)
// washes the view out fast, then lingers for seconds once it has swept
// past. Fed each step in simStep from the traffic snapshot; the snapshot
// drives the cool wash overlay (ui.setDazzleWash), the HUD chip and the
// assist cap. A reset back onto the road clears it with the scene cut;
// a vehicle swap keeps the same driver's eyes, spots and all.
const dazzleTracker = createDazzleTracker();
let lastDazzle = dazzleTracker.state;
// Emergency vehicle astern (emergency.js): one unit circulates behind
// the player at urgency pace. Recomputed each sim step from the
// traffic snapshot; it drives the pull-over HUD chip, the siren
// level, the verge lane every steering assist yields to and the
// assist pace cap while the way is being made.
let lastEmergency = null;
// Journey milestones (journey.js): every kilometre driven chimes and
// chips briefly; every fifth kilometre names the place reached. The
// tracker is fed the odometer once per frame (see frame()).
const journeyTracker = createJourneyTracker(seed);
let journeyChipTimer = 0;
let journeyChipText = null;
let lastJourney = null;
// Average-speed checks (speedZones.js): seeded signed stretches timed
// between their start/finish cameras. The tracker is fed carS each
// frame; finish events chip briefly, and while inside over the limit
// the running average is named. Rebuilt with the world (seed).
const speedZoneTracker = createSpeedZoneTracker(seed);
let speedChipTimer = 0;
let speedChipText = null;
let lastSpeedZone = null;
let lastSpeedZoneEvent = null;
// Temporary roadworks (roadworks.js): the seeded shoulder closure at
// the car (approach or inside), its signed limit and the lane offset
// that keeps clear of it — fed to the assists and the HUD each step.
let lastRoadwork = null;
// Localized fog banks (fogBanks.js): the seeded bank at/near the car,
// its ramped fog density applied over the scene fog in frame(), and
// its recommended pace capping the assists. localFogDensity smooths
// the applied density so entering/leaving the murk never snaps.
let lastFogBank = null;
let localFogDensity = null;
// Localized hailstorms (hailstorms.js): the seeded convective cell
// at/near the car — its grip cut and drag fold into the dynamics
// surface while on the stones, its recommended pace caps the
// assists, and the HUD names the cell ahead and the stone size
// while inside it.
let lastHail = null;
// Dust devils (dustDevils.js): the seeded funnel at/near the car —
// waiting spinning on its verge, then crossing the tarmac as the car
// draws up. The tracker snapshot drives the pooled funnel view, the
// HUD chip, the assists' devil pace, and the skirt's sideways shove
// through the same lateral-force channel as the gusts and the ford
// current (strongest on a bike, gentlest in the coach).
const dustDevilTracker = createDustDevilTracker();
let lastDustDevil = null;
let lastDustDevilEvent = null;
// Hot-air balloons (balloons.js): the seeded balloon aloft in the
// current flying weather — its ground-track distance for the HUD
// ahead warning, the overhead pass that chimes once per balloon,
// and the view's posed fleet. Pure spectacle: no pace, no push.
const balloonTracker = createBalloonTracker();
let lastBalloon = null;
let balloonChipTimer = 0;
let balloonChipText = null;
// Rainbows (rainbows.js): the seeded bow standing across the road
// in today's shower weather — its plane distance for the HUD ahead
// warning, and the through-pass that chimes once per bow. Pure
// spectacle again: no pace, no push, the shower is reward enough.
const rainbowTracker = createRainbowTracker();
let lastRainbow = null;
let rainbowChipTimer = 0;
let rainbowChipText = null;
// Auroras (aurora.js): the seeded display over tonight's stretch
// of road — its near edge for the HUD ahead warning, the metres
// still to clear while inside, and the entry that chimes once
// per display. Pure spectacle again: the night is reward enough.
const auroraTracker = createAuroraTracker();
let lastAurora = null;
let auroraChipTimer = 0;
let auroraChipText = null;
// Fireflies (fireflies.js): the seeded swarm beside tonight's
// stretch of road — its near edge for the HUD ahead warning, the
// metres still to drift through while inside, and the entry that
// chimes once per swarm. Pure company again: no pace, no push.
const fireflyTracker = createFireflyTracker();
let lastFirefly = null;
let fireflyChipTimer = 0;
let fireflyChipText = null;
// Waystones (waystones.js): the seeded stone just off the verge —
// the next one ahead for the HUD, and the touch that finds it once
// (rolling within touching distance). The one feature that rewards
// leaving the tarmac: a short excursion, counted, never failed.
const waystoneTracker = createWaystoneTracker();
let lastWaystone = null;
let waystoneChipTimer = 0;
let waystoneChipText = null;
// Scenic viewpoints (viewpoints.js): the seeded pull-out at/near the
// car — approach distance, pulled-in state and the stop-to-arrive
// event that chimes once per pad. The tracker is rebuilt with the
// world (seed) like the speed checks.
const viewpointTracker = createViewpointTracker(seed);
let viewpointChipTimer = 0;
let viewpointChipText = null;
let lastViewpoint = null;
let lastViewpointEvent = null;
// Railway level crossings (railCrossings.js): the seeded crossing
// at/ahead of the car on the drive-clock timetable — barriers, stop
// pace for the assists, the solid-arm resolution and the train's
// sound all read from it each step. railClockS is the drive clock
// (seconds spent driving; pauses and the start screen freeze it, so
// a train never jumps while you are away).
let railClockS = 0;
let lastRailCrossing = null;
// Toll plazas (tolls.js): the seeded plaza at/ahead of the car —
// stop at the booth window, pay while stopped, and the arm rises;
// every assist settles at the stop line and rolls through on its
// own, and the lowered arm is solid under the wheels.
const tollTracker = createTollTracker();
let lastToll = null;
let tollChipTimer = 0;
let tollChipText = null;
// Road tunnels (tunnels.js): the seeded bore at/near the car — its
// signed pace caps the assists, its portal-lip depth muffles the
// audio and dims the light, and the tracker fires once per entry
// (headlights on) and exit.
const tunnelTracker = createTunnelTracker();
let lastTunnel = null;
let lastTunnelEvent = null;
let tunnelDarkness = 0; // smoothed darkness driving exposure/IBL dimming
// Road bridges (bridges.js): the seeded span at/near the car — its
// signed pace caps the assists, its exposure amplifies crosswind
// gusts on deck, and the tracker fires once per crossing on/off.
const bridgeTracker = createBridgeTracker();
let lastBridge = null;
let lastBridgeEvent = null;
// Roadside landmarks (landmarks.js): the seeded silhouette at/near the
// car — named on the horizon while approaching, rested while abeam,
// with the tracker firing once per landmark drawn level with.
const landmarkTracker = createLandmarkTracker();
// Roadside villages (villages.js): the seeded inhabited stretch at/near
// the car — its signed 30 km/h pace caps the assists, and the tracker
// choreographs the pedestrians stepping out at the zebra as the car
// draws up (assists settle at the crossing line while they cross).
const villageTracker = createVillageTracker();
let lastVillage = null;
let lastVillageEvent = null;
let lastLandmark = null;
let lastLandmarkEvent = null;
let landmarkChipTimer = 0;
let landmarkChipText = null;
// Roadside wildlife (wildlife.js + wildlifeView.js): seeded herds graze the
// verge, go alert as the car closes, and scatter clear of the road — the
// tracker is rebuilt with the world (seed/biome/season) and fed each frame.
let wildlifeTracker = null;
let lastWildlife = null;
function recreateWildlifeTracker() {
  wildlifeTracker = createWildlifeTracker(seed, {
    biome: settings.location, season: settings.season,
  });
  lastWildlife = null;
}
// Upcoming-bend speed advisory (curveAdvisory.js): the recommended pace
// for the tightest bend inside the braking horizon, shown while the car
// is travelling faster than it (manual / autospeed only — the steering
// assists already brake for corners themselves).
let lastCurveAdvisory = null;
// Natural soundscape (ambience.js): birds/crickets/rain/chime levels
// for the scene the car is in, fed to audio.setAmbience each frame.
let lastAmbience = null;
// Reflector-stud glow (reflectors.js): 0..1 from time/weather/headlights,
// pushed into the road mesh each frame (guarded writes inside).
let reflectorGlowLevel = 0;
// Traffic lamp/beam level (trafficLights.js): how lit traffic cars look
// in this scene, pushed into traffic.update() each frame.
let trafficGlowLevel = 0;
const draftScratch = { strength: 0, gapM: Infinity, lateralM: Infinity };
// Traffic-following state: bumper gap (m) while autodrive/autospeed is
// being capped by a leader ahead, else null (drives the FOLLOWING chip).
let followGapForHud = null;
// True while autodrive is mid-pass in the overtaking lane (drives the
// OVERTAKING chip instead of FOLLOWING).
let overtakingForHud = false;
// Passing rush: whoosh + transient HUD chip when a traffic car draws
// abeam (see vehicle/passing.js). Timer/text drive the chip in frame().
const passTracker = createPassTracker();
let passChipTimer = 0;
let passChipText = null;
let lastPass = null;
// True while the horn is held (outer let: the getState debug closure
// created on the first frame must read the current value, like the
// follow/overtake HUD flags above).
let honking = false;
// Solid traffic: a contact resolves the player out of the other car's
// box (collision.js); pendingBump is sounded/jolted once per frame in
// frame(), bumpCooldown stops a scrape machine-gunning the thud.
let pendingBump = null;
let bumpCooldown = 0;
let bumpChipTimer = 0;
let bumpChipText = null;
let bumps = 0;
let lastBump = null;
// Solid roadside props (propCollision.js): a tree/rock/house contact
// shares the bump cooldown/thud above; propHits counts them for debug.
let propHits = 0;
let lastPropHit = null;
const VEHICLE_LENGTHS = { coupe: 4.6, bike: 2.2, coach: 12 };
const VEHICLE_WIDTHS = { coupe: 1.95, bike: 0.7, coach: 2.5 };
function groundInfo(x, z, heading, hintS) {
  const near = road.nearest(x, z, hintS);
  const halfW = road.widthAt(near.s);
  const onRoad = Math.abs(near.lat) <= halfW + 0.4;
  let y, slope;
  if (onRoad) {
    y = near.y;
    slope = near.slope ?? road.sampleAt(near.s).slope;
  } else {
    y = terrain.heightAt(x, z);
    const fx = -Math.sin(heading), fz = -Math.cos(heading);
    slope = (terrain.heightAt(x + fx * 2, z + fz * 2) - terrain.heightAt(x - fx * 2, z - fz * 2)) / 4;
  }
  // Per-wheel ground offsets (relative to centre height) for suspension loads.
  // Road s/lat are approximated from the centre sample: s += forward offset,
  // lat += rightward offset — exact enough while the car roughly follows the road.
  const fx = -Math.sin(heading), fz = -Math.cos(heading);
  const rx = Math.cos(heading), rz = -Math.sin(heading);
  const wheelGround = wheelLayout(settings.vehicle).map((w) => {
    const sw = near.s + w.a;
    let wy;
    if (Math.abs(near.lat + w.y) <= road.widthAt(sw) + 0.4) wy = road.sampleAt(sw).y;
    else wy = terrain.heightAt(x + fx * w.a + rx * w.y, z + fz * w.a + rz * w.y);
    return wy - y;
  });
  return { near, halfW, onRoad, y, slope, wheelGround };
}
function resetCarToRoad(s, keepSpeed) {
  const smp = road.sampleAt(s);
  vehicle.x = smp.x; vehicle.z = smp.z; vehicle.y = smp.y;
  vehicle.heading = smp.heading;
  const sp = keepSpeed ? clamp(vehicle.speed, 0, 12) : 0;
  vehicle.speed = sp;
  vehicle.latSpeed = 0;
  vehicle.vx = -Math.sin(smp.heading) * sp;
  vehicle.vz = -Math.cos(smp.heading) * sp;
  vehicle.yawRate = 0;
  if (Array.isArray(vehicle.wheels)) {
    const Rw = (VEHICLE_SPECS[settings.vehicle] || VEHICLE_SPECS.coupe).wheelRadius;
    for (const w of vehicle.wheels) { w.omega = sp / Rw; w.alpha = 0; w.slipRatio = 0; }
  }
  carS = s;
  vehicle.s = s;
  draftStrength = 0;
  rumbleStrength = 0; // a teleport must not keep buzzing on fresh tarmac
  lastRumble = null;
  lastGust = null; // …nor keep shoving the car sideways after a reset
  lastPuddle = null; // …nor keep aquaplaning after a reset
  lastBlackIce = null; // …nor keep sliding on the old glaze
  lastBlackIceAhead = null;
  lastBlackIceAvoidance = null;
  lastMud = null; // …nor keep slipping on the old slick
  lastMudAhead = null;
  lastMudAvoidance = null;
  lastOil = null; // …nor keep sliding on the old rainbow film
  lastOilAhead = null;
  lastOilAvoidance = null;
  lastPothole = null; // …nor keep rattling over the old crater
  lastPotholeHit = null;
  lastPotholeAvoidance = null;
  potholeTracker.reset(); // …nor thud for landing in fresh tarmac
  lastCattleGrid = null; // …nor keep rattling over the old grid
  lastCattleGridAhead = null;
  lastCattleGridCrossing = null;
  cattleGridTracker.reset(); // …nor thud for landing on fresh bars
  lastSpeedHump = null; // …nor keep riding the old village ridge
  lastSpeedHumpAhead = null;
  lastSpeedHumpCrossing = null;
  speedHumpTracker.reset(); // …nor thud for landing on a fresh crest
  lastSpeedCamera = null; // …nor stay in some van's sights after the reset
  lastSpeedCameraAhead = null;
  lastSpeedCameraFlash = null;
  speedCameraFlashUntil = 0; // …nor keep flashing the old stretch's readout
  speedCameraTracker.reset(); // …nor flash for landing in fresh sights
  lastBreakdown = null; // …nor keep easing for the stranded car left behind
  breakdownChipTimer = 0; // …nor keep the grateful readout from the old road
  breakdownChipText = null;
  breakdownTracker.reset(); // …nor credit a help-stop landed on from the teleport
  lastBrakeFade = brakeFadeTracker.reset(); // …nor arrive back on the road with the old road's cooked discs
  lastWetBrakes = wetBrakeTracker.reset(); // …nor still dripping from the stream left behind
  lastDazzle = dazzleTracker.reset(); // …nor keep seeing spots from a car the teleport left behind
  // Tyre warmth deliberately survives the reset: same tyres, same drive (tyreTemp.js).
  lastCurveAdvisory = null; // …nor keep warning about the old bend
  wildlifeTracker?.reset(); // …nor leave the herds here permanently fled
  lastWildlife = null;
  speedChipTimer = 0; // …nor keep reporting the old stretch's average
  speedChipText = null;
  lastSpeedZone = null;
  lastSpeedZoneEvent = null;
  lastRoadwork = null; // …nor keep slowing and steering for the old roadworks
  lastFogBank = null; // …nor keep driving through the old bank's murk
  lastHail = null; // …nor keep rattling over the old storm's stones
  lastGravel = null; // …nor report the loose stone left behind on reset
  lastRockfall = null; // …nor keep easing off for a hillside left behind
  lastRockfallEvent = null;
  rockfallTracker.reset(); // …nor thud for a stone that already fell
  lastFallenTree = null; // …nor keep shoving off a trunk left behind
  lastFallenTreeAhead = null;
  lastFallenTreeAvoidance = null;
  lastFallenTreeHit = null;
  fallenTreeTracker.reset(); // …nor thud for landing on fresh timber
  lastFord = null; // …nor keep wading a stream left behind on reset
  lastDrift = null; // …nor keep sinking through the old pile
  lastDriftAhead = null;
  lastDriftAvoidance = null;
  localFogDensity = null;
  viewpointChipTimer = 0; // …nor keep inviting you to the old pull-out
  viewpointChipText = null;
  lastViewpoint = null;
  lastViewpointEvent = null;
  viewpointTracker.rearm?.();
  lastRailCrossing = null; // …nor keep waiting at the old crossing's barriers
  lastToll = null; // …nor keep paying at the old plaza's window
  tollChipTimer = 0;
  tollChipText = null;
  tollTracker.reset(); // …nor remember a half-paid toll from the old road
  lastTunnel = null; // …nor keep muffling and dimming for the old bore
  lastTunnelEvent = null;
  tunnelDarkness = 0;
  tunnelTracker.reset(); // …nor count landing in a bore as entering it
  lastBridge = null; // …nor keep easing off for a span left behind
  lastBridgeEvent = null;
  bridgeTracker.reset(); // …nor count landing on a deck as crossing it
  lastLandmark = null; // …nor keep naming a horizon left behind
  lastLandmarkEvent = null;
  landmarkChipTimer = 0;
  landmarkChipText = null;
  landmarkTracker.reset(); // …nor count landing abeam as passing
  lastVillage = null; // …nor keep easing to 30, or stop for peds, on the old stretch
  lastVillageEvent = null;
  villageTracker.reset(); // …nor send the old village's pedestrians stepping out
  sheepTracker.reset(); // …nor send the old flock stepping out under the car
  dustDevilTracker.reset(); // …nor send the old funnel stepping out under the car
  balloonTracker.reset(); // …nor count landing under a balloon as a sighting of it
  lastBalloon = null;
  balloonChipTimer = 0;
  balloonChipText = null;
  rainbowTracker.reset(); // …nor count landing in a bow as passing through it
  lastRainbow = null;
  rainbowChipTimer = 0;
  rainbowChipText = null;
  auroraTracker.reset(); // …nor count landing inside a display as entering it
  lastAurora = null;
  auroraChipTimer = 0;
  auroraChipText = null;
  fireflyTracker.reset(); // …nor count landing inside a swarm as entering it
  lastFirefly = null;
  fireflyChipTimer = 0;
  fireflyChipText = null;
  waystoneTracker.reset(); // …nor count landing on a stone as finding it
  lastWaystone = null;
  waystoneChipTimer = 0;
  waystoneChipText = null;
  lastDustDevil = null;
  lastDustDevilEvent = null;
  lastSheep = null;
  lastSheepEvent = null;
  beamTracker.reset(); // …nor keep auto-dipping main beam for the old road's traffic
  spray.reset?.(); // a teleport must not leave the old plume hanging mid-road
  followGapForHud = null;
  overtakingForHud = false;
  passTracker.reset();
  passChipTimer = 0;
  passChipText = null;
  lastPass = null;
  pendingBump = null;
  bumpCooldown = 0;
  bumpChipTimer = 0;
  bumpChipText = null;
  lastBump = null;
  lastPropHit = null;
}

// ---------- camera / input / audio / ui ----------
const rig = createCameraRig(camera, {
  groundAt: (x, z) => (terrain ? terrain.heightAt(x, z) : 0),
});
rig.attach?.(renderer.domElement);
rig.setMode?.('cine');

const input = createInput();
const audio = createAudio();
const ui = createUI();
ui.setHUDVisible?.(true); // unhide #hud (starts hidden in HTML); CSS gates on is-driving
input.attachTouch?.({
  steer: $('touch-steer'), throttle: $('touch-throttle'),
  boost: $('touch-boost'), handbrake: $('touch-handbrake'), horn: $('touch-horn'), washer: $('touch-washer'),
  gearbox: $('touch-gearbox'), gearDown: $('touch-geardown'), gearUp: $('touch-gearup'),
});
if (input.onAction !== undefined) input.onAction = onAction;
ui.onSetting = onSetting;
ui.onButton = onButton;
for (const [k, v] of Object.entries(settings)) { try { ui.setSetting?.(k, v); } catch { /* noop */ } }

let started = false;
let paused = false;
let muted = false;
let headlightsOn = false;
// Headlight beam (headlightBeam.js): the driver's requested setting cycles
// off → dipped → main on H; the tracker auto-dips main for traffic and the
// effective profile is (re)applied to the car only when it changes.
let beamRequested = 'off';
let lastBeam = null;
let appliedBeamKey = '';
let beamChipTimer = 0;
let beamChipText = null;
const beamTracker = createBeamTracker();
// Manual gearbox (manualGearbox.js): L toggles between the automatic
// box and a held gear the driver shifts with Z/X; the tracker guards
// over-rev downshifts and yields to any driving assist.
const gearboxTracker = createManualGearboxTracker();
let gearboxChipTimer = 0;
let gearboxChipText = null;
let lastGearbox = null;
let assistMode = 'off'; // off | autodrive | autosteer | autospeed
let cruiseSpeed = 23;
let lockSteering = false;
let hudVisible = true;

function applyAudioVolumes() {
  audio.setVolume?.('master', muted ? 0 : settings.volumeMaster);
  audio.setVolume?.('engine', settings.volumeEngine);
  audio.setVolume?.('wind', settings.volumeWind);
  audio.setVolume?.('tyre', settings.volumeTyre);
}
applyAudioVolumes();

const SCENES = [
  { season: 'spring', timeOfDay: 'sunrise', weather: 'clear' },
  { season: 'summer', timeOfDay: 'midday', weather: 'clear' },
  { season: 'summer', timeOfDay: 'sunset', weather: 'clear' },
  { season: 'autumn', timeOfDay: 'sunset', weather: 'cloudy' },
  { season: 'winter', timeOfDay: 'midday', weather: 'cloudy' },
  { season: 'winter', timeOfDay: 'sunset', weather: 'clear' },
  { season: 'spring', timeOfDay: 'midday', weather: 'clear' },
  { season: 'summer', timeOfDay: 'night', weather: 'clear' },
  { season: 'winter', timeOfDay: 'night', weather: 'cloudy' },
  { season: 'autumn', timeOfDay: 'midday', weather: 'clear' },
  { season: 'spring', timeOfDay: 'sunset', weather: 'cloudy' },
  { season: 'winter', timeOfDay: 'sunrise', weather: 'clear' },
];
let sceneIdx = 1;
function applyScene(idx) {
  sceneIdx = ((idx % SCENES.length) + SCENES.length) % SCENES.length;
  const sc = SCENES[sceneIdx];
  settings.season = sc.season; settings.timeOfDay = sc.timeOfDay; settings.weather = sc.weather;
  environment.setSeason?.(sc.season);
  environment.setTimeOfDay?.(sc.timeOfDay);
  environment.setWeather?.(sc.weather);
  terrain?.setSeason?.(sc.season);
  props?.setSeason?.(sc.season);
  recreateWildlifeTracker(); // winter herds are scarcer: re-seed for the new season
  ui.setSetting?.('season', sc.season);
  ui.setSetting?.('timeOfDay', sc.timeOfDay);
  ui.setSetting?.('weather', sc.weather);
  updateHeadlightDefault();
}
function updateHeadlightDefault() {
  const dark = settings.timeOfDay === 'night' || settings.timeOfDay === 'sunset';
  setHeadlights(dark);
}
function setHeadlights(on) {
  beamRequested = on ? 'dipped' : 'off';
  refreshBeam(true);
}
// Re-evaluate the effective beam against current traffic and apply it to
// the car when the profile changed (or when forced, e.g. after a swap).
function refreshBeam(force = false) {
  const res = beamTracker.update({
    requestedMode: beamRequested,
    s: carS, lat: vehicle._lat || 0,
    playerLength: VEHICLE_LENGTHS[settings.vehicle] || 4.6,
    agents: traffic?.getAgents?.() || [],
  });
  lastBeam = res;
  headlightsOn = res.mode !== 'off';
  const key = `${res.mode}|${res.intensityScale}|${res.distanceScale}|${res.angleScale}`;
  if (force || key !== appliedBeamKey) {
    appliedBeamKey = key;
    car.setHeadlights?.(headlightsOn, res);
  }
  return res;
}
function beamChipFor(res) {
  if (!res || res.requestedMode === 'off') return 'LIGHTS OFF';
  if (res.requestedMode === 'main') return res.autoDipped ? 'MAIN BEAM · AUTO-DIPPED' : 'MAIN BEAM';
  return 'DIPPED BEAM';
}

function vehicleSpec() {
  return VEHICLE_SPECS[settings.vehicle] || VEHICLE_SPECS.coupe;
}
function gearboxChip(text) {
  gearboxChipText = text;
  gearboxChipTimer = 2.2;
}
function shiftGearbox(delta) {
  const spec = vehicleSpec();
  const res = gearboxTracker.shift(delta, {
    currentGear: vehicle.gear ?? 1, gearCount: spec.gears.length,
    speedMps: vehicle.speed, gears: spec.gears, wheelRadius: spec.wheelRadius,
    redline: spec.redline,
  });
  if (res.reason === 'over-rev') gearboxChip('DOWNSHIFT DENIED · OVER-REV');
  else if (res.reason === 'top') gearboxChip('TOP GEAR');
  else if (res.reason === 'bottom') gearboxChip('FIRST GEAR');
  else if (res.shifted) gearboxChip(`MANUAL GEARBOX · GEAR ${res.gear}`);
}

function onAction(action) {
  if (!started && action !== 'pause') return;
  switch (action) {
    case 'reset': resetCarToRoad(carS, true); rig.reset?.(); break;
    case 'camera': rig.cycleMode?.(); break;
    case 'cine': rig.setMode?.(rig.mode === 'cine' ? 'chase' : 'cine'); break;
    case 'sceneNext': applyScene(sceneIdx + 1); break;
    case 'scenePrev': applyScene(sceneIdx - 1); break;
    case 'weatherNext': applyScene(sceneIdx + 1); break;
    case 'weatherPrev': applyScene(sceneIdx - 1); break;
    case 'autodrive':
      assistMode = assistMode === 'off' ? 'autodrive' : 'off';
      ui.setAutodriveMode?.(assistMode === 'off' ? null : assistMode);
      break;
    case 'autodriveCycle': {
      const order = ['off', 'autodrive', 'autosteer', 'autospeed'];
      assistMode = order[(order.indexOf(assistMode) + 1) % order.length];
      ui.setAutodriveMode?.(assistMode === 'off' ? null : assistMode);
      break;
    }
    case 'cruise':
      assistMode = assistMode === 'autospeed' ? 'off' : 'autospeed';
      ui.setAutodriveMode?.(assistMode === 'off' ? null : assistMode);
      break;
    case 'cruiseUp': cruiseSpeed = clamp(cruiseSpeed + 2, 6, 45); break;
    case 'cruiseDown': cruiseSpeed = clamp(cruiseSpeed - 2, 6, 45); break;
    case 'headlights': {
      beamRequested = nextBeamMode(beamRequested);
      const res = refreshBeam(true);
      beamChipText = beamChipFor(res);
      beamChipTimer = 2.2;
      break;
    }
    case 'hideUI':
      hudVisible = !hudVisible;
      ui.setHUDVisible?.(hudVisible);
      break;
    case 'lockSteering': lockSteering = !lockSteering; break;
    case 'gearbox': {
      const mode = gearboxTracker.toggle(vehicle.gear ?? 1, vehicleSpec().gears.length);
      gearboxChip(mode === 'manual'
        ? `MANUAL GEARBOX · GEAR ${gearboxTracker.requestedGear} — Z/X TO SHIFT`
        : 'AUTOMATIC GEARBOX');
      break;
    }
    case 'gearDown': shiftGearbox(-1); break;
    case 'gearUp': shiftGearbox(1); break;
    case 'mute':
      muted = !muted;
      audio.setMuted?.(muted);
      break;
    case 'pause': togglePause(); break;
  }
}

function togglePause(force) {
  if (!started) return;
  paused = force !== undefined ? force : !paused;
  ui.showPause?.(paused, `${(odometerM / 1000).toFixed(2)} km driven · seed ${seedCode()}`);
  if (paused) saveAll();
}

function onButton(name) {
  if (name === 'drive') {
    started = true;
    ui.hideStart?.();
    rig.setMode?.('chase');
    audio.unlock?.();
    applyAudioVolumes();
  } else if (name === 'randomSeed' || name === 'newSeed') {
    newRandomDrive();
  } else if (name === 'pause') {
    togglePause();
  } else if (name === 'resume') {
    togglePause(false);
  } else if (name === 'mute') {
    muted = !muted;
    audio.setMuted?.(muted);
  } else if (name === 'camera') {
    rig.cycleMode?.();
  } else if (name === 'seedApply') {
    const el = $('seed-input');
    const val = el ? el.value.trim() : '';
    if (val) {
      seed = hashSeed(val);
      buildWorld();
      ui.setSeedCode?.(seedCode());
      writeHash();
      saveAll();
    }
  } else if (name === 'copyLink') {
    writeHash();
  }
}
function newRandomDrive() {
  seed = (Math.random() * 0xffffffff) >>> 0;
  const rng = createRNG(seed);
  settings.roadStyle = ROAD_STYLE_NAMES[rng.int(ROAD_STYLE_NAMES.length)];
  settings.season = SEASON_NAMES[rng.int(SEASON_NAMES.length)];
  settings.timeOfDay = TIME_NAMES[rng.int(TIME_NAMES.length)];
  settings.weather = rng.next() < 0.3 ? 'cloudy' : 'clear';
  ui.setSetting?.('roadStyle', settings.roadStyle);
  ui.setSetting?.('season', settings.season);
  ui.setSetting?.('timeOfDay', settings.timeOfDay);
  ui.setSetting?.('weather', settings.weather);
  environment.setSeason?.(settings.season);
  environment.setTimeOfDay?.(settings.timeOfDay);
  environment.setWeather?.(settings.weather);
  buildWorld();
  ui.setSeedCode?.(seedCode());
  writeHash();
  saveAll();
}

function onSetting(key, value) {
  settings[key] = value;
  switch (key) {
    case 'location':
    case 'roadStyle':
      buildWorld();
      ui.setSeedCode?.(seedCode());
      break;
    case 'season':
      environment.setSeason?.(value); terrain?.setSeason?.(value); props?.setSeason?.(value);
      recreateWildlifeTracker();
      break;
    case 'timeOfDay':
      environment.setTimeOfDay?.(value); updateHeadlightDefault();
      break;
    case 'weather':
      environment.setWeather?.(value);
      break;
    case 'speedFactor':
    case 'gripFactor':
    case 'drivetrain':
      break;
    case 'vehicle':
      swapVehicle();
      break;
    case 'quality':
      applyPixelRatio();
      onResize();
      buildWorld();
      break;
    case 'units':
      $('speed-unit') && ($('speed-unit').textContent = value === 'mph' ? 'mph' : 'km/h');
      break;
    case 'volumeMaster':
      settings.volumeMaster = value;
      if (!muted) audio.setVolume?.('master', value);
      break;
    case 'volumeEngine': audio.setVolume?.('engine', value); break;
    case 'volumeWind': audio.setVolume?.('wind', value); break;
    case 'volumeTyre': audio.setVolume?.('tyre', value); break;
    case 'reduceShake': rig.setReduceShake?.(value); break;
    case 'camDistance': rig.setChaseDistance?.(value); break;
    case 'fovKick': rig.setFovKick?.(value); break;
    case 'shakeGain': rig.setShakeGain?.(value); break;
    // Driving tuning keys (steer*/grip*/brake*/absEnabled/…) are read from
    // `settings` by currentTuning() on every sim step — nothing else to do.
  }
  ui.setSeedCode?.(seedCode());
}

let saveTimer = 0;
function saveAll() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ settings, profile }));
  } catch { /* storage unavailable */ }
}
window.addEventListener('beforeunload', saveAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveAll(); });

// ---------- resize ----------
function onResize() {
  const w = container.clientWidth || window.innerWidth;
  const h = container.clientHeight || window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
window.addEventListener('resize', onResize);

// ---------- main loop ----------
buildWorld();
applyPixelRatio();
onResize();
ui.setSeedCode?.(seedCode());
updateHeadlightDefault();
rig.setReduceShake?.(settings.reduceShake);
applyCameraSettings();

const timer = typeof THREE.Timer === 'function' ? new THREE.Timer() : null;
timer?.connect?.(document);
let lastNow = performance.now();
let accumulator = 0;
const STEP = 1 / 60;
let firstFrame = true;

function simStep(dt) {
  const raw = input.getState();
  let { throttle, brake, steer, boost, handbrake } = raw;
  const washerHeld = !!raw.washer;
  const prevCarS = carS; // for the crossing-barrier resolution below
  vehicle.s = carS;

  // Autodrive keeps the right-hand lane and (when a traffic snapshot is
  // supplied) follows a same-direction leader instead of driving through
  // it; autospeed applies the same follow cap to its held speed.
  followGapForHud = null;
  overtakingForHud = false;
  // Average-speed checks: an assist holding cruise through a signed
  // stretch respects its limit (the driver in manual gets the chip).
  let assistCruiseSpeed = cruiseSpeed;
  // Cooked brakes (brakeFade.js): while the discs cool, every assist
  // eases its held pace off so braking stays gentle and short until
  // the bite comes back; the manual driver just gets the longer pedal.
  if (assistMode !== 'off') {
    assistCruiseSpeed = brakeFadeAssistCap(lastBrakeFade?.heat ?? 0, assistCruiseSpeed);
  }
  // Soaked brakes (wetBrakes.js): while the discs drip, every assist
  // holds a gentler pace so its first stops after water stay gentle
  // until rolling braking dries the pedal back out.
  if (assistMode !== 'off') {
    assistCruiseSpeed = wetBrakeAssistCap(lastWetBrakes?.wetness ?? 0, assistCruiseSpeed);
  }
  // Cold tyres (tyreTemp.js): on stone-cold rubber every assist holds
  // a gentler pace until rolling work brings the tyres in; the manual
  // driver just feels the missing grip and gets the HUD chip.
  if (assistMode !== 'off') {
    assistCruiseSpeed = tyreAssistCap(lastTyreTemp?.temp ?? 1, assistCruiseSpeed);
  }
  // Low-sun glare (sunGlare.js): while the windscreen is washed out
  // by a low sun dead ahead, every assist holds a gentler pace until
  // a bend turns the nose (and the wash) away; the manual driver
  // gets the bloom, the chip and the slower blind bends instead.
  if (assistMode !== 'off') {
    assistCruiseSpeed = glareAssistCap(lastSunGlare?.strength ?? 0, assistCruiseSpeed);
  }
  // Buried windscreen (windscreen.js): while rain or snow covers the
  // glass faster than the wipers clear it, every assist eases its
  // held pace off; the manual driver gets the droplets and the chip.
  if (assistMode !== 'off') {
    assistCruiseSpeed = windscreenAssistCap(
      lastWindscreen?.coverage ?? 0, assistCruiseSpeed, lastWindscreen?.grime ?? 0);
  }
  // Dazzled eyes (dazzle.js): while the afterimage of an oncoming beam
  // lingers, every assist holds a gentler pace until the spots clear;
  // the manual driver just gets the wash and the slower blind seconds.
  if (assistMode !== 'off') {
    assistCruiseSpeed = dazzleAssistCap(lastDazzle?.strength ?? 0, assistCruiseSpeed);
  }
  // Emergency vehicle astern (emergency.js): recomputed here from the
  // freshest snapshot so the caps and the pull-over lane below read
  // the same meeting the HUD and siren will name this frame.
  lastEmergency = computeEmergencyEncounter({
    s: carS, lat: vehicle._lat || 0, speedMps: vehicle.speed,
    agents: traffic?.getAgents?.() || [],
  });
  if (assistMode !== 'off') {
    assistCruiseSpeed = emergencyAssistCap(lastEmergency, assistCruiseSpeed);
  }
  if (assistMode !== 'off') {
    const zoneAhead = speedZoneLayout(carS - 1, carS + 350, road?.seed ?? seed)
      .find((z) => (carS >= z.s0 && carS <= z.s1) || (z.s0 > carS && z.s0 - carS <= 350));
    if (zoneAhead) assistCruiseSpeed = Math.min(assistCruiseSpeed, zoneAhead.limitMps);
  }
  // Temporary roadworks: the signed limit caps every assist while a
  // site is approached or occupied, and the steering assists also
  // shift their lane away from the closed verge (roadworks.js).
  lastRoadwork = computeRoadwork({
    s: carS, seed: road?.seed ?? seed,
    halfWidthM: road ? road.widthAt(carS) : null,
  });
  if (assistMode !== 'off' && lastRoadwork.phase && lastRoadwork.limitMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastRoadwork.limitMps);
  }
  // Localized fog banks: an assist easing toward/through the murk
  // holds the pace the bank's worst visibility allows (fogBanks.js);
  // the driver in manual gets the HUD warning instead. The base
  // density is the scene fog's current value (a floor, never cleared).
  lastFogBank = computeFogBank({
    s: carS, seed: road?.seed ?? seed,
    season: settings.season, timeOfDay: settings.timeOfDay,
    weather: settings.weather, location: settings.location,
    baseFogDensity: environment.getSurface?.().fogDensity,
  });
  if (assistMode !== 'off' && lastFogBank.assistActive && lastFogBank.recommendedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastFogBank.recommendedMps);
  }
  // Localized hailstorms: an assist easing toward/through a cell
  // holds the pace the cell's stones ask for (hailstorms.js); the
  // manual driver gets the HUD warning, the rattling stones and the
  // grip cut while on them. Cells never lie in a bore (the layout
  // rejects them whole), so no tunnel shelter needs asking after.
  lastHail = computeHail({
    s: carS, seed: road?.seed ?? seed,
    season: settings.season, timeOfDay: settings.timeOfDay,
    weather: settings.weather, location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
  });
  if (assistMode !== 'off' && lastHail.assistActive && lastHail.recommendedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastHail.recommendedMps);
  }
  // Dust devils: every assist holds the pace the funnel's skirt asks
  // for while one is about ahead (dustDevils.js); the manual driver
  // gets the HUD warning, the visible funnel stepping out, and the
  // sideways shove through the skirt (folded into the surface below,
  // exactly like a gust).
  lastDustDevil = dustDevilTracker.update({
    s: carS, lat: vehicle._lat || 0, seed: road?.seed ?? seed, dt,
    season: settings.season, timeOfDay: settings.timeOfDay,
    weather: settings.weather, location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
    halfWidthM: road ? road.widthAt(carS) : null,
    vehicle: settings.vehicle, road,
  });
  if (lastDustDevil?.event) lastDustDevilEvent = lastDustDevil.event;
  if (assistMode !== 'off' && lastDustDevil?.assistActive && lastDustDevil.recommendedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastDustDevil.recommendedMps);
  }
  // Hot-air balloons: the seeded balloon aloft in today's flying
  // weather (balloons.js) — named on the HUD from 600 m out, and
  // passing underneath chimes once per balloon. No pace is asked
  // and nothing is pushed: the sky is company, not an obstacle.
  lastBalloon = computeBalloon({
    s: carS, seed: road?.seed ?? seed, timeS: performance.now() / 1000,
    season: settings.season, timeOfDay: settings.timeOfDay,
    weather: settings.weather, location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
  });
  if (balloonTracker.update(lastBalloon)) {
    audio.chime?.(true);
    balloonChipTimer = 4;
    balloonChipText = `${balloonLabel(settings.location)} OVERHEAD`;
  }
  // Rainbows: the seeded bow across the road in today's shower
  // weather (rainbows.js) — named on the HUD from 900 m out, and
  // driving through its plane chimes once per bow. No pace asked.
  lastRainbow = computeRainbow({
    s: carS, seed: road?.seed ?? seed,
    season: settings.season, timeOfDay: settings.timeOfDay,
    weather: settings.weather, location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
  });
  if (rainbowTracker.update(lastRainbow)) {
    audio.chime?.(true);
    rainbowChipTimer = 4;
    rainbowChipText = `${rainbowLabel(settings.location)} OVERHEAD`;
  }
  // Auroras: the seeded display hanging over tonight's stretch
  // (aurora.js) — named on the HUD from 1200 m out, and entering
  // its stretch chimes once per display. No pace asked.
  lastAurora = computeAurora({
    s: carS, seed: road?.seed ?? seed,
    season: settings.season, timeOfDay: settings.timeOfDay,
    weather: settings.weather, location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
  });
  if (auroraTracker.update(lastAurora)) {
    audio.chime?.(true);
    auroraChipTimer = 4;
    auroraChipText = `${auroraLabel(settings.location)} OVERHEAD`;
  }
  // Fireflies: the seeded swarm drifting over tonight's verges
  // (fireflies.js) — named on the HUD from 450 m out, and entering
  // its stretch chimes once per swarm. No pace asked.
  lastFirefly = computeFireflies({
    s: carS, seed: road?.seed ?? seed,
    season: settings.season, timeOfDay: settings.timeOfDay,
    weather: settings.weather, location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
  });
  if (fireflyTracker.update(lastFirefly)) {
    audio.chime?.(true);
    fireflyChipTimer = 4;
    fireflyChipText = `${fireflyLabel(settings.location)} BESIDE THE ROAD`;
  }
  // Waystones: the seeded stone just off the verge (waystones.js) —
  // named ahead with its side, steered into as the car closes, and
  // found once by rolling within touching distance of it. The
  // tracker counts the find; the view dims the stone behind you.
  lastWaystone = computeWaystone({
    s: carS, lat: vehicle._lat || 0, seed: road?.seed ?? seed,
    collectedIds: waystoneTracker.collectedIds(),
  });
  if (waystoneTracker.update(lastWaystone)) {
    audio.chime?.(true);
    waystoneChipTimer = 4;
    waystoneChipText = `${waystoneLabel(settings.location)} FOUND · ${waystoneTracker.found} · ${waystoneKindName(lastWaystone.waystone, settings.location).toUpperCase()}`;
    lastWaystone = computeWaystone({
      s: carS, lat: vehicle._lat || 0, seed: road?.seed ?? seed,
      collectedIds: waystoneTracker.collectedIds(),
    });
  }
  // Railway level crossings: while the barriers are down ahead, every
  // assist eases to the stop line and waits (railCrossings.js gives
  // the pace that settles there); the manual driver gets the HUD
  // warning and the solid arm.
  lastRailCrossing = computeRailCrossing({
    s: carS, seed: road?.seed ?? seed, timeS: railClockS,
  });
  if (assistMode !== 'off' && lastRailCrossing.mustWait && lastRailCrossing.stopSpeedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastRailCrossing.stopSpeedMps);
  }
  // Toll plazas: while the arm is down ahead, every assist eases
  // to the stop line at the booth window, sits while the toll is
  // taken, and rolls through once the arm rises (tolls.js decides
  // the paying choreography from the car's own pace each step);
  // the manual driver gets the HUD warning and the solid arm.
  lastToll = tollTracker.update({
    s: carS, seed: road?.seed ?? seed, dt, speedMps: vehicle.speed,
  });
  if (assistMode !== 'off' && lastToll.mustWait && lastToll.stopSpeedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastToll.stopSpeedMps);
  }
  if (lastToll.event?.kind === 'paid') {
    audio.chime?.(false);
    tollChipTimer = 3.5;
    tollChipText = `${tollLabel(settings.location)} PAID · GATE OPENING`;
  }
  // Road tunnels: every assist holds the bore's signed pace while
  // approaching or inside it (tunnels.js); the manual driver gets
  // the HUD warning. Crossing a portal fires the tracker once —
  // entering turns the headlights on, since the ceiling lamps are
  // company, not light enough to drive by alone.
  lastTunnel = computeTunnel({
    s: carS, seed: road?.seed ?? seed, timeOfDay: settings.timeOfDay,
  });
  if (assistMode !== 'off' && lastTunnel.assistActive && lastTunnel.recommendedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastTunnel.recommendedMps);
  }
  {
    const tunnelEvent = tunnelTracker.update(lastTunnel);
    if (tunnelEvent) {
      lastTunnelEvent = tunnelEvent;
      if (tunnelEvent.kind === 'entered' && !headlightsOn) setHeadlights(true);
    }
  }
  // Road bridges: every assist holds the span's signed pace while
  // approaching or on deck (bridges.js) — a narrow deck over a drop
  // earns some care; the manual driver gets the HUD warning, and the
  // gust amplification below (exposure) does the shoving.
  lastBridge = computeBridge({ s: carS, seed: road?.seed ?? seed });
  if (assistMode !== 'off' && lastBridge.assistActive && lastBridge.recommendedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastBridge.recommendedMps);
  }
  {
    const bridgeEvent = bridgeTracker.update(lastBridge);
    if (bridgeEvent) lastBridgeEvent = bridgeEvent;
  }
  // Roadside villages: every assist holds the signed 30 km/h pace
  // while approaching or inside the village (villages.js), and while
  // the pedestrians are stepping across the zebra ahead it settles
  // at the crossing line and waits its turn, exactly as at a closed
  // level crossing; the manual driver gets the HUD warning.
  lastVillage = villageTracker.update({
    s: carS, seed: road?.seed ?? seed, dt,
    halfWidthM: road ? road.widthAt(carS) : null, speedMps: vehicle.speed,
  });
  if (lastVillage?.event) lastVillageEvent = lastVillage.event;
  if (assistMode !== 'off' && lastVillage?.assistActive && lastVillage.recommendedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastVillage.recommendedMps);
  }
  if (assistMode !== 'off' && lastVillage?.mustWait && lastVillage.stopSpeedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastVillage.stopSpeedMps);
  }
  // Sheep crossings: every assist holds the crossing pace while a
  // flock is about ahead (sheepCrossings.js), and while the file is
  // actually on the tarmac ahead it settles at the crossing line and
  // waits its turn, exactly as at a zebra or a closed level crossing;
  // the manual driver gets the HUD warning and a bleat as the flock
  // steps out. A held horn hurries the file (and starts it earlier).
  lastSheep = sheepTracker.update({
    s: carS, lat: vehicle._lat || 0, seed: road?.seed ?? seed, dt,
    halfWidthM: road ? road.widthAt(carS) : null,
    speedMps: vehicle.speed, honking, road,
  });
  if (lastSheep?.event) {
    lastSheepEvent = lastSheep.event;
    if (lastSheep.event.kind === 'started') audio.baa?.(0.9);
  }
  if (assistMode !== 'off' && lastSheep?.assistActive && lastSheep.recommendedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastSheep.recommendedMps);
  }
  if (assistMode !== 'off' && lastSheep?.mustWait && lastSheep.stopSpeedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastSheep.stopSpeedMps);
  }
  // Hitchhikers: the seeded traveller on the right verge waits for a
  // stopped car in its own lane (hitchhikers.js); every assist eases
  // to the crawl pace on approach and settles to a stop beside the
  // thumb — and again at the destination while a passenger is aboard
  // — on its own. A motorbike carries nobody, so no thumb waits for
  // one; boarding and alighting chime once with a named chip.
  lastHitch = hitchhikerTracker.update({
    s: carS, lat: vehicle._lat || 0, seed: road?.seed ?? seed, dt,
    halfWidthM: road ? road.widthAt(carS) : null,
    speedMps: vehicle.speed, allowPickup: settings.vehicle !== 'bike',
  });
  if (lastHitch?.event) {
    lastHitchEvent = lastHitch.event;
    const who = riderName(lastHitch.event.rider, settings.location);
    const dest = destinationName(lastHitch.event.rider, settings.location);
    if (lastHitch.event.kind === 'picked-up') {
      audio.chime?.(false);
      hitchChipText = `${who.toUpperCase()} ABOARD · → ${dest.toUpperCase()}`;
    } else {
      audio.chime?.(true);
      hitchChipText = `${who.toUpperCase()} ARRIVED · ${dest.toUpperCase()}`;
    }
    hitchChipTimer = 3.5;
  }
  if (assistMode !== 'off' && lastHitch?.assistActive && lastHitch.recommendedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastHitch.recommendedMps);
  }
  if (assistMode !== 'off' && lastHitch?.mustWait && lastHitch.stopSpeedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastHitch.stopSpeedMps);
  }
  // Broken-down cars: the seeded stranded car on the right verge
  // (breakdowns.js) — every assist eases to its passing pace on
  // approach and settles to a stop beside the bonnet-up car on its
  // own; a stop held beside them in your own lane fires the grateful
  // wave and chime once. Rolling past slowly is still fine.
  lastBreakdown = breakdownTracker.update({
    s: carS, lat: vehicle._lat || 0, seed: road?.seed ?? seed, dt,
    halfWidthM: road ? road.widthAt(carS) : null,
    speedMps: vehicle.speed,
  });
  if (lastBreakdown?.event) {
    lastBreakdownEvent = lastBreakdown.event;
    audio.chime?.(true);
    const cause = breakdownCauseLabel(lastBreakdown.event.breakdown, settings.location);
    breakdownChipText = `${breakdownLabel(settings.location)} · ${cause} · HELPED`;
    breakdownChipTimer = 3.5;
  }
  if (assistMode !== 'off' && lastBreakdown?.assistActive && lastBreakdown.recommendedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastBreakdown.recommendedMps);
  }
  if (assistMode !== 'off' && lastBreakdown?.mustWait && lastBreakdown.stopSpeedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastBreakdown.stopSpeedMps);
  }
  // Loose gravel stretches: every assist holds the stretch's own pace
  // while approaching or on the loose stone (gravel.js); the manual
  // driver gets the HUD warning and the vaguer steering instead.
  lastGravel = computeGravel({
    s: carS, seed: road?.seed ?? seed,
    suitability: computeGravelSuitability({
      season: settings.season, location: settings.location,
      precipitation: environment.getSurface?.().precipitation,
    }),
  });
  if (assistMode !== 'off' && lastGravel.assistActive && lastGravel.recommendedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastGravel.recommendedMps);
  }
  // Falling-rock zones: every assist holds the zone's pace while
  // approaching or under the face (rockfall.js); the steering assists
  // also step their lane away from the hill (lane offset below), and
  // a scheduled stone letting go ahead thuds once as it comes down.
  lastRockfall = computeRockfall({
    s: carS, seed: road?.seed ?? seed,
    suitability: computeRockfallSuitability({
      season: settings.season, location: settings.location,
      precipitation: environment.getSurface?.().precipitation,
    }),
    halfWidthM: road ? road.widthAt(carS) : null,
  });
  if (assistMode !== 'off' && lastRockfall.assistActive && lastRockfall.recommendedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastRockfall.recommendedMps);
  }
  if (assistMode !== 'off' && lastFord.assistActive && lastFord.recommendedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastFord.recommendedMps);
  }
  {
    const fallEvent = rockfallTracker.update(lastRockfall);
    if (fallEvent) {
      lastRockfallEvent = fallEvent;
      audio.bump?.(0.35 + 0.3 * (fallEvent.severity || 0.5));
    }
  }
  // Fallen trees: every assist holds the pace past the next trunk
  // in its band (fallenTrees.js); the steering assists step their
  // lane past its tip below, and the manual driver gets the HUD
  // warning, the solid trunk and the strike feedback.
  fallenTreeSuitabilityNow = computeFallenTreeSuitability({
    season: settings.season, timeOfDay: settings.timeOfDay,
    weather: settings.weather, location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
  });
  lastFallenTreeAhead = road ? nextFallenTree({
    s: carS, lat: vehicle._lat ?? 0, halfWidth: road.widthAt(carS),
    seed: road.seed ?? seed, suitability: fallenTreeSuitabilityNow,
    vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
  }) : null;
  if (assistMode !== 'off' && lastFallenTreeAhead?.assistActive && lastFallenTreeAhead.recommendedMps != null) {
    assistCruiseSpeed = Math.min(assistCruiseSpeed, lastFallenTreeAhead.recommendedMps);
  }
  // Road fords: every assist holds the crossing's pace while
  // approaching or wading (fords.js); the manual driver gets the HUD
  // warning, the grip cut/drag below and the current's sideways shove.
  lastFord = computeFord({
    s: carS, lat: vehicle._lat ?? 0, seed: road?.seed ?? seed,
    suitability: computeFordSuitability({
      season: settings.season, location: settings.location,
      precipitation: environment.getSurface?.().precipitation,
    }),
    halfWidthM: road ? road.widthAt(carS) : null,
  });
  // Wind-blown drifts: the seeded pile at the car (drifts.js) — deep
  // in falling snow and winter, leaf drifts in autumn, dust offworld.
  // Every assist holds the pile's pace approaching or in it, and the
  // steering assists step clear of a narrow pile (avoidance below).
  const driftSuitabilityNow = computeDriftSuitability({
    season: settings.season, location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
  });
  lastDriftKind = computeDriftKind({
    season: settings.season, location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
  });
  lastDrift = computeDrift({
    s: carS, lat: vehicle._lat ?? 0, halfWidth: road ? road.widthAt(carS) : null,
    speed: vehicle.speed, seed: road?.seed ?? seed,
    vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
    suitability: driftSuitabilityNow,
  });
  lastDriftAhead = !lastDrift ? nextDrift({
    s: carS, lat: vehicle._lat ?? 0, halfWidth: road ? road.widthAt(carS) : null,
    seed: road?.seed ?? seed,
    vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
    suitability: driftSuitabilityNow,
  }) : null;
  if (assistMode !== 'off') {
    const driftPace = lastDrift?.recommendedMps
      ?? (lastDriftAhead && lastDriftAhead.distanceM <= DRIFT_ASSIST_M
        ? lastDriftAhead.recommendedMps : null);
    if (driftPace != null) assistCruiseSpeed = Math.min(assistCruiseSpeed, driftPace);
  }
  lastDriftAvoidance = (assistMode === 'autodrive' || assistMode === 'autosteer') && road
    ? driftAvoidance({
      s: carS, lat: vehicle._lat ?? 0, halfWidth: road.widthAt(carS),
      speed: vehicle.speed, seed: road.seed ?? seed,
      vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
      suitability: driftSuitabilityNow,
    })
    : null;
  // Cattle grids: the seeded steel crossing at/near the car
  // (cattleGrids.js) — every assist holds the grid's signed pace
  // approaching or on the bars; the manual driver gets the HUD
  // warning, the grip cut/drag below and the bar-by-bar rattle.
  // The tracker fires once per grid at pace (applied after the step).
  lastCattleGrid = computeCattleGrid({
    s: carS, lat: vehicle._lat ?? 0, halfWidth: road ? road.widthAt(carS) : null,
    speed: vehicle.speed, seed: road?.seed ?? seed,
  });
  lastCattleGridAhead = !lastCattleGrid ? nextCattleGrid({
    s: carS, seed: road?.seed ?? seed,
  }) : null;
  const cattleGridEvent = cattleGridTracker.update(lastCattleGrid, vehicle.speed);
  if (assistMode !== 'off') {
    const gridPace = lastCattleGrid?.recommendedMps
      ?? (lastCattleGridAhead && lastCattleGridAhead.distanceM <= CATTLE_GRID_ASSIST_M
        ? lastCattleGridAhead.recommendedMps : null);
    if (gridPace != null) assistCruiseSpeed = Math.min(assistCruiseSpeed, gridPace);
  }
  // Village speed humps: the striped ridge at/near the car
  // (speedHumps.js) — every assist holds the hump's pace approaching
  // or on the ridge; the manual driver gets the HUD warning, the
  // lift, the crest grip cut/drag below and the thump. The tracker
  // fires once per hump at pace (applied after the step).
  lastSpeedHump = computeSpeedHump({
    s: carS, lat: vehicle._lat ?? 0, halfWidth: road ? road.widthAt(carS) : null,
    speed: vehicle.speed, seed: road?.seed ?? seed, vehicle: settings.vehicle,
  });
  lastSpeedHumpAhead = !lastSpeedHump ? nextSpeedHump({
    s: carS, seed: road?.seed ?? seed,
  }) : null;
  const speedHumpEvent = speedHumpTracker.update(lastSpeedHump, vehicle.speed);
  if (assistMode !== 'off') {
    const humpPace = lastSpeedHump?.recommendedMps
      ?? (lastSpeedHumpAhead && lastSpeedHumpAhead.distanceM <= SPEED_HUMP_ASSIST_M
        ? lastSpeedHumpAhead.recommendedMps : null);
    if (humpPace != null) assistCruiseSpeed = Math.min(assistCruiseSpeed, humpPace);
  }
  // Speed camera vans: the van in whose sights the car sits
  // (speedCameras.js) — every assist holds that van's signed limit
  // approaching or in the sights; the manual driver gets the HUD
  // warning, and an over-limit pass earns the lens flash, the
  // chirp and the readout below (applied after the step).
  lastSpeedCamera = computeSpeedCamera({
    s: carS, seed: road?.seed ?? seed,
  });
  lastSpeedCameraAhead = !lastSpeedCamera ? nextSpeedCamera({
    s: carS, seed: road?.seed ?? seed,
  }) : null;
  const speedCameraEvent = speedCameraTracker.update(lastSpeedCamera, vehicle.speed);
  if (assistMode !== 'off') {
    const cameraPace = lastSpeedCamera?.limitMps
      ?? (lastSpeedCameraAhead && lastSpeedCameraAhead.distanceM <= SPEED_CAMERA_ASSIST_M
        ? lastSpeedCameraAhead.recommendedMps : null);
    if (cameraPace != null) assistCruiseSpeed = Math.min(assistCruiseSpeed, cameraPace);
  }
  if (speedCameraEvent) {
    speedCameraFlashes += 1;
    lastSpeedCameraFlash = speedCameraEvent;
    speedCameraFlashUntil = performance.now() + 4000;
    speedCameraView.triggerFlash?.(speedCameraEvent.van.id, performance.now() / 1000);
    audio.cameraChirp?.();
  }
  // Farm-gate mud: the slick at the car (mud.js) — every assist holds
  // the slick's pace approaching or in it, and the steering assists
  // step their lane clear of a slick that can be stepped around; the
  // grip cut/drag and the glass grime fold in below.
  const mudSuitabilityNow = computeMudSuitability({
    season: settings.season, weather: settings.weather,
    location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
  });
  lastMud = road && mudSuitabilityNow > 0 ? computeMud({
    s: carS, lat: vehicle._lat ?? 0, halfWidth: road.widthAt(carS),
    speed: vehicle.speed, seed: road.seed ?? seed,
    vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
    suitability: mudSuitabilityNow,
  }) : null;
  lastMudAhead = !lastMud && mudSuitabilityNow > 0 && road ? nextMud({
    s: carS, lat: vehicle._lat ?? 0, halfWidth: road.widthAt(carS),
    seed: road.seed ?? seed,
    vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
    suitability: mudSuitabilityNow,
  }) : null;
  if (assistMode !== 'off') {
    const mudPace = lastMud?.recommendedMps
      ?? (lastMudAhead && lastMudAhead.distanceM <= MUD_ASSIST_M
        ? lastMudAhead.recommendedMps : null);
    if (mudPace != null) assistCruiseSpeed = Math.min(assistCruiseSpeed, mudPace);
  }
  lastMudAvoidance = (assistMode === 'autodrive' || assistMode === 'autosteer') && road
    ? mudAvoidance({
      s: carS, lat: vehicle._lat ?? 0, halfWidth: road.widthAt(carS),
      speed: vehicle.speed, seed: road.seed ?? seed,
      vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
      suitability: mudSuitabilityNow,
    })
    : null;
  // Diesel/oil spills: the film at the car (oilSpills.js) — every assist
  // holds the spill's pace approaching or in it, and the steering
  // assists step their lane clear of a spill that can be stepped
  // around; the grip cut (heavy, drag-free) and the glass grime fold
  // in below.
  const oilSuitabilityNow = computeOilSuitability({
    season: settings.season, weather: settings.weather,
    location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
  });
  lastOil = road && oilSuitabilityNow > 0 ? computeOilSpill({
    s: carS, lat: vehicle._lat ?? 0, halfWidth: road.widthAt(carS),
    speed: vehicle.speed, seed: road.seed ?? seed,
    vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
    suitability: oilSuitabilityNow,
  }) : null;
  lastOilAhead = !lastOil && oilSuitabilityNow > 0 && road ? nextOilSpill({
    s: carS, lat: vehicle._lat ?? 0, halfWidth: road.widthAt(carS),
    seed: road.seed ?? seed,
    vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
    suitability: oilSuitabilityNow,
  }) : null;
  if (assistMode !== 'off') {
    const oilPace = lastOil?.recommendedMps
      ?? (lastOilAhead && lastOilAhead.distanceM <= OIL_ASSIST_M
        ? lastOilAhead.recommendedMps : null);
    if (oilPace != null) assistCruiseSpeed = Math.min(assistCruiseSpeed, oilPace);
  }
  lastOilAvoidance = (assistMode === 'autodrive' || assistMode === 'autosteer') && road
    ? oilAvoidance({
      s: carS, lat: vehicle._lat ?? 0, halfWidth: road.widthAt(carS),
      speed: vehicle.speed, seed: road.seed ?? seed,
      vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
      suitability: oilSuitabilityNow,
    })
    : null;
  // Fallen trees ahead: the steering assists step their lane past
  // the next trunk's tip (fallenTrees.js), bracing at the pace
  // above through a span that leaves no line on the road.
  lastFallenTreeAvoidance = (assistMode === 'autodrive' || assistMode === 'autosteer') && road
    ? fallenTreeAvoidance({
      s: carS, lat: vehicle._lat ?? 0, halfWidth: road.widthAt(carS),
      speed: vehicle.speed, seed: road.seed ?? seed,
      vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
      suitability: fallenTreeSuitabilityNow,
    })
    : null;
  // Potholes ahead: the steering assists step their lane clear of the
  // next crater in their band (potholes.js finds the line), unless the
  // roadworks lane offset already governs this stretch.
  lastPotholeAvoidance = (assistMode === 'autodrive' || assistMode === 'autosteer') && road
    ? potholeAvoidance({
      s: carS, lat: vehicle._lat ?? 0, halfWidth: road.widthAt(carS),
      speed: vehicle.speed, seed: road.seed ?? seed,
      vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
    })
    : null;
  // Black ice ahead: the steering assists likewise step clear of a
  // narrow glazed patch in their band (blackIce.js), bracing through
  // wide glaze that cannot be stepped around on the road.
  lastBlackIceAvoidance = (assistMode === 'autodrive' || assistMode === 'autosteer') && road
    ? blackIceAvoidance({
      s: carS, lat: vehicle._lat ?? 0, halfWidth: road.widthAt(carS),
      speed: vehicle.speed, seed: road.seed ?? seed,
      vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
      suitability: computeBlackIceSuitability({
        season: settings.season, timeOfDay: settings.timeOfDay,
        weather: settings.weather, location: settings.location,
        precipitation: environment.getSurface?.().precipitation,
      }),
    })
    : null;
  const trafficOpts = assistMode !== 'off' ? {
    cruiseSpeed: assistCruiseSpeed,
    traffic: traffic?.getAgents?.() || [],
    playerLength: VEHICLE_LENGTHS[settings.vehicle] || 4.6,
    // Only full autodrive may pull out and pass; autosteer/autospeed keep
    // following in lane (the driver steers / pedals).
    allowOvertake: assistMode === 'autodrive',
    // An emergency unit close astern outranks every other lane
    // courtesy: while it is approaching and the car is still in its
    // path, the steering assists aim for the verge lane and make way
    // (emergency.js) — an explicit lane also pauses any overtake.
    ...((assistMode === 'autodrive' || assistMode === 'autosteer')
      && lastEmergency?.yieldNeeded && lastEmergency.phase === 'approaching'
      && Math.abs(lastEmergency.relM) <= EMERGENCY_YIELD_ASSIST_M && road
      ? { laneOffset: emergencyYieldLaneM(road.widthAt(carS)) }
      // Steering assists give the works room: while approaching or inside
      // a site their pursuit lane steps away from the closed verge. An
      // explicit lane also (correctly) stops autodrive starting a pass
      // through the cones.
      : (assistMode === 'autodrive' || assistMode === 'autosteer')
      && lastRoadwork.laneActive && lastRoadwork.laneOffsetM != null
      ? { laneOffset: lastRoadwork.laneOffsetM }
      // …otherwise past a fallen trunk's tip: timber is solid, so
      // it outranks every merely slippery surface below.
      : lastFallenTreeAvoidance ? { laneOffset: lastFallenTreeAvoidance.laneOffsetM }
      // …otherwise a crater ahead steers the assist around it (like the
      // roadworks lane, an explicit lane pauses an overtake attempt).
      : lastPotholeAvoidance ? { laneOffset: lastPotholeAvoidance.laneOffsetM }
      // …and failing that, a narrow sheet of black ice ahead.
      : lastBlackIceAvoidance ? { laneOffset: lastBlackIceAvoidance.laneOffsetM }
      // …and failing that, around a narrow wind-blown drift.
      : lastDriftAvoidance ? { laneOffset: lastDriftAvoidance.laneOffsetM }
      // …and failing that, off a slick of farm-gate mud.
      : lastMudAvoidance ? { laneOffset: lastMudAvoidance.laneOffsetM }
      // …and failing that, off a film of diesel.
      : lastOilAvoidance ? { laneOffset: lastOilAvoidance.laneOffsetM }
      // …and failing that, clear of a scree face shedding stones.
      : (assistMode === 'autodrive' || assistMode === 'autosteer')
        && lastRockfall?.laneActive && lastRockfall.laneOffsetM != null
        ? { laneOffset: lastRockfall.laneOffsetM } : {}),
  } : null;
  if (assistMode === 'autodrive' || assistMode === 'autosteer') {
    const auto = computeAutodrive(vehicle, road, trafficOpts);
    steer = auto.steer;
    if (assistMode === 'autodrive') {
      throttle = clamp((auto.targetSpeed - vehicle.speed) / 6, 0, 1);
      brake = vehicle.speed > auto.targetSpeed + 5
        ? clamp((vehicle.speed - auto.targetSpeed) / 10, 0, 1) * 0.8 : 0;
      boost = false;
      if (auto.overtaking) overtakingForHud = true;
      else if (auto.following) followGapForHud = auto.followGapM;
    }
  } else if (assistMode === 'autospeed') {
    const auto = computeAutodrive(vehicle, road, trafficOpts);
    const heldSpeed = auto.followSpeed != null ? Math.min(assistCruiseSpeed, auto.followSpeed) : assistCruiseSpeed;
    if (heldSpeed < assistCruiseSpeed) followGapForHud = auto.followGapM;
    throttle = clamp((heldSpeed - vehicle.speed) / 6, 0, 1);
    if (vehicle.speed > heldSpeed + 6) brake = Math.max(brake, 0.5);
  }
  if (lockSteering) steer = 0;

  const g = groundInfo(vehicle.x, vehicle.z, vehicle.heading, carS);
  carS = g.near.s;
  vehicle.s = carS;
  const envSurface = environment.getSurface?.() || { grip: 1, drag: 0 };
  const inWater = !g.onRoad && g.y < (terrain.waterLevel ?? -3) + 0.35;
  // Slipstream: tuck in behind same-direction traffic to shed drag.
  // Smoothed so the tow builds/fades instead of snapping on lane changes.
  computeDraft(
    { s: g.near.s, lat: g.near.lat, speed: vehicle.speed, length: VEHICLE_LENGTHS[settings.vehicle] || 4.6 },
    traffic?.getAgents?.() || [],
    draftScratch,
  );
  draftStrength += (draftScratch.strength - draftStrength) * (1 - Math.exp(-3 * dt));
  // Shoulder rumble: one side on the gravel strip buzzes (fast attack so
  // crossing the edge line is felt at once, quick release back on tarmac).
  lastRumble = computeRumble({
    lat: g.near.lat,
    halfWidth: g.halfW,
    speed: vehicle.speed,
    vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
  });
  rumbleStrength += ((lastRumble ? lastRumble.strength : 0) - rumbleStrength)
    * (1 - Math.exp(-16 * dt));
  if (rumbleStrength < 0.005) rumbleStrength = 0;
  // Crosswind gusts: a seeded field along the road (windGust.js) shoves
  // the car sideways as a real lateral force in the tyre model. Cloudy
  // weather brings proper gusts; clear days stay a faint breeze, and
  // Autodrive simply steers against it like a driver would.
  lastGust = computeWindGust({
    s: g.near.s, weather: settings.weather, season: settings.season,
    location: settings.location, vehicle: settings.vehicle,
    seed, speed: vehicle.speed,
  });
  // On a bridge deck there is nothing to shelter behind: the same
  // gust field bites harder the deeper into the span you are
  // (bridges.js exposure), so the push grows midspan and eases off
  // at the abutments. The chip/audio read the amplified strength.
  if (lastGust && lastBridge?.inside && lastBridge.exposure > 0) {
    const gain = 1 + lastBridge.exposure * BRIDGE_WIND_GAIN;
    lastGust = {
      ...lastGust,
      windMps: lastGust.windMps * gain,
      accelMps2: clamp(lastGust.accelMps2 * gain, -1.8, 1.8),
      strength: clamp(lastGust.strength * (0.7 + 0.3 * gain), 0, 1),
      gusting: lastGust.strength * (0.7 + 0.3 * gain) >= 0.45,
    };
  }
  // Standing water: a seeded puddle/slush patch in the wheel tracks at
  // the car's (s, lat) sheds grip — harder the faster you hit water —
  // and drags, so a patch is something to steer around or brace for.
  lastPuddle = g.onRoad ? computePuddle({
    s: g.near.s, lat: g.near.lat, halfWidth: g.halfW,
    // road.seed (hashed in createRoad) — the same seed roadMesh paints from.
    speed: vehicle.speed, seed: road?.seed ?? seed,
    vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
    kind: computePuddleKind({ precipitation: envSurface.precipitation, season: settings.season }),
  }) : null;
  // Potholes: a seeded crater in the wheel tracks at the car's (s, lat)
  // sheds a little grip and drags; entering one at pace fires the
  // tracker's once-per-crater event (applied after the step below).
  lastPothole = g.onRoad ? computePothole({
    s: g.near.s, lat: g.near.lat, halfWidth: g.halfW,
    speed: vehicle.speed, seed: road?.seed ?? seed,
    vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
  }) : null;
  const potholeEvent = potholeTracker.update(lastPothole, vehicle.speed);
  // Fallen trees: a seeded trunk in the car's band sheds a little
  // grip and drags while scraping along it; meeting the bark at
  // pace fires the tracker's once-per-tree event (applied after
  // the step below, like the pothole strike).
  lastFallenTree = g.onRoad ? computeFallenTree({
    s: g.near.s, lat: g.near.lat, halfWidth: g.halfW,
    speed: vehicle.speed, seed: road?.seed ?? seed,
    vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
    suitability: fallenTreeSuitabilityNow,
  }) : null;
  const fallenTreeEvent = fallenTreeTracker.update(lastFallenTree, vehicle.speed);
  // Black ice: on cold clear scenes a seeded glazed patch in the wheel
  // tracks sheds a heavy slice of grip at any pace (bridges freeze
  // first, so deck exposure deepens it) while barely dragging at all;
  // the next patch ahead feeds the HUD warning.
  const iceSuitability = computeBlackIceSuitability({
    season: settings.season, timeOfDay: settings.timeOfDay,
    weather: settings.weather, location: settings.location,
    precipitation: envSurface.precipitation,
  });
  lastBlackIce = g.onRoad && iceSuitability > 0 ? computeBlackIce({
    s: g.near.s, lat: g.near.lat, halfWidth: g.halfW,
    speed: vehicle.speed, seed: road?.seed ?? seed,
    vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
    suitability: iceSuitability,
    exposure: lastBridge?.inside ? (lastBridge.exposure || 0) : 0,
  }) : null;
  lastBlackIceAhead = g.onRoad && iceSuitability > 0 && !lastBlackIce ? nextBlackIce({
    s: g.near.s, lat: g.near.lat, halfWidth: g.halfW, seed: road?.seed ?? seed,
    vehicleHalfWidth: (VEHICLE_WIDTHS[settings.vehicle] || 1.95) / 2,
    suitability: iceSuitability,
  }) : null;
  // Tyre temperature (tyreTemp.js): rolling flex, steering load and
  // pedal work warm the rubber toward grip; standing still cools it
  // back toward the scene air. Fed the commanded inputs before the
  // surface below so this step already feels this step's warmth —
  // cold rubber sheds up to 14% of the road's grip whatever the road.
  lastTyreTemp = tyreTempTracker.update({
    dt, speedMps: vehicle.speed, steer, throttle, brake, handbrake,
    vehicle: settings.vehicle, onRoad: g.onRoad,
    ambientTemp: ambientTyreTemp({ ...settings, precipitation: envSurface.precipitation }),
  });
  // Low-sun glare (sunGlare.js): nose into a low bright sun and the
  // windscreen washes out from the sun's side; inside a tunnel bore
  // there is no sky to glare through. Smoothed so sweeping through a
  // bend blooms and fades instead of strobing.
  {
    const liveSun = environment.getSun?.();
    lastSunGlare = sunGlareTracker.update({
      dt, heading: vehicle.heading,
      sunDir: liveSun?.dir, sunIntensity: liveSun?.intensity,
      inTunnel: !!lastTunnel?.inside,
    });
  }
  // Windscreen weather (windscreen.js): the glass gathers whatever
  // is falling — rain beads, snow settles — while airflow at pace
  // and a tunnel bore's shelter dry it back; the automatic wipers
  // sweep on their own schedule (the bike has no glass to cover).
  lastWindscreen = windscreenTracker.update({
    dt, precipitation: envSurface.precipitation, speedMps: vehicle.speed,
    inTunnel: !!lastTunnel?.inside, hasWindscreen: settings.vehicle !== 'bike',
    // Road grime (windscreen.js): whatever the tyres throw up this
    // step — off-road dust, a gravel stretch, a drift, a ford or
    // standing water, plus a leader's spray when drafting close
    // behind in the rain — coats the glass and stays until washed.
    grime: Math.max(
      g.onRoad ? 0 : 0.7,
      g.onRoad && lastGravel?.inside ? lastGravel.strength : 0,
      g.onRoad && lastDrift ? lastDrift.strength : 0,
      g.onRoad && lastMud ? lastMud.strength : 0,
      g.onRoad && lastOil ? lastOil.strength * 0.8 : 0,
      g.onRoad && lastHail?.inside ? lastHail.strength * 0.55 : 0,
      lastDustDevil ? lastDustDevil.pushStrength * 0.5 : 0,
      g.onRoad && lastFord?.inside ? lastFord.strength * 0.8 : 0,
      inWater ? 0.8 : 0,
      envSurface.precipitation === 'rain' ? (draftStrength || 0) * 0.7 : 0,
    ),
    washer: washerHeld,
  });
  // Oncoming-headlight dazzle (dazzle.js): the freshest traffic snapshot's
  // oncoming beams, weighed by how squarely their lamps line up with this
  // lane and by the scene's lamp glow — the wash rises towards the beam
  // fast, then lingers as an afterimage after the car has swept past.
  lastDazzle = dazzleTracker.update({
    dt, s: g.near.s, lat: g.near.lat, vehicle: settings.vehicle,
    glow: computeTrafficGlow({ timeOfDay: settings.timeOfDay, weather: settings.weather }),
    agents: traffic?.getAgents?.() || [],
  });
  const surface = {
    grip: envSurface.grip * settings.gripFactor * (g.onRoad ? 1 : 0.78) * (inWater ? 0.4 : 1)
      * (lastTyreTemp?.factor ?? 1)
      * (1 - RUMBLE_GRIP_CUT * rumbleStrength) * (lastPuddle ? 1 - lastPuddle.gripCut : 1)
      * (lastPothole ? 1 - lastPothole.gripCut : 1)
      * (lastBlackIce ? 1 - lastBlackIce.gripCut : 1)
      * (g.onRoad && lastGravel?.inside ? 1 - lastGravel.gripCut : 1)
      * (g.onRoad && lastFord?.inside ? 1 - lastFord.gripCut : 1)
      * (g.onRoad && lastDrift ? 1 - lastDrift.gripCut : 1)
      * (g.onRoad && lastMud ? 1 - lastMud.gripCut : 1)
      * (g.onRoad && lastOil ? 1 - lastOil.gripCut : 1)
      * (g.onRoad && lastCattleGrid ? 1 - lastCattleGrid.gripCut : 1)
      * (g.onRoad && lastSpeedHump ? 1 - lastSpeedHump.gripCut : 1)
      * (g.onRoad && lastFallenTree ? 1 - lastFallenTree.gripCut : 1)
      * (g.onRoad && lastHail?.inside ? 1 - lastHail.gripCut : 1),
    drag: envSurface.drag + (g.onRoad ? 0 : 0.55) + (inWater ? 0.5 : 0) + RUMBLE_DRAG * rumbleStrength
      + (lastPuddle ? lastPuddle.dragAdd : 0) + (lastPothole ? lastPothole.dragAdd : 0)
      + (lastBlackIce ? lastBlackIce.dragAdd : 0)
      + (g.onRoad && lastGravel?.inside ? lastGravel.dragAdd : 0)
      + (g.onRoad && lastFord?.inside ? lastFord.dragAdd : 0)
      + (g.onRoad && lastDrift ? lastDrift.dragAdd : 0)
      + (g.onRoad && lastMud ? lastMud.dragAdd : 0)
      + (g.onRoad && lastOil ? lastOil.dragAdd : 0)
      + (g.onRoad && lastCattleGrid ? lastCattleGrid.dragAdd : 0)
      + (g.onRoad && lastSpeedHump ? lastSpeedHump.dragAdd : 0)
      + (g.onRoad && lastFallenTree ? lastFallenTree.dragAdd : 0)
      + (g.onRoad && lastHail?.inside ? lastHail.dragAdd : 0),
    slope: g.slope,
    offroad: !g.onRoad,
    drivetrain: settings.drivetrain,
    vehicle: settings.vehicle,
    wheelGround: g.wheelGround,
    tuning: currentTuning(),
    draft: draftStrength,
    // Gusts shove from the sky; a ford's current shoves from the
    // water — both are a lateral force in the tyre model, so the
    // assists steer against the stream exactly as against the wind.
    crosswind: (lastGust ? lastGust.accelMps2 : 0)
      + (g.onRoad && lastFord?.inside ? lastFord.currentAccelMps2 : 0)
      + (lastDustDevil ? lastDustDevil.pushAccelMps2 : 0),
  };
  const prevSpeed = vehicle.speed;
  // Brake fade (brakeFade.js): the commanded pedal pours heat into
  // the discs (hardest downhill at pace); past the warm band only a
  // shrinking fraction of it reaches the tyres, so a long descent
  // ridden on the brakes asks for a rest — or the handbrake, which
  // is a separate mechanism and never fades.
  lastBrakeFade = brakeFadeTracker.update({
    dt, brake, speedMps: vehicle.speed, slope: g.slope, vehicle: settings.vehicle,
  });
  // Wet brakes (wetBrakes.js): the water under the wheels this step
  // — a lake, a ford, a puddle, or rolling rain spray — soaks the
  // discs while the commanded pedal and airflow dry them; soaked,
  // only part of the pedal arrives until feathering it at speed
  // heats the water off.
  lastWetBrakes = wetBrakeTracker.update({
    dt, brake, speedMps: vehicle.speed, vehicle: settings.vehicle,
    inWater,
    fordStrength: g.onRoad && lastFord?.inside ? lastFord.strength : 0,
    puddleStrength: lastPuddle ? lastPuddle.strength : 0,
    puddleSlush: lastPuddle?.kind === 'slush',
    precipitation: envSurface.precipitation,
  });
  const effectiveBrake = brake * lastBrakeFade.factor * lastWetBrakes.factor;
  // Manual gearbox (manualGearbox.js): resolve the held gear for this
  // step — an active assist keeps the box automatic underneath, and
  // an over-rev downshift request is held at the gear in hand.
  {
    const spec = vehicleSpec();
    lastGearbox = gearboxTracker.resolve({
      currentGear: vehicle.gear ?? 1, gearCount: spec.gears.length,
      speedMps: vehicle.speed, gears: spec.gears, wheelRadius: spec.wheelRadius,
      redline: spec.redline, assistActive: assistMode !== 'off',
    });
  }
  stepVehicle(vehicle, {
    throttle, brake: effectiveBrake, steer, boost, handbrake,
    gearMode: lastGearbox.effectiveMode, requestedGear: lastGearbox.requestedGear,
  }, dt, surface);

  // ground the car (dynamics is planar; height comes from road/terrain)
  const g2 = groundInfo(vehicle.x, vehicle.z, vehicle.heading, carS);
  carS = g2.near.s;
  vehicle.s = carS;
  vehicle.y = g2.y;
  vehicle._slope = g2.slope;
  vehicle._onRoad = g2.onRoad;
  vehicle._lat = g2.near.lat;
  vehicle._wheelGround = g2.wheelGround;
  vehicle._inWater = inWater && !g2.onRoad;
  vehicle._puddleKind = lastPuddle ? lastPuddle.kind : null;
  vehicle._blackIce = lastBlackIce ? lastBlackIce.strength : 0;
  vehicle._gravel = g2.onRoad && lastGravel?.inside ? lastGravel.strength : 0;
  vehicle._ford = g2.onRoad && lastFord?.inside ? lastFord.strength : 0;
  vehicle._drift = g2.onRoad && lastDrift ? lastDrift.strength : 0;
  vehicle._driftKind = lastDriftKind;
  vehicle._mud = g2.onRoad && lastMud ? lastMud.strength : 0;
  vehicle._oil = g2.onRoad && lastOil ? lastOil.strength : 0;
  vehicle._hail = g2.onRoad && lastHail?.inside ? lastHail.strength : 0;
  vehicle._devil = lastDustDevil ? lastDustDevil.pushStrength : 0;
  vehicle._cattleRattle = g2.onRoad && lastCattleGrid ? lastCattleGrid.rattle : 0;
  vehicle._speedHump = g2.onRoad && lastSpeedHump ? lastSpeedHump.strength : 0;
  vehicle._fallenTree = g2.onRoad && lastFallenTree ? lastFallenTree.strength : 0;
  // The ridge is real ground: lift the grounded car by the hump's
  // profile height at its wheels (speedHumps.js scales the rise by
  // wheelbase), so climbing it is a ride up and over, not a decal.
  if (g2.onRoad && lastSpeedHump) vehicle.y += lastSpeedHump.riseM;

  // Pothole strike: entering a crater at pace (potholes.js tracker)
  // tugs the car toward the hole and scrubs speed in proportion to
  // the impact, with the shared bump thud/jolt/chip naming it.
  if (potholeEvent) {
    const sev = potholeEvent.severity;
    vehicle.speed -= Math.sign(vehicle.speed) * Math.abs(vehicle.speed) * 0.1 * sev;
    vehicle.latSpeed = (vehicle.latSpeed || 0) + potholeEvent.side * 1.15 * sev;
    const sy2 = Math.sin(vehicle.heading), cy2 = Math.cos(vehicle.heading);
    vehicle.vx = vehicle.speed * -sy2 + vehicle.latSpeed * cy2;
    vehicle.vz = vehicle.speed * -cy2 + vehicle.latSpeed * -sy2;
    if (Array.isArray(vehicle.wheels)) {
      const Rw2 = (VEHICLE_SPECS[settings.vehicle] || VEHICLE_SPECS.coupe).wheelRadius;
      for (const w of vehicle.wheels) w.omega = vehicle.speed / Rw2;
    }
    potholeHits += 1;
    lastPotholeHit = potholeEvent;
    if (bumpCooldown <= 0) {
      bumpCooldown = 0.5;
      pendingBump = { ...potholeEvent, targetX: undefined };
      lastBump = pendingBump;
      bumps += 1;
    }
  }

  // Cattle-grid crossing: entering the bars at pace (cattleGrids.js
  // tracker) scrubs speed in proportion to the impact, with the
  // shared bump thud/jolt/chip naming the grid.
  if (cattleGridEvent) {
    const sev = cattleGridEvent.severity;
    vehicle.speed -= Math.sign(vehicle.speed) * Math.abs(vehicle.speed) * 0.06 * sev;
    const sy3 = Math.sin(vehicle.heading), cy3 = Math.cos(vehicle.heading);
    vehicle.vx = vehicle.speed * -sy3 + (vehicle.latSpeed || 0) * cy3;
    vehicle.vz = vehicle.speed * -cy3 + (vehicle.latSpeed || 0) * -sy3;
    if (Array.isArray(vehicle.wheels)) {
      const Rw3 = (VEHICLE_SPECS[settings.vehicle] || VEHICLE_SPECS.coupe).wheelRadius;
      for (const w of vehicle.wheels) w.omega = vehicle.speed / Rw3;
    }
    cattleGridCrossings += 1;
    lastCattleGridCrossing = cattleGridEvent;
    if (bumpCooldown <= 0) {
      bumpCooldown = 0.5;
      pendingBump = { ...cattleGridEvent, strength: sev, targetX: undefined };
      lastBump = pendingBump;
      bumps += 1;
    }
  }

  // Speed-hump crossing: cresting a village ridge at pace
  // (speedHumps.js tracker) scrubs speed in proportion to the vault,
  // with the shared bump thud/jolt/chip naming the hump.
  if (speedHumpEvent) {
    const sev = speedHumpEvent.severity;
    vehicle.speed -= Math.sign(vehicle.speed) * Math.abs(vehicle.speed) * 0.08 * sev;
    const sy4 = Math.sin(vehicle.heading), cy4 = Math.cos(vehicle.heading);
    vehicle.vx = vehicle.speed * -sy4 + (vehicle.latSpeed || 0) * cy4;
    vehicle.vz = vehicle.speed * -cy4 + (vehicle.latSpeed || 0) * -sy4;
    if (Array.isArray(vehicle.wheels)) {
      const Rw4 = (VEHICLE_SPECS[settings.vehicle] || VEHICLE_SPECS.coupe).wheelRadius;
      for (const w of vehicle.wheels) w.omega = vehicle.speed / Rw4;
    }
    speedHumpCrossings += 1;
    lastSpeedHumpCrossing = speedHumpEvent;
    if (bumpCooldown <= 0) {
      bumpCooldown = 0.5;
      pendingBump = { ...speedHumpEvent, strength: sev, targetX: undefined };
      lastBump = pendingBump;
      bumps += 1;
    }
  }

  // Fallen-tree strike: meeting the bark at pace (fallenTrees.js
  // tracker) scrubs speed in proportion to the impact and shoves
  // the car away from the trunk, with the shared bump thud/jolt/
  // chip naming the tree. The trunk is solid under the prop
  // collision below either way, so a square hit is also eased out
  // to just touching.
  if (fallenTreeEvent) {
    const sev = fallenTreeEvent.severity;
    vehicle.speed -= Math.sign(vehicle.speed) * Math.abs(vehicle.speed) * 0.22 * sev;
    vehicle.latSpeed = (vehicle.latSpeed || 0) + fallenTreeEvent.pushSide * 1.5 * sev;
    const sy5 = Math.sin(vehicle.heading), cy5 = Math.cos(vehicle.heading);
    vehicle.vx = vehicle.speed * -sy5 + vehicle.latSpeed * cy5;
    vehicle.vz = vehicle.speed * -cy5 + vehicle.latSpeed * -sy5;
    if (Array.isArray(vehicle.wheels)) {
      const Rw5 = (VEHICLE_SPECS[settings.vehicle] || VEHICLE_SPECS.coupe).wheelRadius;
      for (const w of vehicle.wheels) w.omega = vehicle.speed / Rw5;
    }
    fallenTreeHits += 1;
    lastFallenTreeHit = fallenTreeEvent;
    if (bumpCooldown <= 0) {
      bumpCooldown = 0.5;
      pendingBump = { ...fallenTreeEvent, targetX: undefined };
      lastBump = pendingBump;
      bumps += 1;
    }
  }

  // Solid traffic: if the player's box now overlaps a traffic car, ease
  // the car out to just touching and cap/bleed its speed (collision.js)
  // instead of ghosting through. Sound/jolt/chip fire once per frame.
  bumpCooldown -= dt;
  {
    const hit = resolveTrafficCollision(
      {
        s: carS, lat: g2.near.lat, speed: vehicle.speed,
        length: VEHICLE_LENGTHS[settings.vehicle] || 4.6,
        width: VEHICLE_WIDTHS[settings.vehicle] || 1.85,
      },
      traffic?.getAgents?.() || [],
    );
    if (hit) {
      const smp = road.sampleAt(hit.targetS);
      vehicle.x = smp.x + smp.rightX * hit.targetLat;
      vehicle.z = smp.z + smp.rightZ * hit.targetLat;
      vehicle.y = smp.y;
      vehicle.speed = hit.targetSpeedMps;
      const sy = Math.sin(vehicle.heading), cy = Math.cos(vehicle.heading);
      vehicle.vx = vehicle.speed * -sy + (vehicle.latSpeed || 0) * cy;
      vehicle.vz = vehicle.speed * -cy + (vehicle.latSpeed || 0) * -sy;
      if (Array.isArray(vehicle.wheels)) {
        const Rw = (VEHICLE_SPECS[settings.vehicle] || VEHICLE_SPECS.coupe).wheelRadius;
        for (const w of vehicle.wheels) w.omega = vehicle.speed / Rw;
      }
      carS = hit.targetS;
      vehicle.s = carS;
      vehicle._lat = hit.targetLat;
      vehicle._onRoad = Math.abs(hit.targetLat) <= road.widthAt(hit.targetS) + 0.4;
      if (bumpCooldown <= 0) {
        bumpCooldown = 0.5;
        pendingBump = hit;
        lastBump = hit;
        bumps += 1;
      }
    }
  }

  // Solid roadside props: a tree trunk, boulder or house wall the
  // player's box now overlaps eases the car out to just touching and
  // bleeds speed by how hard it was hit (propCollision.js), instead
  // of ghosting through the scenery. Shares the bump thud/jolt/chip
  // (named by prop kind) with traffic contacts, cooldown included.
  {
    const hit = resolvePropCollision(
      {
        x: vehicle.x, z: vehicle.z, heading: vehicle.heading,
        speed: vehicle.speed, vx: vehicle.vx, vz: vehicle.vz,
        length: VEHICLE_LENGTHS[settings.vehicle] || 4.6,
        width: VEHICLE_WIDTHS[settings.vehicle] || 1.85,
      },
      (props?.getObstacles?.() || []).concat(roadworkView.getObstacles?.() || [], landmarkView.getObstacles?.() || [], villageView.getObstacles?.() || [], rockfallView.getObstacles?.() || [], fallenTreeView.getObstacles?.() || [], speedCameraView.getObstacles?.() || [], breakdownView.getObstacles?.() || []),
    );
    if (hit) {
      vehicle.x = hit.targetX;
      vehicle.z = hit.targetZ;
      vehicle.speed = hit.targetSpeedMps;
      const sy = Math.sin(vehicle.heading), cy = Math.cos(vehicle.heading);
      vehicle.vx = vehicle.speed * -sy + (vehicle.latSpeed || 0) * cy;
      vehicle.vz = vehicle.speed * -cy + (vehicle.latSpeed || 0) * -sy;
      if (Array.isArray(vehicle.wheels)) {
        const Rw = (VEHICLE_SPECS[settings.vehicle] || VEHICLE_SPECS.coupe).wheelRadius;
        for (const w of vehicle.wheels) w.omega = vehicle.speed / Rw;
      }
      const g3 = groundInfo(vehicle.x, vehicle.z, vehicle.heading, carS);
      carS = g3.near.s;
      vehicle.s = carS;
      vehicle.y = g3.y;
      vehicle._slope = g3.slope;
      vehicle._onRoad = g3.onRoad;
      vehicle._lat = g3.near.lat;
      vehicle._wheelGround = g3.wheelGround;
      if (bumpCooldown <= 0) {
        bumpCooldown = 0.5;
        pendingBump = hit;
        lastPropHit = hit;
        propHits += 1;
      }
    }
  }

  // Solid crossing barriers: driving into the track band while the
  // arms are down eases the car back out to the stop line and stops
  // it there (railCrossings.js) — a car already on the tracks is let
  // through to clear them. Shares the bump thud/jolt/chip.
  {
    const hit = resolveCrossingBarrier({
      prevS: prevCarS, s: carS, crossing: lastRailCrossing?.crossing || null,
      barrier: lastRailCrossing?.barrier ?? 0, speedMps: vehicle.speed,
      vehicleLengthM: VEHICLE_LENGTHS[settings.vehicle] || 4.6,
    });
    if (hit) {
      const latNow = vehicle._lat ?? 0;
      const smp = road.sampleAt(hit.targetS);
      vehicle.x = smp.x + smp.rightX * latNow;
      vehicle.z = smp.z + smp.rightZ * latNow;
      vehicle.y = smp.y;
      vehicle.speed = hit.targetSpeedMps;
      vehicle.latSpeed = 0;
      vehicle.vx = 0;
      vehicle.vz = 0;
      if (Array.isArray(vehicle.wheels)) {
        for (const w of vehicle.wheels) w.omega = 0;
      }
      carS = hit.targetS;
      vehicle.s = carS;
      vehicle._lat = latNow;
      if (bumpCooldown <= 0) {
        bumpCooldown = 0.5;
        pendingBump = { ...hit, kind: 'barrier', relSpeedMps: Math.abs(hit.strength) * 25 };
        bumps += 1;
      }
    }
  }

  // Solid toll arms: driving into a lowered barrier eases the car
  // back to just clear of the arm and stops it there (tolls.js) —
  // a car already past the line rolls on through. Shares the bump
  // thud/jolt/chip with the crossing barrier above.
  {
    const hit = resolveTollBarrier({
      prevS: prevCarS, s: carS, plaza: lastToll?.plaza || null,
      barrier: lastToll?.barrier ?? 1, speedMps: vehicle.speed,
      vehicleLengthM: VEHICLE_LENGTHS[settings.vehicle] || 4.6,
    });
    if (hit) {
      const latNow = vehicle._lat ?? 0;
      const smp = road.sampleAt(hit.targetS);
      vehicle.x = smp.x + smp.rightX * latNow;
      vehicle.z = smp.z + smp.rightZ * latNow;
      vehicle.y = smp.y;
      vehicle.speed = hit.targetSpeedMps;
      vehicle.latSpeed = 0;
      vehicle.vx = 0;
      vehicle.vz = 0;
      if (Array.isArray(vehicle.wheels)) {
        for (const w of vehicle.wheels) w.omega = 0;
      }
      carS = hit.targetS;
      vehicle.s = carS;
      vehicle._lat = latNow;
      if (bumpCooldown <= 0) {
        bumpCooldown = 0.5;
        pendingBump = { ...hit, kind: 'barrier', relSpeedMps: Math.abs(hit.strength) * 25 };
        bumps += 1;
      }
    }
  }

  const travelled = Math.abs(vehicle.speed) * dt;
  odometerM += travelled;
  profile.totalDistanceM += travelled;
  profile.totalTimeS += dt;
  vehicle.accelLong = dt > 0 ? (vehicle.speed - prevSpeed) / dt : 0;
}

function frame() {
  let dt;
  if (timer) { timer.update(); dt = Math.min(Math.max(timer.getDelta(), 0), 0.1); }
  else {
    const now = performance.now();
    dt = clamp((now - lastNow) / 1000, 0, 0.1);
    lastNow = now;
  }

  if (started && !paused) {
    railClockS += dt; // the crossing timetable runs on driving time (railCrossings.js)
    accumulator += dt * settings.speedFactor;
    let n = 0;
    while (accumulator >= STEP && n < 6) {
      simStep(STEP);
      accumulator -= STEP;
      n++;
    }
    if (n === 6) accumulator = 0;
  }

  // stream world around the car
  const q = QUALITY[settings.quality] || QUALITY.high;
  road.ensureAhead(carS + 60, q.ahead);
  terrain.update(vehicle.x, vehicle.z, carS);
  roadMesh.update(carS);
  props.update({ x: vehicle.x, z: vehicle.z, y: vehicle.y, s: carS, heading: vehicle.heading });
  // Horn: while held, sound it and startle the nearest traffic ahead —
  // a same-direction car in your lane pulls away, an oncoming car hugs
  // the edge (trafficFollow.js applyHornReaction). Silenced on pause.
  honking = Boolean(started && !paused && input.getState().horn);
  audio.setHorn?.(honking);
  // Washer spray hiss while the jets run on the grimy glass.
  audio.setWasher?.(started && !paused && !!lastWindscreen?.washing);
  trafficGlowLevel = computeTrafficGlow({
    timeOfDay: settings.timeOfDay, weather: settings.weather,
  });
  traffic?.update(dt, carS, honking ? {
    s: carS, lat: vehicle._lat || 0,
    length: VEHICLE_LENGTHS[settings.vehicle] || 4.6,
  } : null, trafficGlowLevel, {
    s: carS, lat: vehicle._lat || 0, speed: vehicle.speed,
    length: VEHICLE_LENGTHS[settings.vehicle] || 4.6,
  });
  // Emergency unit (emergency.js): refresh the encounter on the new
  // snapshot and swell the siren with its urgency (silent when paused
  // or not started, like the horn).
  lastEmergency = computeEmergencyEncounter({
    s: carS, lat: vehicle._lat || 0, speedMps: vehicle.speed,
    agents: traffic?.getAgents?.() || [],
  });
  audio.setEmergency?.(started && !paused && lastEmergency?.present ? lastEmergency.urgency * (lastEmergency.phase === 'ahead' ? 0.6 : 1) : 0);
  // Headlight beam: re-evaluate against the fresh traffic snapshot so main
  // beam auto-dips for an oncoming car (or a close leader) and restores
  // itself once the road ahead clears (headlightBeam.js).
  refreshBeam();
  if (beamChipTimer > 0) beamChipTimer -= dt;
  if (gearboxChipTimer > 0) gearboxChipTimer -= dt;

  // Wildlife: herds graze the verge, go alert as the car closes in, and
  // scatter clear of the road (wildlife.js) — a held horn bolts them early.
  // Frozen while paused or before the drive starts (the herd still breathes
  // via the view's clock, it just doesn't wander off).
  lastWildlife = wildlifeTracker?.update({
    s: carS, lat: vehicle._lat || 0, speedMps: vehicle.speed,
    dt: started && !paused ? dt : 0, honking, road,
  }) || null;
  wildlifeView.update(lastWildlife?.animals || [], {
    road, terrain, time: performance.now() / 1000, season: settings.season,
  });

  // Sheep crossings: the flock poses from the tracker snapshot the
  // sim read (sheepCrossings.js) — ambling the crossing line, waiting
  // on its verge — with the advance boards for crossings in the
  // streamed window.
  sheepView.update(lastSheep?.sheep || [], {
    road, terrain, time: performance.now() / 1000, location: settings.location,
    crossings: road ? sheepCrossingLayout(carS - 140, carS + 1100, road.seed ?? seed) : [],
  });

  // Hitchhikers: the waiting traveller poses on the right verge from
  // the layout window (hitchhikerView.js over hitchhikers.js), thumb
  // out; while a passenger is aboard their destination board stands
  // at the stop point.
  hitchhikerView.update({
    road, terrain, time: performance.now() / 1000, location: settings.location,
    carS, riders: road ? hitchhikerLayout(carS - 140, carS + 1100, road.seed ?? seed) : [],
    aboardRider: lastHitch?.aboard ? lastHitch.rider : null,
  });
  if (hitchChipTimer > 0) hitchChipTimer -= dt;
  if (breakdownChipTimer > 0) breakdownChipTimer -= dt;
  if (balloonChipTimer > 0) balloonChipTimer -= dt;
  if (rainbowChipTimer > 0) rainbowChipTimer -= dt;
  if (auroraChipTimer > 0) auroraChipTimer -= dt;
  if (fireflyChipTimer > 0) fireflyChipTimer -= dt;
  if (waystoneChipTimer > 0) waystoneChipTimer -= dt;
  if (tollChipTimer > 0) tollChipTimer -= dt;

  // Passing rush: a traffic car drawing abeam gets a whoosh scaled by
  // closing speed + lateral closeness, and a chip naming the relative
  // speed. Runs once per frame on the fresh traffic snapshot; the
  // tracker suppresses respawn teleports and reverse crossings.
  if (started) {
    // Updated even while paused (events discarded) so the tracker's
    // remembered gaps stay current and no stale crossing fires on resume.
    const ev = passTracker.update(
      { s: carS, lat: vehicle._lat || 0, speed: vehicle.speed, length: VEHICLE_LENGTHS[settings.vehicle] || 4.6 },
      traffic?.getAgents?.() || [],
    );
    if (ev && !paused) {
      lastPass = ev;
      audio.whoosh?.(ev.strength, ev.relSpeedMps);
      const relDisplay = ev.relSpeedMps * 3.6 * (settings.units === 'mph' ? 0.621371 : 1);
      passChipText = `${ev.kind === 'oncoming' ? 'ONCOMING' : 'OVERTAKE'} · ${Math.round(relDisplay)} ${settings.units === 'mph' ? 'mph' : 'km/h'}`;
      passChipTimer = 1.6;
    }
  }
  if (passChipTimer > 0) passChipTimer -= dt;

  // Traffic contact feedback: one dull thud, a camera jolt scaled by
  // impact, and a brief chip naming the relative speed (collision.js).
  if (pendingBump && started && !paused) {
    const ev = pendingBump;
    audio.bump?.(ev.strength);
    rig.addTrauma?.(0.18 + 0.5 * ev.strength);
    const relDisplay = ev.relSpeedMps * 3.6 * (settings.units === 'mph' ? 0.621371 : 1);
    // Prop contacts (propCollision.js) carry targetX and name the prop;
    // traffic contacts keep the plain BUMP label.
    const bumpName = ev.kind === 'barrier' ? 'BARRIER'
      : ev.kind === 'pothole' ? 'POTHOLE'
      : ev.kind === 'cattle-grid' ? 'CATTLE GRID'
      : ev.kind === 'speed-hump' ? 'SPEED HUMP'
      : ev.kind === 'fallentree' ? 'FALLEN TREE'
      : ev.targetX !== undefined ? String(ev.kind || 'prop').toUpperCase() : 'BUMP';
    bumpChipText = relDisplay >= 1
      ? `${bumpName} · ${Math.round(relDisplay)} ${settings.units === 'mph' ? 'mph' : 'km/h'}`
      : bumpName;
    bumpChipTimer = 1.4;
  }
  pendingBump = null;
  if (bumpChipTimer > 0) bumpChipTimer -= dt;

  // Journey milestones: every kilometre of driving chimes softly; every
  // fifth kilometre names the seeded place just reached (journey.js).
  // Fed the odometer (which teleports and reversals cannot inflate), and
  // updated even while paused so a resume never bursts stale milestones.
  if (started) {
    const jev = journeyTracker.update({
      distanceM: odometerM, elevationM: vehicle.y, biome: settings.location,
    });
    if (jev && !paused) {
      lastJourney = jev;
      audio.chime?.(jev.kind === 'place');
      journeyChipText = jev.kind === 'place'
        ? `${String(jev.placeName || 'PLACE').toUpperCase()} · ${jev.km} KM`
        : `${jev.km} KM DRIVEN`;
      journeyChipTimer = jev.kind === 'place' ? 4 : 2.5;
    }
  }
  if (journeyChipTimer > 0) journeyChipTimer -= dt;

  // Average-speed checks: the tracker times the car between a zone's
  // start/finish cameras (speedZones.js). Updated even while paused
  // (events discarded, dt 0) so a resume never bursts a stale result;
  // a finish crossing chips briefly with the measured average.
  if (started) {
    const sz = speedZoneTracker.update({
      s: carS, speedMps: vehicle.speed, dt: paused ? 0 : dt,
    });
    lastSpeedZone = sz;
    if (sz.event && !paused) {
      lastSpeedZoneEvent = sz.event;
      const avg = sz.event.avgMps * 3.6 * (settings.units === 'mph' ? 0.621371 : 1);
      const lim = sz.event.limitMps * 3.6 * (settings.units === 'mph' ? 0.621371 : 1);
      const unit = settings.units === 'mph' ? 'mph' : 'km/h';
      speedChipText = sz.event.compliant
        ? `SPEED CHECK CLEAR · AVG ${Math.round(avg)} ${unit}`
        : `SPEED CHECK · AVG ${Math.round(avg)} ${unit} · LIMIT ${Math.round(lim)}`;
      speedChipTimer = 3.2;
    }
  }
  if (speedChipTimer > 0) speedChipTimer -= dt;
  // Roadside picture: boards + cameras for checks in the streamed window.
  speedZoneView.update(
    speedZoneLayout(carS - 120, carS + 1100, road?.seed ?? seed),
    { road, terrain },
  );
  // Roadside picture: the bus shelters the timetable stops at, in the
  // streamed window (busStopView.js over buses.js stops).
  busStopView.update(
    busStopLayout(carS - 120, carS + 1100, road?.seed ?? seed),
    { road, terrain },
  );
  // Roadside picture: advance board, cone taper, barriers, van and
  // crew for works sites in the streamed window (beacon pulsing).
  roadworkView.update(
    roadworkLayout(carS - 140, carS + 1100, road?.seed ?? seed),
    { road, terrain, time: performance.now() / 1000 },
  );
  // Roadside picture: mist slices + advance board for fog banks in the
  // streamed window (fogBankView.js); a scene too clear for mist
  // (suitability ~0) hides them entirely.
  fogBankView.update(
    fogBankLayout(carS - 140, carS + 1100, road?.seed ?? seed),
    { road, terrain, opacityScale: lastFogBank?.suitability ?? 0 },
  );
  // Storm picture: settled stones + advance boards for hail cells in
  // the streamed window, and stones falling around the car while it
  // is inside one (hailView.js); a scene too calm for convection
  // (suitability ~0) hides the settled stones entirely.
  hailView.update(
    hailLayout(carS - 140, carS + 1100, road?.seed ?? seed),
    {
      road, terrain, dt: paused ? 0 : dt,
      opacityScale: lastHail?.suitability ?? 0,
      strength: started && !paused && lastHail?.inside ? lastHail.strength : 0,
      focus: { x: vehicle.x, y: vehicle.y || 0, z: vehicle.z },
    },
  );
  // Whirlwind picture: spinning funnels posed from the tracker
  // snapshots plus their advance boards (dustDevilView.js); a scene
  // too wet or still for spinners (suitability ~0) hides them entirely.
  dustDevilView.update(lastDustDevil?.devils || [], {
    road, terrain, location: settings.location,
    opacityScale: lastDustDevil?.suitability ?? 0,
    layout: dustDevilLayout(carS - 140, carS + 1100, road?.seed ?? seed),
  });

  // Timber picture: advance boards, stumps and trunks across the
  // tarmac for fallen trees in the streamed window
  // (fallenTreeView.js); a scene too calm for falling timber
  // (suitability under the threshold) hides them entirely.
  fallenTreeView.update(
    fallenTreeLayout(carS - 140, carS + 1100, road?.seed ?? seed),
    {
      road, terrain, location: settings.location, season: settings.season,
      suitability: fallenTreeSuitabilityNow,
    },
  );

  // Scenic viewpoints: the tracker watches for a stop on the pad
  // (viewpoints.js). Updated even while paused (dt 0, events
  // discarded) so a resume never bursts a stale arrival; pulling in
  // and sitting still chimes once per viewpoint with the place named.
  if (started) {
    const vp = viewpointTracker.update({
      s: carS, lat: vehicle._lat ?? 0,
      halfWidthM: road ? road.widthAt(carS) : null,
      speedMps: vehicle.speed, dt: paused ? 0 : dt, biome: settings.location,
    });
    lastViewpoint = vp;
    if (vp.event && !paused) {
      lastViewpointEvent = vp.event;
      audio.chime?.(true);
      viewpointChipText = `VIEWPOINT REACHED · ${String(vp.event.viewpoint.name || 'VIEWPOINT').toUpperCase()}`;
      viewpointChipTimer = 4;
    }
  }
  if (viewpointChipTimer > 0) viewpointChipTimer -= dt;
  // Roadside picture: gravel pads, signs and furniture for pull-outs
  // in the streamed window (viewpointView.js).
  viewpointView.update(
    viewpointLayout(carS - 140, carS + 1100, road?.seed ?? seed, settings.location),
    { road, terrain },
  );
  // Roadside picture: tracks, signals, barriers and trains for
  // crossings in the streamed window (railCrossingView.js), posed
  // from the same drive-clock timetable the physics read.
  railCrossingView.update(
    crossingLayout(carS - 140, carS + 1100, road?.seed ?? seed),
    { road, terrain, timeS: railClockS },
  );
  // Roadside picture: booths, barrier arms and gantry signs for
  // toll plazas in the streamed window (tollView.js), the active
  // plaza's arm posed from the tracker snapshot the sim read.
  tollView.update(
    road ? tollLayout(carS - 140, carS + 1100, road.seed ?? seed) : [],
    {
      road, terrain, location: settings.location,
      activeId: lastToll?.plaza?.id || null,
      barrier: lastToll?.barrier ?? 1,
      phase: lastToll?.phase || 'idle',
    },
  );
  // Roadside picture: ribbed bores, stone portals and ceiling lamps
  // for tunnels in the streamed window (tunnelView.js).
  tunnelView.update(
    tunnelLayout(carS - 140, carS + 1100, road?.seed ?? seed),
    { road, terrain, location: settings.location },
  );
  // Roadside picture: parapets, piers and rivers for bridge spans
  // in the streamed window (bridgeView.js).
  bridgeView.update(
    bridgeLayout(carS - 140, carS + 1100, road?.seed ?? seed),
    { road, terrain, location: settings.location, season: settings.season, seed: road?.seed ?? seed },
  );
  // Roadside landmarks: the tracker fires once as the car draws abeam
  // a seeded silhouette (landmarks.js); updated even while paused
  // (events discarded) so a resume never bursts a stale sighting. The
  // picture (landmarkView.js) streams in a little beyond the horizon.
  if (started) {
    lastLandmark = computeLandmark({ s: carS, seed: road?.seed ?? seed });
    const lmEvent = landmarkTracker.update(lastLandmark);
    if (lmEvent && !paused) {
      lastLandmarkEvent = lmEvent;
      audio.chime?.(false);
      landmarkChipText = `LANDMARK PASSED · ${String(landmarkName(lmEvent.landmark, settings.location)).toUpperCase()}`;
      landmarkChipTimer = 3.5;
    }
  }
  if (landmarkChipTimer > 0) landmarkChipTimer -= dt;
  landmarkView.update(
    landmarkLayout(carS - 200, carS + 1250, road?.seed ?? seed),
    { road, terrain, location: settings.location, time: performance.now() / 1000 },
  );
  // Roadside picture: houses, zebra, lamps and pedestrians for village
  // stretches in the streamed window (villageView.js), with the active
  // village's pair posed from the tracker snapshot the sim read.
  // Roadside picture: scree slopes, fallen stones and stones on the
  // face for rockfall zones in the streamed window (rockfallView.js),
  // its scheduled falls posed from the same progress the HUD reads.
  rockfallView.update(
    rockfallLayout(carS - 140, carS + 1100, road?.seed ?? seed),
    { road, terrain, carS },
  );
  // Roadside picture: advance boards and depth gauges for fords in
  // the streamed window (fordView.js); the water ribbon itself is
  // laid out by roadMesh from the same fordLayout.
  fordView.update(
    fordLayout(carS - 140, carS + 1100, road?.seed ?? seed),
    { road, terrain },
  );
  // Roadside picture: banked piles and advance boards for wind-blown
  // drifts in the streamed window (driftView.js), in today's material.
  driftView.update(
    driftLayout(carS - 140, carS + 1100, road?.seed ?? seed),
    { road, terrain, kind: lastDriftKind, suitability: computeDriftSuitability({
      season: settings.season, location: settings.location,
      precipitation: environment.getSurface?.().precipitation,
    }) },
  );
  // Roadside picture: steel bar pits, gate posts and advance boards
  // for cattle grids in the streamed window (cattleGridView.js).
  cattleGridView.update(
    cattleGridLayout(carS - 140, carS + 1100, road?.seed ?? seed),
    { road, terrain },
  );
  // Roadside picture: striped village ridges and advance boards for
  // speed humps in the streamed window (speedHumpView.js).
  speedHumpView.update(
    speedHumpLayout(carS - 140, carS + 1100, road?.seed ?? seed),
    { road, terrain },
  );
  // Roadside picture: parked camera vans and advance boards for
  // speed checks in the streamed window (speedCameraView.js).
  speedCameraView.update(
    speedCameraLayout(carS - 140, carS + 1100, road?.seed ?? seed),
    { road, terrain, location: settings.location, time: performance.now() / 1000 },
  );
  // Sky picture: striped envelopes in the streamed window, posed
  // wherever the wander has carried them (balloonView.js over
  // balloons.js) — only in flying weather, hidden otherwise.
  balloonView.update(
    road && balloonSuitability({
      season: settings.season, timeOfDay: settings.timeOfDay,
      weather: settings.weather, location: settings.location,
      precipitation: environment.getSurface?.().precipitation,
    }) >= BALLOON_MIN_SUITABILITY
      ? balloonLayout(carS - 300, carS + 1100, road?.seed ?? seed) : [],
    { road, terrain, location: settings.location, time: performance.now() / 1000 },
  );
  // Sky picture: banded bows standing across the streamed window
  // in shower weather (rainbowView.js over rainbows.js) — bold on
  // the approach from 900 m out, gone as the wheels reach the plane.
  rainbowView.update(
    road ? rainbowLayout(carS - 140, carS + 1100, road?.seed ?? seed) : [],
    {
      road, location: settings.location, time: performance.now() / 1000, carS,
      suitability: rainbowSuitability({
        season: settings.season, timeOfDay: settings.timeOfDay,
        weather: settings.weather, location: settings.location,
        precipitation: environment.getSurface?.().precipitation,
      }),
    },
  );
  // Sky picture: rippling night curtains over the streamed
  // window in clear dark weather (auroraView.js over aurora.js)
  // — swelling over the approach from 1000 m out, holding
  // through the stretch, settling away behind it.
  auroraView.update(
    road ? auroraLayout(carS - 300, carS + 2400, road?.seed ?? seed) : [],
    {
      road, location: settings.location, time: performance.now() / 1000, carS,
      suitability: auroraSuitability({
        season: settings.season, timeOfDay: settings.timeOfDay,
        weather: settings.weather, location: settings.location,
        precipitation: environment.getSurface?.().precipitation,
      }),
    },
  );
  // Verge picture: drifting, blinking swarms low over both verges
  // in the streamed window on warm dark nights (fireflyView.js over
  // fireflies.js) — swelling over the approach, holding through
  // the stretch, settling away behind it.
  fireflyView.update(
    road ? fireflyLayout(carS - 200, carS + 900, road?.seed ?? seed) : [],
    {
      road, location: settings.location, time: performance.now() / 1000, carS,
      suitability: fireflySuitability({
        season: settings.season, timeOfDay: settings.timeOfDay,
        weather: settings.weather, location: settings.location,
        precipitation: environment.getSurface?.().precipitation,
      }),
    },
  );
  // Roadside picture: glowing waystones just off the verge in the
  // streamed window (waystoneView.js over waystones.js) — pulsing
  // while unfound, dimmed once the tracker has counted the find.
  waystoneView.update(
    road ? waystoneLayout(carS - 140, carS + 1100, road?.seed ?? seed) : [],
    {
      road, terrain, location: settings.location,
      time: performance.now() / 1000,
      collectedIds: waystoneTracker.collectedIds(),
    },
  );
  // Roadside picture: stranded cars with bonnets up and hazards
  // blinking in the streamed window (breakdownView.js); helped ones
  // settle dark with their bonnets down, per the tracker (breakdowns.js).
  breakdownView.update(
    breakdownLayout(carS - 140, carS + 1100, road?.seed ?? seed),
    {
      road, terrain, location: settings.location, time: performance.now() / 1000,
      helpedIds: breakdownTracker.helpedIds?.() || [],
    },
  );
  villageView.update(
    villageLayout(carS - 140, carS + 1100, road?.seed ?? seed),
    {
      road, terrain, location: settings.location,
      time: performance.now() / 1000, lampGlow: trafficGlowLevel,
      activeVillageId: lastVillage?.village?.id || null,
      activePedestrians: lastVillage?.pedestrians || null,
    },
  );
  if (!started || paused) {
    // Keep the HUD/debug picture current on the frozen clock without
    // running the sim (main reads lastRailCrossing every frame).
    lastRailCrossing = computeRailCrossing({
      s: carS, seed: road?.seed ?? seed, timeS: railClockS,
    });
  }

  // car view (slope pitch is handled inside car.js via surface.slope)
  car.update?.(vehicle, dt, { offroad: !vehicle._onRoad, slope: vehicle._slope || 0, wheelGround: vehicle._wheelGround });
  car.setBrake?.(Math.abs(vehicle.brakeVis || 0) > 0.05);
  // 3D blades show in exterior views; hood/cockpit cameras sit too
  // close to the glass for them (the canvas blade stands in there).
  car.setWipers?.(lastWindscreen?.wiperAngleDeg ?? -55,
    !(rig.mode === 'hood' || rig.mode === 'cockpit'));

  // Wheel spray: dust off-road, a rooster tail in water, wet-road mist,
  // winter slush, or burnout/slide smoke on dry tarmac (spray.js decides).
  spray.update?.(dt, vehicle, {
    vehicle: settings.vehicle,
    onRoad: vehicle._onRoad,
    inWater: vehicle._inWater || vehicle._puddleKind === 'water',
    gravel: vehicle._gravel || 0,
    ford: vehicle._ford || 0,
    drift: vehicle._drift || 0,
    driftKind: vehicle._driftKind || 'snow',
    mud: vehicle._mud || 0,
    precipitation: environment.getSurface?.().precipitation || 'none',
    season: settings.season,
    handbrake: Boolean(input.getState().handbrake),
    enabled: started && !paused,
  });

  // environment + camera
  environment.update?.(dt, { x: vehicle.x, z: vehicle.z, y: vehicle.y });
  // Localized fog: environment.update has just written the scene fog
  // density, so thicken it here while inside a bank (fogBanks.js),
  // smoothed so driving into the murk closes the world down gradually
  // and leaving it opens back up — the scene density is the floor.
  {
    const baseFog = environment.getSurface?.().fogDensity;
    const targetFog = started && !paused && lastFogBank?.inside && lastFogBank.fogDensity != null
      ? Math.max(baseFog ?? 0, lastFogBank.fogDensity)
      : (baseFog ?? null);
    if (targetFog != null && scene.fog) {
      if (localFogDensity == null) localFogDensity = targetFog;
      const k = dt > 0 ? 1 - Math.exp(-2.2 * dt) : 0;
      localFogDensity += (targetFog - localFogDensity) * k;
      if (Math.abs(targetFog - localFogDensity) < 1e-6) localFogDensity = targetFog;
      scene.fog.density = Math.max(baseFog ?? 0, localFogDensity);
    }
  }
  const speedFrac = clamp(Math.abs(vehicle.speed) / TOP_SPEED, 0, 1.4);
  rig.update?.(dt, vehicle, {
    speedFrac,
    boosting: Boolean(input.getState().boost) && vehicle.speed > 4,
    steer: vehicle.steer || 0,
  });
  if (!vehicle._onRoad && Math.abs(vehicle.speed) > 6) rig.addTrauma?.(dt * 0.12);
  // Shoulder strip: a light high-frequency buzz under the car (the
  // off-road line above stays the stronger, slower shake past the verge).
  if (started && !paused && rumbleStrength > 0.02) rig.addTrauma?.(dt * 0.55 * rumbleStrength);
  // Sinking through a drift thumps the bodywork — a soft, speed-sized
  // buzz while the wheels are in the pile (drifts.js bump).
  if (started && !paused && (vehicle._drift || 0) > 0.05) {
    rig.addTrauma?.(dt * 0.4 * vehicle._drift * clamp(Math.abs(vehicle.speed) / 12, 0.3, 1.5));
  }
  // Rolling over a cattle grid rattles bar by bar through the
  // bodywork — a sharper, faster buzz than the drift thump,
  // strongest at motorway pace (cattleGrids.js rattle).
  if (started && !paused && (vehicle._cattleRattle || 0) > 0.05) {
    rig.addTrauma?.(dt * 0.85 * vehicle._cattleRattle * clamp(Math.abs(vehicle.speed) / 14, 0.35, 1.6));
  }
  // Climbing a village speed hump thumps once over the ridge — a
  // soft, speed-sized jolt while the wheels are on the rise
  // (speedHumps.js strength), gentler than the cattle-grid rattle.
  if (started && !paused && (vehicle._speedHump || 0) > 0.05) {
    rig.addTrauma?.(dt * 0.5 * vehicle._speedHump * clamp(Math.abs(vehicle.speed) / 10, 0.3, 1.5));
  }
  audio.setRumble?.(started && !paused ? rumbleStrength : 0);
  // A gusting crosswind buffets the bodywork — a gentler shake than the
  // rumble strip, and only while the gust is actually blowing.
  if (started && !paused && lastGust?.gusting) rig.addTrauma?.(dt * 0.3 * lastGust.strength);
  // Inside a dust devil's skirt the funnel buffets the bodywork the
  // same way — a light shake sized by the shove (dustDevils.js).
  if (started && !paused && (lastDustDevil?.pushStrength || 0) > 0.02) {
    rig.addTrauma?.(dt * 0.35 * lastDustDevil.pushStrength);
  }
  // Stones drumming on the bodywork: a light rapid rattle through
  // the shell while inside a hail cell (hailstorms.js).
  if (started && !paused && lastHail?.inside) rig.addTrauma?.(dt * 0.35 * lastHail.strength);

  // audio
  if (started) {
    audio.setEngine?.({
      speedFrac: clamp(Math.abs(vehicle.speed) / BOOST_SPEED, 0, 1),
      throttle: vehicle.throttleVis || 0,
      surface: vehicle._inWater ? 'offroad'
        : vehicle._puddleKind === 'water' ? 'wet'
        : vehicle._puddleKind === 'slush' ? 'snow'
        : (vehicle._ford || 0) > 0.05 ? 'wet'
        : (vehicle._drift || 0) > 0.05 ? (vehicle._driftKind === 'snow' ? 'snow' : 'offroad')
        : (vehicle._mud || 0) > 0.05 ? 'offroad'
        : (vehicle._oil || 0) > 0.05 ? 'wet'
        : (vehicle._cattleRattle || 0) > 0.05 ? 'offroad'
        : (vehicle._speedHump || 0) > 0.05 ? 'offroad'
        : (vehicle._gravel || 0) > 0.05 ? 'offroad'
        : vehicle._onRoad ? 'road' : 'offroad',
      // Hot discs squeal under the pads while braking (brakeFade.js);
      // it rides the same tyre-screech timbre as a sliding tyre.
      screech: clamp(Math.max(Math.abs(vehicle.latSpeed || 0) / 8, lastBrakeFade?.squeal || 0), 0, 1),
      draft: draftStrength,
      // A dust devil's skirt whooshes through the same gust channel
      // while the car is inside it (dustDevils.js).
      gust: started && !paused
        ? Math.max(lastGust ? lastGust.strength : 0, lastDustDevil?.pushStrength || 0)
        : 0,
    });
  }

  // Natural soundscape: birdsong by day, crickets after dark, rain on
  // the roof in wet weather, mineral chimes offworld — masked by speed
  // (ambience.js decides). Silent before the drive starts / while paused.
  lastAmbience = computeAmbience({
    timeOfDay: settings.timeOfDay, season: settings.season,
    weather: settings.weather, location: settings.location,
    precipitation: environment.getSurface?.().precipitation || 'none',
    speedMps: Math.abs(vehicle.speed),
  });
  // Inside a hail cell the rain bed swells into the stones' patter
  // (hailstorms.js) — the snapshot keeps the scene's own ambience.
  audio.setAmbience?.(started && !paused
    ? (lastHail?.inside
      ? { ...lastAmbience, rainLevel: Math.max(lastAmbience.rainLevel || 0, lastHail.strength) }
      : lastAmbience)
    : null);
  // Crossing bell, horn and passing rumble fade with the train's
  // distance (railCrossings.js decides); silent while paused.
  audio.setRailCrossing?.(started && !paused ? lastRailCrossing : null);
  // Tunnel muffle: the master-bus lowpass closes over the portal lip
  // and opens again at the exit (tunnels.js depth envelope).
  audio.setTunnel?.(started && !paused ? (lastTunnel?.depth || 0) : 0);

  // Reflector studs: bright rows tracing the corridor after dark, pale
  // fittings by day (reflectors.js decides from scene + headlights).
  reflectorGlowLevel = computeReflectorGlow({
    timeOfDay: settings.timeOfDay, weather: settings.weather, headlightsOn,
    beamMode: lastBeam?.mode || 'off',
  });
  roadMesh?.setReflectorGlow?.(reflectorGlowLevel);
  // Standing water follows the precipitation: rain pools, snow slushes,
  // clear days dry the road back out (guarded inside roadMesh).
  roadMesh?.setPuddleKind?.(computePuddleKind({
    precipitation: environment.getSurface?.().precipitation, season: settings.season,
  }));
  // Black ice glaze follows the frost: cold clear scenes grow it, every
  // other scene melts it away (guarded inside roadMesh).
  roadMesh?.setBlackIceSuitability?.(computeBlackIceSuitability({
    season: settings.season, timeOfDay: settings.timeOfDay,
    weather: settings.weather, location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
  }));
  // Loose gravel likewise follows the ground: falling snow buries the
  // stretches, winter packs them down, everything else runs them loose
  // (guarded inside roadMesh).
  roadMesh?.setGravelSuitability?.(computeGravelSuitability({
    season: settings.season, location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
  }));
  // Farm-gate mud likewise follows the fields: wet seasons churn it
  // up, falling snow locks the gates (guarded inside roadMesh).
  roadMesh?.setMudSuitability?.(computeMudSuitability({
    season: settings.season, weather: settings.weather,
    location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
  }));
  // Diesel film likewise follows the wetness of the road: rain floats
  // the rainbow up, falling snow buries it (guarded inside roadMesh).
  roadMesh?.setOilSuitability?.(computeOilSuitability({
    season: settings.season, weather: settings.weather,
    location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
  }));
  // Ford water likewise follows the streams: rain-swollen, a winter
  // trickle, offworld channels steady (guarded inside roadMesh).
  roadMesh?.setFordSuitability?.(computeFordSuitability({
    season: settings.season, location: settings.location,
    precipitation: environment.getSurface?.().precipitation,
  }));

  // HDRI ambience by time/weather + drifting water normals. Inside a
  // tunnel the sky's contribution falls away with the portal-lip
  // darkness envelope (tunnels.js) and the exposure drops with it,
  // so the bore reads as shade lit by its own lamps and your beams.
  tunnelDarkness += (((started && !paused) ? (lastTunnel?.darkness || 0) : 0) - tunnelDarkness)
    * (dt > 0 ? 1 - Math.exp(-2.5 * dt) : 0);
  if (tunnelDarkness < 0.001) tunnelDarkness = 0;
  const envBase = { sunrise: 0.5, midday: 0.95, sunset: 0.38, night: 0.07 }[settings.timeOfDay] ?? 0.9;
  scene.environmentIntensity = envBase * (settings.weather === 'cloudy' ? 0.55 : 1) * (1 - 0.85 * tunnelDarkness);
  renderer.toneMappingExposure = 1.05 * (1 - 0.45 * tunnelDarkness);
  const waterNor = terrain.water?.material?.normalMap;
  if (waterNor) {
    const t = performance.now() / 1000;
    waterNor.offset.set((t * 0.008) % 1, (t * 0.005) % 1);
  }

  // HUD (ui guards redundant writes)
  const kmh = Math.abs(vehicle.speed) * 3.6;
  const displaySpeed = settings.units === 'mph' ? kmh * 0.621371 : kmh;
  ui.setSpeed?.(displaySpeed);
  {
    const spec = VEHICLE_SPECS[settings.vehicle] || VEHICLE_SPECS.coupe;
    ui.setTelemetry?.({
      speed: displaySpeed,
      speedMax: settings.units === 'mph' ? 175 : 280,
      rpmFrac: clamp(((vehicle.rpm ?? spec.idleRpm) - spec.idleRpm) / (spec.redline - spec.idleRpm), 0, 1),
      gear: vehicle.gear ?? 1,
      manual: lastGearbox?.effectiveMode === 'manual',
    });
  }
  ui.setDraft?.(draftStrength);
  ui.setFollow?.(followGapForHud);
  ui.setOvertake?.(started && !paused && overtakingForHud);
  ui.setHorn?.(honking);
  ui.setPass?.(started && !paused && passChipTimer > 0 ? passChipText : null);
  ui.setBump?.(started && !paused && bumpChipTimer > 0 ? bumpChipText : null);
  // Gust chip names the push direction (arrow = where the car is being
  // shoved) and the wind speed, so a drift has an explanation on screen.
  ui.setGust?.(started && !paused && lastGust?.gusting ? (() => {
    const w = Math.abs(lastGust.windMps) * 3.6 * (settings.units === 'mph' ? 0.621371 : 1);
    return `GUST ${lastGust.side > 0 ? '→' : '←'} · ${Math.round(w)} ${settings.units === 'mph' ? 'mph' : 'km/h'}`;
  })() : null);
  ui.setPuddle?.(started && !paused && lastPuddle
    ? (lastPuddle.kind === 'water' ? 'PUDDLE · AQUAPLANING' : 'SLUSH PATCH') : null);
  // Black-ice chip: on the glaze it simply names it; approaching, it
  // names the next patch in the car's band and how far away it starts.
  ui.setBlackIce?.(started && !paused ? (() => {
    if (lastBlackIce) return 'BLACK ICE';
    if (lastBlackIceAhead) return `BLACK ICE AHEAD · IN ${Math.round(lastBlackIceAhead.distanceM)}m`;
    return null;
  })() : null);
  // Mud chip: the slick ahead with its distance while approaching,
  // then the pace to aim for and the metres of earth still to cross
  // while in it (mud.js) — slurry offworld.
  ui.setMud?.(started && !paused && (lastMud || lastMudAhead) ? (() => {
    const label = mudLabel(settings.location);
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    if (lastMud) {
      const aim = Math.round((lastMud.recommendedMps || 0) * 3.6 * conv);
      return `${label} · AIM ${aim} ${unit} · OUT ${Math.round(lastMud.exitDistanceM)}m`;
    }
    return `${label} AHEAD · IN ${Math.round(lastMudAhead.distanceM)}m`;
  })() : null);
  // Diesel chip: the spill ahead with its distance while approaching,
  // then the pace to aim for and the metres of film still to cross
  // while on it (oilSpills.js) — coolant offworld.
  ui.setOil?.(started && !paused && (lastOil || lastOilAhead) ? (() => {
    const label = oilLabel(settings.location);
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    if (lastOil) {
      const aim = Math.round((lastOil.recommendedMps || 0) * 3.6 * conv);
      return `${label} · AIM ${aim} ${unit} · OUT ${Math.round(lastOil.exitDistanceM)}m`;
    }
    return `${label} AHEAD · IN ${Math.round(lastOilAhead.distanceM)}m`;
  })() : null);
  // Gravel chip: the loose stretch ahead with its distance while
  // approaching, then the pace to aim for and the metres of stone
  // still to cross while on it (gravel.js).
  ui.setGravel?.(started && !paused && lastGravel?.phase ? (() => {
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    if (lastGravel.inside) {
      const aim = Math.round((lastGravel.recommendedMps || 0) * 3.6 * conv);
      return `ON GRAVEL · AIM ${aim} ${unit} · TARMAC ${Math.round(lastGravel.exitDistanceM)}m`;
    }
    return `GRAVEL AHEAD · IN ${Math.round(lastGravel.distanceM)}m`;
  })() : null);
  // Rockfall chip: a stone is coming down while one falls; otherwise
  // the zone ahead with its distance while approaching, then the pace
  // and the metres of face still to pass while inside it (rockfall.js).
  ui.setRockfall?.(started && !paused && lastRockfall?.phase ? (() => {
    const falling = (lastRockfall.falls || []).some((f) => f.falling && f.runs !== false);
    if (falling) return 'ROCKFALL · ROCK FALLING';
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    if (lastRockfall.inside) {
      const aim = Math.round((lastRockfall.recommendedMps || 0) * 3.6 * conv);
      return `ROCKFALL ZONE · AIM ${aim} ${unit} · CLEAR ${Math.round(lastRockfall.exitDistanceM)}m`;
    }
    return `FALLING ROCKS AHEAD · IN ${Math.round(lastRockfall.distanceM)}m`;
  })() : null);
  // Fallen-tree chip: the trunk ahead with its distance while
  // approaching in the car's band, and the pace to aim for past
  // it while scraping along the bark (fallenTrees.js).
  ui.setFallenTree?.(started && !paused && (lastFallenTree || lastFallenTreeAhead) ? (() => {
    const label = fallenTreeLabel(settings.location);
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    if (lastFallenTree) {
      const aim = Math.round(fallenTreeRecommendedMps(lastFallenTree.tree?.severity) * 3.6 * conv);
      return `${label} · AIM ${aim} ${unit}`;
    }
    return `${label} AHEAD · IN ${Math.round(lastFallenTreeAhead.distanceM)}m`;
  })() : null);
  // Ford chip: the crossing ahead with its distance while approaching,
  // then the pace to aim for and the metres of water still to wade
  // while inside it — with the current's direction named (fords.js).
  ui.setFord?.(started && !paused && lastFord?.phase ? (() => {
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    if (lastFord.inside) {
      const aim = Math.round((lastFord.recommendedMps || 0) * 3.6 * conv);
      const arrow = lastFord.side > 0 ? '→' : '←';
      return `FORD ${arrow} · AIM ${aim} ${unit} · ${Math.round(lastFord.localDepthM * 100)}cm DEEP · OUT ${Math.round(lastFord.exitDistanceM)}m`;
    }
    return `FORD AHEAD · IN ${Math.round(lastFord.distanceM)}m`;
  })() : null);
  // Drift chip: the pile ahead with its distance while approaching,
  // then the pace to aim for and the metres of pile still to cross
  // while sunk in it — named by what it is made of today (drifts.js).
  ui.setDrift?.(started && !paused && (lastDrift || lastDriftAhead) ? (() => {
    const label = driftLabel(lastDriftKind);
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    if (lastDrift) {
      const aim = Math.round((lastDrift.recommendedMps || 0) * 3.6 * conv);
      const out = Math.max(0, lastDrift.drift.s1 - carS);
      return `${label} · AIM ${aim} ${unit} · OUT ${Math.round(out)}m`;
    }
    return `${label} AHEAD · IN ${Math.round(lastDriftAhead.distanceM)}m`;
  })() : null);
  // Cattle-grid chip: the bars ahead with their distance while
  // approaching, then the pace to aim for and the metres of grid
  // still to cross while rattling over them (cattleGrids.js).
  ui.setCattleGrid?.(started && !paused && (lastCattleGrid || lastCattleGridAhead) ? (() => {
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    if (lastCattleGrid) {
      const aim = Math.round((lastCattleGrid.recommendedMps || 0) * 3.6 * conv);
      const out = Math.max(0, lastCattleGrid.grid.s1 - carS);
      return `CATTLE GRID · AIM ${aim} ${unit} · OUT ${Math.round(out)}m`;
    }
    return `CATTLE GRID AHEAD · IN ${Math.round(lastCattleGridAhead.distanceM)}m`;
  })() : null);
  // Speed-hump chip: the ridge ahead with its distance while
  // approaching, then the pace to aim for and the metres of ridge
  // still to cross while on it (speedHumps.js).
  ui.setSpeedHump?.(started && !paused && (lastSpeedHump || lastSpeedHumpAhead) ? (() => {
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    if (lastSpeedHump) {
      const aim = Math.round((lastSpeedHump.recommendedMps || 0) * 3.6 * conv);
      const out = Math.max(0, lastSpeedHump.hump.s1 - carS);
      return `SPEED HUMP · AIM ${aim} ${unit} · OUT ${Math.round(out)}m`;
    }
    return `SPEED HUMP AHEAD · IN ${Math.round(lastSpeedHumpAhead.distanceM)}m`;
  })() : null);
  // Speed-camera chip: the van ahead with its distance while
  // approaching, the limit to aim for while in its sights, and —
  // for a few seconds after an over-limit pass — the pace that
  // earned the flash against that van's limit (speedCameras.js).
  ui.setSpeedCamera?.(started && !paused && (performance.now() < speedCameraFlashUntil && lastSpeedCameraFlash ? true : (lastSpeedCamera || lastSpeedCameraAhead)) ? (() => {
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    if (performance.now() < speedCameraFlashUntil && lastSpeedCameraFlash) {
      const mine = Math.round(lastSpeedCameraFlash.speedMps * 3.6 * conv);
      const lim = Math.round(lastSpeedCameraFlash.limitMps * 3.6 * conv);
      return `FLASHED · ${mine} IN A ${lim} ZONE`;
    }
    const label = speedCameraLabel(settings.location);
    if (lastSpeedCamera) {
      const aim = Math.round((lastSpeedCamera.limitMps || 0) * 3.6 * conv);
      return `${label} · AIM ${aim} ${unit}`;
    }
    return `${label} AHEAD · IN ${Math.round(lastSpeedCameraAhead.distanceM)}m`;
  })() : null);
  // Sheep-crossing chip: the flock ahead with its distance while
  // approaching, then the call to give room while the file is on the
  // tarmac (sheepCrossings.js).
  ui.setSheep?.(started && !paused && lastSheep?.crossing ? (() => {
    const label = sheepLabel(settings.location);
    if (lastSheep.crossingDistanceM > -5 && lastSheep.onRoad > 0) {
      return `${label} CROSSING · GIVE ROOM`;
    }
    if (lastSheep.crossingDistanceM > 0) {
      return `${label} AHEAD · IN ${Math.round(lastSheep.crossingDistanceM)}m`;
    }
    return null;
  })() : null);
  // Hitchhiker chip: the traveller ahead with their destination while
  // approaching, the pull-over-to-stop call beside the thumb, then the
  // passenger aboard with the kilometres still to ride, settling to
  // the drop-off stop near the destination (hitchhikers.js); a fresh
  // boarding/alighting chip outranks it briefly.
  ui.setHitchhiker?.(started && !paused && (hitchChipTimer > 0 || lastHitch?.rider) ? (() => {
    if (hitchChipTimer > 0 && hitchChipText) return hitchChipText;
    if (!lastHitch?.rider) return null;
    const rider = lastHitch.rider;
    const who = riderName(rider, settings.location).toUpperCase();
    const dest = destinationName(rider, settings.location).toUpperCase();
    const fmtDist = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(0, Math.round(m))}m`);
    if (lastHitch.aboard) {
      if (lastHitch.destinationDistanceM <= 170 && lastHitch.destinationDistanceM > -130) {
        return `${who} · ${dest} · STOP TO DROP OFF`;
      }
      return `PASSENGER ABOARD · ${who} → ${dest} · ${fmtDist(lastHitch.destinationDistanceM)}`;
    }
    const label = hitchhikerLabel(settings.location).toUpperCase();
    if (lastHitch.phase === 'beside') return `${label} · ${who} · PULL OVER AND STOP`;
    if (lastHitch.distanceM > 0 && lastHitch.distanceM <= 420) {
      return `${label} AHEAD · ${who} → ${dest} · IN ${Math.round(lastHitch.distanceM)}m`;
    }
    return null;
  })() : null);
  // Broken-down-car chip: the stranded car ahead with its cause and
  // distance while approaching, and the pull-over-to-stop call beside
  // the bonnet-up car (breakdowns.js); a fresh helped readout holds
  // for a few seconds after the stop that lands it.
  ui.setBreakdown?.(started && !paused && (breakdownChipTimer > 0 || lastBreakdown?.breakdown) ? (() => {
    if (breakdownChipTimer > 0 && breakdownChipText) return breakdownChipText;
    if (!lastBreakdown?.breakdown) return null;
    const car = lastBreakdown.breakdown;
    const label = breakdownLabel(settings.location).toUpperCase();
    const cause = breakdownCauseLabel(car, settings.location).toUpperCase();
    if (lastBreakdown.phase === 'beside') return `${label} · ${cause} · PULL OVER AND STOP`;
    if (lastBreakdown.distanceM > 0 && lastBreakdown.distanceM <= 420) {
      const conv = settings.units === 'mph' ? 0.621371 : 1;
      const unit = settings.units === 'mph' ? 'mph' : 'km/h';
      const aim = Math.round((car.recommendedMps || 0) * 3.6 * conv);
      return `${label} AHEAD · ${cause} · AIM ${aim} ${unit} · IN ${Math.round(lastBreakdown.distanceM)}m`;
    }
    return null;
  })() : null);
  ui.setJourney?.(started && !paused && journeyChipTimer > 0 ? journeyChipText : null);
  // Cyclist chip: the next rider ahead on the verge with their pace,
  // so the slowest leader on the road is read in time to give room
  // (cyclists.js).
  ui.setCyclist?.(started && !paused ? (() => {
    const ahead = nearestCyclistAhead({ s: carS, agents: traffic?.getAgents?.() || [] });
    if (!ahead) return null;
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    const pace = Math.round(ahead.speedMps * 3.6 * conv);
    return `${cyclistLabel(settings.location)} AHEAD · ${pace} ${unit} · IN ${Math.round(ahead.distanceM)}m`;
  })() : null);
  // Bus chip: the next bus ahead with its pace, escalating to its stop
  // work — braking in for the shelter, then dwelling at it — so the
  // longest leader on the road is read before the queue behind it is
  // (buses.js).
  ui.setBus?.(started && !paused ? (() => {
    const ahead = nearestBusAhead({ s: carS, agents: traffic?.getAgents?.() || [] });
    if (!ahead) return null;
    const label = busLabel(settings.location);
    const dist = Math.max(0, Math.round(ahead.distanceM));
    if (ahead.dwelling) return `${label} AT STOP · GIVE ROOM`;
    if (ahead.stopping) return `${label} STOPPING · IN ${dist}m`;
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    const pace = Math.round(ahead.speedMps * 3.6 * conv);
    return `${label} AHEAD · ${pace} ${unit} · IN ${dist}m`;
  })() : null);
  // Horse chip: the next horse and rider ahead in the driving lane
  // with their walking pace, so the slowest leader on the road is
  // slowed for — and passed wide — in time (horses.js).
  ui.setHorse?.(started && !paused ? (() => {
    const ahead = nearestHorseAhead({ s: carS, agents: traffic?.getAgents?.() || [] });
    if (!ahead) return null;
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    const pace = Math.round(ahead.speedMps * 3.6 * conv);
    return `${horseLabel(settings.location)} AHEAD · ${pace} ${unit} · IN ${Math.round(ahead.distanceM)}m`;
  })() : null);
  // Emergency chip: the unit astern with its distance while it
  // closes, the plea to pull over while the car is still in its path,
  // and the all-clear once it has pulled ahead (emergency.js).
  ui.setEmergency?.(started && !paused && lastEmergency?.present ? (() => {
    const label = emergencyLabel(settings.location);
    if (lastEmergency.phase === 'ahead') return `${label} CLEAR · PULL BACK IN`;
    if (lastEmergency.phase === 'abeam') return `${label} PASSING`;
    const dist = Math.round(lastEmergency.distanceM ?? 0);
    return lastEmergency.yieldNeeded
      ? `${label} BEHIND · PULL OVER · ${dist}m`
      : `${label} BEHIND · ${dist}m`;
  })() : null);
  // Brakes chip: soaked or damp discs (wetBrakes.js) name the long
  // first pedal after water and ask for the feathered braking that
  // dries them; otherwise warm discs warn while there is still full
  // bite to lose and hot discs name the fade while the pedal runs
  // long — easing off at pace cools them back down (brakeFade.js).
  ui.setBrakes?.(started && !paused && (lastWetBrakes?.damp || lastBrakeFade?.warm) ? (() => {
    if (lastWetBrakes?.soaked) return 'BRAKES WET · FEATHER THE PEDAL TO DRY';
    if (lastWetBrakes?.damp) return 'BRAKES DAMP · FEATHER THE PEDAL TO DRY';
    return lastBrakeFade.hot
      ? 'BRAKES HOT · FADED — EASE OFF TO COOL'
      : 'BRAKES WARM · EASE OFF TO COOL';
  })() : null);
  // Cold-tyre chip: stone-cold rubber names the missing grip while
  // the first bends are rolled into gently; warming while honest
  // rolling brings the tyres in (tyreTemp.js).
  ui.setTyres?.(started && !paused && lastTyreTemp && !lastTyreTemp.warm ? (() => {
    return lastTyreTemp.cold
      ? 'TYRES COLD · EASE IN FOR THE FIRST BENDS'
      : 'TYRES WARMING · BUILDING GRIP';
  })() : null);
  // Low-sun glare chip + windscreen wash: nose into a low bright sun
  // and the view blooms out from the sun's side — strong wash reads
  // as a full white-out to ease off for, mild as a brightening to
  // mind (sunGlare.js). Cleared when paused, not started, or the
  // HUD itself is hidden, so hide-UI stays a clean picture.
  ui.setGlare?.(started && !paused && lastSunGlare?.level && lastSunGlare.level !== 'none' ? (() => {
    return lastSunGlare.strong
      ? 'SUN GLARE · EASE OFF'
      : 'SUN GLARE AHEAD · MIND THE WASH';
  })() : null);
  ui.setGlareWash?.(started && !paused && hudVisible ? (lastSunGlare?.strength ?? 0) : 0, lastSunGlare?.side ?? 0);
  // Windscreen chip + through-glass overlay: rain beads (snow settles)
  // on the glass and the automatic wipers sweep it clear — mild names
  // the weather on the glass, strong asks for a slower pace until a
  // sweep or a faster road opens the view (windscreen.js). The droplet
  // overlay shows only in hood/cockpit views, where the driver looks
  // through the glass; the 3D blades sweep in every view.
  ui.setWindscreen?.(started && !paused && lastWindscreen && (lastWindscreen.washing
    || (lastWindscreen.level && lastWindscreen.level !== 'none')
    || (lastWindscreen.grimeLevel && lastWindscreen.grimeLevel !== 'none')) ? (() => {
    // A running washer or a grimy film outranks the weather on the
    // glass: drying dirt stays until it is washed (windscreen.js).
    if (lastWindscreen.washing) return 'WASHER RUNNING · GLASS CLEARING';
    if (lastWindscreen.grimeStrong) {
      return lastWindscreen.washerEmpty
        ? 'GLASS BURIED IN GRIME · WASHER REFILLING'
        : 'GLASS BURIED IN GRIME · HOLD B TO WASH';
    }
    if (lastWindscreen.grimy) {
      return lastWindscreen.washerEmpty
        ? 'GRIME ON THE GLASS · WASHER REFILLING'
        : 'GRIME ON THE GLASS · HOLD B TO WASH';
    }
    const noun = lastWindscreen.kind === 'snow' ? 'SNOW' : 'RAIN';
    return lastWindscreen.strong
      ? `GLASS BURIED IN ${noun} · EASE OFF FOR VIEW`
      : `${noun} ON THE GLASS · WIPERS SWEEPING`;
  })() : null);
  ui.setRainGlass?.(lastWindscreen,
    started && !paused && hudVisible && (rig.mode === 'hood' || rig.mode === 'cockpit'));
  // Oncoming-dazzle chip + wash: lamps in the eyes while the car closes,
  // then the afterimage lingering a few seconds after it sweeps past —
  // strong reads as a full white-out to ease off for (dazzle.js).
  // Cleared when paused, not started, or the HUD itself is hidden.
  ui.setDazzle?.(started && !paused && lastDazzle?.level && lastDazzle.level !== 'none' ? (() => {
    return lastDazzle.strong
      ? 'DAZZLED · EASE OFF FOR VIEW'
      : lastDazzle.recovering
        ? 'DAZZLE LINGERING · VIEW CLEARING'
        : 'ONCOMING LIGHTS · MIND THE GLARE';
  })() : null);
  ui.setDazzleWash?.(started && !paused && hudVisible ? (lastDazzle?.strength ?? 0) : 0, lastDazzle?.side ?? 0);
  // Upcoming-bend advisory: while the car is faster than the tightest bend
  // inside its braking horizon recommends (curveAdvisory.js), name that
  // bend, its direction and the speed to aim for — "bend ahead" while
  // comfortable braking room remains, "sharp bend" once it does not. The
  // recommended pace follows the grip actually available (wet/snowy roads
  // and puddles ask for slower corners), and the steering assists are
  // excused: autodrive/autosteer already brake for this bend themselves.
  lastCurveAdvisory = (started && !paused && assistMode !== 'autodrive' && assistMode !== 'autosteer')
    ? computeCurveAdvisory({
      s: carS, speedMps: vehicle.speed, road,
      grip: (environment.getSurface?.().grip ?? 1) * settings.gripFactor * (lastTyreTemp?.factor ?? 1) * (lastPuddle ? 1 - lastPuddle.gripCut : 1)
        * (lastBlackIce ? 1 - lastBlackIce.gripCut : 1)
        * (lastGravel?.inside ? 1 - lastGravel.gripCut : 1)
        * (lastFord?.inside ? 1 - lastFord.gripCut : 1)
        * (lastDrift ? 1 - lastDrift.gripCut : 1)
        * (lastOil ? 1 - lastOil.gripCut : 1)
        * (lastHail?.inside ? 1 - lastHail.gripCut : 1),
      vehicle: settings.vehicle,
      onRoad: vehicle._onRoad,
    })
    : null;
  ui.setCurve?.(lastCurveAdvisory ? (() => {
    const rec = lastCurveAdvisory.recommendedMps * 3.6 * (settings.units === 'mph' ? 0.621371 : 1);
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    const arrow = lastCurveAdvisory.side > 0 ? '→' : '←';
    return lastCurveAdvisory.level === 'brake'
      ? `SHARP BEND ${arrow} · ${Math.round(rec)} ${unit}`
      : `BEND AHEAD ${arrow} · ${Math.round(rec)} ${unit} · IN ${Math.round(lastCurveAdvisory.distanceM)}m`;
  })() : null);
  // Wildlife chip: a grazing herd inside the watch horizon ahead names its
  // distance; one scattering off the verge escalates to a crossing warning.
  ui.setWildlife?.(started && !paused && lastWildlife?.nearest ? (() => {
    const n = lastWildlife.nearest;
    const name = n.species === 'grazer' ? 'GRAZERS' : 'DEER';
    return n.level === 'crossing'
      ? `${name} CROSSING`
      : `WILDLIFE AHEAD · ${Math.round(n.distanceM)}m`;
  })() : null);
  // Speed-check chip: the finish result briefly; otherwise the signed
  // limit naming its distance while approaching, and the running
  // average only once it is actually over the limit (lifting off early
  // repairs the average, so a compliant run stays quiet).
  ui.setSpeedZone?.(started && !paused ? (() => {
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    if (speedChipTimer > 0 && speedChipText) return speedChipText;
    if (!lastSpeedZone) return null;
    if (lastSpeedZone.overLimit && lastSpeedZone.current && lastSpeedZone.avgMps != null) {
      return `SPEED CHECK · AVG ${Math.round(lastSpeedZone.avgMps * 3.6 * conv)} ${unit} · LIMIT ${Math.round(lastSpeedZone.current.limitMps * 3.6 * conv)}`;
    }
    if (lastSpeedZone.approaching) {
      const z = lastSpeedZone.approaching.zone;
      return `SPEED CHECK AHEAD · ${Math.round(z.limitMps * 3.6 * conv)} ${unit} · IN ${Math.round(lastSpeedZone.approaching.distanceM)}m`;
    }
    return null;
  })() : null);
  // Roadworks chip: the signed temporary limit with its distance while
  // approaching a site, then the site named plainly while inside it.
  ui.setRoadworks?.(started && !paused && lastRoadwork?.phase ? (() => {
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    const lim = Math.round((lastRoadwork.limitMps || 0) * 3.6 * (settings.units === 'mph' ? 0.621371 : 1));
    return lastRoadwork.inside
      ? `ROADWORKS · ${lim} ${unit}`
      : `ROADWORKS AHEAD · ${lim} ${unit} · IN ${Math.round(lastRoadwork.distanceM)}m`;
  })() : null);
  // Fog chip: the murk ahead with its distance while approaching, and
  // the visibility plus the pace it allows while inside the bank.
  ui.setFog?.(started && !paused && lastFogBank?.phase ? (() => {
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    if (lastFogBank.inside) {
      const rec = Math.round((lastFogBank.recommendedMps || 0) * 3.6 * conv);
      const vis = Math.round(lastFogBank.visibilityM);
      return `IN FOG · VIS ${vis}m · AIM ${rec} ${unit}`;
    }
    return `FOG AHEAD · IN ${Math.round(lastFogBank.distanceM)}m`;
  })() : null);
  // Hail chip: the cell ahead with its distance while approaching,
  // then the stone size, the pace to aim for and the metres of
  // storm still to cross while inside it (hailstorms.js).
  ui.setHail?.(started && !paused && lastHail?.phase ? (() => {
    const label = hailLabel(settings.location);
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    if (lastHail.inside) {
      const aim = Math.round((lastHail.recommendedMps || 0) * 3.6 * conv);
      return `${label} · ${lastHail.stoneMm}mm · AIM ${aim} ${unit} · OUT ${Math.round(lastHail.exitDistanceM)}m`;
    }
    return `${label} AHEAD · IN ${Math.round(lastHail.distanceM)}m`;
  })() : null);
  // Dust devil chip: the funnel ahead with its distance while it
  // spins on its verge, then the pace to aim for while it crosses
  // (dustDevils.js).
  ui.setDustDevil?.(started && !paused && lastDustDevil?.devil ? (() => {
    const label = dustDevilLabel(settings.location);
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    if (lastDustDevil.phase === 'crossing') {
      const aim = Math.round((lastDustDevil.recommendedMps
        ?? devilRecommendedMps((lastDustDevil.devil.peak || 0.6)
          * (lastDustDevil.suitability || 0))) * 3.6 * conv);
      return `${label} CROSSING · AIM ${aim} ${unit}`;
    }
    return `${label} AHEAD · IN ${Math.round(lastDustDevil.distanceM)}m`;
  })() : null);
  // Balloon chip: the balloon ahead with its ground-track distance
  // while approaching, and the overhead call (held briefly by the
  // tracker event's own chip) as it passes over (balloons.js).
  ui.setBalloon?.(started && !paused && (balloonChipTimer > 0 || lastBalloon) ? (() => {
    if (balloonChipTimer > 0 && balloonChipText) return balloonChipText;
    if (!lastBalloon) return null;
    const label = balloonLabel(settings.location);
    if (lastBalloon.overhead) return `${label} OVERHEAD`;
    return `${label} AHEAD · IN ${Math.round(lastBalloon.distanceM)}m`;
  })() : null);
  // Rainbow chip: the bow ahead with its distance to the plane
  // while approaching, and the overhead call (held briefly by the
  // tracker event's own chip) as the car drives through (rainbows.js).
  ui.setRainbow?.(started && !paused && (rainbowChipTimer > 0 || lastRainbow) ? (() => {
    if (rainbowChipTimer > 0 && rainbowChipText) return rainbowChipText;
    if (!lastRainbow) return null;
    const label = rainbowLabel(settings.location);
    if (lastRainbow.overhead) return `${label} OVERHEAD`;
    return `${label} AHEAD · IN ${Math.round(lastRainbow.distanceM)}m`;
  })() : null);
  // Aurora chip: the display ahead with its distance to the near
  // edge while approaching, and the overhead call (held briefly
  // by the tracker event's own chip) with the metres still to
  // clear while inside the stretch (aurora.js).
  ui.setAurora?.(started && !paused && (auroraChipTimer > 0 || lastAurora) ? (() => {
    if (auroraChipTimer > 0 && auroraChipText) return auroraChipText;
    if (!lastAurora) return null;
    const label = auroraLabel(settings.location);
    if (lastAurora.inside) return `${label} OVERHEAD · ${Math.round(lastAurora.remainingM)}m TO CLEAR`;
    return `${label} AHEAD · IN ${Math.round(lastAurora.distanceM)}m`;
  })() : null);
  // Firefly chip: the swarm ahead with its distance to the near
  // edge while approaching, and the metres still to drift through
  // while inside the stretch (fireflies.js).
  ui.setFireflies?.(started && !paused && (fireflyChipTimer > 0 || lastFirefly) ? (() => {
    if (fireflyChipTimer > 0 && fireflyChipText) return fireflyChipText;
    if (!lastFirefly) return null;
    const label = fireflyLabel(settings.location);
    if (lastFirefly.inside) return `${label} BESIDE THE ROAD · ${Math.round(lastFirefly.remainingM)}m TO CLEAR`;
    return `${label} AHEAD · IN ${Math.round(lastFirefly.distanceM)}m`;
  })() : null);
  // Waystone chip: the find briefly; otherwise the next stone ahead
  // with its side and distance down the road, closing to a veer
  // instruction (true metres to the stone) as the car draws near.
  ui.setWaystone?.(started && !paused && (waystoneChipTimer > 0 || lastWaystone) ? (() => {
    if (waystoneChipTimer > 0 && waystoneChipText) return waystoneChipText;
    if (!lastWaystone) return null;
    const label = waystoneLabel(settings.location);
    const side = lastWaystone.sideToGo;
    if (lastWaystone.alongM <= 30) {
      return side === 'HERE'
        ? `${label} · ${Math.round(lastWaystone.distanceM)}m`
        : `${label} · ${side} · ${Math.round(lastWaystone.distanceM)}m`;
    }
    return `${label} AHEAD · ${side === 'HERE' ? 'RIGHT' : side} · IN ${Math.round(lastWaystone.alongM)}m`;
  })() : null);
  // Viewpoint chip: the arrival briefly; otherwise the named pull-out
  // ahead with its distance, the invitation while alongside on the
  // tarmac, and the rested place-name while pulled in.
  ui.setViewpoint?.(started && !paused ? (() => {
    if (viewpointChipTimer > 0 && viewpointChipText) return viewpointChipText;
    if (!lastViewpoint) return null;
    if (lastViewpoint.current) {
      const name = String(lastViewpoint.current.name || 'VIEWPOINT').toUpperCase();
      return lastViewpoint.pulledIn
        ? `SCENIC VIEWPOINT · ${name}`
        : `VIEWPOINT · ${name} — PULL IN & STOP`;
    }
    if (lastViewpoint.approaching) {
      const name = String(lastViewpoint.approaching.viewpoint.name || 'VIEWPOINT').toUpperCase();
      return `VIEWPOINT AHEAD · ${name} · IN ${Math.round(lastViewpoint.approaching.distanceM)}m`;
    }
    return null;
  })() : null);
  // Level-crossing chip: the crossing named with its distance in
  // clear air, WAIT at the line while the barriers are down, and
  // TRAIN PASSING while one is on the tracks ahead (railCrossings.js).
  ui.setRailCrossing?.(started && !paused && lastRailCrossing?.crossing ? (() => {
    const rc = lastRailCrossing;
    if (rc.inside) return rc.phase === 'passing' ? 'TRAIN PASSING' : 'ON THE TRACKS · KEEP CLEARING';
    if (rc.mustWait) {
      return rc.distanceM <= 14
        ? 'LEVEL CROSSING · WAIT'
        : `LEVEL CROSSING CLOSED · IN ${Math.round(rc.distanceM)}m`;
    }
    return `LEVEL CROSSING AHEAD · IN ${Math.round(rc.distanceM)}m`;
  })() : null);
  // Toll chip: the plaza named with its distance while approaching,
  // the paying progress while stopped at the window, and the arm
  // rising / open calls as you roll through (tolls.js).
  ui.setToll?.(started && !paused && lastToll?.plaza ? (() => {
    if (tollChipTimer > 0 && tollChipText) return tollChipText;
    const tl = lastToll;
    const label = tollLabel(settings.location);
    if (tl.phase === 'passed') return `${label} · GATE CLOSING`;
    if (tl.phase === 'open') return `${label} OPEN`;
    if (tl.phase === 'opening') return `${label} · GATE OPENING`;
    if (tl.phase === 'paying') {
      return `${label} · PAYING ${Math.round((tl.progress || 0) * 100)}%`;
    }
    if (tl.distanceM <= 18) return `${label} · STOP AT THE LINE`;
    return `${label} AHEAD · STOP AT BOOTH · IN ${Math.round(tl.distanceM)}m`;
  })() : null);
  // Tunnel chip: the named bore ahead with its distance while
  // approaching, then the signed pace and the metres to daylight
  // while inside (tunnels.js).
  ui.setTunnel?.(started && !paused && lastTunnel?.tunnel ? (() => {
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    const lim = Math.round((lastTunnel.recommendedMps || 0) * 3.6 * conv);
    if (lastTunnel.inside) {
      return `IN TUNNEL · ${lim} ${unit} · EXIT ${Math.round(lastTunnel.exitDistanceM)}m`;
    }
    const name = String(tunnelName(lastTunnel.tunnel, settings.location)).toUpperCase();
    return `TUNNEL AHEAD · ${name} · IN ${Math.round(lastTunnel.distanceM)}m`;
  })() : null);
  // Bridge chip: the named span ahead with its distance while
  // approaching, then the signed pace and metres to solid ground
  // while on deck (bridges.js).
  // Beam chip: the chosen setting briefly on a change, and a persistent
  // AUTO-DIPPED notice while main beam is dipped out for traffic.
  ui.setBeam?.(started && !paused ? (() => {
    if (lastBeam?.autoDipped) return 'MAIN BEAM · AUTO-DIPPED';
    return beamChipTimer > 0 ? beamChipText : null;
  })() : null);
  // Gearbox chip: the shift/toggle notice briefly, then the held gear
  // rests on screen while manual is selected — naming when an assist
  // is driving the box underneath instead (manualGearbox.js).
  ui.setGearbox?.(started && !paused ? (() => {
    if (gearboxChipTimer > 0) return gearboxChipText;
    if (lastGearbox?.mode !== 'manual') return null;
    if (lastGearbox.assistOccluded) return 'MANUAL GEARBOX · ASSIST DRIVING';
    return `MANUAL · GEAR ${vehicle.gear ?? 1}`;
  })() : null);
  ui.setBridge?.(started && !paused && lastBridge?.bridge ? (() => {
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    if (lastBridge.inside) {
      const lim = Math.round((lastBridge.recommendedMps || 0) * 3.6 * conv);
      return `ON BRIDGE · ${lim} ${unit} · LAND ${Math.round(lastBridge.exitDistanceM)}m`;
    }
    const name = String(bridgeName(lastBridge.bridge, settings.location)).toUpperCase();
    return `BRIDGE AHEAD · ${name} · IN ${Math.round(lastBridge.distanceM)}m`;
  })() : null);
  // Landmark chip: the passed-event briefly; otherwise the named
  // silhouette on the horizon with its distance while approaching,
  // resting its name while abeam (landmarks.js).
  ui.setLandmark?.(started && !paused ? (() => {
    if (landmarkChipTimer > 0 && landmarkChipText) return landmarkChipText;
    if (!lastLandmark?.landmark) return null;
    const name = String(landmarkName(lastLandmark.landmark, settings.location)).toUpperCase();
    return lastLandmark.inside
      ? `LANDMARK · ${name}`
      : `LANDMARK AHEAD · ${name} · IN ${Math.round(lastLandmark.distanceM)}m`;
  })() : null);
  // Village chip: the named village and its signed pace ahead, then
  // the pace and metres to the far end while inside — escalating to
  // PEDESTRIANS CROSSING while the pair are on the zebra (villages.js).
  ui.setVillage?.(started && !paused && lastVillage?.village ? (() => {
    const conv = settings.units === 'mph' ? 0.621371 : 1;
    const unit = settings.units === 'mph' ? 'mph' : 'km/h';
    const lim = Math.round((lastVillage.recommendedMps || 0) * 3.6 * conv);
    const name = String(villageName(lastVillage.village, settings.location)).toUpperCase();
    if (lastVillage.pedCrossing && lastVillage.crossingDistanceM > -5) {
      return `PEDESTRIANS CROSSING · ${lim} ${unit}`;
    }
    if (lastVillage.inside) {
      return `IN VILLAGE · ${name} · ${lim} ${unit} · EXIT ${Math.round(lastVillage.exitDistanceM)}m`;
    }
    return `VILLAGE AHEAD · ${name} · ${lim} ${unit} · IN ${Math.round(lastVillage.distanceM)}m`;
  })() : null);
  ui.setDistance?.(odometerM / 1000);
  ui.setSeedCode?.(seedCode());

  // periodic persistence + URL
  saveTimer += dt;
  hashTimer += dt;
  if (saveTimer > 4) {
    saveTimer = 0;
    saveAll();
    // Bound memory on marathon drives: drop samples >250m behind the car.
    if (carS > 400) road.pruneBefore(carS);
  }
  if (hashTimer > 4 && started) { hashTimer = 0; writeHash(); }

  renderer.render(scene, camera);
  if (firstFrame) {
    firstFrame = false;
    window.__blazeroads = {
      ready: true,
      getState: () => ({
        speedKmh: Math.abs(vehicle.speed) * 3.6,
        speed: vehicle.speed, distanceKm: odometerM / 1000, s: carS,
        x: vehicle.x, z: vehicle.z, heading: vehicle.heading,
        seedCode: seedCode(), assistMode, cameraMode: rig.mode,
        lat: vehicle.latSpeed || 0, draft: draftStrength,
        followGapM: followGapForHud, following: followGapForHud != null,
        overtaking: overtakingForHud,
        honking,
        hornedAgents: (traffic?.getAgents?.() || []).filter((a) => a.horned).length,
        passes: passTracker.passes, lastPass,
        bumps, lastBump,
        propHits, lastPropHit,
        rumble: rumbleStrength, lastRumble,
        gust: lastGust, gusting: Boolean(lastGust?.gusting),
        puddle: lastPuddle, puddleKind: vehicle._puddleKind || null,
        blackIce: lastBlackIce, blackIceAhead: lastBlackIceAhead,
        blackIceAvoidance: lastBlackIceAvoidance,
        mud: lastMud, mudAhead: lastMudAhead, mudAvoidance: lastMudAvoidance,
        oil: lastOil, oilAhead: lastOilAhead, oilAvoidance: lastOilAvoidance,
        gravel: lastGravel,
        ford: lastFord,
        drift: lastDrift, driftAhead: lastDriftAhead, driftKind: lastDriftKind,
        driftAvoidance: lastDriftAvoidance,
        fallenTree: lastFallenTree, fallenTreeAhead: lastFallenTreeAhead,
        fallenTreeAvoidance: lastFallenTreeAvoidance,
        fallenTreeHits, lastFallenTreeHit,
        rockfall: lastRockfall, rockfallEvent: lastRockfallEvent,
        rockfallFalls: rockfallTracker.falls,
        pothole: lastPothole, potholeHits, lastPotholeHit,
        potholeAvoidance: lastPotholeAvoidance,
        cattleGrid: lastCattleGrid, cattleGridAhead: lastCattleGridAhead,
        cattleGridCrossings, lastCattleGridCrossing,
        speedHump: lastSpeedHump, speedHumpAhead: lastSpeedHumpAhead,
        speedHumpCrossings, lastSpeedHumpCrossing,
        speedCamera: lastSpeedCamera, speedCameraAhead: lastSpeedCameraAhead,
        speedCameraFlashes, lastSpeedCameraFlash,
        speedCameraPassages: speedCameraTracker.passages,
        balloonsPassed: balloonTracker.passed,
        balloon: lastBalloon ? { id: lastBalloon.balloon.id, distanceM: lastBalloon.distanceM, overhead: lastBalloon.overhead } : null,
        rainbowsPassed: rainbowTracker.passed,
        rainbow: lastRainbow ? { id: lastRainbow.bow.id, distanceM: lastRainbow.distanceM, overhead: lastRainbow.overhead } : null,
        aurorasPassed: auroraTracker.passed,
        aurora: lastAurora ? { id: lastAurora.display.id, distanceM: lastAurora.distanceM, remainingM: lastAurora.remainingM, inside: lastAurora.inside, strength: lastAurora.strength } : null,
        firefliesPassed: fireflyTracker.passed,
        firefly: lastFirefly ? { id: lastFirefly.swarm.id, distanceM: lastFirefly.distanceM, remainingM: lastFirefly.remainingM, inside: lastFirefly.inside, strength: lastFirefly.strength } : null,
        waystonesFound: waystoneTracker.found,
        waystone: lastWaystone ? { id: lastWaystone.waystone.id, distanceM: lastWaystone.distanceM, alongM: lastWaystone.alongM, lateralM: lastWaystone.lateralM, touching: lastWaystone.touching, sideToGo: lastWaystone.sideToGo } : null,
        brakeFade: lastBrakeFade,
        wetBrakes: lastWetBrakes,
        tyreTemp: lastTyreTemp,
        dazzle: lastDazzle,
        ambience: lastAmbience,
        journey: lastJourney,
        journeyMilestones: journeyTracker.milestones,
        journeyPlaces: journeyTracker.places,
        nextMilestoneInM: journeyTracker.nextInM(odometerM),
        curveAdvisory: lastCurveAdvisory,
        wildlife: lastWildlife,
        speedZone: lastSpeedZone,
        speedZoneEvent: lastSpeedZoneEvent,
        speedZonesCompleted: speedZoneTracker.completed,
        roadwork: lastRoadwork,
        fogBank: lastFogBank,
        hail: lastHail,
        dustDevil: lastDustDevil, dustDevilEvent: lastDustDevilEvent,
        dustDevilsCrossed: dustDevilTracker.devilsCrossed,
        viewpoint: lastViewpoint,
        viewpointEvent: lastViewpointEvent,
        railCrossing: lastRailCrossing,
        toll: lastToll, tollsPaid: tollTracker.paidCount, tollsPassed: tollTracker.passedCount,
        tunnel: lastTunnel,
        tunnelEvent: lastTunnelEvent,
        tunnelsEntered: tunnelTracker.tunnelsEntered,
        tunnelDarkness,
        bridge: lastBridge,
        bridgeEvent: lastBridgeEvent,
        bridgesCrossed: bridgeTracker.bridgesCrossed,
        landmark: lastLandmark,
        landmarkEvent: lastLandmarkEvent,
        landmarksPassed: landmarkTracker.landmarksPassed,
        village: lastVillage,
        villageEvent: lastVillageEvent,
        villagesEntered: villageTracker.villagesEntered,
        sheep: lastSheep,
        sheepEvent: lastSheepEvent,
        sheepCrossingsCompleted: sheepTracker.crossingsCompleted,
        hitchhiker: lastHitch, hitchhikerEvent: lastHitchEvent,
        hitchhikerRidesCompleted: hitchhikerTracker.ridesCompleted,
        breakdown: lastBreakdown, breakdownEvent: lastBreakdownEvent,
        breakdownsHelped: breakdownTracker.helpedCount,
        railBarrier: lastRailCrossing?.barrier ?? 0,
        railClockS,
        viewpointsVisited: viewpointTracker.visited,
        fogDensityApplied: scene.fog?.density ?? null,
        wildlifeNearest: lastWildlife?.nearest || null,
        wildlifeFleeing: lastWildlife?.fleeing || 0,
        beam: lastBeam, beamRequested,
        reflectorGlow: reflectorGlowLevel,
        trafficGlow: trafficGlowLevel,
        trafficBeams: (traffic?.getAgents?.() || []).map((a) => a.beam || 0),
        spray: spray.getState?.() || null,
      }),
      renderer, scene, camera, vehicle, road, traffic,
      setTimeOfDay: (t) => onSetting('timeOfDay', t),
      setSeason: (s) => onSetting('season', s),
      setWeather: (w) => onSetting('weather', w),
      drive: () => onButton('drive'),
    };
  }
}
renderer.setAnimationLoop(frame);
