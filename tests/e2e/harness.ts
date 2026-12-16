// A small runner for the browser journeys. It starts the real application on a temporary database, opens a real
// Chromium, and runs each journey step by step: a step either passes or fails with what was expected, and a
// failing step saves a screenshot of every open page. Nothing here pretends: a step that cannot run says so.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from 'playwright';
import sharp from 'sharp';
import { startTestApp, type TestApp } from '../integration/helpers.ts';

export const E2E_DIR = dirname(fileURLToPath(import.meta.url));
export const OUTPUT_DIR = join(E2E_DIR, 'output');

/** A page together with everything the browser complained about while it was open. */
export interface Watched {
  page: Page;
  ctx: BrowserContext;
  /** console errors and warnings, uncaught exceptions, failed requests and unexpected error responses */
  problems: string[];
  /** an error response the journey causes on purpose (a wrong password answers 401), so it is not a problem */
  allow(status: number, urlPart: string): void;
}

export interface OpenOptions extends BrowserContextOptions {
  /** the person is on a phone */
  phone?: boolean;
}

export interface JourneyContext {
  app: TestApp;
  base: string;
  /** where this run keeps screenshots and downloads */
  out: string;
  step(name: string, fn: () => Promise<void> | void): Promise<void>;
  /** opens a page in a fresh browser (no cookies shared with any other page unless the journey passes a context) */
  open(opts?: OpenOptions): Promise<Watched>;
  /** a step that checks nothing went wrong in the browser while the journey ran */
  expectQuiet(...pages: Watched[]): void;
}

export interface Journey {
  name: string;
  run(j: JourneyContext): Promise<void>;
}

export interface StepResult {
  journey: string;
  step: string;
  status: 'pass' | 'fail' | 'skip';
  ms: number;
  error?: string;
}

class Skip extends Error {}

export async function runJourneys(journeys: Journey[], opts: { only?: string[] } = {}): Promise<StepResult[]> {
  let playwright: typeof import('playwright');
  try {
    playwright = await import('playwright');
  } catch {
    throw new Error('Playwright is not installed. Run "npm install" (it is an optional dependency) and "npx playwright install chromium", then try again.');
  }
  rmSync(OUTPUT_DIR, { recursive: true, force: true });
  mkdirSync(OUTPUT_DIR, { recursive: true });

  const app = await startTestApp({ RENDER_ENABLED: 'false' });
  const browser: Browser = await playwright.chromium.launch(process.getuid?.() === 0 ? { args: ['--no-sandbox'] } : {});
  const results: StepResult[] = [];
  try {
    for (const journey of journeys) {
      if (opts.only && opts.only.length > 0 && !opts.only.includes(journey.name)) continue;
      await runJourney(journey, app, browser, results);
    }
  } finally {
    await browser.close().catch(() => undefined);
    await app.close().catch(() => undefined);
  }
  return results;
}

async function runJourney(journey: Journey, app: TestApp, browser: Browser, results: StepResult[]): Promise<void> {
  const watched: Watched[] = [];
  const contexts: BrowserContext[] = [];
  let failed = false;
  const out = join(OUTPUT_DIR, journey.name);
  mkdirSync(out, { recursive: true });
  // Every browser here comes from the same address, so the per-address limits (sign-ups, guest sessions) would
  // be shared by journeys that have nothing to do with each other. Each journey starts with empty counters.
  // (The journeys that test the limits themselves, and the integration tests, do that on their own.)
  app.running.app.limiter.reset();

  const record =(step: string, status: StepResult['status'], ms: number, error?: string) => {
    const r: StepResult = { journey: journey.name, step, status, ms, ...(error ? { error } : {}) };
    results.push(r);
    const n = results.length;
    const mark = status === 'fail' ? 'not ok' : 'ok';
    const why = status === 'skip' ? ` # SKIP ${error ?? 'an earlier step failed'}` : '';
    console.log(`${mark} ${n} - ${journey.name}: ${step}${why} (${ms.toFixed(0)} ms)`);
    if (error && status === 'fail') console.log(error.split('\n').map((l) => `    ${l}`).join('\n'));
  };

  const j: JourneyContext = {
    app,
    base: app.base,
    out,
    async step(name, fn) {
      if (failed) return record(name, 'skip', 0);
      const t0 = performance.now();
      try {
        await fn();
        record(name, 'pass', performance.now() - t0);
      } catch (e) {
        if (e instanceof Skip) return record(name, 'skip', performance.now() - t0, e.message);
        failed = true;
        const message = e instanceof Error ? `${e.message}` : String(e);
        record(name, 'fail', performance.now() - t0, message);
        let n = 0;
        for (const w of watched) {
          try {
            await w.page.screenshot({ path: join(out, `failed-${results.length}-${n++}.png`), timeout: 5000 });
          } catch {
            // the page may be gone already
          }
        }
      }
    },
    async open(o = {}) {
      const { phone, ...rest } = o;
      const ctx = await browser.newContext({
        viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 900 },
        ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
        acceptDownloads: true,
        ...rest,
      });
      contexts.push(ctx);
      const page = await ctx.newPage();
      const problems: string[] = [];
      const allowed: { status: number; urlPart: string }[] = [];
      page.on('console', (m) => {
        if (!['error', 'warning'].includes(m.type())) return;
        const text = m.text();
        // the browser words every error response like this; the response itself is judged below, with its address
        if (/^Failed to load resource: the server responded with a status of \d+/.test(text)) return;
        problems.push(`console ${m.type()}: ${text}`);
      });
      page.on('pageerror', (e) => problems.push(`uncaught: ${e.message}`));
      page.on('requestfailed', (r) => {
        const why = r.failure()?.errorText ?? '';
        if (why === 'net::ERR_ABORTED') return; // a request the page itself cancelled (leaving the page, a media element)
        problems.push(`request failed: ${r.url()} ${why}`);
      });
      page.on('response', (r) => {
        if (r.status() < 400) return;
        if (allowed.some((a) => a.status === r.status() && r.url().includes(a.urlPart))) return;
        problems.push(`HTTP ${r.status()}: ${r.url()}`);
      });
      const w: Watched = { page, ctx, problems, allow: (status, urlPart) => void allowed.push({ status, urlPart }) };
      watched.push(w);
      return w;
    },
    expectQuiet(...pages) {
      const all = (pages.length > 0 ? pages : watched).flatMap((w) => w.problems);
      if (all.length > 0) throw new Error(`The browser reported problems:\n${[...new Set(all)].join('\n')}`);
    },
  };

  try {
    await journey.run(j);
  } catch (e) {
    // a journey that throws outside a step is a broken journey, which is also a failure
    record('the journey itself', 'fail', 0, e instanceof Error ? (e.stack ?? e.message) : String(e));
  } finally {
    for (const c of contexts) await c.close().catch(() => undefined);
  }
}

// ---- things the journeys share --------------------------------------------------------------------------

/** A real photograph-like JPEG (not a flat colour), for uploads. */
export async function makePhoto(file: string, width = 1600, height = 1200): Promise<string> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4b9a0"/><stop offset=".55" stop-color="#c98799"/><stop offset="1" stop-color="#6d7fa6"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <circle cx="${width * 0.72}" cy="${height * 0.3}" r="${height * 0.16}" fill="#fff1c9" opacity=".9"/>
    <path d="M0 ${height * 0.8} Q ${width * 0.25} ${height * 0.55} ${width * 0.5} ${height * 0.78} T ${width} ${height * 0.7} V ${height} H 0 Z" fill="#3b4d5e" opacity=".85"/>
  </svg>`;
  mkdirSync(dirname(file), { recursive: true });
  await sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toFile(file);
  return file;
}

/** What a picture file really is: its type and size, and how much it varies (a flat colour does not). */
export async function inspectPicture(file: string): Promise<{ format: string; width: number; height: number; spread: number }> {
  const img = sharp(file);
  const meta = await img.metadata();
  const stats = await img.stats();
  const spread = Math.max(...stats.channels.map((c) => c.stdev));
  return { format: meta.format ?? '', width: meta.width ?? 0, height: meta.height ?? 0, spread };
}

/** The anti-forgery token of the page's session (which also starts a guest session when there is none). */
export async function csrfOf(w: Watched, base: string): Promise<string> {
  const r = await w.page.request.get(`${base}/api/session`);
  return ((await r.json()) as { csrf: string }).csrf;
}

/** Starts a draft from a template the way the "Use this template" button does. */
export async function startFromTemplate(w: Watched, base: string, templateId: string): Promise<string> {
  const r = await w.page.request.post(`${base}/api/projects`, { data: { templateId }, headers: { 'x-csrf-token': await csrfOf(w, base) } });
  if (r.status() !== 200 && r.status() !== 201) throw new Error(`could not start from ${templateId}: ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { id: string }).id;
}

/** Publishes a draft and returns its public address. */
export async function publishDraft(w: Watched, base: string, projectId: string, body: Record<string, unknown> = {}): Promise<{ id: string; publicId: string; url: string }> {
  const r = await w.page.request.post(`${base}/api/projects/${projectId}/publish`, { data: body, headers: { 'x-csrf-token': await csrfOf(w, base) } });
  if (!r.ok()) throw new Error(`could not publish ${projectId}: ${r.status()} ${await r.text()}`);
  return (await r.json()) as { id: string; publicId: string; url: string };
}

export const writeNote = (file: string, text: string): void => writeFileSync(file, text);

/** Stop a journey quietly when something it needs is not on this machine. Reported as skipped, with the reason. */
export function skip(reason: string): never {
  throw new Skip(reason);
}
