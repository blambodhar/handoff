import { chromium } from 'playwright';
const OUT = process.argv[2];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ storageState: new URL('./.profile/state.json', import.meta.url).pathname, viewport: { width: 1920, height: 1080 } });
const page = await ctx.newPage();
await page.goto('https://blambodh.atlassian.net/browse/PAY-1', { waitUntil: 'domcontentloaded' });
await page.getByText('Handoff brief').first().waitFor({ timeout: 30000 });
await page.waitForTimeout(3000);
console.log(await page.locator('[data-testid*="assignee" i]').evaluateAll((e) => e.map((x) => x.getAttribute('data-testid') + ' | ' + (x.textContent || '').trim().slice(0, 40))));
const field = page.locator('[data-testid="work-item-field.assignee.value-container"]').first();
if (await field.count()) { await field.click(); await page.waitForTimeout(2000); await page.screenshot({ path: `${OUT}/assignee-open.png` }); console.log('opened'); console.log(await page.locator('[role=option], [role=listbox] *, input').evaluateAll((e)=>e.slice(0,15).map((x)=>x.tagName+' '+(x.getAttribute('role')||'')+' '+(x.getAttribute('aria-label')||x.getAttribute('placeholder')||'')+' | '+(x.textContent||'').trim().slice(0,40)))); }
await browser.close();
