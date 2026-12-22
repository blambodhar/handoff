// Records the Handoff demo with Playwright, then adds TTS narration with ffmpeg.
// Usage: node record.mjs            (ROVO=1 to include the Rovo scene)
// Output: out/handoff-demo.mp4
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const HERE = new URL('.', import.meta.url).pathname;
const OUT = HERE + 'out/';
const SITE = process.env.SITE_URL || 'https://blambodh.atlassian.net';
const ISSUE = 'PAY-1';
const ROVO = process.env.ROVO === '1';
fs.mkdirSync(OUT, { recursive: true });

// --- REST helpers (token from ../.env, never printed) ---
const env = Object.fromEntries(
  fs.readFileSync(HERE + '../.env', 'utf8').split('\n').filter(Boolean).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])
);
const auth = 'Basic ' + Buffer.from(`${env.EMAIL}:${env.TOKEN}`).toString('base64');
async function rest(method, path, body) {
  const res = await fetch(SITE + path, {
    method,
    headers: { Authorization: auth, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok && res.status !== 404) throw new Error(`${method} ${path} -> ${res.status}`);
  return res.status === 204 ? null : res.json().catch(() => null);
}
const appComments = async () =>
  ((await rest('GET', `/rest/api/2/issue/${ISSUE}/comment?maxResults=100`)).comments || []).filter((c) => c.author?.accountType === 'app');

// --- Narration ---
const LINES = JSON.parse(fs.readFileSync(HERE + 'narration.json', 'utf8'));
const dur = {};
for (const [k, text] of Object.entries(LINES)) {
  // Kokoro WAVs come from tts.py; fall back to macOS say if missing.
  if (!fs.existsSync(`${OUT}${k}.wav`)) execFileSync('say', ['-v', 'Samantha', '-o', `${OUT}${k}.wav`, '--data-format=LEI16@24000', text]);
  dur[k] = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `${OUT}${k}.wav`]).toString()) * 1000;
}
console.log('narration ms:', JSON.stringify(Object.fromEntries(Object.entries(dur).map(([k, v]) => [k, Math.round(v)]))));

// --- Reset demo state ---
const before = (await appComments()).length;
await rest('PUT', `/rest/api/3/issue/${ISSUE}/assignee`, { accountId: null });
const me = await rest('GET', '/rest/api/3/myself');
await new Promise((r) => setTimeout(r, 3000));

// --- Browser ---
const browser = await chromium.launch({ channel: 'chrome', headless: true, ignoreDefaultArgs: ['--enable-automation'] });
const ctx = await browser.newContext({
  storageState: HERE + (process.env.STATE || '.profile/state.json'),
  viewport: { width: 1920, height: 1080 },
  recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } },
});
await ctx.addInitScript(() => {
  const hide = () => {
    for (const el of document.querySelectorAll('button, div, span')) {
      if (el.childElementCount < 4 && /^\s*Quickstart\s*$/.test(el.textContent || '')) {
        let n = el;
        while (n && n !== document.body && getComputedStyle(n).position !== 'fixed') n = n.parentElement;
        if (n && n !== document.body) n.style.setProperty('display', 'none', 'important');
      }
    }
  };
  setInterval(hide, 300);
});
const t0 = Date.now();
const page = await ctx.newPage();
const marks = [];
const mark = (k) => marks.push({ k, at: Date.now() - t0 });
const sleep = (ms) => page.waitForTimeout(ms);

async function tidy() {
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('body *')) {
      if (el.childElementCount < 4 && /^\s*Quickstart\s*$/.test(el.textContent || '')) {
        let n = el;
        while (n && n !== document.body && getComputedStyle(n).position !== 'fixed') n = n.parentElement;
        if (n && n !== document.body) n.style.display = 'none';
      }
    }
  });
}
async function caption(text) {
  await page.evaluate((t) => {
    let el = document.getElementById('__cap');
    if (!el) {
      el = document.createElement('div');
      el.id = '__cap';
      el.style.cssText =
        'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;background:rgba(9,30,66,.92);color:#fff;font:600 26px/1.3 -apple-system,sans-serif;padding:14px 26px;border-radius:12px;max-width:1500px;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.3);transition:opacity .3s';
      document.body.appendChild(el);
    }
    el.textContent = t;
    el.style.opacity = t ? '1' : '0';
  }, text);
}
async function smoothScrollTo(locator, block = 'start') {
  await locator.first().evaluate((el, b) => el.scrollIntoView({ behavior: 'smooth', block: b }), block);
  await sleep(1200);
}
async function wheel(total, steps = 20, x = 860, y = 600) {
  await page.mouse.move(x, y);
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, total / steps);
    await sleep(110);
  }
}
async function hold(k, started) {
  const left = dur[k] + 600 - (Date.now() - started);
  if (left > 0) await sleep(left);
}
async function openIssue() {
  await page.goto(`${SITE}/browse/${ISSUE}`, { waitUntil: 'domcontentloaded' });
  try {
    await page.getByText('Handoff brief').first().waitFor({ timeout: 15000 });
  } catch {
    await page.locator('[data-testid="issue-view-foundation.quick-add.quick-add-items-compact.apps-button-dropdown--trigger"]').click();
    await sleep(1200);
    await page.getByRole('menuitem', { name: /Handoff brief/ }).first().click();
    await page.getByText('Handoff brief').first().waitFor({ timeout: 20000 });
  }
  await sleep(2500);
  await page.evaluate(() => document.querySelectorAll('*').forEach((el) => { if (el.scrollTop > 0) el.scrollTop = 0; }));
  await tidy();
}

// Scene 1: the problem
await openIssue();
mark('intro');
let s = Date.now();
await caption('Priya is out for 3 weeks. Her issue is changing hands.');
await sleep(2500);
await smoothScrollTo(page.getByText('Activity').first());
await wheel(1400, 30);
await hold('intro', s);

// Scene 2: reassignment
await wheel(-4000, 10);
await sleep(600);
mark('reassign');
s = Date.now();
await caption('The issue is assigned to its new owner');
const assigneeField = page.locator('[data-testid="work-item-field.assignee.value-container"], [data-testid="issue.issue-view-layout.issue-view-assignee-field.assignee"]').first();
const inlineAssign = page.getByRole('button', { name: 'Assign to me' }).or(page.getByText('Assign to me', { exact: true })).first();
let assignedInUi = false;
try {
  if (await inlineAssign.isVisible().catch(() => false)) {
    await inlineAssign.hover();
    await sleep(900);
    await inlineAssign.click();
    assignedInUi = true;
    throw 'done';
  }
  await assigneeField.hover();
  await sleep(700);
  await assigneeField.click();
  const opt = page.getByRole('option', { name: /Assign to me/ }).first();
  await opt.waitFor({ timeout: 8000 });
  await sleep(1200);
  await opt.hover();
  await sleep(600);
  await opt.click();
  assignedInUi = true;
} catch (e) {
  if (e === 'done') { /* assigned through the inline link */ } else {
  console.log('UI assign failed, using the API:', String(e.message || e).split('\n')[0]);
  await page.keyboard.press('Escape');
  await rest('PUT', `/rest/api/3/issue/${ISSUE}/assignee`, { accountId: me.accountId });
  }
}
console.log('assigned in UI:', assignedInUi);
await sleep(1500);
await caption('Handoff reads comments, history, linked issues and Confluence…');
let posted = false;
for (let i = 0; i < 45 && !posted; i++) {
  posted = (await appComments()).length > before;
  if (!posted) await sleep(1000);
}
console.log('handoff comment posted:', posted);
await hold('reassign', s);

// Scene 3: the @mention comment
mark('cut:start');
await openIssue();
mark('cut:end');
mark('comment');
s = Date.now();
await caption('The new owner is @mentioned with where things stand');
const note = page.getByText('you just picked up this issue').first();
if (await note.count()) await smoothScrollTo(note, 'center');
await hold('comment', s);

// Scene 4: the panel
mark('panel');
s = Date.now();
await caption('Decided vs. still open, who to ask, and a source for every point');
await smoothScrollTo(page.getByText('Handoff brief').first());
await sleep(3500);
await smoothScrollTo(page.getByText('Decisions made').first());
await sleep(5000);
await wheel(500, 15);
await sleep(4000);
await smoothScrollTo(page.getByText('Open questions').first());
await sleep(3500);
await smoothScrollTo(page.getByText('Who to ask').first());
await sleep(3000);
await wheel(500, 15);
await hold('panel', s);

// Scene 5 (optional): Rovo
if (ROVO) {
  mark('cut:start');
  await openIssue();
  mark('cut:end');
  mark('rovo');
  s = Date.now();
  await caption('Also in Rovo: “Catch me up on PAY-1”');
  await page.getByRole('button', { name: /Ask Rovo/ }).first().click();
  await sleep(3000);
  const newChat = page.getByRole('button', { name: 'New chat' }).first();
  if (await newChat.isEnabled().catch(() => false)) { await newChat.click().catch(() => {}); await sleep(1500); }
  const changeAgent = page.getByRole('button', { name: /Change agent/ }).first();
  if (!(await changeAgent.getAttribute('aria-label') || '').includes('Handoff')) {
    await changeAgent.click();
    await sleep(1200);
    await page.getByPlaceholder('Search agents').fill('Handoff');
    await sleep(2000);
    await page.getByText('Handoff', { exact: true }).last().click();
    await sleep(2500);
  }
  const input = page.locator('[contenteditable="true"]').last();
  await input.click();
  await page.keyboard.type('Catch me up on PAY-1', { delay: 55 });
  await sleep(600);
  await page.keyboard.press('Enter');
  await hold('rovo', s);
  await sleep(2500); // show "Invoking tool: Get handoff brief"
  mark('cut:start');
  const answered = await page.getByText(/Where it stands/).last().waitFor({ timeout: 150000 }).then(() => true, () => false);
  console.log('Rovo answer detected:', answered);
  await sleep(1500);
  mark('cut:end');
  mark('rovo2');
  s = Date.now();
  await caption('The Handoff agent answers with the same sourced brief');
  await sleep(3000);
  await wheel(500, 30, 1700, 650);
  await sleep(2500);
  await wheel(500, 30, 1700, 650);
  await sleep(2500);
  await hold('rovo2', s);
}

// Scene 6: architecture
await page.setContent(fs.readFileSync(HERE + 'slide.html', 'utf8'), { waitUntil: 'load' });
await sleep(500);
mark('arch');
s = Date.now();
await hold('arch', s);

// Scene 7: outro
mark('cut:start');
await openIssue();
await smoothScrollTo(page.getByText('Handoff brief').first());
mark('cut:end');
mark('outro');
s = Date.now();
await caption('Handoff — the right context at the moment work changes hands');
await hold('outro', s);
await sleep(800);
const end = Date.now() - t0;

const videoPath = await page.video().path();
await ctx.close();
await browser.close();
console.log('marks:', JSON.stringify(marks), 'end:', end);

// --- Assemble (cuts reload gaps, lays narration) ---
execFileSync('node', [HERE + 'assemble.mjs', videoPath, JSON.stringify(marks), String(end)], { stdio: 'inherit' });
console.log('Done:', `${OUT}handoff-demo.mp4`);
