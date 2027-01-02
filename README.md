# Blazeroads

An endless, seeded zen-driving game for the browser — an original implementation
inspired by [slowroads.io](https://slowroads.io). No finish line, no timer, no
failing: just a procedurally generated road unrolling through hills (or an alien
landscape) for as long as you care to drive.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173 — or:
npm run preview    # serve the production build
npm run build      # production build into dist/
```

## Drive

| Input | Action |
|---|---|
| `W A S D` / arrows | Accelerate, steer, brake/reverse |
| `Shift` | Boost |
| `Space` | Handbrake (hold to slide) |
| `R` | Reset back onto the road |
| `C` | Camera: chase → hood → cockpit → cinematic |
| Drag mouse / wheel | Free-look / zoom (chase cam) |
| `F` / `G` | Autodrive on-off / cycle assist (Autodrive · Autosteer · Autospeed) |
| `J` + `I`/`K` | Cruise control + speed |
| `L` + `Z`/`X` | Manual gearbox on/off + shift down/up (gamepad D-pad ↑↓, touch Gear ±) |
| `H` | Headlights |
| `N` (hold) | Horn — traffic ahead reacts |
| `Q` / `E` | Previous / next scene (season × time × weather) |
| `T` / `U` / `P` / `M` | Cinematic cam / hide UI / pause / mute |

Touch (phones/tablets): throttle + steering sliders and Boost/Handbrake/Horn buttons.
Gamepad: left stick steers, RT/LT accelerate/brake, LB boost, B handbrake,
X reset, Y camera, Back horn, RB cruise+, Start pause.

## The drive so far

- **Fireflies** — seeded swarms (glow motes offworld) of dozens
  of drifting, blinking fireflies now hang low over both verges
  on warm dark nights: the HUD names the next swarm ahead and
  the metres still to drift through while inside it, entering
  chimes once per swarm, and clear summer nights light the
  verge best while midday, winter, cloud and falling
  precipitation draw almost nothing. Pure logic
  (`fireflySuitability`, `fireflyLayout`, `fireflyPose`,
  `fireflyBlink`, `computeFireflies`) in
  `src/world/fireflies.js` with unit tests, rendered as a
  pooled additive point cloud in `src/world/fireflyView.js`.
- **Aurora displays** — seeded curtains of night light (veil
  lights offworld) now hang over one verge for 500–900 m
  stretches: two or three rippling drapes, green-fringed below
  and violet-crowned above, swelling on the approach from over
  a kilometre out. The HUD names the next display ahead and
  the metres still to clear while inside it, and entering a
  stretch chimes once per display. Clear winter nights light
  best; cloud, rain and snow draw nothing. Pure logic
  (`auroraSuitability`, `auroraLayout`, `auroraStrength`,
  `computeAurora`, `auroraCurtainWave`) in `src/world/aurora.js`
  with unit tests, rendered in `src/world/auroraView.js`.
- **Roadside waystones** — seeded glowing cairns (crystal shards
  offworld) now stand just off the verge every kilometre or so,
  ringed by a halo marking touching distance: the HUD names the
  next stone with its side and distance, steers you in as you
  close, and rolling up to it finds it once (`WAYSTONE FOUND`),
  dimming it behind you — the one reason to leave the tarmac on
  purpose. Passing on the road alone finds nothing. Pure logic
  (`waystoneLayout`, `computeWaystone`, `waystoneSideLabel`,
  `createWaystoneTracker`) in `src/world/waystones.js` with unit
  tests, rendered in `src/world/waystoneView.js`.
- **Rainbows** — seeded sun-shower bows (spectral prism fans
  offworld, sometimes doubled) now stand across the road in
  falling rain, footed on both verges and bold from 900 m out:
  the HUD names the next bow and its distance to the plane, the
  arc lets go as you reach it, and driving through chimes once
  per bow. Dawn and dusk showers bow brightest; snow, dry air
  and hills nights never bow. Pure logic (`rainbowSuitability`,
  `rainbowLayout`, `computeRainbow`, `rainbowOpacity`) in
  `src/world/rainbows.js` with unit tests, rendered in
  `src/world/rainbowView.js`.
- **Toll plazas** — seeded booths (transit gates offworld) now
  punctuate the road every few kilometres: a gantry sign overhead,
  a stop line at the booth window and a striped barrier arm across
  the full width of the tarmac. Ease to a stop at the line, sit
  while the toll is taken (the HUD reports the paying progress),
  and roll through as the arm rises — red lamp down, amber moving,
  green open — settling back down behind you, with a soft chime
  when the toll is taken. The arm is solid, every assist pays on
  its own, and driving away mid-payment simply abandons it. Pure
  logic (`tollLayout`, `createTollTracker`, `resolveTollBarrier`,
  `tollLabel`) in `src/world/tolls.js` with unit tests, rendered in
  `src/world/tollView.js`.
- **Hot-air balloons** — striped envelopes (glowing sky lanterns
  offworld) now drift over the road in clear flying weather, burner
  flickering, wandering and bobbing about a seeded ground point a
  few hundred metres to one side: the HUD names the next one ahead
  and chimes as you pass underneath (`HOT-AIR BALLOON OVERHEAD`),
  once per balloon — sky company with nothing to fail. Pure logic
  (`balloonSuitability`, `balloonLayout`, `balloonPosition`,
  `computeBalloon`, `createBalloonTracker`) in
  `src/world/balloons.js` with unit tests, rendered in
  `src/world/balloonView.js`.
- **Broken-down cars** — a seeded stranded car pulls onto the
  right verge every couple of kilometres with its bonnet up,
  hazards blinking, a warning triangle out behind it and a
  hi-vis driver waiting (a flat tyre, dead battery, overheated
  engine or empty tank; drained cells offworld): ease to the
  pace the HUD names past the triangle, or pull over and stop
  beside it in your own lane to help — wave, chime, bonnet down,
  hazards dark — while every assist makes the stop on its own
  and driving past costs nothing. Pure logic
  (`breakdownLayout`, `createBreakdownTracker`,
  `breakdownCauseLabel`) in `src/world/breakdowns.js` with unit
  tests, rendered in `src/world/breakdownView.js`.
- **Fallen trees** — seeded storm-felled trees lie across one lane
  every couple of kilometres in wet, windy weather (fallen trunks
  offworld): a splintered stump, the trunk sprawled branch-first
  across the tarmac, and an amber advance board. Swing wide past
  the tip (the assists do it on their own at the pace the HUD
  names), squeeze past the root verge, or clip the bark for a thud,
  a shove and a scrub of speed — the trunk is solid. Clear summer
  middays fell no timber. Pure logic (`fallenTreeSuitability`,
  `fallenTreeLayout`, `computeFallenTree`, `fallenTreeAvoidance`,
  `createFallenTreeTracker`) in `src/world/fallenTrees.js` with
  unit tests, rendered in `src/world/fallenTreeView.js`.
- **Dust devils** — seeded whirlwinds now spin up on verges in clear,
  hot weather (pale dust spirals offworld): an amber `DUST DEVIL`
  board, then a translucent funnel of orbiting dust wanders out
  across the tarmac as you draw up, and its skirt shoves the car
  sideways (a bike hardest, a coach gentlest) while dust spatters
  the glass. The HUD names the next funnel ahead and the pace to aim
  for while it crosses, the assists hold that pace on their own, and
  wet or cloudy scenes spin nothing. Pure logic
  (`dustDevilSuitability`, `dustDevilLayout`, `createDustDevilTracker`)
  in `src/world/dustDevils.js` with unit tests, rendered as spinning
  funnels with orbiting debris in `src/world/dustDevilView.js`.
- **Localized hailstorms** — seeded convective cells now park
  themselves on stretches of road in cloudy shoulder-season
  afternoons (crystal hail offworld): an amber `HAIL` board, then
  stones rattling off the bodywork and bouncing white off tarmac
  strewn with settled ice that sheds grip like ball bearings,
  before the cell thins and the road opens dry again. The HUD names
  the next cell ahead, the stone size and pace inside it, every
  assist eases off to that pace on its own, and the rain bed swells
  into the stones' patter while you push through. Pure logic
  (`hailSuitability`, `hailLayout`, `computeHail`) in
  `src/world/hailstorms.js` with unit tests, rendered as settled
  stones, boards and a falling-stone cloud in
  `src/world/hailView.js`.
- **Horse and rider** — a ridden horse (a tall strider beast
  offworld) walks the driving lane at 8.6–13.0 km/h in a four-beat
  gait — swinging legs, bobbing body, swishing tail — in a helmeted
  hi-vis rider: catch up gently, follow the walk (traffic queues
  behind it), and pass wide, since no slipstream hides behind a
  horse; honk and it trots a few seconds toward the verge, head
  high, before settling back to the walk. Pure logic
  (`horseCruiseMps`, `horseHornCruiseMps`, `horseGait`,
  `nearestHorseAhead`) in `src/vehicle/horses.js` with unit tests.
- **Village speed humps** — two striped ridges straddle every
  village's zebra crossing, lifting the car as it climbs (a bike
  faithfully, a coach flatter) and thumping harder the faster they
  are taken: ease to the 15–20 km/h pace the HUD names
  (`SPEED HUMP · AIM 18 km/h`) and it is a gentle nod, while the
  assists hold that pace on their own and traffic rides the same
  profile through the village. Pure logic (`speedHumpLayout`,
  `computeSpeedHump`, `createSpeedHumpTracker`) in
  `src/world/speedHumps.js` with unit tests.
- **Hitchhikers** — a seeded traveller waits on the right verge every
  couple of kilometres, bound for the next village, viewpoint or
  landmark: stop beside the thumb in your own lane to pick them up,
  carry them the named kilometres (the HUD tracks the ride), and stop
  at their place to let them out. Every assist makes both stops on its
  own; a motorbike carries nobody. Pure logic (`hitchhikerLayout`,
  `createHitchhikerTracker`) in `src/world/hitchhikers.js` with unit
  tests.
- **Manual gearbox** — press `L` to take the gearbox yourself: the
  gear in hand is held (first gear for a crawl included) until you
  shift it with `Z`/`X`, gamepad D-pad, or the touch Gear buttons,
  with an `M`-prefixed gear readout and a held-gear HUD chip. A
  downshift that would buzz the engine past its redline is denied
  rather than punished, and any driving assist keeps the box
  automatic underneath, resuming your held gear when switched off.
  Pure logic (`createManualGearboxTracker`, `rpmInGear`) in
  `src/vehicle/manualGearbox.js` with unit tests.
- **Endless seeded world** — road, terrain, fences, trees, rocks, houses and
  traffic all generate ahead of you from one seed. The seed code (e.g.
  `H2-0d83261b`) and settings live in the URL hash, so a link reproduces a drive.
- **World tab** — Hills or Off-World; road styles Straight / Casual / Normal /
  Winding, each with its own curvature, slope and width character.
- **Style tab** — 4 seasons × 4 times of day × clear/cloudy weather (cloudy
  winter brings snowfall and slippery roads; spring/autumn bring rain). Style
  changes apply instantly, mid-drive.
- **Vehicle tab** — coupe, motorcycle (leans into corners) or coach, with
  AWD/FWD/RWD handling flavours. Traffic cars share the road both ways.
- **Assists** — Autodrive steers and brakes for corners and now keeps to the
  right-hand lane where same-direction traffic drives; Autosteer keeps you
  in lane while you work the pedals; cruise holds a speed. Autodrive and
  cruise follow a same-direction car ahead at a comfortable gap (HUD chip
  shows it) instead of driving through it, then resume your speed once the
  road ahead clears. When the car ahead is slower than your cruising speed
  and the oncoming lane is clear, full Autodrive now pulls out, overtakes,
  and tucks back into the right lane ahead of it once clear (HUD chip shows it) —
  it stays in lane and follows instead on bends, in traffic, or when an
  oncoming car is coming.
- **Slipstream** — tuck in behind same-direction traffic, lined up and at
  speed, to shed up to 48% of your aerodynamic drag (HUD chip + quieter
  wind). Ease out and the tow fades, ready for the overtake.
- **Passing rush** — overtaking a car or meeting one coming the other
  way triggers a whoosh sized by closing speed and how close you pass,
  plus a brief `OVERTAKE`/`ONCOMING` chip, so flybys at speed are felt
  as well as seen.
- **Patient traffic** — traffic cars follow the car ahead in their own
  lane at a sensible gap (brake lights flare as they slow), forming
  natural platoons to draft behind instead of driving through each
  other at a fixed speed.
- **Slow farm tractors** — two same-direction slots are now tractors
  with loaded trailers (hay bales in the hills; glowing crystal shards
  on offworld haulers) puttering along at 23–34 km/h behind a pulsing
  amber beacon, so traffic bunches into queues behind a slow leader
  worth following or overtaking. Honk at one and it edges toward the
  verge instead of speeding away. Pure logic (`isTractorIndex`,
  `tractorCruiseMps`) in `src/vehicle/tractors.js` with unit tests.
- **A bus that stops** — one same-direction slot is now a bus
  (shuttle offworld) working a timetable: it brakes into its next
  glass shelter every 850 m (never in a tunnel, on a bridge or in a
  village), dwells a few seconds with door open and hazards flashing,
  then pulls away — and the queue behind it, player included, bunches
  up and passes wide. The HUD names it rolling, stopping and dwelling
  (`BUS AT STOP · GIVE ROOM`); honking at a dwelling bus changes
  nothing. Pure logic (`busStopLayout`, `busSpeedCapMps`,
  `stepBusSchedule`, `nearestBusAhead`) in `src/vehicle/buses.js`
  with unit tests.
- **Emergency vehicle astern** — an ambulance (rescue unit offworld)
  circulates behind you at 101–122 km/h, light bar strobing and siren
  swelling as it closes: pull over toward the verge (`AMBULANCE
  BEHIND · PULL OVER · 84m`) and it swings past in the far lane, or
  let every assist make way for it on its own. It passes slower
  traffic the same way, holds behind a leader while oncoming cars
  block its lane, and ignores the horn completely. Pure logic
  (`emergencyCruiseMps`, `emergencyLaneTarget`,
  `computeEmergencyEncounter`, `emergencyAssistCap`) in
  `src/vehicle/emergency.js` with unit tests.
- **Cyclists sharing the road** — two same-direction slots are now
  cyclists (hover-skimmer riders offworld) pedalling along the verge
  at 14–22 km/h, weaving and leaning as their legs turn: the slowest,
  narrowest leader on the road, queued behind by traffic and followed
  or passed wide by Autodrive, with their narrow width honoured by
  the collision so a roomy pass never clips them. Honk at one and it
  wobbles to the verge instead of speeding away, and the HUD names
  the next rider ahead (`CYCLIST AHEAD · IN 120m`). Pure logic
  (`isCyclistIndex`, `cyclistCruiseMps`, `cyclistPose`,
  `nearestCyclistAhead`) in `src/vehicle/cyclists.js` with unit tests.
- **Solid traffic** — traffic cars are finally as solid as they look:
  clip one and the car eases out to just touching instead of ghosting
  through — matched to the leader's pace in a rear-end bump, slowed
  hard in a head-on meeting, shoved sideways in a side scrape — with a
  dull thud, a camera jolt and a `BUMP` chip. Still no crashes or
  failing, just a road that pushes back.
- **Horn** — hold `N` for a synthesised two-tone horn and watch the road
  react: the car ahead in your lane pulls away so you can pass, and
  oncoming cars hug the edge as they go by.
- **Solid roadside props** — trees, boulders and houses are solid too:
  run into one off-road and the car eases out to just touching, bleeding
  speed by how squarely you hit it (a trunk dead-centre stops you, a
  glancing rock only scrubs) with a thud, a jolt and a `TREE`/`ROCK`/
  `HOUSE` chip. Fences stay pass-through, so cutting across a field
  through a fence gap is still yours to do.
- **Oncoming-headlight dazzle** — meeting a car at night now leaves spots:
  its beam blooms a cool wash on the lamps' side of the view, strongest
  when you are lined up with its lane, and the afterimage lingers for a
  few seconds after it sweeps past (`DAZZLED` chip; assists ease their
  pace until it clears). Pure logic (`computeDazzle`,
  `createDazzleTracker`, `dazzleAssistCap`) in `src/vehicle/dazzle.js`
  with unit tests.
- **Traffic light beams** — after dark every traffic car finally throws a
  visible beam down the road: oncoming beams carry for hundreds of metres
  (their lamps announce them round a bend before the cone arrives), a car
  ahead shows only shorter, dimmer spill from behind, and at clear midday
  the lamps settle back to plain daylight fittings. The pure glow/fade
  decision (`trafficGlow`, `beamOpacity`, `lampGlow`) lives in
  `src/vehicle/trafficLights.js` with unit tests, rendered as cheap
  additive cones in `src/vehicle/traffic.js` — no extra real lights.
- **Reflector studs** — red (left), white (right) and amber (centre)
  road studs trace the corridor after dark, at sunset and in murk, so
  bends stay readable far beyond the headlight pool; by day they are
  just pale fittings in the asphalt.
- **Shoulder rumble** — drift wide and the outer tyres drop onto the
  milled red strip just outside the edge line: a low buzz through the
  tyres, a light camera shake and a touch of extra drag tell you you've
  left the tarmac before you're fully off-road, and it fades out again
  once the whole car is on the gravel.
- **Crosswind gusts** — under cloudy skies the wind finally pushes back:
  gust cells seeded along the road shove the car sideways (a bike most,
  a coupe least), louder in winter and offworld, quieter on clear days,
  with buffeting wind noise, a light shake and a `GUST` chip naming the
  push — steer into it, or let Autodrive do the holding.
- **Curve-speed advisory** — when you're carrying more speed than the
  tightest bend inside your braking horizon recommends, a chip names the
  bend, its direction and the pace to aim for (`SHARP BEND → · 55 km/h`),
  slower still on wet, snowy or puddled roads and coming earlier into
  downhill bends; silent on straights, at gentle speeds and while
  Autodrive/Autosteer handles the corners. The pure decision
  (`computeCurveAdvisory`) lives in `src/world/curveAdvisory.js` with
  unit tests.
- **Natural soundscape** — the world outside the car is audible: a
  dawn chorus at sunrise, sparse birdsong by day thinning to winter
  quiet, crickets after dark, rain pattering on the roof, and soft
  mineral chimes offworld, all fading as speed raises the wind noise
  so slowing down rewards you with the place you stopped in. The
  pure decision (`computeAmbience`) lives in `src/world/ambience.js`
  with unit tests and is synthesised live in `src/audio.js`.
- **Journey milestones** — every kilometre driven chimes softly with a
  brief `N KM DRIVEN` chip, and every fifth kilometre names the seeded
  place you have reached (`ELDERWICK · 5 KM`; offworld stretches get
  their own names), so long drives feel like arriving somewhere instead
  of only watching the odometer tick.
- **Standing water** — rain pools as dark reflective puddles in the
  wheel tracks and snow grows pale slush patches, each seeded with the
  drive: cross one and it sheds grip and drags (aquaplaning that bites
  harder with speed), splashes off the tyres, and shows a
  `PUDDLE · AQUAPLANING` chip, so wet roads have geography to aim for.
- **Farm-gate mud** — seeded slicks of wet earth are dragged down
  one lane where tractors turn out of field gates (wet seasons
  worst, rain churning more up, snow locking the gates): sink in
  for vague steering, soft-ground drag, brown spray off the tyres
  and grime on the glass, while the HUD names the next slick and
  the pace to aim for and the assists hold that pace and step
  clear when they can. Pure logic (`mudSuitability`, `mudLayout`,
  `computeMud`, `mudAvoidance`) in `src/world/mud.js` with unit tests.
- **Sheep crossings** — seeded flocks gather on one verge behind a
  red `SHEEP CROSSING` board every couple of kilometres and, as you
  draw up, amble across the tarmac in a loose file (pale violet
  flockbeasts offworld): ease off while the HUD calls
  `SHEEP CROSSING · GIVE ROOM`, let the file clear (a horn hurries
  it, a fast close approach startles the nearest sheep clear ahead
  of you), and roll on — the assists hold the pace and wait at the
  line on their own. Pure logic (`sheepCrossingLayout`,
  `createSheepTracker`) in `src/world/sheepCrossings.js` with unit
  tests.
- **Roadside wildlife** — herds of deer (tall pale grazers offworld) graze
  the verge, heads up as you approach, then scatter clear of the road
  before you arrive; honk at them and they bolt early. A `WILDLIFE AHEAD`
  chip warns while they graze, escalating to a crossing warning as they
  flee. Pure logic (`wildlifeLayout`, `createWildlifeTracker`) in
  `src/world/wildlife.js` with unit tests.
- **Average-speed checks** — signed stretches (50/60 km/h) with roadside
  cameras time you between their start and finish boards: approach them
  with the limit named ahead, ease off early to repair your average, and
  the finish camera reports your measured pace. Autodrive and cruise
  hold the signed limit through a check on their own. Pure logic
  (`speedZoneLayout`, `createSpeedZoneTracker`) in
  `src/world/speedZones.js` with unit tests.
- **Temporary roadworks** — seeded shoulder closures with an advance
  board (30/40 km/h), cone tapers, striped barriers, a works van with
  a pulsing beacon and hi-vis crew. Ease off to the signed pace and
  give the works room; Autodrive, Autosteer and cruise hold the limit
  and shift lane away from the cones on their own. Pure logic
  (`roadworkLayout`, `computeRoadwork`) in `src/world/roadworks.js`
  with unit tests.
- **Scenic viewpoints** — seeded gravel pull-outs with a named brown
  sign, a stone-edged pad, a bench, a picnic table and a coin
  telescope look out over the verge every couple of kilometres:
  pull in on the signed side and stop, and the viewpoint is arrived
  at once (soft chime, place named on the HUD, soundscape up) — a
  destination to brake for, with nothing to fail. Pure logic
  (`viewpointLayout`, `computeViewpoint`, `createViewpointTracker`)
  in `src/world/viewpoints.js` with unit tests.
- **Fog banks** — seeded banks of mist settle on stretches of road,
  thickest at sunrise, sunset and under cloud in the damp seasons:
  an amber `FOG · SLOW DOWN` board warns you, then the murk swallows
  the road (visibility down to ~100 m at a bank's heart) before it
  clears on the far side. The HUD names the visibility and the pace
  it allows while you're in it, and the assists ease off to that pace
  on their own. Pure logic (`fogSuitability`, `fogBankLayout`,
  `computeFogBank`) in `src/world/fogBanks.js` with unit tests.
- **Potholes** — seeded crack-rimmed craters in the wheel tracks every
  hundred metres or so: steer around them, or drop a wheel in at speed
  for a thud, a jolt, a tug toward the hole and a scrub of speed
  (`POTHOLE` chip). Autodrive and Autosteer step their lane clear of
  the next crater ahead on their own. Pure logic (`potholeLayout`,
  `computePothole`, `potholeAvoidance`, `createPotholeTracker`) in
  `src/world/potholes.js` with unit tests.
- **Railway level crossings** — seeded tracks cross the road every
  couple of kilometres with flashing signals, crossbucks and striped
  barriers: a freight train blows its horn, the bell rings and the
  arms come down, and you wait at the line (Autodrive waits too)
  until it rumbles through and the road opens again. Pure logic
  (`crossingLayout`, `trainStateAt`, `computeRailCrossing`) in
  `src/world/railCrossings.js` with unit tests.
- **Road tunnels** — seeded ribbed bores under stone portals every
  couple of kilometres: ceiling lamps, amber wall guides, the
  soundscape muffled into enclosure, headlights switching on at the
  portal and daylight falling away until the exit arch opens bright
  ahead. The HUD names the tunnel and its signed pace (60/80 km/h),
  and the assists hold that pace through on their own. Pure logic
  (`tunnelLayout`, `computeTunnel`, `createTunnelTracker`) in
  `src/world/tunnels.js` with unit tests.
- **Road bridges** — seeded spans carry the road over river gorges
  every couple of kilometres: stone parapets, piers, a river far
  below, an amber advance board and a signed 60/80 km/h pace the
  assists hold on their own, with crosswind gusts biting hardest at
  midspan where there is nothing to shelter behind. Pure logic
  (`bridgeLayout`, `computeBridge`, `bridgeDepthAt`) in
  `src/world/bridges.js` with unit tests; the gorge itself is carved
  into the terrain from the same layout.
- **Roadside landmarks** — seeded towers, turning windmills, spires and
  standing stones (offworld obelisks, crystals and rings) stand back
  from the verge every couple of kilometres, named on the HUD from
  nearly a kilometre out and chime-marked as you draw level, so long
  drives have sightings to aim for. Pure logic (`landmarkLayout`,
  `computeLandmark`, `createLandmarkTracker`) in
  `src/world/landmarks.js` with unit tests.
- **Roadside villages** — seeded inhabited stretches every few
  kilometres: houses lining both verges, street lamps, a bus shelter
  and a signed 30 km/h pace the assists hold on their own. At the
  zebra crossing two pedestrians step out as you draw up (the HUD
  calls `PEDESTRIANS CROSSING` and the assists wait at the line);
  barrel in over the pace and they simply wait at the kerb. Pure
  logic (`villageLayout`, `computeVillage`, `createVillageTracker`)
  in `src/world/villages.js` with unit tests.
- **Loose gravel stretches** — seeded stretches every few kilometres
  where the tarmac gives out across the full road width: vague
  steering, speed scrubbed by rolling resistance, a dust plume off
  the tyres and a signed pace (named on the HUD with the metres of
  stone to cross) that the assists hold on their own. Snow buries
  them, winter packs them down. Pure logic (`gravelSuitability`,
  `gravelLayout`, `computeGravel`) in `src/world/gravel.js` with
  unit tests.
- **Falling-rock zones** — seeded scree faces shed stones onto one
  verge every couple of kilometres: a yellow warning board, a gravel
  slope and fallen stones at its foot, and one or two stones that let
  go and drop to the shoulder as you close in (landing thud, pace
  named on the HUD, assists step their lane away from the hill and
  hold the pace). Winter freeze–thaw sheds hardest. Pure logic
  (`rockfallSuitability`, `computeRockfall`, `rockFallProgress`,
  `createRockfallTracker`) in `src/world/rockfall.js` with unit tests.
- **Black ice** — cold clear mornings freeze glazed patches into the
  wheel tracks (winter strongest, shoulder-season dawns sparser, decks
  freezing first): a pale sky-reflecting sheen that sheds over half the
  grip at any pace, named ahead on the HUD and stepped around by the
  steering assists when it is narrow enough. Pure logic
  (`blackIceSuitability`, `computeBlackIce`, `blackIceAvoidance`) in
  `src/world/blackIce.js` with unit tests.
- **Road fords** — seeded streams cross the road at grade every
  couple of kilometres: open water across the full tarmac (deepest
  in a channel to one side), a blue `FORD` advance board and striped
  depth gauges at the entry corners. Wade through slowly — vague
  steering, water drag, a sideways current you steer against, and a
  rooster tail off every tyre — while the HUD names the pace, the
  depth at your wheels and the metres of water to cross, and the
  assists hold the pace and lean into the current on their own. Rain
  swells them, winter shallows them. Pure logic (`fordSuitability`,
  `fordLayout`, `computeFord`) in `src/world/fords.js` with unit
  tests.
- **Wind-blown drifts** — seeded piles bank across part of the
  tarmac every few hundred metres in the right scene: snow after a
  fall, leaves in autumn, dust offworld. Sink into one and the
  wheels go soft — grip sheds, speed scrubs, the body thumps and
  the pile boils off the tyres — while the HUD names the next pile
  in your band and the pace to aim for, and the assists hold that
  pace and step clear of a narrow pile on their own. Pure logic
  (`driftSuitability`, `driftLayout`, `computeDrift`,
  `driftAvoidance`) in `src/world/drifts.js` with unit tests.
- **Cattle grids** — seeded steel bar pits set flush across the full
  road width every couple of kilometres in farm country, signed on the
  approach verge: roll over them at pace for a bar-by-bar clatter
  through the bodywork (a slight grip cut and speed scrub), or settle
  to the signed 25–34 km/h pace the HUD names and the assists hold on
  their own while the rattle eases to a tick. Pure logic
  (`cattleGridLayout`, `computeCattleGrid`, `createCattleGridTracker`)
  in `src/world/cattleGrids.js` with unit tests.
- **Windscreen rain & snow** — rain now beads on the glass you look
  through (snow settles slower and smears): automatic wipers sweep it
  clear on a schedule that hurries as coverage builds, airflow at
  pace and tunnel bores dry it, and the assists ease their pace while
  the glass stays buried (`RAIN ON THE GLASS` chip; droplet overlay
  in hood/cockpit views, animated 3D blades on the coupe and coach
  in exterior views). Pure logic (`createWindscreenTracker`,
  `windscreenAssistCap`) in `src/vehicle/windscreen.js` with unit
  tests.
- **Low-sun glare** — turn nose-into a low sunrise or sunset sun and
  the windscreen blooms out warm from the sun's side (`SUN GLARE`
  chip), with the assists easing their pace off while the wash
  lasts; turning away clears it, midday and night never glare, and
  tunnels have no sky to glare through. Pure logic
  (`computeSunGlare`, `glareAssistCap`, `createSunGlareTracker`) in
  `src/world/sunGlare.js` with unit tests.
- **Tyre temperature** — the rubber now wakes up gradually: tyres start
  at the scene air's warmth (mild on a summer midday, wooden on a winter
  night), shed up to 14% of their grip while cold (`TYRES COLD` chip),
  and come in within half a minute of rolling flex, steering and pedal
  work — while sitting parked at a viewpoint lets them cool again. The
  assists hold a gentler pace on stone-cold rubber. Pure logic
  (`ambientTyreTemp`, `tyreGripFactor`, `tyreWarmingRate`,
  `tyreAssistCap`) in `src/vehicle/tyreTemp.js` with unit tests.
- **Brake fade** — the discs now heat under repeated braking (hardest
  downhill and in the heavy coach) and cool in airflow at pace: ride
  the middle pedal down a long winding descent and the bite fades to
  as little as 62% (`BRAKES HOT` chip, squealing pads), easing off at
  speed brings it back within seconds, and the handbrake never fades.
  The assists ease their cruise pace off while the brakes cool. Pure
  logic (`brakeHeatingRate`, `brakeFadeFactor`, `brakeFadeAssistCap`)
  in `src/vehicle/brakeFade.js` with unit tests.
- **Windscreen washer & road grime** — dust, gravel, drifts, ford
  water and a leader's rain spray now coat the glass with a dried
  film that neither airflow nor a plain sweep can clear: hold `B`
  (D-pad left / touch Wash) to run the washer — spray hiss, a wiper
  sweep, and the film washed away from a slowly refilling tank
  (`GRIME ON THE GLASS · HOLD B TO WASH`). Pure logic extends
  `src/vehicle/windscreen.js` (`createWindscreenTracker`) with unit
  tests.
- **Wet brakes** — brakes now soak like everything else that gets
  wet: wade a lake or a ford, splash a deep puddle or run rain
  spray at speed and the first pedal runs long (down to 68%)
  until feathering the brake at pace dries the discs out
  (`BRAKES WET` chip; assists ease their pace meanwhile, and the
  handbrake never dulls). Pure logic (`wetBrakeFactor`,
  `wettingRate`, `brakeDryingRate`, `createWetBrakeTracker`) in
  `src/vehicle/wetBrakes.js` with unit tests.
- **Wheel spray** — the tyres throw up the surface they're on: dust
  off-road, a rooster tail through water, wet-road mist in the rain,
  winter slush, and burnout/slide smoke on dry tarmac, thicker with
  speed and wheelspin.
- **Sound** — fully synthesised engine (with a fake gearbox), wind and tyre
  noise that changes with surface. No audio files.
- **Real physics** — a per-wheel model: each wheel carries its own load
  (static + longitudinal/lateral transfer + suspension ground input), slip
  angle/ratio and Pacejka forces through a friction ellipse, with Ackermann
  steering, per-wheel drive/brake torques, ABS and traction control, aero
  drag/downforce, and geared powertrains (torque curve + shift logic) for
  the coupe, bike and coach. AWD out-launches FWD; the dash shows RPM/gear.
- **Downloaded assets** — a detailed Ferrari 458 GLB for the coupe (spinning/
  steering wheels, repaintable), photographic Poly Haven asphalt/gravel/grass
  PBR textures, HDRI lighting keyed to time of day, and photoreal Poly Haven
  GLB trees (fir/pine/broadleaf, instanced near the road; cones beyond).
  Licences in [ASSETS.md](ASSETS.md).
- **Driving tab** — steering (sensitivity, lock, rate, deadzone, curve),
  pedals/power, chassis & tyre grip, brake force/bias, handbrake, aero,
  ABS/TC toggles and camera feel, with Balanced/Arcade/Realistic/Drift
  presets and reset. **Settings** — graphics quality, speed/grip factors,
  units, per-channel volumes, reduce-shake, custom seed entry. Settings
  persist in `localStorage`.

Crash rules, per the genre: there are none. Plough off-road, through a lake or
across a field — `R` puts you back on the tarmac.

## Development

```bash
npm test            # unit tests: road generation + vehicle dynamics
npm run sweep       # 200-seed generation sweep (determinism, slopes, crossings)
node tests/playtest.mjs http://127.0.0.1:5173/   # real-input browser playtest
```

Layout: `src/main.js` integrates everything; simulation modules
(`world/road.js`, `vehicle/dynamics.js`, `vehicle/autodrive.js`) are pure and
headless-testable, the rest are three.js views over that state. See
`src/contracts.js` for the module interfaces and the heading convention
(`forward = (-sinθ, -cosθ)`; steering right decreases θ) that every module shares.

Built with Vite + three.js (r187). All art, code and audio are original and
procedural — no assets were copied from slowroads.io.
