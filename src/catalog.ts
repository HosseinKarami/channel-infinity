import { lookup, search, PRICE_TTL_MS } from './shop.ts';
import type { CallOptions, Item } from './shop.ts';

type Fetcher = (ids: string[], options: CallOptions) => Promise<Map<string, Item | null>>;

const context = (): CallOptions => ({ country: 'US', signal: AbortSignal.timeout(10000) });

/** True while a price or stock figure fetched at `fetchedAt` may still be shown. */
export const fresh = (item: { fetchedAt: number } | null | undefined, now = Date.now()): boolean =>
  !!item && now - item.fetchedAt < PRICE_TTL_MS;
export const watchable = (item: Item | null | undefined): item is Item => !!item && !!(item.glbUrl || item.image);

/** Products by variant ID, fetched in batches and kept only while their prices may be shown. */
export class Catalog {
  #items = new Map<string, { item: Item | null; fetchedAt: number }>();
  #pending = new Map<string, Promise<void>>();
  fetchItems: Fetcher;

  constructor(fetchItems: Fetcher = lookup) {
    this.fetchItems = fetchItems;
  }

  prune(): void {
    const now = Date.now();
    for (const [id, entry] of this.#items) if (!fresh(entry, now)) this.#items.delete(id);
  }

  async request(query: string): Promise<string[]> {
    const items = await search(query, context());
    for (const item of items) this.#items.set(item.variantId, { item, fetchedAt: item.fetchedAt });
    return items.map((item) => item.variantId);
  }

  // Channel changes, the guide, and the next segment often request the same variants.
  async get(ids: string[]): Promise<(Item | null)[]> {
    this.prune();
    const missing = [...new Set(ids)].filter((id) => !this.#items.has(id) && !this.#pending.has(id));
    for (let i = 0; i < missing.length; i += 10) {
      const batch = missing.slice(i, i + 10);
      const job = this.fetchItems(batch, context())
        .then((items) => {
          for (const id of batch) {
            const item = items.get(id) || null;
            this.#items.set(id, { item, fetchedAt: item?.fetchedAt ?? Date.now() });
          }
        })
        .finally(() => batch.forEach((id) => this.#pending.delete(id)));
      batch.forEach((id) => this.#pending.set(id, job));
    }
    await Promise.all(ids.map((id) => this.#pending.get(id)));
    return ids.map((id) => this.#items.get(id)?.item ?? null);
  }
}
