// A real video, start to finish: the server's own browser draws a wish one frame at a time, ffmpeg turns the
// frames into an MP4, and the file is read back with ffprobe to check what is really in it. It needs the
// built web app (npm run build), ffmpeg with H.264, ffprobe and Chromium. Where any of them is missing the
// test is skipped with the reason, never passed: a video that was not made proves nothing.

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { promisify } from 'node:util';
import { buildTimeline } from '../../shared/video.ts';
import { helloDoc, startTestApp, type TestApp } from './helpers.ts';

const run = promisify(execFile);
const root = join(import.meta.dirname, '..', '..');
const built = existsSync(join(root, 'dist', 'index.html'));

let t: TestApp | null = null;
let why: string | null = null;

before(async () => {
  if (!built) {
    why = 'the web app is not built (run npm run build)';
    return;
  }
  t = await startTestApp({ RENDER_ENABLED: 'true' });
  const c = await t.client();
  const cap = c.session.capabilities.videoRender;
  if (!cap.available) {
    why = `this machine cannot make videos: ${cap.reason}`;
    await t.close();
    t = null;
  }
});
after(async () => {
  await t?.close();
});

describe('making a video', () => {
  test('draws every frame, encodes H.264 and delivers a file of the right size and length', async (ctx) => {
    if (!t) return ctx.skip(why ?? 'not available');
    const c = await t.client();
    const doc = helloDoc('For Maya');
    const project = await c.createProject(doc);

    const started = await c.post(`/api/projects/${project.id}/render`, { quality: 'standard' });
    assert.equal(started.status, 200, started.text);
    let job = started.json;
    assert.ok(['queued', 'running'].includes(job.status));

    const deadline = Date.now() + 150_000;
    while ((job.status === 'queued' || job.status === 'running') && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 500));
      job = (await c.get(`/api/render/${job.id}`)).json;
    }
    assert.equal(job.status, 'done', `the video did not finish: ${job.status} ${job.error ?? ''}`);
    assert.ok(job.downloadUrl);

    const file = await c.get(job.downloadUrl);
    assert.equal(file.status, 200);
    assert.equal(file.headers.get('content-type'), 'video/mp4');
    assert.equal(file.buffer.length, job.bytes);
    // an MP4 starts with a box that names its type
    assert.equal(file.buffer.subarray(4, 8).toString('latin1'), 'ftyp');

    const path = join(t.dir, 'made.mp4');
    writeFileSync(path, file.buffer);
    const probe = await run(t.cfg.render.ffprobe, ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,pix_fmt,width,height,r_frame_rate,nb_read_frames', '-show_entries', 'format=duration', '-of', 'json', path]);
    const info = JSON.parse(probe.stdout) as { streams: { codec_name: string; pix_fmt: string; width: number; height: number; r_frame_rate: string; nb_read_frames: string }[]; format: { duration: string } };
    const v = info.streams[0]!;
    assert.equal(v.codec_name, 'h264');
    assert.equal(v.pix_fmt, 'yuv420p');
    assert.equal(v.r_frame_rate, '30/1');
    assert.equal(v.width, job.width);
    assert.equal(v.height, job.height);
    // the picture keeps the page's shape (an even size, as H.264 needs)
    assert.ok(Math.abs(v.width / v.height - doc.width / doc.height) < 0.01);
    assert.equal(v.width % 2, 0);
    assert.equal(v.height % 2, 0);

    const expectedMs = buildTimeline(doc).total;
    assert.equal(job.durationMs, expectedMs);
    assert.ok(Math.abs(Number(info.format.duration) * 1000 - expectedMs) < 100, `length ${info.format.duration}s, expected ${expectedMs} ms`);
    assert.equal(Number(v.nb_read_frames), Math.round((expectedMs / 1000) * 30));
  });

  test('draws what the wish says: the last frame is not blank paper', async (ctx) => {
    if (!t) return ctx.skip(why ?? 'not available');
    const c = await t.client();
    const project = await c.createProject(helloDoc('For Maya'));
    const started = await c.post(`/api/projects/${project.id}/render`, { quality: 'standard' });
    let job = started.json;
    const deadline = Date.now() + 150_000;
    while ((job.status === 'queued' || job.status === 'running') && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 500));
      job = (await c.get(`/api/render/${job.id}`)).json;
    }
    assert.equal(job.status, 'done', `the video did not finish: ${job.status} ${job.error ?? ''}`);
    const file = await c.get(job.downloadUrl);
    const path = join(t.dir, 'last.mp4');
    writeFileSync(path, file.buffer);
    // one frame from near the end, as raw grey pixels; a page with a line of dark text on paper has both light and dark in it
    const { stdout } = await run(t.cfg.render.ffmpeg, ['-v', 'error', '-sseof', '-0.3', '-i', path, '-frames:v', '1', '-vf', 'scale=108:-2,format=gray', '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 10_000_000 });
    const px = stdout as unknown as Buffer;
    assert.ok(px.length > 1000);
    let min = 255;
    let max = 0;
    for (const b of px) {
      if (b < min) min = b;
      if (b > max) max = b;
    }
    assert.ok(max - min > 60, `the last frame looks blank (darkest ${min}, lightest ${max})`);
  });
});
