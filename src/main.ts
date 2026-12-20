import { Receiver } from './receiver.ts';
import { byNumber, fromHash, numberOf, presets, requested } from './channels.ts';
import { syncClock } from './clock.ts';
import { track } from './analytics.ts';
import { digits } from './tv/picture.ts';
import { setupTools } from './tv/guide.ts';
import { $, one } from './dom.ts';

const params = new URLSearchParams(location.search);
// ?shift=60000 previews a minute ahead.
const shift = Number(params.get('shift')) || 0;
let offset = 0;
const now = () => Date.now() + offset + shift;
const tv = new Receiver(now);
const tools = setupTools(tv);
const query = $<HTMLInputElement>('query');
const power = () => tv.power();
const fromURL = () => tv.tune(fromHash(location.hash, now()), { shared: true });
const step = (delta: number) => {
  let i = presets.indexOf(tv.channel);
  if (i === -1 && delta < 0) i = 0;
  tv.tune(presets[(i + delta + presets.length) % presets.length]);
};

for (const channel of presets) {
  const key = document.createElement('button');
  key.className = 'key preset';
  key.dataset.ch = channel.id;
  key.style.setProperty('--lamp', channel.color);
  key.setAttribute('aria-label', 'Channel ' + numberOf(channel) + ', ' + channel.name);
  const b = document.createElement('b');
  b.textContent = numberOf(channel);
  key.append(b, channel.name);
  key.onclick = () => tv.tune(channel);
  $('presets').append(key);
}

$('up').onclick = () => step(1);
$('down').onclick = () => step(-1);
$('sound').onclick = () => tv.toggleSound();
$('cc').onclick = () => tv.toggleCaptions();
$('power').onclick = $('standby').onclick = power;
$('retry').onclick = () => tv.tune(tv.channel);
$<HTMLFormElement>('request').onsubmit = (e) => {
  e.preventDefault();
  const channel = requested(query.value, now());
  if (!channel) return query.focus();
  query.blur();
  tv.tune(channel);
};
for (const id of ['shop', 'product', 'code']) {
  $(id).addEventListener('click', (e) => {
    const item = tv.segment?.item;
    if (!item?.url) return e.preventDefault();
    track('shop_click', {
      store: item.seller,
      product: item.title.slice(0, 100),
      channel_name: tv.channel.name,
      has_3d_model: !!item.glbUrl,
    });
  });
}

// Typing a channel number: two digits tune at once, one digit after a pause.
let entered = '';
let timer: ReturnType<typeof setTimeout> | undefined;
function numericKey(number: string) {
  const channel = tv.channel;
  clearTimeout(timer);
  entered += number;
  digits(entered.padEnd(2, '-'));
  const finish = () => {
    const target = byNumber(Number(entered));
    entered = '';
    if (tv.channel !== channel) return;
    if (target) tv.tune(target);
    else {
      digits(numberOf(tv.channel));
      tools.toast('No signal for that channel');
    }
  };
  if (entered.length === 2) finish();
  else timer = setTimeout(finish, 950);
}

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || one<HTMLDialogElement>('dialog').open) return;
  if (e.target instanceof HTMLInputElement) {
    if (e.key === 'Escape') e.target.blur();
    return;
  }
  const key = e.key.toLowerCase();
  if (key === 'arrowup' || key === 'pageup') step(1);
  else if (key === 'arrowdown' || key === 'pagedown') step(-1);
  else if (key === 'f' || (key === 'escape' && tools.expanded())) tools.fullscreen();
  else if (key === 'm') tv.toggleSound();
  else if (key === 'c') tv.toggleCaptions();
  else if (key === 'p' || (key === ' ' && e.target === document.body)) power();
  else if (/^\d$/.test(key)) numericKey(key);
  else if (key === 'g') tools.guide();
  else if (key === '/') {
    if (tools.expanded()) tools.fullscreen();
    query.focus();
    query.select();
  } else return;
  e.preventDefault();
});
addEventListener('hashchange', fromURL);
document.addEventListener('visibilitychange', () => tv.visibility());
fromURL();
if (params.has('off')) power();
// ?debug shows what the sound is doing, for checking a phone without a cable to a Mac.
if (params.has('debug')) import('./debug.ts').then((debug) => debug.showAudio());
if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  syncClock({ url: location.pathname }).then((result) => (offset = result.offset));
}
