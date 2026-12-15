/* A small generative soundscape for the darkroom: a warm, breathing pad, brown
 * electrical air, a convolution room, a bell on exposure release and a soft
 * shutter click when a print is saved or developed. Everything is synthesised
 * in-browser; no audio files are loaded. */

import { PALETTES } from './art/palette.js';

const BELL_RATIOS = [1.5, 2, 2.5, 3, 1.25, 1.875];

export class Soundscape {
  constructor() {
    this.ac = null;
    this.nodes = null;
    this.enabled = false;
    this.paletteId = 'dusk';
    this.masterTarget = 0.5;
    this.bellStep = 0;
    this.holdActive = false;
    this.supported = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  }

  get rootFreq() {
    return (PALETTES[this.paletteId] || PALETTES.dusk).soundRoot;
  }

  _build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    this.ac = ac;

    const master = ac.createGain();
    master.gain.value = 0;
    master.connect(ac.destination);

    // Plate-ish reverb from a generated decaying-noise impulse.
    const convolver = ac.createConvolver();
    const len = Math.floor(ac.sampleRate * 2.8);
    const impulse = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.7) * (0.35 + 0.65 * Math.sin(Math.PI * t));
      }
    }
    convolver.buffer = impulse;
    const wet = ac.createGain();
    wet.gain.value = 0.3;
    convolver.connect(wet).connect(master);

    const dry = ac.createGain();
    dry.gain.value = 0.82;
    dry.connect(master);

    // Main pad filter, opened while the shutter is held.
    const padFilter = ac.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 620;
    padFilter.Q.value = 0.4;
    padFilter.connect(dry);
    padFilter.connect(convolver);

    const root = this.rootFreq;
    // D major pentatonic-ish voicing, spread across three octaves.
    const voices = [
      { ratio: 0.5, gain: 0.028, type: 'sine', detune: -4 },
      { ratio: 1, gain: 0.018, type: 'triangle', detune: 5 },
      { ratio: 1.125, gain: 0.012, type: 'sine', detune: -6 },
      { ratio: 1.25, gain: 0.013, type: 'sine', detune: 4 },
      { ratio: 1.5, gain: 0.011, type: 'triangle', detune: -3 },
      { ratio: 2, gain: 0.007, type: 'sine', detune: 6 },
    ];
    const voiceNodes = [];
    for (let i = 0; i < voices.length; i++) {
      const v = voices[i];
      const osc = ac.createOscillator();
      osc.type = v.type;
      osc.frequency.value = root * v.ratio;
      osc.detune.value = v.detune;
      const g = ac.createGain();
      g.gain.value = v.gain;
      const lfo = ac.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.045 + i * 0.013;
      const lfoGain = ac.createGain();
      lfoGain.gain.value = v.gain * 0.55;
      lfo.connect(lfoGain).connect(g.gain);
      osc.connect(g).connect(padFilter);
      osc.start();
      lfo.start();
      voiceNodes.push({ osc, g, lfo, ratio: v.ratio });
    }

    // Brown-noise "room air".
    const noiseBuf = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < nd.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      nd[i] = last * 3.2;
    }
    const noise = ac.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;
    const noiseFilter = ac.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = 260;
    const noiseGain = ac.createGain();
    noiseGain.gain.value = 0.055;
    noise.connect(noiseFilter).connect(noiseGain).connect(dry);
    const nLfo = ac.createOscillator();
    nLfo.frequency.value = 0.07;
    const nLfoGain = ac.createGain();
    nLfoGain.gain.value = 0.018;
    nLfo.connect(nLfoGain).connect(noiseGain.gain);
    noise.start();
    nLfo.start();

    this.nodes = { master, dry, wet, convolver, padFilter, voiceNodes, noiseGain };
    this.master = master;
  }

  async enable() {
    if (!this.supported) return false;
    try {
      if (!this.ac) this._build();
      if (this.ac.state === 'suspended') await this.ac.resume();
      const t = this.ac.currentTime;
      this.nodes.master.gain.cancelScheduledValues(t);
      this.nodes.master.gain.setValueAtTime(Math.max(0.0001, this.nodes.master.gain.value), t);
      this.nodes.master.gain.linearRampToValueAtTime(this.masterTarget, t + 1.1);
      this.enabled = true;
      return true;
    } catch {
      return false;
    }
  }

  disable() {
    this.enabled = false;
    if (!this.ac || !this.nodes) return;
    try {
      const t = this.ac.currentTime;
      const g = this.nodes.master.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(Math.max(0.0001, g.value), t);
      g.linearRampToValueAtTime(0.0001, t + 0.45);
    } catch {
      /* noop */
    }
  }

  setPalette(id) {
    this.paletteId = id;
    if (!this.ac || !this.nodes) return;
    try {
      const t = this.ac.currentTime;
      const root = this.rootFreq;
      for (const v of this.nodes.voiceNodes) {
        v.osc.frequency.setTargetAtTime(root * v.ratio, t, 0.7);
      }
    } catch {
      /* noop */
    }
  }

  _bell(ratio, strength = 1) {
    if (!this.ac || !this.nodes || !this.enabled) return;
    const ac = this.ac;
    const t = ac.currentTime + 0.01;
    const freq = this.rootFreq * ratio * 2;
    const partials = [
      { mult: 1, gain: 0.075, decay: 1.9 },
      { mult: 2.01, gain: 0.028, decay: 1.2 },
      { mult: 3.02, gain: 0.012, decay: 0.75 },
    ];
    for (const p of partials) {
      const osc = ac.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * p.mult;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(p.gain * strength, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t + p.decay);
      osc.connect(g);
      g.connect(this.nodes.dry);
      g.connect(this.nodes.convolver);
      osc.start(t);
      osc.stop(t + p.decay + 0.15);
    }
  }

  _click(strength = 1) {
    if (!this.ac || !this.nodes || !this.enabled) return;
    const ac = this.ac;
    const t = ac.currentTime + 0.005;
    const len = Math.floor(ac.sampleRate * 0.11);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - u, 4.2);
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 0.8;
    const g = ac.createGain();
    g.gain.value = 0.16 * strength;
    src.connect(bp).connect(g);
    g.connect(this.nodes.dry);
    g.connect(this.nodes.convolver);
    src.start(t);
    // A tiny mechanical thunk under the click.
    const thud = ac.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(120, t);
    thud.frequency.exponentialRampToValueAtTime(58, t + 0.09);
    const tg = ac.createGain();
    tg.gain.setValueAtTime(0.0001, t);
    tg.gain.exponentialRampToValueAtTime(0.09 * strength, t + 0.008);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    thud.connect(tg).connect(this.nodes.dry);
    thud.start(t);
    thud.stop(t + 0.2);
  }

  holdStart() {
    this.holdActive = true;
    if (!this.ac || !this.nodes || !this.enabled) return;
    try {
      const t = this.ac.currentTime;
      this.nodes.padFilter.frequency.cancelScheduledValues(t);
      this.nodes.padFilter.frequency.setTargetAtTime(1500, t, 0.35);
    } catch {
      /* noop */
    }
  }

  holdEnd(power = 1) {
    this.holdActive = false;
    if (!this.ac || !this.nodes || !this.enabled) return;
    try {
      const t = this.ac.currentTime;
      this.nodes.padFilter.frequency.cancelScheduledValues(t);
      this.nodes.padFilter.frequency.setTargetAtTime(620, t, 0.6);
      const ratio = BELL_RATIOS[this.bellStep % BELL_RATIOS.length];
      this.bellStep += 1;
      this._bell(ratio, 0.6 + Math.min(0.6, power * 0.4));
    } catch {
      /* noop */
    }
  }

  /** Abort an exposure without ringing the bell (pointer cancel, blur, scroll). */
  holdCancel() {
    this.holdActive = false;
    if (!this.ac || !this.nodes || !this.enabled) return;
    try {
      const t = this.ac.currentTime;
      this.nodes.padFilter.frequency.cancelScheduledValues(t);
      this.nodes.padFilter.frequency.setTargetAtTime(620, t, 0.4);
    } catch {
      /* noop */
    }
  }

  shutter(strength = 1) {
    this._click(strength);
  }

  /** Save/export feedback uses the same shutter, slightly softer. */
  save() {
    this._click(0.75);
  }
}
