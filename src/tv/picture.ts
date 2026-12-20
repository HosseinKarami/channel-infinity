import { Tuner } from './tuner.ts';
import { renderSVG } from 'uqr';
import { airingNumber, rng } from '../schedule.ts';
import { formatPrice } from '../shop.ts';
import type { Item } from '../shop.ts';
import { shortTitle, CUES } from '../script.ts';
import { numberOf } from '../channels.ts';
import type { Channel } from '../channels.ts';
import type { Caption } from '../voice.ts';
import { $, one } from '../dom.ts';

type Palette = [sky: string, light: string, grid: string, night: string];
const palettes: Record<number, Palette> = {
  3: ['#5227c9', '#ff86df', '#80abff', '#130859'],
  7: ['#9a245c', '#ffd881', '#ff8e6d', '#350839'],
  11: ['#a51091', '#ffb2b5', '#ff577a', '#3f035d'],
  22: ['#ef5043', '#ffe78a', '#ff988d', '#650b48'],
  33: ['#103daa', '#34ffeb', '#37aaff', '#0d0d4a'],
  44: ['#086666', '#f5f996', '#56edb9', '#05344d'],
  0: ['#6f2fc3', '#ffae67', '#fa62b3', '#1b1458'],
};
const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
const setLink = (el: Element, url: string | null) => (url ? el.setAttribute('href', url) : el.removeAttribute('href'));
const SHOP_LINKS = ['shop', 'product', 'code'];

function artwork(): void {
  const rand = rng(1738);
  const stars: string[] = [];
  for (let i = 0; i < 155; i++) {
    stars.push(
      `<circle fill="white" opacity="${rand() * 0.75 + 0.2}" cx="${rand() * 1000}" cy="${rand() * 420}" r="${rand() * 1.35 + 0.4}"/>`,
    );
  }
  for (const [x, y, r] of [
    [78, 278, 16],
    [160, 173, 9],
    [262, 235, 24],
    [311, 81, 12],
    [740, 91, 20],
    [939, 348, 15],
    [692, 312, 11],
    [84, 387, 8],
    [577, 64, 9],
    [203, 377, 10],
    [906, 136, 7],
  ]) {
    stars.push(
      `<path class="glint" transform="translate(${x} ${y}) scale(${r / 10})" style="animation-delay:-${rand() * 4}s" d="M0 -12Q.7 -.8 9 0Q.7 .8 0 12Q-.7 .8 -9 0Q-.7 -.8 0 -12"/>`,
    );
  }
  one('.stars').innerHTML = stars.join('');
  const points = Array.from({ length: 36 }, (_, i) => {
    const a = (Math.PI * i) / 18,
      r = i % 2 ? 89 : 111;
    return [120 + Math.cos(a) * r, 120 + Math.sin(a) * r].join(',');
  });
  document.querySelectorAll('.price polygon').forEach((el) => el.setAttribute('points', points.join(' ')));
}

// A seven-segment channel readout. Dim segments stay visible behind the lit ones.
const segments = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
const BAR = 'M3 0H17L20 3L17 6H3L0 3Z';
const SEGMENT_TRANSFORMS = [
  'translate(1 0)',
  'translate(22 2) rotate(90) scale(.9 1)',
  'translate(22 20) rotate(90) scale(.9 1)',
  'translate(1 34)',
  'translate(6 20) rotate(90) scale(.9 1)',
  'translate(6 2) rotate(90) scale(.9 1)',
  'translate(1 17)',
];
export function digits(code: string): void {
  $('number').innerHTML = [...code]
    .map((n) => {
      const active = segments[Number(n)] ?? 'g';
      return (
        '<svg viewBox="0 0 22 40" aria-hidden="true">' +
        SEGMENT_TRANSFORMS.map(
          (transform, i) =>
            `<path opacity="${active.includes('abcdefg'[i]) ? 1 : 0.08}" transform="${transform}" d="${BAR}"/>`,
        ).join('') +
        '</svg>'
      );
    })
    .join('');
}

/** Everything drawn over the stage: titles, price, QR code, crawl and captions. */
export class Picture {
  reduced: boolean;
  tuner: Tuner;
  offer = one('.offer');
  slate = one('.slate');
  channel?: Channel;
  item: Item | null = null;
  hasNext = false;
  crawlText = '';
  info = '';
  /** Whether the crawl shows the channel's notices (true) or what's next (false). null before the first item. */
  infoMode: boolean | null = null;
  crawl: Animation | null = null;
  minute?: number;
  resize: ResizeObserver;

  constructor(reduced: boolean) {
    this.reduced = reduced;
    this.tuner = new Tuner($('screen'), reduced);
    artwork();
    one('.levels').innerHTML = '<i></i>'.repeat(30);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe($('picture'));
    document.fonts.ready.then(() => this.fit());
    document.fonts.addEventListener('loadingdone', () => this.fit());
  }

  tune(channel: Channel): void {
    const switching = !!this.channel;
    this.channel = channel;
    const palette = palettes[channel.number] ?? palettes[0];
    for (const [i, name] of ['sky', 'light', 'grid', 'night'].entries()) {
      $('screen').style.setProperty('--' + name, palette[i]);
    }
    digits(numberOf(channel));
    $('channel-name').textContent = channel.name;
    $('station-title').textContent = channel.request ? 'Request Line' : channel.name;
    this.fit();
    for (const key of document.querySelectorAll<HTMLElement>('[data-ch]')) {
      key.setAttribute('aria-pressed', String(key.dataset.ch === channel.id));
    }
    if (switching) this.tuner.start(channel);
  }

  standby(message = '', retry = false): void {
    if (message) this.tuner.stop();
    this.item = null;
    $('announcement').textContent = '';
    this.offer.hidden = true;
    this.slate.hidden = !message;
    $('status').textContent = message;
    $('retry').hidden = !retry;
    $('stage').hidden = true;
    $('shop').setAttribute('aria-disabled', 'true');
    $('shop').removeAttribute('aria-label');
    for (const id of SHOP_LINKS) setLink($(id), null);
    $('code').replaceChildren();
    $('code').hidden = true;
    one('img', $('photograph')).removeAttribute('src');
    $('captions').hidden = true;
    this.crawl?.cancel();
  }

  show(item: Item, slot: number, next: Item | undefined): void {
    const channel = this.channel;
    if (!channel) return;
    const price = formatPrice(item.price);
    const title = shortTitle(item.title);
    this.item = item;
    this.slate.hidden = true;
    this.offer.hidden = false;
    $('stage').hidden = false;
    $('model').hidden = !item.glbUrl;
    $('photograph').hidden = !!item.glbUrl;
    if (!item.glbUrl && item.image) one<HTMLImageElement>('img', $('photograph')).src = item.image;
    $('product-label').textContent = airingNumber(channel, slot) + (item.glbUrl ? '' : ' · Store photo');
    $('product-name').textContent = title;
    $('product').title = item.title;
    $('seller').textContent = item.seller;
    const rating = item.rating;
    $('rating').textContent =
      rating?.count && typeof rating.value === 'number' ? '★ ' + rating.value + ' (' + rating.count + ')' : '';
    $('stock').textContent = item.available == null ? '' : item.available ? 'In stock' : 'Sold out';
    $('stock').classList.toggle('sold', item.available === false);
    $('amount').textContent = price;
    one('.price').hidden = !price;
    const was = item.listPrice;
    one('.price del').textContent =
      was && item.price && was.currency === item.price.currency && was.amount > item.price.amount
        ? formatPrice(was)
        : '';
    if (item.url) {
      for (const id of SHOP_LINKS) setLink($(id), item.url);
      $('shop').removeAttribute('aria-disabled');
      $('shop').setAttribute('aria-label', 'Shop ' + title + ' at ' + item.seller + ' (opens in a new tab)');
      try {
        $('code').innerHTML = renderSVG(item.url, { border: 4, ecc: 'M' });
      } catch {
        $('code').replaceChildren();
      }
    }
    $('announcement').textContent = [channel.name, title, item.seller, price, $('stock').textContent]
      .filter(Boolean)
      .join(', ');
    this.hasNext = !!next;
    this.crawlText = next ? shortTitle(next.title) + '  •  ' + next.seller : 'Channel ∞  •  ' + channel.name;
    this.info =
      'US prices and stock from the stores     ✦     Press / to request a product     ✦     No operators are standing by     ✦     Unofficial demo, unaffiliated with Shopify     ✦     ';
    this.infoMode = null;
    this.fit();
  }

  ticker(info: boolean): void {
    this.infoMode = info;
    const ticker = $('ticker');
    const label = $('next-label').firstChild;
    if (label) label.nodeValue = info ? 'Channel ∞ ' : this.hasNext ? 'Up next ' : 'On air ';
    const text = info ? this.info : this.crawlText;
    ticker.textContent = text;
    const width = ticker.offsetWidth;
    const runway = ticker.parentElement?.clientWidth ?? width;
    const scroll = !this.reduced && width > runway;
    if (scroll) ticker.textContent = (info ? text : text + '     ✦     ').repeat(2);
    this.crawl?.cancel();
    this.crawl = null;
    if (scroll) {
      const distance = ticker.offsetWidth / 2;
      this.crawl = ticker.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-50%)' }], {
        duration: (distance / ($('picture').clientWidth * 0.045)) * 1000,
        iterations: Infinity,
      });
      this.crawl.pause();
    }
  }

  fit(): void {
    const w = $('picture').clientWidth;
    if (!w) return;
    const lcd = $('channel-name');
    lcd.style.removeProperty('font-size');
    if (lcd.scrollWidth > lcd.clientWidth && lcd.clientWidth) {
      lcd.style.fontSize =
        parseFloat(getComputedStyle(lcd).fontSize) * Math.max(0.72, (lcd.clientWidth - 3) / lcd.scrollWidth) + 'px';
    }
    if (!this.item) return;
    const title = $('product-name');
    title.style.removeProperty('font-size');
    if (title.scrollWidth > title.clientWidth) {
      title.style.fontSize = Math.max(2.5, (4.55 * title.clientWidth) / title.scrollWidth) + 'cqw';
    }
    const amount = $('amount');
    amount.style.fontSize = '7.35cqw';
    if (amount.offsetWidth > 0.159 * w) amount.style.fontSize = (7.35 * 0.159 * w) / amount.offsetWidth + 'cqw';
    if (this.infoMode !== null) this.ticker(this.infoMode);
  }

  update(t: number, offset: number, caption: Caption | null | false): void {
    if (this.minute !== Math.floor(t / 60000)) {
      this.minute = Math.floor(t / 60000);
      $('time').textContent = clock.format(t);
    }
    $('code').hidden = offset < CUES.buy - 650 || !$('code').childElementCount;
    const info = !this.reduced && offset >= 15000 && offset < 32000;
    if (info !== this.infoMode) this.ticker(info);
    if (this.crawl) {
      const start = info ? 15000 : offset >= 32000 ? 32000 : 0;
      this.crawl.currentTime = Math.max(0, offset - start - 1300);
    }
    const captions = $('captions');
    if (!caption) {
      captions.hidden = true;
      return;
    }
    const words = caption.text.match(/.{1,64}(?:\s|$)|\S+\s*/g) || [caption.text];
    let end = 0;
    const chunk = words.find((part) => (end += part.length) >= caption.revealed) || words.at(-1) || '';
    if (captions.textContent !== chunk) captions.textContent = chunk;
    captions.hidden = false;
  }
}
