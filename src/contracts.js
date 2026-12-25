// Blazeroads — frozen inter-module contracts (Wave 0).
// Every subagent codes against this file. The lead (main.js) integrates
// against exactly these shapes. If you need a change, note it in your
// summary instead of silently diverging.
//
// DIRECTION / HEADING CONVENTION (critical — read twice):
//   heading θ (radians), three.js world: +x east, +z toward viewer (south), y up.
//   forward(x,z) = (-sin θ, -cos θ)   // θ=0 faces -z ("north")
//   right(x,z)   = ( cos θ, -sin θ)   // θ=0 → +x (east)
//   A mesh modelled facing -z needs rotation.y = θ.
//   Steering RIGHT (D key, steer input +1) DECREASES θ.
//   Road curvature κ > 0 means turning RIGHT, so dθ/ds = -κ.
//   Lateral offset > 0 means RIGHT of the centreline.

export function headingForward(theta) {
  return { x: -Math.sin(theta), z: -Math.cos(theta) };
}

export function headingRight(theta) {
  return { x: Math.cos(theta), z: -Math.sin(theta) };
}

export const ROAD_STYLE_NAMES = ["straight", "casual", "normal", "winding"];
export const SEASON_NAMES = ["spring", "summer", "autumn", "winter"];
export const TIME_NAMES = ["sunrise", "midday", "sunset", "night"];
export const WEATHER_NAMES = ["clear", "cloudy"];
export const BIOME_NAMES = ["hills", "offworld"];

// ---- RNG (src/world/rng.js) -------------------------------------------------
// createRNG(seed: number|string) → {
//   next(): number in [0,1),
//   int(n): integer in [0,n),
//   range(min,max), sign(): -1|1, pick(arr),
//   fork(label: string): RNG   // derived child stream, stable per label
//   get state(): number
// }
// hashSeed(string|number): number  (uint32-safe)

// ---- Road (src/world/road.js, PURE — no three.js import) -------------------
// createRoad(seed, styleName) → road object with:
//   road.style, road.preset, road.seed (uint32), road.step (≈10m)
//   road.samples: Array<{s,x,y,z,heading,curv}>
//   road.ensureAhead(s, aheadMeters): void   // generate until samples cover s+ahead
//   road.pruneBefore(s): void                // drop samples far behind (keep ≥250m)
//   road.sampleAt(s) → {s,x,y,z,heading,dirX,dirZ,rightX,rightZ,curv,slope}
//   road.pointAhead(s, dist) → same as sampleAt(s+dist)
//   road.nearest(x, z, hintS?) → {s,x,y,z,heading,lat,dist}  // lat>0 = right of line
//   road.widthAt(s) → halfWidth meters (preset width + gentle variation)
// Presets must differ mainly in curvature amplitude/frequency, slope, width.
// Elevation: smoothed, slope-clamped; first sample at origin heading 0, y=0.

// ---- Terrain (src/world/terrain.js, imports three) -------------------------
// createTerrain({road, seed, biome, season, chunkSize=100, radiusChunks=3})
//   → terrain object with:
//   terrain.group (THREE.Group, add to scene)
//   terrain.heightAt(x,z) → ground height INCLUDING road-corridor blend
//   terrain.baseHeightAt(x,z) → raw noise height (no road blend)
//   terrain.update(focusX, focusZ): void  // streams chunks around focus (time-sliced ok)
//   terrain.setSeason(season), terrain.setBiome(biome)  // recolour; rebuild allowed
//   terrain.waterLevel (number)
//   terrain.dispose()
// Pure helpers also exported for tests: makeNoise2D(seed), BIOME_PARAMS.

// ---- Props (src/world/props.js, imports three) ------------------------------
// createProps({road, terrain, seed, biome, season}) → {
//   group, update(focus:{x,z,y,s,heading}) , setSeason(season), setBiome(biome), dispose(),
//   getObstacles() → [{x,z,kind:'tree'|'rock'|'house',radius}]  (solid-prop
//     snapshot for vehicle/propCollision.js; fences excluded by design)
// }
// InstancedMesh pools only (trees, rocks, fence posts). No per-frame allocation.
//
// ---- Environment (src/world/environment.js, imports three) ------------------
// createEnvironment(scene) → {
//   group, sun (DirectionalLight, castShadow, follows via update),
//   setSeason(s), setTimeOfDay(t), setWeather(w),
//   getSurface() → { grip, drag, precipitation: 'none'|'rain'|'snow', fogDensity },
//   update(dt, focus:{x,z,y})  // sun follows focus, clouds drift, particles recycle
//   PALETTES exported: PALETTES[season][time][weather] = { sky, horizon, fog,
//     fogDensity, sunColor, sunIntensity, sunDir {x,y,z}, hemiSky, hemiGround,
//     hemiIntensity, cloud }
// }
// Sky dome shader + stars + cloud instances + precipitation Points live here.
//
// ---- Vehicle dynamics (src/vehicle/dynamics.js, PURE — no three.js) --------
// createVehicleState(overrides?) → {
//   x,z,y, heading, vx,vz, speed (forward m/s, signed), steer (current angle rad),
//   yawRate, wheelSpin, throttleVis, brakeVis,
//   wheels: per-wheel {name,a,y,front,omega,steer,alpha,slipRatio,loadN,
//     compression,forceX,forceY,driveTorque,brakeTorque} (FL,FR,RL,RR; bike F,R)
// }
// stepVehicle(state, input, dt, surface) → mutates state, returns state
//   input: { throttle:0..1, brake:0..1, steer:-1..1, boost:boolean, handbrake:boolean }
//   surface: { grip:0..1.6, drag:0..1, slope: number (rise along forward, tan),
//     offroad:boolean, drivetrain, vehicle, wheelGround: number[] (per-wheel
//     ground height relative to centre), tuning: DEFAULT_TUNING-shaped object }
// constants exported: TOP_SPEED, BOOST_SPEED, REVERSE_SPEED, WHEELBASE,
//   VEHICLE_SPECS, DEFAULT_TUNING, wheelLayout(vehicle), pacejkaLat/Long…
//
// ---- Car model (src/vehicle/car.js, imports three) --------------------------
// createCar(color?) → {
//   group, setPaint(hex), setBrake(on), setHeadlights(on, beam?),
//   // beam = headlightBeam.js profile {intensityScale, distanceScale,
//   // angleScale} applied to the dipped base; omitted = the dipped base.
//   headlightAnchors: [Object3D, Object3D], update(state, dt, surface)
//   // update spins/steers wheels, body roll/pitch/suspension from state
// }
//
// ---- Autodrive (src/vehicle/autodrive.js, PURE) -------------------------------
// computeAutodrive(state, road, opts?) → { steer:-1..1, targetSpeed,
//   following, followSpeed, followGapM, overtaking }
//   pure-pursuit toward a point ahead in the right-hand lane (opts.laneOffset
//   overrides; 0 = centreline); braking distance from curvature ahead.
//   opts.traffic (drafting.js snapshot shape) + opts.playerLength: a
//   same-direction leader in lane caps targetSpeed at a follow speed for a
//   speed-dependent gap; following/followSpeed/followGapM report it (null
//   when no leader is in range) so autospeed can apply the same cap.
//   opts.allowOvertake (full autodrive only) lets it pull into the left
//   lane to pass a slower right-lane leader when oncoming traffic is
//   clear and the road ahead allows it; overtaking reports the pass.
//
// ---- Prop collision (src/vehicle/propCollision.js, PURE) ----------------------
// resolvePropCollision(player{x,z,heading,speed,vx?,vz?,length?,width?},
//   obstacles[{x,z,kind,radius}]) → null | {kind, targetX, targetZ,
//   targetSpeedMps, relSpeedMps, penetrationM, strength}
//   player box vs obstacle circles in world space; eases the player out
//   to just touching and bleeds speed by closing speed × per-kind factor.

// ---- Traffic lights (src/vehicle/trafficLights.js, PURE) --------------------
// trafficGlow({timeOfDay, weather}) → 0..1 scene lamp level (full after
//   dark, faint at clear noon, murk lift under cloud).
// beamOpacity({glow, distanceM, oncoming}) → 0..1 beam-cone strength:
//   oncoming beams carry far, same-direction beams are shorter/dimmer spill.
// lampGlow({glow, distanceM, oncoming}) → 0..1 lamp-lens glow, readable
//   beyond the beam range. main passes trafficGlow() into traffic.update().
//
// ---- Headlight beam (src/vehicle/headlightBeam.js, PURE) ---------------------
// nextBeamMode(mode) → the H cycle off → dipped → main → off.
// beamProfile(mode) → {intensityScale, distanceScale, angleScale, rangeM}:
//   dipped is each model's base pool; main is ~2.1× brighter, ~1.9× the
//   reach on a 0.62× narrower cone.
// createBeamTracker() → {update({requestedMode, s, lat, agents,
//   playerLength?}) → {requestedMode, mode, autoDipped, reason, ...}}:
//   main auto-dips while an oncoming car is within engage range ahead
//   (held until it clears the wider release range) or a same-direction
//   leader in lane is closely followed; main then restores itself.

// ---- Crosswind gusts (src/vehicle/windGust.js, PURE) -------------------------
// computeWindGust({s, weather, season, location, vehicle, seed, speed}) →
//   null in calm stretches, else {strength, signedStrength, windMps,
//   accelMps2, side, gusting}. main passes accelMps2 into dynamics via
//   surface.crosswind (a real lateral force + small yaw in stepOnce).
//
// ---- Standing water (src/world/puddles.js, PURE) -----------------------------
// puddleKind({precipitation, season}) → 'water' | 'slush' | null.
// puddleLayout(s0, s1, halfWidthAt, seed, kind) → seeded per-bucket patches
//   [{s0,s1,sMid,lat,latHalfM,lengthM,kind,depth}] in the wheel tracks; seed
//   is road.seed (the hashed drive seed roadMesh paints from).
// computePuddle({s, lat, halfWidth, speed, seed, kind}) → null off every
//   patch, else {kind, strength, gripCut, dragAdd, depth, patch}; main
//   folds gripCut/dragAdd into the dynamics surface on the road.

// ---- Potholes (src/world/potholes.js, PURE; rendered in roadMesh.js) -------
// potholeLayout(s0, s1, halfWidthAt, seed) → seeded per-bucket craters
//   [{id, s0, s1, sMid, lat, latHalfM, lengthM, depth}] in the wheel tracks.
// computePothole({s, lat, halfWidth, speed, seed, vehicleHalfWidth?}) →
//   null off every crater, else {strength, severity, gripCut, dragAdd,
//   side, patch}; main folds gripCut/dragAdd into the dynamics surface.
// potholeAvoidance({s, lat, halfWidth, speed, seed, vehicleHalfWidth?}) →
//   {laneOffsetM, patch, distanceM} | null: the lane a steering assist
//   steps to so it clears the next crater ahead in its band.
// createPotholeTracker() → {update(hit, speedMps) → event | null, reset(),
//   hits, lastHit}: fires once per crater at pace, re-arms on exit/reset.

// ---- Black ice (src/world/blackIce.js, PURE; rendered in roadMesh.js) --------
// blackIceSuitability({season, timeOfDay, weather, location, precipitation})
//   → 0..1 frost factor: clear cold scenes only, summer/cloud/offworld 0.
// blackIceLayout(s0, s1, halfWidthAt, seed, suitability) → seeded per-bucket
//   wide glazed patches [{id,s0,s1,sMid,lat,latHalfM,lengthM,depth}].
// computeBlackIce({s, lat, halfWidth, speed, seed, suitability,
//   vehicleHalfWidth?, exposure?}) → null off every patch, else
//   {strength, gripCut, dragAdd, depth, patch}; main folds gripCut/dragAdd
//   into the dynamics surface (exposure = bridge-deck freeze boost).
// nextBlackIce({s, lat?, halfWidth, seed, suitability, horizonM?}) →
//   {patch, distanceM, depth} | null: HUD "ahead" warning in the car's band.
// blackIceAvoidance({s, lat, halfWidth, speed, seed, suitability,
//   vehicleHalfWidth?}) → {laneOffsetM, patch, distanceM} | null: the lane
//   a steering assist steps to so it clears the next narrow patch.

// ---- Journey milestones (src/world/journey.js, PURE) -------------------------
// placeNameFor(index, seed, biome?) → seeded name of the index-th 5 km
//   stretch (adjacent stretches never share a name; offworld has its own
//   palette). journeyPlaceAt(distanceM, seed, biome?) → {index, s0, s1,
//   name, km} for the stretch holding distanceM.
// createJourneyTracker(seed) → { update({distanceM, elevationM?, biome?})
//   → null | {kind:'milestone'|'place', km, placeName?, index,
//   distanceM, elevationM?}, milestones, places, nextInM(distanceM),
//   reset(seed?) }. Arms on first update; a >250 m one-step odometer jump
//   re-arms instead of firing. main feeds it the odometer each frame and
//   turns events into a chime (audio.chime) + HUD chip (ui.setJourney).

// ---- Curve advisory (src/world/curveAdvisory.js, PURE) -----------------------
// computeCurveAdvisory({s, speedMps, road, grip?, vehicle?, onRoad?}) →
//   null | {side: 1|-1 (1 = bends right), direction, curv, bendS,
//   distanceM, recommendedMps, overspeedMps, brakingM, horizonM,
//   level: 'advisory'|'brake'} for the tightest bend inside the braking
//   horizon when the car is faster than that bend's recommended pace
//   (v²κ = comfortable lateral accel, grip/vehicle scaled). main shows it
//   (ui.setCurve) in manual/autospeed only; assists brake on their own.

// ---- Wildlife (src/world/wildlife.js, PURE + wildlifeView.js three) ----------
// wildlifeLayout(s0, s1, halfWidthAt, seed, biome?, season?) → seeded herds
//   [{id, sMid, side, species, animals:[{id, s, lat, scale, phase, heading,
//   fleeSpeed}]}] grazing just off the verge (deer / offworld grazers).
// createWildlifeTracker(seed, {biome?, season?}) → { update({s, lat?,
//   speedMps?, dt?, honking?, road?}) → {animals:[{id, species, s, lat,
//   scale, phase, heading, state:'graze'|'alert'|'flee'}…], nearest:
//   {herdId, species, distanceM, side, count, animalsOnVerge,
//   level:'watch'|'crossing'} | null, fleeing, count}, reset() }.
// main feeds it each frame (honking bolts herds early), renders snapshots
// via createWildlife(scene).update(animals, {road, terrain, time, season}),
// and shows ui.setWildlife while a herd is inside the watch horizon.

// ---- Average-speed checks (src/world/speedZones.js, PURE + view) -------------
// speedZoneLayout(s0, s1, seed) → seeded signed stretches
//   [{id, bucket, s0, s1, sMid, lengthM, limitKmh, limitMps}] (one chance
//   per 1600 m bucket, none in the first, never overlapping).
// createSpeedZoneTracker(seed) → { update({s, speedMps, dt}) → {current,
//   approaching:{zone,distanceM}|null, inside, avgMps, overLimit,
//   event:{zone,avgMps,limitMps,overLimit,compliant}|null, completed},
//   reset(seed?) }. main feeds carS each frame, shows ui.setSpeedZone
//   (approach limit / over-limit running average / finish result),
//   renders boards+cameras via speedZoneView.js, and caps assist cruise
//   speeds to the zone limit while a check is ahead or under way.
// Teleports (>120 m one-step s jumps) re-arm instead of firing results.

// ---- Fog banks (src/world/fogBanks.js, PURE + view) --------------------------
// fogSuitability({season, timeOfDay, weather, location?}) → 0..1 how
// misty the scene runs (cloudy spring sunrise 1; clear summer midday
// ~0, below FOG_MIN_SUITABILITY no banks grow).
// fogBankLayout(s0, s1, seed) → seeded banks
//   [{id, bucket, s0, s1, sMid, lengthM, side, peak, peakDensity}]
//   (one chance per 1500 m bucket, none in the first, never overlapping).
// computeFogBank({s, seed, season, timeOfDay, weather, location?,
//   baseFogDensity?}) → {bank, phase:'approach'|'inside'|null, inside,
//   approaching, distanceM, strength, suitability, fogDensity,
//   visibilityM, recommendedMps, assistActive}. Inside a bank,
//   fogDensity is the absolute FogExp2 density the murk asks for
//   (edge-ramped); outside it is null (scene fog rules). main applies
//   fogDensity over scene.fog after environment.update (smoothed),
//   shows ui.setFog, caps assist cruise to recommendedMps while
//   assistActive, and renders banks via fogBankView.js.
//
// ---- Scenic viewpoints (src/world/viewpoints.js, PURE + view) ----------------
// viewpointLayout(s0, s1, seed, biome?) → seeded pull-outs
//   [{id, bucket, s0, s1, sMid, lengthM, side, name, kind, padWidthM,
//     padInnerM}] (one chance per 1800 m bucket, none in the first,
//   never overlapping; `side` is the verge the pad opens on).
// computeViewpoint({s, lat, halfWidthM, seed, biome?, speedMps?}) →
//   {viewpoint, phase:'approach'|'alongside'|'pulled-in'|null, inside,
//    pulledIn, stopped, approaching, distanceM}.
// createViewpointTracker(seed) → { update({s, lat, halfWidthM,
//   speedMps, dt}) → {current, approaching, inside, pulledIn, parked,
//   dwellS, event:{viewpoint,kind:'arrived',dwellS}|null, visited},
//   reset(seed?), rearm(), hasVisited(id), visited }.
// main feeds it each frame (event fires once per pad when pulled in
// and stopped), shows ui.setViewpoint, and renders pads/signs/
// furniture via viewpointView.js.
//
// ---- Road tunnels (src/world/tunnels.js, PURE + view) ----------------------
// tunnelLayout(s0, s1, seed) → seeded bores
//   [{id, bucket, s0, s1, sMid, lengthM, name, offworldName, limitMps, side}]
//   (one chance per 2400 m bucket, none in the first, never overlapping;
//   limitMps is the signed 60/80 km/h pace).
// computeTunnel({s, seed, timeOfDay?}) → {tunnel, phase:'approach'|'inside'|null,
//   inside, approaching, distanceM, exitDistanceM, progress, depth,
//   darkness, recommendedMps, assistActive}. depth ramps over the
//   portal lips (TUNNEL_EDGE_M); darkness scales it by hour.
// createTunnelTracker() → { update(result) → {kind:'entered'|'exited', tunnel}|null,
//   reset(), tunnelsEntered, lastEvent }. reset() re-arms silently so a
//   teleport landing is not an entry.
// tunnelName(tunnel, location) → the biome's display name.
// main caps assist cruise to recommendedMps while assistActive, shows
// ui.setTunnel (approach: name+distance; inside: pace+exit metres),
// turns headlights on at entry, muffles the master bus via
// audio.setTunnel(depth), dims exposure/IBL by smoothed darkness, and
// renders bores/portals/lamps via tunnelView.js. props.js keeps
// trees/rocks/fences/houses out of the bores.
//
// ---- Road bridges (src/world/bridges.js, PURE + view) -----------------------
// bridgeLayout(s0, s1, seed) → seeded spans
//   [{id, bucket, s0, s1, sMid, lengthM, name, offworldName, limitMps,
//     side, depthM}] (one chance per 2200 m bucket, none in the first,
//   never overlapping a tunnel bore; limitMps is the signed 60/80 pace).
// computeBridge({s, seed}) → {bridge, phase:'approach'|'on'|null, inside,
//   approaching, distanceM, exitDistanceM, progress, depthNowM, exposure,
//   recommendedMps, assistActive}. depthNowM is the gorge depth under the
//   car (0 at abutments, depthM midspan); exposure normalises it for wind.
// bridgeDepthAt(s, seed) → instantaneous gorge depth; terrain.js carves
//   the gorge to it beside the deck (cliff just outside the parapet,
//   fading to raw terrain by the 80 m guard).
// createBridgeTracker() → {update(result) → {kind:'crossed-on'|'crossed-off',
//   bridge}|null, reset(), bridgesCrossed, lastEvent}. reset() re-arms
//   silently so a teleport landing is not a crossing.
// bridgeName(bridge, location) → the biome's display name.
// main caps assist cruise to recommendedMps while assistActive, shows
// ui.setBridge (approach: name+distance; on deck: pace+metres to land),
// amplifies crosswind gusts on deck by 1 + exposure·BRIDGE_WIND_GAIN,
// renders parapets/piers/rivers via bridgeView.js, and props.js keeps
// trees/rocks/fences/houses off the spans (as with tunnels).
//
// ---- Tyre temperature (src/vehicle/tyreTemp.js, PURE) -----------------------
// ambientTyreTemp({season, timeOfDay, weather, location?, precipitation?})
//   → 0..1 warmth of the scene air (summer midday mild, winter night 0,
//   offworld settled at 0.3).
// tyreGripFactor(temp) → 0.86..1 grip multiplier (full at temp ≥ 0.8).
// tyreTempLevel(temp) → 'cold' | 'warming' | 'warm'.
// tyreWarmingRate({speedMps, steer?, throttle?, brake?, handbrake?,
//   vehicle?, onRoad?}) → warmth/s (0 standing still; steering/pedal
//   work adds; bike wakes fastest, coach slowest).
// tyreAssistCap(temp, cruiseMps) → cruise pace on cold rubber (full
//   once warming, −15% at stone-cold, 10 m/s floor).
// createTyreTempTracker(initialTemp?) → { update({dt, speedMps, steer,
//   throttle, brake, ambientTemp, ...}) → {temp, factor, gripCut,
//   level, cold, warming, warm, ambientTemp}, reset(temp?), state }.
// main feeds it the commanded inputs + scene ambient each step before
// building the dynamics surface (grip folds in `factor`), caps assist
// cruise by tyreAssistCap, shows ui.setTyres while cold/warming, and
// resets it to the air's warmth only on a vehicle swap (an R reset
// keeps the same warm tyres).

// ---- Camera (src/camera.js, imports three) ----------------------------------
// createCameraRig(camera, { groundAt }) → {
//   mode, cycleMode(), setMode(m), update(dt, state, extras?), reset(),
//   addTrauma(amount), onPointerDrag…, 
// }
//   state: vehicle state; extras: { speedFrac, boosting, cinematic }
//   Modes: 'chase' | 'hood' | 'cockpit' | 'cine' (free-look offsets internal)
//
// ---- Input (src/input.js, DOM) -----------------------------------------------
// createInput() → {
//   getState() → { throttle, brake, steer, boost, handbrake, horn },  // polls gamepad too
//   onAction: null | ((action:string)=>void),  // 'reset','camera','weatherNext',
//     // 'weatherPrev','sceneNext','scenePrev','autodrive','cruise','headlights',
//     // 'cine','hideUI','pause','mute','cruiseUp','cruiseDown'
//   attachTouch(els), dispose()
// }
//
// ---- Audio (src/audio.js) -----------------------------------------------------
// createAudio() → { unlock(), setEngine({speedFrac,throttle,surface}), setMuted(b),
//                   setVolume(channel, v01), whoosh(strength, relSpeedMps),
//                   setHorn(on), dispose() }
//   channels: 'master' | 'engine' | 'wind' | 'tyre'
//
// ---- UI (src/ui.js + index.html + src/style.css) ------------------------------
// createUI(callbacks) → {
//   showStart(seedCode), hideStart(),
//   setSpeed(kmh), setDistance(km), setSeedCode(code),
//   setAutodriveMode(mode), showPause(bool), setHUDVisible(bool),
//   onSetting: assigned by main → (key, value) => void
//   getSettings() → settings object (mirror of panel controls)
// }
// Setting keys: quality ('low'|'medium'|'high'|'ultra'), units ('kmh'|'mph'),
//   speedFactor, gripFactor, volumeMaster, volumeEngine, volumeWind, volumeTyre,
//   reduceShake (bool), location, roadStyle, season, timeOfDay, weather, vehicle,
//   drivetrain, plus Driving-tab keys (see dynamics DEFAULT_TUNING) and
//   camDistance / fovKick / shakeGain
// Element IDs are the contract — see index.html spec in the UI subagent brief.
