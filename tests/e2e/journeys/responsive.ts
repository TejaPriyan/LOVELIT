// Every page, at every size a person might use, and with a keyboard or with reduced motion instead of a mouse.
// Nothing here is about one feature. It asks of every page the same plain questions: does it fit the window,
// can every control be reached and used, does each one have a name, can the text be read, and does it hold
// still when the person has asked for less movement.

import assert from 'node:assert/strict';
import sharp from 'sharp';
import { csrfOf, publishDraft, startFromTemplate, writeNote, type Journey, type Watched } from '../harness.ts';

const PASSWORD = 'responsive-password-12';

// ---- what is asked of each page, run inside the page ----------------------------------------------------

interface Report {
  innerWidth: number;
  scrollWidth: number;
  /** links, buttons and fields that stick out past the edge of the window (not counting sideways scrollers) */
  outside: string[];
  /** buttons and fields with a side shorter than 24 px, which is the least that people can reliably press */
  small: string[];
  smallest: number;
  /** text fields smaller than 16 px: a phone zooms the whole page when one of these is touched */
  smallFields: string[];
  unnamed: string[];
  pictures: string[];
  duplicateIds: string[];
  headingJumps: string[];
  h1: number;
  mains: number;
  lang: string;
  title: string;
  viewport: string;
  contrast: { key: string; what: string; ratio: number; need: number }[];
  /** how much of the text the contrast check could judge, so a page it cannot see into does not pass for free */
  judged: number;
  skipped: number;
}

// This function is sent to the browser as text. It cannot use anything that is defined outside it.
function inspect(): Report {
  type Rgba = [number, number, number, number];
  const describe = (el: Element): string => {
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.') : '';
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 28);
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls ? `.${cls}` : ''}${text ? ` "${text}"` : ''}`;
  };
  const rendered = (el: Element): boolean => {
    const check = (el as Element & { checkVisibility?: (o?: object) => boolean }).checkVisibility;
    return check ? check.call(el, { opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true }) : el.getClientRects().length > 0;
  };
  const inScroller = (el: Element): boolean => {
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if ((o === 'auto' || o === 'scroll') && p.scrollWidth > p.clientWidth) return true;
    }
    return false;
  };

  // ---- names ----
  const textOf = (n: Node): string => {
    if (n.nodeType === Node.TEXT_NODE) return n.textContent ?? '';
    if (!(n instanceof Element)) return '';
    if (n.getAttribute('aria-hidden') === 'true') return '';
    const s = getComputedStyle(n);
    if (s.display === 'none' || s.visibility === 'hidden') return '';
    const label = n.getAttribute('aria-label');
    if (label) return label;
    if (n instanceof HTMLImageElement) return n.alt;
    if (n instanceof SVGElement) return n.querySelector(':scope > title')?.textContent ?? '';
    return Array.from(n.childNodes).map(textOf).join(' ');
  };
  const nameOf = (el: Element): string => {
    const ids = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
    const by = ids.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e).map((e) => textOf(e)).join(' ').trim();
    if (by) return by;
    const aria = (el.getAttribute('aria-label') ?? '').trim();
    if (aria) return aria;
    if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
      const labels = Array.from(el.labels ?? []).map((l) => textOf(l)).join(' ').replace(/\s+/g, ' ').trim();
      if (labels) return labels;
      if (el instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(el.type) && el.value) return el.value;
    }
    const inner = textOf(el).replace(/\s+/g, ' ').trim();
    return inner || (el.getAttribute('title') ?? '').trim();
  };

  // ---- colour ----
  const parse = (c: string): Rgba | null => {
    let m = c.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])];
    m = c.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/);
    if (m) return [Number(m[1]) * 255, Number(m[2]) * 255, Number(m[3]) * 255, m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])];
    return null;
  };
  const over = (top: Rgba, under: [number, number, number]): [number, number, number] => [0, 1, 2].map((i) => top[i]! * top[3] + under[i]! * (1 - top[3])) as [number, number, number];
  const lum = (c: [number, number, number]): number => {
    const f = (v: number) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const ratio = (a: [number, number, number], b: [number, number, number]): number => {
    const x = lum(a);
    const y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  /** what the text sits on: the nearest opaque colour behind it, or null when a gradient is behind it and nobody can say */
  const backdrop = (el: Element): [number, number, number] | null => {
    const layers: Rgba[] = [];
    for (let e: Element | null = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.backgroundImage.includes('gradient(')) return null;
      const c = parse(s.backgroundColor);
      if (!c) return null;
      if (c[3] > 0) layers.push(c);
      if (c[3] >= 1) break;
    }
    let base: [number, number, number] = [255, 255, 255];
    for (const layer of layers.reverse()) base = over(layer, base);
    return base;
  };

  const out: Report = {
    innerWidth: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    outside: [],
    small: [],
    smallest: Number.POSITIVE_INFINITY,
    smallFields: [],
    unnamed: [],
    pictures: [],
    duplicateIds: [],
    headingJumps: [],
    h1: 0,
    mains: document.querySelectorAll('main, [role="main"]').length,
    lang: document.documentElement.lang,
    title: document.title,
    viewport: document.querySelector('meta[name="viewport"]')?.getAttribute('content') ?? '',
    contrast: [],
    judged: 0,
    skipped: 0,
  };

  // ---- controls: inside the window, big enough, named ----
  const controls = Array.from(document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="switch"], [role="link"]')).filter(rendered);
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    if (r.width >= 2 && r.height >= 2 && (r.right > window.innerWidth + 1 || r.left < -1) && !inScroller(el)) out.outside.push(`${describe(el)} spans ${Math.round(r.left)} to ${Math.round(r.right)}`);
    if (!nameOf(el)) out.unnamed.push(describe(el));
    const isLink = el instanceof HTMLAnchorElement;
    const plainLink = isLink && !el.classList.contains('btn') && !el.classList.contains('icon-button') && el.getAttribute('role') !== 'button';
    if (plainLink) continue;
    const box = el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio') ? (el.labels?.[0] ?? el).getBoundingClientRect() : r;
    if (box.width < 2 || box.height < 2) continue;
    const side = Math.min(box.width, box.height);
    out.smallest = Math.min(out.smallest, side);
    if (side < 24) out.small.push(`${describe(el)} is ${Math.round(box.width)} by ${Math.round(box.height)}`);
    if ((el instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'color', 'file', 'button', 'submit', 'reset'].includes(el.type)) || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 16) out.smallFields.push(`${describe(el)} is ${size}px`);
    }
  }

  // ---- pictures ----
  for (const img of Array.from(document.images)) if (!img.hasAttribute('alt') && rendered(img)) out.pictures.push(`img without alt: ${img.currentSrc.slice(-40)}`);
  for (const svg of Array.from(document.querySelectorAll('svg')).filter(rendered)) {
    const hidden = svg.closest('[aria-hidden="true"]') !== null;
    const role = svg.getAttribute('role');
    // a drawing inside a picture that has a description is described by the picture around it
    const holder = svg.parentElement?.closest('[role="img"]') ?? null;
    if (holder) {
      if (!nameOf(holder)) out.pictures.push(`picture without a description: ${describe(holder)}`);
    } else if (role === 'img' && !nameOf(svg)) out.pictures.push(`picture without a description: ${describe(svg)}`);
    else if (!hidden && role !== 'img' && !svg.querySelector(':scope > title')) {
      const r = svg.getBoundingClientRect();
      // a small drawing inside a control is named by the control; anything else must be described or hidden
      if (!svg.closest('a, button, summary, label, [role="button"]') && r.width > 2 && r.height > 2) out.pictures.push(`drawing neither described nor hidden: ${describe(svg)}`);
    }
  }

  // ---- structure ----
  const seen = new Map<string, number>();
  for (const el of Array.from(document.querySelectorAll('[id]'))) seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
  for (const [id, n] of seen) if (n > 1) out.duplicateIds.push(`${id} x${n}`);
  const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6')).filter(rendered);
  out.h1 = headings.filter((h) => h.tagName === 'H1').length;
  let previous = 0;
  for (const h of headings) {
    const level = Number(h.tagName.slice(1));
    if (previous > 0 && level > previous + 1) out.headingJumps.push(`h${previous} then h${level}: ${describe(h)}`);
    previous = level;
  }

  // ---- text that can be read ----
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const done = new Set<Element>();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || done.has(el) || !(n.textContent ?? '').trim()) continue;
    done.add(el);
    if (el.closest('svg, canvas, script, style, noscript, .sr-only, [aria-hidden="true"], :disabled, [aria-disabled="true"]') || !rendered(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const s = getComputedStyle(el);
    const fg = parse(s.color);
    const bg = backdrop(el);
    if (!fg || !bg || s.webkitTextFillColor === 'rgba(0, 0, 0, 0)') {
      out.skipped++;
      continue;
    }
    let alpha = fg[3];
    for (let e: Element | null = el; e; e = e.parentElement) alpha *= Number(getComputedStyle(e).opacity);
    const shown = over([fg[0], fg[1], fg[2], alpha], bg);
    const size = parseFloat(s.fontSize);
    const need = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5;
    const got = ratio(shown, bg);
    out.judged++;
    if (got < need) {
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
      out.contrast.push({ key: `${el.tagName.toLowerCase()}.${cls}|${s.color}|${Math.round(size)}`, what: `${describe(el)} is ${s.color} on ${bg.map(Math.round).join(',')} at ${Math.round(size)}px`, ratio: Math.round(got * 100) / 100, need });
    }
  }
  if (!Number.isFinite(out.smallest)) out.smallest = 0;
  return out;
}

// ---- keyboard focus you can see ---------------------------------------------------------------------------

/** How many pixels differ between two pictures of the same size. */
async function changedPixels(a: Buffer, b: Buffer): Promise<number> {
  const [ra, rb] = await Promise.all([sharp(a).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true })]);
  if (ra.info.width !== rb.info.width || ra.info.height !== rb.info.height) return Number.POSITIVE_INFINITY;
  let n = 0;
  for (let i = 0; i < ra.data.length; i += 4) {
    const d = Math.max(Math.abs(ra.data[i]! - rb.data[i]!), Math.abs(ra.data[i + 1]! - rb.data[i + 1]!), Math.abs(ra.data[i + 2]! - rb.data[i + 2]!));
    if (d > 24) n++;
  }
  return n;
}

/**
 * Presses Tab through the start of a page. For each place the focus lands, takes a picture of it with focus and
 * one without, and says so when the two look alike: a person using the keyboard could not tell where they are.
 */
async function focusProblems(w: Watched, stops: number): Promise<{ visited: string[]; problems: string[] }> {
  const { page } = w;
  const visited: string[] = [];
  const problems: string[] = [];
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.mouse.move(1, 1);
  for (let i = 0; i < stops; i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(160);
    const at = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body || el === document.documentElement) return null;
      const r = el.getBoundingClientRect();
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
      const text = (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 28);
      // the same element twice means the keyboard went round in a circle or got stuck
      const seen = ((window as unknown as { __focused?: WeakSet<Element> }).__focused ??= new WeakSet<Element>());
      const again = seen.has(el);
      seen.add(el);
      return { what: `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''} "${text}"`, again, x: r.x, y: r.y, w: r.width, h: r.height, vw: window.innerWidth, vh: window.innerHeight };
    });
    if (!at) break;
    if (at.again) {
      problems.push(`the keyboard came back to ${at.what} after ${visited.length} places`);
      break;
    }
    visited.push(at.what);
    const pad = 8;
    const x = Math.max(0, Math.floor(at.x - pad));
    const y = Math.max(0, Math.floor(at.y - pad));
    const width = Math.min(at.vw - x, Math.ceil(at.w + 2 * pad));
    const height = Math.min(at.vh - y, Math.ceil(at.h + 2 * pad));
    if (width < 4 || height < 4) continue;
    const clip = { x, y, width, height };
    const focused = await page.screenshot({ clip });
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.waitForTimeout(160);
    const plain = await page.screenshot({ clip });
    const changed = await changedPixels(focused, plain);
    if (changed < 40) problems.push(`${at.what} shows nothing when it has the keyboard (${changed} pixels differ)`);
  }
  return { visited, problems };
}

/**
 * Two drawings of the same thing are the same when their markup is, apart from the ids that each page load gives
 * its objects. Says where they first differ, in a few words, rather than printing both.
 */
function sameDrawing(a: string, b: string, why: string): void {
  const plain = (s: string) => s.replace(/ data-oid="[^"]*"/g, '');
  const x = plain(a);
  const y = plain(b);
  if (x === y) return;
  let i = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i++;
  assert.fail(`${why}: the drawings first differ at character ${i}: "${x.slice(Math.max(0, i - 40), i + 60)}" against "${y.slice(Math.max(0, i - 40), i + 60)}"`);
}

// ---- the journey -----------------------------------------------------------------------------------------------

interface Size {
  name: string;
  width: number;
  height: number;
  phone: boolean;
}
const SIZES: Size[] = [
  { name: 'a small phone', width: 320, height: 640, phone: true },
  { name: 'a phone', width: 390, height: 844, phone: true },
  { name: 'a tablet', width: 768, height: 1024, phone: false },
  { name: 'a wide screen', width: 1920, height: 1080, phone: false },
];
const ANALYSIS: Size = { name: 'a laptop', width: 1280, height: 800, phone: false };

interface Stop {
  id: string;
  path: string;
  as: 'visitor' | 'member';
  /** pages that draw their own frame (the studio and the viewer) */
  bare?: boolean;
  /** an answer other than 200 that this page gives on purpose */
  status?: number;
}

export const responsive: Journey = {
  name: 'responsive',
  async run(j) {
    const email = `resp-${Date.now()}@example.test`;

    // ---- a member with something on every page ----
    const owner = await j.open();
    const reg = await owner.page.request.post(`${j.base}/api/auth/register`, { data: { email, password: PASSWORD }, headers: { 'x-csrf-token': await csrfOf(owner, j.base) } });
    assert.equal(reg.status(), 200, 'the member registers');
    const call = async <T>(method: 'get' | 'post', path: string, data?: unknown): Promise<T> => {
      const headers: Record<string, string> = method === 'get' ? {} : { 'x-csrf-token': await csrfOf(owner, j.base) };
      const r = await owner.page.request[method](`${j.base}${path}`, { headers, ...(data !== undefined ? { data } : {}) });
      if (!r.ok()) throw new Error(`${method} ${path} answered ${r.status()}: ${await r.text()}`);
      return (await r.json()) as T;
    };
    const letterId = await startFromTemplate(owner, j.base, 'vintage-love-letter');
    const letter = await publishDraft(owner, j.base, letterId);
    const scrapId = await startFromTemplate(owner, j.base, 'memory-lane');
    const scrap = await publishDraft(owner, j.base, scrapId);
    const goneId = await startFromTemplate(owner, j.base, 'blooming-garden');
    const gone = await publishDraft(owner, j.base, goneId);
    await call('post', `/api/publications/${gone.id}/revoke`, { reason: 'for the test' });

    const shelf = (await call<{ products: { id: string; name: string }[] }>('get', '/api/shop/products')).products;
    const pick = (name: string) => shelf.find((p) => p.name === name)!.id;
    await call('post', '/api/shop/cart', { productId: pick('Botanical flower pack') });
    const paid = await call<{ order: { id: string } }>('post', '/api/shop/orders');
    await call('post', `/api/shop/orders/${paid.order.id}/simulate`, { outcome: 'success' });
    await call('post', '/api/shop/cart', { productId: pick('Butterfly animation pack') });
    const waiting = await call<{ order: { id: string } }>('post', '/api/shop/orders');
    await call('post', '/api/shop/cart', { productId: pick('Cinematic animation pack') });
    const state = await owner.ctx.storageState();

    const STOPS: Stop[] = [
      { id: 'home', path: '/', as: 'visitor' },
      { id: 'templates', path: '/templates', as: 'visitor' },
      { id: 'a free template', path: '/templates/vintage-love-letter', as: 'visitor' },
      { id: 'a premium template', path: '/templates/golden-hour-birthday', as: 'visitor' },
      { id: 'create', path: '/create', as: 'visitor' },
      { id: 'shop', path: '/shop', as: 'visitor' },
      { id: 'a pack', path: `/shop/${pick('Botanical flower pack')}`, as: 'visitor' },
      { id: 'an empty cart', path: '/cart', as: 'visitor' },
      { id: 'sign in', path: '/sign-in', as: 'visitor' },
      { id: 'register', path: '/register', as: 'visitor' },
      { id: 'privacy', path: '/privacy', as: 'visitor' },
      { id: 'a page that is not here', path: '/this-page-is-not-here', as: 'visitor', status: 404 },
      { id: 'a link that was revoked', path: `/w/${gone.publicId}`, as: 'visitor', bare: true, status: 410 },
      { id: 'a shared letter', path: `/w/${letter.publicId}`, as: 'visitor', bare: true },
      { id: 'a shared scrapbook', path: `/w/${scrap.publicId}`, as: 'visitor', bare: true },
      { id: 'my creations', path: '/my', as: 'member' },
      { id: 'my account', path: '/account', as: 'member' },
      { id: 'my orders', path: '/orders', as: 'member' },
      { id: 'my library', path: '/library', as: 'member' },
      { id: 'a cart with things in it', path: '/cart', as: 'member' },
      { id: 'an order waiting to be paid', path: `/checkout/${waiting.order.id}`, as: 'member' },
      { id: 'the studio with a letter', path: `/studio/${letterId}`, as: 'member', bare: true },
      { id: 'the studio with a scrapbook', path: `/studio/${scrapId}`, as: 'member', bare: true },
    ];

    /** Opens a page and waits until it has stopped loading. */
    const visit = async (w: Watched, path: string): Promise<void> => {
      await w.page.goto(`${j.base}${path}`);
      await w.page.waitForFunction(() => (document.getElementById('root')?.children.length ?? 0) > 0 && !document.querySelector('.page-loading, .spinner'), undefined, { timeout: 20_000 });
      await w.page.evaluate(() => document.fonts.ready.then(() => true));
      await w.page.waitForTimeout(350);
    };
    const openAt = async (size: Size, as: 'visitor' | 'member'): Promise<Watched> => {
      const w = await j.open({ viewport: { width: size.width, height: size.height }, ...(size.phone ? { phone: true } : {}), ...(as === 'member' ? { storageState: state } : {}) });
      w.allow(404, '/this-page-is-not-here');
      w.allow(410, '/w/');
      w.allow(410, '/api/public/');
      return w;
    };

    const reports = new Map<string, Report>();
    const key = (size: Size, stop: Stop) => `${size.width}|${stop.id}`;
    const all: Size[] = [...SIZES, ANALYSIS];

    // ---- one pass over everything, at every size ----------------------------------------------------------

    await j.step('every page opens at every size and is inspected', async () => {
      for (const size of all) {
        const who = { visitor: await openAt(size, 'visitor'), member: await openAt(size, 'member') };
        for (const stop of STOPS) {
          const w = who[stop.as];
          await visit(w, stop.path);
          reports.set(key(size, stop), await w.page.evaluate(inspect));
        }
      }
      assert.equal(reports.size, all.length * STOPS.length);
    });

    const everyReport = (sizes: Size[], pick: (r: Report) => string[]): string[] => {
      const found: string[] = [];
      for (const size of sizes) for (const stop of STOPS) for (const what of pick(reports.get(key(size, stop))!)) found.push(`${stop.id} at ${size.width} px: ${what}`);
      return found;
    };
    const none = (found: string[]) => assert.equal(found.length, 0, `\n${found.join('\n')}`);

    await j.step('no page scrolls sideways, at any size, and no control sticks out past the edge of the window', () => {
      const wide = everyReport(all, (r) => (r.scrollWidth > r.innerWidth + 1 ? [`${r.scrollWidth} px of page in a ${r.innerWidth} px window`] : []));
      const out = everyReport(all, (r) => r.outside);
      none([...wide, ...out]);
    });

    await j.step('every button and field is big enough to press, and on a phone no field is small enough to make the page zoom', () => {
      none(everyReport(all, (r) => r.small));
      none(everyReport(SIZES.filter((s) => s.phone), (r) => r.smallFields));
    });

    await j.step('pages tell a screen reader what they are: one main heading, a language, a title of their own, names on every control, no repeated ids', () => {
      const found = everyReport([ANALYSIS], (r) => [...r.unnamed.map((x) => `no name: ${x}`), ...r.pictures, ...r.duplicateIds.map((x) => `id used twice: ${x}`), ...r.headingJumps]);
      for (const stop of STOPS) {
        const r = reports.get(key(ANALYSIS, stop))!;
        if (r.lang !== 'en') found.push(`${stop.id}: the page says its language is "${r.lang}"`);
        if (!stop.bare && r.h1 !== 1) found.push(`${stop.id}: ${r.h1} main headings`);
        if (!stop.bare && r.mains !== 1) found.push(`${stop.id}: ${r.mains} main areas`);
        if (!r.title.trim()) found.push(`${stop.id}: no title`);
        if (!/width=device-width/.test(r.viewport) || /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?(?!\d)/.test(r.viewport)) found.push(`${stop.id}: the viewport setting ("${r.viewport}") stops people zooming`);
      }
      const titles = STOPS.filter((s) => s.as === 'visitor' && !s.bare).map((s) => ({ id: s.id, title: reports.get(key(ANALYSIS, s))!.title }));
      for (const t of titles) {
        const same = titles.filter((o) => o.title === t.title);
        if (same.length > 1 && same[0]!.id === t.id) found.push(`these pages share the title "${t.title}": ${same.map((s) => s.id).join(', ')}`);
      }
      none(found);
    });

    await j.step('text can be read: it has enough contrast with what is behind it, and the check judged a fair share of the text', () => {
      const found: string[] = [];
      for (const size of [ANALYSIS, SIZES[1]!]) {
        for (const stop of STOPS) {
          const r = reports.get(key(size, stop))!;
          const groups = new Map<string, { what: string; ratio: number; need: number; n: number }>();
          for (const c of r.contrast) {
            const g = groups.get(c.key);
            if (g) g.n++;
            else groups.set(c.key, { what: c.what, ratio: c.ratio, need: c.need, n: 1 });
          }
          for (const g of groups.values()) found.push(`${stop.id} at ${size.width} px: ${g.ratio}:1, needs ${g.need}:1, ${g.n} place${g.n === 1 ? '' : 's'}: ${g.what}`);
        }
      }
      const judged = STOPS.filter((s) => !s.bare).map((s) => reports.get(key(ANALYSIS, s))!).reduce((n, r) => n + r.judged, 0);
      const skipped = STOPS.filter((s) => !s.bare).map((s) => reports.get(key(ANALYSIS, s))!).reduce((n, r) => n + r.skipped, 0);
      writeNote(`${j.out}/contrast.txt`, `judged ${judged} pieces of text on the site pages; could not judge ${skipped} (over a gradient or picture)\n`);
      assert.ok(judged > 200, `the contrast check judged only ${judged} pieces of text`);
      none(found);
    });

    // ---- what the survey saw, kept for the record ----
    await j.step('the numbers behind those checks are written down', () => {
      const lines = ['page | smallest control (px) at 390 | text judged | text skipped'];
      for (const stop of STOPS) {
        const phone = reports.get(key(SIZES[1]!, stop))!;
        const desk = reports.get(key(ANALYSIS, stop))!;
        lines.push(`${stop.id} | ${Math.round(phone.smallest)} | ${desk.judged} | ${desk.skipped}`);
      }
      writeNote(`${j.out}/survey.txt`, `${lines.join('\n')}\n`);
    });

    // ---- the keyboard ---------------------------------------------------------------------------------------

    await j.step('with only a keyboard, the place you are is always visible, on the pages a person meets first', async () => {
      const visitor = await openAt(ANALYSIS, 'visitor');
      const member = await openAt(ANALYSIS, 'member');
      const found: string[] = [];
      let stops = 0;
      for (const [w, path, id] of [
        [visitor, '/', 'home'],
        [visitor, '/templates', 'templates'],
        [visitor, '/shop', 'shop'],
        [visitor, '/sign-in', 'sign in'],
        [visitor, `/w/${letter.publicId}`, 'a shared letter'],
        [member, `/studio/${letterId}`, 'the studio'],
      ] as [Watched, string, string][]) {
        await visit(w, path);
        const r = await focusProblems(w, 22);
        stops += r.visited.length;
        for (const p of r.problems) found.push(`${id}: ${p}`);
        assert.ok(r.visited.length >= 3, `${id}: the keyboard reached only ${r.visited.length} places`);
      }
      writeNote(`${j.out}/focus.txt`, `${stops} places checked with the keyboard\n`);
      none(found);
    });

    await j.step('each dialog takes the keyboard, keeps it off the page behind, closes on Escape and gives the keyboard back to what opened it', async () => {
      const w = await openAt(ANALYSIS, 'member');
      await visit(w, `/studio/${letterId}`);
      await w.page.waitForSelector('.stage-page');
      // Where the keyboard is: in the dialog, on nothing (it has gone up to the browser's own controls, which is
      // what a modal dialog allows), or on something of the page behind the dialog, which it must never be.
      const where = () =>
        w.page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body || el === document.documentElement) return 'browser';
          const d = el.closest('dialog[open]');
          return d ? `dialog:${(el.getAttribute('aria-label') || el.id || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24) || el.tagName}` : `page:${el.tagName.toLowerCase()}.${typeof el.className === 'string' ? el.className : ''}`;
        });
      for (const name of ['Share', 'Download', 'Preview', 'Keyboard shortcuts']) {
        const opener = w.page.locator(`button[aria-label="${name}"]`);
        await opener.focus();
        await w.page.keyboard.press('Enter');
        await w.page.waitForSelector('dialog[open] h2, dialog[open][aria-label]');
        await w.page.waitForFunction(() => !document.querySelector('dialog[open] .spinner'), undefined, { timeout: 10_000 });
        await w.page.waitForTimeout(250);
        assert.match(await where(), /^dialog:/, `${name}: the keyboard moves into the dialog when it opens`);
        const seen = new Set<string>();
        for (let i = 0; i < 24; i++) {
          await w.page.keyboard.press(i < 18 ? 'Tab' : 'Shift+Tab');
          const at = await where();
          assert.ok(at === 'browser' || at.startsWith('dialog:'), `${name}: after ${i + 1} key presses the keyboard was on ${at}, behind the dialog`);
          seen.add(at);
        }
        assert.ok([...seen].filter((s) => s.startsWith('dialog:')).length >= 2, `${name}: the keyboard visited only ${[...seen].join(', ')}`);
        // from the browser's own controls, one more press comes back into the dialog rather than into the page
        await w.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await w.page.keyboard.press('Tab');
        const back = await where();
        assert.ok(back.startsWith('dialog:'), `${name}: coming back, the keyboard landed on ${back}`);
        await w.page.keyboard.press('Escape');
        await w.page.waitForFunction(() => document.querySelector('dialog[open]') === null);
        await w.page.waitForTimeout(150);
        assert.equal(await opener.evaluate((el) => el === document.activeElement), true, `${name}: the keyboard is back on the button that opened it`);
      }
    });

    await j.step('a shared scrapbook can be read from start to end with the keyboard alone', async () => {
      const w = await openAt(ANALYSIS, 'visitor');
      await visit(w, `/w/${scrap.publicId}`);
      const count = () => w.page.locator('.player-count').innerText();
      const pages = Number(((await count()).match(/of (\d+)/) ?? [])[1] ?? 0);
      assert.ok(pages >= 3, `the scrapbook has ${pages} pages`);
      await w.page.locator('button[aria-label="Next page"]').focus();
      for (let i = 1; i < pages; i++) {
        await w.page.keyboard.press('Enter');
        await w.page.waitForFunction((n) => document.querySelector('.player-count')?.textContent?.startsWith(`${n} of`), i + 1, { timeout: 5000 });
      }
      assert.match(await count(), new RegExp(`^${pages} of ${pages}`));
      await w.page.keyboard.press('ArrowLeft');
      await w.page.waitForFunction((n) => document.querySelector('.player-count')?.textContent?.startsWith(`${n} of`), pages - 1, { timeout: 5000 });
    });

    await j.step('a shared letter can be opened with the keyboard alone, and the keyboard is not dropped as the buttons change', async () => {
      const w = await openAt(ANALYSIS, 'visitor');
      await visit(w, `/w/${letter.publicId}`);
      const onControls = () => w.page.evaluate(() => document.activeElement?.closest('.player-controls') !== null && document.activeElement?.closest('.player-controls') !== undefined);
      const label = () => w.page.evaluate(() => (document.activeElement as HTMLElement | null)?.textContent?.trim() ?? '');
      await w.page.locator('button', { hasText: 'Open the letter' }).focus();
      await w.page.keyboard.press('Enter');
      await w.page.waitForFunction(() => document.querySelector('.player')?.getAttribute('data-phase') === 'opening', undefined, { timeout: 2000 });
      assert.equal(await onControls(), true, 'while the envelope opens the keyboard is on the button that replaced Open');
      assert.match(await label(), /Skip the animation/);
      await w.page.keyboard.press('Enter');
      await w.page.waitForFunction(() => document.querySelector('.player')?.getAttribute('data-phase') === 'reading', undefined, { timeout: 2000 });
      const usable = await w.page.locator('.player-controls button:not(:disabled):not([aria-disabled="true"])').count();
      if (usable > 0) assert.equal(await onControls(), true, 'once it is open the keyboard is on the first control that can be used');
    });

    // ---- less motion --------------------------------------------------------------------------------------

    await j.step('with reduced motion the home page shows the finished envelope and nothing keeps moving', async () => {
      const calm = await j.open({ reducedMotion: 'reduce' });
      const lively = await j.open({ reducedMotion: 'no-preference' });
      const hero = (w: Watched) => w.page.locator('.hero-stage').innerHTML();

      await visit(calm, '/');
      await calm.page.waitForFunction(() => document.querySelector('.hero-replay') && !(document.querySelector('.hero-replay') as HTMLButtonElement).disabled, undefined, { timeout: 10_000 });
      const first = await hero(calm);
      await calm.page.waitForTimeout(800);
      assert.equal(await hero(calm), first, 'the envelope does not move');
      const forever = await calm.page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations === Number.POSITIVE_INFINITY).length);
      assert.equal(forever, 0, 'no animation on the page goes on forever');

      // the same page for someone who has not asked for less: it moves, and ends where the calm one begins
      await lively.page.goto(`${j.base}/`);
      await lively.page.waitForSelector('.hero-stage svg');
      const early = await hero(lively);
      await lively.page.waitForTimeout(500);
      assert.notEqual(await hero(lively), early, 'for everyone else the envelope opens (so this test can tell the difference)');
      await lively.page.waitForFunction(() => document.querySelector('.hero-replay') && !(document.querySelector('.hero-replay') as HTMLButtonElement).disabled, undefined, { timeout: 15_000 });
      sameDrawing(await hero(lively), first, 'and when it has finished it looks exactly like the calm one');
    });

    await j.step('with reduced motion a letter opens at once, pages change without turning, and nothing offers to play again', async () => {
      const calm = await j.open({ reducedMotion: 'reduce' });
      const lively = await j.open({ reducedMotion: 'no-preference' });
      const phase = (w: Watched) => w.page.locator('.player').getAttribute('data-phase');

      await visit(calm, `/w/${letter.publicId}`);
      assert.equal(await phase(calm), 'sealed');
      await calm.page.getByRole('button', { name: 'Open the letter' }).click();
      await calm.page.waitForFunction(() => document.querySelector('.player')?.getAttribute('data-phase') === 'reading', undefined, { timeout: 1000 });
      assert.equal(await calm.page.getByRole('button', { name: 'Skip the animation' }).count(), 0, 'there was no animation to skip');

      await visit(lively, `/w/${letter.publicId}`);
      await lively.page.getByRole('button', { name: 'Open the letter' }).click();
      await lively.page.waitForFunction(() => document.querySelector('.player')?.getAttribute('data-phase') === 'opening', undefined, { timeout: 1000 });
      await lively.page.getByRole('button', { name: 'Skip the animation' }).waitFor();
      await lively.page.getByRole('button', { name: 'Skip the animation' }).click();
      await lively.page.waitForFunction(() => document.querySelector('.player')?.getAttribute('data-phase') === 'reading');

      await visit(calm, `/w/${scrap.publicId}`);
      await calm.page.getByRole('button', { name: 'Next page' }).click();
      assert.match(await calm.page.locator('.player-count').innerText(), /^2 of/, 'the page changed at once');
      await visit(lively, `/w/${scrap.publicId}`);
      await lively.page.getByRole('button', { name: 'Next page' }).click();
      assert.match(await lively.page.locator('.player-count').innerText(), /^1 of/, 'for everyone else the page turns first');
      await lively.page.waitForFunction(() => document.querySelector('.player-count')?.textContent?.startsWith('2 of'), undefined, { timeout: 4000 });
    });

    await j.step('nothing unexpected went wrong in any of the browsers', () => {
      j.expectQuiet();
    });
  },
};
