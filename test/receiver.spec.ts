import { test, expect } from '@playwright/test';

declare global {
  interface Window {
    /** The loudest sample the page has played, measured by the init script below. */
    peak: number;
  }
}

/** A promise the test resolves when it chooses, to hold a request open. */
function gate() {
  let release = () => {};
  const wait = new Promise<void>((resolve) => (release = resolve));
  return { wait, release: () => release() };
}

const store = 'https://demo.example/product?v=42&color=blue';
const image = 'https://demo.example/image';
const product = (id: string) => ({
  id,
  title: 'Product ' + id.slice(-4),
  variants: [
    {
      id,
      inputs: [{ id }],
      seller: { name: 'Test Studio' },
      url: store,
      price: { currency: 'USD', amount: 1995 },
      availability: { available: true },
      media: [{ type: 'image', url: image }],
    },
  ],
});

test.beforeEach(async ({ page }) => {
  await page.route(image, (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><circle cx="200" cy="250" r="40" fill="#f75"/></svg>',
    }),
  );
  await page.route('https://mcp.shop.com/**', async (route) => {
    const {
      params: {
        arguments: { catalog },
      },
    } = route.request().postDataJSON();
    const ids = catalog.ids ?? (catalog.query === 'missing' ? [] : ['first', 'second']);
    await route.fulfill({ json: { result: { structuredContent: { products: ids.map(product) } } } });
  });
  // Observe the actual Web Audio output before the device, without changing its volume.
  await page.addInitScript(() => {
    type Connect = (this: AudioNode, destination: AudioNode | AudioParam, ...args: number[]) => AudioNode | void;
    const connect = AudioNode.prototype.connect as Connect;
    AudioNode.prototype.connect = function (this: AudioNode, destination: AudioNode | AudioParam, ...args: number[]) {
      if (destination === this.context.destination) {
        const meter = this.context.createAnalyser();
        connect.call(this, meter);
        const samples = new Float32Array(meter.fftSize);
        window.peak = 0;
        setInterval(() => {
          meter.getFloatTimeDomainData(samples);
          window.peak = Math.max(window.peak, ...samples);
        }, 40);
      }
      return connect.call(this, destination, ...args);
    } as typeof AudioNode.prototype.connect;
  });
});

test('sound starts enabled, accepts activation, and stays muted after manual mute', async ({ page }) => {
  await page.goto('/');
  const sound = page.locator('#sound');
  await expect(page.locator('.offer')).toBeVisible();
  if (await page.locator('#enable').isVisible()) {
    await expect(sound).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: 'Watch with sound' }).click();
  }
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#enable')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.peak)).toBeGreaterThan(0.001);
  await page.keyboard.press('m');
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('ArrowUp');
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await page.waitForTimeout(900);
  await page.evaluate(() => (window.peak = 0));
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.peak)).toBeLessThan(0.0001);
});

test('power, channel entry, guide, history and store links', async ({ page }) => {
  await page.goto('/?off#22');
  await expect(page.locator('#shop')).not.toHaveAttribute('href');
  await page.locator('#standby').click();
  await expect(page.locator('#shop')).toHaveAttribute('href', store);
  await expect(page.locator('#channel-name')).toHaveText('Pet Palace');
  await page.keyboard.type('11');
  await expect(page).toHaveURL(/#11$/);
  await expect(page.locator('#photograph')).toBeVisible();
  await page.keyboard.press('g');
  await expect(page.locator('.listing')).toHaveCount(6);
  await page.locator('#history').click();
  await expect(page.locator('.listing').first()).toHaveAttribute('href', store);
  await page.locator('#now').click();
  await page.locator('.listing').last().click();
  await expect(page).toHaveURL(/#44$/);
  await page.locator('#up').click();
  await expect(page).toHaveURL(/#3$/);
  await page.locator('#power').click();
  await expect(page.locator('#standby')).toBeVisible();
  await expect(page.locator('#shop')).not.toHaveAttribute('href');
});

test('mobile search, empty results, synchronized link, caption and QR', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.keyboard.press('/');
  await expect(page.locator('#query')).toBeFocused();
  await page.locator('#query').fill('missing');
  await page.keyboard.press('Enter');
  await expect(page.locator('#status')).toContainText('No matches');
  await page.locator('#query').fill('desk light');
  await page.locator('#request button').click();
  await expect(page).toHaveURL(/#find=desk%20light&at=\d+$/);
  await expect(page.locator('#product-label')).toContainText('MATCH 1 OF 2');
  await expect(page.locator('#amount')).toHaveText('$19.95');
  await page.goto('/#find=desk%20light&at=' + (Math.floor(Date.now() / 1000) - 32));
  await page.keyboard.press('c');
  await expect(page.locator('#captions')).toBeVisible();
  await expect(page.locator('#code svg')).toBeVisible();
  await expect(page.locator('#code')).toHaveAttribute('href', store);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('a failed catalog lookup clears shop links, and retry recovers', async ({ page }) => {
  await page.route('https://mcp.shop.com/**', (r) => r.fulfill({ status: 429 }), { times: 1 });
  await page.goto('/');
  await expect(page.locator('#retry')).toBeVisible();
  await expect(page.locator('#shop')).not.toHaveAttribute('href');
  await page.locator('#retry').click();
  await expect(page.locator('#shop')).toHaveAttribute('href', store);
});

test.describe('autoplay allowed by the browser', () => {
  test('music plays without clicking the page', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => window.peak > 0.001, undefined, { timeout: 5000 });
    await expect(page.locator('#enable')).toBeHidden();
  });
});

test('late search responses cannot retune an abandoned request', async ({ page }) => {
  const { wait, release } = gate();
  await page.route('https://mcp.shop.com/**', async (route) => {
    if (route.request().postDataJSON().params.name === 'search_catalog') await wait;
    await route.fallback();
  });
  await page.goto('/');
  await page.locator('#query').fill('keyboard');
  await page.keyboard.press('Enter');
  await expect(page.locator('#announcement')).toHaveText('Searching…');
  await page.locator('[data-ch="33"]').click();
  await expect(page.locator('.offer')).toBeVisible();
  release();
  await page.waitForTimeout(300);
  await expect(page.locator('#channel-name')).toHaveText('Gadgets After Dark');
  await expect(page.locator('#product-label')).toContainText('ITEM 33');
});

test('reduced motion and captions leave the programme readable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#find=desk&at=' + (Math.floor(Date.now() / 1000) - 2));
  await page.keyboard.press('c');
  await expect(page.locator('#captions')).toBeVisible();
  await expect(page.locator('.crawl')).toBeHidden();
  await expect(page.locator('.noise')).toBeHidden();
  await page.keyboard.press('f');
  await expect(page.locator('#exit')).toBeVisible();
  await page.locator('#exit').click();
  await expect(page.locator('#exit')).toBeHidden();
});

test('the first speaker click starts suspended audio and the second mutes', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#enable')).toBeVisible();
  await page.locator('#sound').click();
  await expect(page.locator('#enable')).toBeHidden();
  await expect(page.locator('#sound')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => window.peak)).toBeGreaterThan(0.001);
  await page.locator('#sound').click();
  await expect(page.locator('#sound')).toHaveAttribute('aria-pressed', 'false');
});

test('a slow switch keeps live snow until the new picture is ready', async ({ page }) => {
  await page.goto('/#3');
  await expect(page.locator('.offer')).toBeVisible();
  const { wait, release } = gate();
  await page.route('https://mcp.shop.com/**', async (route) => {
    await wait;
    await route.fallback();
  });
  await page.locator('[data-ch="22"]').click();
  await expect(page.locator('.noise')).toBeVisible();
  await expect(page.locator('#channel-osd')).toBeVisible();
  await expect(page.locator('#picture')).toHaveCSS('filter', /crt-switch/);
  await page.waitForTimeout(700);
  await expect(page.locator('.slate')).toBeHidden();
  await expect(page.locator('#status')).toBeEmpty();
  await expect(page.locator('.noise')).toHaveCSS('opacity', '0.75');
  const readSnow = () =>
    page
      .locator('.noise')
      .evaluate((canvas: HTMLCanvasElement) => Array.from(canvas.getContext('2d')?.getImageData(0, 0, 8, 1).data ?? []));
  const first = await readSnow();
  await expect.poll(readSnow).not.toEqual(first);
  await expect(page.locator('#shop')).not.toHaveAttribute('href');
  release();
  await expect(page.locator('#product-label')).toContainText('ITEM 22');
  await expect(page.locator('.noise')).toBeHidden();
  await expect(page.locator('#picture')).toHaveCSS('filter', 'none');
  await expect(page.locator('#channel-osd')).toBeHidden();
  await expect(page.locator('#sound')).toHaveAttribute('aria-pressed', 'true');
});

test.describe('on an iPhone', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    viewport: { width: 393, height: 852 },
    hasTouch: true,
    isMobile: true,
  });

  test('a tap after a scroll plays through the silent switch, and the host speaks', async ({ page }) => {
    await page.addInitScript(() => {
      const record = window as unknown as { spoken: string[]; media: number };
      record.spoken = [];
      record.media = 0;
      Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } });
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
        record.media += 1;
        return play.call(this);
      };
      // A speech engine with Safari on iPhone's rules: nothing speaks until one speak() runs inside
      // a real tap, and a line queued in the same moment as a cancel is dropped.
      let allowed = false;
      let cancelledAt = -1;
      // Safari only counts speech started while it is handling a real tap, not seconds later as Chrome does.
      let inTap = false;
      for (const type of ['touchend', 'click']) {
        window.addEventListener(
          type,
          (event) => {
            inTap = event.isTrusted;
            setTimeout(() => (inTap = false));
          },
          { capture: true },
        );
      }
      const engine = {
        speaking: false,
        pending: false,
        getVoices: () => [],
        addEventListener: () => {},
        cancel() {
          engine.speaking = false;
          cancelledAt = performance.now();
        },
        speak(u: SpeechSynthesisUtterance) {
          allowed ||= inTap;
          if (!allowed || performance.now() - cancelledAt < 20) return;
          record.spoken.push(u.text);
          if (!u.text.trim()) return;
          engine.speaking = true;
          setTimeout(() => u.onstart?.(new Event('start') as SpeechSynthesisEvent), 0);
        },
      };
      Object.defineProperty(window, 'speechSynthesis', { value: engine });
    });
    await page.goto('/');
    await expect(page.locator('.offer')).toBeVisible();
    // A touch that scrolled the page: it fires touchend, but Safari doesn't count it as a tap.
    await page.evaluate(() => document.body.dispatchEvent(new Event('touchend', { bubbles: true })));
    // Then a real tap on a channel key.
    await page.locator('[data-ch="22"]').tap();
    await expect(page.locator('#sound')).toHaveAttribute('aria-pressed', 'true');
    const state = () =>
      page.evaluate(() => {
        const record = window as unknown as { spoken: string[]; media: number };
        const session = (navigator as Navigator & { audioSession: { type: string } }).audioSession;
        return { session: session.type, media: record.media, spoken: record.spoken };
      });
    const tapped = await state();
    expect(tapped.session).toBe('playback');
    expect(tapped.media).toBeGreaterThan(0);
    expect(tapped.spoken[0]).toBe(' ');
    // Lines come every few seconds, and each one clears the queue first, which this engine punishes if the line follows at once.
    await expect.poll(async () => (await state()).spoken.filter((text) => text.trim()).length, { timeout: 20000 }).toBeGreaterThan(1);
  });
});
