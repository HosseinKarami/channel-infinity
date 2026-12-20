// The link preview's live TV: the real set in an iframe, showing one lineup item at a chosen moment.
// tools/og.html?ch=33&index=5&at=5000 picks channel 33's sixth item, five seconds into its slot.
import { EPOCH, SEGMENT_MS, itemAt } from '../src/schedule.ts';
import { CHANNELS } from '../src/lineup.ts';

// Capture the real TV at desktop size so the controls sit beside the screen.
const params = new URLSearchParams(location.search);
const ch = CHANNELS.find((c) => c.number === Number(params.get('ch'))) ?? CHANNELS[0];
const index = Number(params.get('index') || 0);
const at = Number(params.get('at') || 5000);
if (!ch.items[index]) throw Error('Invalid lineup index');
let slot = 0;
while (itemAt(ch, slot).id !== ch.items[index]) slot++;

const frame = document.querySelector('iframe');
if (!frame) throw Error('og.html has no iframe');
frame.onload = () => {
  const doc = frame.contentDocument;
  if (!doc) return;
  const style = doc.createElement('style');
  style.textContent = `
    body { background: transparent; }
    body::before, nav, #enable, .price del, #rating, #stock, #time { display:none !important; }
    .room { padding:0; }
    .price { display:grid !important; }
    #amount { font-size:7.2cqw !important; }
    #next-label { display:none !important; }
    .crawl::before { content:'Channel ∞'; background:#ffe353; color:#160d44; align-self:stretch; display:flex; align-items:center; transform:skewX(-11deg); font-weight:900; padding:0 1em 0 2em; text-transform:uppercase; }
    #ticker { display:none; }
    .runway::before { content:"Six channels   ✦   Famous products   ✦   Live prices"; }
  `;
  doc.head.append(style);
  const check = setInterval(async () => {
    const offer = doc.querySelector<HTMLElement>('.offer');
    const model = doc.getElementById('model');
    const amount = doc.getElementById('amount');
    if (!offer || offer.hidden || !model || model.hidden || !amount) return;
    clearInterval(check);
    // Never freeze a live price, rating or stock claim in the share image.
    amount.textContent = '24/7';
    await doc.fonts.ready;
    document.documentElement.dataset.ready = 'true';
  }, 100);
};
frame.src = '../index.html?shift=' + (EPOCH + slot * SEGMENT_MS + at - Date.now()) + '#' + ch.number;
