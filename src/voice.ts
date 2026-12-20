// The host's voice: the browser's own speech synthesis, free and on the device.
// Captions follow the words being spoken, or a reading pace when the sound is off.
import type { Line } from './script.ts';

const CHARS_PER_SECOND = 15.5;
// Voices that sound most like a person, best first. Whatever the device has, it falls back to any English voice.
const PREFERRED = [
  /Microsoft (Andrew|Brian|Guy|Christopher|Eric|Steffan).*Online/i,
  /Microsoft (Ava|Aria|Jenny|Emma|Michelle).*Online/i,
  /^Google US English$/i,
  /\b(Evan|Nathan|Aaron|Tom|Reed)\b.*(Enhanced|Premium)/i,
  /\b(Ava|Zoe|Allison|Samantha)\b.*(Enhanced|Premium)/i,
  /^(Daniel|Alex|Tom|Aaron)$/i,
  /^Samantha$/i,
];
// Apple's joke voices, which every iPhone and Mac lists: never the host.
const NOVELTY =
  /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Deranged|Fred|Good News|Hysterical|Jester|Junior|Kathy|Organ|Pipe Organ|Princess|Ralph|Superstar|Trinoids|Whisper|Wobble|Zarvox)$/i;

/** A line being read, and how far the caption has got. */
interface Spoken {
  line: Line;
  /** performance.now() when the line started, or would have. */
  started: number;
  /** The end of the word being spoken, when the speech engine reports words. */
  boundary: number | null;
  done: boolean;
  doneAt?: number;
  voiced: boolean;
}

export interface Caption {
  text: string;
  /** How many characters to show. */
  revealed: number;
}

export class Voice {
  supported = typeof speechSynthesis !== 'undefined';
  on = false;
  voice: SpeechSynthesisVoice | null = null;
  speaking: Spoken | null = null;
  utterance: SpeechSynthesisUtterance | null = null;
  /** Whether any line has started. Until one has, each tap asks for permission to speak again. */
  started = false;

  constructor() {
    if (this.supported) {
      this.pick();
      speechSynthesis.addEventListener?.('voiceschanged', () => this.pick());
    }
  }

  pick(): SpeechSynthesisVoice | null {
    const voices = speechSynthesis.getVoices().filter((v) => /^en(-|_|$)/i.test(v.lang) && !NOVELTY.test(v.name));
    for (const re of PREFERRED) {
      const found = voices.find((v) => re.test(v.name));
      if (found) return (this.voice = found);
    }
    this.voice = voices.find((v) => /en-US/i.test(v.lang)) || voices[0] || null;
    return this.voice;
  }

  /**
   * Must run inside a tap: browsers only allow speech that a person started. Safari on iPhone
   * doesn't count a touch that scrolled, so this runs on every tap until a line has started.
   */
  unlock(): void {
    if (!this.supported) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  }

  setOn(on: boolean): void {
    this.on = on && this.supported;
    if (!this.on && this.supported) speechSynthesis.cancel();
  }

  /** Starts a line. `late` is how many ms after its cue this is: the caption starts that far in. */
  say(line: Line, late = 0, onEvent?: (event: 'start' | 'end') => void): Spoken {
    const caption: Spoken = {
      line,
      started: performance.now() - late,
      boundary: null,
      done: false,
      voiced: this.on && late < 1500,
    };
    this.speaking = caption;
    if (caption.voiced) {
      // Chrome can stall unless the queue is cleared before each line, and Safari on iPhone
      // drops a line queued in the same moment as a cancel. So clear it, then speak a beat later.
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(line.text);
      if (this.voice) u.voice = this.voice;
      u.lang = this.voice?.lang || 'en-US';
      u.rate = 1.04;
      u.pitch = 0.94;
      u.onstart = () => {
        this.started = true;
        caption.started = performance.now();
        onEvent?.('start');
      };
      u.onboundary = (e) => {
        if (e.name && e.name !== 'word') return;
        const word = e.charLength || (line.text.slice(e.charIndex).match(/^\S+/)?.[0].length ?? 1);
        caption.boundary = e.charIndex + word;
      };
      u.onend = u.onerror = () => {
        caption.done = true;
        onEvent?.('end');
      };
      // Holding the utterance keeps some browsers from dropping its events before it ends.
      this.utterance = u;
      const speak = () => {
        if (this.speaking === caption && this.on) speechSynthesis.speak(u);
      };
      setTimeout(speak, 150);
    }
    return caption;
  }

  stop(): void {
    this.speaking = null;
    if (this.supported) speechSynthesis.cancel();
  }

  /** How much of the current caption to show, or null once it has been read. */
  caption(): Caption | null {
    const c = this.speaking;
    if (!c) return null;
    const now = performance.now();
    const text = c.line.text;
    if (c.done) {
      c.doneAt ??= now;
      return now - c.doneAt > 1800 ? null : { text, revealed: text.length };
    }
    const elapsed = (now - c.started) / 1000;
    const paced = elapsed * CHARS_PER_SECOND;
    if (!c.voiced && paced > text.length + CHARS_PER_SECOND * 1.8) return null;
    if (c.voiced && elapsed > text.length / CHARS_PER_SECOND + 8) return null; // the speech engine stalled
    const revealed = c.boundary !== null ? Math.min(c.boundary + 6, Math.max(c.boundary, paced)) : paced;
    return { text, revealed: Math.min(text.length, revealed) };
  }
}
