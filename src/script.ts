// What the host says about a product, built only from the facts Shop returns.
// The rules: never invent urgency, scarcity, deals or claims; say prices exactly; credit the
// merchant for their own words. Every viewer gets the same lines, because the choices come
// from a seed shared by everyone watching. No DOM, so Node can test it.
import { rng } from './schedule.ts';
import { formatPrice } from './shop.ts';
import type { Item } from './shop.ts';

// When each line starts, in ms from the start of the product's 45 seconds.
export const CUES = { intro: 1500, words: 8500, price: 16000, facts: 23500, buy: 30500, next: 38500 };
export type Cue = keyof typeof CUES;

export interface Line {
  at: number;
  cue: Cue;
  text: string;
}

/** What the host needs to know about a product. Anything missing is left unsaid. */
export type Speakable = Pick<Item, 'title' | 'seller'> &
  Partial<Pick<Item, 'price' | 'listPrice' | 'available' | 'rating' | 'options' | 'description' | 'url' | 'glbUrl'>>;

/** A product title a person would say: "Amanita Mushroom Table Lamp", not "… - Black | 24in (SKU 123)". */
export function shortTitle(title: string | null | undefined): string {
  let t = String(title || '')
    .replace(/【[^】]*】/g, ' ')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .split(/\s[-–—|│:]\s|\s\/\/\s|,\s/)[0]
    .replace(/[/]{2,}/g, ' ')
    .replace(/[™®©]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Titles in capitals read as shouting: give them ordinary capitals.
  if (t.length > 4 && t === t.toUpperCase() && /[A-Z]/.test(t)) {
    t = t.toLowerCase().replace(/(^|[\s'"(])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
  }
  const words = t.split(' ');
  if (words.length > 7) t = words.slice(0, 7).join(' ');
  return t || 'this one';
}

const PUSHY =
  /\b(limited|hurry|act now|today only|last chance|selling fast|sold out fast|while (supplies|stocks?) last|don'?t miss|order now|buy now|free shipping|discount|sale|off\b|% ?off|deal|bestsell|best-sell|#1|number one|guarantee|cure|clinically|proven)\b/i;

/** The first sentence of the merchant's description worth reading aloud, or null. */
export function goodSentence(description: string | null | undefined): string | null {
  const sentences = String(description || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim());
  for (const s of sentences.slice(0, 4)) {
    const words = s.split(' ').length;
    if (words < 6 || words > 24) continue;
    if (PUSHY.test(s) || /https?:|www\.|@|\d{4,}/.test(s)) continue;
    if (s === s.toUpperCase()) continue;
    if (!/[.!?]$/.test(s)) continue;
    return s;
  }
  return null;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const OPTION_WORDS: [RegExp, string][] = [
  [/colou?r|finish|shade/i, 'color'],
  [/size/i, 'size'],
  [/style|design|pattern/i, 'style'],
  [/material|wood/i, 'material'],
];

/** True facts about the product, as short sentences. */
export function facts(item: Partial<Pick<Item, 'rating' | 'options' | 'available'>>): string[] {
  const out: string[] = [];
  const r = item.rating;
  if (r && typeof r.value === 'number' && r.count > 0) {
    if (r.count === 1 && r.value === r.scale_max)
      out.push(`One review so far, and it gives ${r.value} out of ${r.scale_max}.`);
    else out.push(`It's rated ${r.value} out of ${r.scale_max ?? 5}, from ${plural(r.count, 'review')}.`);
  }
  for (const option of item.options || []) {
    const match = OPTION_WORDS.find(([re]) => re.test(option.name));
    if (match && option.count > 1) {
      out.push(`It comes in ${plural(option.count, match[1])}.`);
      break;
    }
  }
  if (item.available != null)
    out.push(
      item.available
        ? 'The store shows it in stock right now.'
        : 'The store shows it sold out right now, so this one is just for looking.',
    );
  return out;
}

const pick = <T,>(random: () => number, list: T[]): T => list[Math.floor(random() * list.length)];

/**
 * The host's lines for one product. `next` is the product airing after this one, or null.
 */
export function hostLines(
  item: Speakable,
  next: Pick<Item, 'title' | 'seller'> | null | undefined,
  { seed, channelName }: { seed: number; channelName: string },
): Line[] {
  const random = rng(seed);
  const name = shortTitle(item.title);
  const seller = item.seller;
  const price = formatPrice(item.price);
  const was = formatPrice(item.listPrice);
  const lines: Line[] = [];
  const say = (cue: Cue, text: string) => lines.push({ at: CUES[cue], cue, text });

  say(
    'intro',
    pick(random, [
      `You're watching ${channelName}. On the turntable right now: the ${name}, from ${seller}.`,
      `Welcome back to ${channelName}. Coming up on the turntable, from ${seller}: the ${name}.`,
      `Here it is. The ${name}, sold by ${seller}.`,
      `And now, on ${channelName}: the ${name}. It comes to us from ${seller}.`,
    ]),
  );

  const sentence = goodSentence(item.description);
  // Only claim a 3D model when there is one: without it, the set shows the store's photo.
  const look = item.glbUrl
    ? [
        `Take a good look. That's ${seller}'s own 3D model, turning live in your browser.`,
        `Every angle you're seeing comes from the 3D model ${seller} made for their store.`,
      ]
    : [`You're looking at ${seller}'s own photo on the stand.`];
  say(
    'words',
    sentence
      ? pick(random, [`Here's how ${seller} describes it. ${sentence}`, `In ${seller}'s own words: ${sentence}`])
      : pick(random, look),
  );

  if (price && item.price) {
    const dollars = item.price.currency === 'USD' ? item.price.amount / 100 : null;
    let text: string;
    if (was && item.listPrice?.currency === item.price.currency && item.listPrice.amount > item.price.amount)
      text = `The store lists it at ${price}, down from ${was}.`;
    else if (dollars !== null && dollars >= 1000) {
      text = pick(random, [
        `The price: ${price}. Take a moment with that. I'll wait.`,
        `It's ${price}. Yes, that's the real price, straight from the store.`,
        `${price}. That's not a typo. That's the store's own price.`,
      ]);
    } else {
      text = pick(random, [
        `The price, straight from the store: ${price}.`,
        `It's ${price}. That's the store's real price, checked moments ago.`,
        `${price}. No mark-ups here: that's what ${seller} charges.`,
      ]);
    }
    say('price', text);
  }

  const detail = facts(item).slice(0, 2).join(' ');
  if (detail) say('facts', detail);

  if (item.url && item.available !== false)
    say(
      'buy',
      pick(random, [
        `Our phone lines are not open, because we don't have phones. Scan the code to buy it from ${seller} directly.`,
        `Don't call. There's no number. The code on screen goes straight to ${seller}'s own store.`,
        `No operators are standing by. Scan the code, and ${seller} takes it from there.`,
      ]),
    );

  if (next) {
    say(
      'next',
      pick(random, [
        `Stay right there. Next up: the ${shortTitle(next.title)}, from ${next.seller}.`,
        `Coming up next: the ${shortTitle(next.title)}. Don't touch that dial.`,
        `In a moment: the ${shortTitle(next.title)}, from ${next.seller}.`,
      ]),
    );
  }
  return lines;
}
