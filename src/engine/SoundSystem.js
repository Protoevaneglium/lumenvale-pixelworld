import { INHABITANTS_ENABLED } from '../world/Inhabitants.js';

// Procedural World Audio & Generative Step-Triggered Melodic Piano (100% Web Audio API, zero loops!)
// - Living World Ambience: layered stereo meadow wind, canopy breeze, sunlit birds, distant abbey chimes
// - Step-Triggered Generative Piano: every footstep composes a fresh, non-repeating melodic felt-piano
//   note guided by musical contour + Markov chord progressions + lush cathedral reverb!

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Peaceful, warm, hopeful chord palettes per biome (never dark or dissonant!)
// Each chord has: bass MIDI notes, chord-tone scale indices, and Markov next-chord candidates
const BIOME_HARMONIES = {
  ABBEY_MEADOW: {
    // Sunlit C Major / F Lydian cathedral warmth
    scale: [60, 62, 64, 67, 69, 71, 72, 74, 76, 79, 81, 83, 84], // C4..C6 luminous pentatonic+major7
    chords: [
      { name: 'Cmaj9', bass: [48, 55], tones: [0, 2, 3, 5, 6, 8], next: [1, 2, 3, 4] },
      { name: 'Fmaj9', bass: [41, 48], tones: [1, 2, 4, 6, 7, 10], next: [0, 3, 2, 5] },
      { name: 'Am9',   bass: [45, 52], tones: [0, 2, 4, 5, 7, 9], next: [1, 3, 4, 0] },
      { name: 'Gadd9', bass: [43, 50], tones: [1, 3, 5, 7, 9, 11], next: [0, 2, 1, 5] },
      { name: 'Dm9',   bass: [50, 57], tones: [1, 3, 4, 6, 8, 10], next: [3, 1, 0, 2] },
      { name: 'Em7',   bass: [52, 59], tones: [2, 3, 5, 7, 8, 11], next: [2, 1, 4, 0] },
    ],
  },
  LANTERN_WOODS: {
    // Enchanted G Major Narnia wonder
    scale: [55, 57, 59, 62, 64, 66, 67, 69, 71, 74, 76, 78, 79], // G3..G5
    chords: [
      { name: 'Gmaj9', bass: [43, 50], tones: [0, 2, 3, 5, 6, 8], next: [1, 2, 3] },
      { name: 'Cmaj9', bass: [48, 55], tones: [1, 2, 4, 6, 7, 10], next: [0, 3, 2] },
      { name: 'Em9',   bass: [40, 47], tones: [0, 2, 4, 5, 7, 9], next: [1, 3, 0] },
      { name: 'Dadd9', bass: [50, 57], tones: [1, 3, 5, 7, 9, 11], next: [0, 2, 1] },
    ],
  },
  NEON_SANCTUM: {
    // Bright Solarpunk D Major9 / A Lydian shimmer
    scale: [62, 64, 66, 69, 71, 73, 74, 76, 78, 81, 83, 85, 86], // D4..D6
    chords: [
      { name: 'Dmaj9', bass: [50, 57], tones: [0, 2, 3, 5, 6, 8], next: [1, 2, 3] },
      { name: 'Gmaj9', bass: [43, 50], tones: [1, 2, 4, 6, 7, 10], next: [0, 3, 2] },
      { name: 'Bm9',   bass: [47, 54], tones: [0, 2, 4, 5, 7, 9], next: [1, 3, 0] },
      { name: 'Aadd9', bass: [45, 52], tones: [1, 3, 5, 7, 9, 11], next: [0, 2, 1] },
    ],
  },
  CRYSTAL_HARBOR: {
    // Sparkling F Major / Watery Serenity
    scale: [58, 60, 62, 65, 67, 69, 70, 72, 74, 77, 79, 81, 82], // Bb3..Bb5
    chords: [
      { name: 'Fmaj9',  bass: [41, 48], tones: [1, 3, 5, 7, 9, 11], next: [1, 2, 3] },
      { name: 'Bbmaj9', bass: [46, 53], tones: [0, 2, 3, 5, 6, 8], next: [0, 3, 2] },
      { name: 'Dm9',    bass: [50, 57], tones: [1, 2, 4, 6, 8, 10], next: [1, 3, 0] },
      { name: 'Cadd9',  bass: [48, 55], tones: [1, 3, 4, 7, 9, 10], next: [0, 1, 2] },
    ],
  },
  HIGHLAND_PEAKS: {
    // Soaring A Major / Alpine Cathedral Majesty
    scale: [57, 59, 61, 64, 66, 68, 69, 71, 73, 76, 78, 80, 81], // A3..A5
    chords: [
      { name: 'Amaj9', bass: [45, 52], tones: [0, 2, 3, 5, 6, 8], next: [1, 2, 3] },
      { name: 'Dmaj9', bass: [50, 57], tones: [1, 2, 4, 6, 7, 10], next: [0, 3, 2] },
      { name: 'F#m9',  bass: [42, 49], tones: [0, 2, 4, 5, 7, 9], next: [1, 3, 0] },
      { name: 'Eadd9', bass: [40, 47], tones: [1, 3, 5, 7, 9, 11], next: [0, 2, 1] },
    ],
  },
  BLOSSOM_ORCHARD: {
    // Warm Eb Major / Joyful Storybook Pastel
    scale: [63, 65, 67, 70, 72, 74, 75, 77, 79, 82, 84, 86, 87], // Eb4..Eb6
    chords: [
      { name: 'Ebmaj9', bass: [51, 58], tones: [0, 2, 3, 5, 6, 8], next: [1, 2, 3] },
      { name: 'Abmaj9', bass: [44, 51], tones: [1, 2, 4, 6, 7, 10], next: [0, 3, 2] },
      { name: 'Cm9',    bass: [48, 55], tones: [0, 2, 4, 5, 7, 9], next: [1, 3, 0] },
      { name: 'Bbadd9', bass: [46, 53], tones: [1, 3, 5, 7, 9, 11], next: [0, 2, 1] },
    ],
  },
};

export class SoundSystem {
  constructor(mobile = false) {
    this.mobile = mobile;
    this.paused = false;
    this.ctx = null;
    this.initialized = false;
    this.muted = false;
    this.masterVolume = 0.72;
    this.currentBiome = 'ABBEY_MEADOW';
    this.timeOfDay = 9.5;

    // Generative melodic composer state (non-looping!)
    this.chordIndex = 0;
    this.stepsOnChord = 0;
    this.chordDurationSteps = 4;
    this.melodyIndex = 6; // current position in scale
    this.melodyDirection = 1;
    this.lastStepTime = 0;
    this.totalSteps = 0;
    this._footSide = 1; // alternates left (-1) / right (+1) for organic natural walking stereo & tone

    // Ambient world timers
    this._birdTimer = 3.5;
    this._chimeTimer = 7.0;
    this._windPhase = Math.random() * 100;

    this.onStateChange = null;
  }

  unlock() {
    if (this.paused || this.muted) return;
    if (!this.initialized) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx({ latencyHint: this.mobile ? 'balanced' : 'interactive' });
      this._buildGraph();
      this.initialized = true;
      if (this.onStateChange) this.onStateChange(this);
    }
    if (this.masterVolume > 0 && this.ctx?.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setPaused(paused) {
    this.paused = paused;
    this._syncPlayback();
  }

  _syncPlayback() {
    if (!this.ctx || this.ctx.state === 'closed') return;
    if (this.paused || this.muted || this.masterVolume === 0) {
      this.ctx.suspend().catch(() => {});
    } else {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, now, 0.08);
    }
    this._syncPlayback();
    if (this.onStateChange) this.onStateChange(this);
  }

  toggleMute() {
    if (!this.initialized) {
      this.unlock();
      this.setMuted(false);
      return;
    }
    this.setMuted(!this.muted);
  }

  setVolume(val) {
    const silent = this.masterVolume === 0;
    this.masterVolume = Math.max(0, Math.min(1, val));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.06);
    }
    if (silent !== (this.masterVolume === 0)) this._syncPlayback();
  }

  setBiome(biomeId) {
    if (BIOME_HARMONIES[biomeId] && biomeId !== this.currentBiome) {
      this.currentBiome = biomeId;
      this.chordIndex = 0;
      this.stepsOnChord = 0;
    }
  }

  _buildGraph() {
    const ctx = this.ctx;

    // Soft master compressor so overlapping piano notes & wind stay silky warm
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -16;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 3.5;
    this.compressor.attack.value = 0.015;
    this.compressor.release.value = 0.25;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;

    this.compressor.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Lush Stereo Cathedral / Meadow Reverb (procedural stereo impulse response)
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._createReverbImpulse(this.mobile ? 1.25 : 3.2, 2.6);
    this.reverbGain = ctx.createGain();
    this.reverbGain.gain.value = 0.52;
    this.reverb.connect(this.reverbGain);
    this.reverbGain.connect(this.compressor);

    // Piano bus -> both dry warmth and lush stereo reverb
    this.pianoDry = ctx.createGain();
    this.pianoDry.gain.value = 0.72;
    this.pianoDry.connect(this.compressor);

    this.pianoWet = ctx.createGain();
    this.pianoWet.gain.value = 0.65;
    this.pianoWet.connect(this.reverb);

    // Living Stereo Wind & Meadow Breeze Engine
    this._setupWindEngine();
  }

  _createReverbImpulse(durationSec = 3.0, decay = 2.4) {
    const ctx = this.ctx;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * durationSec);
    const buf = ctx.createBuffer(2, len, rate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        const white = Math.random() * 2 - 1;
        // Soft warm air absorption damping in the reverb tail
        lp = lp * 0.76 + white * 0.24;
        data[i] = lp * env * 0.65;
      }
    }
    return buf;
  }

  _createPinkNoiseBuffer(seconds = 4.0) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const out = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
        b6 = white * 0.115926;
      }
    }
    return buf;
  }

  _setupWindEngine() {
    const ctx = this.ctx;
    const noiseBuf = this._createPinkNoiseBuffer(5.0);

    // Layer 1: Warm rolling valley wind (low-mid airy breeze)
    const srcLow = ctx.createBufferSource();
    srcLow.buffer = noiseBuf;
    srcLow.loop = true;

    this.windLowFilter = ctx.createBiquadFilter();
    this.windLowFilter.type = 'bandpass';
    this.windLowFilter.frequency.value = 320;
    this.windLowFilter.Q.value = 1.6;

    this.windLowGain = ctx.createGain();
    this.windLowGain.gain.value = 0.24;

    srcLow.connect(this.windLowFilter);
    this.windLowFilter.connect(this.windLowGain);
    this.windLowGain.connect(this.compressor);
    srcLow.start();

    // Layer 2: Soft sunlit leaves / meadow grass rustle
    const srcAir = ctx.createBufferSource();
    srcAir.buffer = noiseBuf;
    srcAir.loop = true;

    this.windAirFilter = ctx.createBiquadFilter();
    this.windAirFilter.type = 'bandpass';
    this.windAirFilter.frequency.value = 1150;
    this.windAirFilter.Q.value = 2.2;

    this.windAirGain = ctx.createGain();
    this.windAirGain.gain.value = 0.08;

    srcAir.connect(this.windAirFilter);
    this.windAirFilter.connect(this.windAirGain);
    this.windAirGain.connect(this.reverb);
    this.windAirGain.connect(this.compressor);
    srcAir.start();
  }

  // Synthesize a single warm, intimate Felt Piano note (soft hammers + warm overtones)
  _playFeltPianoNote(midi, velocity = 0.5, duration = 2.8, pan = 0, delaySec = 0) {
    if (!this.ctx || this.muted || this.paused || this.masterVolume === 0) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delaySec;
    const freq = midiToFreq(midi);

    // Stereo subtle placement (low notes gently left, high notes gently right like a real grand piano!)
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) {
      const autoPan = Math.max(-0.55, Math.min(0.55, pan || ((midi - 66) / 36) * 0.45));
      panner.pan.setValueAtTime(autoPan, t0);
    }

    // Warm lowpass filter simulating felt-dampened acoustic hammers
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3400, freq * (3.2 + velocity * 2.2)), t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.4), t0 + duration * 0.85);
    filter.Q.value = 0.7;

    const env = ctx.createGain();
    const peak = Math.min(0.28, velocity * 0.24);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + 0.018);
    env.gain.exponentialRampToValueAtTime(peak * 0.38, t0 + 0.36);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    // Fundamental + soft warm 2nd harmonic + delicate 3rd shimmer
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, t0);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2.0, t0);
    // Tiny detune warmth (acoustic unison strings)
    osc2.detune.setValueAtTime((Math.random() - 0.5) * 4.5, t0);
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.28;

    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(freq * 3.0, t0);
    const osc3Gain = ctx.createGain();
    osc3Gain.gain.value = 0.07;

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    osc3.connect(osc3Gain);
    osc3Gain.connect(filter);

    filter.connect(env);
    if (panner) {
      env.connect(panner);
      panner.connect(this.pianoDry);
      panner.connect(this.pianoWet);
    } else {
      env.connect(this.pianoDry);
      env.connect(this.pianoWet);
    }

    osc1.start(t0);
    osc2.start(t0);
    osc3.start(t0);
    const stopAt = t0 + duration + 0.06;
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    osc3.stop(stopAt);
  }

  // Helper to create a short shaped noise burst buffer
  _makeNoiseBurst(durationSec, shape = 'sine') {
    const ctx = this.ctx;
    const len = Math.max(64, Math.floor(ctx.sampleRate * durationSec));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const p = i / len;
      const env =
        shape === 'exp'
          ? Math.pow(1 - p, 2.2)
          : shape === 'swell'
          ? Math.sin(p * Math.PI) * Math.pow(1 - p * 0.45, 1.3)
          : Math.sin(p * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    return buf;
  }

  // Distinct, tactile, surface-aware walking footstep sound FX:
  // 'grass' -> soft leafy turf brush + cushioned meadow thud
  // 'dirt'  -> dry granular earth crunch + warm gritty pebble scuffle
  // 'water' -> sparkling shallow brook splash + delicate crystal bubble droplets
  _playSurfaceFootstep(surface = 'grass', intensity = 1.0) {
    if (!this.ctx || this.muted || this.paused || this.masterVolume === 0) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const vol = Math.max(0.55, Math.min(1.25, intensity));

    // Alternate slight left/right stereo pan & natural foot pitch variance
    this._footSide *= -1;
    const footVar = 0.92 + Math.random() * 0.16;
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.setValueAtTime(this._footSide * 0.14, t0);
      panner.connect(this.compressor);
    }
    const out = panner || this.compressor;

    if (surface === 'water') {
      // 1. Bright refreshing crystal splash hiss (sweeping bandpass noise)
      const splashSrc = ctx.createBufferSource();
      splashSrc.buffer = this._makeNoiseBurst(0.24, 'swell');

      const splashFlt = ctx.createBiquadFilter();
      splashFlt.type = 'bandpass';
      splashFlt.frequency.setValueAtTime(2100 * footVar, t0);
      splashFlt.frequency.exponentialRampToValueAtTime(860 * footVar, t0 + 0.22);
      splashFlt.Q.value = 1.15;

      const splashGain = ctx.createGain();
      splashGain.gain.setValueAtTime(0.001, t0);
      splashGain.gain.linearRampToValueAtTime(0.18 * vol, t0 + 0.025);
      splashGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);

      splashSrc.connect(splashFlt);
      splashFlt.connect(splashGain);
      splashGain.connect(out);
      splashGain.connect(this.reverb);
      splashSrc.start(t0);

      // 2. Soft submerged heel plunge thump
      const plunge = ctx.createOscillator();
      const plungeGain = ctx.createGain();
      plunge.type = 'sine';
      plunge.frequency.setValueAtTime(165 * footVar, t0);
      plunge.frequency.exponentialRampToValueAtTime(68, t0 + 0.09);
      plungeGain.gain.setValueAtTime(0.11 * vol, t0);
      plungeGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.095);
      plunge.connect(plungeGain);
      plungeGain.connect(out);
      plunge.start(t0);
      plunge.stop(t0 + 0.1);

      // 3. Two sparkling crystal water-droplet bloops staggered after the splash!
      const drops = 2 + (Math.random() < 0.45 ? 1 : 0);
      for (let i = 0; i < drops; i++) {
        const dtDrop = 0.03 + i * 0.048 + Math.random() * 0.025;
        const dropOsc = ctx.createOscillator();
        const dropGain = ctx.createGain();
        const fStart = (460 + Math.random() * 340) * footVar;
        dropOsc.type = 'sine';
        dropOsc.frequency.setValueAtTime(fStart, t0 + dtDrop);
        dropOsc.frequency.exponentialRampToValueAtTime(fStart * 2.15, t0 + dtDrop + 0.055);

        dropGain.gain.setValueAtTime(0.0001, t0 + dtDrop);
        dropGain.gain.linearRampToValueAtTime(0.042 * vol, t0 + dtDrop + 0.01);
        dropGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dtDrop + 0.065);

        dropOsc.connect(dropGain);
        dropGain.connect(out);
        dropGain.connect(this.reverb);
        dropOsc.start(t0 + dtDrop);
        dropOsc.stop(t0 + dtDrop + 0.07);
      }
    } else if (surface === 'dirt') {
      // 1. Grounded firm earthy heel tap
      const thud = ctx.createOscillator();
      const thudGain = ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(175 * footVar, t0);
      thud.frequency.exponentialRampToValueAtTime(64, t0 + 0.065);
      thudGain.gain.setValueAtTime(0.135 * vol, t0);
      thudGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.07);
      thud.connect(thudGain);
      thudGain.connect(out);
      thud.start(t0);
      thud.stop(t0 + 0.075);

      // 2. Dry sandy/dirt mid-body scuffle
      const gritSrc = ctx.createBufferSource();
      gritSrc.buffer = this._makeNoiseBurst(0.11, 'exp');

      const gritFlt = ctx.createBiquadFilter();
      gritFlt.type = 'bandpass';
      gritFlt.frequency.setValueAtTime(820 * footVar, t0);
      gritFlt.frequency.exponentialRampToValueAtTime(420, t0 + 0.1);
      gritFlt.Q.value = 1.6;

      const gritGain = ctx.createGain();
      gritGain.gain.setValueAtTime(0.17 * vol, t0);
      gritGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
      gritSrc.connect(gritFlt);
      gritFlt.connect(gritGain);
      gritGain.connect(out);
      gritSrc.start(t0);

      // 3. Micro-staggered crunchy gravel / dirt grain clicks
      for (let i = 0; i < 3; i++) {
        const gOff = 0.012 + i * 0.02 + Math.random() * 0.012;
        const pSrc = ctx.createBufferSource();
        pSrc.buffer = this._makeNoiseBurst(0.026, 'exp');

        const pFlt = ctx.createBiquadFilter();
        pFlt.type = 'bandpass';
        pFlt.frequency.value = (1900 + Math.random() * 1400) * footVar;
        pFlt.Q.value = 3.2;

        const pGain = ctx.createGain();
        pGain.gain.setValueAtTime(0.095 * vol, t0 + gOff);
        pGain.gain.exponentialRampToValueAtTime(0.0001, t0 + gOff + 0.026);
        pSrc.connect(pFlt);
        pFlt.connect(pGain);
        pGain.connect(out);
        pSrc.start(t0 + gOff);
      }
    } else {
      // 'grass' -> Cozy lush meadow blade swish + soft cushioned turf step
      // 1. Soft cushioned earth under-turf thump
      const turf = ctx.createOscillator();
      const turfGain = ctx.createGain();
      turf.type = 'sine';
      turf.frequency.setValueAtTime(118 * footVar, t0);
      turf.frequency.exponentialRampToValueAtTime(52, t0 + 0.06);
      turfGain.gain.setValueAtTime(0.085 * vol, t0);
      turfGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.065);
      turf.connect(turfGain);
      turfGain.connect(out);
      turf.start(t0);
      turf.stop(t0 + 0.07);

      // 2. Soft airy grass-blade swish (high-pass + sweeping gentle rustle)
      const swishSrc = ctx.createBufferSource();
      swishSrc.buffer = this._makeNoiseBurst(0.135, 'swell');

      const swishFlt = ctx.createBiquadFilter();
      swishFlt.type = 'bandpass';
      swishFlt.frequency.setValueAtTime(1350 * footVar, t0);
      swishFlt.frequency.exponentialRampToValueAtTime(2850 * footVar, t0 + 0.11);
      swishFlt.Q.value = 1.45;

      const swishGain = ctx.createGain();
      swishGain.gain.setValueAtTime(0.001, t0);
      swishGain.gain.linearRampToValueAtTime(0.14 * vol, t0 + 0.032);
      swishGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.135);

      swishSrc.connect(swishFlt);
      swishFlt.connect(swishGain);
      swishGain.connect(out);
      swishSrc.start(t0);
    }
  }

  // Called on EVERY footstep! Plays surface-specific footstep SFX + composes a fresh melodic piano gesture
  onStep(surface = 'grass', biomeId = null, speedNorm = 1.0) {
    if (!this.initialized) this.unlock();
    if (!this.ctx || this.muted || this.paused || this.masterVolume === 0) return;

    if (biomeId) this.setBiome(biomeId);
    this._playSurfaceFootstep(surface, 0.78 + Math.min(0.45, speedNorm * 0.35));

    // Prevent rapid double-triggers when sprinting fast; keep phrasing lyrical & breathing
    const now = this.ctx.currentTime;
    if (now - this.lastStepTime < 0.24) return;
    this.lastStepTime = now;
    this.totalSteps++;

    const harmony = BIOME_HARMONIES[this.currentBiome] || BIOME_HARMONIES.ABBEY_MEADOW;
    const scale = harmony.scale;
    const chords = harmony.chords;

    // Advance chord organically via Markov transitions (never loops the exact same sequence!)
    if (this.stepsOnChord >= this.chordDurationSteps) {
      const prevChord = chords[this.chordIndex % chords.length];
      const nextPool = prevChord.next;
      this.chordIndex = nextPool[Math.floor(Math.random() * nextPool.length)] % chords.length;
      this.stepsOnChord = 0;
      // Vary phrase length organically (3, 4, or 5 steps per chord)
      this.chordDurationSteps = 3 + Math.floor(Math.random() * 3);
    }

    const chord = chords[this.chordIndex % chords.length];
    const isDownbeat = this.stepsOnChord === 0;
    this.stepsOnChord++;

    // On downbeat step of a new chord, bloom a warm left-hand felt bass fifth!
    if (isDownbeat) {
      this._playFeltPianoNote(chord.bass[0], 0.42, 4.2, -0.35, 0);
      if (Math.random() < 0.72) {
        this._playFeltPianoNote(chord.bass[1], 0.3, 3.8, -0.18, 0.09);
      }
    }

    // Choose next melodic scale degree using smooth lyrical contour (stepwise motion + chord gravity)
    const maxIdx = scale.length - 1;
    let nextIdx = this.melodyIndex;

    if (isDownbeat || Math.random() < 0.48) {
      // Gravitate gently toward the nearest resonant chord tone in the current contour direction
      let best = chord.tones[0];
      let bestScore = 999;
      for (const ct of chord.tones) {
        if (ct === this.melodyIndex && Math.random() < 0.7) continue;
        const diff = ct - this.melodyIndex;
        const dist = Math.abs(diff);
        const dirBonus = Math.sign(diff) === this.melodyDirection ? -0.9 : 0;
        const score = dist + dirBonus + Math.random() * 1.4;
        if (score < bestScore) {
          bestScore = score;
          best = ct;
        }
      }
      nextIdx = best;
    } else {
      // Melodic stepwise neighbor or gentle 3rd leap
      const jump = Math.random() < 0.74 ? 1 : 2;
      if (Math.random() < 0.28) this.melodyDirection *= -1;
      nextIdx = this.melodyIndex + this.melodyDirection * jump;
    }

    // Softly turn the melody arc back inward near the top/bottom of the piano range
    if (nextIdx >= maxIdx - 1) {
      nextIdx = maxIdx - 1 - Math.floor(Math.random() * 2);
      this.melodyDirection = -1;
    } else if (nextIdx <= 1) {
      nextIdx = 1 + Math.floor(Math.random() * 2);
      this.melodyDirection = 1;
    }

    this.melodyIndex = Math.max(0, Math.min(maxIdx, nextIdx));
    const noteMidi = scale[this.melodyIndex];
    const vel = 0.42 + Math.random() * 0.24 + (isDownbeat ? 0.08 : 0);
    const dur = 2.6 + Math.random() * 1.4;

    this._playFeltPianoNote(noteMidi, vel, dur, 0, 0.01);

    // Occasional delicate grace-note or shimmering upper-octave sparkle (~24% chance)
    const roll = Math.random();
    if (roll < 0.16 && this.melodyIndex + 2 <= maxIdx) {
      // Tender blooming arpeggio echo right after the step
      this._playFeltPianoNote(scale[this.melodyIndex + 2], vel * 0.56, dur * 0.9, 0.25, 0.17);
    } else if (roll > 0.86) {
      // Soft angelic upper-octave chime harmonic
      this._playFeltPianoNote(noteMidi + 12, vel * 0.34, dur * 1.15, 0.38, 0.12);
    }
  }

  // Subtle occasional sunlit bird chirp (daytime) or soft bell/wind-chime
  _playSunlitBird() {
    if (!this.ctx || this.muted || this.paused || this.masterVolume === 0) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const baseFreq = 2300 + Math.random() * 1100;
    const chirps = 2 + Math.floor(Math.random() * 2);

    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.setValueAtTime((Math.random() - 0.5) * 1.4, t0);
      panner.connect(this.reverb);
    }

    for (let i = 0; i < chirps; i++) {
      const ct = t0 + i * 0.14;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, ct);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * (1.18 + Math.random() * 0.18), ct + 0.05);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.92, ct + 0.1);

      g.gain.setValueAtTime(0.0001, ct);
      g.gain.linearRampToValueAtTime(0.022, ct + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ct + 0.11);

      osc.connect(g);
      g.connect(panner || this.reverb);
      osc.start(ct);
      osc.stop(ct + 0.12);
    }
  }

  _playDistantChime() {
    if (!this.ctx || this.muted || this.paused || this.masterVolume === 0) return;
    const harmony = BIOME_HARMONIES[this.currentBiome] || BIOME_HARMONIES.ABBEY_MEADOW;
    const scale = harmony.scale;
    const midi = scale[Math.floor(Math.random() * scale.length)] + 12;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(midiToFreq(midi), t0);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.032, t0 + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.4);

    osc.connect(g);
    g.connect(this.reverb);
    osc.start(t0);
    osc.stop(t0 + 3.5);
  }

  update(dt, { altitude = 2.0, walkSpeedNorm = 0, timeOfDay = 9.5 } = {}) {
    this.timeOfDay = timeOfDay;
    if (!this.initialized || !this.ctx || this.muted || this.paused || this.masterVolume === 0) return;

    this._windPhase += dt;
    const now = this.ctx.currentTime;

    // Natural organic gusting wind (stronger & brighter slightly on higher scenic hilltops!)
    const gust1 = Math.sin(this._windPhase * 0.27) * 0.5 + 0.5;
    const gust2 = Math.sin(this._windPhase * 0.61 + 1.9) * 0.5 + 0.5;
    const hillBoost = Math.max(0, Math.min(0.6, (altitude - 1.5) * 0.08));
    const walkAir = Math.min(0.25, walkSpeedNorm * 0.12);

    const lowFreq = 220 + gust1 * 210 + hillBoost * 140;
    const airFreq = 920 + gust2 * 760 + hillBoost * 240;
    const lowVol = 0.14 + gust1 * 0.14 + hillBoost * 0.08 + walkAir * 0.06;
    const airVol = 0.035 + gust1 * gust2 * 0.085 + walkAir * 0.05;

    this.windLowFilter.frequency.setTargetAtTime(lowFreq, now, 0.25);
    this.windLowGain.gain.setTargetAtTime(lowVol, now, 0.25);
    this.windAirFilter.frequency.setTargetAtTime(airFreq, now, 0.25);
    this.windAirGain.gain.setTargetAtTime(airVol, now, 0.25);

    // Occasional distant meadow birds during daytime (6 AM - 7:30 PM)
    const isDay = timeOfDay >= 6.0 && timeOfDay <= 19.5;
    this._birdTimer -= dt;
    if (this._birdTimer <= 0) {
      if (INHABITANTS_ENABLED && isDay) this._playSunlitBird();
      this._birdTimer = 5.5 + Math.random() * 8.5;
    }

    // Occasional soft distant sanctuary chime carried on the breeze
    this._chimeTimer -= dt;
    if (this._chimeTimer <= 0) {
      this._playDistantChime();
      this._chimeTimer = 9.0 + Math.random() * 12.0;
    }
  }
}
