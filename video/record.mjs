// Records the Handoff demo with Playwright, then adds TTS narration with ffmpeg.
// Usage: node record.mjs            (ROVO=1 to include the Rovo scene)
// Output: out/handoff-demo.mp4
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const HERE = new URL('.', import.meta.url).pathname;
const OUT = HERE + 'out/';
const SITE = 'https://blambodh.atlassian.net';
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
const LINES = {
  intro:
    "Priya leads the payments team, and she's out for three weeks from Monday. This issue, with its long comment thread, two linked tickets and a Confluence design page, is about to land on someone else's plate. Where do they even start?",
  reassign:
    "Watch what happens when the issue changes hands. As soon as it's assigned, Handoff reads every comment, the status history, the linked issues, and the Confluence pages that mention this issue. Then it asks Forge L L M for a structured brief.",
  comment:
    'Seconds later, the new owner gets an at-mention with where things stand and what is still open. It arrives through their normal Jira notifications. Nobody had to ask.',
  panel:
    "The full brief lives in the Handoff panel, and it's more than a summary of comments. Decisions made, each linked to where it was made. The decision not to retry three D S declines came from Dev, in risk. The load testing tool choice lives in the Confluence decisions log, not in this issue. Then the open questions, who to ask and why, and suggested next steps.",
  rovo: 'The same brief is available in Rovo. Ask the Handoff agent to catch you up on any issue.',
  arch:
    'Under the hood, a Forge trigger on reassignment collects Jira and Confluence context without A I. Forge L L M writes the brief, with a source for every claim. If the model is unavailable, a rule-based brief still appears. Everything runs on Atlassian: no external servers, and no data leaves the platform.',
  outro:
    'Handoffs happen every day: vacations, on-call rotations, shifting priorities. Handoff puts the right knowledge in front of the new owner at exactly that moment. That is Handoff.',
};
const dur = {};
for (const [k, text] of Object.entries(LINES)) {
  execFileSync('say', ['-v', 'Samantha', '-r', '172', '-o', `${OUT}${k}.aiff`, text]);
  dur[k] = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `${OUT}${k}.aiff`]).toString()) * 1000;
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
  storageState: HERE + '.profile/state.json',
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
  await page.getByText('Handoff brief').first().waitFor({ timeout: 30000 });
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
const assigneeField = page.locator('[data-testid="work-item-field.assignee.value-container"]').first();
let assignedInUi = false;
try {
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
  console.log('UI assign failed, using the API:', e.message.split('\n')[0]);
  await page.keyboard.press('Escape');
  await rest('PUT', `/rest/api/3/issue/${ISSUE}/assignee`, { accountId: me.accountId });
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
await openIssue();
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
  mark('rovo');
  s = Date.now();
  await caption('Also in Rovo: “Catch me up on PAY-1”');
  // Rovo UI steps go here once Rovo is enabled on the site.
  await hold('rovo', s);
}

// Scene 6: architecture
await page.setContent(fs.readFileSync(HERE + 'slide.html', 'utf8'), { waitUntil: 'load' });
await sleep(500);
mark('arch');
s = Date.now();
await hold('arch', s);

// Scene 7: outro
await openIssue();
await smoothScrollTo(page.getByText('Handoff brief').first());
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

// --- Assemble: trim to first scene, lay narration at scene marks ---
const start = marks[0].at / 1000 - 0.3;
const audioKeys = marks.map((m) => m.k);
const inputs = ['-y', '-ss', String(start), '-i', videoPath];
audioKeys.forEach((k) => inputs.push('-i', `${OUT}${k}.aiff`));
const delays = marks.map((m, i) => `[${i + 1}:a]adelay=${Math.max(0, Math.round(m.at - start * 1000 + 300))}:all=1[a${i}]`);
const filter = `${delays.join(';')};${marks.map((_, i) => `[a${i}]`).join('')}amix=inputs=${marks.length}:normalize=0[aout]`;
execFileSync('ffmpeg', [
  ...inputs,
  '-filter_complex', filter,
  '-map', '0:v', '-map', '[aout]',
  '-t', String(end / 1000 - start),
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '160k',
  `${OUT}handoff-demo.mp4`,
], { stdio: 'inherit' });
console.log('Done:', `${OUT}handoff-demo.mp4`);
