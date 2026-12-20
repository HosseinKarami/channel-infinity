// What every channel is airing at any moment, worked out from the clock alone.
// Every viewer runs the same arithmetic on the same lineup, so everyone sees the same product
// at the same second, with no server. No DOM, so Node can test it.

export const SEGMENT_MS = 45_000; // one product's time on air
export const EPOCH = Date.UTC(2026, 11, 20); // the first broadcast: Dec 20, 2026

/** What the schedule needs to know about a channel. */
export interface Schedulable {
  number?: number;
  items: readonly string[];
  /** A search airs its matches in order instead of shuffling them. */
  ranked?: boolean;
  /** When a search was made, in ms since 1970. Channels count from EPOCH. */
  start?: number;
  seed?: string | number;
}

export interface Slot {
  slot: number;
  /** The variant to air. */
  id: string;
  /** That variant, then the ones to air instead if Shop no longer has it. */
  ids: string[];
}

export interface Airing {
  slot: number;
  /** How far into the slot, in ms. */
  offset: number;
  current: Slot;
  next: Slot;
}

/** FNV-1a: a small, stable string hash. */
export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A seeded random generator (mulberry32), so every viewer draws the same numbers. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(n: number, seed: number): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  const random = rng(seed);
  for (let i = n - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/**
 * The order a channel airs its lineup in one cycle. Each cycle is a new shuffle, so the
 * channel doesn't repeat the same sequence, and a cycle never opens with the product that
 * closed the one before.
 */
export function cycleOrder(channel: Schedulable, cycle: number): number[] {
  const n = channel.items.length;
  const seed = channel.seed ?? channel.number;
  const order = shuffled(n, hash(`${seed}:${cycle}`));
  if (n > 2) {
    const before = shuffled(n, hash(`${seed}:${cycle - 1}`));
    if (order[0] === before[n - 1]) [order[0], order[1]] = [order[1], order[0]];
  }
  return order;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * The item for a slot, plus the items after it in the same cycle, to air instead
 * if Shop no longer has it (every viewer skips the same way). A ranked channel (a search)
 * airs its items in order, best match first, instead of shuffling them.
 */
export function itemAt(channel: Schedulable, slot: number, fallbacks = 2): Slot {
  const n = channel.items.length;
  const cycle = Math.floor(slot / n);
  const pos = mod(slot, n);
  const order = channel.ranked ? Array.from({ length: n }, (_, i) => i) : cycleOrder(channel, cycle);
  const ids: string[] = [];
  for (let k = 0; k <= Math.min(fallbacks, n - 1); k += 1) ids.push(channel.items[order[(pos + k) % n]]);
  return { slot, id: ids[0], ids };
}

/**
 * Where a channel is at time t (ms since 1970, the corrected clock): this slot, the next one,
 * and how far in. Channels count from the first broadcast; a search counts from when it was made.
 */
export function airing(channel: Schedulable, t: number): Airing {
  const since = t - (channel.start ?? EPOCH);
  const slot = Math.floor(since / SEGMENT_MS);
  return {
    slot,
    offset: mod(since, SEGMENT_MS),
    current: itemAt(channel, slot),
    next: itemAt(channel, slot + 1),
  };
}

/** The airing's number on screen, such as ITEM 07-0423 (the channel, then the slot), or MATCH 3 OF 11 for a search. */
export function airingNumber(channel: Partial<Schedulable>, slot: number): string {
  const count = channel.items?.length ?? 0;
  if (channel.ranked && count) return `MATCH ${mod(slot, count) + 1} OF ${count}`;
  return `ITEM ${String(channel.number ?? 0).padStart(2, '0')}-${String(mod(slot, 10000)).padStart(4, '0')}`;
}
