// Captures the 1200 × 630 link preview into public/og.jpg.
// Run with "npm run preview:image" alongside the local development server (npm start).
import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  const url = new URL('http://127.0.0.1:5173/tools/og.html');
  url.search = process.argv[2] || '';
  await page.goto(url.href);
  await page.locator('html[data-ready=true]').waitFor({ timeout: 18000 });
  await page.waitForTimeout(400);
  const image = await page.screenshot({ type: 'jpeg', quality: 95 });
  await writeFile(new URL('../public/og.jpg', import.meta.url), image);
} finally {
  await browser.close();
}
