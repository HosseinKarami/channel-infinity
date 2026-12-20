import { CHANNELS, DEFAULT_CHANNEL } from './lineup.ts';

export interface Channel {
  /** "3" for a preset, "find:<words>:<start>" for a search. */
  id: string;
  /** 0 for a search. */
  number: number;
  name: string;
  color: string;
  /** Variant IDs. A search fills these in when its results arrive. */
  items: string[];
  request?: boolean;
  ranked?: boolean;
  start?: number;
}

export const presets: Channel[] = CHANNELS.map((ch) => ({ ...ch, items: [...ch.items], id: String(ch.number) }));
export const numberOf = (channel: Channel): string => (channel.request ? '--' : channel.id.padStart(2, '0'));
export const byNumber = (number: number): Channel | undefined => presets.find((ch) => ch.number === number);

/** A search channel, starting on the whole second it was made, so a shared link replays the same order. */
export function requested(words: string, start: number): Channel | null {
  const name = Array.from(words.trim().replace(/\s+/g, ' ')).slice(0, 60).join('');
  if (!name) return null;
  start = Math.floor(start / 1000) * 1000;
  return {
    name,
    number: 0,
    id: 'find:' + name.toLowerCase() + ':' + start,
    request: true,
    ranked: true,
    items: [],
    start,
    color: '#ff6487',
  };
}

export function channelHash(channel: Channel): string {
  if (!channel.request) return '#' + channel.number;
  return '#find=' + encodeURIComponent(channel.name) + '&at=' + (channel.start ?? 0) / 1000;
}

export function fromHash(fragment: string, now: number): Channel {
  const text = fragment.replace(/^#/, '');
  const params = new URLSearchParams(text);
  if (params.has('find')) {
    const at = Number(params.get('at')) * 1000;
    const channel = requested(params.get('find') ?? '', Number.isSafeInteger(at) && at > 0 ? at : now);
    if (channel) return channel;
  }
  return byNumber(Number(text)) ?? byNumber(DEFAULT_CHANNEL) ?? presets[0];
}
