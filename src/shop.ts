// Shop MCP client: Shopify's catalog, called straight from the browser with no key.
// https://shop.dev/docs. Each tool call is one POST. Works in Node too, for the lineup tools.

const ENDPOINT = 'https://mcp.shop.com/';
const MCP_VERSION = '2026-07-28';

// Catalog rules: prices and stock may be shown for 10 minutes after they were fetched.
export const PRICE_TTL_MS = 10 * 60 * 1000;

/** An amount in minor units: 8000 is 80.00 USD, 8000 JPY or 8.000 KWD. */
export interface Money {
  amount: number;
  currency: string;
}

export interface Rating {
  value: number;
  count: number;
  scale_min?: number;
  scale_max?: number;
}

export interface ProductOption {
  name: string;
  count: number;
}

/** One product variant as the TV uses it, built from the catalog's answer by toItem. */
export interface Item {
  productId: string;
  variantId: string;
  title: string;
  seller: string;
  price: Money | null;
  listPrice: Money | null;
  /** null when the catalog doesn't say. */
  available: boolean | null;
  rating: Rating | null;
  options: ProductOption[];
  description: string;
  url: string | null;
  glbUrl: string | null;
  image: string | null;
  fetchedAt: number;
}

// The parts of Shop's answer this client reads. Every field may be missing.
export interface RawMedia {
  type?: string;
  url?: string;
  sources?: { url?: string; format?: string; mime_type?: string }[];
}

export interface RawVariant {
  id?: string;
  title?: string;
  inputs?: { id: string }[];
  seller?: { name?: string; domain?: string };
  price?: Money;
  list_price?: Money;
  availability?: { available?: boolean };
  rating?: Rating;
  description?: { plain?: string };
  url?: string;
  media?: RawMedia[];
}

export interface RawProduct {
  id?: string;
  title?: string;
  variants?: RawVariant[];
  media?: RawMedia[];
  rating?: Rating;
  options?: { name: string; values?: unknown[] }[];
  description?: { plain?: string };
}

export interface CatalogDoc {
  products?: RawProduct[];
}

export interface CallOptions {
  country?: string;
  signal?: AbortSignal;
}

interface RpcAnswer<T> {
  error?: { message?: string };
  result?: { isError?: boolean; content?: { text?: string }[]; structuredContent?: T };
}

let requestId = 0;

export async function callTool<T = CatalogDoc>(name: string, args: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': MCP_VERSION,
      'Mcp-Method': 'tools/call',
      'Mcp-Name': name,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: ++requestId,
      method: 'tools/call',
      params: {
        name,
        arguments: args,
        _meta: {
          'io.modelcontextprotocol/protocolVersion': MCP_VERSION,
          'io.modelcontextprotocol/clientInfo': { name: 'channel-infinity', version: '0.1.0' },
          'io.modelcontextprotocol/clientCapabilities': {},
        },
      },
    }),
    signal,
  });
  if (response.status === 429) throw new Error('Shop is limiting requests right now.');
  if (!response.ok) throw new Error(`Shop MCP answered HTTP ${response.status}.`);

  const type = response.headers.get('content-type') || '';
  let body: RpcAnswer<T>;
  if (type.includes('text/event-stream')) {
    const data = (await response.text())
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .pop();
    if (!data) throw new Error('Shop MCP sent no results.');
    body = JSON.parse(data.slice(5));
  } else {
    body = await response.json();
  }
  if (body.error) throw new Error(body.error.message || 'Shop MCP refused the request.');
  const result = body.result;
  if (result?.isError) {
    const text = (result.content || [])
      .map((part) => part.text || '')
      .join(' ')
      .trim();
    throw new Error(text || 'The request failed.');
  }
  if (!result?.structuredContent) throw new Error('Shop MCP sent no results.');
  return result.structuredContent;
}

/** The viewer's country for prices and stock, from ?country=XX or the browser's language, else US. */
export function shopperCountry(): string {
  if (typeof location === 'undefined') return 'US';
  const fromUrl = new URLSearchParams(location.search).get('country');
  if (fromUrl && /^[A-Za-z]{2}$/.test(fromUrl)) return fromUrl.toUpperCase();
  try {
    return new Intl.Locale(navigator.language).maximize().region || 'US';
  } catch {
    return 'US';
  }
}

/**
 * Fetches products by variant ID. Returns a Map from each ID sent to its item,
 * or to null when Shop no longer has it.
 */
export async function lookup(
  ids: string[],
  { country = shopperCountry(), signal }: CallOptions = {},
): Promise<Map<string, Item | null>> {
  const doc = await callTool('lookup_catalog', { catalog: { ids, context: { address_country: country } } }, signal);
  const fetchedAt = Date.now();
  const found = new Map<string, Item | null>(ids.map((id) => [id, null]));
  for (const product of doc.products || []) {
    for (const variant of product.variants || []) {
      for (const input of variant.inputs || []) {
        if (found.has(input.id)) found.set(input.id, toItem(product, variant, fetchedAt));
      }
    }
  }
  return found;
}

const STOPWORDS = new Set('a an and the for of with to in on my me i is that this from or by at'.split(' '));
const stem = (word: string) => word.replace(/(ies)$/, 'y').replace(/(es|s)$/, '');

/** The words of a search that matter, roughly stemmed: "Red Sneakers for my dad" → red, sneaker, dad. */
export function queryWords(query: string): string[] {
  return String(query)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map(stem);
}

/** True when a title contains every word of the search, so a 3D result is really what was asked for. */
export function matchesAll(title: string, words: string[]): boolean {
  const have = new Set(queryWords(title));
  return (
    words.length > 0 &&
    words.every((w) => have.has(w) || [...have].some((h) => h.startsWith(w) && h.length - w.length <= 3))
  );
}

// A 3D-printing file or other download isn't the thing itself, even when the title matches.
const DOWNLOAD = /\b(stl|obj|3mf|digital|download|printable|pdf|svg|file|files|template)\b/i;

/**
 * A shopper's search, best match first: up to 12 products in stock. Few products have 3D models,
 * so asking only for those returns loosely related things. Instead this keeps Shop's own ranking
 * (shown as the store's photo when there's no model): its two best matches, then any 3D products
 * whose title contains every word searched, then the rest.
 */
export async function search(query: string, { country = shopperCountry(), signal }: CallOptions = {}): Promise<Item[]> {
  const ask = (filters: object | null) =>
    callTool(
      'search_catalog',
      {
        catalog: {
          query,
          context: { address_country: country, currency: 'USD' },
          ...(filters ? { filters } : {}),
          pagination: { limit: 10 },
        },
      },
      signal,
    );
  const fetchedAt = Date.now();
  const [best, modelled] = await Promise.all([
    ask(null),
    ask({ media: [{ type: 'model_3d' }] }).catch((): CatalogDoc => ({ products: [] })),
  ]);
  const words = queryWords(query);
  const items: Item[] = [];
  const add = (product: RawProduct) => {
    const variant = product.variants?.[0];
    if (!variant) return;
    const item = toItem(product, variant, fetchedAt);
    if (!item.available || (!item.glbUrl && !item.image)) return;
    if (items.some((i) => i.productId === item.productId)) return;
    items.push(item);
  };
  const ranked = best.products || [];
  for (const product of ranked.slice(0, 2)) add(product);
  for (const product of modelled.products || []) {
    if (matchesAll(product.title || '', words) && !DOWNLOAD.test(product.title || '')) add(product);
  }
  for (const product of ranked.slice(2)) add(product);
  return items.slice(0, 12);
}

/** The GLB file of a product's 3D model, if it has one. A model's own url may be its USDZ. */
export function findGlb(media: RawMedia[] | undefined): string | null {
  for (const m of media || []) {
    if (m.type !== 'model_3d') continue;
    const glb =
      (m.sources || []).find((s) => s.format === 'glb' || s.mime_type === 'model/gltf-binary') ||
      (/\.glb($|\?)/i.test(m.url || '') ? { url: m.url } : null);
    if (glb?.url) return glb.url;
  }
  return null;
}

/** The link if it is a web address, so a catalog value can't become a javascript: or file: link. */
function webURL(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return ['https:', 'http:'].includes(url.protocol) ? raw : null;
  } catch {
    return null;
  }
}

export function toItem(product: RawProduct, variant: RawVariant, fetchedAt = Date.now()): Item {
  const media = [...(variant.media || []), ...(product.media || [])];
  const image = media.find((m) => m.type === 'image');
  return {
    productId: product.id ?? '',
    variantId: variant.id ?? '',
    title: product.title || variant.title || 'Untitled product',
    seller: variant.seller?.name || variant.seller?.domain || 'the store',
    price: variant.price || null,
    listPrice: variant.list_price || null,
    available: variant.availability?.available ?? null,
    rating: variant.rating || product.rating || null,
    options: (product.options || []).map((o) => ({ name: o.name, count: (o.values || []).length })),
    description: plainText(variant.description?.plain || product.description?.plain || ''),
    // Links exactly as the catalog returned them, with every query parameter.
    url: webURL(variant.url),
    glbUrl: webURL(findGlb(media)),
    image: webURL(image?.url),
    fetchedAt,
  };
}

/** Merchant descriptions arrive as HTML. This keeps the words. */
export function plainText(html: string): string {
  return html
    .replace(/<(script|style|table)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, '. ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&mdash;|&ndash;/g, ' - ')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/\s*\.\s*(\.\s*)+/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Amounts arrive in minor units (8000 is 80.00 USD, 8000 JPY, 8.000 KWD). */
export function formatPrice(price: Money | null | undefined): string {
  if (!price || typeof price.amount !== 'number' || !price.currency) return '';
  try {
    const probe = new Intl.NumberFormat('en-US', { style: 'currency', currency: price.currency });
    const digits = probe.resolvedOptions().maximumFractionDigits ?? 2;
    const value = price.amount / 10 ** digits;
    const whole = Number.isInteger(value); // $299 stays $299, and $299.90 is never rounded
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: price.currency,
      minimumFractionDigits: whole ? 0 : digits,
      maximumFractionDigits: whole ? 0 : digits,
    }).format(value);
  } catch {
    return `${price.amount} ${price.currency} (minor units)`;
  }
}
