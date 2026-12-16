// Server-side MP4 rendering: what the host can do, and the queue of videos being made.
//
// A video needs two things that are not part of every host: ffmpeg with an H.264 encoder, and a
// headless Chromium that Playwright can drive. The service checks for both at start-up and reports
// exactly what is missing, so the interface never offers a video it cannot deliver.
//
// Jobs run one at a time (a browser and an encoder are heavy), first come first served. A job
// holds a snapshot of the wish taken when it was asked for, so editing the wish while the video is
// being made cannot change that video. Every finished file is inspected with ffprobe (when it is
// installed) before it is offered; a file that is not what was asked for is discarded.

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildTimeline, MAX_VIDEO_MS, VIDEO_FPS, VIDEO_QUALITIES, videoSize, videoTooLong, type RenderJobView, type RenderStatus, type VideoQuality } from '../../shared/video.ts';
import type { Config } from '../config.ts';
import type { Db } from '../db.ts';
import { E, type Logger } from '../http.ts';
import { newId, randomToken, safeEqual } from '../security.ts';
import type { PublishedWish } from '../snapshot.ts';
import { RenderFailure, renderVideo } from './worker.ts';

export interface RenderCapability {
  available: boolean;
  /** why it is unavailable, in words an administrator can act on */
  reason: string | null;
  ffmpeg: boolean;
  h264: boolean;
  browser: boolean;
  /** true when ffprobe is present, so every finished file is inspected before it is offered */
  ffprobe: boolean;
}

export interface EnqueueInput {
  ownerId: string;
  projectId: string;
  quality: VideoQuality;
  wish: PublishedWish;
}

/** What the render page is allowed to read while its job runs. */
export interface RenderFeed {
  wish: PublishedWish;
  width: number;
  height: number;
  fps: number;
}

export interface RenderService {
  capability(): RenderCapability;
  /** resolves once start-up detection has finished */
  ready: Promise<void>;
  /** tells the service where its browser can reach this server; waiting jobs start from here */
  attach(origin: string): void;
  /** throws HttpError (503, 409) with a message that says what to do */
  enqueue(input: EnqueueInput): RenderJobView;
  get(id: string, ownerId: string): RenderJobView | null;
  list(projectId: string, ownerId: string): RenderJobView[];
  /** stops a job that is waiting or running and removes it, or removes a finished one */
  remove(id: string, ownerId: string): boolean;
  /** stops and removes every video a person has (account erasure) */
  removeAllFor(ownerId: string): void;
  /** the finished file of a job, for its owner */
  fileFor(id: string, ownerId: string): { path: string; name: string } | null;
  /** the wish for the render page; null for a wrong key or a job that is not running */
  feed(id: string, token: string): RenderFeed | null;
  /** says whether a picture may be served to the render page of this job */
  feedAllowsMedia(id: string, token: string, mediaId: string): { ownerId: string } | null;
  /** removes videos past their retention and files that have no job */
  sweep(): void;
  /** stops the running job and releases everything */
  shutdown(): Promise<void>;
}

interface JobRow {
  id: string;
  project_id: string;
  owner_id: string;
  status: RenderStatus;
  progress: number;
  width: number;
  height: number;
  fps: number;
  file: string | null;
  bytes: number | null;
  duration_ms: number | null;
  error: string | null;
  created_at: number;
  finished_at: number | null;
}

interface LiveJob {
  id: string;
  ownerId: string;
  projectId: string;
  token: string;
  wish: PublishedWish;
  width: number;
  height: number;
  fps: number;
  crf: number;
  totalMs: number;
  state: 'queued' | 'running';
  progress: number;
  controller: AbortController;
}

const MAX_QUEUE = 12;
const KEEP_PER_OWNER = 5;
const HOUR = 3_600_000;

function run(cmd: string, args: string[]): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { timeout: 15_000, maxBuffer: 4_000_000 }, (err, stdout, stderr) => {
        resolve({ ok: !err, out: `${stdout}${stderr}` });
      });
    } catch {
      resolve({ ok: false, out: '' });
    }
  });
}

async function detect(cfg: Config): Promise<RenderCapability> {
  const none = (reason: string, extra: Partial<RenderCapability> = {}): RenderCapability => ({ available: false, reason, ffmpeg: false, h264: false, browser: false, ffprobe: false, ...extra });
  if (!cfg.render.enabled) return none('Video export is switched off on this server (RENDER_ENABLED is false).');

  const ver = await run(cfg.render.ffmpeg, ['-version']);
  if (!ver.ok) return none(`ffmpeg was not found (looked for "${cfg.render.ffmpeg}"). Install ffmpeg or set FFMPEG_PATH.`);
  const enc = await run(cfg.render.ffmpeg, ['-hide_banner', '-encoders']);
  const h264 = /\blibx264\b/.test(enc.out);
  const probe = await run(cfg.render.ffprobe, ['-version']);

  let browser = false;
  try {
    const { chromium } = await import('playwright');
    browser = existsSync(cfg.render.chromiumPath ?? chromium.executablePath());
  } catch {
    browser = false;
  }

  if (!h264) return none('This ffmpeg has no H.264 encoder (libx264), so it cannot make MP4 videos.', { ffmpeg: true, browser, ffprobe: probe.ok });
  if (!browser) return none('No Chromium browser for Playwright was found. Run "npx playwright install chromium" or set CHROMIUM_PATH.', { ffmpeg: true, h264, ffprobe: probe.ok });
  return { available: true, reason: null, ffmpeg: true, h264, browser, ffprobe: probe.ok };
}

const slug = (s: string): string =>
  s
    .normalize('NFKD')
    .replace(/[^\w ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 50)
    .toLowerCase();

export function createRenderService(deps: { cfg: Config; db: Db; log: Logger }): RenderService {
  const { cfg, db, log } = deps;
  const live = new Map<string, LiveJob>();
  const queue: string[] = [];
  let running: { id: string; done: Promise<void> } | null = null;
  let origin: string | null = null;
  let closing = false;
  let capability: RenderCapability = { available: false, reason: 'Checking what this server can do.', ffmpeg: false, h264: false, browser: false, ffprobe: false };

  const fileOf = (id: string): string => join(cfg.rendersDir, `${id}.mp4`);
  const retentionMs = cfg.render.retentionHours * HOUR;

  // anything that was still waiting or running when the last server stopped can never finish
  db.run("UPDATE render_jobs SET status = 'failed', error = ?, finished_at = ? WHERE status IN ('queued', 'running')", 'The server was restarted before this video was finished. Make it again.', Date.now());

  const view = (r: JobRow): RenderJobView => {
    const job = live.get(r.id);
    const fileThere = r.status === 'done' && r.file !== null && existsSync(join(cfg.rendersDir, r.file));
    const queuedAt = queue.indexOf(r.id);
    return {
      id: r.id,
      projectId: r.project_id,
      status: r.status === 'done' && !fileThere ? 'failed' : r.status,
      progress: r.status === 'done' ? 1 : job ? job.progress : r.progress,
      width: r.width,
      height: r.height,
      fps: r.fps,
      position: r.status === 'queued' && queuedAt >= 0 ? queuedAt + (running ? 1 : 0) : null,
      bytes: r.bytes,
      durationMs: r.duration_ms,
      error: r.status === 'done' && !fileThere ? 'This video was removed from the server. Make it again.' : r.error,
      createdAt: r.created_at,
      finishedAt: r.finished_at,
      expiresAt: r.status === 'done' && r.finished_at ? r.finished_at + retentionMs : null,
      downloadUrl: fileThere ? `/api/render/${r.id}/file` : null,
    };
  };

  const rowOf = (id: string, ownerId: string): JobRow | undefined => db.get<JobRow>('SELECT * FROM render_jobs WHERE id = ? AND owner_id = ?', id, ownerId);

  /** Checks a finished file with ffprobe, when it is installed. A file that is not what was asked for is refused. */
  async function verify(job: LiveJob, file: string): Promise<{ bytes: number; durationMs: number }> {
    const bytes = statSync(file).size;
    if (bytes < 1000) throw new RenderFailure('The video came out empty. Try again.');
    if (!capability.ffprobe) return { bytes, durationMs: Math.round(job.totalMs) };
    const r = await run(cfg.render.ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,pix_fmt:format=duration', '-of', 'json', file]);
    let parsed: { streams?: { codec_name?: string; width?: number; height?: number; pix_fmt?: string }[]; format?: { duration?: string } } = {};
    try {
      parsed = JSON.parse(r.out) as typeof parsed;
    } catch {
      /* handled below */
    }
    const s = parsed.streams?.[0];
    const seconds = Number(parsed.format?.duration ?? NaN);
    const expected = Math.ceil((job.totalMs / 1000) * job.fps) / job.fps;
    if (!r.ok || !s || s.codec_name !== 'h264' || s.width !== job.width || s.height !== job.height || s.pix_fmt !== 'yuv420p' || !Number.isFinite(seconds) || Math.abs(seconds - expected) > 1) {
      log.error(`render ${job.id}: the finished file failed inspection: ${r.out.slice(0, 300)}`);
      throw new RenderFailure('The finished video did not pass the check and was thrown away. Try again.');
    }
    return { bytes, durationMs: Math.round(seconds * 1000) };
  }

  async function execute(job: LiveJob): Promise<void> {
    const out = fileOf(job.id);
    let lastSaved = 0;
    try {
      mkdirSync(cfg.rendersDir, { recursive: true });
      await renderVideo({
        origin: origin as string,
        jobId: job.id,
        token: job.token,
        width: job.width,
        height: job.height,
        fps: job.fps,
        crf: job.crf,
        outFile: out,
        ...(job.wish.doc.sound && job.wish.doc.sound !== 'none' ? { sound: job.wish.doc.sound } : {}),
        ffmpeg: cfg.render.ffmpeg,
        chromiumPath: cfg.render.chromiumPath,
        maxDurationMs: MAX_VIDEO_MS,
        signal: job.controller.signal,
        onProgress: (f) => {
          job.progress = f;
          if (f - lastSaved >= 0.1) {
            lastSaved = f;
            db.run('UPDATE render_jobs SET progress = ? WHERE id = ?', f, job.id);
          }
        },
        log,
      });
      const checked = await verify(job, out);
      db.run("UPDATE render_jobs SET status = 'done', progress = 1, file = ?, bytes = ?, duration_ms = ?, finished_at = ? WHERE id = ?", `${job.id}.mp4`, checked.bytes, checked.durationMs, Date.now(), job.id);
    } catch (err) {
      rmSync(out, { force: true });
      if (!live.has(job.id) || closing) return; // removed by its owner, or the server is stopping: nothing to report
      const message = err instanceof RenderFailure ? err.message : 'The video could not be made. Try again in a moment.';
      if (!(err instanceof RenderFailure)) log.error(`render ${job.id} failed`, err);
      db.run("UPDATE render_jobs SET status = 'failed', error = ?, finished_at = ? WHERE id = ?", message, Date.now(), job.id);
    } finally {
      // the key stops working the moment the job ends
      live.delete(job.id);
    }
  }

  function pump(): void {
    if (running || closing || !origin || !capability.available) return;
    let job: LiveJob | undefined;
    while (queue.length && !job) job = live.get(queue.shift() as string);
    if (!job) return;
    job.state = 'running';
    db.run("UPDATE render_jobs SET status = 'running' WHERE id = ?", job.id);
    const current = job;
    const done = execute(current)
      .catch((err) => log.error('render queue error', err))
      .finally(() => {
        running = null;
        pump();
      });
    running = { id: current.id, done };
  }

  function removeJob(r: JobRow): void {
    const job = live.get(r.id);
    if (job) {
      live.delete(r.id);
      const at = queue.indexOf(r.id);
      if (at >= 0) queue.splice(at, 1);
      job.controller.abort();
    }
    rmSync(fileOf(r.id), { force: true });
    db.run('DELETE FROM render_jobs WHERE id = ?', r.id);
  }

  function sweep(): void {
    try {
      const cutoff = Date.now() - retentionMs;
      for (const r of db.all<JobRow>('SELECT * FROM render_jobs WHERE finished_at IS NOT NULL AND finished_at < ?', cutoff)) removeJob(r);
      // files that no job knows about (a crash between writing and recording)
      if (existsSync(cfg.rendersDir)) {
        const known = new Set(db.all<{ id: string }>('SELECT id FROM render_jobs').map((r) => `${r.id}.mp4`));
        for (const f of readdirSync(cfg.rendersDir)) {
          const p = join(cfg.rendersDir, f);
          if (!known.has(f) && Date.now() - statSync(p).mtimeMs > HOUR) rmSync(p, { force: true });
        }
      }
    } catch (err) {
      log.error('render cleanup failed', err);
    }
  }

  const ready = detect(cfg).then((c) => {
    capability = c;
    if (c.available) log.info(`video export is available (ffmpeg with H.264, Chromium${c.ffprobe ? ', ffprobe checks on' : ', ffprobe not found so files are not inspected'})`);
    else log.info(`video export is not available: ${c.reason}`);
    pump();
  });
  sweep();
  const timer = setInterval(sweep, 30 * 60_000);
  timer.unref();

  return {
    capability: () => capability,
    ready,

    attach(o) {
      origin = o;
      pump();
    },

    enqueue({ ownerId, projectId, quality, wish }) {
      if (!capability.available) throw E.unavailable(capability.reason ?? 'Video export is not available on this server.');
      const q = VIDEO_QUALITIES[quality] ?? VIDEO_QUALITIES.standard;
      const timeline = buildTimeline(wish.doc);
      if (videoTooLong(timeline.total)) {
        throw E.badRequest(`This wish plays for ${Math.ceil(timeline.total / 1000)} seconds, and a video can be at most ${MAX_VIDEO_MS / 1000}. Shorten a page's time or remove a page, then try again.`);
      }
      if ([...live.values()].some((j) => j.ownerId === ownerId)) throw E.conflict('You already have a video being made. Wait for it to finish, or remove it, then try again.');
      if (live.size >= MAX_QUEUE) throw E.unavailable('A lot of videos are being made right now. Try again in a few minutes.');

      // keep a few finished videos per person; the oldest makes room for the new one
      const finished = db.all<JobRow>("SELECT * FROM render_jobs WHERE owner_id = ? AND status IN ('done', 'failed') ORDER BY created_at DESC", ownerId);
      for (const old of finished.slice(KEEP_PER_OWNER - 1)) removeJob(old);

      const size = videoSize(wish.doc.width, wish.doc.height, q.maxSide);
      const id = newId('vid', 10);
      const now = Date.now();
      db.run("INSERT INTO render_jobs (id, project_id, owner_id, status, progress, width, height, fps, created_at) VALUES (?, ?, ?, 'queued', 0, ?, ?, ?, ?)", id, projectId, ownerId, size.w, size.h, VIDEO_FPS, now);
      live.set(id, { id, ownerId, projectId, token: randomToken(24), wish, width: size.w, height: size.h, fps: VIDEO_FPS, crf: q.crf, totalMs: timeline.total, state: 'queued', progress: 0, controller: new AbortController() });
      queue.push(id);
      const row = db.get<JobRow>('SELECT * FROM render_jobs WHERE id = ?', id) as JobRow;
      const out = view(row);
      pump();
      return out;
    },

    get(id, ownerId) {
      const r = rowOf(id, ownerId);
      return r ? view(r) : null;
    },

    list(projectId, ownerId) {
      return db.all<JobRow>('SELECT * FROM render_jobs WHERE project_id = ? AND owner_id = ? ORDER BY created_at DESC LIMIT 10', projectId, ownerId).map(view);
    },

    remove(id, ownerId) {
      const r = rowOf(id, ownerId);
      if (!r) return false;
      removeJob(r);
      return true;
    },

    removeAllFor(ownerId) {
      for (const r of db.all<JobRow>('SELECT * FROM render_jobs WHERE owner_id = ?', ownerId)) removeJob(r);
    },

    fileFor(id, ownerId) {
      const r = rowOf(id, ownerId);
      if (!r || r.status !== 'done' || !r.file) return null;
      const path = join(cfg.rendersDir, r.file);
      if (!existsSync(path)) return null;
      const title = db.get<{ title: string }>('SELECT title FROM projects WHERE id = ?', r.project_id)?.title ?? '';
      return { path, name: `${slug(title) || 'lovelit-wish'}.mp4` };
    },

    feed(id, token) {
      const job = live.get(id);
      if (!job || job.state !== 'running' || !safeEqual(job.token, token)) return null;
      return { wish: job.wish, width: job.width, height: job.height, fps: job.fps };
    },

    feedAllowsMedia(id, token, mediaId) {
      const job = live.get(id);
      if (!job || job.state !== 'running' || !safeEqual(job.token, token)) return null;
      return Object.prototype.hasOwnProperty.call(job.wish.media, mediaId) ? { ownerId: job.ownerId } : null;
    },

    sweep,

    async shutdown() {
      closing = true;
      clearInterval(timer);
      const now = Date.now();
      for (const job of live.values()) {
        job.controller.abort();
        db.run("UPDATE render_jobs SET status = 'failed', error = ?, finished_at = ? WHERE id = ? AND status IN ('queued', 'running')", 'The server was stopped before this video was finished. Make it again.', now, job.id);
      }
      queue.length = 0;
      if (running) await Promise.race([running.done, new Promise((r) => setTimeout(r, 15_000))]);
      live.clear();
    },
  };
}
