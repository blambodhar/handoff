// One-time login: opens Chrome with a separate profile; you log in by hand.
// The session is saved in video/.profile (git-ignored) for record.mjs.
import { chromium } from 'playwright';

const SITE = 'https://blambodh.atlassian.net';
const ctx = await chromium.launchPersistentContext(new URL('./.profile', import.meta.url).pathname, {
  channel: 'chrome',
  headless: false,
  viewport: null,
  ignoreDefaultArgs: ['--enable-automation'],
});
const page = ctx.pages()[0] || (await ctx.newPage());
await page.goto(`${SITE}/browse/PAY-1`);
console.log('Log in in the Chrome window. Waiting up to 10 minutes...');
const deadline = Date.now() + 600_000;
while (!(await ctx.cookies()).some((c) => c.name === 'cloud.session.token')) {
  if (Date.now() > deadline) throw new Error('Timed out waiting for login');
  await new Promise((r) => setTimeout(r, 2000));
}
await page.waitForURL((u) => u.hostname === 'blambodh.atlassian.net', { timeout: 120_000 });
await page.waitForTimeout(5000);
const STATE = new URL('./.profile/state.json', import.meta.url).pathname;
await ctx.storageState({ path: STATE });
(await import('node:fs')).chmodSync(STATE, 0o600);
console.log('Logged in. Session saved.');
await ctx.close();
