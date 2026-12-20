// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { airing, itemAt, cycleOrder, airingNumber, SEGMENT_MS, EPOCH } from '../src/schedule.ts';
import { shortTitle, goodSentence, hostLines, facts, CUES } from '../src/script.ts';
import { estimateOffset } from '../src/clock.ts';
import { CHANNELS } from '../src/lineup.ts';
import type { Line, Cue } from '../src/script.ts';
import { plainText, formatPrice, queryWords, matchesAll } from '../src/shop.ts';

const channel = CHANNELS[0];
/** The text of the host's line for a cue, or an empty string if there is none. */
const said = (lines: Line[], cue: Cue) => lines.find((l) => l.cue === cue)?.text ?? '';

test('two viewers at the same moment see the same product, wherever they are', () => {
  const t = Date.UTC(2027, 2, 14, 21, 7, 33, 250);
  assert.deepEqual(airing(channel, t), airing(structuredClone(channel), t));
  const a = airing(channel, t);
  assert.equal(a.offset, (t - EPOCH) % SEGMENT_MS);
  assert.equal(airing(channel, t + SEGMENT_MS).current.id, a.next.id);
});

test('each cycle airs every product once, in a new order, never repeating at the seam', () => {
  for (const ch of CHANNELS) {
    const n = ch.items.length;
    const seen = [];
    for (let cycle = 0; cycle < 40; cycle += 1) {
      const order = cycleOrder(ch, cycle);
      assert.equal(new Set(order).size, n);
      seen.push(order.join(','));
      if (cycle > 0) assert.notEqual(order[0], cycleOrder(ch, cycle - 1)[n - 1], `CH ${ch.number} repeats at cycle ${cycle}`);
    }
    assert.ok(new Set(seen).size > 30, `CH ${ch.number} reuses orders`);
    for (let slot = 0; slot < n * 5; slot += 1) {
      assert.notEqual(itemAt(ch, slot).id, itemAt(ch, slot + 1).id, `CH ${ch.number} airs the same product twice in a row`);
    }
  }
});

test('fallbacks for a missing product are the next ones in the cycle, and fit one lookup with the next slot', () => {
  const { ids } = itemAt(channel, 12345);
  assert.equal(ids.length, 3);
  assert.equal(new Set(ids).size, 3);
  assert.ok(ids.length * 2 <= 10, 'anonymous lookups allow 10 IDs');
});

test('slots before the epoch still work, and airing numbers read well', () => {
  const a = airing(channel, EPOCH - 1);
  assert.equal(a.slot, -1);
  assert.ok(a.offset >= 0 && a.offset < SEGMENT_MS);
  assert.equal(airingNumber({ number: 7 }, 423), 'ITEM 07-0423');
  assert.equal(airingNumber({ number: 7 }, -1), 'ITEM 07-9999');
  assert.equal(airingNumber({ ranked: true, items: ['a', 'b', 'c'] }, 4), 'MATCH 2 OF 3');
});

test('titles become something a person would say', () => {
  assert.equal(shortTitle('Amanita Mushroom Table Lamp'), 'Amanita Mushroom Table Lamp');
  assert.equal(shortTitle('COLD HOOK SNEAKER PINK'), 'Cold Hook Sneaker Pink');
  assert.equal(shortTitle('Miami™ Classic Gold Aviator Sunglasses, Brown Gradient Lens'), 'Miami Classic Gold Aviator Sunglasses');
  assert.equal(shortTitle('DWYBO x Strange Cvlt Neon Coven Boot - NO RESTOCK!'), 'DWYBO x Strange Cvlt Neon Coven Boot');
  assert.equal(shortTitle('// Torino (Black) //'), 'Torino');
  assert.equal(shortTitle('Grand Mont Ceramic - Blue Dial & 316L Stainless Steel'), 'Grand Mont Ceramic');
  assert.equal(shortTitle(''), 'this one');
});

test('merchant sentences that push or sell hard are never read out', () => {
  assert.equal(goodSentence('Limited time only! Order now while supplies last.'), null);
  assert.equal(goodSentence('Our best-selling lamp is 20% off this week.'), null);
  assert.equal(
    goodSentence('A glossy red toadstool cap dotted all over with round cut-outs, on a smooth, bulbous stem. More.'),
    'A glossy red toadstool cap dotted all over with round cut-outs, on a smooth, bulbous stem.',
  );
  assert.equal(goodSentence('Too short.'), null);
  assert.equal(plainText('<p>Hand&nbsp;carved &amp; gilded.</p><table><tr><td>SKU</td></tr></table>'), 'Hand carved & gilded.');
});

const ITEM = {
  url: 'https://example.com/product',
  title: 'Amanita Mushroom Table Lamp',
  seller: 'ABAJUR STUDIO',
  price: { amount: 29990, currency: 'USD' },
  listPrice: null,
  available: true,
  rating: { value: 5, scale_min: 1, scale_max: 5, count: 1 },
  options: [{ name: 'Color', count: 4 }],
  description: 'A glossy red toadstool cap dotted all over with round cut-outs, on a smooth, bulbous stem. It glows.',
};

test("the host's lines are true to the data, the same for every viewer, and never pushy", () => {
  const next = { title: "Neon 'Rocket' Sign", seller: 'Locomocean USA' };
  const lines = hostLines(ITEM, next, { seed: 99, channelName: 'Strange Home' });
  assert.deepEqual(lines, hostLines(ITEM, next, { seed: 99, channelName: 'Strange Home' }));
  assert.deepEqual(lines.map((l) => l.cue), Object.keys(CUES));
  const all = lines.map((l) => l.text).join(' ');
  assert.ok(all.includes(formatPrice(ITEM.price)), 'says the exact price');
  assert.ok(all.includes('ABAJUR STUDIO'));
  assert.ok(!/only \d+ left|hurry|limited|today only|act now|selling fast/i.test(all), all);
  for (const l of lines) assert.ok(l.text.split(' ').length <= 32, `too long to say in time: ${l.text}`);
  // Different airings get different phrasing.
  const variety = new Set(Array.from({ length: 30 }, (_, s) => hostLines(ITEM, next, { seed: s, channelName: 'X' })[0].text));
  assert.ok(variety.size >= 3);
});

test('facts say only what the data shows', () => {
  assert.deepEqual(facts(ITEM), ['One review so far, and it gives 5 out of 5.', 'It comes in 4 colors.', 'The store shows it in stock right now.']);
  assert.deepEqual(facts({ ...ITEM, rating: null, options: [], available: false }), [
    'The store shows it sold out right now, so this one is just for looking.',
  ]);
  const lines = hostLines({ ...ITEM, price: { amount: 715200, currency: 'USD' } }, null, { seed: 1, channelName: 'X' });
  assert.ok(said(lines, 'price').includes('7,152'));
  assert.ok(!lines.some((l) => l.cue === 'next'));
});

test('the clock offset is pinned well below a second by requests that straddle a tick', () => {
  const trueOffset = 3217; // the server is 3.217 s ahead of this device
  const samples = [];
  for (let i = 0; i < 12; i += 1) {
    const sent = 1_000_000 + i * 120;
    const received = sent + 30;
    const serverNow = (sent + received) / 2 + trueOffset;
    samples.push({ sent, received, server: Math.floor(serverNow / 1000) * 1000 });
  }
  const estimate = estimateOffset(samples);
  assert.ok(estimate);
  const { offset, error } = estimate;
  assert.ok(Math.abs(offset - trueOffset) <= error + 1, `offset ${offset} ± ${error}`);
  assert.ok(error < 150, `error ${error} ms`);
  assert.equal(estimateOffset([]), null);
});

test('a search airs its best match first, from the moment it was made, and its link replays the same order', () => {
  const start = Date.UTC(2027, 0, 5, 20, 0, 0);
  const request = { number: 0, ranked: true, start, items: ['a', 'b', 'c', 'd'] };
  const first = airing(request, start + 1000);
  assert.equal(first.slot, 0);
  assert.equal(first.offset, 1000);
  assert.equal(first.current.id, 'a');
  assert.deepEqual(first.current.ids, ['a', 'b', 'c']);
  assert.equal(first.next.id, 'b');
  assert.equal(airing(request, start + 4 * SEGMENT_MS + 5).current.id, 'a', 'cycles back to the top');
});

test('a 3D result joins a search only when its title has every word searched', () => {
  assert.deepEqual(queryWords('Red Sneakers for my dad'), ['red', 'sneaker', 'dad']);
  assert.ok(matchesAll('Skeleton Teddy Bear Kandi Charm', queryWords('teddy bears')));
  assert.ok(!matchesAll('The Cassanova | Teddy', queryWords('teddy bear')));
  assert.ok(!matchesAll('COLD HOOK SNEAKER PINK', queryWords('red sneakers')));
  assert.ok(!matchesAll('Anything', []));
});

test("without a 3D model the host says it's a photo, never a model", () => {
  const photo = { ...ITEM, glbUrl: null, description: '' };
  for (let seed = 0; seed < 20; seed += 1) {
    const words = said(hostLines(photo, null, { seed, channelName: 'the request line' }), 'words');
    assert.ok(!/3D model,|model \w+ made|turning live/.test(words), words);
    assert.ok(/photo/.test(words), words);
  }
  const model = { ...ITEM, glbUrl: 'https://cdn.example/model.glb', description: '' };
  assert.ok(/3D model/.test(said(hostLines(model, null, { seed: 3, channelName: 'X' }), 'words')));
});

test('the host never gets a joke voice: an iPhone picks Daniel, Chrome picks its Google voice', async () => {
  const { Voice } = await import('../src/voice.ts');
  const voices = (list: string) =>
    list.split(', ').map((entry) => {
      const [name, lang] = entry.split(/ (?=\S+$)/);
      return { name, lang } as SpeechSynthesisVoice;
    });
  const choose = (list: string) => {
    Object.assign(globalThis, { speechSynthesis: { getVoices: () => voices(list), addEventListener: () => {} } });
    return new Voice().voice?.name;
  };
  // The English voices Safari lists on an iPhone running iOS 27.
  const iPhone =
    'Samantha en-US, Albert en-US, Bad News en-US, Bahh en-US, Bells en-US, Boing en-US, Bubbles en-US, Cellos en-US, ' +
    'Wobble en-US, Fred en-US, Good News en-US, Jester en-US, Junior en-US, Kathy en-US, Organ en-US, Superstar en-US, ' +
    'Ralph en-US, Trinoids en-US, Whisper en-US, Zarvox en-US, Daniel en-GB, Karen en-AU, Moira en-IE, Rishi en-IN, Tessa en-ZA';
  assert.equal(choose(iPhone), 'Daniel');
  assert.equal(choose('Samantha en-US, Fred en-US, Google US English en-US'), 'Google US English');
  assert.equal(choose('Fred en-US, Zarvox en-US, Karen en-AU'), 'Karen');
  delete (globalThis as { speechSynthesis?: unknown }).speechSynthesis;
});
