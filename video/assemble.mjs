// Re-assembles the final video from the raw recording, cutting page-reload gaps.
// Usage: node assemble.mjs <raw.webm> '<marks json>' <endMs>
import { execFileSync } from 'node:child_process';

const OUT = new URL('./out/', import.meta.url).pathname;
const [raw, marksJson, endArg] = process.argv.slice(2);
const allMarks = JSON.parse(marksJson);
const marks = allMarks;
const voiced = allMarks.filter((m) => !m.k.startsWith('cut:'));
const end = Number(endArg) / 1000;
const at = Object.fromEntries(voiced.map((m) => [m.k, m.at / 1000]));
const dur = (k) => parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `${OUT}${k}.wav`]).toString());

// Keep-segments: drop every [cut:start, cut:end] span (page reloads, waiting for AI).
const segs = [];
let cur = marks.find((m) => !m.k.startsWith('cut:')).at / 1000 - 0.3;
for (let i = 0; i < marks.length; i++) {
  if (marks[i].k !== 'cut:start') continue;
  const endMark = marks.slice(i + 1).find((m) => m.k === 'cut:end');
  if (!endMark) continue;
  const gapStart = marks[i].at / 1000 + 0.2;
  const gapEnd = endMark.at / 1000 - 0.2;
  if (gapEnd > gapStart && gapStart > cur) {
    segs.push([cur, gapStart]);
    cur = gapEnd;
  }
}
segs.push([cur, end]);

const mapT = (t) => {
  let acc = 0;
  for (const [a, b] of segs) {
    if (t >= a && t <= b) return acc + (t - a);
    acc += b - a;
  }
  return acc;
};

const args = ['-y', '-i', raw];
voiced.forEach((m) => args.push('-i', `${OUT}${m.k}.wav`));
const vparts = segs.map(([a, b], i) => `[0:v]trim=start=${a}:end=${b},setpts=PTS-STARTPTS[v${i}]`);
const vcat = `${segs.map((_, i) => `[v${i}]`).join('')}concat=n=${segs.length}:v=1:a=0[vout]`;
const aparts = voiced.map((m, i) => `[${i + 1}:a]adelay=${Math.round((mapT(at[m.k]) + 0.3) * 1000)}:all=1[a${i}]`);
const amix = `${voiced.map((_, i) => `[a${i}]`).join('')}amix=inputs=${voiced.length}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[aout]`;
const total = segs.reduce((s, [a, b]) => s + (b - a), 0);

execFileSync('ffmpeg', [
  ...args,
  '-filter_complex', [...vparts, vcat, ...aparts, amix].join(';'),
  '-map', '[vout]', '-map', '[aout]', '-t', String(total),
  '-r', '30', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart',
  `${OUT}handoff-demo.mp4`,
], { stdio: ['ignore', 'ignore', 'inherit'] });
console.log(`segments: ${JSON.stringify(segs.map(([a, b]) => [+a.toFixed(2), +b.toFixed(2)]))} total: ${total.toFixed(1)}s`);
