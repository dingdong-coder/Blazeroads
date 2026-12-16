// Blazeroads UI — createUI() per src/contracts.js.
// index.html owns the markup; this module wires it and exposes the
// imperative setters main.js drives every frame / on state changes.
import './style.css';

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
    ['world', 'style', 'vehicle', 'settings'].forEach((panelName) => {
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
    const gearText = g === -1 ? 'R' : g === 0 ? 'N' : String(Math.max(1, Math.min(9, g || 1)));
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
  VOLUME_KEYS.forEach(syncVolumeOutput);
  syncMute();
  setActiveTab(null);

  return ui;
}
