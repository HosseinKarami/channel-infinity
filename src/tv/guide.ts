import { presets, numberOf } from '../channels.ts';
import type { Channel } from '../channels.ts';
import { fresh, watchable } from '../catalog.ts';
import { airing, SEGMENT_MS } from '../schedule.ts';
import { shortTitle } from '../script.ts';
import { formatPrice, PRICE_TTL_MS } from '../shop.ts';
import type { Item } from '../shop.ts';
import type { Receiver } from '../receiver.ts';
import { $, one } from '../dom.ts';

export interface Tools {
  toast(message: string): void;
  guide(): void;
  expanded(): boolean;
  fullscreen(): Promise<void> | void;
}

/** The TV guide, share, fullscreen and shortcut panels below the set. */
export function setupTools(tv: Receiver): Tools {
  const dialog = one<HTMLDialogElement>('dialog');
  const screen = $('screen');
  const notification = one('.toast');
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let refresh: ReturnType<typeof setTimeout> | undefined;
  let revision = 0;
  const toast = (message: string) => {
    clearTimeout(toastTimer);
    notification.textContent = message;
    notification.hidden = false;
    toastTimer = setTimeout(() => (notification.hidden = true), 2200);
  };

  function open(id: string, title: string) {
    $('dialog-title').textContent = title;
    for (const panel of dialog.querySelectorAll('section')) panel.hidden = panel.id !== id;
    dialog.showModal();
  }

  /** A guide row: a channel to tune to, or (without a channel) a recently seen item's store. */
  function row(channel: Channel | null, item: Item | null, next?: Item | null) {
    const el = document.createElement(channel ? 'button' : 'a');
    el.className = 'listing';
    const thumb = document.createElement('div');
    const text = document.createElement('div');
    const header = document.createElement('b');
    const name = document.createElement('strong');
    const meta = document.createElement('small');
    if (item?.image) {
      const img = document.createElement('img');
      img.src = item.image;
      img.alt = '';
      thumb.append(img);
    }
    if (channel) {
      el.onclick = () => {
        dialog.close();
        tv.tune(channel);
      };
      el.classList.toggle('selected', tv.on && channel === tv.channel);
      header.textContent = 'CH ' + numberOf(channel) + '  /  ' + channel.name;
      if (next) meta.textContent = 'Next · ' + shortTitle(next.title);
    } else if (item && el instanceof HTMLAnchorElement) {
      header.textContent = item.seller;
      if (item.url) el.href = item.url;
      el.target = '_blank';
      el.rel = 'noopener';
      meta.textContent = item.url ? 'Open store ↗' : 'No store link';
    }
    name.textContent = item ? shortTitle(item.title) : 'Tune in';
    const price = document.createElement('b');
    price.textContent = formatPrice(item?.price);
    text.append(header, name, meta);
    el.append(thumb, text, price);
    return el;
  }

  async function listing(history = false): Promise<void> {
    const version = ++revision;
    clearTimeout(refresh);
    $('history').setAttribute('aria-pressed', String(history));
    $('now').setAttribute('aria-pressed', String(!history));
    const list = $('list');
    const nextExpiry = (items: (Item | null)[]) =>
      Math.min(
        SEGMENT_MS,
        ...items.flatMap((item) => (item ? [item.fetchedAt + PRICE_TTL_MS - Date.now()] : [])),
      );
    const oldFocus = [...list.children].indexOf(document.activeElement as Element);
    if (history) {
      const recent = tv.recent.filter((item) => fresh(item));
      list.replaceChildren(...recent.map((item) => row(null, item)));
      if (!recent.length) list.textContent = 'Items you watch will appear here for up to ten minutes.';
      refresh = setTimeout(() => listing(true), nextExpiry(recent));
    } else {
      const slots = presets.map((channel) => airing(channel, tv.now()));
      const ids = slots.flatMap(({ current, next }) => [current.id, next.id]);
      list.textContent = 'Checking the lineup…';
      let items: (Item | null)[] = [];
      try {
        items = await tv.catalog.get(ids);
      } catch {
        /* channels still work */
      }
      if (revision !== version || !dialog.open) return;
      const currentSlot = airing(presets[0], tv.now());
      if (currentSlot.slot !== slots[0].slot) return listing();
      list.replaceChildren(
        ...presets.map((ch, i) => {
          const playing = tv.channel === ch && tv.segment?.slot === currentSlot.slot ? tv.segment.item : undefined;
          const current = playing || items[i * 2];
          return row(ch, fresh(current) && watchable(current) ? current : null, items[i * 2 + 1]);
        }),
      );
      refresh = setTimeout(() => listing(), Math.min(nextExpiry(items), SEGMENT_MS - currentSlot.offset));
    }
    if (oldFocus >= 0) (list.children[oldFocus] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }

  const guide = () => {
    open('guide-content', 'TV guide');
    listing();
  };
  const expanded = () => !!document.fullscreenElement || screen.classList.contains('expanded');
  const fullscreen = async () => {
    if (document.fullscreenElement) return document.exitFullscreen();
    if (screen.classList.contains('expanded')) return screen.classList.remove('expanded');
    try {
      await screen.requestFullscreen();
    } catch {
      screen.classList.add('expanded');
    }
  };

  $('close').onclick = () => dialog.close();
  dialog.onclick = (e) => {
    const r = dialog.getBoundingClientRect();
    if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom))
      dialog.close();
  };
  dialog.onclose = () => {
    clearTimeout(refresh);
    revision++;
    $('list').replaceChildren();
  };
  $('guide').onclick = guide;
  $('now').onclick = () => listing();
  $('history').onclick = () => listing(true);
  $('fullscreen').onclick = $('exit').onclick = fullscreen;
  $('keys').onclick = () => open('shortcuts', 'Keyboard shortcuts');
  $('share').onclick = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      toast('Channel link copied');
    } catch {
      const address = $<HTMLInputElement>('address');
      address.value = location.href;
      open('share-content', 'Share channel');
      address.select();
    }
  };
  return { toast, guide, expanded, fullscreen };
}
