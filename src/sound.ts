// The channel's sound: a late-night lounge loop synthesized in the browser (no audio files),
// played in time with the synced clock so viewers hear the same bar, plus the TV's own noises.
// The music drops under the host while they talk.
import { EPOCH } from './schedule.ts';

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

const BPM = 80;
const BEAT_MS = 60000 / BPM;
const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);
// Fmaj9, Em9, Dm9, G9: four bars of elevator-smooth harmony.
const CHORDS = [
  { notes: [53, 57, 60, 64, 67], root: 41 },
  { notes: [52, 55, 59, 62, 66], root: 40 },
  { notes: [50, 53, 57, 60, 64], root: 38 },
  { notes: [55, 59, 62, 65, 69], root: 43 },
];
const chordOf = (bar: number) => CHORDS[((bar % 4) + 4) % 4];
const MUSIC_LEVEL = 0.2;
const DUCKED_LEVEL = 0.075;

let playback = false;

/**
 * Must run inside a tap. On iPhones and iPads, Safari mutes web audio and speech while the
 * ring/silent switch is on silent. Asking for "playback" audio, and starting a media element,
 * moves the page to the media volume, so the music and the host play as a video would.
 */
export function playThroughSilentSwitch(): void {
  const iPhone = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
  if (!iPhone || playback) return;
  playback = true;
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = 'playback';
  // 50 ms of silence: 8-bit mono WAV at 8 kHz.
  const samples = 400;
  const wav = new DataView(new ArrayBuffer(44 + samples));
  const text = (at: number, s: string) => [...s].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  wav.setUint32(4, 36 + samples, true);
  text(8, 'WAVEfmt ');
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 1, true);
  wav.setUint32(24, 8000, true);
  wav.setUint32(28, 8000, true);
  wav.setUint16(32, 1, true);
  wav.setUint16(34, 8, true);
  text(36, 'data');
  wav.setUint32(40, samples, true);
  for (let i = 0; i < samples; i += 1) wav.setUint8(44 + i, 128);
  const audio = new Audio(URL.createObjectURL(new Blob([wav.buffer], { type: 'audio/wav' })));
  audio.setAttribute('playsinline', '');
  audio.play().catch(() => (playback = false));
}

/** The audio graph, made on the first unlock. */
interface Graph {
  ctx: AudioContext;
  master: GainNode;
  music: GainNode;
  keys: GainNode;
  noise: AudioBuffer;
}

export class Sound {
  /** The synced clock, in ms. */
  now: () => number;
  on = false;
  nextBeat: number | null = null;
  graph: Graph | null = null;
  timer?: ReturnType<typeof setInterval>;

  constructor(now: () => number) {
    this.now = now;
  }

  get ctx(): AudioContext | null {
    return this.graph?.ctx ?? null;
  }

  /** Attempt autoplay first. A suspended context can resume on a later gesture. */
  unlock(): Promise<void> | undefined {
    if (this.graph) return this.graph.ctx.resume();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    master.connect(comp).connect(ctx.destination);

    const music = ctx.createGain();
    music.gain.value = MUSIC_LEVEL;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 3200;
    music.connect(tone).connect(master);

    // The electric piano's tremolo.
    const keys = ctx.createGain();
    keys.gain.value = 0.85;
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = 4.6;
    depth.gain.value = 0.15;
    lfo.connect(depth).connect(keys.gain);
    lfo.start();
    keys.connect(music);

    const length = ctx.sampleRate;
    const noise = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;

    this.graph = { ctx, master, music, keys, noise };
    this.timer = setInterval(() => this.schedule(), 100);
    return ctx.resume();
  }

  setOn(on: boolean): void {
    if (this.on === on) return;
    this.on = on;
    const graph = this.graph;
    if (!graph) return;
    // Give immediate musical feedback, even between scheduled beats.
    if (on) {
      const bar = Math.floor((this.now() - EPOCH) / (4 * BEAT_MS));
      this.chord(graph, chordOf(bar).notes, graph.ctx.currentTime, 0.75, 0.36);
      this.schedule();
    }
    graph.master.gain.setTargetAtTime(on ? 1 : 0, graph.ctx.currentTime, 0.08);
    if (!on) this.nextBeat = null;
  }

  duck(talking: boolean): void {
    const graph = this.graph;
    if (!graph) return;
    graph.music.gain.setTargetAtTime(talking ? DUCKED_LEVEL : MUSIC_LEVEL, graph.ctx.currentTime, talking ? 0.12 : 0.6);
  }

  schedule(): void {
    const graph = this.graph;
    if (!this.on || !graph || graph.ctx.state !== 'running') return;
    const t = this.now();
    const until = t + 450;
    const first = Math.ceil((t - EPOCH) / BEAT_MS);
    if (this.nextBeat === null || this.nextBeat < first - 1) this.nextBeat = first;
    while (EPOCH + this.nextBeat * BEAT_MS < until) {
      const at = graph.ctx.currentTime + (EPOCH + this.nextBeat * BEAT_MS - t) / 1000;
      if (at > graph.ctx.currentTime) this.beat(graph, this.nextBeat, at);
      this.nextBeat += 1;
    }
  }

  beat(graph: Graph, b: number, at: number): void {
    const beat = ((b % 4) + 4) % 4;
    const bar = Math.floor(b / 4);
    const chord = chordOf(bar);
    const nextChord = chordOf(bar + 1);
    const sec = BEAT_MS / 1000;
    if (beat === 0) {
      this.chord(graph, chord.notes, at, 2.6, 0.5);
      this.bass(graph, chord.root, at, sec * 1.6);
    }
    if (beat === 1) this.chord(graph, chord.notes.slice(1), at + sec * 0.62, 0.4, 0.26);
    if (beat === 2) this.bass(graph, chord.root + 7, at, sec * 0.9);
    if (beat === 3) {
      this.bass(graph, nextChord.root + (nextChord.root > chord.root ? -1 : 1), at + sec * 0.62, sec * 0.35);
      this.chord(graph, chord.notes.slice(2), at + sec * 0.62, 0.3, 0.18);
    }
    this.hat(graph, at, 0.05);
    this.hat(graph, at + sec * 0.62, 0.028);
  }

  chord(graph: Graph, notes: number[], at: number, length: number, velocity: number): void {
    notes.forEach((n, i) => this.key(graph, midi(n), at + i * 0.012, length, velocity / notes.length));
  }

  key({ ctx, keys }: Graph, freq: number, at: number, length: number, velocity: number): void {
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const index = ctx.createGain();
    const amp = ctx.createGain();
    carrier.frequency.value = freq;
    mod.frequency.value = freq;
    index.gain.setValueAtTime(freq * 1.4, at);
    index.gain.exponentialRampToValueAtTime(freq * 0.12, at + 0.6);
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(velocity, at + 0.006);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + length);
    mod.connect(index).connect(carrier.frequency);
    carrier.connect(amp).connect(keys);
    carrier.start(at);
    mod.start(at);
    carrier.stop(at + length + 0.05);
    mod.stop(at + length + 0.05);
  }

  bass({ ctx, music }: Graph, note: number, at: number, length: number): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const amp = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = midi(note);
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(0.5, at + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(filter).connect(amp).connect(music);
    osc.start(at);
    osc.stop(at + length + 0.05);
  }

  hat({ ctx, music, noise }: Graph, at: number, level: number): void {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 7500;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(level, at);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
    src.connect(filter).connect(amp).connect(music);
    src.start(at, Math.random() * 0.9, 0.08);
  }

  /** The hiss between channels. */
  static(ms = 500): void {
    const graph = this.graph;
    if (!this.on || !graph) return;
    const { ctx, master, noise } = graph;
    const at = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2600;
    filter.Q.value = 0.5;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.22, at);
    amp.gain.setTargetAtTime(0.0001, at + ms / 1000 - 0.12, 0.05);
    src.connect(filter).connect(amp).connect(master);
    src.start(at, Math.random() * 0.4, ms / 1000 + 0.2);
  }

  /** The thump of a tube set switching on. */
  thump(): void {
    const graph = this.graph;
    if (!graph) return;
    const { ctx, master } = graph;
    const at = ctx.currentTime + 0.02;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.frequency.setValueAtTime(90, at);
    osc.frequency.exponentialRampToValueAtTime(38, at + 0.35);
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(0.5, at + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
    osc.connect(amp).connect(master);
    osc.start(at);
    osc.stop(at + 0.6);
  }
}
