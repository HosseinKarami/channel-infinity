import { airing, hash, SEGMENT_MS, EPOCH } from './schedule.ts';
import type { Airing } from './schedule.ts';
import { hostLines } from './script.ts';
import type { Line } from './script.ts';
import { Catalog, fresh, watchable } from './catalog.ts';
import type { Item } from './shop.ts';
import { Sound, playThroughSilentSwitch } from './sound.ts';
import { Voice } from './voice.ts';
import { track, trackChannel } from './analytics.ts';
import { channelHash } from './channels.ts';
import type { Channel } from './channels.ts';
import { Picture } from './tv/picture.ts';
import { $ } from './dom.ts';
import type { Product, Stage } from './studio/stage.ts';

/** What one slot is showing. The object doubles as a cancellation token: see start(). */
interface Segment {
  slot: number;
  item?: Item;
  next?: Item;
  lines: Line[];
  /** The host's line being spoken. */
  cue?: Line | null;
  /** Whether the next product's media has been fetched ahead. */
  warmed?: boolean;
}

interface Media {
  item: Item;
  mesh: Product | null;
}

async function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Error('Media took too long')), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

const loadStage = async (): Promise<Stage | null> => {
  const canvas = $<HTMLCanvasElement>('model');
  if (!canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'high-performance' })) return null;
  const { Stage } = await import('./studio/stage.ts');
  return new Stage(canvas);
};

/** The set itself: tunes channels, plays each slot's product in sync, and drives sound and captions. */
export class Receiver {
  now: () => number;
  catalog = new Catalog();
  voice = new Voice();
  sound: Sound;
  recent: Item[] = [];
  on = true;
  audible = true;
  captions = false;
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  picture = new Picture(this.reduced);
  nextAttempt = 0;
  channel!: Channel;
  segment: Segment | null = null;
  stage: Stage | null = null;
  stageReady: Promise<Stage | null>;
  voiceReady = false;
  drawn = 0;

  constructor(now: () => number) {
    this.now = now;
    this.sound = new Sound(now);
    this.sound.unlock()?.catch(() => this.syncAudio());
    this.sound.ctx?.addEventListener('statechange', () => this.syncAudio());
    // Mobile Safari can require the end of a tap. Avoid swallowing the
    // activating click, so channel changes and other controls still work.
    for (const type of ['click', 'touchend', 'keydown']) {
      document.addEventListener(
        type,
        (event) => {
          // The speaker key handles its own activation. Otherwise the gesture
          // can start the audio in capture and immediately mute it in bubble.
          const target = event.target instanceof Element ? event.target : null;
          if (target?.closest('#sound') || (event instanceof KeyboardEvent && event.key.toLowerCase() === 'm')) return;
          if (this.audible) this.activateAudio();
        },
        { capture: true, passive: true },
      );
    }
    this.stageReady = loadStage()
      .then((stage) => (this.stage = stage))
      .catch(() => null);
    setInterval(() => {
      this.catalog.prune();
      this.recent = this.recent.filter((item) => fresh(item));
      if (this.segment?.item && !fresh(this.segment.item)) this.clear();
    }, 1000);
    requestAnimationFrame(this.tick);
  }

  clear(message?: string, retry?: boolean): void {
    this.segment = null;
    this.stage?.show(null);
    this.voice.stop();
    this.sound.duck(false);
    this.picture.standby(message, retry);
  }

  async tune(channel: Channel, { shared = false } = {}): Promise<void> {
    this.on = true;
    this.channel = channel;
    this.nextAttempt = 0;
    this.clear();
    if (channel.request && !channel.items.length) $('announcement').textContent = 'Searching…';
    this.picture.tune(channel);
    this.syncAudio();
    if (this.picture.tuner.active && this.sound.ctx?.state === 'running') this.sound.static(480);
    history.replaceState(null, '', channelHash(channel));
    document.body.classList.remove('off');
    $('standby').hidden = true;
    $('power').setAttribute('aria-pressed', 'true');
    $<HTMLInputElement>('query').value = channel.request ? channel.name : '';
    if (!channel.request) {
      trackChannel({ channel_number: channel.number, channel_name: channel.name });
      return;
    }
    if (channel.items.length) return;
    try {
      const ids = await this.catalog.request(channel.name);
      if (this.channel !== channel || !this.on) return;
      channel.items = ids;
      track(shared ? 'open_shared_search' : 'search', { search_term: channel.name.toLowerCase(), results: ids.length });
      if (!ids.length) this.clear('No matches for “' + channel.name + '”. Try another search.');
    } catch {
      if (this.channel === channel && this.on) this.clear('Search couldn’t reach the stores.', true);
    }
  }

  power(): void {
    if (!this.on) {
      this.sound.thump();
      this.tune(this.channel);
      track('power_on', { channel_number: this.channel.number });
      return;
    }
    this.on = false;
    this.picture.tuner.stop();
    this.clear();
    this.syncAudio();
    document.body.classList.add('off');
    $('standby').hidden = false;
    $('power').setAttribute('aria-pressed', 'false');
  }

  activateAudio(): void {
    playThroughSilentSwitch();
    if (this.sound.ctx?.state !== 'running') this.sound.unlock()?.catch(() => this.syncAudio());
    if (!this.voiceReady) {
      this.voice.unlock();
      this.voiceReady = true;
    }
  }

  syncAudio(): void {
    const play = this.audible && this.on && !document.hidden;
    const blocked = !!this.sound.ctx && this.sound.ctx.state !== 'running';
    const enabled = this.audible && !blocked;
    $('enable').hidden = !play || !blocked;
    const key = $('sound');
    key.setAttribute('aria-pressed', String(enabled));
    key.title = enabled ? 'Mute (M)' : 'Turn on sound (M)';
    key.querySelector('use')?.setAttribute('href', enabled ? '#sound-icon' : '#mute-icon');
    this.sound.setOn(play && !blocked);
    this.voice.setOn(play && !blocked);
    if (!play || blocked) this.sound.duck(false);
  }

  toggleSound(): void {
    const enabling = $('sound').getAttribute('aria-pressed') !== 'true';
    this.audible = enabling;
    if (enabling) {
      this.activateAudio();
      if (!this.on) this.power();
    }
    this.syncAudio();
    track('sound', { on: this.audible });
  }

  toggleCaptions(): void {
    this.captions = !this.captions;
    $('cc').setAttribute('aria-pressed', String(this.captions));
    track('captions', { on: this.captions });
  }

  visibility(): void {
    this.syncAudio();
    if (document.hidden) this.voice.stop();
    else if (this.segment) this.segment.cue = null;
  }

  /** The product's 3D model, or its photo when there's no model or it can't be shown. */
  async media(item: Item): Promise<Media | null> {
    if (item.glbUrl) {
      const stage = await this.stageReady;
      if (stage) {
        try {
          return { item, mesh: await withDeadline(stage.load(item.glbUrl), 8500) };
        } catch {
          /* Use the merchant's photo if the model can't be rendered. */
        }
      }
    }
    if (item.image) {
      const img = new Image();
      img.src = item.image;
      await withDeadline(img.decode(), 6000);
      return { item: { ...item, glbUrl: null }, mesh: null };
    }
    return null;
  }

  // A segment object doubles as a cancellation token. A late lookup or GLB from
  // an earlier channel cannot replace the current picture or shopping link.
  async start(slot: Airing): Promise<void> {
    this.clear();
    const channel = this.channel;
    const token: Segment = { slot: slot.slot, lines: [] };
    this.segment = token;
    const current = () => token === this.segment;
    try {
      const { current: now, next } = slot;
      const items = await this.catalog.get([...now.ids, ...next.ids]);
      if (!current()) return;
      const upcoming = items.slice(now.ids.length).find(watchable);
      for (const candidate of items.slice(0, now.ids.length).filter(watchable)) {
        const media = await this.media(candidate).catch(() => null);
        if (!current()) return;
        if (!media || !fresh(media.item)) continue;
        const { item, mesh } = media;
        token.item = item;
        token.next = upcoming;
        token.lines = hostLines(item, upcoming, {
          seed: hash(channel.id + ':' + slot.slot + ':host'),
          channelName: channel.request ? 'the request line' : channel.name,
        });
        this.stage?.show(mesh, channel.color);
        this.picture.show(item, slot.slot, upcoming);
        this.recent = [item, ...this.recent.filter((i) => i.variantId !== item.variantId && fresh(i))].slice(0, 12);
        return;
      }
      this.picture.standby('No picture for this item. The next one will play automatically.', true);
    } catch (error) {
      if (!current()) return;
      this.nextAttempt = this.now() + 8000;
      this.clear(
        /limit/i.test(error instanceof Error ? error.message : '')
          ? 'The stores are busy. Trying again shortly.'
          : 'Can’t reach the stores. Trying again shortly.',
        true,
      );
    }
  }

  tick = (stamp: number): void => {
    requestAnimationFrame(this.tick);
    if (!this.on || document.hidden) return;
    if (this.picture.tuner.active) this.picture.tuner.frame(stamp, !!this.segment?.item);
    if (!this.channel?.items.length) return;
    const t = this.now();
    const since = t - (this.channel.start ?? EPOCH);
    const slot = Math.floor(since / SEGMENT_MS);
    const offset = since - slot * SEGMENT_MS;
    const segment = this.segment;
    if (segment?.slot !== slot || (segment.item && !fresh(segment.item))) {
      if (t >= this.nextAttempt) this.start(airing(this.channel, t));
      return;
    }
    if (!segment.item) return;
    // Warm the next picture late enough to avoid wasting bandwidth during zapping.
    if (!segment.warmed && offset > 22000 && segment.next) {
      segment.warmed = true;
      this.media(segment.next).catch(() => {});
    }
    const line = segment.lines.findLast((l) => l.at <= offset);
    if (line && line !== segment.cue) {
      segment.cue = line;
      this.voice.say(line, offset - line.at, (event) => this.sound.duck(event === 'start'));
    }
    if (stamp - this.drawn < (this.reduced ? 100 : 15)) return;
    this.drawn = stamp;
    if (segment.item.glbUrl) this.stage?.render(offset, this.reduced);
    this.picture.update(t, offset, this.captions && this.voice.caption());
  };
}
