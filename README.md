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
| `H` | Headlights |
| `Q` / `E` | Previous / next scene (season × time × weather) |
| `T` / `U` / `P` / `M` | Cinematic cam / hide UI / pause / mute |

Touch (phones/tablets): throttle + steering sliders and Boost/Handbrake buttons.
Gamepad: left stick steers, RT/LT accelerate/brake, LB boost, B handbrake,
X reset, Y camera, RB cruise+, Start pause.

## The drive so far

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
- **Assists** — Autodrive steers and brakes for corners; Autosteer keeps you
  centred while you work the pedals; cruise holds a speed.
- **Sound** — fully synthesised engine (with a fake gearbox), wind and tyre
  noise that changes with surface. No audio files.
- **Real physics** — a bicycle model with Pacejka tyres, combined-slip
  traction limits, load transfer, aero drag, and per-vehicle powertrains
  (torque curve + gear ratios + shift logic) for the coupe, bike and coach.
  AWD out-launches FWD; the dash shows live RPM and gear.
- **Downloaded assets** — a detailed Ferrari 458 GLB for the coupe (spinning/
  steering wheels, repaintable), photographic Poly Haven asphalt/gravel/grass
  PBR textures on road and terrain, and HDRI image-based lighting keyed to
  time of day. Licences in [ASSETS.md](ASSETS.md).
- **Settings** — graphics quality, speed/grip factors, units, per-channel
  volumes, reduce-shake, custom seed entry. Your total distance/time and
  settings persist in `localStorage`.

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
