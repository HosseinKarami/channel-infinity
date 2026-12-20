import { test } from 'node:test';
import { tuningSignal } from '../src/tv/tuner.ts';
import assert from 'node:assert/strict';
import { byNumber, requested, channelHash, fromHash } from '../src/channels.ts';
import { DEFAULT_CHANNEL } from '../src/lineup.ts';
import { Catalog, fresh } from '../src/catalog.ts';
import { toItem, PRICE_TTL_MS } from '../src/shop.ts';
import type { Item } from '../src/shop.ts';

/** A catalog item with just an ID and the time it was fetched. */
const fetched = (id: string, fetchedAt = Date.now()): Item => toItem({ id: 'product-' + id }, { id }, fetchedAt);
import { hostLines, facts } from '../src/script.ts';

test('old preset fragments and shared searches round trip', () => {
  assert.equal(fromHash('#22', 0), byNumber(22));
  assert.equal(fromHash('#bad', 0), byNumber(DEFAULT_CHANNEL));
  const channel = requested('  Lava   +   lights & 🎈 ', 1730000000123);
  assert.ok(channel);
  assert.equal(channel.name, 'Lava + lights & 🎈');
  assert.equal(channel.start, 1730000000000);
  assert.deepEqual(fromHash(channelHash(channel), 66666), channel);
  assert.equal(fromHash('#find=%20', 12345), byNumber(DEFAULT_CHANNEL));
});

test('a search capped at 60 characters always produces a valid link', () => {
  const ch = requested('a'.repeat(59) + '🎈', 5000);
  assert.ok(ch);
  assert.doesNotThrow(() => channelHash(ch));
});

test('a value at the ten-minute boundary can no longer be used', () => {
  assert.equal(fresh({ fetchedAt: 1 }, PRICE_TTL_MS), true);
  assert.equal(fresh({ fetchedAt: 1 }, PRICE_TTL_MS + 1), false);
  assert.equal(fresh(null), false);
});

test('catalog coalesces overlapping requests and sends a maximum of ten IDs', async () => {
  const calls: string[][] = [];
  const catalog = new Catalog(async (ids) => {
    calls.push(ids);
    return new Map(ids.map((id) => [id, fetched(id)]));
  });
  const ids = Array.from({ length: 12 }, (_, i) => String(i));
  const [a, b] = await Promise.all([catalog.get(ids), catalog.get(['2', '2', '3', '12'])]);
  assert.deepEqual(
    calls.map((batch) => batch.length),
    [10, 2, 1],
  );
  assert.deepEqual(
    a.map((x) => x?.variantId),
    ids,
  );
  assert.deepEqual(
    b.map((x) => x?.variantId),
    ['2', '2', '3', '12'],
  );
  await catalog.get(['11']);
  assert.equal(calls.length, 3);
});

test('failed requests are retriable and expired items are replaced', async () => {
  let attempts = 0;
  const catalog = new Catalog(async ([id]) => {
    if (++attempts === 1) throw Error('offline');
    const fetchedAt = Date.now() - (attempts === 2 ? PRICE_TTL_MS : 0);
    return new Map([[id, fetched(id, fetchedAt)]]);
  });
  await assert.rejects(catalog.get(['x']));
  await catalog.get(['x']);
  assert.ok(fresh((await catalog.get(['x']))[0]));
  assert.equal(attempts, 3);
});

test('only web links pass through, with store parameters intact', () => {
  const url = 'https://shop.example/item?v=22&ref=x+y';
  assert.equal(toItem({}, { url }).url, url);
  const item = toItem({}, { url: 'javascript:alert(1)', media: [{ type: 'image', url: 'file:///tmp/image' }] });
  assert.equal(item.url, null);
  assert.equal(item.image, null);
  assert.deepEqual(facts(item), []);
  assert.ok(!hostLines(item, null, { seed: 1, channelName: 'Foo' }).some((l) => l.cue === 'buy'));
});

test('the CRT rolls for 520 ms and the green channel display fades over its final 400 ms', () => {
  assert.deepEqual(tuningSignal(0, false), { snow: 0.95, roll: 0.45, display: 1 });
  assert.deepEqual(tuningSignal(260, true), { snow: 0.475, roll: 0.05625, display: 1 });
  assert.deepEqual(tuningSignal(520, true), { snow: 0, roll: 0, display: 1 });
  assert.equal(tuningSignal(2400, true).display, 0.5);
  assert.deepEqual(tuningSignal(2600, true), { snow: 0, roll: 0, display: 0 });
  assert.deepEqual(tuningSignal(3100, false), { snow: 0.75, roll: 0, display: 0 });
});
