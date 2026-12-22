import { chromium } from 'playwright';
const OUT = process.argv[2];
const browser = await chromium.launch({ channel: 'chrome', headless: true, ignoreDefaultArgs: ['--enable-automation'] });
const ctx = await browser.newContext({ storageState: new URL('./.profile/state.json', import.meta.url).pathname, viewport: { width: 1920, height: 1080 } });
const page = await ctx.newPage();
for (const [name, url] of [['rovo', '/rovo'], ['chat', '/chat'], ['agents', '/rovo/agents']]) {
  await page.goto('https://blambodh.atlassian.net' + url, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(8000);
  console.log(name, '->', page.url().slice(0, 100), '| title:', await page.title());
  await page.screenshot({ path: `${OUT}/${name}.png` });
}
await browser.close();
