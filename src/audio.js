// Blazeroads — synthesised audio (Web Audio, no assets).
// Graph: engineFilter/engineGain, windGain, tyreGain -> master -> destination.
// The context is created lazily by unlock() (call from a user gesture); a
// one-time pointerdown/keydown listener also unlocks/resumes. With no
// AudioContext (headless) every method is a safe no-op.

function clamp01(v) {
  if (typeof v !== 'number' || Number.isNaN(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function createAudio() {
  let ctx = null;
  let master = null;
  let tunnelFilter = null; // master -> tunnelFilter -> destination (tunnels.js muffle)
  let pendingTunnelDepth = 0;
  let lastTunnelFreq = -1;
  let engineFilter = null;
  let engineGain = null;
  let oscSaw = null;
  let oscSub = null;
  let subGain = null;
  let windGain = null;
  let tyreLP = null;
  let tyreBP = null;
  let tyreGain = null;
  let noiseBuffer = null;
  let windSrc = null;
  let tyreSrc = null;
  let passSrc = null;
  let passFilter = null;
  let passGain = null;
  let hornOscA = null;
  let hornOscB = null;
  let hornGain = null;
  let bumpSrc = null;
  let bumpGain = null;
  let rumbleSrc = null;
  let rumbleGain = null;
  let lastRumbleGain = 0;
  let rumbleStrength = 0;
  // Level crossing (railCrossings.js): looping rumble under a passing
  // train, its two-tone horn on approach, and struck bells while the
  // barriers fall — all driven per frame by setRailCrossing().
  let railSrc = null;
  let railGain = null;
  let railHornGain = null;
  let lastRailGain = 0;
  let lastRailHornGain = 0;
  let railTrainLevel = 0;
  let railHornOn = false;
  let railBellParity = null;
  // Natural soundscape (ambience.js): persistent cricket/rain beds plus
  // sparsely scheduled one-shot bird phrases and offworld chimes.
  let cricketOsc = null;
  let cricketLfo = null;
  let cricketGain = null;
  let rainSrc = null;
  let rainGain = null;
  let ambienceGain = null;
  let lastCricketGain = -1;
  let lastRainGain = -1;
  let lastAmbienceBus = -1;
  let ambBirdLevel = 0;
  let ambChimeLevel = 0;
  let nextAmbientNoteAt = 0;
  let hornOn = false;
  let lastHornGain = 0;
  // Windscreen washer (windscreen.js): a looping hiss of sprayed
  // water, silent until setWasher(true) while the button is held.
  let washerSrc = null;
  let washerGain = null;
  let washerOn = false;
  let lastWasherGain = 0;
  // Emergency siren (emergency.js): a wailing two-tone oscillator whose
  // level follows the unit's urgency as it closes from astern.
  let sirenOsc = null;
  let sirenGain = null;
  let emergencyLevel = 0;
  let lastSirenGain = -1;

  const vols = { master: 0.8, engine: 0.7, wind: 0.6, tyre: 0.6 };
  let muted = false;
  let disposed = false;

  // Latest requested state (kept even before the context exists, so build
  // can seed the graph from it).
  let pendingFreq = 55;
  let pendingFilter = 400;
  let rawEngine = 0;
  let rawWind = 0;
  let rawTyre = 0;
  let storedSurface = 'road';
  let screechActive = false;

  // Last values sent to AudioParams; setEngine only re-sends on change.
  let lastFreq = -1e9;
  let lastFilter = -1e9;
  let lastEngineGain = -1e9;
  let lastWindGain = -1e9;
  let lastTyreGain = -1e9;
  let lastMaster = -1e9;
  let lastTyreBP = -1e9;
  let lastTyreLP = -1e9;
  let lastTyreRate = -1e9;
  let appliedSurface = null;
  let appliedScreech = false;

  // Tyre timbre targets, resolved by tyreParams().
  let tgtTyreBP = 900;
  let tgtTyreLP = 7000;
  let tgtTyreRate = 0.85;

  function tyreParams() {
    if (storedSurface === 'offroad') {
      tgtTyreBP = 900;
      tgtTyreLP = 500;
      tgtTyreRate = 0.7;
    } else if (storedSurface === 'snow') {
      tgtTyreBP = 700;
      tgtTyreLP = 3500;
      tgtTyreRate = 0.95;
    } else if (storedSurface === 'wet') {
      // Standing water under the tyres (puddles.js): a bright hiss-splash
      // band well above the dry-road tyre tone.
      tgtTyreBP = 1500;
      tgtTyreLP = 6500;
      tgtTyreRate = 1.0;
    } else {
      tgtTyreBP = 900;
      tgtTyreLP = 7000;
      tgtTyreRate = 0.85;
    }
    if (screechActive) tgtTyreBP = 1600;
  }

  function applyMaster() {
    if (!ctx || !master) return;
    const target = muted ? 0 : vols.master;
    if (Math.abs(target - lastMaster) > 0.001) {
      master.gain.setTargetAtTime(target, ctx.currentTime, 0.03);
      lastMaster = target;
    }
  }

  function applyGains() {
    if (!ctx) return;
    const now = ctx.currentTime;
    const tEngine = rawEngine * vols.engine;
    if (Math.abs(tEngine - lastEngineGain) > 0.003) {
      engineGain.gain.setTargetAtTime(tEngine, now, 0.045);
      lastEngineGain = tEngine;
    }
    const tWind = rawWind * vols.wind;
    if (Math.abs(tWind - lastWindGain) > 0.003) {
      windGain.gain.setTargetAtTime(tWind, now, 0.05);
      lastWindGain = tWind;
    }
    const tTyre = rawTyre * vols.tyre;
    if (Math.abs(tTyre - lastTyreGain) > 0.003) {
      tyreGain.gain.setTargetAtTime(tTyre, now, 0.045);
      lastTyreGain = tTyre;
    }
    applyRumble();
    applyRail();
    // The soundscape rides half the wind volume (it is outside-the-car
    // sound), floored so a silent wind slider never mutes the world
    // entirely — the master volume still governs audibility.
    if (ambienceGain) {
      const bus = 0.5 + 0.5 * vols.wind;
      if (Math.abs(bus - lastAmbienceBus) > 0.003) {
        ambienceGain.gain.setTargetAtTime(bus, now, 0.05);
        lastAmbienceBus = bus;
      }
    }
  }

  // The train is outside-the-car sound: it rides the wind volume, and
  // is silenced outright while muted (setRailCrossing feeds levels).
  function applyRail() {
    if (!ctx || !railGain || !railHornGain) return;
    const now = ctx.currentTime;
    const tTrain = muted ? 0 : 0.5 * clamp01(railTrainLevel) * (0.35 + 0.65 * vols.wind);
    if (Math.abs(tTrain - lastRailGain) > 0.002) {
      railGain.gain.setTargetAtTime(tTrain, now, 0.08);
      lastRailGain = tTrain;
    }
    const tHorn = muted || !railHornOn ? 0 : 0.11 * (0.35 + 0.65 * vols.wind);
    if (Math.abs(tHorn - lastRailHornGain) > 0.002) {
      railHornGain.gain.setTargetAtTime(tHorn, now, 0.06);
      lastRailHornGain = tHorn;
    }
  }

  // One struck crossing bell: a bright inharmonic ping, gone in ~0.3 s.
  function strikeRailBell() {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    try {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 1180;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.045 * (0.4 + 0.6 * vols.wind), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3200;
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + 0.3);
    } catch (e) { /* param scheduling unavailable headless */ }
  }

  // Shoulder rumble rides the tyre volume: it is tyre noise, sharpened.
  function applyRumble() {
    if (!ctx || !rumbleGain) return;
    const target = muted ? 0 : 0.55 * clamp01(rumbleStrength) * vols.tyre;
    if (Math.abs(target - lastRumbleGain) > 0.002) {
      rumbleGain.gain.setTargetAtTime(target, ctx.currentTime, 0.035);
      lastRumbleGain = target;
    }
  }

  function applyEngineTone() {
    if (!ctx) return;
    const now = ctx.currentTime;
    if (Math.abs(pendingFreq - lastFreq) > 0.6) {
      oscSaw.frequency.setTargetAtTime(pendingFreq, now, 0.05);
      oscSub.frequency.setTargetAtTime(pendingFreq, now, 0.05);
      lastFreq = pendingFreq;
    }
    if (Math.abs(pendingFilter - lastFilter) > 6) {
      engineFilter.frequency.setTargetAtTime(pendingFilter, now, 0.05);
      lastFilter = pendingFilter;
    }
  }

  // Tyre filter/rate only change on a surface or screech-category change.
  function applyTyreTimbre() {
    if (!ctx) return;
    tyreParams();
    const now = ctx.currentTime;
    if (Math.abs(tgtTyreBP - lastTyreBP) > 1) {
      tyreBP.frequency.setTargetAtTime(tgtTyreBP, now, 0.06);
      lastTyreBP = tgtTyreBP;
    }
    if (Math.abs(tgtTyreLP - lastTyreLP) > 1) {
      tyreLP.frequency.setTargetAtTime(tgtTyreLP, now, 0.06);
      lastTyreLP = tgtTyreLP;
    }
    if (Math.abs(tgtTyreRate - lastTyreRate) > 0.001) {
      tyreSrc.playbackRate.setTargetAtTime(tgtTyreRate, now, 0.06);
      lastTyreRate = tgtTyreRate;
    }
    appliedSurface = storedSurface;
    appliedScreech = screechActive;
  }

  function build() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();

      master = ctx.createGain();
      master.gain.value = muted ? 0 : vols.master;
      lastMaster = master.gain.value;
      // Tunnel muffle sits on the master bus: open (18 kHz) in daylight,
      // closing toward 650 Hz deep in a bore so engine, wind and tyre
      // all go quiet and enclosed at once (setTunnel drives it).
      tunnelFilter = ctx.createBiquadFilter();
      tunnelFilter.type = 'lowpass';
      tunnelFilter.Q.value = 0.4;
      tunnelFilter.frequency.value = tunnelFreqFor(pendingTunnelDepth);
      lastTunnelFreq = tunnelFilter.frequency.value;
      master.connect(tunnelFilter);
      tunnelFilter.connect(ctx.destination);

      // Engine: saw + sub-octave square -> lowpass -> engineGain.
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = pendingFilter;
      engineFilter.Q.value = 0.7;
      lastFilter = pendingFilter;

      engineGain = ctx.createGain();
      engineGain.gain.value = rawEngine * vols.engine;
      lastEngineGain = engineGain.gain.value;

      oscSaw = ctx.createOscillator();
      oscSaw.type = 'sawtooth';
      oscSaw.frequency.value = pendingFreq;
      oscSub = ctx.createOscillator();
      oscSub.type = 'square';
      oscSub.frequency.value = pendingFreq;
      oscSub.detune.value = -1205;
      subGain = ctx.createGain();
      subGain.gain.value = 0.45;
      lastFreq = pendingFreq;

      oscSaw.connect(engineFilter);
      oscSub.connect(subGain);
      subGain.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      oscSaw.start();
      oscSub.start();

      // Shared 2 s white-noise buffer for wind and tyre.
      const len = Math.floor(ctx.sampleRate * 2);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      // Wind: noise -> bandpass 400 Hz Q0.6 -> windGain.
      windSrc = ctx.createBufferSource();
      windSrc.buffer = noiseBuffer;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 400;
      windFilter.Q.value = 0.6;
      windGain = ctx.createGain();
      windGain.gain.value = rawWind * vols.wind;
      lastWindGain = windGain.gain.value;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSrc.start();

      // Tyre: noise -> lowpass -> bandpass -> tyreGain.
      tyreParams();
      tyreSrc = ctx.createBufferSource();
      tyreSrc.buffer = noiseBuffer;
      tyreSrc.loop = true;
      tyreSrc.playbackRate.value = tgtTyreRate;
      lastTyreRate = tgtTyreRate;
      tyreLP = ctx.createBiquadFilter();
      tyreLP.type = 'lowpass';
      tyreLP.frequency.value = tgtTyreLP;
      tyreLP.Q.value = 0.7;
      lastTyreLP = tgtTyreLP;
      tyreBP = ctx.createBiquadFilter();
      tyreBP.type = 'bandpass';
      tyreBP.frequency.value = tgtTyreBP;
      tyreBP.Q.value = 1;
      lastTyreBP = tgtTyreBP;
      tyreGain = ctx.createGain();
      tyreGain.gain.value = rawTyre * vols.tyre;
      lastTyreGain = tyreGain.gain.value;
      tyreSrc.connect(tyreLP);
      tyreLP.connect(tyreBP);
      tyreBP.connect(tyreGain);
      tyreGain.connect(master);
      tyreSrc.start();
      appliedSurface = storedSurface;
      appliedScreech = screechActive;

      // Passing rush: a looping noise source through a swept bandpass,
      // silent until whoosh() envelopes its gain for one pass-by.
      passSrc = ctx.createBufferSource();
      passSrc.buffer = noiseBuffer;
      passSrc.loop = true;
      passFilter = ctx.createBiquadFilter();
      passFilter.type = 'bandpass';
      passFilter.frequency.value = 900;
      passFilter.Q.value = 0.9;
      passGain = ctx.createGain();
      passGain.gain.value = 0;
      passSrc.connect(passFilter);
      passFilter.connect(passGain);
      passGain.connect(master);
      passSrc.start();

      // Horn: dual saw tones (400 + 500 Hz, the classic two-tone car horn)
      // through a lowpass into hornGain, silent until setHorn(true).
      hornGain = ctx.createGain();
      hornGain.gain.value = 0;
      lastHornGain = 0;
      const hornFilter = ctx.createBiquadFilter();
      hornFilter.type = 'lowpass';
      hornFilter.frequency.value = 2400;
      hornFilter.Q.value = 0.5;
      hornFilter.connect(hornGain);
      hornGain.connect(master);
      hornOscA = ctx.createOscillator();
      hornOscA.type = 'sawtooth';
      hornOscA.frequency.value = 400;
      hornOscB = ctx.createOscillator();
      hornOscB.type = 'sawtooth';
      hornOscB.frequency.value = 500;
      const hornMixB = ctx.createGain();
      hornMixB.gain.value = 0.7;
      hornOscA.connect(hornFilter);
      hornOscB.connect(hornMixB);
      hornMixB.connect(hornFilter);
      hornOscA.start();
      hornOscB.start();

      // Washer spray: looped noise through a bright bandpass, silent
      // until setWasher(true) (windscreen.js washing state).
      washerGain = ctx.createGain();
      washerGain.gain.value = 0;
      const washerFilter = ctx.createBiquadFilter();
      washerFilter.type = 'bandpass';
      washerFilter.frequency.value = 2400;
      washerFilter.Q.value = 0.7;
      washerFilter.connect(washerGain);
      washerGain.connect(master);
      washerSrc = ctx.createBufferSource();
      washerSrc.buffer = noiseBuffer;
      washerSrc.loop = true;
      washerSrc.playbackRate.value = 1.3;
      washerSrc.connect(washerFilter);
      washerSrc.start();

      // Siren: a triangle wailing between ~660 and ~960 Hz (an LFO on
      // the frequency), silent until setEmergency raises it as the
      // unit closes in astern (emergency.js).
      sirenGain = ctx.createGain();
      sirenGain.gain.value = 0;
      lastSirenGain = 0;
      const sirenFilter = ctx.createBiquadFilter();
      sirenFilter.type = 'lowpass';
      sirenFilter.frequency.value = 2600;
      sirenFilter.connect(sirenGain);
      sirenGain.connect(master);
      sirenOsc = ctx.createOscillator();
      sirenOsc.type = 'triangle';
      sirenOsc.frequency.value = 810;
      const sirenLfo = ctx.createOscillator();
      sirenLfo.type = 'sine';
      sirenLfo.frequency.value = 0.55;
      const sirenLfoGain = ctx.createGain();
      sirenLfoGain.gain.value = 150;
      sirenLfo.connect(sirenLfoGain);
      sirenLfoGain.connect(sirenOsc.frequency);
      sirenOsc.connect(sirenFilter);
      sirenOsc.start();
      sirenLfo.start();

      // Bump thud: the same noise buffer through a low lowpass, silent
      // until bump() envelopes one dull knock for a traffic contact.
      bumpSrc = ctx.createBufferSource();
      bumpSrc.buffer = noiseBuffer;
      bumpSrc.loop = true;
      const bumpFilter = ctx.createBiquadFilter();
      bumpFilter.type = 'lowpass';
      bumpFilter.frequency.value = 240;
      bumpFilter.Q.value = 0.8;
      bumpGain = ctx.createGain();
      bumpGain.gain.value = 0;
      bumpSrc.connect(bumpFilter);
      bumpFilter.connect(bumpGain);
      bumpGain.connect(master);
      bumpSrc.start();

      // Shoulder rumble: noise through a low bandpass (≈120 Hz), silent
      // until setRumble() raises it while one side rides the gravel
      // shoulder strip (rumble.js). Gain follows the tyre volume.
      rumbleSrc = ctx.createBufferSource();
      rumbleSrc.buffer = noiseBuffer;
      rumbleSrc.loop = true;
      rumbleSrc.playbackRate.value = 0.6;
      const rumbleFilter = ctx.createBiquadFilter();
      rumbleFilter.type = 'bandpass';
      rumbleFilter.frequency.value = 120;
      rumbleFilter.Q.value = 1.1;
      rumbleGain = ctx.createGain();
      rumbleGain.gain.value = 0;
      lastRumbleGain = 0;
      rumbleSrc.connect(rumbleFilter);
      rumbleFilter.connect(rumbleGain);
      rumbleGain.connect(master);
      rumbleSrc.start();

      // Level crossing: a freight rumble (noise through a deep
      // lowpass, silent until a train is near) plus its horn — two
      // detuned triangles (311 + 370 Hz, the classic train chord)
      // through a lowpass, silent until setRailCrossing blows it.
      railSrc = ctx.createBufferSource();
      railSrc.buffer = noiseBuffer;
      railSrc.loop = true;
      railSrc.playbackRate.value = 0.45;
      const railFilter = ctx.createBiquadFilter();
      railFilter.type = 'lowpass';
      railFilter.frequency.value = 190;
      railGain = ctx.createGain();
      railGain.gain.value = 0;
      railSrc.connect(railFilter);
      railFilter.connect(railGain);
      railGain.connect(master);
      railSrc.start();

      railHornGain = ctx.createGain();
      railHornGain.gain.value = 0;
      const railHornFilter = ctx.createBiquadFilter();
      railHornFilter.type = 'lowpass';
      railHornFilter.frequency.value = 1400;
      railHornFilter.connect(railHornGain);
      railHornGain.connect(master);
      for (const freq of [311.1, 370]) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        osc.connect(railHornFilter);
        osc.start();
      }

      // Natural soundscape (ambience.js levels arrive per frame via
      // setAmbience): a shared ambienceGain bus (scaled by the wind
      // volume — it is outside-the-car sound) feeds two persistent
      // beds — crickets (a ~4.4 kHz sine pulsing at ~13 Hz) and rain
      // patter (noise through a bright bandpass) — while birdsong and
      // offworld chimes are scheduled one-shots into the same bus.
      ambienceGain = ctx.createGain();
      ambienceGain.gain.value = 0.5 + 0.5 * vols.wind;
      lastAmbienceBus = ambienceGain.gain.value;
      ambienceGain.connect(master);

      cricketOsc = ctx.createOscillator();
      cricketOsc.type = 'sine';
      cricketOsc.frequency.value = 4400;
      const cricketAM = ctx.createGain();
      cricketAM.gain.value = 0.5;
      cricketLfo = ctx.createOscillator();
      cricketLfo.type = 'sine';
      cricketLfo.frequency.value = 13;
      const cricketLfoGain = ctx.createGain();
      cricketLfoGain.gain.value = 0.5;
      cricketLfo.connect(cricketLfoGain);
      cricketLfoGain.connect(cricketAM.gain);
      cricketGain = ctx.createGain();
      cricketGain.gain.value = 0;
      cricketOsc.connect(cricketAM);
      cricketAM.connect(cricketGain);
      cricketGain.connect(ambienceGain);
      cricketOsc.start();
      cricketLfo.start();

      rainSrc = ctx.createBufferSource();
      rainSrc.buffer = noiseBuffer;
      rainSrc.loop = true;
      rainSrc.playbackRate.value = 0.9;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 3500;
      rainFilter.Q.value = 0.4;
      rainGain = ctx.createGain();
      rainGain.gain.value = 0;
      rainSrc.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(ambienceGain);
      rainSrc.start();

      return true;
    } catch (e) {
      ctx = null;
      master = engineFilter = engineGain = oscSaw = oscSub = subGain = null;
      windGain = tyreLP = tyreBP = tyreGain = noiseBuffer = null;
      windSrc = tyreSrc = null;
      passSrc = passFilter = passGain = null;
      hornOscA = hornOscB = hornGain = null;
      sirenOsc = sirenGain = null;
      bumpSrc = bumpGain = null;
      rumbleSrc = rumbleGain = null;
      railSrc = railGain = railHornGain = null;
      cricketOsc = cricketLfo = cricketGain = rainSrc = rainGain = ambienceGain = null;
      return false;
    }
  }

  function unlock() {
    if (disposed) return;
    if (!ctx && !build()) return;
    if (ctx.state === 'suspended') {
      try {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (e) { /* headless / not allowed yet */ }
    }
  }

  // Auto-unlock/resume on the first user gesture.
  let gestureHandler = null;
  function removeGestureListeners() {
    if (gestureHandler && typeof globalThis.removeEventListener === 'function') {
      globalThis.removeEventListener('pointerdown', gestureHandler);
      globalThis.removeEventListener('keydown', gestureHandler);
    }
    gestureHandler = null;
  }
  if (typeof globalThis.addEventListener === 'function') {
    gestureHandler = () => unlock();
    try {
      globalThis.addEventListener('pointerdown', gestureHandler, { once: true });
      globalThis.addEventListener('keydown', gestureHandler, { once: true });
    } catch (e) {
      try {
        globalThis.addEventListener('pointerdown', gestureHandler);
        globalThis.addEventListener('keydown', gestureHandler);
      } catch (e2) { /* no DOM */ }
    }
  }

  function setEngine(opts) {
    if (disposed || !opts) return;
    const sf = clamp01(opts.speedFrac);
    const th = clamp01(opts.throttle);
    const surface = typeof opts.surface === 'string' ? opts.surface : 'road';
    const screech = clamp01(opts.screech);

    // Fake gearbox: 5 bands, rpmFrac cycles 0.25 -> 0.85 within each band.
    const gearPos = sf * 5;
    let gear = Math.floor(gearPos);
    if (gear > 4) gear = 4;
    let local = gearPos - gear;
    if (sf >= 1) local = 1;
    if (local > 1) local = 1;
    const rpmFrac = 0.25 + local * 0.6;

    let freq = 55 + rpmFrac * 140;
    const idle = th < 0.08 && sf < 0.04;
    if (idle) freq = 50;
    pendingFreq = freq;

    let filterFreq = 300 + local * 600;
    if (sf > 0.85) filterFreq += ((sf - 0.85) / 0.15) * 300; // boost opens it
    pendingFilter = filterFreq;

    // Raw channel levels (channel volume is applied in applyGains()).
    rawEngine = idle ? 0.1 : 0.22 + 0.45 * th + 0.3 * sf;
    // In a slipstream the airflow over the car (and its noise) drops away.
    const draft = clamp01(opts.draft);
    rawWind = Math.pow(sf, 1.6) * 0.5 * (1 - 0.45 * draft);
    // Crosswind gusts (windGust.js) buffet the bodywork: extra wind
    // noise that is there even at a crawl, swelling with the gust.
    const gust = clamp01(opts.gust);
    if (gust > 0) rawWind = Math.min(1, rawWind + gust * 0.38 * (0.35 + 0.65 * sf));

    let tRaw = 0.1 * sf;
    if (surface === 'offroad') tRaw *= 2.2;
    else if (surface === 'snow') tRaw *= 1.3;
    else if (surface === 'wet') tRaw *= 1.9;
    screechActive = screech > 0.02;
    if (screechActive) tRaw = tRaw * (1 + screech * 1.2) + screech * 0.1 * sf;
    rawTyre = tRaw > 1 ? 1 : tRaw;
    storedSurface = surface;

    if (!ctx) return;
    applyEngineTone();
    applyGains();
    if (surface !== appliedSurface || screechActive !== appliedScreech) {
      applyTyreTimbre();
    }
  }

  // Air rush of a single pass-by. `strength` 0..1 (closeness × closing
  // speed, from passing.js); `relSpeedMps` sets how sharp and short the
  // burst is — a fast oncoming flyby whooshes past in a blink, a slow
  // overtake swells and ebbs. A retrigger while one is still playing just
  // re-envelopes (two cars abeam at once reads as one bigger rush).
  // Safe no-op before unlock() (headless / pre-gesture) and when muted
  // (the master gain already silences it, but skip the scheduling too).
  function whoosh(strength, relSpeedMps) {
    if (disposed || !ctx || !passGain || !passFilter || muted) return;
    const s = clamp01(strength);
    if (s <= 0.02) return;
    const rel = typeof relSpeedMps === 'number' && Number.isFinite(relSpeedMps) && relSpeedMps > 0
      ? relSpeedMps : 10;
    const now = ctx.currentTime;
    const dur = Math.max(0.16, Math.min(0.6, 9 / rel)); // s — faster pass, shorter burst
    const peak = 0.55 * s;
    try {
      passGain.gain.cancelScheduledValues(now);
      passGain.gain.setValueAtTime(passGain.gain.value, now);
      passGain.gain.linearRampToValueAtTime(peak, now + Math.min(0.07, dur * 0.3));
      passGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      passFilter.frequency.cancelScheduledValues(now);
      passFilter.frequency.setValueAtTime(450 + rel * 22, now);
      passFilter.frequency.exponentialRampToValueAtTime(300 + rel * 10, now + dur);
    } catch (e) { /* param scheduling unavailable headless */ }
  }

  // Held horn: `on` while the horn key/button is down. Fast attack so a
  // tap still blips, slightly slower release so it does not click off.
  // Idempotent per-frame, safe before unlock() (state is remembered and
  // the graph seeds silent, so a horn held through unlock stays quiet
  // until the next setHorn call re-applies it).
  function setHorn(on) {
    if (disposed) return;
    hornOn = !!on;
    if (!ctx || !hornGain) return;
    const target = hornOn ? 0.14 : 0;
    if (Math.abs(target - lastHornGain) > 0.001) {
      hornGain.gain.setTargetAtTime(target, ctx.currentTime, hornOn ? 0.012 : 0.035);
      lastHornGain = target;
    }
  }

  // Held washer: `on` while the washer button is down and the tank
  // still has spray (windscreen.js `washing`). Fast attack, slower
  // release, idempotent per frame, safe before unlock().
  function setWasher(on) {
    if (disposed) return;
    washerOn = !!on;
    if (!ctx || !washerGain) return;
    const target = washerOn ? 0.09 : 0;
    if (Math.abs(target - lastWasherGain) > 0.001) {
      washerGain.gain.setTargetAtTime(target, ctx.currentTime, washerOn ? 0.03 : 0.06);
      lastWasherGain = target;
    }
  }

  // Emergency siren level 0..1 (emergency.js urgency): silent beyond
  // the horizon, swelling as the unit closes from astern, easing as
  // it pulls clear ahead. Outside-the-car sound: it rides the wind
  // volume and is silenced while muted, but the master governs all.
  function setEmergency(level) {
    emergencyLevel = clamp01(level);
    if (disposed || !ctx || !sirenGain) return;
    const target = muted ? 0 : 0.085 * emergencyLevel * (0.4 + 0.6 * vols.wind);
    if (Math.abs(target - lastSirenGain) > 0.002) {
      sirenGain.gain.setTargetAtTime(target, ctx.currentTime, 0.12);
      lastSirenGain = target;
    }
  }

  // Dull thud of a gentle traffic contact (collision.js). `strength`
  // 0..1 scales the knock; a retrigger just re-envelopes the same
  // channel, so a scrape reads as one prolonged dull rub. Safe no-op
  // before unlock() and when muted (master already silences it).
  function bump(strength) {
    if (disposed || !ctx || !bumpGain || muted) return;
    const s = clamp01(strength);
    if (s <= 0.02) return;
    const now = ctx.currentTime;
    const dur = 0.16 + 0.12 * s;
    try {
      bumpGain.gain.cancelScheduledValues(now);
      bumpGain.gain.setValueAtTime(Math.max(bumpGain.gain.value, 0.5 * s), now);
      bumpGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    } catch (e) { /* param scheduling unavailable headless */ }
  }

  // Shoulder-rumble level 0..1 while a wheel band rides the gravel
  // shoulder (rumble.js); 0 puts the strip back on silent asphalt.
  // Idempotent per frame and safe before unlock(): the strength is
  // remembered and re-applied when the graph is built or volumes move.
  function setRumble(strength) {
    if (disposed) return;
    rumbleStrength = clamp01(strength);
    applyRumble();
  }

  // Tunnel depth 0..1 (tunnels.js): how enclosed the bore is around the
  // car right now (its portal-lip envelope). Drives the master-bus
  // lowpass so the whole soundstage muffles inside a tunnel and opens
  // back up toward daylight at the exit. Safe before unlock(): the
  // depth is remembered and seeds the filter when the graph is built.
  function tunnelFreqFor(depth) {
    const d = clamp01(depth);
    return Math.exp(Math.log(18000) + (Math.log(650) - Math.log(18000)) * d);
  }
  function setTunnel(depth) {
    if (disposed) return;
    pendingTunnelDepth = clamp01(depth);
    if (!ctx || !tunnelFilter) return;
    const target = tunnelFreqFor(pendingTunnelDepth);
    if (Math.abs(target - lastTunnelFreq) > 20) {
      tunnelFilter.frequency.setTargetAtTime(target, ctx.currentTime, 0.09);
      lastTunnelFreq = target;
    }
  }

  // Level-crossing state (railCrossings.js computeRailCrossing):
  // { bell, lampA, trainLevel, horn } or null for open road. The bell
  // strikes on each lamp alternation while the barriers work; the
  // horn blows on the train's approach. Safe no-op before unlock().
  function setRailCrossing(state) {
    if (disposed) return;
    railTrainLevel = state ? clamp01(state.trainLevel) : 0;
    railHornOn = Boolean(state && state.horn);
    if (state && state.bell) {
      const parity = state.lampA ? 1 : 0;
      if (railBellParity !== parity) {
        railBellParity = parity;
        strikeRailBell();
      }
    } else {
      railBellParity = null;
    }
    applyRail();
  }

  // Journey chime (journey.js): a soft bell struck when a kilometre
  // milestone is crossed. One-shot oscillators per chime — milestones are
  // minutes apart, so there is no persistent node to manage. A plain
  // milestone is a single 880 Hz bell; arriving at a named place (every
  // fifth kilometre) answers it with a second, higher strike. Safe no-op
  // before unlock() and when muted (master already silences it).
  function chime(major) {
    if (disposed || !ctx || muted) return;
    const now = ctx.currentTime;
    const notes = major ? [659.25, 880] : [880];
    try {
      notes.forEach((freq, i) => {
        const t0 = now + i * 0.22;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const partial = ctx.createOscillator();
        partial.type = 'sine';
        partial.frequency.value = freq * 2.76; // inharmonic bell partial
        const gain = ctx.createGain();
        const peak = (major ? 0.09 : 0.07) - i * 0.015;
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(peak, t0 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.4);
        const pGain = ctx.createGain();
        pGain.gain.setValueAtTime(peak * 0.32, t0);
        pGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
        osc.connect(gain);
        partial.connect(pGain);
        pGain.connect(gain);
        gain.connect(master);
        osc.start(t0);
        partial.start(t0);
        osc.stop(t0 + 1.5);
        partial.stop(t0 + 0.6);
      });
    } catch (e) { /* param scheduling unavailable headless */ }
  }

  // Speed-camera chirp (speedCameras.js): two short electronic beeps
  // — the sound of being photographed, not fined. One-shot per flash,
  // very quiet, safe no-op before unlock() and when muted.
  function cameraChirp() {
    if (disposed || !ctx || muted) return;
    const now = ctx.currentTime;
    try {
      for (let i = 0; i < 2; i++) {
        const t0 = now + i * 0.13;
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(i === 0 ? 1244 : 1568, t0);
        const gain = ctx.createGain();
        const peak = 0.035;
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(peak, t0 + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
        osc.connect(gain);
        gain.connect(master);
        osc.start(t0);
        osc.stop(t0 + 0.1);
      }
    } catch (e) { /* param scheduling unavailable headless */ }
  }

  // Sheep baa (sheepCrossings.js): a short nasal bleat when a flock
  // steps out across the road ahead — a sawtooth whose pitch sags
  // while a fast tremolo gates the gain, so it reads as a call rather
  // than a tone. One-shot per crossing, very quiet, safe no-op before
  // unlock() and when muted (master already silences it).
  function baa(strength = 1) {
    if (disposed || !ctx || muted) return;
    const now = ctx.currentTime;
    const level = 0.05 * Math.max(0.2, Math.min(1, strength));
    try {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(215, now + 0.38);
      const gate = ctx.createGain();
      gate.gain.setValueAtTime(0, now);
      gate.gain.linearRampToValueAtTime(level, now + 0.05);
      gate.gain.setValueAtTime(level, now + 0.3);
      gate.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
      const tremolo = ctx.createOscillator();
      tremolo.type = 'square';
      tremolo.frequency.value = 13;
      const tremoloGain = ctx.createGain();
      tremoloGain.gain.value = level * 0.55;
      tremolo.connect(tremoloGain);
      tremoloGain.connect(gate.gain);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 620;
      filter.Q.value = 0.8;
      osc.connect(filter);
      filter.connect(gate);
      gate.connect(master);
      osc.start(now);
      tremolo.start(now);
      osc.stop(now + 0.5);
      tremolo.stop(now + 0.5);
    } catch (e) { /* param scheduling unavailable headless */ }
  }

  // One soft bird phrase: a few rising/falling sine chirps. Scheduled
  // sparsely (see setAmbience) so it reads as a distant bird, not a loop.
  function birdPhrase(now, level) {
    const syllables = 2 + Math.floor(Math.random() * 3);
    const base = 2400 + Math.random() * 900;
    for (let i = 0; i < syllables; i++) {
      const t0 = now + i * 0.14;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const f0 = base * (0.92 + Math.random() * 0.16);
      osc.frequency.setValueAtTime(f0, t0);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.25, t0 + 0.05);
      osc.frequency.exponentialRampToValueAtTime(f0 * 0.95, t0 + 0.1);
      const gain = ctx.createGain();
      const peak = 0.045 * level;
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
      osc.connect(gain);
      gain.connect(ambienceGain);
      osc.start(t0);
      osc.stop(t0 + 0.15);
    }
  }

  // One soft offworld chime: a sine bell with an inharmonic partial,
  // struck from a small pentatonic pool so successive chimes harmonise.
  function windChime(now, level) {
    const pool = [523.25, 587.33, 659.25, 783.99, 880];
    const freq = pool[Math.floor(Math.random() * pool.length)];
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const partial = ctx.createOscillator();
    partial.type = 'sine';
    partial.frequency.value = freq * 2.76;
    const gain = ctx.createGain();
    const peak = 0.03 * level;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);
    const pGain = ctx.createGain();
    pGain.gain.setValueAtTime(peak * 0.3, now);
    pGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    osc.connect(gain);
    partial.connect(pGain);
    pGain.connect(gain);
    gain.connect(ambienceGain);
    osc.start(now);
    partial.start(now);
    osc.stop(now + 1.9);
    partial.stop(now + 0.6);
  }

  // Natural soundscape levels (ambience.js computeAmbience output, or
  // null for silence). Called every frame by main; idempotent and safe
  // before unlock() (levels are remembered, beds seed silent, and the
  // first call after unlock re-applies). Cricket/rain beds are smooth
  // gains; birdsong/chimes are one-shots scheduled at most one phrase
  // every couple of seconds so the world never chatters over itself.
  function setAmbience(levels) {
    if (disposed) return;
    const src = levels && typeof levels === 'object' ? levels : null;
    ambBirdLevel = src ? clamp01(src.birdLevel) : 0;
    ambChimeLevel = src ? clamp01(src.chimeLevel) : 0;
    const cricket = src ? clamp01(src.cricketLevel) : 0;
    const rain = src ? clamp01(src.rainLevel) : 0;
    if (!ctx || !ambienceGain) return;
    const now = ctx.currentTime;
    const tCricket = 0.028 * cricket;
    if (cricketGain && Math.abs(tCricket - lastCricketGain) > 0.001) {
      cricketGain.gain.setTargetAtTime(tCricket, now, 0.4);
      lastCricketGain = tCricket;
    }
    const tRain = 0.11 * rain;
    if (rainGain && Math.abs(tRain - lastRainGain) > 0.001) {
      rainGain.gain.setTargetAtTime(tRain, now, 0.3);
      lastRainGain = tRain;
    }
    if (muted) return;
    const scheduled = Math.max(ambBirdLevel, ambChimeLevel);
    if (scheduled <= 0.05 || now < nextAmbientNoteAt) return;
    try {
      const louder = ambBirdLevel >= ambChimeLevel ? ambBirdLevel : ambChimeLevel;
      if (ambBirdLevel >= ambChimeLevel) birdPhrase(now, louder);
      else windChime(now, louder);
    } catch (e) { /* param scheduling unavailable headless */ }
    nextAmbientNoteAt = now + (1.6 + Math.random() * 3.2) / Math.max(0.25, scheduled);
  }

  function setMuted(b) {
    if (disposed) return;
    muted = !!b;
    applyMaster();
  }

  function setVolume(channel, v) {
    if (disposed) return;
    if (channel !== 'master' && channel !== 'engine' &&
        channel !== 'wind' && channel !== 'tyre') return;
    if (typeof v !== 'number' || Number.isNaN(v)) return;
    vols[channel] = v < 0 ? 0 : v > 1 ? 1 : v;
    if (!ctx) return;
    if (channel === 'master') applyMaster();
    else applyGains();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    removeGestureListeners();
    if (ctx) {
      try { if (oscSaw) oscSaw.stop(); } catch (e) { /* already stopped */ }
      try { if (oscSub) oscSub.stop(); } catch (e) { /* already stopped */ }
      try { if (windSrc) windSrc.stop(); } catch (e) { /* already stopped */ }
      try { if (tyreSrc) tyreSrc.stop(); } catch (e) { /* already stopped */ }
      try { if (passSrc) passSrc.stop(); } catch (e) { /* already stopped */ }
      try { if (hornOscA) hornOscA.stop(); } catch (e) { /* already stopped */ }
      try { if (hornOscB) hornOscB.stop(); } catch (e) { /* already stopped */ }
      try { if (washerSrc) washerSrc.stop(); } catch (e) { /* already stopped */ }
      try { if (sirenOsc) sirenOsc.stop(); } catch (e) { /* already stopped */ }
      try { if (bumpSrc) bumpSrc.stop(); } catch (e) { /* already stopped */ }
      try { if (rumbleSrc) rumbleSrc.stop(); } catch (e) { /* already stopped */ }
      try { if (cricketOsc) cricketOsc.stop(); } catch (e) { /* already stopped */ }
      try { if (cricketLfo) cricketLfo.stop(); } catch (e) { /* already stopped */ }
      try { if (rainSrc) rainSrc.stop(); } catch (e) { /* already stopped */ }
      try {
        const p = ctx.close();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (e) { /* already closed */ }
    }
    ctx = master = tunnelFilter = engineFilter = engineGain = oscSaw = oscSub = subGain = null;
    windSrc = windGain = tyreSrc = tyreLP = tyreBP = tyreGain = noiseBuffer = null;
    passSrc = passFilter = passGain = null;
    hornOscA = hornOscB = hornGain = null;
    sirenOsc = sirenGain = null;
    bumpSrc = bumpGain = null;
    rumbleSrc = rumbleGain = null;
    cricketOsc = cricketLfo = cricketGain = rainSrc = rainGain = ambienceGain = null;
  }

  return { unlock, setEngine, setMuted, setVolume, whoosh, setHorn, setWasher, setEmergency, bump, setRumble, setTunnel, setRailCrossing, chime, cameraChirp, baa, setAmbience, dispose };
}
