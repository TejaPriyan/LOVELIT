// Turns a wish into an MP4. A headless Chromium opens the render page (web/pages/Render.tsx), which
// draws the wish at a moment of time given by hand. For every frame the worker moves time forward,
// takes a picture and hands it to ffmpeg, which encodes the pictures as H.264. The file is made of
// photographs of the real viewer; nothing is estimated or faked.
//
// The browser is locked to this server: every request to another origin is refused, so a wish
// cannot make the renderer reach out to anywhere else.

import { spawn, type ChildProcess } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import type { Browser } from 'playwright';
import type { SoundscapeId } from '../../shared/types.ts';
import type { Logger } from '../http.ts';
import { synthesizeSoundscapeWav } from './audio.ts';

/** An error whose message is safe and useful to show the person who asked for the video. */
export class RenderFailure extends Error {}

export interface RenderRequest {
  /** where the headless browser reaches this server, e.g. http://127.0.0.1:3000 */
  origin: string;
  jobId: string;
  /** the one-time key the render page presents to fetch the wish */
  token: string;
  width: number;
  height: number;
  fps: number;
  crf: number;
  outFile: string;
  sound?: SoundscapeId;
  ffmpeg: string;
  chromiumPath: string | undefined;
  maxDurationMs: number;
  signal: AbortSignal;
  /** 0 to 1 */
  onProgress: (fraction: number) => void;
  log: Logger;
}

export interface RenderResult {
  frames: number;
  durationMs: number;
}

interface PageState {
  ready: boolean;
  error: string | null;
  totalMs: number;
}

const LOAD_TIMEOUT_MS = 60_000;
const SEEK_TIMEOUT_MS = 20_000;

/** The ffmpeg command line: JPEG pictures in on stdin, a web-friendly H.264 MP4 out (with optional AAC music). */
export function ffmpegArgs(o: { fps: number; crf: number; out: string; audioFile?: string }): string[] {
  const args = [
    '-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
    // one JPEG per frame arrives on stdin
    '-f', 'image2pipe', '-framerate', String(o.fps), '-c:v', 'mjpeg', '-i', 'pipe:0',
  ];
  if (o.audioFile) args.push('-i', o.audioFile);
  args.push(
    // a browser's JPEG is full-range BT.601; players expect limited-range BT.709 at this size, so
    // convert instead of letting every colour drift a little
    '-vf', 'scale=in_range=full:in_color_matrix=bt601:out_range=limited:out_color_matrix=bt709:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(o.crf), '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-r', String(o.fps),
    // the index goes first, so the video starts playing before it has fully downloaded
    '-movflags', '+faststart',
  );
  if (o.audioFile) args.push('-map', '0:v:0', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '128k', '-shortest');
  else args.push('-an');
  args.push(o.out);
  return args;
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new RenderFailure(message)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

/** Chromium refuses to start as root without turning its sandbox off. Running the server as an
 *  unprivileged user (see docs/DEPLOYMENT.md) keeps the sandbox on. */
function launchArgs(): string[] {
  const args = ['--disable-dev-shm-usage', '--hide-scrollbars', '--font-render-hinting=none'];
  if (typeof process.getuid === 'function' && process.getuid() === 0) args.push('--no-sandbox');
  return args;
}

export async function renderVideo(req: RenderRequest): Promise<RenderResult> {
  let playwright: typeof import('playwright');
  try {
    playwright = await import('playwright');
  } catch {
    throw new RenderFailure('The browser used to draw video frames is not installed on this server.');
  }

  let browser: Browser | null = null;
  let ff: ChildProcess | null = null;
  let audioFile: string | null = null;
  let ffText = '';
  let ffClosed = false;
  let ffResolve: (code: number) => void = () => {};
  const ffExit = new Promise<number>((resolve) => {
    // settled by the encoder's own events once it has been started
    ffResolve = resolve;
  });

  const stop = async (): Promise<void> => {
    if (ff && !ffClosed) ff.kill('SIGKILL');
    if (browser) await browser.close().catch(() => {});
    browser = null;
  };
  const onAbort = (): void => {
    void stop();
  };
  req.signal.addEventListener('abort', onAbort, { once: true });

  try {
    if (req.signal.aborted) throw new RenderFailure('This video was cancelled.');
    browser = await playwright.chromium.launch({ headless: true, args: launchArgs(), ...(req.chromiumPath ? { executablePath: req.chromiumPath } : {}) });
    const context = await browser.newContext({ viewport: { width: req.width, height: req.height }, deviceScaleFactor: 1, serviceWorkers: 'block', acceptDownloads: false });

    // nothing outside this server may be reached, whatever the wish contains
    await context.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith(`${req.origin}/`) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
      req.log.error(`render ${req.jobId}: blocked a request to another origin`);
      return route.abort('blockedbyclient');
    });

    const page = await context.newPage();
    let pageError: string | null = null;
    page.on('pageerror', (e) => {
      pageError = e.message.slice(0, 200);
    });

    await page.goto(`${req.origin}/render/${encodeURIComponent(req.jobId)}?t=${encodeURIComponent(req.token)}`, { waitUntil: 'load', timeout: LOAD_TIMEOUT_MS });
    // The page is polled rather than waited on with page.waitForFunction: that evaluates a string inside the
    // page, which the site's Content-Security-Policy (no 'unsafe-eval') rightly refuses. Evaluating an expression
    // through the devtools protocol is not affected, so the policy stays as strict for the renderer as for anyone.
    const loadDeadline = Date.now() + LOAD_TIMEOUT_MS;
    for (;;) {
      if (req.signal.aborted) throw new RenderFailure('This video was cancelled.');
      const s = (await withTimeout(page.evaluate('({ ready: Boolean(window.__lovelit && window.__lovelit.ready), error: window.__lovelit ? window.__lovelit.error : null })'), SEEK_TIMEOUT_MS, 'The wish took too long to load for rendering.')) as { ready: boolean; error: string | null };
      if (s.ready || s.error) break;
      if (Date.now() > loadDeadline) throw new RenderFailure('The wish took too long to load for rendering.');
      await new Promise<void>((resolve) => setTimeout(resolve, 100));
    }
    const state = (await page.evaluate('({ ready: window.__lovelit.ready, error: window.__lovelit.error, totalMs: window.__lovelit.totalMs })')) as PageState;
    if (!state.ready) throw new RenderFailure(state.error ?? pageError ?? 'The wish could not be drawn for rendering.');
    if (state.totalMs > req.maxDurationMs) throw new RenderFailure(`This wish plays for ${Math.ceil(state.totalMs / 1000)} seconds, and a video can be at most ${Math.floor(req.maxDurationMs / 1000)}.`);

    const frames = Math.max(1, Math.ceil((state.totalMs / 1000) * req.fps));
    const videoDurationMs = Math.round((frames / req.fps) * 1000);
    const wav = synthesizeSoundscapeWav(req.sound, videoDurationMs);
    if (wav) {
      audioFile = `${req.outFile}.wav`;
      writeFileSync(audioFile, wav);
    }
    ff = spawn(req.ffmpeg, ffmpegArgs({ fps: req.fps, crf: req.crf, out: req.outFile, ...(audioFile ? { audioFile } : {}) }), { stdio: ['pipe', 'ignore', 'pipe'] });
    const stdin = ff.stdin;
    if (!stdin) throw new RenderFailure('The video encoder could not be started.');
    stdin.on('error', () => {
      /* the encoder stopped; its exit code explains why */
    });
    ff.stderr?.on('data', (d: Buffer) => {
      if (ffText.length < 4000) ffText += d.toString();
    });
    ff.on('error', (e) => {
      ffText += e.message;
      ffClosed = true;
      ffResolve(-1);
    });
    ff.on('close', (code) => {
      ffClosed = true;
      ffResolve(code ?? -1);
    });

    for (let i = 0; i < frames; i++) {
      if (req.signal.aborted) throw new RenderFailure('This video was cancelled.');
      if (ffClosed) break;
      const t = Math.min(state.totalMs, (i * 1000) / req.fps);
      await withTimeout(page.evaluate(`window.__lovelit.seek(${t})`), SEEK_TIMEOUT_MS, 'The page stopped responding while a frame was being drawn.');
      const jpeg = await page.screenshot({ type: 'jpeg', quality: 92, animations: 'disabled', caret: 'initial' });
      if (!stdin.write(jpeg)) await new Promise<void>((resolve) => stdin.once('drain', () => resolve()));
      req.onProgress((i + 1) / frames);
    }
    stdin.end();
    const code = await ffExit;
    if (req.signal.aborted) throw new RenderFailure('This video was cancelled.');
    if (code !== 0) {
      const last = ffText.trim().split('\n').pop() ?? '';
      req.log.error(`render ${req.jobId}: ffmpeg exited with ${code}: ${ffText.trim().slice(0, 500)}`);
      throw new RenderFailure(`The video encoder stopped before the video was finished${last ? ` (${last.slice(0, 120)})` : ''}. Try again.`);
    }
    await stop();
    return { frames, durationMs: Math.round((frames / req.fps) * 1000) };
  } catch (err) {
    await stop();
    rmSync(req.outFile, { force: true });
    if (err instanceof RenderFailure) throw err;
    const message = err instanceof Error ? err.message : String(err);
    req.log.error(`render ${req.jobId} failed: ${message}`);
    if (/Executable doesn't exist|browserType\.launch/.test(message)) throw new RenderFailure('The browser used to draw video frames is not installed on this server.');
    throw new RenderFailure('The video could not be made. Try again in a moment.');
  } finally {
    if (audioFile) rmSync(audioFile, { force: true });
    req.signal.removeEventListener('abort', onAbort);
  }
}
