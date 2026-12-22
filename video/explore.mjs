import { chromium } from 'playwright';
const OUT = process.argv[2];
const browser = await chromium.launch({ channel: 'chrome', headless: true, ignoreDefaultArgs: ['--enable-automation'] });
const ctx = await browser.newContext({ storageState: new URL('./.profile/state.json', import.meta.url).pathname, viewport: { width: 1920, height: 1080 } });
const page = await ctx.newPage();
await page.goto('https://blambodh.atlassian.net/browse/PAY-1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);
await page.screenshot({ path: `${OUT}/pay1.png` });
const buttons = await page.locator('header button, header a, nav button').evaluateAll((els) =>
  els.map((e) => (e.getAttribute('aria-label') || e.textContent || '').trim()).filter(Boolean));
console.log('TOP BUTTONS:', JSON.stringify([...new Set(buttons)]));
console.log('Assign to me:', await page.getByText('Assign to me').count(), '| Handoff brief:', await page.getByText('Handoff brief').count());
console.log('frames:', page.frames().map((f) => f.url().slice(0, 90)).join('\n'));
await browser.close();
