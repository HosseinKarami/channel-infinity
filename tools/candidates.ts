// Finds famous products for each channel: in stock, priced in US dollars for a US viewer, with a
// 3D model where one exists and the store's photo otherwise. Each search names a product, and a
// result counts only when its title or store has every word searched, so "polaroid camera" really
// is a Polaroid. Writes tools/.candidates.json for the contact sheet (tools/contact-sheet.html),
// which shows every model and photo so the lineup can be picked by eye. Delete the file after
// picking: it holds catalog text, which may be kept for 24 hours at most. src/lineup.ts keeps
// only variant IDs.
//
//   node tools/candidates.ts
import { writeFileSync } from 'node:fs';
import { callTool, toItem, formatPrice, matchesAll, queryWords } from '../src/shop.ts';
import type { Item } from '../src/shop.ts';

const CHANNELS: Record<string, string[]> = {
  'strange-home': ['big mouth billy bass', 'furby', 'labubu', 'lava lamp', 'smeg kettle', 'balmuda toaster', 'nanoleaf', 'arcade1up', 'tamagotchi', 'rubiks cube', 'ember mug', 'harry potter candle', 'fellow kettle'],
  'too-expensive': ['leica', 'eames lounge chair', 'devialet phantom', 'gibson les paul', 'fender american vintage', 'onewheel gt', 'super73', 'big green egg', 'teenage engineering', 'brompton', 'bose soundbar', 'gucci lighter'],
  'kicks-shades': ['air jordan 1', 'travis scott', 'nike sb dunk', 'adidas samba', 'adidas ultraboost', 'ray-ban', 'gentle monster', 'prada sunglasses', 'gucci sunglasses', 'birkenstock boston', 'allbirds', 'salomon xt-6'],
  'pet-palace': ['furbo', 'litter-robot', 'kong dog toy', 'wild one', 'west paw', 'chuckit', 'cat tree', 'dog bed'],
  gadgets: ['dji mini', 'dji avata', 'dji osmo', 'meta quest', 'analogue pocket', 'polaroid camera', 'nintendo switch', 'game boy', 'theragun', 'airpods max', 'marshall speaker', 'technics turntable'],
  outdoors: ['burton snowboard', 'onewheel pint', 'weber traveler', 'ooni', 'solo stove', 'stanley quencher', 'owala', 'yeti rambler', 'wavestorm', 'gopro', 'insta360'],
};

// Not the famous thing itself: parts for it, copies of it, files to print it, or second-hand.
const NOT_THE_THING =
  /\b(mount|stand|case|cover|skin|strap|holder|adapter|keycaps?|replacement|replica|inspired|style|stl|file|printable|pre-?owned|used|refurbished|renewed)\b/i;

type Candidate = Pick<Item, 'variantId' | 'title' | 'seller' | 'rating' | 'glbUrl' | 'image'> & {
  query: string;
  price: string;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const out: Record<string, Candidate[]> = {};
for (const [channel, queries] of Object.entries(CHANNELS)) {
  const found = new Map<string, Candidate>();
  for (const query of queries) {
    const words = queryWords(query);
    // The 3D search first, so a product with a model is kept in that form.
    for (const filters of [{ media: [{ type: 'model_3d' }] }, null]) {
      let doc;
      try {
        doc = await callTool('search_catalog', {
          catalog: {
            query,
            context: { address_country: 'US', currency: 'USD' },
            ...(filters ? { filters } : {}),
            pagination: { limit: 10 },
          },
        });
      } catch (error) {
        console.warn(channel, query, error instanceof Error ? error.message : error);
        continue;
      }
      for (const product of doc.products || []) {
        const variant = product.variants?.[0];
        if (!variant) continue;
        const item = toItem(product, variant);
        if (!item.available || item.price?.currency !== 'USD' || !(item.glbUrl || item.image)) continue;
        if (!matchesAll(item.title + ' ' + item.seller, words) || NOT_THE_THING.test(item.title)) continue;
        if (found.has(item.productId)) continue;
        found.set(item.productId, {
          query,
          variantId: item.variantId,
          title: item.title,
          seller: item.seller,
          price: formatPrice(item.price),
          rating: item.rating,
          glbUrl: item.glbUrl,
          image: item.image,
        });
      }
      await sleep(250);
    }
  }
  out[channel] = [...found.values()].sort((a, b) => Number(!!b.glbUrl) - Number(!!a.glbUrl));
  const models = out[channel].filter((c) => c.glbUrl).length;
  console.log(channel.padEnd(14), out[channel].length, 'candidates,', models, 'with 3D models');
}
writeFileSync(new URL('./.candidates.json', import.meta.url), JSON.stringify(out, null, 1));
