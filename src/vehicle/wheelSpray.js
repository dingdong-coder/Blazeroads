// Blazeroads — wheel spray view (three.js): a pooled Points cloud that
// renders whatever computeSpray() (spray.js, pure) asks for — dust off-
// road, a rooster tail through water, wet-road mist, winter slush, or
// burnout/slide smoke on dry tarmac. Particles live in world space, so
// the plume stays behind as the car drives away from it. One soft-round
// shader point per particle (per-particle size + alpha), no allocation
// in the frame loop beyond the pooled arrays.
import * as THREE from 'three';
import { computeSpray } from './spray.js';
import { wheelLayout } from './dynamics.js';

const MAX = 600;

// Particle look per kind: colour, peak opacity, gravity (negative =
// settles, positive = buoyant haze), drag and how much it grows.
const LOOK = {
  water: { color: 0xc4dcea, alpha: 0.75, gravity: -3.6, drag: 0.9, grow: 0.5 },
  dust: { color: 0xc9ab7d, alpha: 0.5, gravity: 0.25, drag: 2.0, grow: 2.4 },
  spray: { color: 0xb4c6d4, alpha: 0.55, gravity: -2.8, drag: 1.1, grow: 0.7 },
  snow: { color: 0xffffff, alpha: 0.85, gravity: -1.1, drag: 1.2, grow: 0.6 },
  smoke: { color: 0x9aa0a4, alpha: 0.45, gravity: 0.5, drag: 1.8, grow: 2.6 },
  mud: { color: 0x6e5638, alpha: 0.75, gravity: -4.2, drag: 1.2, grow: 0.4 },
};

const VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vAlpha = aAlpha;
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (320.0 / max(1.0, -mv.z));
  gl_Position = projectionMatrix * mv;
}
`;
const FRAG = /* glsl */ `
varying float vAlpha;
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = vAlpha * smoothstep(0.5, 0.1, d);
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor, a);
}
`;

export function createWheelSpray(scene) {
  const group = new THREE.Group();
  group.name = 'wheelSpray';
  group.frustumCulled = false;

  const pos = new Float32Array(MAX * 3);
  const col = new Float32Array(MAX * 3);
  const size = new Float32Array(MAX);
  const alpha = new Float32Array(MAX);
  for (let i = 0; i < MAX; i++) pos[i * 3 + 1] = -999; // parked underground

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage);
  const sizeAttr = new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage);
  const alphaAttr = new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aColor', colAttr);
  geo.setAttribute('aSize', sizeAttr);
  geo.setAttribute('aAlpha', alphaAttr);

  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  group.add(points);
  if (scene) scene.add(group);

  // Pooled particle state (parallel arrays, swap-with-last compaction).
  const vel = new Float32Array(MAX * 3);
  const age = new Float32Array(MAX);
  const life = new Float32Array(MAX);
  const size0 = new Float32Array(MAX);
  const peak = new Float32Array(MAX); // peak alpha at spawn
  const kindIdx = new Uint8Array(MAX);
  const kindNames = Object.keys(LOOK);
  let alive = 0;
  let emitAcc = 0;
  let lastSpray = null;
  const tmpColor = new THREE.Color();

  function spawn(vehicle, heading, layout, spray) {
    if (alive >= MAX) return;
    const wheels = spray.emitters === 'rear' ? layout.filter((w) => !w.front) : layout;
    const w = wheels.length ? wheels[(Math.random() * wheels.length) | 0] : { a: 0, y: 0 };
    const fx = -Math.sin(heading), fz = -Math.cos(heading); // forward
    const rx = Math.cos(heading), rz = -Math.sin(heading);  // right
    const i = alive++;
    const i3 = i * 3;
    pos[i3] = vehicle.x + fx * w.a + rx * w.y + (Math.random() - 0.5) * 0.3;
    pos[i3 + 1] = (vehicle.y || 0) + 0.12 + Math.random() * 0.15;
    pos[i3 + 2] = vehicle.z + fz * w.a + rz * w.y + (Math.random() - 0.5) * 0.3;
    // Kicked backward off the tyre, keeping a third of the car's own
    // world velocity so the plume trails naturally instead of hanging.
    const dirSign = vehicle.speed >= 0 ? 1 : -1;
    const kick = spray.kickMps * (0.4 + Math.random() * 0.9);
    const spread = (Math.random() - 0.5) * 2 * (0.4 + spray.strength * 0.9);
    vel[i3] = (vehicle.vx || 0) * 0.3 - fx * dirSign * kick + rx * spread;
    vel[i3 + 1] = spray.riseMps * (0.4 + Math.random() * 0.9);
    vel[i3 + 2] = (vehicle.vz || 0) * 0.3 - fz * dirSign * kick + rz * spread;
    const look = LOOK[spray.kind];
    tmpColor.setHex(look.color);
    col[i3] = tmpColor.r; col[i3 + 1] = tmpColor.g; col[i3 + 2] = tmpColor.b;
    kindIdx[i] = kindNames.indexOf(spray.kind);
    age[i] = 0;
    life[i] = spray.lifeS * (0.7 + Math.random() * 0.6);
    size0[i] = spray.sizeM * (0.7 + Math.random() * 0.6);
    peak[i] = look.alpha * (0.35 + 0.65 * spray.strength);
    size[i] = size0[i];
    alpha[i] = 0;
  }

  function kill(i) {
    const last = --alive;
    if (i === last) return;
    for (let c = 0; c < 3; c++) {
      pos[i * 3 + c] = pos[last * 3 + c];
      vel[i * 3 + c] = vel[last * 3 + c];
      col[i * 3 + c] = col[last * 3 + c];
    }
    age[i] = age[last]; life[i] = life[last];
    size0[i] = size0[last]; peak[i] = peak[last];
    kindIdx[i] = kindIdx[last]; size[i] = size[last]; alpha[i] = alpha[last];
  }

  return {
    group,
    update(dt, vehicle, ctx = {}) {
      const step = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.05);
      lastSpray = (vehicle && ctx.enabled !== false)
        ? computeSpray({
            speed: vehicle.speed, latSpeed: vehicle.latSpeed,
            throttle: vehicle.throttleVis, handbrake: ctx.handbrake,
            wheels: vehicle.wheels,
            onRoad: ctx.onRoad, inWater: ctx.inWater,
            precipitation: ctx.precipitation, season: ctx.season,
            ford: ctx.ford, gravel: ctx.gravel, drift: ctx.drift,
            driftKind: ctx.driftKind, mud: ctx.mud,
          })
        : null;

      if (lastSpray && step > 0) {
        emitAcc += lastSpray.ratePerSec * step;
        const layout = wheelLayout(ctx.vehicle || 'coupe');
        while (emitAcc >= 1) { emitAcc -= 1; spawn(vehicle, vehicle.heading || 0, layout, lastSpray); }
      } else {
        emitAcc = 0;
      }

      for (let i = alive - 1; i >= 0; i--) {
        age[i] += step;
        if (age[i] >= life[i]) { kill(i); continue; }
        const look = LOOK[kindNames[kindIdx[i]]];
        const i3 = i * 3;
        const dragK = Math.exp(-look.drag * step);
        vel[i3] *= dragK; vel[i3 + 2] *= dragK;
        vel[i3 + 1] = vel[i3 + 1] * dragK + look.gravity * step;
        pos[i3] += vel[i3] * step;
        pos[i3 + 1] += vel[i3 + 1] * step;
        pos[i3 + 2] += vel[i3 + 2] * step;
        if (pos[i3 + 1] < (vehicle.y || 0) - 2) pos[i3 + 1] = (vehicle.y || 0) - 2;
        const t = age[i] / life[i];
        const fade = Math.min(1, t * 6) * (1 - t) * (1 - t);
        alpha[i] = peak[i] * fade;
        size[i] = size0[i] * (1 + look.grow * t);
      }
      // Park the dead tail underground so the draw range stays simple.
      for (let i = alive; i < MAX; i++) { alpha[i] = 0; pos[i * 3 + 1] = -999; }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
    },
    reset() {
      alive = 0;
      emitAcc = 0;
      lastSpray = null;
      for (let i = 0; i < MAX; i++) { alpha[i] = 0; pos[i * 3 + 1] = -999; }
      posAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
    },
    getState() {
      return {
        kind: lastSpray ? lastSpray.kind : null,
        strength: lastSpray ? lastSpray.strength : 0,
        alive,
      };
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      group.clear();
      if (scene) scene.remove(group);
    },
  };
}
