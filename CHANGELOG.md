# Changelog

## Latest Changes

- **Fireflies & glow motes**: seeded swarms of dozens of
  fireflies now drift and blink low over both verges on warm
  dark nights (pale cyan glow motes offworld) — so a summer
  night drive gains living light beside the tarmac instead of
  only bends lit by the dipped beam. Each swarm owns a seeded
  260–520 m stretch of verge every couple of kilometres, every
  firefly wandering and flashing on its own seeded rhythm, and
  the HUD names the next swarm ahead with the distance to its
  near edge (`FIREFLIES AHEAD · IN 210m`), the glow swelling
  over the approach and holding through the stretch, while
  entering a swarm chimes softly once per swarm with the metres
  still to drift through (`FIREFLIES BESIDE THE ROAD · 180m TO
  CLEAR`). Clear summer nights light the verge best (spring
  part-way, autumn fainter, winter almost none, midday nothing),
  dusk brings the first sparks out, cloud thins them hard, and
  falling rain or snow draws nothing at all. Swarms never hang
  over a tunnel bore, a bridge deck, a village or the rails.
  Still zen rules — nothing to fail, no pace demanded, the
  verges are company, not an obstacle. The pure suitability,
  layout, drift, blink, envelope and once-per-swarm tracker
  logic lives in `src/world/fireflies.js`
  (`fireflySuitability`, `fireflyLayout`, `fireflyStrength`,
  `computeFireflies`, `fireflyPose`, `fireflyBlink`,
  `createFireflyTracker`, `fireflyLabel`) with unit tests,
  rendered as a pooled additive point cloud in
  `src/world/fireflyView.js`, and fed each step in `src/main.js`.

- **Aurora displays & veil lights**: seeded curtains of night
  light now own whole stretches of road after dark — two or
  three rippling drapes with a bright green foot fringe, teal
  body and violet crown (pale violet veil lights offworld)
  hanging over one verge for 500–900 m at a time — so a clear
  winter night gains somewhere to look up instead of only
  bends lit by the dipped beam. The HUD names the next display
  ahead with the distance to its near edge (`AURORA AHEAD · IN
  210m`), the curtains swell over the long approach and hold
  through the stretch, and entering it chimes softly once per
  display with the metres still to clear (`AURORA OVERHEAD ·
  320m TO CLEAR`). Clear hills nights light the sky (winter
  strongest, summer faintest), dusk stays too bright in the
  hills while offworld veils also glow at dusk, and cloud or
  falling rain or snow draw nothing at all. Displays never hang
  over a tunnel bore, a bridge deck, a village or the rails.
  Still zen rules — nothing to fail, no pace demanded, the
  night sky is company, not an obstacle. The pure suitability,
  layout, approach envelope, curtain-wave and once-per-display
  tracker logic lives in `src/world/aurora.js`
  (`auroraSuitability`, `auroraLayout`, `auroraStrength`,
  `computeAurora`, `auroraCurtainWave`, `createAuroraTracker`,
  `auroraLabel`) with unit tests, rendered as pooled rippling
  curtains in `src/world/auroraView.js`, and fed each step in
  `src/main.js`.

- **Roadside waystones**: seeded glowing stones now stand just off
  the verge every kilometre or so — a small stacked cairn with a
  breathing amber heart-stone in the hills (a lone crystal shard
  offworld), ringed by a ground halo at touching distance — so
  leaving the tarmac finally gains something to go to instead of
  only softer grip and the long way back. The HUD names the next
  stone ahead with its side and distance down the road
  (`WAYSTONE AHEAD · RIGHT · IN 210m`), closes to a veer call as
  you draw near (`WAYSTONE · LEFT · 12m`), and rolling within
  touching distance finds it once — a soft chime, a
  `WAYSTONE FOUND · 7 · CAIRN` chip tallied on the tracker, and
  the stone settling dim behind you — while passing abeam on the
  tarmac alone finds nothing, so the stone must be gone to.
  Stones never stand over a tunnel bore, a bridge deck, a village
  or the rails, and random corridor trees, rocks, fences and
  houses keep clear of them and their halos. Still zen rules —
  nothing to fail, no pace demanded, and a stone driven straight
  past simply waits on its verge. The pure layout, true
  (s, lat) touching distance, side guidance and once-per-stone
  tracker logic lives in `src/world/waystones.js`
  (`waystoneLayout`, `computeWaystone`, `waystoneSideLabel`,
  `waystoneLabel`, `createWaystoneTracker`) with unit tests,
  rendered as pooled cairns and shards in
  `src/world/waystoneView.js`, kept clear of stray props by
  `src/world/props.js`, and fed each step in `src/main.js`.

- **Rainbows & prism fans**: seeded sun-shower bows now stand across
  the road in falling rain — a six-band arc footed on both verges
  with its crown up to 175 m over the tarmac (pale spectral prism
  fans, sometimes doubled, offworld) — so a wet spring or autumn
  drive gains a bright destination to steer toward instead of
  grey sky the whole way. The HUD names the next bow ahead with
  the distance to its plane (`RAINBOW AHEAD · IN 210m`), the arc
  draws boldly on the approach from 900 m out and lets go as the
  wheels reach its plane, and driving through it chimes softly
  with a `RAINBOW OVERHEAD` call counted once per bow. Dawn and
  dusk showers bow brightest, midday showers paler, snow and dry
  air never bow at all, hills nights stay bowless while offworld
  fans glow after dark, and bows never stand over a tunnel bore,
  a bridge deck, a village or the rails. The pure suitability,
  layout, opacity envelope and once-per-bow tracker logic lives
  in `src/world/rainbows.js` (`rainbowSuitability`,
  `rainbowLayout`, `computeRainbow`, `rainbowOpacity`,
  `createRainbowTracker`, `rainbowLabel`) with unit tests,
  rendered as pooled banded ring arcs in `src/world/rainbowView.js`,
  and fed each step in `src/main.js`.

- **Toll plazas & transit gates**: seeded toll plazas now punctuate
  the road every few kilometres — a booth on the right verge under
  an overhead gantry sign, a stop line at its window and a
  red-and-white striped barrier arm across the full width of the
  tarmac (a scanning transit gate offworld) — so a long drive gains
  places where the road itself pauses instead of running
  uninterrupted for kilometres. The HUD names the next plaza ahead
  with the distance to its barrier (`TOLL PLAZA AHEAD · STOP AT
  BOOTH · IN 210m`), calls the stop at the line, reports the paying
  progress while you sit at the window (`TOLL PLAZA · PAYING 60%`),
  and rolls through once the arm rises — signal lamps showing red
  while down, amber while moving and green once open — settling
  back down behind you once you are clear, with a soft chime when
  the toll is taken. Payment accrues only while stopped at the
  window (driving away abandons a half-paid toll quietly), the
  lowered arm is solid under the wheels, and every assist eases to
  the stop line, pays and rolls on through on its own. Plazas never
  stand in a tunnel bore, on a bridge deck, through a village or
  across the rails, and random corridor trees, rocks, fences and
  houses keep clear of the booth. Still zen rules — no coin to run
  out of and nothing to fail, just somewhere the drive breathes.
  The pure layout, paying choreography, assist stop pace and
  solid-arm logic lives in `src/world/tolls.js` (`tollLayout`,
  `createTollTracker`, `resolveTollBarrier`, `tollLabel`) with unit
  tests, rendered as pooled booths, striped arms and gantry signs
  in `src/world/tollView.js`, kept clear of stray props by
  `src/world/props.js`, and fed each step in `src/main.js`.

- **Hot-air balloons**: seeded balloons now drift over the road in
  fair flying weather — a striped envelope with a flickering burner
  and a wicker basket hanging a few hundred metres off to one side
  of the tarmac (pale glowing sky lanterns offworld), so a clear
  dawn or dusk gains sightings above the horizon worth looking up
  for instead of only bends ahead. Each balloon wanders slowly on
  the wind about its seeded ground point, bobbing and turning
  lazily, flies only in clear air (calm dawns best, dusk pretty,
  never in rain or snow, and offworld lanterns glow best after
  dark), and never hangs over a tunnel bore, a bridge deck, a
  village or the rails. The HUD names the next balloon ahead with
  its ground-track distance (`HOT-AIR BALLOON AHEAD · IN 210m`),
  passing underneath chimes softly once per balloon with a
  `HOT-AIR BALLOON OVERHEAD` call, and still nothing is demanded
  or failed — the sky is company, not an obstacle. The pure
  suitability, layout, wander and once-per-balloon tracker logic
  lives in `src/world/balloons.js` (`balloonSuitability`,
  `balloonLayout`, `balloonPosition`, `computeBalloon`,
  `createBalloonTracker`, `balloonLabel`) with unit tests, rendered
  as pooled striped envelopes with baskets and burners in
  `src/world/balloonView.js`, and fed each step in `src/main.js`.

- **Manual gearbox**: pressing `L` now hands the gearbox to the
  driver instead of letting it shift itself — the gear in hand is
  held under power (first gear included, so a crawl, a gravel
  climb or a dawn getaway no longer has the box hunting between
  ratios), `Z`/`X` (gamepad D-pad, or the touch Gear −/+ buttons)
  step it down and up one gear at a time, and the dash gear readout
  gains an `M` prefix (M3) with a HUD chip naming the held gear so
  the choice reads at a glance. A downshift that would spin the
  engine past its redline is simply denied (`DOWNSHIFT DENIED ·
  OVER-REV`) with the car staying in the gear it is in, reverse
  still engages from rest exactly as before, and any driving
  assist keeps the box automatic underneath — the held gear is
  preserved and resumes the moment the assist is switched off.
  The pure mode, shift-guard and assist-occlusion logic lives in
  `src/vehicle/manualGearbox.js` (`createManualGearboxTracker`,
  `clampGear`, `rpmInGear`) with unit tests, the held-gear shifting
  itself in `src/vehicle/dynamics.js`, and the inputs in
  `src/input.js`, `src/ui.js` and `src/main.js`.

- **Broken-down cars**: seeded stranded cars now pull onto the
  right-hand verge every couple of kilometres with the bonnet up,
  hazards blinking, a warning triangle set out on the edge line
  behind them and a hi-vis driver waiting on the road side — a
  flat tyre, a dead battery, an overheated engine or an empty tank
  in the hills (a drained cell, a cracked manifold, lost coolant
  or an empty tank offworld) — so a long drive gains someone worth
  stopping for instead of only places to drive through and weather
  to get through. An amber `BROKEN DOWN` advance board signs the
  approach, the HUD names the car, its cause and the passing pace
  it asks for (`BROKEN-DOWN CAR AHEAD · FLAT TYRE · AIM 30 km/h ·
  IN 210m`), and pulling to a stop beside the car in your own lane
  and sitting a moment helps them once — jump leads found, a spare
  fitted — with a grateful wave, a soft chime and a `HELPED`
  readout while the bonnet comes down and the hazards settle dark,
  where a flat tyre shows its squashed wheel the whole time. Every
  assist eases to the car's 30 or 40 km/h passing pace on approach
  and settles to the stop beside it on its own, a car driven
  straight past simply watches you go with nothing to fail, and
  stranded cars never sit in a tunnel bore, on a bridge deck,
  through a village, across the rails or on a viewpoint pad. The
  pure layout, cause, passing pace and once-per-car help logic
  lives in `src/world/breakdowns.js` (`breakdownLayout`,
  `createBreakdownTracker`, `breakdownLabel`,
  `breakdownCauseLabel`) with unit tests, rendered as bonnet-up
  cars with blinking hazards, warning triangles, advance boards
  and waiting drivers in `src/world/breakdownView.js`, kept clear
  of stray random trees, rocks, fences and houses by
  `src/world/props.js`, and fed each step in `src/main.js`.

- **Speed camera vans**: seeded plain white vans now park nose-out
  on a verge every couple of kilometres (pale survey shells offworld),
  signed by an amber `CAMERA VAN` board and each watching a signed
  40, 50 or 60 km/h stretch — so a long-empty road gains stretches
  with a pace worth reading and holding instead of only bends at
  whatever speed you like. Rolling past inside the limit is a quiet
  pass tallied by the tracker, while an over-limit pass bursts a
  white flash at the van's lens, sounds a short electronic chirp and
  shows your pace against the limit for a few seconds (`FLASHED · 62
  IN A 50 ZONE`) — with no fine and no points, because the flash is
  the whole punishment under zen rules. The HUD names the next van
  ahead (`CAMERA VAN AHEAD · IN 210m`) and the limit while in its
  sights (`CAMERA VAN · AIM 50 km/h`), and Full Autodrive,
  Autosteer and cruise hold that limit on their own inside the
  assist envelope. Vans never sit in a tunnel bore, on a bridge
  deck, through a village or across the rails, and random corridor
  trees, rocks, fences and houses keep clear of their sightlines.
  The pure layout, sights window, assist cap and once-per-van
  flash logic lives in `src/world/speedCameras.js`
  (`speedCameraLayout`, `computeSpeedCamera`, `nextSpeedCamera`,
  `speedCameraAssistCap`, `createSpeedCameraTracker`,
  `speedCameraLabel`) with unit tests, rendered as parked vans with
  camera pods, beacons and advance boards in
  `src/world/speedCameraView.js`, kept clear of stray props by
  `src/world/props.js`, and fed each step in `src/main.js`.

- **Fallen trees**: seeded storm-felled trees now lie across one lane
  every couple of kilometres in wet, windy weather — a splintered
  stump on one verge and its trunk sprawled with branches and crown
  across most of the tarmac, signed by an amber `FALLEN TREE` board
  (`FALLEN TRUNK` offworld) — so a long drive gains timber to read
  ahead and aim around instead of only bends and surfaces to get
  through. The HUD names the next trunk in your band (`FALLEN TREE
  AHEAD · IN 210m`) and the pace to aim for past it, every assist
  holds that pace and steps its lane clear past the tip on its own
  (bracing only when a trunk spans the whole road), and the trunk
  itself is solid under the wheels, so clipping the bark at pace
  thuds, jolts, shoves the car away from the timber and scrubs speed
  while a slow pass past the root verge is a non-event. Cloudy wet
  autumn and winter days fell the most timber, a clear summer midday
  fells none, and trees never lie in a tunnel bore, on a bridge
  deck, through a village or across the rails. The pure suitability,
  layout, segment-endpoint, strike and avoidance logic lives in
  `src/world/fallenTrees.js` (`fallenTreeSuitability`,
  `fallenTreeLayout`, `fallenTreeEndpoints`, `computeFallenTree`,
  `nextFallenTree`, `fallenTreeAvoidance`,
  `createFallenTreeTracker`) with unit tests, rendered as boards,
  stumps, trunks, branches and crowns in
  `src/world/fallenTreeView.js`, kept clear of stray random trees,
  rocks, fences and houses by `src/world/props.js`, and fed each
  step in `src/main.js`.
- **Dust devils**: seeded whirlwinds now spin up on verges in clear,
  hot weather — a translucent funnel of orbiting dust (a pale dust
  spiral offworld) signed by an amber `DUST DEVIL` board, tall enough
  to read from 400 m out — so the clearest days on the road gain
  weather with a visible edge instead of bare horizon. As you draw
  up, the funnel wanders out across the tarmac leaning into its spin,
  and driving through its skirt shoves the car sideways in the
  direction it is crossing (hardest on a bike, gentlest in the coach)
  through the same lateral channel as the gusts and ford currents,
  with dust spattering the glass and a whoosh on the gust channel,
  while the HUD names the next funnel ahead (`DUST DEVIL AHEAD · IN
  210m`) and the pace to aim for while it crosses (`DUST DEVIL
  CROSSING · AIM 36 km/h`). Full Autodrive, Autosteer and cruise hold
  that pace on their own, cloudy and wet scenes spin nothing at all,
  clear summer middays spin hardest, and funnels never cross a tunnel
  bore, a bridge deck, a village or the rails. The pure suitability,
  layout, crossing choreography and skirt-push logic lives in
  `src/world/dustDevils.js` (`dustDevilSuitability`,
  `dustDevilLayout`, `createDustDevilTracker`,
  `devilRecommendedMps`, `dustDevilLabel`) with unit tests, rendered
  as spinning funnels with orbiting debris and advance boards in
  `src/world/dustDevilView.js`, kept clear of stray random trees,
  rocks, fences and houses by `src/world/props.js`, and fed each step
  in `src/main.js`.
- **Localized hailstorms**: seeded convective cells now park
  themselves on stretches of road instead of rain falling as one
  blanket over the whole scene — an amber `HAIL` advance board
  warns you, then stones rattle off the bodywork (a light rapid
  shake through the shell) and bounce white off tarmac strewn with
  settled ice, so a long drive gains weather with edges to ease
  off for and push through instead of only bends to get through.
  Rolling on the stones sheds up to 30% of grip and scrubs a little
  speed, the ice splashes grime onto the windscreen, the rain bed
  swells into the stones' patter while you are inside the cell,
  and the HUD names the next cell ahead (`HAIL AHEAD · IN 210m`)
  and the stone size, pace and metres of storm still to cross
  while in it (`HAIL · 18mm · AIM 41 km/h · OUT 96m`). Full
  Autodrive, Autosteer and cruise hold that pace on their own,
  cloudy spring and autumn afternoons storm hardest, a clear day
  grows no cells at all, and cells never lie inside a tunnel bore
  where the sky cannot reach the road. The pure suitability,
  layout, envelope and pace logic lives in
  `src/world/hailstorms.js` (`hailSuitability`, `hailLayout`,
  `computeHail`, `hailRecommendedMps`, `hailLabel`) with unit
  tests, rendered as settled stones, advance boards and a
  falling-stone cloud in `src/world/hailView.js`, and fed each
  step in `src/main.js`.
- **Diesel spills**: seeded rainbow sheens of leaked fuel now lie down
  one wheel track every few hundred metres — a short, dark, violet-and-
  teal film in the wet seasons (pale coolant offworld), worst after
  rain floats the oil up and spreads it — so a long drive gains the
  slickest surface on the road to read ahead instead of only bends to
  get through. Rolling onto one sheds up to 55% of grip at any pace
  while barely dragging at all (oil is slippery, not sticky, as mud
  is), coats the windscreen with a film only the washer clears, and
  the HUD names the next spill ahead (`DIESEL AHEAD · IN 210m`) and
  the pace plus metres of film still to cross while on it (`DIESEL ·
  AIM 29 km/h · OUT 14m`). Full Autodrive, Autosteer and cruise hold
  that pace on their own and step their lane clear of a spill that
  can be stepped around, bracing through one that sprawls too wide.
  Spills never lie in a tunnel bore, on a bridge deck, through a
  village or across the rails. The pure suitability, layout, bite and
  avoidance logic lives in `src/world/oilSpills.js`
  (`oilSuitability`, `oilLayout`, `computeOilSpill`, `nextOilSpill`,
  `oilAvoidance`, `oilRecommendedMps`), rendered as
  iridescent film decals in `src/world/roadMesh.js` and fed each step
  in `src/main.js`.
- **Horse and rider on the road**: one extra same-direction traveller
  now walks a horse (a tall strider beast offworld) down the driving
  lane at 8.6–13.0 km/h — the slowest leader on the road — stepping
  through a true four-beat walk with swinging legs, a bobbing, swaying
  body and a swishing tail, the rider in a helmet and hi-vis vest with
  reflective bands front and rear, so a long drive gains an animal to
  catch up on gently, follow a while (traffic queues behind the walk),
  and swing genuinely wide to pass instead of only meeting machines.
  The HUD names them ahead with their pace (`HORSE & RIDER AHEAD · 11
  km/h · IN 120m`), no slipstream hides behind a horse, its width is
  honoured by the solid-traffic collision so an honest wide pass never
  clips it, and full Autodrive follows and passes it like any slow
  leader. Honk and the horse does the one hurried thing it can: it
  breaks into a brief trot (never a gallop), steps toward the verge,
  and heads up high, stride quickening, before settling back to the
  walk. The pure pace, trot cap and gait logic lives in
  `src/vehicle/horses.js` (`isHorseIndex`, `horseCruiseMps`,
  `horseHornCruiseMps`, `horseGait`, `nearestHorseAhead`) with unit
  tests, the honk reaction in `src/vehicle/trafficFollow.js`, the
  no-tow rule in `src/vehicle/drafting.js`, and the walking horse
  renders in `src/vehicle/traffic.js`.
- **Village speed humps**: every seeded village now carries two
  striped, raised-cosine speed humps straddling its zebra crossing —
  one each way of it, so neither direction reaches the pedestrians
  without first settling down — and each hump is a real rise in the
  road that lifts the car as it climbs (a bike faithfully, a coach
  bridging it flatter), goes light at the crest, and thumps through
  the bodywork in proportion to the pace it is taken at, so a village
  finally asks for its signed pace with the road itself instead of
  only with a board. The HUD names the next ridge ahead (`SPEED HUMP
  AHEAD · IN 210m`) and the pace plus metres of ridge still to cross
  while on it (`SPEED HUMP · AIM 18 km/h · OUT 2m`), traffic cars ride
  the same profile as they pass through the village, and every
  assist holds the hump's 15–20 km/h pace approaching and over it on
  its own. The pure layout, profile, rise and once-per-hump tracker
  logic lives in `src/world/speedHumps.js` (`speedHumpLayout`,
  `computeSpeedHump`, `nextSpeedHump`, `speedHumpAssistCap`,
  `createSpeedHumpTracker`) with unit tests, rendered as striped
  segmented ridges with advance boards in
  `src/world/speedHumpView.js`, ridden by traffic in
  `src/vehicle/traffic.js`, and fed each step in `src/main.js`.
- **Hitchhikers**: a seeded traveller now waits on the right-hand
  verge every couple of kilometres — pack on their back, thumb out
  (a glowing wrist-band offworld) — bound for the next village,
  viewpoint or landmark down the road, so a long drive gains a
  passenger and a destination beyond the next bend instead of only
  places to drive through. The HUD names them ahead (`HITCHHIKER
  AHEAD · MARA → ELDERWICK · IN 210m`), calls the pull-over stop
  beside the thumb, and then carries the ride on screen (`PASSENGER
  ABOARD · MARA → ELDERWICK · 1.8 km`, settling to `STOP TO DROP
  OFF` near the end): ease to a stop beside them in your own lane
  and they climb in, and a stop at their named place lets them out
  with a wave and a chime, while a traveller driven straight past
  simply watches you go. Every assist eases to a crawl on approach
  and settles to a stop beside the thumb and again at the
  destination on its own, a motorbike carries nobody so no thumb
  ever waits for one, and travellers never wait in a tunnel bore, on
  a bridge deck, through a village, across the rails or on a
  viewpoint pad. The pure layout, destination choice and ride
  choreography lives in `src/world/hitchhikers.js`
  (`hitchhikerLayout`, `createHitchhikerTracker`, `riderName`,
  `destinationName`) with unit tests, rendered as pooled
  thumb-out figures and a destination board in
  `src/world/hitchhikerView.js`, kept clear of stray random trees,
  rocks, fences and houses by `src/world/props.js`, and fed each
  step in `src/main.js`.
- **Farm-gate mud**: seeded slicks of wet earth now smear down one
  lane wherever tractors turn out of field gates — a broad brown
  drag with the tractor's two darker wheel ruts through it, every
  few hundred metres in the wet seasons (spring and autumn wettest,
  rain churning more up, falling snow locking the gates, pale
  mineral slurry offworld) — so a long drive gains dirty earth to
  read and aim around instead of only clean tarmac. Rolling through
  one sheds up to 42% of grip and drags like soft ground, hardest
  at pace on wet mud, throws brown earth off every tyre, and coats
  the windscreen with grime that only the washer clears, while the
  HUD names the next slick ahead (`MUD AHEAD · IN 210m`) and the
  pace plus metres of earth still to cross while in it (`MUD ·
  AIM 36 km/h · OUT 14m`). Full Autodrive, Autosteer and cruise hold
  that pace on their own and step their lane clear of a slick that
  can be stepped around, bracing through one that sprawls too wide.
  Slicks never lie in a tunnel bore, on a bridge deck, through a
  village or across the rails. The pure suitability, layout, bite
  and avoidance logic lives in `src/world/mud.js` (`mudSuitability`,
  `mudLayout`, `computeMud`, `nextMud`, `mudAvoidance`,
  `mudRecommendedMps`) with unit tests, rendered as rough earth
  decals with wheel ruts in `src/world/roadMesh.js`, thrown up as
  mud spray by `src/vehicle/spray.js` (which now also actually
  receives the gravel, ford and drift strengths the spray view used
  to drop), and fed each step in `src/main.js`.
- **Sheep crossings**: seeded flocks now own whole stretches of verge
  every couple of kilometres — a file of woolly sheep (pale violet
  flockbeasts offworld) gathered on one verge behind a red `SHEEP
  CROSSING` advance board, so a long drive gains residents worth
  waiting for instead of only bends to get through. As you draw up
  the flock ambles across the tarmac sheep by sheep, leader first
  and lambs strung out behind, and the HUD names it ahead and then
  calls `SHEEP CROSSING · GIVE ROOM` while the file is on the road,
  with a soft synthesised bleat as the flock steps out — ease off
  for the crossing pace, let the file clear, and roll on. A car
  that closes fast and close still startles the nearest sheep into
  hurrying clear ahead of it (so nobody is ever hit), a held horn
  starts the crossing earlier and hurries the whole file along, and
  every assist holds the crossing pace and settles at the line
  while anyone is on the tarmac. Backing away re-gathers the flock
  on its verge for the next approach. The pure layout, amble,
  scatter and wait-line logic lives in `src/world/sheepCrossings.js`
  (`sheepCrossingLayout`, `createSheepTracker`, `sheepLabel`) with
  unit tests, rendered as pooled ambling sheep in
  `src/world/sheepView.js`, kept clear of stray random trees, rocks,
  fences and houses by `src/world/props.js`, sounded by a bleat in
  `src/audio.js`, and fed each step in `src/main.js`.
- **A bus that stops**: one same-direction traffic slot is now a bus
  (a shuttle offworld) working a real timetable — cruising at
  40–50 km/h, braking gently with its brake lamps lit into the next
  glass shelter on the verge (every 850 m of road, never in a tunnel
  bore, on a bridge deck or through a village), sliding its door open
  and flashing its hazards while it dwells for 4–8 seconds, then
  pulling away to the stop after — so for the first time traffic
  stops for a reason of its own and everything behind it, car or
  player, bunches up at the shelter and passes wide when it can. The
  HUD names the bus whatever it is doing (`BUS AHEAD · 44 km/h`,
  escalating to `BUS STOPPING` and `BUS AT STOP · GIVE ROOM`), cars
  queue behind its dwell through the usual follow logic, full
  Autodrive follows, waits and passes it like any stopped leader, a
  horn earns a moving bus only a gentle lift and a dwelling bus none
  at all, and a recycled bus re-arms its timetable from wherever it
  respawns. The pure stop-grid, dwell, approach-profile and schedule
  logic lives in `src/vehicle/buses.js` (`busStopLayout`,
  `nextBusStopS`, `busSpeedCapMps`, `stepBusSchedule`,
  `nearestBusAhead`) with unit tests, folded into
  `effectiveCruiseMps` in `src/vehicle/trafficFollow.js`, rendered as
  the stopping bus in `src/vehicle/traffic.js` and its shelters in
  `src/world/busStopView.js`, kept clear by `src/world/props.js`, and
  fed each step in `src/main.js`.
- **Windscreen washer & road grime**: whatever the tyres throw up now
  coats the glass the driver looks through — dust off-road, gravel,
  wind-blown drifts, ford water and a leader's spray when drafting
  close behind in the rain all settle as a dried film that airflow
  cannot dry off and a plain wiper sweep only smears clearer, so a
  long dirty stretch finally needs the washer instead of patience.
  Holding `B` (gamepad D-pad left, or the touch Wash button) sprays
  the glass with a hiss from the washer pump, calls a wiper sweep,
  and washes the film, the rain and the snow away tool by tool,
  while the HUD names the state (`GRIME ON THE GLASS · HOLD B TO
  WASH`, `WASHER RUNNING · GLASS CLEARING`) and every assist holds a
  gentler pace while the glass stays filmed. The tank drains while
  spraying and refills slowly on its own, so an emptied washer is a
  short pause rather than a punishment, the bike still has no glass
  to clean, and a vehicle swap arrives on clean glass with a full
  tank. The extended pure coverage/grime/tank model lives in
  `src/vehicle/windscreen.js` (`createWindscreenTracker`,
  `windscreenAssistCap` with its grime term) with unit tests, fed
  each step in `src/main.js` from the surfaces under the wheels and
  the slipstream, rendered as a mottled film in `src/ui.js`, and
  sounded by a spray channel in `src/audio.js`.
- **Wet brakes**: water now soaks the brake discs instead of passing
  through them untouched — wading a lake or a ford, splashing a deep
  puddle or simply running rain spray at speed leaves the pedal
  long, down to 68% of what is asked while fully soaked, until
  feathering the brake at rolling speed heats the water off and
  airflow finishes the drying. The HUD names the state while it
  lasts (`BRAKES WET · FEATHER THE PEDAL TO DRY`, easing to
  `BRAKES DAMP` as they come back), every assist holds a gentler
  pace while the discs drip, rain spray alone only ever dampens
  them, and the handbrake — a separate rear mechanism — never
  dulls. The pure wetting/drying model lives in
  `src/vehicle/wetBrakes.js` (`wetBrakeFactor`, `wettingRate`,
  `brakeDryingRate`, `wetBrakeAssistCap`,
  `createWetBrakeTracker`) with unit tests, fed each step in
  `src/main.js` from the water under the wheels and folded into
  the commanded pedal beside the brake-fade factor.
- **Emergency vehicle approaching from behind**: an ambulance (a rescue
  unit offworld) now circulates astern of the player at 101–122 km/h
  with a red-and-blue light bar strobing and a synthesised siren
  swelling as it closes, so for the first time something on the road
  catches you up instead of only being caught — the HUD names the
  plea and the gap (`AMBULANCE BEHIND · PULL OVER · 84m`), the unit
  swings into the far lane and passes once you give it room (or once
  the lane clears, if you do not), then pulls clear ahead with an
  all-clear chip. The unit swings around slower traffic ahead of it
  too, holds behind a leader while oncoming cars use its passing
  lane, and never slows for a horn, while every assist steers for
  the verge lane and eases its pace on its own until the way is
  made. The pure cruise, passing-lane, encounter, assist-cap and
  strobe logic lives in `src/vehicle/emergency.js`
  (`emergencyCruiseMps`, `emergencyLaneTarget`,
  `computeEmergencyEncounter`, `emergencyAssistCap`,
  `emergencyFlash`) with unit tests, rendered as a flashing van in
  `src/vehicle/traffic.js`, sounded by a wailing siren in
  `src/audio.js`, and fed each step in `src/main.js`.
- **Cyclists sharing the road**: two same-direction traffic slots are
  now cyclists (hover-skimmer riders offworld) pedalling along the
  verge at 14–22 km/h, weaving gently and leaning into the sway with
  legs turning, so a drive gains the slowest, narrowest leader worth
  following a moment and swinging wide to pass with room. Cars behind
  them bunch into a queue at pedalling pace, full Autodrive follows
  and overtakes them exactly as it does a tractor, and their narrow
  width counts in the solid-traffic collision so an honest wide pass
  never clips them, while no slipstream worth the name hides behind a
  bicycle. Honking at a rider no longer makes them flee — legs are
  legs, so their pace never rises — instead they wobble harder and
  shuffle toward the verge, and the HUD names the next rider ahead
  with their pace (`CYCLIST AHEAD · 18 km/h · IN 120m`). The pure pace,
  roster-slot, weave/lean pose, horn limit and ahead lookup live in
  `src/vehicle/cyclists.js` (`isCyclistIndex`, `cyclistCruiseMps`,
  `cyclistPose`, `cyclistHornCruiseMps`, `nearestCyclistAhead`) with
  unit tests, the honk reaction in `src/vehicle/trafficFollow.js`, the
  no-tow rule in `src/vehicle/drafting.js`, and the pedalling riders
  render in `src/vehicle/traffic.js`.
- **Cattle grids**: seeded steel bar pits now cross the full road
  width every couple of kilometres in farm country — parallel bars
  in a framed bed between gate posts, signed by a brown `CATTLE GRID`
  advance board — so the road gains a rhythm only the wheels know
  instead of running uninterrupted for kilometres. Rolling over one
  at pace rattles the car bar by bar (a camera buzz sized by the
  rattle, a thud and speed scrub on entry, a slight grip cut and
  drag), while easing toward the signed pace turns it into a gentle
  tick-over, and the HUD names the crossing ahead (`CATTLE GRID
  AHEAD · IN 210m`) and the pace plus metres of bars still to cross
  while on it (`CATTLE GRID · AIM 29 km/h · OUT 2m`), with every
  assist holding that signed pace on its own. Crawling over is
  quiet, there is no verge to dodge to since the bars span the road,
  grids never cross a tunnel bore, a bridge deck, a village or the
  rails, and random trees, rocks, fences and houses stay off the
  bars. The pure layout, rattle, pace and once-per-grid tracker logic
  lives in `src/world/cattleGrids.js` (`cattleGridLayout`,
  `computeCattleGrid`, `nextCattleGrid`, `cattleGridAssistCap`,
  `createCattleGridTracker`) with unit tests, rendered as steel pits,
  side rails, gate posts and boards in `src/world/cattleGridView.js`,
  kept clear by `src/world/props.js`, and fed each step in
  `src/main.js`.
- **Oncoming-headlight dazzle**: oncoming traffic now blinds the driver
  for the first time instead of sweeping past with its lamps at full
  beam and leaving the view untouched — an oncoming car's beam, weighed
  by scene darkness and by how squarely its lamps line up with your lane
  (stepping into the overtaking lane at night meets them dead-on, the
  far verge only catches spill), blooms a cool white wash on the lamps'
  side of the view that rises within a blink and then lingers as an
  afterimage for a few seconds after the car has passed, while the HUD
  names the three beats (`ONCOMING LIGHTS · MIND THE GLARE` as it closes,
  `DAZZLED · EASE OFF FOR VIEW` at full strength, `DAZZLE LINGERING ·
  VIEW CLEARING` while the spots fade) and every assist holds a gentler
  pace until the view clears. A bike's open eyes take the full beam where
  a coach's tinted cab softens it, clear-midday lamps never register, a
  same-direction car's beam points away and never dazzles, and a tunnel
  bore is no shelter either since its lamps are the glare there. The pure
  exposure and afterimage model lives in `src/vehicle/dazzle.js`
  (`computeDazzle`, `createDazzleTracker`, `dazzleAssistCap`) with unit
  tests, fed each step in `src/main.js` from the traffic snapshot and
  the scene's lamp glow, and rendered by `ui.setDazzle` and
  `ui.setDazzleWash` in `src/ui.js`.
- **Windscreen rain and snow**: the glass the driver actually looks
  through now collects the weather instead of staying spotless in a
  cloudburst — rain beads up over seconds at a standstill (snow
  settles slower and smears), automatic wipers sweep it clear on a
  schedule that hurries from intermittent through low to high as the
  coverage builds, airflow at pace strips droplets away, and a tunnel
  bore shelters the glass while the warm cab dries it. In hood and
  cockpit views a droplet overlay draws the beading glass with the
  swept sector wiped clear and the blade sweeping across it, while in
  exterior views the coupe and coach carry real animated wiper blades
  on their windscreens (the bike has no glass to cover), and a HUD chip
  names the build-up (`RAIN ON THE GLASS · WIPERS SWEEPING`, escalating
  to `GLASS BURIED IN RAIN · EASE OFF FOR VIEW` while the view is
  covered). Every assist holds a gentler pace while the glass stays
  buried, and a vehicle swap arrives on clean glass. The pure coverage
  and wiper-schedule model lives in `src/vehicle/windscreen.js`
  (`createWindscreenTracker`, `windscreenAssistCap`) with unit tests,
  fed each step in `src/main.js` from the scene's precipitation, and
  rendered by `ui.setRainGlass` in `src/ui.js` plus the 3D blades in
  `src/vehicle/modelCar.js`, `src/vehicle/car.js` and
  `src/vehicle/vehicles.js`.
- **Low-sun glare**: driving nose-into a low, bright sun now washes
  the windscreen out for the first time, so a sunrise or sunset bend
  that turns you toward the light blooms a warm wash across the view
  from the sun's side instead of the road staying equally readable
  in every direction — the HUD names it (`SUN GLARE · EASE OFF` at a
  full wash-out, `SUN GLARE AHEAD · MIND THE WASH` while it builds),
  every assist eases its held cruise pace off by up to 20% while the
  glare lasts, and turning away or a bend that swings the nose off
  the sun lets the picture clear within moments. Midday sun rides
  too high to blind anyone, night has no sun to speak of, cloud
  dulls what reaches the windscreen through the scene's own sun
  intensity, and inside a tunnel bore there is no sky to glare
  through. The pure alignment, elevation and brightness decision
  lives in `src/world/sunGlare.js` (`computeSunGlare`,
  `glareAssistCap`, `createSunGlareTracker`) with unit tests, fed
  each step in `src/main.js` from the car's heading and the
  environment's live sun (`getSun()` in `src/world/environment.js`),
  and rendered as a screen-blend bloom overlay plus HUD chip in
  `src/ui.js`.
- **Tyre temperature**: the tyres now keep a warmth tally for the first
  time, so the first bend of a drive no longer asks more of cold rubber
  than cold rubber can give: every vehicle starts on tyres at whatever
  warmth the scene's air holds (mild after a summer midday, wooden on a
  winter night, settled offworld), and while cold the rubber hands back
  only part of the road's grip — down to 86% at stone-cold — until
  rolling flex, steering load and throttle or brake work bring it in,
  fastest on a bike and slowest in the heavy coach, while sitting
  parked at a viewpoint lets the warmth leak back out to the air. A
  `TYRES COLD · EASE IN FOR THE FIRST BENDS` chip names the missing
  grip and `TYRES WARMING · BUILDING GRIP` follows it in, every assist
  holds a gentler pace (up to 15% less) on stone-cold rubber, the curve
  advisory asks for slower first corners, a reset back onto the road
  keeps the same warm tyres, and a vehicle swap arrives on fresh rubber
  at the air's warmth. The pure warmth model lives in
  `src/vehicle/tyreTemp.js` (`ambientTyreTemp`, `tyreGripFactor`,
  `tyreTempLevel`, `tyreWarmingRate`, `tyreAssistCap`,
  `createTyreTempTracker`) with unit tests, is fed the commanded inputs
  each step in `src/main.js`, and folds its grip factor into the
  dynamics surface and the curve advisory there.
- **Brake fade**: the brake discs now keep a heat tally for the first
  time, so the hundredth stop on a long winding descent no longer
  bites like the first — every braking application pours heat in
  proportion to pedal pressure × road speed (harder downhill, where
  the same pedal also holds back gravity, and hardest in a heavy
  coach), while airflow at pace cools the discs back down within
  seconds of easing off. Past the warm band the pedal the driver or
  an assist asks for is scaled down before it reaches the tyres —
  to no less than 62% of what was requested — a synthesised squeal
  sounds under hot pads while braking at rolling speed, and a HUD
  chip warns `BRAKES WARM` while the bite is still whole and
  `BRAKES HOT · FADED — EASE OFF TO COOL` once it has faded, so a
  descent becomes a thing to read and rest the brakes on rather
  than a pedal to ride. Every assist eases its held cruise pace off
  by up to 30% while the discs cool, the handbrake stays at full
  strength throughout (it is a separate rear mechanism), and a
  reset or vehicle swap arrives on fresh cold discs. The pure heat
  model lives in `src/vehicle/brakeFade.js` (`brakeHeatingRate`,
  `brakeFadeFactor`, `brakeFadeAssistCap`,
  `createBrakeFadeTracker`) with unit tests, is fed the commanded
  pedal each step in `src/main.js`, and squeals through the existing
  tyre-screech channel in `src/audio.js`.
- **Slow farm tractors**: two of the same-direction traffic slots are
  now tractors (boxy haulers carrying glowing crystal shards offworld)
  that putter along at 23–34 km/h with a loaded trailer — round hay
  bales in the hills — tall rear wheels, a pulsing amber beacon and
  tail lamps on the very back of the trailer, so a long drive gains
  slow leaders worth following, drafting behind and overtaking
  instead of traffic that always travels at your pace. Cars behind a
  tractor bunch into a queue at its pace through the existing
  traffic-following logic, the trailer's full 7.4 m length counts in
  every gap, slipstream and bump, and full Autodrive pulls out and
  passes one exactly as it passes any slower leader. Honking at a
  tractor no longer makes it flee like a car: it can only lift its
  pace by a kilometre-an-hour or so and instead edges toward the
  verge to give you room. The pure pace, roster-slot and horn limits
  live in `src/vehicle/tractors.js` (`isTractorIndex`,
  `tractorCruiseMps`, `tractorHornCruiseMps`) with unit tests, the
  honk reaction in `src/vehicle/trafficFollow.js`, and the vehicles
  render in `src/vehicle/traffic.js`.
- **Wind-blown drifts**: seeded piles of loose material now bank
  across part of the tarmac every few hundred metres in the right
  scene — snow heaped against the lee verge after a fall, autumn
  leaves banked into the wheel tracks, and mineral dust offworld —
  so the wind leaves places on the road and not only a push on the
  car. Each drift is a low feathered mound signed by an amber
  `DRIFT` board, deepest at its heart and easing off at its ends,
  and sinking into one sheds grip like gravel, scrubs speed like
  soft ground, thumps through the bodywork and boils the pile up
  off the tyres as powder, dust or leaf litter. The HUD names the
  next drift in your band (`SNOWDRIFT AHEAD · IN 210m`) and the pace
  to aim for plus the metres of pile still to cross while in it
  (`SNOWDRIFT · AIM 36 km/h · OUT 14m`), while full Autodrive,
  Autosteer and cruise hold that pace and step their lane clear of
  a narrow pile on their own. Falling snow and winter bank deepest,
  autumn leaf-fall piles next, rain compacts everything down and a
  dry summer road is almost bare, while drifts never lie in a
  tunnel bore, on a bridge deck or through a village and random
  trees, rocks, fences and houses stay out of the piles. The pure
  suitability, kind, layout, bite and avoidance logic lives in
  `src/world/drifts.js` (`driftSuitability`, `driftKind`,
  `driftLayout`, `computeDrift`, `nextDrift`, `driftAvoidance`)
  with unit tests, rendered as banked mounds and boards in
  `src/world/driftView.js`, kept clear by `src/world/props.js`,
  thrown up as spray by `src/vehicle/spray.js`, and fed each step
  in `src/main.js`.
- **Road fords**: seeded streams now cross the road at grade every
  couple of kilometres — a run of open water lying across the full
  width of the tarmac and spilling onto both verges, deepest in a
  channel off to one side, signed by a blue `FORD` board and striped
  depth-gauge posts standing in the shallows at both entry corners,
  so a long drive gains water to wade through instead of only bends
  to get through. The HUD names the crossing ahead (`FORD AHEAD · IN
  210m`), then the pace to aim for, the current's push direction, the
  depth at your wheels and the metres of water still to cross while
  inside it (`FORD → · AIM 29 km/h · 32cm DEEP · OUT 14m`), while the
  steering goes vague as the water sheds up to 42% of grip, water
  drag scrubs speed like soft ground, the current shoves the car
  sideways through the same lateral-force channel as the gusts, and
  a bright rooster tail boils off every tyre. Full Autodrive,
  Autosteer and cruise hold the crossing's pace on their own and
  steer against the current like they steer against the wind. Rain
  swells the streams, spring snowmelt runs high, a dry summer leaves
  a trickle and winter locks them shallow, while offworld channels
  flow steadily; fords never cross a tunnel bore, a bridge deck or a
  village, and random trees, rocks, fences and houses stay out of the
  water. The pure suitability, layout, depth/current and pace logic
  lives in `src/world/fords.js` (`fordSuitability`, `fordLayout`,
  `computeFord`) with unit tests, rendered as a reflective water
  ribbon in `src/world/roadMesh.js` with boards and gauges in
  `src/world/fordView.js`, kept clear by `src/world/props.js`, thrown
  up as spray by `src/vehicle/spray.js`, and fed each step in
  `src/main.js`.
- **Falling-rock zones**: seeded scree faces now shed stone onto one
  verge every couple of kilometres — a yellow `FALLING ROCKS` board,
  a gravel slope rising from the shoulder and a scatter of fallen
  stones at its foot, with one or two more stones still on the face
  that let go and drop to the shoulder as you close in, so a long
  drive gains a hillside to read instead of only bends to get
  through. The HUD names the zone ahead (`FALLING ROCKS AHEAD · IN
  210m`), calls `ROCKFALL · ROCK FALLING` while a stone is coming
  down (with a dull landing thud), and names the pace to aim for
  plus the metres of face still to pass while inside it (`ROCKFALL
  ZONE · AIM 45 km/h · CLEAR 85m`), while full Autodrive, Autosteer
  and cruise hold that pace and step their lane away from the hill
  on their own. Freeze–thaw winter mornings shed hardest, wet
  spring and autumn ground looses stone next, and offworld scree
  never settles; zones keep clear of tunnel bores, bridge decks and
  villages, random trees, rocks, fences and houses stay out of the
  scree, and every settled stone is solid under the existing prop
  collision. The pure suitability, layout, fall-timing and tracker
  logic lives in `src/world/rockfall.js` (`rockfallSuitability`,
  `rockfallLayout`, `computeRockfall`, `rockFallProgress`,
  `createRockfallTracker`) with unit tests, rendered as scree
  slopes, pooled stones and warning boards in
  `src/world/rockfallView.js`, kept clear by `src/world/props.js`,
  and fed each step in `src/main.js`.
- **Loose gravel stretches**: the tarmac now gives out entirely on seeded
  stretches every few kilometres — a few hundred metres where the seal
  crumbles away across the full width of the road (trimmed, never laid,
  where a tunnel bore, a bridge deck or a village keeps its paved
  surface), so a long drive gains a surface to read instead of only
  bends: the steering goes vague as the loose stone sheds up to 38% of
  grip at a deep stretch's heart, rolling resistance scrubs speed like
  soft ground, a tan dust plume boils off the tyres, and the engine
  note turns gritty off the stone. The HUD names the next stretch ahead
  (`GRAVEL AHEAD · IN 210m`) and the pace to aim for plus the metres of
  stone still to cross while on it (`ON GRAVEL · AIM 45 km/h · TARMAC
  85m`), the curve advisory asks for slower corners on the loose, and
  full Autodrive, Autosteer and cruise hold the stretch's pace on their
  own. Falling snow buries the stretches and winter packs them down to
  a gentler looseness, while rain makes mud of the top dressing. The
  pure layout, edge envelope, grip/drag and pace logic lives in
  `src/world/gravel.js` (`gravelSuitability`, `gravelLayout`,
  `computeGravel`) with unit tests, rendered as a photo-textured gravel
  ribbon following the road's curve in `src/world/roadMesh.js`, fed
  each step in `src/main.js`, and thrown up as dust by
  `src/vehicle/spray.js`.
- **Black ice**: cold clear mornings now freeze into glazed patches instead
  of leaving the grippiest driving in the game — seeded wide sheens lie in
  the wheel tracks on clear winter days (strongest at dawn, sparser on
  clear autumn and spring mornings, never under cloud or falling
  precipitation, where slush owns the road), throwing the sky back at you
  as a pale glassy film. A tyre on the glaze sheds up to 55% of its grip at
  any pace — ice does not wait for speed the way aquaplaning does — while
  barely dragging at all, and bridge decks freeze first, so the cut bites
  up to a quarter harder at midspan where there is nothing to shelter
  behind. The HUD names the next patch in your band (`BLACK ICE AHEAD ·
  IN 180m`) and calls `BLACK ICE` while you are on it, the curve advisory
  asks for slower corners on the glaze, and full Autodrive and Autosteer
  step their lane clear of a narrow patch ahead on their own, bracing
  through wide glaze that cannot be stepped around. The pure suitability,
  layout, grip and avoidance logic lives in `src/world/blackIce.js`
  (`blackIceSuitability`, `blackIceLayout`, `computeBlackIce`,
  `nextBlackIce`, `blackIceAvoidance`) with unit tests, rendered as
  reflective glaze decals in `src/world/roadMesh.js` and fed each step in
  `src/main.js`.
- **Roadside villages**: seeded inhabited stretches now settle on the
  road every few kilometres — a named 280–430 m stretch with houses
  lining both verges, street lamps, a bus shelter and a signed
  30 km/h pace, so a long drive gains places that are somewhere
  rather than only somewhere to get through. The HUD names the next
  village and its pace while approaching (`VILLAGE AHEAD · ELDERWICK ·
  30 km/h · IN 210m`), then the pace and metres to the far end while
  inside it, and full Autodrive, Autosteer and cruise hold the signed
  pace through on their own. At each village's zebra crossing, with
  its flashing belisha beacons, two pedestrians wait at the kerb and
  step out to cross as you draw up — the HUD escalates to
  `PEDESTRIANS CROSSING`, the assists settle at the crossing line and
  wait their turn, and a car barrelling in well over the pace simply
  finds them still waiting politely at the kerb. The pure layout,
  house plots, signed pace, stop-line logic and pedestrian tracker
  lives in `src/world/villages.js` (`villageLayout`, `computeVillage`,
  `villageName`, `createVillageTracker`) with unit tests, rendered as
  houses, lamps, a shelter, zebra stripes and crossing pedestrians in
  `src/world/villageView.js`, kept clear of stray random trees, rocks
  and houses by `src/world/props.js`, and fed each step in
  `src/main.js`.
- **Roadside landmarks**: seeded silhouettes now punctuate the horizon
  every couple of kilometres — a ruined tower, a working windmill with
  turning sails, a church spire or standing stones in the hills, and
  glowing obelisks, crystals and great rings offworld, each standing
  65–170 m back from the tarmac and tall enough to read from nearly a
  kilometre out, so a long drive gains sightings to aim for instead of
  only bends to get through. The HUD names the next landmark and its
  distance while approaching (`LANDMARK AHEAD · ELDERWICK TOWER · IN
  640m`), rests its name while you draw abeam, and chimes softly with
  a `LANDMARK PASSED` chip once level, counting each sighting only
  once and never crediting a teleport landing. The pure layout,
  horizon/abeam picture and passed tracker lives in
  `src/world/landmarks.js` (`landmarkLayout`, `computeLandmark`,
  `landmarkName`, `createLandmarkTracker`) with unit tests, rendered
  as pooled towers, turning windmills, spires, stones, crystals and
  rings in `src/world/landmarkView.js`, kept solid under the wheels
  by the shared prop collision, and fed each frame in `src/main.js`.
- **Main-beam headlights**: pressing `H` (or the gamepad's left stick)
  now cycles the lamps through off, dipped and main beam instead of a
  plain on/off toggle, so after dark the player can throw a brighter,
  roughly twice-as-long beam down the road on a narrower cone and read
  bends, verges and figures far ahead instead of guessing past the
  dipped pool. Main beam looks after other drivers by auto-dipping
  while an oncoming car is close ahead or a same-direction leader is
  being followed closely, holding the dip until the road clears so it
  never strobes, and a persistent `MAIN BEAM · AUTO-DIPPED` chip names
  the dip while it lasts. The effective main beam also flares the
  reflector studs harder, tunnel entries still switch dipped lamps on
  automatically, and the chosen setting survives a vehicle swap. The
  pure cycle, profile and auto-dip decision lives in
  `src/vehicle/headlightBeam.js` (`nextBeamMode`, `beamProfile`,
  `createBeamTracker`) with unit tests, and every vehicle model — the
  GLB coupe, the procedural coupe, the bike and the coach — applies the
  beam profile to its own spotlights through `setHeadlights(on, beam)`.
- **Road bridges**: seeded spans now carry the road out over gorges
  every couple of kilometres instead of the road always hugging the
  ground — terrain carves a river gorge under each deck (deepest at
  midspan, shallowing to the abutments) with stone parapets, a coping
  rail, a dark fascia beam, piers dropping to the gorge floor and a
  river threading below, so new stretches of the drive gain height,
  exposure and somewhere to look down. An amber `BRIDGE · SLOW`
  advance board names the approach, the HUD names the bridge and its
  distance while approaching (`BRIDGE AHEAD · KETTLE CREEK · IN 210m`)
  and the signed pace plus metres to solid ground while on deck
  (`ON BRIDGE · 60 km/h · LAND 85m`), full Autodrive, Autosteer and
  cruise hold that signed pace (60/80 km/h) through on their own, and
  crosswind gusts bite up to 2.4× harder at midspan where there is
  nothing to shelter behind. Bridges never share deck with a tunnel
  bore, trees, fences and houses keep clear of the spans exactly as
  they keep clear of the bores, and driving off the deck simply rolls
  you down into the gorge — still zen, still `R` back to the road.
  The pure gorge profile, signed pace, exposure and crossing tracker
  lives in `src/world/bridges.js` (`bridgeLayout`,
  `computeBridge`, `bridgeDepthAt`, `createBridgeTracker`) with unit
  tests, carved into the ground by `src/world/terrain.js`, kept clear
  by `src/world/props.js`, rendered as parapeted decks, piers and
  rivers in `src/world/bridgeView.js`, and fed each step in
  `src/main.js`.
- **Road tunnels**: seeded bores now take the road underground for a
  few hundred metres every couple of kilometres — a ribbed concrete
  tube following the road's curve under a stone portal with a rock
  cap, the tunnel's name board over the arch and an advance
  `TUNNEL · LIGHTS ON` board before it, so a long drive gains places
  where the sky runs out: ceiling lamps strobe past, amber wall
  guides trace the bore, headlights switch themselves on at the
  portal, the whole soundscape muffles into enclosure and the
  daylight falls away (most at noon, least at midnight) before the
  exit arch opens bright at the far end. The HUD names the bore and
  its distance while approaching (`TUNNEL AHEAD · KETTLE RIDGE · IN
  210m`) and the signed pace and metres to daylight while inside
  (`IN TUNNEL · 60 km/h · EXIT 140m`), and full Autodrive, Autosteer
  and cruise hold that signed pace through on their own. The pure
  layout, portal-lip envelope and entry/exit tracker lives in
  `src/world/tunnels.js` (`tunnelLayout`, `computeTunnel`,
  `tunnelName`, `createTunnelTracker`) with unit tests, rendered as
  ribbed tubes, portals and lamps in `src/world/tunnelView.js`,
  sounded by a master-bus muffle in `src/audio.js`, kept clear of
  trees, fences and houses by `src/world/props.js`, and fed each
  step in `src/main.js`.
- **Potholes**: the tarmac now shows its age — seeded crack-rimmed
  craters crater the wheel tracks every hundred metres or so, dark
  jagged mouths you can read from a distance, steer around, or hit.
  Clipping one at speed drops a wheel in with a dull thud, a camera
  jolt and a `POTHOLE · km/h` chip, tugs the car toward the hole,
  scrubs speed in proportion to the impact, and sheds a little grip
  and drag while you are in it, while rolling through slowly is just
  a bump — and full Autodrive and Autosteer step their lane clear of
  the next crater ahead instead of driving straight in, just as they
  give roadworks room. The pure layout, severity and avoidance logic
  lives in `src/world/potholes.js` (`potholeLayout`, `computePothole`,
  `potholeAvoidance`, `createPotholeTracker`) with unit tests,
  rendered as instanced rim-and-crater decals in
  `src/world/roadMesh.js` and fed each step in `src/main.js`, with
  still no damage or failing attached.
- **Railway level crossings**: seeded tracks now cut across the road
  every couple of kilometres, with twin rails on a ballast bed,
  flashing-light signals and crossbucks on both approaches, and
  striped barrier arms over each right-hand lane — and on the
  crossing's own timetable a freight train blows its horn, drops the
  barriers with a ringing bell, and rumbles through before the road
  is handed back, so a long drive gains places where the road itself
  pauses and you wait with it. The HUD names the crossing ahead in
  clear air (`LEVEL CROSSING AHEAD · IN 210m`), turns to
  `LEVEL CROSSING · WAIT` at the line while the arms are down, and
  calls `TRAIN PASSING` while the consist is on the rails; a lowered
  arm is solid, holding you at the stop line (or letting you clear
  the tracks if you were already on them when the barriers fell),
  and full Autodrive and cruise ease to the stop line and wait
  their turn on their own. The pure timetable, stop-pace and
  barrier-resolution logic lives in `src/world/railCrossings.js`
  (`crossingLayout`, `trainStateAt`, `computeRailCrossing`,
  `resolveCrossingBarrier`) with unit tests, rendered as segmented
  track, signals, barriers and trains in
  `src/world/railCrossingView.js`, sounded by a synthesised bell,
  horn and rumble in `src/audio.js`, and fed each frame in
  `src/main.js`.
- **Scenic viewpoints**: seeded gravel pull-outs now open off one
  verge every couple of kilometres so the drive has places worth
  stopping for instead of only places to get through — a brown
  `VIEWPOINT` sign names the stretch ahead (`VIEWPOINT AHEAD ·
  ELDERWICK OVERLOOK · IN 210m`), the pad itself is a stepped run of
  gravel along the road's curve edged with stones, and a bench, a
  picnic table and a coin telescope wait on its outer edge aimed at
  the view. Pull onto the pad on the signed side, roll to a stop and
  sit a moment, and the viewpoint is arrived at once (`VIEWPOINT
  REACHED · ELDERWICK OVERLOOK`): a soft chime, the placename rested
  on screen while you are pulled in, and the birdsong or crickets of
  wherever you stopped suddenly loud in the quiet, with still no
  score, timer or failing attached. The pure layout, pad-band and
  stop-to-arrive logic lives in `src/world/viewpoints.js`
  (`viewpointLayout`, `computeViewpoint`, `createViewpointTracker`)
  with unit tests, rendered as stepped pads, signed boards and pooled
  furniture in `src/world/viewpointView.js` and fed each frame in
  `src/main.js`.
- **Fog banks**: seeded banks of mist now settle on stretches of the
  road instead of fog being one blanket density for the whole scene —
  thickest at sunrise and sunset and under cloud in spring, autumn
  and winter, and essentially absent on a clear summer midday — so a
  long drive gains weather you meet as places: an amber `FOG · SLOW
  DOWN` board on the verge, a wall of pale murk with soft translucent
  slices you drive through while the scene fog thickens smoothly over
  the bank's edges, visibility collapsing to around a hundred metres
  at a bank's heart before the road opens up again on the far side.
  The HUD names the bank ahead and its distance while approaching
  (`FOG AHEAD · IN 210m`) and the visibility plus the pace it allows
  while inside it (`IN FOG · VIS 118m · AIM 47 km/h`), and full
  Autodrive, Autosteer and cruise ease off to that pace on their own
  near and inside the murk. The pure suitability, layout and density
  logic lives in `src/world/fogBanks.js` (`fogSuitability`,
  `fogBankLayout`, `computeFogBank`) with unit tests, rendered as
  pooled mist slices and signed boards in `src/world/fogBankView.js`
  and fed each frame in `src/main.js`.
- **Temporary roadworks**: seeded stretches of road are now signed
  temporary works areas, with an advance `ROADWORKS AHEAD` board naming
  a 30 or 40 km/h limit, a cone taper closing off one shoulder, and
  striped barriers, a parked works van with a pulsing amber beacon and
  hi-vis crew behind them, so a quiet stretch gains a place to ease
  off and give room — the HUD names the limit and its distance while
  approaching and names the site while inside it, the works van is as
  solid as the trees it sits among, and full Autodrive, Autosteer and
  cruise hold the signed limit on their own while the steering assists
  shift their lane away from the closed verge (and decline to overtake
  past the cones). The pure layout and position logic lives in
  `src/world/roadworks.js` (`roadworkLayout`, `computeRoadwork`) with
  unit tests, rendered as pooled cones, barriers and figures in
  `src/world/roadworkView.js` and fed each frame in `src/main.js`.
- **Average-speed checks**: seeded stretches of road are now signed
  average-speed checks (50 or 60 km/h) with roadside camera pairs at the
  start and finish boards, so a long straight gains a measured goal —
  the HUD names the limit while approaching (`SPEED CHECK AHEAD · 50
  km/h · IN 210m`), shows the running average only once it drifts over
  the limit while inside, and reports the measured pace at the finish
  camera (`SPEED CHECK CLEAR · AVG 47 km/h`), with easing off early
  genuinely repairing the average since the whole stretch is judged
  rather than any momentary peak. Full Autodrive and cruise hold the
  signed limit through a check on their own, teleports and resets
  re-arm the timing instead of firing stale results, and there are
  still no fines or failing — just a pace to settle into. The pure
  layout and timing logic lives in `src/world/speedZones.js`
  (`speedZoneLayout`, `createSpeedZoneTracker`) with unit tests,
  rendered as signed boards and pooled camera units in
  `src/world/speedZoneView.js` and fed each frame in `src/main.js`.
- **Roadside wildlife**: seeded herds now graze beside the road — deer in
  the hills and taller pale grazers offworld, thinner on the ground in
  winter — and they mind the traffic, lifting their heads as you close in
  and scattering clear of the verge (running ahead of you along the road
  when you come up behind them) well before you arrive, so a held horn
  bolts them from a long way off and no animal is ever hit. A HUD chip
  warns `WILDLIFE AHEAD · Nm` while a herd grazes inside your watch
  horizon and escalates to `DEER CROSSING`/`GRAZERS CROSSING` once they
  scatter. The pure herd/flee decision lives in `src/world/wildlife.js`
  (`wildlifeLayout`, `createWildlifeTracker`) with unit tests, rendered as
  pooled galloping low-poly animals in `src/world/wildlifeView.js` and
  fed each frame in `src/main.js`.
- **Curve-speed advisory**: the road ahead is now scanned at your current
  pace, and when the tightest bend inside your braking horizon wants a
  slower speed than you are carrying, a HUD chip names it with its
  direction and the recommended pace (`BEND AHEAD → · 55 km/h · IN
  170m`, escalating to `SHARP BEND → · 55 km/h` once comfortable braking
  must start now), so fast bends in the dark or the murk arrive as a
  warning instead of a surprise. The recommended pace comes from a
  comfortable lateral-acceleration target scaled by the grip actually
  available (wet, snowy and puddled roads ask for slower corners, as does
  a tall coach; a leaning bike is trusted further) and by the slope into
  the bend (downhill bends lengthen the braking distance), while the chip
  stays silent on straights, at gentle speeds, under the recommended pace
  and off-road, and is excused while Autodrive or Autosteer is steering
  since those assists already brake for the bend. The pure decision lives
  in `src/world/curveAdvisory.js` (`computeCurveAdvisory`) with unit
  tests, fed each frame in `src/main.js` and shown through
  `ui.setCurve`.
- **Natural soundscape**: the world outside the car is now audible —
  a dawn chorus at sunrise thinning to sparse daytime birdsong and
  near-silence in winter, crickets after dark, rain pattering on the
  roof in wet weather, and soft mineral chimes carried on the wind
  offworld where nothing sings, with every voice fading as speed
  raises the wind and road noise so slowing down is rewarded with
  the place you have stopped in. The pure scene decision lives in
  `src/world/ambience.js` (`computeAmbience`) with unit tests, fed
  each frame in `src/main.js` and rendered as synthesised cricket
  and rain beds plus sparsely scheduled bird phrases and chimes in
  `src/audio.js`, with no audio files added.
- **Journey milestones**: the drive now keeps a gentle tally of how far
  it has come — every kilometre driven chimes softly and shows a brief
  `N KM DRIVEN` HUD chip, and every fifth kilometre names the seeded
  place just reached (`ELDERWICK · 5 KM`, with its own harder-sounding
  offworld names) so a long haul finally feels like arriving somewhere,
  while the tally re-arms cleanly after resets and new drives instead of
  bursting stale chimes. The pure milestone and place-name logic lives
  in `src/world/journey.js` (`createJourneyTracker`, `placeNameFor`,
  `journeyPlaceAt`) with unit tests, fed by the odometer in `src/main.js`
  and sounded by a synthesised two-note bell (`chime`) in `src/audio.js`.
- **Standing water**: rain and snow now grow visible patches on the road
  instead of wetting it uniformly — dark reflective puddles pool in the
  wheel tracks in spring and autumn rain, pale slush patches do the same
  in falling snow, and each seeded patch (the same water in the picture
  and in the physics, laid out by `src/world/puddles.js`
  `puddleLayout`/`computePuddle` with unit tests) sheds grip and adds
  drag as you cross it, with aquaplaning that bites harder the faster
  you hit deep water, a `PUDDLE · AQUAPLANING`/`SLUSH PATCH` HUD chip, a
  bright splash hiss in the tyres and a rooster tail off the wheels —
  so a wet road finally has places to aim for or steer around.
- **Crosswind gusts**: cloudy weather now physically pushes the car sideways
  instead of only darkening the sky — a gust field seeded by the drive
  blows in cells along the road (stronger in winter, autumn and offworld,
  barely a breeze on clear days), shoving a tall bike hardest, a slab-sided
  coach next and a low coupe least, so at cruising speed the car drifts a
  lane-width unless you steer against it, with buffeting wind noise, a
  light camera shake and a `GUST → · km/h` HUD chip naming the push. The
  pure gust decision lives in `src/vehicle/windGust.js`
  (`computeWindGust`) with unit tests, applied as a real lateral force
  plus small yaw moment through the tyre model in `dynamics.js`
  (`surface.crosswind`), so Autodrive steers into it like a driver would.
- **Traffic light beams**: traffic cars now throw visible headlight beams
  after dark instead of just glowing lamp boxes — an oncoming car's beam
  and lamps carry for hundreds of metres so you can read its lane and
  closing speed long before it reaches you, a same-direction car ahead
  shows only shorter, dimmer spill from behind, and in clear daylight the
  lamps settle back to quiet fittings instead of blazing at noon. The pure
  scene-glow and distance-fade decision lives in
  `src/vehicle/trafficLights.js` (`trafficGlow`, `beamOpacity`,
  `lampGlow`) with unit tests, rendered as cheap additive cones in
  `src/vehicle/traffic.js` so night traffic gains real presence without
  adding nine more shadow-casting lights to the scene.
- **Reflector studs**: rows of reflective road studs now trace both edge
  lines (red on the left, white on the right) with sparser amber studs
  down the centre, so the road's corridor stays readable for hundreds of
  metres at night, at sunset and under cloudy murk — and flares up in
  your own headlights — instead of having to guess each bend from the
  headlight pool alone, while in clear daylight they sit quietly as pale
  fittings in the asphalt. The pure layout and glow decision lives in
  `src/world/reflectors.js` (`reflectorLayout`, `reflectorGlow`) with
  unit tests, on a fixed global grid so the studs never swim when the
  visible road rebuilds, and the instanced rows render in
  `src/world/roadMesh.js`.
- **Shoulder rumble**: drifting wide now drops the outer tyres onto a
  milled red rumble strip painted just outside the edge lines, so the
  car buzzes through its tyres with a synthesised low rumble, a light
  camera shake and a touch of extra drag and lost grip while exactly
  one side rides the gravel shoulder — the warning arrives before the
  car is fully off-road, and the buzz fades away again once the whole
  car has left the strip. The pure decision lives in
  `src/vehicle/rumble.js` (`computeRumble`) with unit tests, scaled by
  speed and by how far the tyre has crossed the line, meeting the wide
  coach before the narrow bike just as their tyres do.
- **Solid roadside props**: trees, boulders and houses are no longer
  ghostly — driving off-road into a trunk, a rock or a house wall now
  eases the car out to just touching and bleeds speed in proportion to
  how hard it was hit (a dead-centre trunk stops you, a glancing brush
  along a boulder only scrubs a little, and reversing into a rock bleeds
  reverse speed too), with the same synthesised thud, camera jolt and a
  HUD chip naming the prop (`TREE · 42 km/h`), while a motorbike still
  threads gaps a coupe would catch. Pure resolution logic lives in
  `src/vehicle/propCollision.js` (`resolvePropCollision`) with unit
  tests, fed by a `getObstacles()` snapshot in `src/world/props.js`;
  fences deliberately stay pass-through so the roadside fences never
  wall you onto the tarmac, and the drive stays zen throughout — no
  spin-outs, no failing, and `R` still puts the car back on the road.
- **Wheel spray**: the tyres now visibly throw up whatever surface they
  are on — tan dust when driving off-road, a bright rooster tail when
  ploughing through a lake, fine mist off the rear wheels on a wet road
  in the rain, kicked-up slush in winter, and burnout or slide smoke on
  dry tarmac when the driven wheels spin or the car slides — with the
  plume growing with speed and harder still under wheelspin, so the
  surface you are driving on is finally something you can see as well
  as hear and feel. The decision is pure and unit-tested in
  `src/vehicle/spray.js` (`computeSpray`), the pooled particles render
  in `src/vehicle/wheelSpray.js`, and clean dry-road cruising stays
  plume-free.
- **Solid traffic**: traffic cars are no longer ghostly — running into
  one now resolves gently in road space instead of passing straight
  through it, easing the player out to just touching and capping the
  speed at the leader's pace for a rear-end bump, bleeding it hard for
  a head-on meeting, or shoving sideways out of a side scrape, with a
  synthesised thud, a camera jolt scaled by the impact and a brief
  `BUMP · km/h` HUD chip, while normal lane-keeping, following gaps and
  clean overtakes never trigger it. Pure resolution logic lives in
  `src/vehicle/collision.js` (`resolveTrafficCollision`) with unit
  tests, the thud is enveloped on its own lowpassed channel in
  `src/audio.js`, and a motorbike still fits through gaps a coupe would
  scrape. The drive stays zen throughout: no spin-outs, no failing, and
  `R` still puts the car back on the road.
- **Horn**: holding `N` (gamepad Back, or the touch Horn button) now sounds
  a synthesised two-tone horn — shown by a `HORN` HUD chip — and the
  traffic ahead actually reacts to it: the nearest same-direction car in
  your lane pulls away above its cruising speed for a few seconds so the
  road ahead clears, while the nearest oncoming car hugs the edge of the
  road, and both settle back to normal once the honking stops. The
  reaction logic is pure and unit-tested in `src/vehicle/trafficFollow.js`
  (`applyHornReaction`, `effectiveCruiseMps`, `hornEdgeOffsetM`), the
  dual-tone sound is enveloped on its own channel in `src/audio.js`, and
  a honked-at follower still keeps its gap behind the car ahead of it.
- **Autodrive overtaking**: full Autodrive now pulls out into the left lane
  to pass a slower same-direction leader instead of following it forever,
  accelerating back to cruising speed alongside and tucking back into the
  right lane once the leader is clear behind — shown by a new `OVERTAKING`
  HUD chip — while refusing to pull out when an oncoming car is within the
  clear window ahead, another car is already using the overtaking lane, the
  bend ahead is too sharp to pass on, or the leader is barely slower than
  the set cruising speed, and never aborting a pass it has committed to
  alongside. Pure logic lives in `src/vehicle/autodrive.js`
  (`opts.allowOvertake`, `overtaking` result) with unit tests, and only
  full Autodrive passes: Autosteer and cruise keep following in lane.
- **Passing rush**: drawing abeam a traffic car now triggers a
  synthesised whoosh scaled by closing speed and lateral closeness —
  a short, sharp blast for a fast oncoming flyby and a swelling rush
  for a slow overtake — together with a brief `OVERTAKE`/`ONCOMING ·
  km/h` HUD chip naming the relative speed, so slipping past traffic
  at speed finally feels like the air splitting around the car. Pure
  detection lives in `src/vehicle/passing.js` (fires once per abeam
  crossing, ignores respawn teleports and reverse crossings) with
  unit tests, and the burst is enveloped on a dedicated noise channel
  in `src/audio.js`.
- **Patient traffic**: traffic cars now follow the vehicle ahead of them in
  their own lane at a speed-dependent gap — easing off as they close in,
  matching a slower leader's speed (with brake lights flaring while they
  brake), and pulling back up to their cruising speed once the road ahead
  clears — instead of driving straight through each other at a constant
  speed, and recycled cars now respawn clear of same-lane traffic so the
  road ahead stays believable to draft behind and follow.
- **Traffic-aware Autodrive**: Autodrive and cruise now keep to the
  right-hand lane (where same-direction traffic drives, so oncoming cars
  pass a full lane away instead of straddling the centreline) and follow
  a car ahead at a comfortable, speed-dependent gap — easing off as you
  close, matching its speed while tucked in behind it, and resuming your
  set speed once the road clears — with a `FOLLOWING · nm` HUD chip. Pure
  logic in `src/vehicle/autodrive.js` (`opts.traffic`, `following`/
  `followSpeed`/`followGapM` result) with unit tests.
- **Slipstream drafting**: tuck in behind a same-direction traffic car
  (close, lined up, at speed) to shed up to 48% of aerodynamic drag —
  the tow builds and fades smoothly with gap and lane offset, drops the
  wind noise, and shows as a `SLIPSTREAM −x% DRAG` HUD chip. Pure
  `src/vehicle/drafting.js` with unit tests; traffic now exposes its
  lane/length snapshot for the computation.

## 1.0.1 — 2026-12-16

- **Driving settings tab**: steering feel, pedals/power, chassis & tyre
  grip, brake force/bias, handbrake, aero/drag, ABS & traction-control
  toggles, camera feel — with Balanced/Arcade/Realistic/Drift presets,
  reset, live application and `localStorage` persistence.
- **Per-wheel physics**: independent wheel loads (longitudinal/lateral
  transfer, suspension ground input), slip-ratio/angle Pacejka tyres with
  relaxation lag, Ackermann steering, per-wheel drive/brake torques,
  ABS/TC, and per-wheel visual spin/steer/ground-following.
- **Photoreal trees**: downloaded Poly Haven CC0 GLBs (fir, pine,
  broadleaf; simplified + meshopt/WebP) instanced near the road by
  quality tier, with cone trees as distance/off-world fallback.
- **UI polish**: refined glass panels, grouped settings sections,
  custom sliders and switches, gradient title, scrollable tab bar.
- Release hygiene: version aligned to 1.0.1, asset licences recorded.

## 1.0.0

- Initial endless seeded zen-driving release.
