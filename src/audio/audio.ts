import { CONFIG } from '../config';
import { clamp, lerp, rng } from '../core/math';
import type { WorldId } from '../worlds/types';
import { airCutoff, bang, crackling, whistle } from '../worlds/fireworks';
import { brownNoise, crack, impulse, reversed, shatter, whiteNoise } from './synth';

export interface SoundState {
  /** how present each world is, 0..1; a dive blends two of them */
  worlds: Partial<Record<WorldId, number>>;
  /** 0..1, ear against the glass */
  muffle: number;
  /** speed of time, 1 = normal */
  timeScale: number;
  storm: number;
  /** how fast you travel, 0..1 */
  speed: number;
}
/** a sound that can be faded as a whole */
type Bus = { dry: GainNode; echo: GainNode };
/** Sounds of several seconds. A new one fades the one before, instead of piling up on it. */
const LASTING = new Set(['midnight', 'hurray', 'whale', 'river-rise', 'sandfall', 'stands', 'settles', 'stillness', 'tremble', 'swirl', 'eye', 'smile', 'pet', 'voices', 'paperfly']);
/** seconds between two shouted numbers: whoever races through a countdown hears one shout, not ten at once */
const COUNT_GAP = 0.6;
type Vec = { x: number; y: number; z: number };

/** Four chords in D minor. Every world plays the same ones, each on its own instrument, so crossing the glass never clashes. */
const CHORDS: readonly (readonly number[])[] = [
  [38, 57, 60, 64, 65], // Dm9
  [34, 57, 58, 62, 65], // Bb maj7
  [41, 57, 60, 64, 67], // F maj9
  [36, 55, 58, 62, 64], // C7 without its root's shine
];
const BAR = 9;
const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

interface Layer {
  gain: GainNode;
  send: GainNode;
  /** how much this world echoes */
  reverb: number;
  music: GainNode;
  /** set every frame from the storm, speed and so on */
  tune: (s: SoundState, at: number) => void;
  /** plays this world's part of the chord starting at `at` */
  play: (chord: readonly number[], at: number) => void;
}

/**
 * All sound, synthesised. Nothing exists until the first gesture, because browsers forbid sound before it.
 *
 *   world ambience + music -> glass filter (muffles, and sinks in slow motion) -> master
 *   effects (cracks, shatter, whale) -> master
 */
export class GlobeAudio {
  muted = false;
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  /** the worlds step back a little while the keeper speaks */
  private duck!: GainNode;
  /** everything that belongs to the keeper: the voice, and the small bells around it */
  private spell!: GainNode;
  private told = false;
  private nextSpark = 0;
  private glass!: BiquadFilterNode;
  private effects!: GainNode;
  private echo!: GainNode;
  /** where the one-off sounds of the current place go, dry and with its echo; both are swapped when you leave */
  private scene!: Bus;
  private stage!: GainNode;
  private stageEcho!: GainNode;
  /** the long sounds that are going on, by name */
  private readonly lasting = new Map<string, Bus>();
  private lastCount = 0;
  private layers!: Partial<Record<WorldId, Layer>>;
  private clock!: PannerNode;
  private clockGain!: GainNode;
  private tramPan!: PannerNode;
  private tramGain!: GainNode;
  private sloshGain!: GainNode;
  private sloshTone!: BiquadFilterNode;
  private rush!: GainNode;
  private rushTone!: BiquadFilterNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  private nextBar = 0;
  private bar = 0;
  private nextTick = 0;
  private nextBlip = 0;
  private lastCrack = 0;
  private lastShard = 0;
  private readonly random = rng(42);

  /** Loudest sample right now, 0..1. For tests: silence and clipping are easy to miss without ears. */
  peak(): number {
    if (!this.meter) return 0;
    const d = new Float32Array(this.meter.fftSize);
    this.meter.getFloatTimeDomainData(d);
    return d.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  }
  private meter: AnalyserNode | null = null;

  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  /** Call from a click, tap or key press. */
  wake(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return;
    }
    if (typeof AudioContext === 'undefined') return;
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.build(this.ctx);
    document.addEventListener('visibilitychange', () => void (document.hidden ? this.ctx?.suspend() : this.ctx?.resume()));
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : CONFIG.audio.master, this.ctx.currentTime, 0.12);
  }

  // ------------------------------------------------------------ building

  private build(c: AudioContext): void {
    const rate = c.sampleRate;
    const add = (name: string, ...channels: Float32Array<ArrayBuffer>[]): void => {
      const b = c.createBuffer(channels.length, channels[0]!.length, rate);
      channels.forEach((d, i) => b.copyToChannel(d, i));
      this.buffers.set(name, b);
    };
    add('white', whiteNoise(rate, 3));
    add('brown', brownNoise(rate, 7, 2), brownNoise(rate, 7, 3));
    const broken = shatter(rate);
    add('shatter', broken);
    add('mend', reversed(broken));
    add('fw-bang', bang(rate, 1));
    add('fw-pop', bang(rate, 0));
    add('fw-crackle', crackling(rate));
    add('fw-whistle', whistle(rate));
    for (let i = 0; i < 3; i++) add(`crack${i}`, crack(rate, 11 + i));

    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.ratio.value = 5;
    limiter.connect(c.destination);
    this.meter = c.createAnalyser();
    limiter.connect(this.meter);
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.master.gain.setTargetAtTime(this.muted ? 0 : CONFIG.audio.master, c.currentTime, 0.9); // fade in
    this.master.connect(limiter);

    this.glass = c.createBiquadFilter();
    this.glass.type = 'lowpass';
    this.glass.frequency.value = 18000;
    this.glass.Q.value = 0.6;
    this.duck = this.amp(1, this.master);
    this.glass.connect(this.duck);

    const reverb = c.createConvolver();
    const room = c.createBuffer(2, Math.floor(rate * 4.2), rate);
    room.copyToChannel(impulse(rate, 4.2, 21), 0);
    room.copyToChannel(impulse(rate, 4.2, 22), 1);
    reverb.buffer = room;
    this.echo = c.createGain();
    this.echo.connect(reverb).connect(this.glass);

    this.spell = this.amp(1, this.master);
    this.spell.connect(this.amp(0.5, this.echo));

    this.effects = c.createGain();
    this.effects.gain.value = CONFIG.audio.effects;
    this.effects.connect(this.master);
    this.scene = this.bus();

    this.layers = { desk: this.desk(), city: this.city(), drowned: this.drowned(), egypt: this.egypt(), chongqing: this.chongqing(), kingston: this.kingston(), tokyo: this.tokyo(), hoian: this.hoian(), rio: this.rio(), home: this.home() };

    // liquid moving in the globe while you shake it
    this.sloshGain = c.createGain();
    this.sloshGain.gain.value = 0;
    this.sloshTone = this.filter('bandpass', 700, 1.1);
    this.loop('brown', 1.6).connect(this.sloshTone).connect(this.sloshGain).connect(this.effects);
    // cold air rushing past your ears
    this.rush = c.createGain();
    this.rush.gain.value = 0;
    this.rushTone = this.filter('bandpass', 500, 0.7);
    this.loop('white', 0.7).connect(this.rushTone).connect(this.rush).connect(this.effects);
    this.nextBar = c.currentTime + 0.6;
    this.nextTick = c.currentTime + 1;
  }

  private filter(type: BiquadFilterType, f: number, q = 0.7): BiquadFilterNode {
    const n = this.ctx!.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    return n;
  }
  private loop(name: string, rate = 1): AudioBufferSourceNode {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.buffers.get(name)!;
    s.loop = true;
    s.playbackRate.value = rate;
    s.start(0, this.random() * s.buffer.duration);
    return s;
  }
  private amp(value: number, to: AudioNode): GainNode {
    const g = this.ctx!.createGain();
    g.gain.value = value;
    g.connect(to);
    return g;
  }
  private bus(dry: AudioNode = this.effects, echo: AudioNode = this.echo): Bus {
    return { dry: this.amp(1, dry), echo: this.amp(1, echo) };
  }
  private fadeOut({ dry, echo }: Bus, seconds: number): void {
    for (const g of [dry, echo]) g.gain.setTargetAtTime(0, this.ctx!.currentTime, seconds / 4);
    setTimeout(() => {
      dry.disconnect();
      echo.disconnect();
    }, seconds * 2000);
  }
  /** You leave a place: whatever still sounds there stays behind. */
  leave(): void {
    if (!this.ctx) return;
    this.fadeOut(this.scene, 0.9);
    this.scene = this.bus();
    this.lasting.clear();
    this.lastCount = 0;
  }
  /** A slow wobble added to a parameter. */
  private wobble(target: AudioParam, frequency: number, depth: number): void {
    const o = this.ctx!.createOscillator();
    o.frequency.value = frequency;
    const g = this.ctx!.createGain();
    g.gain.value = depth;
    o.connect(g).connect(target);
    o.start();
  }
  private panner(near: number): PannerNode {
    const p = this.ctx!.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = near;
    p.rolloffFactor = 1.1;
    return p;
  }
  private layer(reverb: number): { gain: GainNode; send: GainNode; reverb: number; music: GainNode; air: GainNode } {
    const gain = this.amp(0, this.glass);
    const music = this.amp(CONFIG.audio.music, gain);
    const send = this.amp(0, this.echo);
    music.connect(send);
    const air = this.amp(CONFIG.audio.ambience, gain);
    return { gain, send, reverb, music, air };
  }

  /** Quiet room at night: walls, a clock, snow against the window. Felt piano. */
  private desk(): Layer {
    const { gain, send, reverb, music, air } = this.layer(0.5);
    this.loop('brown').connect(this.filter('lowpass', 210)).connect(this.amp(0.42, air));
    const outside = this.amp(0.05, air);
    const tone = this.filter('bandpass', 420, 1.4);
    this.wobble(tone.frequency, 0.07, 130);
    this.wobble(outside.gain, 0.11, 0.025);
    this.loop('white', 0.6).connect(tone).connect(outside);
    this.clock = this.panner(0.5);
    this.clockGain = this.amp(0.5, air);
    this.clock.connect(this.clockGain);
    return {
      gain, send, reverb, music,
      tune: (s, at) => void outside.gain.setTargetAtTime(0.04 + 0.05 * s.storm, at, 0.4),
      play: (chord, at) => {
        const order = [0, 2, 4, 3, 1];
        order.forEach((k, i) => {
          if (i > 1 && this.random() < 0.35) return;
          this.piano(chord[k]!, at + i * (BAR / 6) + this.random() * 0.09, k === 0 ? 0.3 : 0.2, music);
        });
        if (this.random() < 0.6) this.piano(chord[2 + Math.floor(this.random() * 3)]! + 12, at + BAR * 0.8, 0.11, music);
      },
    };
  }

  /** Snowy street: wind between houses, the hush of falling snow, a far-off tram. Glass bells over a soft pad. */
  private city(): Layer {
    const { gain, send, reverb, music, air } = this.layer(0.85);
    this.loop('brown', 0.8).connect(this.filter('lowpass', 160)).connect(this.amp(0.5, air));
    const wind = this.amp(0.1, air);
    const low = this.filter('bandpass', 380, 2.2);
    const high = this.filter('bandpass', 950, 5);
    const howl = this.amp(0.05, air);
    this.wobble(low.frequency, 0.09, 160);
    this.wobble(high.frequency, 0.13, 320);
    this.wobble(wind.gain, 0.061, 0.04);
    this.loop('white', 0.5).connect(low).connect(wind);
    this.loop('white', 0.8).connect(high).connect(howl);
    this.loop('white').connect(this.filter('highpass', 5200)).connect(this.amp(0.008, air)); // flakes landing
    this.tramPan = this.panner(7);
    this.tramGain = this.amp(0, this.tramPan);
    this.tramPan.connect(air);
    this.loop('brown', 1.3).connect(this.filter('lowpass', 420)).connect(this.tramGain);
    const rails = this.amp(0.05, this.tramGain);
    this.wobble(rails.gain, 3.1, 0.04);
    this.loop('white', 0.9).connect(this.filter('bandpass', 2300, 9)).connect(rails);
    return {
      gain, send, reverb, music,
      tune: (s, at) => {
        wind.gain.setTargetAtTime(0.1 + 0.42 * s.storm + 0.05 * s.speed, at, 0.5);
        howl.gain.setTargetAtTime(0.02 + 0.13 * s.storm * s.storm, at, 0.8);
      },
      play: (chord, at) => {
        this.pad(chord, at, 0.05, 900, music);
        for (let i = 0; i < 4; i++) if (this.random() < 0.62) this.bell(chord[1 + Math.floor(this.random() * 4)]! + 24, at + this.random() * BAR, 0.05, music);
      },
    };
  }

  /** Under water: pressure, far groans of metal, bubbles. A choir-like pad that swells like the tide. */
  private drowned(): Layer {
    const { gain, send, reverb, music, air } = this.layer(1.2);
    const deep = this.amp(0.85, air);
    this.wobble(deep.gain, 0.08, 0.25);
    this.loop('brown', 0.6).connect(this.filter('lowpass', 130)).connect(deep);
    const wash = this.filter('bandpass', 300, 0.8);
    this.wobble(wash.frequency, 0.06, 120);
    const flow = this.amp(0.07, air);
    this.loop('white', 0.35).connect(wash).connect(flow);
    return {
      gain, send, reverb, music,
      tune: (s, at) => void flow.gain.setTargetAtTime(0.06 + 0.16 * s.storm + 0.05 * s.speed, at, 0.6),
      play: (chord, at) => {
        this.pad(chord, at, 0.075, 430, music);
        if (this.random() < 0.55) this.groan(at + 1 + this.random() * 6, music);
      },
    };
  }

  /** Desert night: wide low wind, sand hissing along the ground, a fire. An oud plays alone. */
  private egypt(): Layer {
    const { gain, send, reverb, music, air } = this.layer(0.7);
    const wind = this.amp(0.16, air);
    const low = this.filter('bandpass', 210, 1.1);
    this.wobble(low.frequency, 0.05, 80);
    this.wobble(wind.gain, 0.083, 0.06);
    this.loop('white', 0.45).connect(low).connect(wind);
    const hiss = this.amp(0.012, air);
    const thin = this.filter('bandpass', 3600, 0.8);
    this.wobble(thin.frequency, 0.11, 900);
    this.wobble(hiss.gain, 0.17, 0.008);
    this.loop('white').connect(thin).connect(hiss);
    this.loop('brown', 1.2).connect(this.filter('bandpass', 190, 0.8)).connect(this.amp(0.16, air)); // body of the fire
    return {
      gain, send, reverb, music,
      tune: (s, at) => {
        wind.gain.setTargetAtTime(0.15 + 0.4 * s.storm + 0.05 * s.speed, at, 0.6);
        hiss.gain.setTargetAtTime(0.012 + 0.06 * s.storm, at, 0.5);
      },
      play: (chord, at) => {
        for (let i = 0; i < 9; i++) this.burst('white', at + this.random() * BAR, 0.004 + this.random() * 0.008, 0.05 + 0.12 * this.random() ** 3, this.filter('bandpass', 1400 + this.random() * 2600, 2), air);
        this.pluck(chord[0]!, at, 0.34, music);
        // a phrase that wanders up the chord and falls back, never quite in time
        let when = at + BAR * (0.14 + this.random() * 0.08);
        const line = this.random() < 0.5 ? [1, 2, 3, 2] : [3, 4, 3, 1];
        for (const k of line) {
          if (this.random() < 0.82) this.pluck(chord[k]! + 12, when, 0.2 + this.random() * 0.07, music);
          if (this.random() < 0.22) for (let r = 1; r < 4; r++) this.pluck(chord[k]! + 12, when + r * 0.105, 0.13 - r * 0.02, music);
          when += BAR * (0.13 + this.random() * 0.07);
        }
      },
    };
  }

  // --- Kingston ---------------------------------------------------------------------------------
  /** A campus under deep snow: hardly any wind, everything soft. The chords come from an organ behind stone walls. */
  private kingston(): Layer {
    const { gain, send, reverb, music, air } = this.layer(1.1);
    this.loop('brown', 0.7).connect(this.filter('lowpass', 140)).connect(this.amp(0.42, air));
    const wind = this.amp(0.05, air);
    const branches = this.filter('bandpass', 620, 1.8);
    this.wobble(branches.frequency, 0.08, 190);
    this.wobble(wind.gain, 0.053, 0.03);
    this.loop('white', 0.5).connect(branches).connect(wind);
    this.loop('white').connect(this.filter('highpass', 5600)).connect(this.amp(0.006, air)); // flakes landing
    const walls = this.filter('lowpass', 1500, 0.5);
    walls.connect(music);
    return {
      gain, send, reverb, music,
      tune: (s, at) => void wind.gain.setTargetAtTime(0.05 + 0.4 * s.storm + 0.04 * s.speed, at, 0.6),
      play: (chord, at) => chord.forEach((n, i) => this.organ(n, at + i * 0.05, i ? 0.034 : 0.05, walls)),
    };
  }
  /** Stopped flute pipes: a fundamental, its third harmonic, a little breath, and a tremulant. */
  private organ(note: number, at: number, loud: number, to: AudioNode): void {
    const pipe = this.envelope(at, 0.35, loud, BAR * 0.42, to);
    pipe.gain.cancelScheduledValues(at + 0.35);
    pipe.gain.linearRampToValueAtTime(loud, at + 0.35);
    pipe.gain.setTargetAtTime(0, at + BAR * 0.86, 0.5);
    for (const [k, a] of [[1, 1], [2, 0.22], [3, 0.16], [4, 0.05]] as const) this.tone('sine', hz(note) * k * (1 + (this.random() - 0.5) * 0.0015), at, BAR * 1.35).connect(this.amp(a, pipe));
    this.burst('white', at, 0.05, loud * 0.12, this.filter('bandpass', hz(note) * 3, 3), to);
  }
  private kingstonCue(name: string, t: number, out: AudioNode): boolean {
    if (name === 'toll') this.toll(t, 0.5, out);
    else if (name === 'stop') {
      // the twelfth stroke, and with it the world: its echo runs up instead of dying
      this.toll(t, 0.75, out);
      for (const [n, k] of [[74, 1], [81, 1.003], [86, 0.998]] as const) {
        const g = this.envelope(t + 0.5, 3.2, 0.045, 3.5, this.stage);
        this.tone('sine', hz(n) * k, t + 0.5, 16).connect(g);
      }
    } else if (name === 'go') {
      const f = this.filter('lowpass', 200, 0.6);
      f.frequency.setValueAtTime(180, t);
      f.frequency.exponentialRampToValueAtTime(3600, t + 0.45);
      this.burst('white', t, 0.8, 0.4, f, this.stage);
      const o = this.tone('sine', 70, t, 1);
      o.frequency.exponentialRampToValueAtTime(38, t + 0.6);
      o.connect(this.envelope(t, 0.01, 0.4, 0.22, this.stage));
    } else if (name === 'branch') {
      this.burst('white', t, 0.02, 0.35, this.filter('bandpass', 1300, 3), out);
      this.burst('white', t + 0.12, 1.1, 0.4, this.filter('lowpass', 1500), out);
      for (let i = 0; i < 5; i++) this.burst('brown', t + 0.75 + this.random() * 0.8, 0.05, 0.8, this.filter('lowpass', 300), out);
    } else return false;
    return true;
  }
  /** A big bronze bell on D: hum, prime, minor third, fifth, octave, each dying at its own speed. */
  private toll(t: number, loud: number, to: AudioNode): void {
    const f = hz(50);
    for (const [k, a, r] of [[0.5, 0.5, 3.4], [1, 0.6, 2.4], [1.19, 0.5, 1.7], [1.5, 0.2, 1.1], [2, 0.55, 1.3], [2.52, 0.2, 0.6], [3.01, 0.18, 0.5], [4.1, 0.12, 0.28]] as const) {
      this.tone('sine', f * k, t, 12).connect(this.envelope(t, 0.004, loud * a, r, to));
      this.tone('sine', f * k * 1.0025, t, 12).connect(this.envelope(t, 0.004, loud * a * 0.4, r, to));
    }
    this.burst('white', t, 0.02, loud * 0.5, this.filter('bandpass', 1500, 1.2), to);
  }
  // --- end of Kingston --------------------------------------------------------------------------

  /** Riverside at midnight: a wide slow river, a crowd, wood creaking against wood. A guzheng, and now and then a bamboo flute. */
  private chongqing(): Layer {
    const { gain, send, reverb, music, air } = this.layer(1.0);
    const deep = this.amp(0.42, air);
    this.wobble(deep.gain, 0.09, 0.14);
    this.loop('brown', 0.75).connect(this.filter('lowpass', 240)).connect(deep);
    const lap = this.filter('bandpass', 640, 0.7);
    this.wobble(lap.frequency, 0.13, 240);
    const water = this.amp(0.055, air);
    this.wobble(water.gain, 0.21, 0.03);
    this.loop('white', 0.5).connect(lap).connect(water);
    // many people talking: noise in the two bands of a voice, swelling at different speeds
    for (const [f, q, loud, speed] of [[430, 2.4, 0.075, 0.37], [1050, 3, 0.036, 0.53]] as const) {
      const g = this.amp(loud, air);
      this.wobble(g.gain, speed, loud * 0.4);
      this.wobble(g.gain, speed * 3.7, loud * 0.25);
      this.loop('white', 0.8).connect(this.filter('bandpass', f, q)).connect(g);
    }
    return {
      gain, send, reverb, music,
      tune: (s, at) => void water.gain.setTargetAtTime(0.055 + 0.15 * s.storm + 0.04 * s.speed, at, 0.6),
      play: (chord, at) => {
        // a run up the strings, then single notes that bend
        [0, 1, 2, 3, 4].forEach((k, i) => this.zither(chord[k]! + (k ? 0 : 12), at + i * 0.085, 0.13 + i * 0.012, music));
        let when = at + BAR * 0.2;
        for (let i = 0; i < 5; i++) {
          if (this.random() < 0.8) this.zither(chord[1 + Math.floor(this.random() * 4)]! + 12, when, 0.16 + this.random() * 0.06, music, this.random() < 0.45);
          when += BAR * (0.1 + this.random() * 0.08);
        }
        if (this.random() < 0.45) this.flute(chord[3]! + 12, at + BAR * 0.35, BAR * 0.4, 0.035, music);
        if (this.random() < 0.7) for (let i = 0; i < 2; i++) this.burst('brown', at + BAR * this.random(), 0.05, 0.3, this.filter('bandpass', 310 + this.random() * 200, 5), air); // hulls touching
        for (let i = 0; i < 5; i++) this.blip(at + this.random() * BAR, 0.02, air);
      },
    };
  }
  /** A steel string over a long wooden box. `bend`: the left hand presses it a tone higher and lets go. */
  private zither(note: number, at: number, loud: number, to: AudioNode, bend = false): void {
    const f = hz(note);
    const bright = this.filter('lowpass', f * 11, 0.8);
    bright.frequency.setValueAtTime(f * 11, at);
    bright.frequency.exponentialRampToValueAtTime(f * 2, at + 1.1);
    bright.connect(this.envelope(at, 0.002, loud * 0.42, 0.75, to));
    for (const [type, k, a] of [['sawtooth', 1, 0.5], ['triangle', 2.002, 0.45], ['sine', 3.01, 0.2]] as const) {
      const o = this.tone(type, f * k, at, 4);
      o.detune.setValueAtTime(14, at);
      o.detune.setTargetAtTime(0, at, 0.02);
      if (bend) {
        o.detune.setTargetAtTime(200, at + 0.32, 0.05);
        o.detune.setTargetAtTime(0, at + 0.75, 0.08);
      }
      o.connect(this.amp(a, bright));
    }
    this.burst('white', at, 0.004, loud * 0.2, this.filter('bandpass', 3400, 1.6), to);
  }
  /** Bamboo flute: nearly a sine, with breath around it. */
  private flute(note: number, at: number, length: number, loud: number, to: AudioNode): void {
    const f = hz(note);
    const g = this.envelope(at, 0.35, loud, length * 0.35, to);
    const o = this.tone('triangle', f, at, length * 2);
    const v = this.ctx!.createGain();
    v.gain.setValueAtTime(0, at);
    v.gain.linearRampToValueAtTime(f * 0.009, at + length * 0.6);
    this.tone('sine', 4.8, at, length * 2).connect(v).connect(o.frequency);
    o.connect(this.filter('lowpass', f * 2.5)).connect(g);
    this.burst('white', at, length * 0.6, loud * 0.5, this.filter('bandpass', f * 2, 4), to);
  }

  /** Copacabana: surf that comes in and draws back, a very large happy crowd, a samba far down the beach, a nylon guitar close by and sometimes a cavaquinho. */
  private rio(): Layer {
    const { gain, send, reverb, music, air } = this.layer(0.55);
    const surf = this.amp(0.17, air);
    this.wobble(surf.gain, 0.085, 0.1);
    const roll = this.filter('lowpass', 900, 0.4);
    this.wobble(roll.frequency, 0.085, 520);
    this.loop('white', 0.6).connect(roll).connect(surf);
    this.loop('brown', 0.8).connect(this.filter('lowpass', 170)).connect(this.amp(0.4, air));
    for (const [f, q, loud, speed] of [[480, 2.2, 0.1, 0.31], [1150, 2.8, 0.05, 0.47], [2300, 3, 0.012, 0.7]] as const) {
      const g = this.amp(loud, air);
      this.wobble(g.gain, speed, loud * 0.4);
      this.wobble(g.gain, speed * 3.1, loud * 0.22);
      this.loop('white', 0.85).connect(this.filter('bandpass', f, q)).connect(g);
    }
    const far = this.filter('lowpass', 1500, 0.4);
    far.connect(this.amp(0.5, music));
    const step = BAR / 64; // sixteenths of a slow samba, about 100 beats a minute
    return {
      gain, send, reverb, music,
      tune: (s, at) => void surf.gain.setTargetAtTime(0.17 + 0.2 * s.storm + 0.05 * s.speed, at, 0.6),
      play: (chord, at) => {
        for (let i = 0; i < 64; i++) {
          const t = at + i * step, k = i % 16;
          this.burst('white', t, 0.02, k % 4 === 0 ? 0.05 : k % 2 ? 0.02 : 0.032, this.filter('highpass', 5200), far); // shaker
          if (k % 8 === 4 || k % 8 === 0) { // surdo: soft on one, open on two
            const o = this.tone('sine', k % 8 ? 62 : 74, t, 0.8);
            o.frequency.exponentialRampToValueAtTime(k % 8 ? 48 : 60, t + 0.12);
            o.connect(this.envelope(t, 0.006, k % 8 ? 0.42 : 0.16, 0.16, far));
          }
          if ([0, 3, 5, 7, 10, 12, 14].includes(k)) this.tone('triangle', k % 5 ? 760 : 980, t, 0.12).connect(this.envelope(t, 0.002, 0.07, 0.03, far)); // tamborim
        }
        // the thumb and three fingers of a bossa pattern
        for (const b of [0, 1, 2, 3]) {
          const t = at + b * 16 * step;
          this.nylon(chord[0]! + (b % 2 ? 7 : 0) + (chord[0]! < 36 ? 12 : 0), t, 0.2, music);
          this.nylon(chord[0]! + 12, t + 8 * step, 0.13, music);
          for (const k of [0, 3, 6, 10, 13]) if (b % 2 || k !== 13) [1, 2, 3, 4].forEach((n, i) => this.nylon(chord[n]!, t + k * step + i * 0.007, 0.055 + this.random() * 0.02, music));
        }
        if (this.random() < 0.6) {
          let when = at + BAR * 0.25;
          for (let i = 0; i < 9; i++, when += step * [2, 1, 3, 2][i % 4]!) this.nylon(chord[1 + Math.floor(this.random() * 4)]! + 24, when, 0.05, music, true);
        }
      },
    };
  }
  /** A plucked nylon string, or the small bright cavaquinho with its steel ones. */
  private nylon(note: number, at: number, loud: number, to: AudioNode, steel = false): void {
    const f = hz(note);
    const body = this.filter('lowpass', f * (steel ? 9 : 5), 0.6);
    body.frequency.setValueAtTime(f * (steel ? 9 : 5), at);
    body.frequency.exponentialRampToValueAtTime(f * 1.5, at + (steel ? 0.25 : 0.5));
    body.connect(this.envelope(at, 0.003, loud, steel ? 0.14 : 0.34, to));
    this.tone('triangle', f, at, 2).connect(this.amp(0.8, body));
    this.tone(steel ? 'sawtooth' : 'sine', f * 2.002, at, 2).connect(this.amp(steel ? 0.3 : 0.25, body));
    this.burst('white', at, 0.004, loud * 0.12, this.filter('bandpass', steel ? 4200 : 1900, 1.4), to);
  }
  private rioCue(name: string, t: number, strength: number, out: AudioNode): boolean {
    if (name === 'wave') { // one wave: it draws back, lifts, and people laugh
      const f = this.filter('lowpass', 300, 0.6);
      f.frequency.setValueAtTime(260, t);
      f.frequency.exponentialRampToValueAtTime(900 + 1700 * strength, t + 1.1);
      f.frequency.exponentialRampToValueAtTime(320, t + 2.2);
      this.burst('white', t, 1.5, 0.22 + 0.2 * strength, f, this.stage);
      this.burst('brown', t + 0.2, 1.4, 0.7, this.filter('lowpass', 160 + 120 * strength), this.stage);
      this.shout(t + 0.35, 0.4 + 0.4 * strength);
    } else if (name === 'stands') { // the seventh stays: no crash, a chord of glass
      [62, 69, 74, 81, 86].forEach((n, i) => this.tone('sine', hz(n) * (1 + i * 0.0006), t + i * 0.22, 14).connect(this.envelope(t + i * 0.22, 2, 0.045, 3.2, this.stage)));
    } else if (name === 'settles') {
      const f = this.filter('lowpass', 1500, 0.4);
      f.frequency.setValueAtTime(1500, t);
      f.frequency.exponentialRampToValueAtTime(420, t + 7);
      this.burst('white', t, 6, 0.3, f, this.stage);
      for (let i = 0; i < 40; i++) this.blip(t + 1 + this.random() * 6, 0.03, this.stage);
    } else if (name === 'offering') [74, 81].forEach((n, i) => this.bell(n, t + i * 0.12, 0.13, out));
    else if (name === 'candle') this.burst('white', t, 0.12, 0.3, this.filter('bandpass', 700, 0.8), out);
    else if (name === 'bulbs') [81, 84, 88, 86, 93].forEach((n, i) => this.bell(n, t + i * 0.08, 0.06, out));
    else return false;
    return true;
  }

  /** Winter street before a temple: a slow crowd, wooden soles on stone, coins and fires far off. Koto, and a flute that is mostly breath. */
  private tokyo(): Layer {
    const { gain, send, reverb, music, air } = this.layer(0.8);
    this.loop('brown', 0.9).connect(this.filter('lowpass', 180)).connect(this.amp(0.3, air));
    // many quiet voices: three bands that come and go on their own
    const voices = this.amp(0.5, air);
    for (const [f, q, loud, rate] of [[330, 1.6, 0.13, 0.21], [610, 2.2, 0.085, 0.33], [1250, 2.4, 0.03, 0.47]] as const) {
      const band = this.filter('bandpass', f, q);
      this.wobble(band.frequency, rate, f * 0.16);
      const g = this.amp(loud, voices);
      this.wobble(g.gain, rate * 1.7, loud * 0.4);
      this.loop('white', 0.5 + rate).connect(band).connect(g);
    }
    return {
      gain, send, reverb, music,
      tune: (s, at) => void voices.gain.setTargetAtTime(0.5 + 0.12 * s.speed, at, 0.6),
      play: (chord, at) => {
        for (let i = 0; i < 16; i++) this.burst('white', at + this.random() * BAR, 0.012, 0.03 + this.random() * 0.03, this.filter('bandpass', 480 + this.random() * 500, 3), air); // steps
        this.koto(chord[0]! + 12, at, 0.3, music);
        // a fast run over the strings now and then, otherwise single notes with room round them
        const run = this.random() < 0.3;
        let when = at + BAR * (run ? 0.3 : 0.12 + this.random() * 0.08);
        for (const k of run ? [4, 3, 2, 1, 2] : [1, 3, 2, 4]) {
          if (run || this.random() < 0.8) this.koto(chord[k]! + 12, when, 0.17 + this.random() * 0.07, music);
          when += run ? 0.13 : BAR * (0.14 + this.random() * 0.07);
        }
        if (this.random() < 0.6) this.breathFlute(chord[2 + Math.floor(this.random() * 3)]! + 12, at + BAR * 0.42, 3.2, 0.05, music);
      },
    };
  }
  // --- Home -------------------------------------------------------------------------------------
  /** A house after the guests have gone: a fridge, wind at the chimney, a clock. An old piano, close by, a little out of tune. */
  private home(): Layer {
    const { gain, send, reverb, music, air } = this.layer(0.28);
    this.loop('brown', 0.9).connect(this.filter('lowpass', 170)).connect(this.amp(0.34, air));
    const wind = this.amp(0.045, air);
    const chimney = this.filter('bandpass', 310, 3.2);
    this.wobble(chimney.frequency, 0.07, 90);
    this.wobble(wind.gain, 0.09, 0.028);
    this.loop('white', 0.5).connect(chimney).connect(wind);
    this.loop('white').connect(this.filter('highpass', 5800)).connect(this.amp(0.004, air)); // flakes against the panes
    // the fridge in the kitchen
    const hum = this.ctx!.createOscillator();
    hum.type = 'triangle';
    hum.frequency.value = 50;
    hum.connect(this.filter('lowpass', 160)).connect(this.amp(0.035, air));
    hum.start();
    return {
      gain, send, reverb, music,
      tune: (s, at) => void wind.gain.setTargetAtTime(0.045 + 0.34 * s.storm + 0.03 * s.speed, at, 0.6),
      play: (chord, at) => {
        this.upright(chord[0]!, at, 0.26, music);
        [1, 3, 2, 4].forEach((k, i) => {
          if (i === 3 && this.random() < 0.4) return;
          this.upright(chord[k]! + (i === 3 ? 12 : 0), at + BAR * (0.11 + i * 0.13) + this.random() * 0.12, 0.17 - i * 0.015, music);
        });
        for (let i = 0; i < 9; i++) this.burst('white', at + i, 0.005, i % 2 ? 0.05 : 0.065, this.filter('bandpass', i % 2 ? 1900 : 2300, 6), air); // the kitchen clock
        if (this.random() < 0.5) this.burst('brown', at + BAR * this.random(), 0.05, 0.22, this.filter('bandpass', 420 + this.random() * 300, 6), air); // a floorboard
      },
    };
  }
  /** An upright piano nobody has tuned for years: three strings that no longer agree, felt, and the knock of the key. */
  private upright(note: number, at: number, loud: number, to: AudioNode): void {
    const f = hz(note);
    const age = (((note * 7919) % 17) - 8) * 1.1; // every key is wrong in its own way, always the same
    const soft = this.filter('lowpass', 620 + f * 1.5);
    soft.connect(this.envelope(at, 0.007, loud, 0.85 + 30 / note, to));
    for (const [m, a] of [[1, 0.9], [2.004, 0.3], [3.015, 0.13], [4.04, 0.06]] as const) for (const cents of [-4.5, 5]) {
      const o = this.tone('sine', f * m, at, 6);
      o.detune.value = age + cents;
      o.connect(this.amp(a / 2, soft));
    }
    this.burst('brown', at, 0.012, loud * 0.35, this.filter('lowpass', 420), to);
  }
  private homeCue(name: string, t: number, out: AudioNode): boolean {
    if (name === 'cup') [88, 95].forEach((n, i) => this.bell(n, t + i * 0.02, 0.1, out));
    else if (name === 'switch') this.burst('white', t, 0.006, 0.7, this.filter('bandpass', 2600, 3), out);
    else if (name === 'pet') {
      // purring: a low flutter that comes and goes with the breath
      const g = this.amp(0, out);
      for (let i = 0; i < 3; i++) {
        g.gain.setTargetAtTime(0.5, t + i * 1.3, 0.2);
        g.gain.setTargetAtTime(0.12, t + i * 1.3 + 0.8, 0.2);
      }
      g.gain.setTargetAtTime(0, t + 3.9, 0.3);
      const flutter = this.amp(0.5, g);
      const beat = this.tone('sine', 25, t, 5.5);
      const depth = this.ctx!.createGain();
      depth.gain.value = 0.5;
      beat.connect(depth).connect(flutter.gain);
      const s = this.ctx!.createBufferSource();
      s.buffer = this.buffers.get('brown')!;
      s.start(t, 0, 5.5);
      s.connect(this.filter('bandpass', 170, 0.9)).connect(flutter);
    } else if (name === 'pane') for (const d of [0, 0.17]) { // a knuckle on the window
      this.burst('white', t + d, 0.006, 0.7, this.filter('bandpass', 1500, 4), out);
      this.tone('sine', 420, t + d, 0.3).connect(this.envelope(t + d, 0.002, 0.25, 0.03, out));
    }
    else if (name === 'tremble') {
      // everything on the shelves begins to speak; under it something too large to hear
      for (let i = 0; i < 46; i++) this.bell(84 + Math.floor(this.random() * 16), t + 0.3 + this.random() ** 1.4 * 6, 0.02 * this.random(), this.stage);
      const o = this.tone('sine', 34, t, 9);
      o.frequency.linearRampToValueAtTime(27, t + 7);
      const g = this.envelope(t, 2.2, 0.5, 2.4, this.stage);
      o.connect(g);
      this.burst('brown', t + 0.2, 5, 0.5, this.filter('lowpass', 90), this.stage);
    } else if (name === 'swirl') {
      const f = this.filter('bandpass', 420, 0.8);
      f.frequency.setValueAtTime(320, t);
      f.frequency.linearRampToValueAtTime(1900, t + 2.2);
      f.frequency.linearRampToValueAtTime(500, t + 5.5);
      this.burst('white', t, 6.5, 0.2, f, this.stage);
    } else if (name === 'eye') {
      // the four chords once more, breathed: low strings of air when it finds you
      this.pad([38, 45, 50, 57, 65], t, 0.05, 520, this.stage);
      this.burst('white', t + 0.4, 2.6, 0.11, this.filter('bandpass', 340, 0.7), this.stage); // somebody breathes in, very near
    } else if (name === 'smile') [62, 69, 77, 81, 86].forEach((n, i) => this.upright(n, t + i * 0.24, 0.2 - i * 0.02, this.stage));
    else if (name === 'door') {
      this.burst('white', t, 0.01, 0.5, this.filter('bandpass', 1700, 3), out);
      const o = this.tone('sawtooth', 190, t + 0.15, 1.4);
      o.frequency.linearRampToValueAtTime(260, t + 1.1);
      o.connect(this.filter('bandpass', 900, 9)).connect(this.envelope(t + 0.2, 0.3, 0.05, 0.3, out));
    } else if (name === 'voices') for (let i = 0; i < 9; i++) {
      // people behind a wall: only the tune of the words comes through
      const when = t + i * 0.27 + this.random() * 0.1;
      const o = this.tone('sawtooth', (i % 5 < 3 ? 190 : 125) * (0.9 + this.random() * 0.25), when, 0.4);
      o.connect(this.filter('lowpass', 460)).connect(this.envelope(when, 0.05, 0.1, 0.07, out));
    }
    else return false;
    return true;
  }
  // --- end of Home ------------------------------------------------------------------------------

  /** Evening on a slow river: water against boats, oars, soft talk on the quay. Dan tranh, a zither of steel strings, and a bamboo flute. */
  private hoian(): Layer {
    const { gain, send, reverb, music, air } = this.layer(0.8);
    this.loop('brown', 0.7).connect(this.filter('lowpass', 210)).connect(this.amp(0.2, air));
    const voices = this.amp(0.34, air);
    for (const [f, q, loud, rate] of [[360, 1.8, 0.11, 0.17], [690, 2.4, 0.07, 0.29], [1400, 2.6, 0.022, 0.41]] as const) {
      const band = this.filter('bandpass', f, q);
      this.wobble(band.frequency, rate, f * 0.18);
      const g = this.amp(loud, voices);
      this.wobble(g.gain, rate * 1.6, loud * 0.45);
      this.loop('white', 0.5 + rate).connect(band).connect(g);
    }
    return {
      gain, send, reverb, music,
      tune: (s, at) => void voices.gain.setTargetAtTime(0.34 + 0.08 * s.speed, at, 0.8),
      play: (chord, at) => {
        // water under the boats, and an oar that dips and drips
        for (let i = 0; i < 5; i++) this.blip(at + this.random() * BAR, 0.012 + this.random() * 0.02, air);
        const oar = at + this.random() * BAR * 0.5;
        this.burst('brown', oar, 0.4, 0.09, this.filter('bandpass', 420, 1.2), air);
        for (let i = 0; i < 4; i++) this.blip(oar + 0.7 + i * 0.13 + this.random() * 0.05, 0.02, air);
        // the hand sweeps up the strings, then plays a few notes that are pressed after the pluck
        const sweep = this.random() < 0.45;
        if (sweep) [0, 1, 2, 3, 4].forEach((k, i) => this.zither(chord[k]! + 12, at + i * 0.085, 0.085 + i * 0.012, music));
        else this.zither(chord[0]! + 12, at, 0.15, music);
        let when = at + BAR * (sweep ? 0.34 : 0.2);
        for (const k of [4, 2, 3, 1]) {
          if (this.random() < 0.72) this.zither(chord[k]! + 12, when, 0.1 + this.random() * 0.05, music, this.random() < 0.5);
          when += BAR * (0.12 + this.random() * 0.07);
        }
        if (this.random() < 0.6) this.flute(chord[1 + Math.floor(this.random() * 3)]! + 12, at + BAR * 0.36, 2.6, 0.045, music);
      },
    };
  }

  // ------------------------------------------------------------ instruments

  /** A koto: silk strings over a long hollow board, plucked near the bridge, then pressed so the note bends. */
  private koto(note: number, at: number, loud: number, to: AudioNode): void {
    const f = hz(note);
    const board = this.filter('peaking', 420, 1.6);
    board.gain.value = 5;
    const bright = this.filter('lowpass', f * 12, 0.7);
    bright.frequency.setValueAtTime(f * 12, at);
    bright.frequency.exponentialRampToValueAtTime(f * 2, at + 0.7);
    bright.connect(board).connect(this.envelope(at, 0.002, loud * 0.42, 0.55, to));
    const bend = this.random() < 0.35 ? 60 : 0;
    for (const [type, k, a] of [['triangle', 1, 1], ['sawtooth', 1.001, 0.22], ['sine', 2.002, 0.3]] as const) {
      const o = this.tone(type, f * k, at, 3.5);
      o.detune.setValueAtTime(14, at);
      o.detune.setTargetAtTime(0, at, 0.02);
      if (bend) o.detune.setTargetAtTime(bend, at + 0.35, 0.09);
      if (bend) o.detune.setTargetAtTime(0, at + 0.75, 0.12);
      o.connect(this.amp(a, bright));
    }
    this.burst('white', at, 0.004, loud * 0.3, this.filter('bandpass', 3400, 1.6), to);
  }
  /** A bamboo flute, blown across its edge: more air than tone at first, the pitch slides up into place. */
  private breathFlute(note: number, at: number, long: number, loud: number, to: AudioNode): void {
    const f = hz(note);
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + long * 0.35);
    g.gain.linearRampToValueAtTime(loud * 0.7, at + long * 0.7);
    g.gain.linearRampToValueAtTime(0, at + long);
    g.connect(to);
    for (const [k, a] of [[1, 1], [2, 0.18], [3, 0.07]] as const) {
      const o = this.tone('sine', f * k * 0.965, at, long + 0.1);
      o.frequency.linearRampToValueAtTime(f * k, at + 0.4);
      const v = this.amp(0, o.frequency as unknown as AudioNode);
      v.gain.linearRampToValueAtTime(f * k * 0.008, at + long * 0.7);
      this.tone('sine', 4.6, at, long + 0.1).connect(v);
      o.connect(this.amp(a, g));
    }
    this.burst('white', at, long * 0.5, loud * 0.9, this.filter('bandpass', f * 2, 3), to);
  }

  /** An oud: a pair of gut strings a hair apart in pitch, plucked with a quill, over a deep wooden belly. */
  private pluck(note: number, at: number, loud: number, to: AudioNode): void {
    const f = hz(note);
    const belly = this.filter('peaking', 180, 1.2);
    belly.gain.value = 7;
    const bright = this.filter('lowpass', f * 9, 0.9);
    bright.frequency.setValueAtTime(f * 9, at);
    bright.frequency.exponentialRampToValueAtTime(f * 1.6, at + 0.5);
    bright.connect(belly).connect(this.envelope(at, 0.003, loud * 0.4, 0.42, to));
    for (const cents of [-5, 6]) {
      const o = this.tone('sawtooth', f, at, 3);
      o.detune.setValueAtTime(cents + 16, at);
      o.detune.setTargetAtTime(cents, at, 0.03);
      o.connect(bright);
    }
    this.burst('white', at, 0.006, loud * 0.28, this.filter('bandpass', 2100, 1.4), to);
  }

  private tone(type: OscillatorType, f: number, at: number, length: number): OscillatorNode {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.start(at);
    o.stop(at + length);
    return o;
  }
  private envelope(at: number, attack: number, peak: number, release: number, to: AudioNode): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.setTargetAtTime(0, at + attack, release);
    g.connect(to);
    return g;
  }
  private piano(note: number, at: number, loud: number, to: AudioNode): void {
    const f = hz(note);
    const soft = this.filter('lowpass', 700 + f * 1.2);
    soft.connect(this.envelope(at, 0.012, loud, 0.95, to));
    [[1, 1], [2.003, 0.32], [3.01, 0.12], [4.03, 0.05]].forEach(([m, a]) => this.tone('sine', f * m!, at, 6).connect(this.amp(a!, soft)));
    this.burst('white', at, 0.012, loud * 0.12, this.filter('lowpass', 900), to); // felt touching the string
  }
  private bell(note: number, at: number, loud: number, to: AudioNode): void {
    const f = hz(note);
    [[1, 1, 1.3], [2.76, 0.4, 0.5], [5.4, 0.18, 0.2]].forEach(([m, a, r]) => this.tone('sine', f * m!, at, 6).connect(this.envelope(at, 0.004, loud * a!, r!, to)));
  }
  private pad(chord: readonly number[], at: number, loud: number, bright: number, to: AudioNode, shift = 0): void {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + BAR * 0.45);
    g.gain.linearRampToValueAtTime(0, at + BAR * 1.35);
    const f = this.filter('lowpass', bright * 0.6, 0.8);
    f.frequency.setValueAtTime(bright * 0.6, at);
    f.frequency.linearRampToValueAtTime(bright, at + BAR * 0.5);
    f.frequency.linearRampToValueAtTime(bright * 0.6, at + BAR * 1.3);
    f.connect(g).connect(to);
    for (const n of chord) for (const cents of [-7, 6]) {
      const o = this.tone('sawtooth', hz(n + shift), at, BAR * 1.4);
      o.detune.value = cents;
      o.connect(f);
    }
  }
  /** Steel hull settling somewhere far away. */
  private groan(at: number, to: AudioNode): void {
    const f = 60 + this.random() * 40;
    const o = this.tone('sawtooth', f, at, 4);
    o.frequency.linearRampToValueAtTime(f * (0.7 + this.random() * 0.5), at + 3);
    o.connect(this.filter('bandpass', 260, 9)).connect(this.envelope(at, 0.9, 0.09, 0.7, to));
  }
  private burst(buffer: string, at: number, length: number, loud: number, through: BiquadFilterNode, to: AudioNode): void {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.buffers.get(buffer)!;
    s.start(at, this.random() * 2, length + 1.2);
    s.connect(through).connect(this.envelope(at, length * 0.15, loud, length * 0.5, to));
  }
  private once(name: string, loud: number, rate = 1, to: AudioNode = this.effects): void {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.buffers.get(name)!;
    s.playbackRate.value = rate;
    s.connect(this.amp(loud, to));
    s.start();
  }

  // ------------------------------------------------------------ per frame

  update(s: SoundState): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const now = c.currentTime;
    for (const id of Object.keys(this.layers) as WorldId[]) {
      const l = this.layers[id]!;
      const w = s.worlds[id] ?? 0;
      l.gain.gain.setTargetAtTime(w, now, 0.08);
      l.send.gain.setTargetAtTime(w * l.reverb, now, 0.3);
      if (w > 0) l.tune(s, now);
    }
    // glass between your ear and the world, or time running slowly: both take the treble away
    const slow = 1 - s.timeScale;
    this.glass.frequency.setTargetAtTime(18000 * (320 / 18000) ** clamp(Math.max(s.muffle, slow * 0.72)), now, 0.06);
    this.rush.gain.setTargetAtTime(0.02 * s.speed + 0.16 * clamp(s.speed - 0.8, 0, 1), now, 0.12);
    this.rushTone.frequency.setTargetAtTime(lerp(260, 900, clamp(s.speed)) * (1 - slow * 0.6), now, 0.1);

    if (now > this.nextBar - 0.25) {
      const chord = CHORDS[this.bar++ % CHORDS.length]!;
      const at = Math.max(this.nextBar, now + 0.02);
      for (const id of Object.keys(this.layers) as WorldId[]) if ((s.worlds[id] ?? 0) > 0.02) this.layers[id]!.play(chord, at);
      this.nextBar = at + BAR;
    }
    if (now > this.nextTick) {
      if ((s.worlds.desk ?? 0) > 0.05) this.burst('white', now, 0.006, this.bar % 2 ? 0.5 : 0.42, this.filter('bandpass', Math.floor(now) % 2 ? 2500 : 2050, 5), this.clock);
      this.nextTick = Math.max(now, this.nextTick) + 1;
    }
    if (this.told && now > this.nextSpark) {
      this.bell(this.chord()[1 + Math.floor(this.random() * 4)]! + (this.random() < 0.4 ? 36 : 24), now + 0.02, 0.008 + this.random() * 0.01, this.spell);
      this.nextSpark = now + 0.7 + this.random() * 1.8;
    }
    if ((s.worlds.drowned ?? 0) > 0.3 && now > this.nextBlip) {
      this.blip(now, 0.025, this.effects);
      this.nextBlip = now + 0.2 + this.random() ** 3 * 5;
    }
  }

  // ------------------------------------------------------------ the keeper

  /** Music and noises make room for the voice, and small bells wake around it. */
  narrating(on: boolean): void {
    const c = this.ctx;
    if (!c || on === this.told) return;
    this.told = on;
    this.duck.gain.setTargetAtTime(on ? CONFIG.story.duck : 1, c.currentTime, on ? 0.35 : 1.1);
    this.effects.gain.setTargetAtTime(CONFIG.audio.effects * (on ? CONFIG.story.duckEffects : 1), c.currentTime, on ? 0.35 : 1.1);
    this.nextSpark = c.currentTime + 1.2;
  }

  /** Before a passage: a handful of tiny bells run upwards, always in the chord that is playing. */
  omen(): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const chord = this.chord();
    [1, 2, 3, 4, 2].forEach((k, i) => this.bell(chord[k]! + (i === 4 ? 36 : 24), c.currentTime + 0.03 + i * 0.13 + this.random() * 0.03, 0.022 + i * 0.004, this.spell));
  }
  private chord(): readonly number[] {
    return CHORDS[(this.bar + CHORDS.length - 1) % CHORDS.length]!;
  }

  decode(data: ArrayBuffer): Promise<AudioBuffer | null> {
    return this.ctx ? this.ctx.decodeAudioData(data).catch(() => null) : Promise.resolve(null);
  }

  /** Plays a recorded voice: warm and close, with a long room behind it and a faint second voice an instant later. */
  speak(buffer: AudioBuffer, from: number, to: number, gain: number): { stop(fade: number): void; clock(): number } {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = buffer;
    const out = this.amp(CONFIG.story.voice, this.spell);
    const warm = this.filter('lowshelf', 220);
    warm.gain.value = 3;
    s.connect(this.amp(gain, warm));
    warm.connect(out);
    const later = c.createDelay(1);
    later.delayTime.value = 0.23;
    warm.connect(later).connect(this.filter('bandpass', 1700, 0.5)).connect(this.amp(0.22, out));
    s.start(0, from, to - from);
    const begun = c.currentTime;
    return {
      clock: () => c.currentTime - begun,
      stop: (fade) => {
        out.gain.setTargetAtTime(0, c.currentTime, fade / 3);
        s.stop(c.currentTime + fade * 2);
      },
    };
  }

  /** Places the lasting sound sources. Positions are relative to the camera. */
  place(what: 'clock' | 'tram', p: Vec, loud = 1): void {
    if (!this.ctx) return;
    const node = what === 'clock' ? this.clock : this.tramPan;
    const t = this.ctx.currentTime;
    node.positionX.setTargetAtTime(p.x, t, 0.05);
    node.positionY.setTargetAtTime(p.y, t, 0.05);
    node.positionZ.setTargetAtTime(p.z, t, 0.05);
    (what === 'clock' ? this.clockGain : this.tramGain).gain.setTargetAtTime(what === 'clock' ? 0.5 * loud : 1.5 * loud, t, 0.2);
  }

  /** The liquid in a globe you hold. */
  slosh(energy: number, speed: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sloshGain.gain.setTargetAtTime(clamp(speed * 0.075, 0, 0.5) * clamp(0.3 + energy), t, 0.05);
    this.sloshTone.frequency.setTargetAtTime(420 + clamp(speed, 0, 9) * 70, t, 0.06);
  }
  /** The base lands on wood. */
  thump(strength: number): void {
    if (!this.running) return;
    const t = this.ctx!.currentTime;
    const o = this.tone('sine', 118, t, 0.4);
    o.frequency.exponentialRampToValueAtTime(58, t + 0.12);
    o.connect(this.envelope(t, 0.003, 0.5 * strength, 0.05, this.effects));
    this.burst('brown', t, 0.03, 0.7 * strength, this.filter('lowpass', 900), this.effects);
  }

  /**
   * Sounds of the dive, derived from its state so they fit in both directions.
   * @param crackAt radians the cracks have run, @param shardTime seconds of shard flight, @param water true for the bubble
   */
  dive(crackAt: number, shardTime: number, forward: boolean, water: boolean): void {
    if (this.running) {
      const stage = (x: number): number => [0.08, 0.3, 0.7].filter((k) => x > k).length;
      if (!water && stage(crackAt) !== stage(this.lastCrack)) this.once(`crack${stage(Math.max(crackAt, this.lastCrack)) - 1}`, 0.75, 0.9 + this.random() * 0.2);
      if (forward && this.lastShard === 0 && shardTime > 0) {
        if (water) this.splash(1);
        else this.once('shatter', 1.15);
      }
      // coming back out: the last seconds of the flight run backwards into a whole globe
      if (!forward && this.lastShard > 0.62 && shardTime <= 0.62) {
        if (water) this.splash(0.6);
        else this.once('mend', 0.8, 1.5);
      }
    }
    this.lastCrack = crackAt;
    this.lastShard = shardTime;
  }
  private blip(at: number, loud: number, to: AudioNode): void {
    const f = 260 + this.random() * 700;
    const o = this.tone('sine', f, at, 0.2);
    o.frequency.exponentialRampToValueAtTime(f * (1.7 + this.random()), at + 0.07);
    o.connect(this.envelope(at, 0.006, loud, 0.025, to));
  }
  private splash(loud: number): void {
    const t = this.ctx!.currentTime;
    const f = this.filter('lowpass', 2600);
    f.frequency.setValueAtTime(2600, t);
    f.frequency.exponentialRampToValueAtTime(260, t + 1.1);
    this.burst('white', t, 0.7, 0.34 * loud, f, this.effects);
    for (let i = 0; i < 46; i++) this.blip(t + this.random() ** 1.6 * 2.2, 0.09 * loud * (0.3 + this.random()), this.effects);
  }

  /** One-off sounds from things in a world. Position is relative to the camera. */
  cue(name: string, p: Vec, strength = 1): void {
    if (!this.running) return;
    if (name === 'count') {
      if (this.ctx!.currentTime - this.lastCount < COUNT_GAP) return;
      this.lastCount = this.ctx!.currentTime;
    }
    let bus = this.scene;
    if (LASTING.has(name)) {
      const before = this.lasting.get(name);
      if (before) this.fadeOut(before, 0.5);
      this.lasting.set(name, (bus = this.bus(bus.dry, bus.echo)));
    }
    ({ dry: this.stage, echo: this.stageEcho } = bus);
    if (name.startsWith('fw-')) return this.firework(name, p, strength);
    const t = this.ctx!.currentTime;
    const out = this.panner(name === 'whale' ? 16 : name === 'hoof' || name === 'sandfall' || name === 'toll' || name === 'stop' ? 60 : 5);
    out.positionX.value = p.x;
    out.positionY.value = p.y;
    out.positionZ.value = p.z;
    out.connect(this.amp(strength, this.stage));
    if (['whale', 'tram', 'bus', 'car', 'hoof', 'flood', 'toll', 'stop'].includes(name)) out.connect(this.amp(0.8, this.stageEcho));
    if (this.kingstonCue(name, t, out)) return;
    if (this.rioCue(name, t, strength, out)) return;
    if (this.homeCue(name, t, out)) return;
    switch (name) {
      case 'lamp': {
        const o = this.tone('sawtooth', 100, t, 1.1);
        const g = this.amp(0, out);
        for (let i = 0; i < 12; i++) g.gain.setValueAtTime(this.random() < 0.5 ? 0.13 : 0, t + i * 0.05);
        g.gain.setValueAtTime(0, t + 0.6);
        o.connect(this.filter('highpass', 700)).connect(g);
        this.burst('white', t + 0.56, 0.01, 0.5, this.filter('bandpass', 3000, 2), out);
        break;
      }
      case 'car': // a tired alarm under a blanket of snow
        for (let i = 0; i < 8; i++) this.tone('square', i % 2 ? 587 : 440, t + i * 0.42, 0.36).connect(this.filter('lowpass', 1100)).connect(this.envelope(t + i * 0.42, 0.02, 0.11 * (1 - i * 0.07), 0.14, out));
        break;
      case 'window':
        this.burst('white', t, 0.008, 0.6, this.filter('bandpass', 1900, 3), out);
        for (let i = 0; i < 2; i++) this.burst('brown', t + 0.7 + i * 0.5, 0.06, 0.9, this.filter('lowpass', 260), out); // steps on floorboards
        break;
      case 'vent': {
        const f = this.filter('bandpass', 2400, 0.6);
        this.burst('white', t, 1.5, 0.5, f, out);
        break;
      }
      case 'bus': // two horns that do not quite agree, behind a windscreen
        for (const [f, d] of [[311, 0], [392, 0.008]] as const) for (const [at, long] of [[0, 0.16], [0.26, 0.5]] as const)
          this.tone('sawtooth', f, t + at + d, long + 0.1).connect(this.filter('lowpass', 1300)).connect(this.envelope(t + at + d, 0.02, 0.13, long, out));
        break;
      case 'tram':
        for (const d of [0, 0.34]) this.bell(86, t + d, 0.5, out);
        break;
      case 'bubbles':
        for (let i = 0; i < 26; i++) this.blip(t + this.random() * 1.5, 0.22 * (0.3 + this.random()), out);
        break;
      case 'shoal': {
        const f = this.filter('bandpass', 500, 0.9);
        f.frequency.setValueAtTime(400, t);
        f.frequency.linearRampToValueAtTime(1500, t + 0.25);
        this.burst('white', t, 0.4, 0.6, f, out);
        break;
      }
      case 'glow': // plankton waking up
        [74, 77, 81, 84].forEach((n, i) => this.bell(n, t + i * 0.16, 0.16, out));
        break;
      case 'letters':
        [81, 86, 88, 93].forEach((n, i) => this.bell(n, t + i * 0.11, 0.1, out));
        break;
      case 'hoof': { // something very heavy: more a push in the chest than a note
        const o = this.tone('sine', 62, t, 0.9);
        o.frequency.exponentialRampToValueAtTime(27, t + 0.3);
        o.connect(this.envelope(t, 0.008, 0.85, 0.13, out));
        this.burst('brown', t, 0.16, 0.75, this.filter('lowpass', 150), out);
        this.burst('white', t + 0.03, 0.5, 0.05, this.filter('bandpass', 1500, 0.6), out); // sand thrown up
        break;
      }
      case 'sandfall': {
        const f = this.filter('lowpass', 900);
        f.frequency.setValueAtTime(700, t);
        f.frequency.linearRampToValueAtTime(5200, t + 2.6);
        const g = this.amp(0, out);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.5, t + 1.7);
        g.gain.setTargetAtTime(0, t + 3.6, 1.1);
        const s = this.ctx!.createBufferSource();
        s.buffer = this.buffers.get('white')!;
        s.loop = true;
        s.start(t);
        s.stop(t + 9);
        s.connect(f).connect(g);
        break;
      }
      case 'river-rise': { // a whole river lets go of its bed: a long pull upwards, then rain
        for (const [buffer, from, to, loud] of [['brown', 70, 420, 1.5], ['white', 300, 2600, 0.2]] as const) {
          const f = this.filter('lowpass', from, 0.9);
          f.frequency.setValueAtTime(from, t);
          f.frequency.exponentialRampToValueAtTime(to, t + 7);
          f.frequency.exponentialRampToValueAtTime(from * 3, t + 15);
          const g = this.amp(0, this.stage);
          g.connect(this.amp(0.5, this.stageEcho));
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(loud * 0.45, t + 4.5);
          g.gain.setTargetAtTime(0, t + 9, 2.8);
          const s = this.ctx!.createBufferSource();
          s.buffer = this.buffers.get(buffer)!;
          s.loop = true;
          s.start(t);
          s.stop(t + 20);
          s.connect(f).connect(g);
        }
        for (let i = 0; i < 40; i++) this.blip(t + 2 + this.random() * 12, 0.05 * this.random(), this.stage);
        break;
      }
      case 'drop':
        for (let i = 0; i < 3; i++) this.blip(t + i * 0.07, 0.4 / (i + 1), out);
        this.burst('white', t, 0.03, 0.2, this.filter('highpass', 2500), out);
        break;
      case 'steam':
        this.burst('white', t, 1.1, 0.4, this.filter('bandpass', 1900, 0.6), out);
        for (let i = 0; i < 14; i++) this.blip(t + this.random() * 1.2, 0.12 * this.random(), out);
        break;
      case 'embers':
        for (let i = 0; i < 24; i++) this.burst('white', t + this.random() ** 1.7 * 1.3, 0.006, 0.6 * this.random(), this.filter('bandpass', 1200 + this.random() * 3000, 2), out);
        break;
      case 'lantern':
        [79, 86].forEach((n, i) => this.bell(n, t + i * 0.13, 0.14, out));
        break;
      case 'flood': // the switch of a very large lamp, and its hum
        this.burst('brown', t, 0.05, 1.2, this.filter('lowpass', 700), out);
        this.tone('sawtooth', 100, t + 0.05, 3).connect(this.filter('lowpass', 420)).connect(this.envelope(t + 0.05, 0.25, 0.09, 0.8, out));
        break;
      case 'person': // a short "wooh": breath through a mouth that opens
        for (const [f, q, loud] of [[620, 5, 0.75], [1180, 6, 0.4], [2500, 5, 0.12]] as const) {
          const mouth = this.filter('bandpass', f * 0.7, q);
          const high = 0.86 + this.random() * 0.4;
          mouth.frequency.setValueAtTime(f * 0.7 * high, t);
          mouth.frequency.linearRampToValueAtTime(f * high, t + 0.12);
          mouth.frequency.linearRampToValueAtTime(f * 0.8 * high, t + 0.42);
          this.burst('white', t, 0.24, loud, mouth, out);
          const voice = this.tone('sawtooth', 210 * high, t, 0.5);
          voice.frequency.linearRampToValueAtTime(330 * high, t + 0.14);
          voice.frequency.linearRampToValueAtTime(240 * high, t + 0.45);
          voice.connect(this.filter('bandpass', f, q)).connect(this.envelope(t, 0.06, loud * 0.28, 0.16, out));
        }
        break;
      case 'sparkler': {
        this.burst('white', t, 1.9, 0.12, this.filter('highpass', 4200), out);
        for (let i = 0; i < 60; i++) this.burst('white', t + this.random() * 2.2, 0.003, 0.5 * this.random(), this.filter('bandpass', 3200 + this.random() * 5000, 2), out);
        break;
      }
      case 'count': // a street full of people saying one number
        this.shout(t, strength);
        this.bell(74, t, 0.08, out);
        break;
      case 'templebell': { // a very large bronze bell struck with a log: a dull blow, then a hum that beats slowly
        const low = 82;
        for (const [k, a, r] of [[1, 0.5, 5], [1.012, 0.42, 5.2], [2.01, 0.3, 2.6], [2.72, 0.16, 1.5], [3.76, 0.1, 0.8], [5.1, 0.05, 0.4]] as const) {
          const v = this.envelope(t, 0.012, a, r, this.stage);
          this.tone('sine', low * k, t, 16).connect(v);
          v.connect(this.amp(0.5, this.stageEcho));
        }
        this.burst('brown', t, 0.09, 0.8, this.filter('lowpass', 320), this.stage);
        break;
      }
      case 'crease': // stiff paper gives way along a fold: a snap, a rustle, the sheet ringing
        this.burst('white', t, 0.006, 1.6, this.filter('bandpass', 2300 + this.random() * 900, 1.1), out);
        for (let i = 0; i < 16; i++) this.burst('white', t + 0.02 + this.random() ** 1.5 * 0.5, 0.005 + this.random() * 0.012, 0.7 * this.random(), this.filter('bandpass', 1500 + this.random() * 4200, 1.6), out);
        this.burst('brown', t + 0.01, 0.1, 0.5, this.filter('bandpass', 260, 1.2), out);
        break;
      case 'paperlift': // a sheet peels off a board
        for (let i = 0; i < 46; i++) this.burst('white', t + i * 0.02 + this.random() * 0.03, 0.007, 0.25 + 0.4 * this.random(), this.filter('bandpass', 1300 + i * 60 + this.random() * 1800, 1.4), out);
        break;
      case 'paperfly': { // a long paper body turns in the wind
        for (let k = 0; k < 3; k++) {
          const f = this.filter('bandpass', 420, 0.8);
          f.frequency.setValueAtTime(380, t + k * 0.42);
          f.frequency.linearRampToValueAtTime(1300, t + k * 0.42 + 0.2);
          this.burst('white', t + k * 0.42, 0.24, 0.5, f, out);
        }
        for (let i = 0; i < 18; i++) this.burst('white', t + this.random() * 1.4, 0.006, 0.4 * this.random(), this.filter('bandpass', 2000 + this.random() * 3000, 2), out);
        break;
      }
      case 'paperlantern': // a finger against stretched paper, and the wire creaks
        this.burst('brown', t, 0.05, 1.1, this.filter('bandpass', 240, 2), out);
        this.burst('white', t, 0.012, 0.35, this.filter('bandpass', 1500, 1.5), out);
        [74, 81].forEach((n, i) => this.bell(n, t + 0.1 + i * 0.16, 0.08, out));
        break;
      case 'windchime':
        for (let i = 0; i < 6; i++) this.bell([93, 98, 96, 101][i % 4]!, t + i * 0.19 + this.random() * 0.12, 0.13 * (1 - i * 0.13), out);
        break;
      case 'incense': // ash settles, the coals breathe
        this.burst('white', t, 0.9, 0.2, this.filter('bandpass', 900, 0.8), out);
        for (let i = 0; i < 9; i++) this.burst('white', t + this.random() * 1.2, 0.005, 0.4 * this.random(), this.filter('bandpass', 2600, 2), out);
        break;
      case 'ripple': // a finger in still water
        for (let i = 0; i < 4; i++) this.blip(t + i * 0.09 + this.random() * 0.04, 0.22 - i * 0.045, out);
        this.burst('brown', t, 0.25, 0.16, this.filter('bandpass', 520, 1.4), out);
        break;
      case 'stillness': // every wave lies down: the river hums one low note and lets it go
        for (const [n, a] of [[38, 0.16], [45, 0.1], [50, 0.06]] as const) this.tone('sine', hz(n), t, 9).connect(this.envelope(t, 2.4, a, 2.2, out));
        this.burst('brown', t, 3, 0.2, this.filter('lowpass', 260), out);
        break;
      case 'hurray': // the cheer alone, where the place has bells of its own
        this.cheer(t, false);
        break;
      case 'midnight':
        this.cheer(t);
        break;
      case 'whale':
        this.song(t, out);
        break;
    }
  }

  /** A shell far away: the air takes the treble, and the houses answer. The delay is already in the call. */
  private firework(name: string, p: Vec, strength: number): void {
    const distance = Math.hypot(p.x, p.y, p.z);
    const s = this.ctx!.createBufferSource();
    s.buffer = this.buffers.get(name)!;
    s.playbackRate.value = 0.88 + this.random() * 0.24;
    const out = this.panner(90);
    out.positionX.value = p.x;
    out.positionY.value = p.y;
    out.positionZ.value = p.z;
    s.connect(this.filter('lowpass', airCutoff(distance))).connect(out);
    out.connect(this.amp(0.55 * strength, this.stage));
    out.connect(this.amp(0.3 * strength, this.stageEcho));
    s.start();
  }

  /** One number, shouted by a street full of people: many throats around the same vowel, never quite together. */
  private shout(t: number, strength: number): void {
    const out = this.amp(0.5 * Math.min(1, strength), this.stage);
    out.connect(this.amp(0.5, this.stageEcho));
    const vowel = [this.filter('bandpass', 560, 4), this.filter('bandpass', 1150, 5)];
    vowel.forEach((f, i) => f.connect(this.amp(i ? 0.5 : 1, out)));
    for (let i = 0; i < 14; i++) {
      const at = t + this.random() * 0.09;
      const pitch = (i % 2 ? 128 : 215) * (0.88 + this.random() * 0.28);
      const v = this.envelope(at, 0.04, 0.1, 0.16 + this.random() * 0.08, vowel[0]!);
      v.connect(vowel[1]!);
      const o = this.tone('sawtooth', pitch, at, 0.6);
      o.frequency.setValueAtTime(pitch * 1.08, at);
      o.frequency.exponentialRampToValueAtTime(pitch * 0.9, at + 0.4);
      o.connect(v);
    }
    this.burst('white', t, 0.22, 0.3, this.filter('bandpass', 900, 1.2), out);
  }

  /** The new year: a roar that rolls down the street, bells over it, horns somewhere behind. */
  private cheer(t: number, bells = true): void {
    const c = this.ctx!;
    for (const [f, q, loud] of [[430, 1.1, 0.34], [900, 1.6, 0.26], [1900, 1.4, 0.1]] as const) {
      const s = c.createBufferSource();
      s.buffer = this.buffers.get('white')!;
      s.loop = true;
      const band = this.filter('bandpass', f, q);
      const g = this.amp(0, this.stage);
      g.connect(this.amp(0.35, this.stageEcho));
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(loud, t + 0.35);
      // voices come and go, so it breathes instead of hissing
      for (let i = 1; i < 26; i++) g.gain.linearRampToValueAtTime(loud * (0.55 + this.random() * 0.45) * Math.exp(-i * 0.09), t + 0.35 + i * 0.32);
      g.gain.linearRampToValueAtTime(0, t + 9.6);
      s.connect(band).connect(g);
      s.start(t, this.random());
      s.stop(t + 9.7);
    }
    if (!bells) return;
    [62, 69, 74, 77, 81].forEach((n, i) => { for (let k = 0; k < 3; k++) this.bell(n, t + 0.05 + i * 0.27 + k * 1.75, 0.2 * (1 - k * 0.22), this.stage); });
    for (const [n, at] of [[58, 0.7], [62, 1.6], [57, 3.1]] as const) this.tone('sawtooth', hz(n), t + at, 1).connect(this.filter('lowpass', 700)).connect(this.envelope(t + at, 0.09, 0.05, 0.6, this.stageEcho));
  }

  /** Humpback phrases: long glides with a throaty edge. */
  private song(t: number, to: AudioNode): void {
    const phrases = [[196, 262, 147, 2.6], [147, 110, 131, 2.2], [294, 440, 220, 1.7], [98, 82, 73, 3]] as const;
    let at = t + 0.1;
    for (const [a, b, c, len] of phrases) {
      const voice = this.envelope(at, len * 0.3, 0.42, len * 0.22, to);
      const throat = this.filter('bandpass', 420, 1.6);
      throat.frequency.setValueAtTime(320, at);
      throat.frequency.linearRampToValueAtTime(760, at + len * 0.4);
      throat.frequency.linearRampToValueAtTime(280, at + len);
      throat.connect(voice);
      for (const [type, k, g] of [['sine', 1, 0.9], ['sawtooth', 1.004, 0.5], ['sine', 2.01, 0.25]] as const) {
        const o = this.tone(type, a * k, at, len * 1.7);
        o.frequency.setValueAtTime(a * k, at);
        o.frequency.exponentialRampToValueAtTime(b * k, at + len * 0.45);
        o.frequency.exponentialRampToValueAtTime(c * k, at + len);
        const v = this.ctx!.createGain();
        v.gain.value = b * 0.012;
        this.tone('sine', 5.2, at, len * 1.7).connect(v).connect(o.frequency);
        o.connect(this.amp(g, throat));
        if (type === 'sine') o.connect(this.amp(g * 0.35, voice));
      }
      at += len * 0.95;
    }
  }
}
