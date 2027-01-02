// Blazeroads UI — createUI() per src/contracts.js.
// index.html owns the markup; this module wires it and exposes the
// imperative setters main.js drives every frame / on state changes.
import './style.css';
import { DEFAULT_TUNING } from './vehicle/dynamics.js';

const OPTION_KEYS = [
  'location',
  'roadStyle',
  'season',
  'timeOfDay',
  'weather',
  'vehicle',
  'drivetrain',
];

const VOLUME_KEYS = ['volumeMaster', 'volumeEngine', 'volumeWind', 'volumeTyre'];
const FACTOR_KEYS = ['speedFactor', 'gripFactor'];

// ---- Driving tab (1.0.1) -----------------------------------------------------
// Slider keys mirror dynamics DEFAULT_TUNING (single source of truth for
// defaults); each entry also picks an output formatter. Ranges live in the
// HTML inputs and are re-clamped in dynamics.
const fmtX = (v) => `${v.toFixed(2)}×`;
const fmtPct = (v) => `${Math.round(v * 100)}%`;
const fmtSigned = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
const fmtM = (v) => `${v.toFixed(1)}m`;
const DRIVING_SLIDERS = [
  ['steerSensitivity', fmtX], ['steerSpeed', fmtX], ['steerRate', fmtX],
  ['steerDeadzone', fmtPct], ['steerCurve', fmtX],
  ['throttleCurve', fmtX], ['brakeSensitivity', fmtX], ['enginePower', fmtX],
  ['boostStrength', fmtX], ['shiftSpeed', fmtX],
  ['gripFront', fmtX], ['gripRear', fmtX], ['brakeForce', fmtX],
  ['brakeBiasShift', fmtSigned], ['handbrakeStrength', fmtX],
  ['dragFactor', fmtX], ['downforceFactor', fmtX], ['rollResistance', fmtX],
  ['camDistance', fmtM], ['fovKick', fmtX], ['shakeGain', fmtX],
];
const DRIVING_BOOL_KEYS = ['absEnabled', 'tcEnabled'];
const DRIVING_DEFAULTS = { ...DEFAULT_TUNING, camDistance: 9, fovKick: 1, shakeGain: 1 };
const DRIVING_PRESETS = {
  balanced: {},
  arcade: {
    steerSensitivity: 1.15, steerCurve: 0.85, steerRate: 1.3, throttleCurve: 0.85,
    enginePower: 1.12, gripFront: 1.12, gripRear: 1.12, brakeForce: 1.1, downforceFactor: 1.25,
  },
  realistic: {
    steerSensitivity: 0.95, steerCurve: 1.15, throttleCurve: 1.15,
    gripFront: 0.97, gripRear: 0.97, shakeGain: 0.8,
  },
  drift: {
    steerSensitivity: 1.2, steerRate: 1.45, enginePower: 1.05, throttleCurve: 0.9,
    gripFront: 1.08, gripRear: 0.78, handbrakeStrength: 1.7, brakeBiasShift: -0.12,
    downforceFactor: 0.6, rollResistance: 0.7, tcEnabled: false, absEnabled: false,
  },
};

const DEFAULTS = {
  location: 'hills',
  roadStyle: 'normal',
  season: 'summer',
  timeOfDay: 'midday',
  weather: 'clear',
  vehicle: 'coupe',
  drivetrain: 'awd',
  speedFactor: 1,
  gripFactor: 1,
  quality: 'high',
  units: 'kmh',
  volumeMaster: 0.8,
  volumeEngine: 0.7,
  volumeWind: 0.6,
  volumeTyre: 0.6,
  reduceShake: false,
  ...DRIVING_DEFAULTS,
};

function byId(id) {
  return typeof document !== 'undefined' ? document.getElementById(id) : null;
}

function all(selector, root) {
  const scope = root || (typeof document !== 'undefined' ? document : null);
  if (!scope || typeof scope.querySelectorAll !== 'function') return [];
  return Array.from(scope.querySelectorAll(selector));
}

function settingSelector(key) {
  const esc =
    typeof CSS !== 'undefined' && CSS && typeof CSS.escape === 'function'
      ? CSS.escape(key)
      : key;
  return `[data-setting="${esc}"]`;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

export function createUI(callbacks) {
  const cb = callbacks && typeof callbacks === 'object' ? callbacks : {};

  const root = byId('ui');
  const startScreen = byId('start-screen');
  const hud = byId('hud');
  const speedVal = byId('speed-val');
  const speedUnit = byId('speed-unit');
  const distanceVal = byId('distance-val');
  const seedCodeEl = byId('seed-code');
  const startSeedEl = byId('start-seed');
  const assistBadge = byId('assist-badge');
  const draftBadge = byId('draft-badge');
  const followBadge = byId('follow-badge');
  const passBadge = byId('pass-badge');
  const overtakeBadge = byId('overtake-badge');
  const hornBadge = byId('horn-badge');
  const bumpBadge = byId('bump-badge');
  const gustBadge = byId('gust-badge');
  const puddleBadge = byId('puddle-badge');
  const journeyBadge = byId('journey-badge');
  const curveBadge = byId('curve-badge');
  const wildlifeBadge = byId('wildlife-badge');
  const speedBadge = byId('speed-badge');
  const roadworksBadge = byId('roadworks-badge');
  const fogBadge = byId('fog-badge');
  const hailBadge = byId('hail-badge');
  const dustDevilBadge = byId('dustdevil-badge');
  const viewpointBadge = byId('viewpoint-badge');
  const railBadge = byId('rail-badge');
  const tollBadge = byId('toll-badge');
  const tunnelBadge = byId('tunnel-badge');
  const bridgeBadge = byId('bridge-badge');
  const beamBadge = byId('beam-badge');
  const landmarkBadge = byId('landmark-badge');
  const villageBadge = byId('village-badge');
  const blackIceBadge = byId('blackice-badge');
  const gravelBadge = byId('gravel-badge');
  const rockfallBadge = byId('rockfall-badge');
  const fallenTreeBadge = byId('fallentree-badge');
  const fordBadge = byId('ford-badge');
  const driftBadge = byId('drift-badge');
  const brakesBadge = byId('brakes-badge');
  const tyresBadge = byId('tyres-badge');
  const glareBadge = byId('glare-badge');
  const glareWash = byId('sun-glare');
  const windscreenBadge = byId('windscreen-badge');
  const rainGlass = byId('rain-glass');
  const cattleGridBadge = byId('cattlegrid-badge');
  const speedHumpBadge = byId('speedhump-badge');
  const speedCameraBadge = byId('speedcamera-badge');
  const balloonBadge = byId('balloon-badge');
  const rainbowBadge = byId('rainbow-badge');
  const auroraBadge = byId('aurora-badge');
  const fireflyBadge = byId('firefly-badge');
  const waystoneBadge = byId('waystone-badge');
  const sheepBadge = byId('sheep-badge');
  const mudBadge = byId('mud-badge');
  const oilBadge = byId('oil-badge');
  const hitchhikerBadge = byId('hitchhiker-badge');
  const breakdownBadge = byId('breakdown-badge');
  const cyclistBadge = byId('cyclist-badge');
  const emergencyBadge = byId('emergency-badge');
  const busBadge = byId('bus-badge');
  const gearboxBadge = byId('gearbox-badge');
  const horseBadge = byId('horse-badge');
  const dazzleBadge = byId('dazzle-badge');
  const dazzleWash = byId('oncoming-dazzle');
  const pauseScreen = byId('pause-screen');
  const pauseStats = byId('pause-stats');
  const muteBtn = byId('btn-mute');
  const copyBtn = byId('copy-link');
  const seedInput = byId('seed-input');
  const gaugeNeedle = byId('gauge-needle');
  const gaugeTicks = byId('gauge-ticks');
  const rpmFill = byId('rpm-fill');
  const gearVal = byId('gear-val');
  let lastNeedleDeg = null;
  let lastRpmPct = -1;
  let lastGearText = null;

  let lastSpeed = null;
  let lastDistanceText = null;
  let muted = false;
  let activeTab = null;
  let copyTimer = null;

  const ui = {
    onSetting: typeof cb.onSetting === 'function' ? cb.onSetting : null,
    onButton: typeof cb.onButton === 'function' ? cb.onButton : null,
    onDrive: typeof cb.onDrive === 'function' ? cb.onDrive : null,
    onNewSeed: typeof cb.onNewSeed === 'function' ? cb.onNewSeed : null,
    getSettings,
    setSetting,
    setSpeed,
    setDistance,
    setTelemetry,
    setSeedCode,
    setAutodriveMode,
    setDraft,
    setFollow,
    setPass,
    setOvertake,
    setHorn,
    setBump,
    setGust,
    setPuddle,
    setBlackIce,
    setGravel,
    setRockfall,
    setFallenTree,
    setFord,
    setDrift,
    setCattleGrid,
    setSpeedHump,
    setSpeedCamera,
    setBalloon,
    setRainbow,
    setAurora,
    setFireflies,
    setWaystone,
    setSheep,
    setMud,
    setOil,
    setHitchhiker,
    setBreakdown,
    setCyclist,
    setEmergency,
    setBus,
    setGearbox,
    setHorse,
    setBrakes,
    setTyres,
    setGlare,
    setGlareWash,
    setWindscreen,
    setRainGlass,
    setDazzle,
    setDazzleWash,
    setJourney,
    setCurve,
    setWildlife,
    setSpeedZone,
    setRoadworks,
    setFog,
    setHail,
    setDustDevil,
    setViewpoint,
    setRailCrossing,
    setToll,
    setTunnel,
    setBridge,
    setBeam,
    setLandmark,
    setVillage,
    showStart,
    hideStart,
    showPause,
    setPauseStats,
    setHUDVisible,
    setUnitsLabel,
    setActiveTab,
  };
  // Convenience alias; setSetting('units', …) is the documented path.
  ui.setSpeedUnit = setUnitsLabel;

  // ---- Emitters -----------------------------------------------------------
  function emitSetting(key, value) {
    if (typeof ui.onSetting === 'function') ui.onSetting(key, value);
  }

  function emitButton(name) {
    if (typeof ui.onButton === 'function') ui.onButton(name);
    if (name === 'drive' && typeof ui.onDrive === 'function') ui.onDrive();
    if (
      (name === 'newSeed' || name === 'randomSeed') &&
      typeof ui.onNewSeed === 'function'
    ) {
      ui.onNewSeed();
    }
  }

  // ---- Option groups ------------------------------------------------------
  function activateOption(setting, value) {
    const wanted = String(value);
    all(settingSelector(setting)).forEach((btn) => {
      const on = btn.getAttribute('data-value') === wanted;
      btn.classList.toggle('active', on);
      if (btn.hasAttribute('aria-pressed')) {
        btn.setAttribute('aria-pressed', String(on));
      }
    });
  }

  all('[data-setting]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      const setting = btn.getAttribute('data-setting');
      const value = btn.getAttribute('data-value');
      if (!setting || value == null) return;
      activateOption(setting, value);
      emitSetting(setting, value);
    });
  });

  // ---- Tabs / panels --------------------------------------------------------
  const tabButtons = all('#tabs [data-tab]');

  function setActiveTab(name) {
    activeTab = name || null;
    tabButtons.forEach((tab) => {
      const on = !!activeTab && tab.getAttribute('data-tab') === activeTab;
      tab.classList.toggle('active', on);
      tab.setAttribute('aria-selected', String(on));
    });
    ['world', 'style', 'vehicle', 'driving', 'settings'].forEach((panelName) => {
      const panel = byId(`panel-${panelName}`);
      if (panel) panel.hidden = panelName !== activeTab;
    });
  }

  tabButtons.forEach((tab) => {
    tab.addEventListener('click', () => {
      const name = tab.getAttribute('data-tab');
      if (!name) return;
      setActiveTab(activeTab === name ? null : name);
    });
  });

  // ---- Slider / select / checkbox outputs ----------------------------------
  function syncFactorOutput(key) {
    const input = byId(`set-${key}`);
    const output = byId(`out-${key}`);
    if (!input || !output) return;
    const v = parseFloat(input.value);
    if (Number.isFinite(v)) output.textContent = v.toFixed(2);
  }

  function syncVolumeOutput(key) {
    const input = byId(`set-${key}`);
    const output = byId(`out-${key}`);
    if (!input || !output) return;
    const v = parseFloat(input.value);
    if (Number.isFinite(v)) output.textContent = `${Math.round(v)}%`;
  }

  FACTOR_KEYS.forEach((key) => {
    const input = byId(`set-${key}`);
    if (!input) return;
    input.addEventListener('input', () => {
      syncFactorOutput(key);
      const v = parseFloat(input.value);
      if (Number.isFinite(v)) emitSetting(key, v);
    });
  });

  VOLUME_KEYS.forEach((key) => {
    const input = byId(`set-${key}`);
    if (!input) return;
    input.addEventListener('input', () => {
      syncVolumeOutput(key);
      const v = parseFloat(input.value);
      if (Number.isFinite(v)) emitSetting(key, clamp(v, 0, 100) / 100);
    });
  });

  // Driving sliders/toggles/presets (config-driven; see DRIVING_SLIDERS).
  const drivingFmt = new Map(DRIVING_SLIDERS);
  function syncDrivingOutput(key) {
    const input = byId(`set-${key}`);
    const output = byId(`out-${key}`);
    const fmt = drivingFmt.get(key);
    if (!input || !output || !fmt) return;
    const v = parseFloat(input.value);
    if (Number.isFinite(v)) output.textContent = fmt(v);
  }
  DRIVING_SLIDERS.forEach(([key]) => {
    const input = byId(`set-${key}`);
    if (!input) return;
    input.addEventListener('input', () => {
      syncDrivingOutput(key);
      const v = parseFloat(input.value);
      if (Number.isFinite(v)) emitSetting(key, v);
    });
  });
  DRIVING_BOOL_KEYS.forEach((key) => {
    const input = byId(`set-${key}`);
    if (!input) return;
    input.addEventListener('change', () => emitSetting(key, !!input.checked));
  });
  function applyDrivingPreset(name) {
    const preset = DRIVING_PRESETS[name] || {};
    for (const key of Object.keys(DRIVING_DEFAULTS)) {
      const value = preset[key] !== undefined ? preset[key] : DRIVING_DEFAULTS[key];
      setSetting(key, value);
      emitSetting(key, value);
    }
  }
  all('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => applyDrivingPreset(btn.getAttribute('data-preset')));
  });
  const drivingReset = byId('drive-reset');
  if (drivingReset) drivingReset.addEventListener('click', () => applyDrivingPreset('balanced'));

  const qualitySelect = byId('set-quality');
  if (qualitySelect) {
    qualitySelect.addEventListener('change', () => {
      emitSetting('quality', qualitySelect.value);
    });
  }

  const unitsSelect = byId('set-units');
  if (unitsSelect) {
    unitsSelect.addEventListener('change', () => {
      setUnitsLabel(unitsSelect.value);
      emitSetting('units', unitsSelect.value);
    });
  }

  const reduceShakeInput = byId('set-reduceShake');
  if (reduceShakeInput) {
    reduceShakeInput.addEventListener('change', () => {
      emitSetting('reduceShake', !!reduceShakeInput.checked);
    });
  }

  // ---- Buttons ---------------------------------------------------------------
  function wireButton(id, name) {
    const btn = byId(id);
    if (!btn) return;
    btn.addEventListener('click', () => emitButton(name));
  }

  wireButton('drive-btn', 'drive');
  wireButton('random-seed-btn', 'randomSeed');
  wireButton('btn-resume', 'resume');
  wireButton('btn-new-seed', 'newSeed');
  wireButton('btn-camera', 'camera');

  function syncMute() {
    if (!muteBtn) return;
    muteBtn.classList.toggle('is-muted', muted);
    muteBtn.setAttribute('aria-pressed', String(muted));
    muteBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  }

  const muteButton = byId('btn-mute');
  if (muteButton) {
    muteButton.addEventListener('click', () => {
      muted = !muted;
      syncMute();
      emitButton('mute');
    });
  }

  // Seed apply: 'seedApply' carries no payload — main reads #seed-input.
  function applySeed() {
    emitButton('seedApply');
  }

  const seedApplyBtn = byId('seed-apply');
  if (seedApplyBtn) seedApplyBtn.addEventListener('click', applySeed);
  if (seedInput) {
    seedInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        applySeed();
      }
    });
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (err) {
      /* clipboard unavailable (e.g. insecure context) — label still flips */
    }
  }

  function copyLink() {
    // Let main update the URL (seed hash/query) synchronously first.
    emitButton('copyLink');
    const done = () => {
      if (!copyBtn) return;
      if (copyTimer) clearTimeout(copyTimer);
      const original = copyBtn.getAttribute('data-label') || 'Copy link';
      copyBtn.setAttribute('data-label', original);
      copyBtn.textContent = 'Copied!';
      copyTimer = setTimeout(() => {
        copyBtn.textContent = original;
      }, 1600);
    };
    let url = '';
    try {
      url = window.location.href;
    } catch (err) {
      url = '';
    }
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      navigator.clipboard
        .writeText(url)
        .then(done)
        .catch(() => {
          fallbackCopy(url);
          done();
        });
    } else {
      fallbackCopy(url);
      done();
    }
  }

  if (copyBtn) copyBtn.addEventListener('click', copyLink);

  // ---- Settings: read / programmatic write -----------------------------------
  function readFactor(key) {
    const input = byId(`set-${key}`);
    const v = input ? parseFloat(input.value) : NaN;
    return Number.isFinite(v) ? v : DEFAULTS[key];
  }

  function readVolume(key) {
    const input = byId(`set-${key}`);
    const v = input ? parseFloat(input.value) : NaN;
    return Number.isFinite(v) ? clamp(v, 0, 100) / 100 : DEFAULTS[key];
  }

  function readOption(key) {
    const btn =
      typeof document !== 'undefined'
        ? document.querySelector(`${settingSelector(key)}.active`)
        : null;
    const v = btn ? btn.getAttribute('data-value') : null;
    return v || DEFAULTS[key];
  }

  function readDrivingSettings() {
    const out = {};
    for (const key of Object.keys(DRIVING_DEFAULTS)) {
      const input = byId(`set-${key}`);
      if (DRIVING_BOOL_KEYS.indexOf(key) !== -1) {
        out[key] = input ? !!input.checked : DRIVING_DEFAULTS[key];
      } else {
        const v = input ? parseFloat(input.value) : NaN;
        out[key] = Number.isFinite(v) ? v : DRIVING_DEFAULTS[key];
      }
    }
    return out;
  }

  function getSettings() {
    const quality = qualitySelect ? qualitySelect.value : '';
    const units = unitsSelect ? unitsSelect.value : '';
    return {
      location: readOption('location'),
      roadStyle: readOption('roadStyle'),
      season: readOption('season'),
      timeOfDay: readOption('timeOfDay'),
      weather: readOption('weather'),
      vehicle: readOption('vehicle'),
      drivetrain: readOption('drivetrain'),
      speedFactor: readFactor('speedFactor'),
      gripFactor: readFactor('gripFactor'),
      quality: quality || DEFAULTS.quality,
      units: units || DEFAULTS.units,
      volumeMaster: readVolume('volumeMaster'),
      volumeEngine: readVolume('volumeEngine'),
      volumeWind: readVolume('volumeWind'),
      volumeTyre: readVolume('volumeTyre'),
      reduceShake: reduceShakeInput ? !!reduceShakeInput.checked : false,
      ...readDrivingSettings(),
    };
  }

  function setSetting(key, value) {
    if (OPTION_KEYS.indexOf(key) !== -1) {
      activateOption(key, value);
      return;
    }
    if (FACTOR_KEYS.indexOf(key) !== -1) {
      const input = byId(`set-${key}`);
      if (input && Number.isFinite(Number(value))) {
        input.value = String(value);
        syncFactorOutput(key);
      }
      return;
    }
    if (Object.prototype.hasOwnProperty.call(DRIVING_DEFAULTS, key)) {
      const input = byId(`set-${key}`);
      if (!input) return;
      if (DRIVING_BOOL_KEYS.indexOf(key) !== -1) input.checked = !!value;
      else if (Number.isFinite(Number(value))) {
        input.value = String(value);
        syncDrivingOutput(key);
      }
      return;
    }
    if (VOLUME_KEYS.indexOf(key) !== -1) {
      const input = byId(`set-${key}`);
      let v = Number(value);
      if (input && Number.isFinite(v)) {
        if (v > 1) v = v / 100; // tolerate a 0–100 percent value
        input.value = String(Math.round(clamp(v, 0, 1) * 100));
        syncVolumeOutput(key);
      }
      return;
    }
    switch (key) {
      case 'quality': {
        const sel = byId('set-quality');
        if (sel) sel.value = String(value);
        break;
      }
      case 'units': {
        const sel = byId('set-units');
        if (sel) sel.value = String(value);
        setUnitsLabel(String(value));
        break;
      }
      case 'reduceShake': {
        const input = byId('set-reduceShake');
        if (input) input.checked = !!value;
        break;
      }
      case 'mute':
        muted = !!value;
        syncMute();
        break;
      case 'seed':
        if (seedInput) seedInput.value = value == null ? '' : String(value);
        break;
      default:
        break;
    }
  }

  // ---- HUD setters -------------------------------------------------------------
  function setSpeed(value) {
    if (!speedVal) return;
    const n = Number(value);
    if (!Number.isFinite(n)) return;
    const rounded = Math.round(n);
    if (rounded === lastSpeed) return;
    lastSpeed = rounded;
    speedVal.textContent = String(rounded);
  }

  // Instrument cluster: gauge needle + RPM bar + gear. t.speed is in the
  // currently displayed units; t.speedMax defaults to 280 (km/h dial).
  function setTelemetry(t) {
    if (!t || typeof t !== 'object') return;
    const speedMax = t.speedMax && t.speedMax > 0 ? t.speedMax : 280;
    const frac = Math.max(0, Math.min(1, (Number(t.speed) || 0) / speedMax));
    const deg = Math.round(-120 + frac * 240);
    if (gaugeNeedle && deg !== lastNeedleDeg) {
      lastNeedleDeg = deg;
      gaugeNeedle.setAttribute('transform', `rotate(${deg} 60 60)`);
    }
    const rpmPct = Math.round(Math.max(0, Math.min(1, Number(t.rpmFrac) || 0)) * 100);
    if (rpmFill && rpmPct !== lastRpmPct) {
      lastRpmPct = rpmPct;
      rpmFill.style.width = `${rpmPct}%`;
    }
    const g = t.gear;
    // Manual gearbox: an M prefix (M3) so the held gear reads apart
    // from an automatic one at a glance (manualGearbox.js).
    const gearText = g === -1 ? 'R' : g === 0 ? 'N'
      : `${t.manual ? 'M' : ''}${Math.max(1, Math.min(9, g || 1))}`;
    if (gearVal && gearText !== lastGearText) {
      lastGearText = gearText;
      gearVal.textContent = gearText;
    }
  }

  function setDistance(km) {
    if (!distanceVal) return;
    const n = Number(km);
    if (!Number.isFinite(n)) return;
    const text = `${n.toFixed(2)} km driven`;
    if (text === lastDistanceText) return;
    lastDistanceText = text;
    distanceVal.textContent = text;
  }

  function setSeedCode(code) {
    const text = code == null ? '' : String(code);
    if (seedCodeEl && seedCodeEl.textContent !== text) {
      seedCodeEl.textContent = text;
    }
    if (startSeedEl && startSeedEl.textContent !== text) {
      startSeedEl.textContent = text;
    }
  }

  function setUnitsLabel(units) {
    if (!speedUnit) return;
    speedUnit.textContent = units === 'mph' ? 'mph' : 'km/h';
  }

  function setAutodriveMode(mode) {
    if (!assistBadge) return;
    let m = mode;
    if (m && typeof m === 'object') m = m.mode || m.type || m.name || null;
    if (m === true) m = 'autodrive';
    if (!m || m === 'off' || m === 'none') {
      assistBadge.hidden = true;
      return;
    }
    assistBadge.textContent = String(m).toUpperCase();
    assistBadge.hidden = false;
  }

  // Slipstream indicator: shown while tucked behind a traffic car.
  // Guarded writes only — main calls this every frame with the smoothed
  // strength, and the label gains the shed-drag percentage as it builds.
  let lastDraftText = null;
  function setDraft(strength) {
    if (!draftBadge) return;
    const s = Number(strength);
    if (!Number.isFinite(s) || s <= 0.08) {
      if (!draftBadge.hidden) draftBadge.hidden = true;
      lastDraftText = null;
      return;
    }
    const pct = Math.round(s * 48);
    const text = pct > 0 ? `SLIPSTREAM −${pct}% DRAG` : 'SLIPSTREAM';
    if (text !== lastDraftText) {
      draftBadge.textContent = text;
      lastDraftText = text;
    }
    draftBadge.hidden = false;
  }

  // Traffic-following indicator: shown while autodrive/autospeed is holding
  // a gap behind a same-direction leader. Pass the bumper gap (m) or
  // null/undefined to hide. Guarded writes, like setDraft — main calls this
  // every frame.
  let lastFollowText = null;
  function setFollow(gapM) {
    if (!followBadge) return;
    const g = gapM == null ? NaN : Number(gapM); // null = no leader (Number(null) would be 0!)
    if (!Number.isFinite(g) || g < 0) {
      if (!followBadge.hidden) followBadge.hidden = true;
      lastFollowText = null;
      return;
    }
    const text = `FOLLOWING · ${Math.round(g)}m`;
    if (text !== lastFollowText) {
      followBadge.textContent = text;
      lastFollowText = text;
    }
    followBadge.hidden = false;
  }

  // Passing-rush indicator: main shows it briefly (with the closing
  // speed) when a traffic car draws abeam, then passes null. Guarded
  // writes, like setFollow — main calls this every frame.
  let lastPassText = null;
  function setPass(text) {
    if (!passBadge) return;
    if (text == null || text === '') {
      if (!passBadge.hidden) passBadge.hidden = true;
      lastPassText = null;
      return;
    }
    const t = String(text);
    if (t !== lastPassText) {
      passBadge.textContent = t;
      lastPassText = t;
    }
    passBadge.hidden = false;
  }

  // Overtaking indicator: shown while autodrive is out in the left lane
  // passing a slower leader. Guarded writes, like setPass.
  function setOvertake(active) {
    if (!overtakeBadge) return;
    overtakeBadge.hidden = !active;
  }

  // Horn indicator: shown while the horn is being held.
  function setHorn(active) {
    if (!hornBadge) return;
    hornBadge.hidden = !active;
  }

  // Traffic-contact indicator: main shows it briefly (with the impact
  // speed) when the car bumps a traffic car, then passes null.
  let lastBumpText = null;
  function setBump(text) {
    if (!bumpBadge) return;
    if (text == null || text === '') {
      if (!bumpBadge.hidden) bumpBadge.hidden = true;
      lastBumpText = null;
      return;
    }
    const t = String(text);
    if (t !== lastBumpText) {
      bumpBadge.textContent = t;
      lastBumpText = t;
    }
    bumpBadge.hidden = false;
  }

  // Crosswind-gust indicator: main shows it while a gust is pushing the
  // car (windGust.js), text naming the push direction and wind speed.
  // Guarded writes, like setBump — main calls this every frame.
  let lastGustText = null;
  function setGust(text) {
    if (!gustBadge) return;
    if (text == null || text === '') {
      if (!gustBadge.hidden) gustBadge.hidden = true;
      lastGustText = null;
      return;
    }
    const t = String(text);
    if (t !== lastGustText) {
      gustBadge.textContent = t;
      lastGustText = t;
    }
    gustBadge.hidden = false;
  }

  // Standing-water indicator: main shows it while the car is over a
  // puddle or slush patch (puddles.js). Guarded writes, like setGust.
  let lastPuddleText = null;
  function setPuddle(text) {
    if (!puddleBadge) return;
    if (text == null || text === '') {
      if (!puddleBadge.hidden) puddleBadge.hidden = true;
      lastPuddleText = null;
      return;
    }
    const t = String(text);
    if (t !== lastPuddleText) {
      puddleBadge.textContent = t;
      lastPuddleText = t;
    }
    puddleBadge.hidden = false;
  }

  // Black-ice indicator: main shows it while the car is on a glazed
  // patch, and names the next patch ahead otherwise (blackIce.js).
  // Guarded writes, like setPuddle.
  let lastBlackIceText = null;
  function setBlackIce(text) {
    if (!blackIceBadge) return;
    if (text == null || text === '') {
      if (!blackIceBadge.hidden) blackIceBadge.hidden = true;
      lastBlackIceText = null;
      return;
    }
    const t = String(text);
    if (t !== lastBlackIceText) {
      blackIceBadge.textContent = t;
      lastBlackIceText = t;
    }
    blackIceBadge.hidden = false;
  }

  // Loose-gravel indicator: main shows it while the car is on a gravel
  // stretch with the pace to aim for, and names the next stretch ahead
  // otherwise (gravel.js). Guarded writes, like setBlackIce.
  let lastGravelText = null;
  function setGravel(text) {
    if (!gravelBadge) return;
    if (text == null || text === '') {
      if (!gravelBadge.hidden) gravelBadge.hidden = true;
      lastGravelText = null;
      return;
    }
    const t = String(text);
    if (t !== lastGravelText) {
      gravelBadge.textContent = t;
      lastGravelText = t;
    }
    gravelBadge.hidden = false;
  }

  // Rockfall-zone indicator: main shows the falling-rock warning while
  // a stone is coming down, the zone ahead with its distance while
  // approaching, and the pace plus metres to clear while inside it
  // (rockfall.js). Guarded writes, like setGravel.
  let lastRockfallText = null;
  function setRockfall(text) {
    if (!rockfallBadge) return;
    if (text == null || text === '') {
      if (!rockfallBadge.hidden) rockfallBadge.hidden = true;
      lastRockfallText = null;
      return;
    }
    const t = String(text);
    if (t !== lastRockfallText) {
      rockfallBadge.textContent = t;
      lastRockfallText = t;
    }
    rockfallBadge.hidden = false;
  }

  // Fallen-tree indicator: main shows the trunk ahead with its
  // distance while approaching, and the pace to aim for past it
  // (fallenTrees.js). Guarded writes, like setRockfall.
  let lastFallenTreeText = null;
  function setFallenTree(text) {
    if (!fallenTreeBadge) return;
    if (text == null || text === '') {
      if (!fallenTreeBadge.hidden) fallenTreeBadge.hidden = true;
      lastFallenTreeText = null;
      return;
    }
    const t = String(text);
    if (t !== lastFallenTreeText) {
      fallenTreeBadge.textContent = t;
      lastFallenTreeText = t;
    }
    fallenTreeBadge.hidden = false;
  }

  // Ford indicator: main shows the crossing ahead with its distance
  // while approaching, and the pace to aim for plus the metres of
  // water still to wade while inside it (fords.js). Guarded writes,
  // like setRockfall.
  let lastFordText = null;
  function setFord(text) {
    if (!fordBadge) return;
    if (text == null || text === '') {
      if (!fordBadge.hidden) fordBadge.hidden = true;
      lastFordText = null;
      return;
    }
    const t = String(text);
    if (t !== lastFordText) {
      fordBadge.textContent = t;
      lastFordText = t;
    }
    fordBadge.hidden = false;
  }

  // Wind-blown-drift indicator: main shows the drift ahead with its
  // distance while approaching, and the pace to aim for plus the
  // metres of pile still to cross while in it (drifts.js). Guarded
  // writes, like setFord.
  let lastDriftText = null;
  function setDrift(text) {
    if (!driftBadge) return;
    if (text == null || text === '') {
      if (!driftBadge.hidden) driftBadge.hidden = true;
      lastDriftText = null;
      return;
    }
    const t = String(text);
    if (t !== lastDriftText) {
      driftBadge.textContent = t;
      lastDriftText = t;
    }
    driftBadge.hidden = false;
  }

  // Cattle-grid indicator: main shows the grid ahead with its
  // distance while approaching, and the pace to aim for plus the
  // metres of bars still to cross while rattling over it
  // (cattleGrids.js). Guarded, like setDrift.
  let lastCattleGridText = null;
  function setCattleGrid(text) {
    if (!cattleGridBadge) return;
    if (text == null || text === '') {
      if (!cattleGridBadge.hidden) cattleGridBadge.hidden = true;
      lastCattleGridText = null;
      return;
    }
    const t = String(text);
    if (t !== lastCattleGridText) {
      cattleGridBadge.textContent = t;
      lastCattleGridText = t;
    }
    cattleGridBadge.hidden = false;
  }

  // Speed-hump indicator: main shows the hump ahead with its
  // distance while approaching, and the pace to aim for plus the
  // metres of ridge still to cross while on it (speedHumps.js).
  // Guarded, like setCattleGrid.
  let lastSpeedHumpText = null;
  function setSpeedHump(text) {
    if (!speedHumpBadge) return;
    if (text == null || text === '') {
      if (!speedHumpBadge.hidden) speedHumpBadge.hidden = true;
      lastSpeedHumpText = null;
      return;
    }
    const t = String(text);
    if (t !== lastSpeedHumpText) {
      speedHumpBadge.textContent = t;
      lastSpeedHumpText = t;
    }
    speedHumpBadge.hidden = false;
  }

  // Speed-camera indicator: main shows the van ahead with its
  // distance while approaching, and the limit to aim for while in
  // its sights (speedCameras.js). Guarded, like setSpeedHump.
  let lastSpeedCameraText = null;
  function setSpeedCamera(text) {
    if (!speedCameraBadge) return;
    if (text == null || text === '') {
      if (!speedCameraBadge.hidden) speedCameraBadge.hidden = true;
      lastSpeedCameraText = null;
      return;
    }
    const t = String(text);
    if (t !== lastSpeedCameraText) {
      speedCameraBadge.textContent = t;
      lastSpeedCameraText = t;
    }
    speedCameraBadge.hidden = false;
  }

  // Balloon indicator: main names the balloon ahead with its
  // distance while approaching, and calls the overhead pass
  // (balloons.js). Guarded, like setSpeedCamera.
  let lastBalloonText = null;
  function setBalloon(text) {
    if (!balloonBadge) return;
    if (text == null || text === '') {
      if (!balloonBadge.hidden) balloonBadge.hidden = true;
      lastBalloonText = null;
      return;
    }
    const t = String(text);
    if (t !== lastBalloonText) {
      balloonBadge.textContent = t;
      lastBalloonText = t;
    }
    balloonBadge.hidden = false;
  }

  // Rainbow indicator: main names the bow ahead with its distance
  // to the plane while approaching, and calls the through-pass
  // (rainbows.js). Guarded, like setBalloon.
  let lastRainbowText = null;
  function setRainbow(text) {
    if (!rainbowBadge) return;
    if (text == null || text === '') {
      if (!rainbowBadge.hidden) rainbowBadge.hidden = true;
      lastRainbowText = null;
      return;
    }
    const t = String(text);
    if (t !== lastRainbowText) {
      rainbowBadge.textContent = t;
      lastRainbowText = t;
    }
    rainbowBadge.hidden = false;
  }

  // Aurora indicator: main names the display ahead with its
  // distance to the near edge, and calls the overhead stretch
  // with the metres still to clear (aurora.js). Guarded, like
  // setRainbow.
  let lastAuroraText = null;
  function setAurora(text) {
    if (!auroraBadge) return;
    if (text == null || text === '') {
      if (!auroraBadge.hidden) auroraBadge.hidden = true;
      lastAuroraText = null;
      return;
    }
    const t = String(text);
    if (t !== lastAuroraText) {
      auroraBadge.textContent = t;
      lastAuroraText = t;
    }
    auroraBadge.hidden = false;
  }

  // Firefly indicator: main names the swarm ahead with its
  // distance to the near edge, and calls the stretch with the
  // metres still to drift through (fireflies.js). Guarded, like
  // setAurora.
  let lastFireflyText = null;
  function setFireflies(text) {
    if (!fireflyBadge) return;
    if (text == null || text === '') {
      if (!fireflyBadge.hidden) fireflyBadge.hidden = true;
      lastFireflyText = null;
      return;
    }
    const t = String(text);
    if (t !== lastFireflyText) {
      fireflyBadge.textContent = t;
      lastFireflyText = t;
    }
    fireflyBadge.hidden = false;
  }

  // Waystone indicator: main names the next stone ahead with its
  // side and distance, steers the car in as it closes, and calls
  // the find (waystones.js). Guarded, like setRainbow.
  let lastWaystoneText = null;
  function setWaystone(text) {
    if (!waystoneBadge) return;
    if (text == null || text === '') {
      if (!waystoneBadge.hidden) waystoneBadge.hidden = true;
      lastWaystoneText = null;
      return;
    }
    const t = String(text);
    if (t !== lastWaystoneText) {
      waystoneBadge.textContent = t;
      lastWaystoneText = t;
    }
    waystoneBadge.hidden = false;
  }

  // Sheep-crossing indicator: main names the flock ahead with its
  // distance while approaching, and calls the crossing while the file
  // is on the tarmac (sheepCrossings.js). Guarded, like setCattleGrid.
  let lastSheepText = null;
  function setSheep(text) {
    if (!sheepBadge) return;
    if (text == null || text === '') {
      if (!sheepBadge.hidden) sheepBadge.hidden = true;
      lastSheepText = null;
      return;
    }
    const t = String(text);
    if (t !== lastSheepText) {
      sheepBadge.textContent = t;
      lastSheepText = t;
    }
    sheepBadge.hidden = false;
  }

  // Farm-gate mud indicator: main shows it while the car is in a slick
  // with the pace to aim for, and names the next slick ahead otherwise
  // (mud.js). Guarded writes, like setSheep.
  let lastMudText = null;
  function setMud(text) {
    if (!mudBadge) return;
    if (text == null || text === '') {
      if (!mudBadge.hidden) mudBadge.hidden = true;
      lastMudText = null;
      return;
    }
    const t = String(text);
    if (t !== lastMudText) {
      mudBadge.textContent = t;
      lastMudText = t;
    }
    mudBadge.hidden = false;
  }

  // Diesel/oil-spill indicator: main shows it while the car is on a
  // spill with the pace to aim for, and names the next spill ahead
  // otherwise (oilSpills.js). Guarded writes, like setMud.
  let lastOilText = null;
  function setOil(text) {
    if (!oilBadge) return;
    if (text == null || text === '') {
      if (!oilBadge.hidden) oilBadge.hidden = true;
      lastOilText = null;
      return;
    }
    const t = String(text);
    if (t !== lastOilText) {
      oilBadge.textContent = t;
      lastOilText = t;
    }
    oilBadge.hidden = false;
  }

  // Hitchhiker indicator: main names the traveller ahead and their
  // destination, calls the pull-over stop beside the thumb, then
  // carries the passenger and the remaining ride on screen
  // (hitchhikers.js). Guarded writes, like setMud.
  let lastHitchhikerText = null;
  function setHitchhiker(text) {
    if (!hitchhikerBadge) return;
    if (text == null || text === '') {
      if (!hitchhikerBadge.hidden) hitchhikerBadge.hidden = true;
      lastHitchhikerText = null;
      return;
    }
    const t = String(text);
    if (t !== lastHitchhikerText) {
      hitchhikerBadge.textContent = t;
      lastHitchhikerText = t;
    }
    hitchhikerBadge.hidden = false;
  }

  // Broken-down-car indicator: main names the stranded car ahead with
  // its cause and passing pace, calls the pull-over stop beside the
  // bonnet-up car, and holds the helped readout after the stop lands
  // (breakdowns.js). Guarded writes, like setHitchhiker.
  let lastBreakdownText = null;
  function setBreakdown(text) {
    if (!breakdownBadge) return;
    if (text == null || text === '') {
      if (!breakdownBadge.hidden) breakdownBadge.hidden = true;
      lastBreakdownText = null;
      return;
    }
    const t = String(text);
    if (t !== lastBreakdownText) {
      breakdownBadge.textContent = t;
      lastBreakdownText = t;
    }
    breakdownBadge.hidden = false;
  }

  // Cyclist indicator: main names the next rider ahead with its pace
  // while approaching, so the slow leader on the verge is a person to
  // give room to, not a surprise (cyclists.js). Guarded, like setCattleGrid.
  let lastCyclistText = null;
  function setCyclist(text) {
    if (!cyclistBadge) return;
    if (text == null || text === '') {
      if (!cyclistBadge.hidden) cyclistBadge.hidden = true;
      lastCyclistText = null;
      return;
    }
    const t = String(text);
    if (t !== lastCyclistText) {
      cyclistBadge.textContent = t;
      lastCyclistText = t;
    }
    cyclistBadge.hidden = false;
  }

  // Emergency-vehicle indicator: main names the unit astern and the
  // metres to make way over while it closes (emergency.js). Guarded,
  // like setCyclist.
  let lastEmergencyText = null;
  function setEmergency(text) {
    if (!emergencyBadge) return;
    if (text == null || text === '') {
      if (!emergencyBadge.hidden) emergencyBadge.hidden = true;
      lastEmergencyText = null;
      return;
    }
    const t = String(text);
    if (t !== lastEmergencyText) {
      emergencyBadge.textContent = t;
      lastEmergencyText = t;
    }
    emergencyBadge.hidden = false;
  }

  // Bus indicator: main names the bus ahead and what its timetable is
  // doing (rolling, stopping, dwelling at the shelter) (buses.js).
  // Guarded, like setCyclist.
  let lastBusText = null;
  function setBus(text) {
    if (!busBadge) return;
    if (text == null || text === '') {
      if (!busBadge.hidden) busBadge.hidden = true;
      lastBusText = null;
      return;
    }
    const t = String(text);
    if (t !== lastBusText) {
      busBadge.textContent = t;
      lastBusText = t;
    }
    busBadge.hidden = false;
  }

  // Horse indicator: main names the horse and rider ahead with its
  // walking pace while approaching, so the slowest leader on the
  // road is slowed for in time (horses.js). Guarded, like setBus.
  let lastHorseText = null;
  function setHorse(text) {
    if (!horseBadge) return;
    if (text == null || text === '') {
      if (!horseBadge.hidden) horseBadge.hidden = true;
      lastHorseText = null;
      return;
    }
    const t = String(text);
    if (t !== lastHorseText) {
      horseBadge.textContent = t;
      lastHorseText = t;
    }
    horseBadge.hidden = false;
  }

  // Brake-fade indicator: main shows it while the discs run warm or
  // hot under repeated braking (brakeFade.js) — warm while the pedal
  // still bites in full, hot once the bite fades. Guarded, like setDrift.
  let lastBrakesText = null;
  function setBrakes(text) {
    if (!brakesBadge) return;
    if (text == null || text === '') {
      if (!brakesBadge.hidden) brakesBadge.hidden = true;
      lastBrakesText = null;
      return;
    }
    const t = String(text);
    if (t !== lastBrakesText) {
      brakesBadge.textContent = t;
      lastBrakesText = t;
    }
    brakesBadge.hidden = false;
  }

  // Cold-tyre indicator: main shows it while the rubber runs cold or
  // warming (tyreTemp.js) — cold at stone-cold, warming while honest
  // rolling brings it in. Guarded, like setBrakes.
  let lastTyresText = null;
  function setTyres(text) {
    if (!tyresBadge) return;
    if (text == null || text === '') {
      if (!tyresBadge.hidden) tyresBadge.hidden = true;
      lastTyresText = null;
      return;
    }
    const t = String(text);
    if (t !== lastTyresText) {
      tyresBadge.textContent = t;
      lastTyresText = t;
    }
    tyresBadge.hidden = false;
  }

  // Low-sun glare indicator: main shows it while driving into a low
  // bright sun washes the view out (sunGlare.js). Guarded, like setTyres.
  let lastGlareText = null;
  function setGlare(text) {
    if (!glareBadge) return;
    if (text == null || text === '') {
      if (!glareBadge.hidden) glareBadge.hidden = true;
      lastGlareText = null;
      return;
    }
    const t = String(text);
    if (t !== lastGlareText) {
      glareBadge.textContent = t;
      lastGlareText = t;
    }
    glareBadge.hidden = false;
  }

  // Glare wash overlay: main passes the smoothed glare strength (0..1)
  // and the sun's side of the view (−1 left … 1 right) every frame;
  // the bloom is centred toward that side, higher when the sun sits
  // low. Guarded writes — only touches the DOM when the picture moves.
  let lastWashOpacity = -1;
  let lastWashX = -1;
  let lastWashY = -1;
  function setGlareWash(strength, side) {
    if (!glareWash) return;
    const s = Number.isFinite(strength) ? Math.max(0, Math.min(1, strength)) : 0;
    const sd = Number.isFinite(side) ? Math.max(-1, Math.min(1, side)) : 0;
    // Bloom centre: sun side of the screen, a little above middle.
    const x = Math.round((50 + sd * 34) * 10) / 10;
    const y = 40;
    if (Math.abs(s - lastWashOpacity) < 0.005 && Math.abs(x - lastWashX) < 0.5 && y === lastWashY) return;
    lastWashOpacity = s;
    lastWashX = x;
    lastWashY = y;
    glareWash.style.opacity = s.toFixed(3);
    glareWash.style.setProperty('--glare-x', `${x}%`);
    glareWash.style.setProperty('--glare-y', `${y}%`);
  }

  // Oncoming-dazzle indicator: main shows it while an oncoming car's beam
  // is in the driver's eyes or the afterimage lingers (dazzle.js).
  // Guarded, like setGlare.
  let lastDazzleText = null;
  function setDazzle(text) {
    if (!dazzleBadge) return;
    if (text == null || text === '') {
      if (!dazzleBadge.hidden) dazzleBadge.hidden = true;
      lastDazzleText = null;
      return;
    }
    const t = String(text);
    if (t !== lastDazzleText) {
      dazzleBadge.textContent = t;
      lastDazzleText = t;
    }
    dazzleBadge.hidden = false;
  }

  // Dazzle wash overlay: main passes the lingering afterimage strength
  // (0..1) and the lamps' side of the view (−1 left … 1 right) every
  // frame; the cool bloom sits toward that side, just below eye line.
  // Guarded writes — only touches the DOM when the picture moves.
  let lastDazzleOpacity = -1;
  let lastDazzleX = -1;
  let lastDazzleY = -1;
  function setDazzleWash(strength, side) {
    if (!dazzleWash) return;
    const s = Number.isFinite(strength) ? Math.max(0, Math.min(1, strength)) : 0;
    const sd = Number.isFinite(side) ? Math.max(-1, Math.min(1, side)) : 0;
    const x = Math.round((50 + sd * 30) * 10) / 10;
    const y = 46;
    if (Math.abs(s - lastDazzleOpacity) < 0.005 && Math.abs(x - lastDazzleX) < 0.5 && y === lastDazzleY) return;
    lastDazzleOpacity = s;
    lastDazzleX = x;
    lastDazzleY = y;
    dazzleWash.style.opacity = s.toFixed(3);
    dazzleWash.style.setProperty('--dazzle-x', `${x}%`);
    dazzleWash.style.setProperty('--dazzle-y', `${y}%`);
  }

  // Windscreen-weather indicator: rain beading or snow settling on
  // the glass while the automatic wipers work (windscreen.js).
  // Guarded, like setGlare.
  let lastWindscreenText = null;
  function setWindscreen(text) {
    if (!windscreenBadge) return;
    if (text == null || text === '') {
      if (!windscreenBadge.hidden) windscreenBadge.hidden = true;
      lastWindscreenText = null;
      return;
    }
    const t = String(text);
    if (t !== lastWindscreenText) {
      windscreenBadge.textContent = t;
      lastWindscreenText = t;
    }
    windscreenBadge.hidden = false;
  }

  // Rain/snow on the glass overlay: main passes the windscreen.js
  // snapshot { coverage, kind, wiperAngleDeg, sweptAngleDeg, wiping }
  // plus whether a through-glass camera (hood/cockpit) is showing.
  // Droplets are fixed seeds with individual thresholds, so coverage
  // reads as more and more of them beading up; droplets inside the
  // sector the blade has swept this pass are drawn wiped-clear, and
  // the blade itself sweeps across the bottom of the view. Redraws
  // are skipped when the picture has not moved. Guarded throughout.
  const glassDrops = (() => {
    let s = 987654321;
    const rnd = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    return Array.from({ length: 230 }, () => ({
      x: 0.02 + rnd() * 0.96,
      y: 0.03 + rnd() * 0.94,
      r: 0.7 + rnd() * 1.9,
      t: rnd(),
    }));
  })();
  let lastGlassKey = '';
  function setRainGlass(snap, visible) {
    if (!rainGlass || !rainGlass.getContext) return;
    let ctx = null;
    try { ctx = rainGlass.getContext('2d'); } catch { ctx = null; }
    if (!ctx) return;
    const coverage = snap && Number.isFinite(snap.coverage)
      ? Math.max(0, Math.min(1, snap.coverage)) : 0;
    const wiping = !!(snap && snap.wiping);
    const grime = snap && Number.isFinite(snap.grime)
      ? Math.max(0, Math.min(1, snap.grime)) : 0;
    const washing = !!(snap && snap.washing);
    const show = !!visible && (coverage > 0.01 || wiping || grime > 0.01 || washing);
    if (!show) {
      if (lastGlassKey !== 'off') {
        lastGlassKey = 'off';
        ctx.clearRect(0, 0, rainGlass.width, rainGlass.height);
      }
      return;
    }
    const angle = Number.isFinite(snap.wiperAngleDeg) ? snap.wiperAngleDeg : -55;
    const swept = Number.isFinite(snap.sweptAngleDeg) ? snap.sweptAngleDeg : angle;
    const kind = snap.kind === 'snow' ? 'snow' : 'rain';
    const key = `${Math.round(coverage * 200)}|${Math.round(grime * 200)}|${washing ? 1 : 0}|${Math.round(angle)}|${Math.round(swept)}|${kind}|${window.innerWidth}x${window.innerHeight}`;
    if (key === lastGlassKey) return;
    lastGlassKey = key;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const W = Math.round(window.innerWidth * dpr);
    const H = Math.round(window.innerHeight * dpr);
    if (rainGlass.width !== W || rainGlass.height !== H) {
      rainGlass.width = W;
      rainGlass.height = H;
    }
    ctx.clearRect(0, 0, W, H);
    // Two wiper pivots low on the glass, blades parked to the left.
    const pivots = [
      { x: W * 0.30, y: H * 1.10 },
      { x: W * 0.70, y: H * 1.10 },
    ];
    const armLen = H * 0.46;
    const inSweptSector = (x, y) => {
      for (const p of pivots) {
        const dx = x - p.x;
        const dyUp = p.y - y;
        if (dyUp <= 0) continue;
        if (Math.hypot(dx, dyUp) > armLen * 1.25) continue;
        const deg = Math.atan2(dx, dyUp) * 180 / Math.PI;
        if (deg >= -55 && deg <= swept) return true;
      }
      return false;
    };
    // Road grime film (windscreen.js): tan mottling laid over the
    // glass in proportion to the build-up — densest where spray
    // lands, and thinned inside the sector the blade has swept.
    if (grime > 0.01) {
      for (let i = 0; i < glassDrops.length; i++) {
        const d = glassDrops[i];
        if (d.t >= grime) continue;
        const x = d.x * W;
        const y = d.y * H;
        const cleared = swept > -55 && inSweptSector(x, y);
        const a = (cleared ? 0.10 : 0.34) * grime * (0.5 + d.t * 0.7);
        const r = d.r * dpr * 7 * (1 + d.t);
        ctx.fillStyle = d.t > 0.66
          ? `rgba(96,78,48,${a.toFixed(3)})`
          : `rgba(128,106,66,${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * 0.62, d.t * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const d of glassDrops) {
      if (d.t >= coverage) continue;
      const x = d.x * W;
      const y = d.y * H;
      const cleared = swept > -55 && inSweptSector(x, y);
      const a = cleared ? 0.12 : 0.55 + d.t * 0.45;
      const r = d.r * dpr * (kind === 'snow' ? 2.1 : 1.35);
      if (kind === 'snow') {
        ctx.fillStyle = `rgba(248,251,255,${(a * 0.75).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(12,22,34,${(a * 0.35).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y + r * 0.35, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(205,228,250,${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x - r * 0.15, y - r * 0.2, r * 0.72, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // The blades themselves, sweeping from their park position.
    if (wiping || coverage > 0.03 || washing) {
      const rad = angle * Math.PI / 180;
      ctx.strokeStyle = 'rgba(14,17,21,0.72)';
      ctx.lineCap = 'round';
      for (const p of pivots) {
        const ex = p.x + Math.sin(rad) * armLen;
        const ey = p.y - Math.cos(rad) * armLen;
        ctx.lineWidth = Math.max(1.5, H * 0.0035);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        // Blade: a short bar across the arm tip, perpendicular to it.
        const bx = Math.cos(rad) * H * 0.13;
        const by = Math.sin(rad) * H * 0.13;
        ctx.lineWidth = Math.max(2, H * 0.006);
        ctx.beginPath();
        ctx.moveTo(ex - bx, ey - by);
        ctx.lineTo(ex + bx, ey + by);
        ctx.stroke();
      }
    }
  }

  // Journey-milestone indicator: main shows it briefly (with the place
  // name or kilometre count) when a milestone is crossed (journey.js),
  // then passes null. Guarded writes, like setPuddle.
  let lastJourneyText = null;
  function setJourney(text) {
    if (!journeyBadge) return;
    if (text == null || text === '') {
      if (!journeyBadge.hidden) journeyBadge.hidden = true;
      lastJourneyText = null;
      return;
    }
    const t = String(text);
    if (t !== lastJourneyText) {
      journeyBadge.textContent = t;
      lastJourneyText = t;
    }
    journeyBadge.hidden = false;
  }

  // Upcoming-bend speed advisory: main shows it while the car is faster
  // than the bend ahead recommends (curveAdvisory.js), text naming the
  // bend direction and recommended speed. Guarded writes, like setJourney.
  let lastCurveText = null;
  function setCurve(text) {
    if (!curveBadge) return;
    if (text == null || text === '') {
      if (!curveBadge.hidden) curveBadge.hidden = true;
      lastCurveText = null;
      return;
    }
    const t = String(text);
    if (t !== lastCurveText) {
      curveBadge.textContent = t;
      lastCurveText = t;
    }
    curveBadge.hidden = false;
  }

  // Wildlife warning: main shows it while a herd grazes inside the watch
  // horizon or scatters across the verge (wildlife.js). Guarded, like setCurve.
  let lastWildlifeText = null;
  function setWildlife(text) {
    if (!wildlifeBadge) return;
    if (text == null || text === '') {
      if (!wildlifeBadge.hidden) wildlifeBadge.hidden = true;
      lastWildlifeText = null;
      return;
    }
    const t = String(text);
    if (t !== lastWildlifeText) {
      wildlifeBadge.textContent = t;
      lastWildlifeText = t;
    }
    wildlifeBadge.hidden = false;
  }

  // Average-speed-check warning/result: main shows the approach limit,
  // the running over-limit average, then the finish result briefly.
  // Guarded writes, like setWildlife — main calls this every frame.
  let lastSpeedZoneText = null;
  function setSpeedZone(text) {
    if (!speedBadge) return;
    if (text == null || text === '') {
      if (!speedBadge.hidden) speedBadge.hidden = true;
      lastSpeedZoneText = null;
      return;
    }
    const t = String(text);
    if (t !== lastSpeedZoneText) {
      speedBadge.textContent = t;
      lastSpeedZoneText = t;
    }
    speedBadge.hidden = false;
  }

  // Roadworks warning: main shows the signed temporary limit with its
  // distance while approaching a site, then names the site while
  // inside it. Guarded writes, like setSpeedZone — main calls this
  // every frame.
  let lastRoadworksText = null;
  function setRoadworks(text) {
    if (!roadworksBadge) return;
    if (text == null || text === '') {
      if (!roadworksBadge.hidden) roadworksBadge.hidden = true;
      lastRoadworksText = null;
      return;
    }
    const t = String(text);
    if (t !== lastRoadworksText) {
      roadworksBadge.textContent = t;
      lastRoadworksText = t;
    }
    roadworksBadge.hidden = false;
  }

  // Fog bank warning: main shows the murk ahead with its distance, then
  // the visibility and pace to aim for while inside it (fogBanks.js).
  // Guarded writes, like setRoadworks — main calls this every frame.
  let lastFogText = null;
  function setFog(text) {
    if (!fogBadge) return;
    if (text == null || text === '') {
      if (!fogBadge.hidden) fogBadge.hidden = true;
      lastFogText = null;
      return;
    }
    const t = String(text);
    if (t !== lastFogText) {
      fogBadge.textContent = t;
      lastFogText = t;
    }
    fogBadge.hidden = false;
  }

  // Hailstorm warning: main shows the cell ahead with its distance,
  // then the stone size and pace to aim for while inside it
  // (hailstorms.js). Guarded writes, like setFog.
  let lastHailText = null;
  function setHail(text) {
    if (!hailBadge) return;
    if (text == null || text === '') {
      if (!hailBadge.hidden) hailBadge.hidden = true;
      lastHailText = null;
      return;
    }
    const t = String(text);
    if (t !== lastHailText) {
      hailBadge.textContent = t;
      lastHailText = t;
    }
    hailBadge.hidden = false;
  }

  // Dust devil warning: main shows the funnel ahead with its
  // distance while it spins on its verge, then the pace to aim for
  // while it crosses (dustDevils.js). Guarded writes, like setHail.
  let lastDustDevilText = null;
  function setDustDevil(text) {
    if (!dustDevilBadge) return;
    if (text == null || text === '') {
      if (!dustDevilBadge.hidden) dustDevilBadge.hidden = true;
      lastDustDevilText = null;
      return;
    }
    const t = String(text);
    if (t !== lastDustDevilText) {
      dustDevilBadge.textContent = t;
      lastDustDevilText = t;
    }
    dustDevilBadge.hidden = false;
  }

  // Scenic viewpoint notice: main shows the named pull-out ahead with
  // its distance, invites the stop while alongside, and rests on the
  // parked-arrival text while pulled in (viewpoints.js). Guarded
  // writes, like setFog — main calls this every frame.
  let lastViewpointText = null;
  function setViewpoint(text) {
    if (!viewpointBadge) return;
    if (text == null || text === '') {
      if (!viewpointBadge.hidden) viewpointBadge.hidden = true;
      lastViewpointText = null;
      return;
    }
    const t = String(text);
    if (t !== lastViewpointText) {
      viewpointBadge.textContent = t;
      lastViewpointText = t;
    }
    viewpointBadge.hidden = false;
  }

  // Level-crossing notice: main shows the crossing ahead with its
  // distance in clear air, then WAIT / TRAIN PASSING while the
  // barriers are down (railCrossings.js). Guarded writes, like
  // setViewpoint — main calls this every frame.
  let lastRailText = null;
  function setRailCrossing(text) {
    if (!railBadge) return;
    if (text == null || text === '') {
      if (!railBadge.hidden) railBadge.hidden = true;
      lastRailText = null;
      return;
    }
    const t = String(text);
    if (t !== lastRailText) {
      railBadge.textContent = t;
      lastRailText = t;
    }
    railBadge.hidden = false;
  }

  // Toll-plaza notice: main shows the plaza ahead with its distance,
  // then the paying-at-the-window and gate-opening beats while the
  // arm works (tolls.js). Guarded writes, like setRailCrossing.
  let lastTollText = null;
  function setToll(text) {
    if (!tollBadge) return;
    if (text == null || text === '') {
      if (!tollBadge.hidden) tollBadge.hidden = true;
      lastTollText = null;
      return;
    }
    const t = String(text);
    if (t !== lastTollText) {
      tollBadge.textContent = t;
      lastTollText = t;
    }
    tollBadge.hidden = false;
  }

  // Tunnel notice: main shows the named bore ahead with its distance,
  // then the signed pace and the metres to daylight while inside it
  // (tunnels.js). Guarded writes, like setRailCrossing — main calls
  // this every frame.
  let lastTunnelText = null;
  function setTunnel(text) {
    if (!tunnelBadge) return;
    if (text == null || text === '') {
      if (!tunnelBadge.hidden) tunnelBadge.hidden = true;
      lastTunnelText = null;
      return;
    }
    const t = String(text);
    if (t !== lastTunnelText) {
      tunnelBadge.textContent = t;
      lastTunnelText = t;
    }
    tunnelBadge.hidden = false;
  }

  // Bridge notice: main shows the named span ahead with its distance,
  // then the signed pace and the metres to solid ground while on deck
  // (bridges.js). Guarded writes, like setTunnel — main calls this
  // every frame.
  let lastBridgeText = null;
  function setBridge(text) {
    if (!bridgeBadge) return;
    if (text == null || text === '') {
      if (!bridgeBadge.hidden) bridgeBadge.hidden = true;
      lastBridgeText = null;
      return;
    }
    const t = String(text);
    if (t !== lastBridgeText) {
      bridgeBadge.textContent = t;
      lastBridgeText = t;
    }
    bridgeBadge.hidden = false;
  }

  // Headlight-beam notice: main shows the chosen setting briefly on a
  // change and keeps "auto-dipped" up while main beam is dipped out for
  // traffic (headlightBeam.js). Guarded writes, like setBridge.
  let lastBeamText = null;
  function setBeam(text) {
    if (!beamBadge) return;
    if (text == null || text === '') {
      if (!beamBadge.hidden) beamBadge.hidden = true;
      lastBeamText = null;
      return;
    }
    const t = String(text);
    if (t !== lastBeamText) {
      beamBadge.textContent = t;
      lastBeamText = t;
    }
    beamBadge.hidden = false;
  }

  // Manual-gearbox notice: main names the held gear while manual
  // shifting is selected (and says when an assist is driving the box
  // instead). Guarded writes, like setBeam.
  let lastGearboxText = null;
  function setGearbox(text) {
    if (!gearboxBadge) return;
    if (text == null || text === '') {
      if (!gearboxBadge.hidden) gearboxBadge.hidden = true;
      lastGearboxText = null;
      return;
    }
    const t = String(text);
    if (t !== lastGearboxText) {
      gearboxBadge.textContent = t;
      lastGearboxText = t;
    }
    gearboxBadge.hidden = false;
  }

  // Landmark notice: main shows the named silhouette on the horizon
  // ahead with its distance, then rests its name while abeam
  // (landmarks.js). Guarded writes, like setBeam.
  let lastLandmarkText = null;
  function setLandmark(text) {
    if (!landmarkBadge) return;
    if (text == null || text === '') {
      if (!landmarkBadge.hidden) landmarkBadge.hidden = true;
      lastLandmarkText = null;
      return;
    }
    const t = String(text);
    if (t !== lastLandmarkText) {
      landmarkBadge.textContent = t;
      lastLandmarkText = t;
    }
    landmarkBadge.hidden = false;
  }

  // Village notice: main shows the named village and its signed pace
  // ahead, then the pace and metres to the far end while inside —
  // escalating to PEDESTRIANS CROSSING at the zebra (villages.js).
  // Guarded writes, like setLandmark — main calls this every frame.
  let lastVillageText = null;
  function setVillage(text) {
    if (!villageBadge) return;
    if (text == null || text === '') {
      if (!villageBadge.hidden) villageBadge.hidden = true;
      lastVillageText = null;
      return;
    }
    const t = String(text);
    if (t !== lastVillageText) {
      villageBadge.textContent = t;
      lastVillageText = t;
    }
    villageBadge.hidden = false;
  }

  // ---- Screens -------------------------------------------------------------------
  function showStart(seedCode) {
    if (pauseScreen) pauseScreen.hidden = true;
    if (root) {
      root.classList.remove('is-paused');
      root.classList.remove('is-driving');
    }
    if (startScreen) startScreen.hidden = false;
    if (seedCode !== undefined && seedCode !== null) setSeedCode(seedCode);
  }

  function hideStart() {
    if (startScreen) startScreen.hidden = true;
    if (root) root.classList.add('is-driving');
  }

  function setPauseStats(text) {
    if (pauseStats) pauseStats.textContent = text == null ? '' : String(text);
  }

  function showPause(visible, stats) {
    const show = visible === undefined ? true : !!visible;
    if (pauseScreen) pauseScreen.hidden = !show;
    if (root) root.classList.toggle('is-paused', show);
    if (stats !== undefined) setPauseStats(stats);
  }

  function setHUDVisible(visible) {
    const show = visible === undefined ? true : !!visible;
    if (hud) hud.hidden = !show;
    // hud-hidden also hides the touch controls (see style.css).
    if (root) root.classList.toggle('hud-hidden', !show);
  }

  // ---- Initial state ---------------------------------------------------------------
  // Gauge ticks: 13 ticks over 240°, labels every quarter of the dial.
  if (gaugeTicks && typeof document.createElementNS === 'function') {
    const NS = 'http://www.w3.org/2000/svg';
    for (let i = 0; i <= 12; i++) {
      const a = ((-120 + i * 20) * Math.PI) / 180;
      const sin = Math.sin(a), cos = Math.cos(a);
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', String(60 + 37 * sin));
      line.setAttribute('y1', String(60 - 37 * cos));
      line.setAttribute('x2', String(60 + 43 * sin));
      line.setAttribute('y2', String(60 - 43 * cos));
      line.setAttribute('stroke', 'rgba(255,255,255,0.5)');
      line.setAttribute('stroke-width', i % 3 === 0 ? '2' : '1');
      gaugeTicks.appendChild(line);
      if (i % 3 === 0) {
        const text = document.createElementNS(NS, 'text');
        text.setAttribute('x', String(60 + 29 * sin));
        text.setAttribute('y', String(63 - 29 * cos));
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('font-size', '8.5');
        text.setAttribute('fill', 'rgba(255,255,255,0.75)');
        text.textContent = String(Math.round((280 * i) / 12));
        gaugeTicks.appendChild(text);
      }
    }
  }
  FACTOR_KEYS.forEach(syncFactorOutput);
  DRIVING_SLIDERS.forEach(([key]) => syncDrivingOutput(key));
  VOLUME_KEYS.forEach(syncVolumeOutput);
  syncMute();
  setActiveTab(null);

  return ui;
}
