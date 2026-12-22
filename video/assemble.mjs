// Re-assembles the final video from the raw recording, cutting page-reload gaps.
// Usage: node assemble.mjs <raw.webm> '<marks json>' <endMs>
import { execFileSync } from 'node:child_process';

const OUT = new URL('./out/', import.meta.url).pathname;
const [raw, marksJson, endArg] = process.argv.slice(2);
const marks = JSON.parse(marksJson);
const end = Number(endArg) / 1000;
const at = Object.fromEntries(marks.map((m) => [m.k, m.at / 1000]));
const dur = (k) => parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `${OUT}${k}.wav`]).toString());

// Keep-segments: cut the reload after "reassign" and after "arch".
const segs = [];
let cur = at.intro - 0.3;
for (const [k, next] of [['reassign', 'comment'], ['arch', 'outro']]) {
  if (at[k] === undefined || at[next] === undefined) continue;
  const gapStart = at[k] + dur(k) + 0.8;
  const gapEnd = at[next] - 0.25;
  if (gapEnd > gapStart) {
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
marks.forEach((m) => args.push('-i', `${OUT}${m.k}.wav`));
const vparts = segs.map(([a, b], i) => `[0:v]trim=start=${a}:end=${b},setpts=PTS-STARTPTS[v${i}]`);
const vcat = `${segs.map((_, i) => `[v${i}]`).join('')}concat=n=${segs.length}:v=1:a=0[vout]`;
const aparts = marks.map((m, i) => `[${i + 1}:a]adelay=${Math.round((mapT(at[m.k]) + 0.3) * 1000)}:all=1[a${i}]`);
const amix = `${marks.map((_, i) => `[a${i}]`).join('')}amix=inputs=${marks.length}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[aout]`;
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
