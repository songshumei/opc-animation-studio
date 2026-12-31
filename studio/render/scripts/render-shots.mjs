// Render a list of single shots: node scripts/render-shots.mjs <jobs.json>
// jobs.json: [{id, out, spec}]. Bundles once, renders each shot as its own muted H.264 clip.
import {bundle} from '@remotion/bundler';
import {openBrowser, renderMedia, renderStill, selectComposition} from '@remotion/renderer';
import fs from 'node:fs';
import path from 'node:path';

const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const stills = process.argv.includes('--stills');
if (!jobs.length) process.exit(0);
// no webpack cache: it grows to ~300 MB in node_modules/.cache and saves only ~10 s per render
const serveUrl = await bundle({entryPoint: path.resolve('src/index.ts'), enableCaching: false});
// each bundle is ~120 MB in /tmp and Remotion never removes it: delete ours on exit (2026-12-07: they filled the disk)
process.on('exit', () => fs.rmSync(serveUrl, {recursive: true, force: true}));
// GPU (angle: Metal on a Mac) or CPU (swangle) drawing, and how many frames at once: set by the studio from the
// machine's cores and RAM (pipeline/paths.py render_plan; STUDIO_RENDER_SPEED / STUDIO_RENDER_GPU in local.env)
const chromiumOptions = {gl: process.env.REMOTION_GL || 'swangle'};
const concurrency = Math.max(1, Number(process.env.RENDER_CONCURRENCY) || 2);
// several shots at once (RENDER_PARALLEL), each with `concurrency` frames at once: one browser, a tab per frame
const extra = Number(process.env.RENDER_EXTRA) || 0;   // so many of them get one frame more (7 = 3 + 2 + 2)
const parallel = Math.max(1, Math.min(jobs.length, Number(process.env.RENDER_PARALLEL) || 1));
if (!stills && process.env.RENDER_PLAN) console.log(`渲染：${process.env.RENDER_PLAN}`);
const browser = await openBrowser('chrome', {chromiumOptions});
let next = 0, done = 0;
async function one(j, concurrency) {
  const t0 = Date.now();
  const inputProps = {spec: j.spec};
  const composition = await selectComposition({serveUrl, id: 'shot', inputProps, puppeteerInstance: browser, chromiumOptions});
  fs.mkdirSync(path.dirname(j.out), {recursive: true});
  if (stills) {
    await renderStill({composition, serveUrl, inputProps, output: j.out, frame: Math.floor(j.spec.dur * (j.at ?? 0.6)), scale: j.scale ?? 0.5, puppeteerInstance: browser, chromiumOptions,
      onBrowserLog: ({text}) => { if (text.startsWith('PROBE ')) j._probe = text.slice(6); }});   // what the acting check asks for (pipeline/act_sheet.py)
    if (j._probe) fs.writeFileSync(`${j.out}.json`, j._probe);
  } else {
    await renderMedia({composition, serveUrl, inputProps, codec: 'h264', crf: 18, muted: true, outputLocation: j.out, concurrency, frameRange: j.frames ?? null, scale: j.scale ?? 1, puppeteerInstance: browser, chromiumOptions,
      onProgress: ({renderedFrames}) => {
        // machine-readable progress for the studio server (one line at most every 2 s)
        const now = Date.now();
        if (now - (j._last ?? 0) > 2000) { j._last = now; console.log(`PROGRESS ${j.id} ${renderedFrames} ${j.frames ? j.frames[1] - j.frames[0] + 1 : composition.durationInFrames}`); }
      }});
  }
  done += 1;
  console.log(`  [${done}/${jobs.length}] ${j.id} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
await Promise.all(Array.from({length: parallel}, async (_, i) => {
  while (next < jobs.length) await one(jobs[next++], concurrency + (i < extra ? 1 : 0));
}));
await browser.close({silent: true});
