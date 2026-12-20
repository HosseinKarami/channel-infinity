import { numberOf } from '../channels.ts';
import type { Channel } from '../channels.ts';
import { rng } from '../schedule.ts';
import { $, one } from '../dom.ts';

// The TV's own on-screen display uses a 5 × 7 dot font, like the sets of the time.
const DOTS: Record<string, string> = {
  A: '.###.#...##...#######...##...##...#',
  B: '####.#...##...#####.#...##...#####.',
  C: '.###.#...##....#....#....#...#.###.',
  D: '####.#...##...##...##...##...#####.',
  E: '######....#....####.#....#....#####',
  F: '######....#....####.#....#....#....',
  G: '.###.#...##....#.####...##...#.###.',
  H: '#...##...##...#######...##...##...#',
  I: '.###...#....#....#....#....#...###.',
  J: '..###...#....#....#....##..#..##...',
  K: '#...##..#.#.#..##...#.#..#..#.#...#',
  L: '#....#....#....#....#....#....#####',
  M: '#...###.###.#.##.#.##...##...##...#',
  N: '#...##...###..##.#.##..###...##...#',
  O: '.###.#...##...##...##...##...#.###.',
  P: '####.#...##...#####.#....#....#....',
  Q: '.###.#...##...##...##.#.##..#..##.#',
  R: '####.#...##...#####.#.#..#..#.#...#',
  S: '.#####....#.....###.....#....#####.',
  T: '#####..#....#....#....#....#....#..',
  U: '#...##...##...##...##...##...#.###.',
  V: '#...##...##...##...##...#.#.#...#..',
  W: '#...##...##...##.#.##.#.##.#.#.#.#.',
  X: '#...##...#.#.#...#...#.#.#...##...#',
  Y: '#...##...#.#.#...#....#....#....#..',
  Z: '#####....#...#...#...#...#....#####',
  0: '.###.#...##..###.#.###..##...#.###.',
  1: '..#...##....#....#....#....#...###.',
  2: '.###.#...#....#...#...#...#...#####',
  3: '#####...#...#.....#.....##...#.###.',
  4: '...#...##..#.#.#..#.#####...#....#.',
  5: '######....####.....#....##...#.###.',
  6: '..##..#...#....####.#...##...#.###.',
  7: '#####....#...#...#...#....#....#...',
  8: '.###.#...##...#.###.#...##...#.###.',
  9: '.###.#...##...#.####....#...#..##..',
  '&': '.##..#..#.#.#...#...#.#.##..#..##.#',
  '-': '...............#####...............',
  "'": '..#....#...#.......................',
  ' ': '...................................',
};

// Same timing and amplitudes as the tube shader in the original set.
export function tuningSignal(elapsed: number, ready: boolean): { snow: number; roll: number; display: number } {
  const remaining = 1 - Math.min(1, Math.max(0, elapsed / 520));
  return {
    snow: Math.max(ready ? 0 : 0.75, 0.95 * remaining),
    roll: 0.45 * remaining ** 3,
    display: Math.min(1, Math.max(0, (2600 - elapsed) / 400)),
  };
}

function drawChannel(canvas: HTMLCanvasElement, channel: Channel): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const code = channel.request ? 'REQUEST' : 'CH ' + numberOf(channel);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#46ff7a';
  ctx.shadowColor = 'rgba(70,255,122,.8)';
  let y = 64;
  for (const [index, line] of [code, channel.name].entries()) {
    const dot = index ? 5.5 : 11;
    const text = line
      .toUpperCase()
      .replace(/[^A-Z0-9& '\-]/g, ' ')
      .slice(0, 32);
    const x = 1856 - text.length * dot * 6;
    ctx.shadowBlur = dot * 1.6;
    for (const [i, ch] of [...text].entries()) {
      const glyph = DOTS[ch];
      for (let k = 0; k < 35; k++) {
        if (glyph[k] !== '#') continue;
        ctx.fillRect(x + (i * 6 + (k % 5)) * dot, y + Math.floor(k / 5) * dot, dot * 0.86, dot * 0.86);
      }
    }
    y += 8 * dot + 18;
  }
}

// A strip of random scan line shifts. Each frame samples 120 rows, with
// neutral green so the displacement only affects the horizontal axis.
function scanRows(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 8 * 120;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const image = ctx.createImageData(canvas.width, canvas.height);
  const random = rng(1984);
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i] = random() * 255;
    image.data[i + 1] = 128;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

export class Tuner {
  active = false;
  screen: HTMLElement;
  reduced: boolean;
  noise: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  osd: HTMLCanvasElement;
  /** The SVG filter that rolls, tears and splits the picture while it tunes. */
  rows = $<SVGFEImageElement>('scan-rows');
  rollDown = $<SVGFEOffsetElement>('roll-down');
  rollWrap = $<SVGFEOffsetElement>('roll-wrap');
  tear = $<SVGFEDisplacementMapElement>('tear');
  redShift = $<SVGFEOffsetElement>('red-shift');
  blueShift = $<SVGFEOffsetElement>('blue-shift');
  startTime = 0;
  lastSnow = -Infinity;
  image: ImageData | null = null;
  pixels: Uint32Array | null = null;

  constructor(screen: HTMLElement, reduced: boolean) {
    this.screen = screen;
    this.reduced = reduced;
    this.noise = one<HTMLCanvasElement>('.noise', screen);
    this.ctx = this.noise.getContext('2d', { alpha: false });
    this.osd = one<HTMLCanvasElement>('#channel-osd', screen);
    if (!reduced) this.rows.setAttribute('href', scanRows());
  }

  start(channel: Channel): void {
    this.active = true;
    this.startTime = performance.now();
    this.lastSnow = -Infinity;
    drawChannel(this.osd, channel);
    if (!this.reduced) {
      // Keep the canvas on whole two-pixel blocks at fractional cabinet widths.
      const samples = (size: number) => Math.max(1, Math.round(Math.ceil(size / 2) * Math.min(devicePixelRatio, 2)));
      const { width, height } = this.screen.getBoundingClientRect();
      this.noise.width = samples(width);
      this.noise.height = samples(height);
      this.image = this.ctx?.createImageData(this.noise.width, this.noise.height) ?? null;
      this.pixels = this.image && new Uint32Array(this.image.data.buffer);
    }
    this.frame(this.startTime, false);
  }

  snow(stamp: number): void {
    const { pixels, image, ctx } = this;
    if (!pixels || !image || !ctx || stamp - this.lastSnow < 15) return;
    this.lastSnow = stamp;
    for (let i = 0; i < pixels.length; i++) {
      const value = Math.floor(Math.random() * 230);
      pixels[i] = 0xff000000 | (value * 0x010101);
    }
    ctx.putImageData(image, 0, 0);
  }

  frame(stamp: number, ready: boolean): void {
    const { snow, roll, display } = tuningSignal(stamp - this.startTime, ready);
    const noisy = !this.reduced && snow > 0;
    this.screen.classList.toggle('tuning', noisy);
    this.osd.hidden = display === 0;
    this.osd.style.opacity = String(this.reduced ? 1 : display);
    this.noise.hidden = !noisy;
    if (!noisy) {
      if (!display) this.stop();
      return;
    }

    // Wrap the picture through the top edge, tear at 30 Hz, then split RGB.
    const fringe = 0.0009 + 0.006 * snow;
    this.rollDown.setAttribute('dy', String(roll));
    this.rollWrap.setAttribute('dy', String(roll - 1));
    this.rows.setAttribute('y', String(-((Math.floor(stamp * 0.03) * 173) % 840) / 120));
    this.tear.setAttribute('scale', String(0.06 * snow));
    this.redShift.setAttribute('dx', String(-fringe));
    this.blueShift.setAttribute('dx', String(fringe));
    this.snow(stamp);
    this.noise.style.opacity = String(snow);
  }

  stop(): void {
    this.active = false;
    this.osd.hidden = this.noise.hidden = true;
    this.screen.classList.remove('tuning');
    this.pixels = this.image = null;
  }
}
