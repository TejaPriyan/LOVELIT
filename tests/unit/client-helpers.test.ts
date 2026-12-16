// The small rules that the pages of the site lean on, tested without a browser: where sign-in may send a person,
// how big and how named an exported picture is, what a screen reader is told about a page, how a pack is
// described in the shop, what happens to frames when a photo is deleted, and the finished look of a page.

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { REST, renderPageSvg, type RenderContext } from '../../shared/render.ts';
import { blankDoc, newImageObject, newShapeObject, newTextObject } from '../../shared/scene.ts';
import { approxMeasure, type Measure } from '../../shared/textlayout.ts';
import type { ProjectDoc } from '../../shared/types.ts';
import { EXPORT_SIZES, MAX_EXPORT_SIDE, MIN_EXPORT_SIDE, fileSlug, matteOf, sizeFor, sizeProblem } from '../../web/lib/export-options.ts';
import { formatBytes, formatPaise, fromLocalInput, plural, relativeTime, toLocalInput } from '../../web/lib/format.ts';
import { safeNext } from '../../web/lib/safe-next.ts';
import { cartStore, loadCart, setCart } from '../../web/lib/cart.ts';
import { createStore } from '../../web/lib/store.ts';
import type { CartView, Product } from '../../web/lib/types.ts';
import { rememberCheckout, takeCheckout } from '../../web/shop/pending.ts';
import { contentsLabel, inCartNow, mosaicPieces } from '../../web/shop/labels.ts';
import { describeEnvelope, describePage } from '../../web/viewer/describe.ts';
import { SaveFailure, createEditor } from '../../web/studio/editor.ts';
import { clearMedia } from '../../web/studio/ops.ts';

// ---- where sign-in goes next ----------------------------------------------------------------------------

describe('safeNext: only places on this site, and never back to the sign-in page', () => {
  const FALLBACK = '/account';

  test('follows an address on this site, with its query and hash', () => {
    for (const ok of ['/', '/shop', '/studio/prj_abc123', '/checkout/ord_1?x=1', '/library#packs', '/orders/ord_9']) assert.equal(safeNext(ok, FALLBACK), ok);
  });

  test('uses the fallback when there is nothing to follow', () => {
    for (const none of [null, undefined, '']) assert.equal(safeNext(none, FALLBACK), FALLBACK);
  });

  test('refuses anything that leaves the site', () => {
    const bad = [
      'https://example.test/',
      'http://example.test',
      'javascript:alert(1)',
      'data:text/html,<p>x</p>',
      '//example.test',
      '//example.test/path',
      '/\\example.test',
      '\\\\example.test',
      'shop',
      'example.test/shop',
      ' /shop',
    ];
    for (const raw of bad) assert.equal(safeNext(raw, FALLBACK), FALLBACK, JSON.stringify(raw));
  });

  test('refuses addresses that a browser reads as another site once tabs, line breaks and backslashes are dealt with', () => {
    // browsers throw away tabs and line breaks inside an address and read a backslash as a slash
    const bad = ['/\t/example.test', '/\n/example.test', '/\r/example.test', '/\u0000/example.test', '/\\/example.test', '/shop\\..\\..\\x', '/a\u007fb'];
    for (const raw of bad) assert.equal(safeNext(raw, FALLBACK), FALLBACK, JSON.stringify(raw));
  });

  test('does not send a person straight back to signing in or registering', () => {
    for (const loop of ['/sign-in', '/sign-in?next=/shop', '/sign-in/', '/register', '/register?next=/x', '/register#top']) assert.equal(safeNext(loop, FALLBACK), FALLBACK, loop);
  });

  test('but a page that only starts with those letters is fine', () => {
    for (const ok of ['/sign-in-help', '/registered', '/register-interest']) assert.equal(safeNext(ok, FALLBACK), ok);
  });
});

// ---- exporting a page as a picture ------------------------------------------------------------------------

describe('export sizes', () => {
  const doc = blankDoc({ mode: 'card', format: 'square' });

  test('"same as the page" is the page, a preset is its own size, and custom is whatever was typed (rounded)', () => {
    assert.deepEqual(sizeFor('page', doc), { w: doc.width, h: doc.height });
    assert.deepEqual(sizeFor('story', doc), { w: 1080, h: 1920 });
    assert.deepEqual(sizeFor('landscape', doc), { w: 1920, h: 1080 });
    assert.deepEqual(sizeFor('custom', doc, { w: 800.4, h: 600.6 }), { w: 800, h: 601 });
    assert.deepEqual(sizeFor('custom', doc), { w: doc.width, h: doc.height }, 'nothing typed yet: the page size');
  });

  test('every preset can actually be made', () => {
    for (const o of EXPORT_SIZES) {
      const size = sizeFor(o.id, doc, { w: 1000, h: 1000 });
      assert.equal(sizeProblem(size), null, `${o.id} ${size.w}x${size.h}`);
      if (o.w !== undefined && o.h !== undefined) assert.ok(o.note.includes(String(o.w)) && o.note.includes(String(o.h)), `${o.id} says its size`);
    }
  });

  test('sizes that cannot be made say what to change', () => {
    assert.match(sizeProblem({ w: Number.NaN, h: 500 }) ?? '', /width and height/);
    assert.match(sizeProblem({ w: 500, h: Number.POSITIVE_INFINITY }) ?? '', /width and height/);
    assert.match(sizeProblem({ w: MIN_EXPORT_SIDE - 1, h: 500 }) ?? '', /at least 64/);
    assert.match(sizeProblem({ w: 500, h: 0 }) ?? '', /at least 64/);
    assert.match(sizeProblem({ w: MAX_EXPORT_SIDE + 1, h: 500 }) ?? '', /at most 4096/);
    assert.match(sizeProblem({ w: MAX_EXPORT_SIDE, h: MAX_EXPORT_SIDE }) ?? '', /too large/);
  });

  test('the limits themselves are allowed', () => {
    assert.equal(sizeProblem({ w: MIN_EXPORT_SIDE, h: MIN_EXPORT_SIDE }), null);
    assert.equal(sizeProblem({ w: MAX_EXPORT_SIDE, h: 3900 }), null);
  });
});

describe('the colour around a page whose shape differs from the picture', () => {
  test('is taken from the page so there is no stripe of another colour', () => {
    assert.equal(matteOf({ kind: 'solid', color: '#112233' }), '#112233');
    assert.equal(matteOf({ kind: 'gradient', from: '#AABBCC', to: '#000000', angle: 90 }), '#AABBCC');
    assert.equal(matteOf({ kind: 'texture', id: 'paper-warm', base: '#EAD9C5', strength: 1 }), '#EAD9C5');
    assert.equal(matteOf({ kind: 'pattern', id: 'dots', base: '#FFF8F1', color: '#C98799', scale: 1 }), '#FFF8F1');
    assert.equal(matteOf({ kind: 'image', mediaId: 'm1', fit: 'cover', dim: 0 }), '#FFF8F1', 'a photo background falls back to ivory');
  });
});

describe('file names', () => {
  test('are lower case, plain and short', () => {
    assert.equal(fileSlug('Happy Birthday, Amma!'), 'happy-birthday-amma');
    assert.equal(fileSlug('  --Our little story--  '), 'our-little-story');
    assert.equal(fileSlug('x'.repeat(100)).length, 40);
  });

  test('lose accents instead of the letters', () => {
    assert.equal(fileSlug('Crème brûlée for José'), 'creme-brulee-for-jose');
  });

  test('never come out empty or with a path in them', () => {
    assert.equal(fileSlug(''), 'wish');
    assert.equal(fileSlug('!!!'), 'wish');
    assert.equal(fileSlug('பிறந்தநாள்'), 'wish', 'a title with no letters this name can use still gets a name');
    assert.equal(fileSlug('../../etc/passwd'), 'etc-passwd');
    assert.ok(!/[\\/.:]/.test(fileSlug('a/b\\c.d:e')));
  });
});

// ---- what a screen reader is told -----------------------------------------------------------------------

describe('describing a page in words', () => {
  function twoPages(): ProjectDoc {
    const doc = blankDoc({ title: 'For Meera', mode: 'card', format: 'square' });
    doc.pages[0]!.objects = [
      newTextObject({ id: 'b', x: 100, y: 600, text: 'Lower   line\nof words' }),
      newTextObject({ id: 'a', x: 100, y: 100, text: 'First words' }),
      newImageObject({ id: 'i', x: 600, y: 100, alt: 'Meera at the beach', mediaId: 'm1' }),
      newTextObject({ id: 'h', x: 100, y: 300, text: 'Hidden words', hidden: true }),
      newShapeObject({ id: 's', x: 500, y: 500 }),
    ];
    doc.pages.push({ ...doc.pages[0]!, id: 'p2', name: 'Page 2', objects: [newShapeObject({ id: 'only-art' })] });
    return doc;
  }

  test('reads text top to bottom, mentions pictures by their description, skips what is hidden', () => {
    const said = describePage(twoPages(), 0);
    assert.equal(said, 'Page 1 of 2. First words Picture: Meera at the beach. Lower line of words');
    assert.ok(!said.includes('Hidden'));
  });

  test('says so when a page is only drawings, and numbers pages only when there are several', () => {
    const doc = twoPages();
    assert.equal(describePage(doc, 1), 'Page 2 of 2. A page of drawings and pictures.');
    doc.pages.pop();
    assert.ok(!describePage(doc, 0).startsWith('Page'));
  });

  test('a page that does not exist falls back to the title', () => {
    assert.equal(describePage(twoPages(), 7), 'For Meera');
  });

  test('a picture with no description is not announced as a picture of nothing', () => {
    const doc = blankDoc({ mode: 'card' });
    doc.pages[0]!.objects = [newImageObject({ id: 'i', alt: '   ', mediaId: 'm1' })];
    assert.equal(describePage(doc, 0), 'A page of drawings and pictures.');
  });

  test('the closed envelope names who the letter is for, and what to do', () => {
    const doc = blankDoc({ mode: 'letter' });
    assert.equal(describeEnvelope(doc), 'A sealed envelope. Open it to read the letter.');
    doc.recipient = 'Meera';
    assert.equal(describeEnvelope(doc), 'A sealed envelope. For Meera. Open it to read the letter.');
    doc.letter.label = 'To be opened on your birthday';
    assert.equal(describeEnvelope(doc), 'A sealed envelope. To be opened on your birthday. Open it to read the letter.');
  });
});

// ---- the shop's words ------------------------------------------------------------------------------------

describe('describing a pack', () => {
  const item = (id: string, kind: 'illustration' | 'template' | 'animation', previewUrl: string | null = `/p/${id}.svg`) => ({ id, name: id, kind, previewUrl });
  const pack = (kinds: string[], total: number, items: ReturnType<typeof item>[] = [], previewUrl: string | null = null) =>
    ({ name: 'Pack', previewUrl, collections: kinds.map((kind) => ({ id: `c-${kind}`, name: kind, kind })), contents: { total, items } }) as unknown as Pick<Product, 'name' | 'previewUrl' | 'collections' | 'contents'>;

  test('counts what is inside with the right noun', () => {
    assert.equal(contentsLabel(pack(['illustrations'], 8)), '8 illustrations');
    assert.equal(contentsLabel(pack(['illustrations'], 1)), '1 illustration');
    assert.equal(contentsLabel(pack(['templates'], 4)), '4 templates');
    assert.equal(contentsLabel(pack(['templates'], 1)), '1 template');
    assert.equal(contentsLabel(pack(['animations'], 5)), '5 animation styles');
    assert.equal(contentsLabel(pack(['animations'], 1)), '1 animation style');
  });

  test('a bundle of different kinds is counted as pieces', () => {
    assert.equal(contentsLabel(pack(['illustrations', 'animations', 'templates'], 30)), '30 pieces');
    assert.equal(contentsLabel(pack(['illustrations', 'templates'], 1)), '1 piece');
  });

  test('the card shows every picture of a small pack, and four spread through a large one', () => {
    const three = [item('a', 'illustration'), item('b', 'illustration'), item('c', 'illustration')];
    assert.deepEqual(mosaicPieces(pack(['illustrations'], 3, three)).map((i) => i.id), ['a', 'b', 'c']);

    const many = Array.from({ length: 20 }, (_, i) => item(`f${i}`, 'illustration'));
    const picked = mosaicPieces(pack(['illustrations'], 20, many)).map((i) => i.id);
    assert.deepEqual(picked, ['f0', 'f5', 'f10', 'f15'], 'evenly spaced, not the first four');
  });

  test('pieces with no picture are not drawn as blanks', () => {
    const items = [item('a', 'animation', null), item('b', 'illustration'), item('c', 'animation', null)];
    assert.deepEqual(mosaicPieces(pack(['illustrations', 'animations'], 3, items)).map((i) => i.id), ['b']);
  });

  test('a pack with no pictures of its pieces falls back to its cover, and with no cover shows nothing', () => {
    const noPictures = [item('a', 'animation', null)];
    const withCover = mosaicPieces(pack(['animations'], 1, noPictures, '/cover.svg'));
    assert.equal(withCover.length, 1);
    assert.equal(withCover[0]!.previewUrl, '/cover.svg');
    assert.deepEqual(mosaicPieces(pack(['animations'], 1, noPictures, null)), []);
  });

  test('picking does not change the pack it was given', () => {
    const many = Array.from({ length: 9 }, (_, i) => item(`f${i}`, 'illustration'));
    const p = pack(['illustrations'], 9, many);
    const before = JSON.stringify(p);
    mosaicPieces(p);
    assert.equal(JSON.stringify(p), before);
  });
});

describe('the payment window details of a new order', () => {
  test('are kept for one use only, because each one opens one payment window', () => {
    rememberCheckout('ord_1', { key: 'k', order: 'o' });
    rememberCheckout('ord_2', null);
    assert.deepEqual(takeCheckout('ord_1'), { key: 'k', order: 'o' });
    assert.equal(takeCheckout('ord_1'), undefined, 'a reload asks again');
    assert.equal(takeCheckout('ord_2'), null, 'an order with nothing to open is remembered as that');
    assert.equal(takeCheckout('ord_never'), undefined);
  });
});

// ---- numbers and dates in words ---------------------------------------------------------------------------

describe('numbers and dates', () => {
  test('rupees are written the Indian way from whole paise', () => {
    assert.equal(formatPaise(1900), '₹19');
    assert.equal(formatPaise(9900), '₹99');
    assert.match(formatPaise(123456700), /₹12,34,567/);
  });

  test('plural takes the right form', () => {
    assert.equal(plural(0, 'wish', 'wishes'), '0 wishes');
    assert.equal(plural(1, 'wish', 'wishes'), '1 wish');
    assert.equal(plural(2, 'photo'), '2 photos');
  });

  test('sizes of files', () => {
    assert.equal(formatBytes(900), '900 B');
    assert.equal(formatBytes(2048), '2 kB');
    assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
  });

  test('how long ago, in words', () => {
    const now = Date.UTC(2026, 11, 7, 12, 0, 0);
    assert.equal(relativeTime(now - 10_000, now), 'just now');
    assert.equal(relativeTime(now - 2 * 3_600_000, now), '2 hours ago');
    assert.equal(relativeTime(now - 86_400_000, now), 'yesterday');
    assert.equal(relativeTime(now + 3 * 86_400_000, now), 'in 3 days');
  });

  test('a date and time typed in the form comes back as the same moment', () => {
    const ms = new Date(2026, 11, 7, 18, 30).getTime();
    assert.equal(toLocalInput(ms), '2026-12-07T18:30');
    assert.equal(fromLocalInput(toLocalInput(ms)), ms);
  });
});

describe('the small store behind the session, the cart and the toasts', () => {
  test('tells listeners only about real changes, and stops when they leave', () => {
    const s = createStore(1);
    let calls = 0;
    const off = s.subscribe(() => calls++);
    s.set(1);
    assert.equal(calls, 0, 'the same value is not a change');
    s.set(2);
    s.set((n) => n + 1);
    assert.equal(s.get(), 3);
    assert.equal(calls, 2);
    off();
    s.set(4);
    assert.equal(calls, 2);
  });
});

// ---- the cart, when a read and a change are on their way at the same time ----------------------------------------

describe('the cart the page holds', () => {
  const empty: CartView = { items: [], totalPaise: 0, currency: 'INR' };
  const withPack: CartView = { items: [{ productId: 'botanical-flower-pack', name: 'Botanical flower pack', pricePaise: 1900, previewUrl: null, available: true }], totalPaise: 1900, currency: 'INR' };

  /** a server that answers the cart only when told to */
  function slowServer(answer: CartView) {
    const real = globalThis.fetch;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    globalThis.fetch = (async () => {
      await gate;
      return new Response(JSON.stringify(answer), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    return { release, restore: () => void (globalThis.fetch = real) };
  }

  test('a read that began before an add does not undo the add when it is answered afterwards', async () => {
    setCart(null);
    const server = slowServer(empty); // the cart as it was before the pack went in
    try {
      const reading = loadCart(); // the header reads the cart as soon as a visitor's first session exists ...
      setCart(withPack); // ... and the add, which started that session, is answered a moment before
      server.release();
      await reading;
      assert.deepEqual(cartStore.get(), withPack);
    } finally {
      server.restore();
    }
  });

  test('nor does it undo signing out', async () => {
    setCart(withPack);
    const server = slowServer(withPack);
    try {
      const reading = loadCart();
      setCart(null);
      server.release();
      await reading;
      assert.equal(cartStore.get(), null);
    } finally {
      server.restore();
    }
  });

  test('a read that nothing has changed since is used', async () => {
    setCart(null);
    const server = slowServer(withPack);
    try {
      const reading = loadCart();
      server.release();
      await reading;
      assert.deepEqual(cartStore.get(), withPack);
    } finally {
      server.restore();
    }
  });

  test('a read that fails leaves the cart as it was', async () => {
    setCart(withPack);
    const real = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new TypeError('offline');
    }) as typeof fetch;
    try {
      await loadCart();
      assert.deepEqual(cartStore.get(), withPack);
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe('whether a pack shows as in the cart', () => {
  const pack = (inCart: boolean) => ({ id: 'botanical-flower-pack', state: { owned: false, partlyOwned: false, ownedCollections: [], inCart } });
  const cartOf = (...ids: string[]): CartView => ({ items: ids.map((productId) => ({ productId, name: productId, pricePaise: 100, previewUrl: null, available: true })), totalPaise: 100 * ids.length, currency: 'INR' });

  test('goes by the cart once it has been read, whatever the pack\'s own record said when the page opened', () => {
    assert.equal(inCartNow(cartOf('botanical-flower-pack'), pack(false)), true, 'added since the page opened');
    assert.equal(inCartNow(cartOf('another-pack'), pack(true)), false, 'removed since the page opened');
    assert.equal(inCartNow(cartOf(), pack(true)), false);
  });

  test('goes by the pack\'s own record until the cart has been read', () => {
    assert.equal(inCartNow(null, pack(true)), true);
    assert.equal(inCartNow(null, pack(false)), false);
  });
});

// ---- deleting a photo ------------------------------------------------------------------------------------

describe('deleting a photo', () => {
  function docWithPhoto(): ProjectDoc {
    const doc = blankDoc({ mode: 'card', format: 'square' });
    doc.pages[0]!.objects = [newImageObject({ id: 'f1', mediaId: 'm1' }), newImageObject({ id: 'f2', mediaId: 'm2' }), newTextObject({ id: 't' })];
    doc.pages.push({ ...structuredClone(doc.pages[0]!), id: 'p2', name: 'Page 2', objects: [newImageObject({ id: 'f3', mediaId: 'm1' })] });
    doc.pages[1]!.bg = { kind: 'image', mediaId: 'm1', fit: 'cover', dim: 0 };
    return doc;
  }
  const mediaOf = (doc: ProjectDoc) => doc.pages.flatMap((p) => p.objects.filter((o) => o.type === 'image').map((o) => `${o.id}:${(o as { mediaId: string }).mediaId}`));

  test('turns every frame that held it, on every page, back into an empty frame', () => {
    const next = clearMedia(docWithPhoto(), 'm1');
    assert.deepEqual(mediaOf(next), ['f1:', 'f2:m2', 'f3:']);
  });

  test('a page background made of that photo stops using it', () => {
    const next = clearMedia(docWithPhoto(), 'm1');
    assert.equal((next.pages[1]!.bg as { mediaId: string }).mediaId, '');
  });

  test('leaves other photos, text and untouched pages exactly as they were (same objects, not copies)', () => {
    const before = docWithPhoto();
    const next = clearMedia(before, 'm1');
    assert.equal(next.pages[0]!.objects[1], before.pages[0]!.objects[1]);
    assert.equal(next.pages[0]!.objects[2], before.pages[0]!.objects[2]);
    const only = docWithPhoto();
    only.pages[1]!.bg = { kind: 'solid', color: '#ffffff' };
    only.pages[1]!.objects = [];
    const again = clearMedia(only, 'm1');
    assert.equal(again.pages[1], only.pages[1], 'a page without the photo is the same page');
  });

  test('does nothing, and says so by returning the same document, when the photo is not used', () => {
    const doc = docWithPhoto();
    assert.equal(clearMedia(doc, 'm-unused'), doc);
  });

  test('does not change the document it was given', () => {
    const doc = docWithPhoto();
    const snapshot = JSON.stringify(doc);
    clearMedia(doc, 'm1');
    assert.equal(JSON.stringify(doc), snapshot);
  });
});

// ---- text that has to be measured again once a font arrives -------------------------------------------------

describe('refitting text after a font finishes loading', () => {
  function make(measure: Measure) {
    const doc = blankDoc({ mode: 'card', format: 'square' });
    doc.pages[0]!.objects = [newTextObject({ id: 'a', x: 100, y: 100, w: 400, h: 120, size: 40, text: 'A few words in a box' })];
    const saves: number[] = [];
    const editor = createEditor({
      id: 'prj_refit',
      doc,
      rev: 1,
      measure,
      saveDelay: 5,
      save: async (rev) => {
        saves.push(rev);
        return { rev: rev + 1, updatedAt: 1 };
      },
      reload: async () => ({ doc, rev: 9 }),
    });
    return { editor, saves };
  }
  const heightOf = (e: ReturnType<typeof make>['editor']) => (e.state().doc.pages[0]!.objects[0] as { h: number }).h;

  test('a box grows when the real font turns out wider than the stand-in, and the person did not do it', () => {
    let wider = 1;
    const { editor } = make((text, f) => approxMeasure(text, f) * wider);
    const h0 = heightOf(editor);
    assert.equal(editor.state().version, 0);

    wider = 4; // the real font is much wider
    editor.refitText();
    assert.ok(heightOf(editor) > h0, `grew from ${h0} to ${heightOf(editor)}`);
    assert.equal(editor.state().past.length, 0, 'not an undo step');
    assert.equal(editor.state().save, 'unsaved', 'but it is saved with the next save');
    editor.dispose();
  });

  test('a box that still fits is left alone and nothing is marked as changed', () => {
    const { editor } = make(approxMeasure);
    const before = editor.state();
    editor.refitText();
    assert.equal(editor.state().doc, before.doc);
    assert.equal(editor.state().version, before.version);
    assert.equal(editor.state().save, before.save);
    editor.dispose();
  });

  test('a box never shrinks when the font turns out narrower', () => {
    let wider = 4;
    const { editor } = make((text, f) => approxMeasure(text, f) * wider);
    editor.refitText();
    const grown = heightOf(editor);
    wider = 1;
    editor.refitText();
    assert.equal(heightOf(editor), grown);
    editor.dispose();
  });

  test('a conflict stays a conflict: refitting does not hide it or start saving again', async () => {
    const saves: number[] = [];
    let wider = 1;
    const doc = blankDoc({ mode: 'card', format: 'square' });
    doc.pages[0]!.objects = [newTextObject({ id: 'a', x: 100, y: 100, w: 400, h: 120, size: 40, text: 'A few words in a box' })];
    const editor = createEditor({
      id: 'prj_refit_conflict',
      doc,
      rev: 1,
      measure: (text, f) => approxMeasure(text, f) * wider,
      saveDelay: 5,
      save: async (rev) => {
        saves.push(rev);
        throw new SaveFailure('conflict', 'Changed elsewhere.', 9);
      },
      reload: async () => ({ doc, rev: 9 }),
    });
    editor.patch(['a'], { x: 120 });
    assert.equal(await editor.flush(), false);
    assert.equal(editor.state().save, 'conflict');

    wider = 4;
    const h0 = (editor.state().doc.pages[0]!.objects[0] as { h: number }).h;
    editor.refitText();
    assert.ok((editor.state().doc.pages[0]!.objects[0] as { h: number }).h > h0, 'it still refits');
    assert.equal(editor.state().save, 'conflict');
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(saves.length, 1, 'no new attempt to save while the conflict is open');
    editor.dispose();
  });
});

// ---- the finished look of a page: falling petals keep clear of the words -----------------------------------------

describe('a page at rest', () => {
  const ctx = (doc: ProjectDoc): RenderContext => ({ doc, assets: {}, media: {}, measure: approxMeasure, textureUrl: () => '', prefix: 'r', mode: 'view' });

  function petalDoc(text = 'With love'): ProjectDoc {
    const doc = blankDoc({ mode: 'card', format: 'square' });
    doc.pages[0]!.objects = [newTextObject({ id: 't', x: 240, y: 340, w: 600, h: 400, text })];
    doc.pages[0]!.fx = [{ id: 'fx1', preset: 'petals', density: 5, seed: 11, start: 0, color: null }];
    return doc;
  }
  /** the places of the petals in a drawing */
  const petals = (svg: string) =>
    [...svg.matchAll(/<path transform="translate\((-?[\d.]+) (-?[\d.]+)\) rotate\([^"]*\) scale\([^"]*\)" opacity="[^"]*" fill="[^"]*" d="M0 -16C11 -11/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
  const overWords = (p: { x: number; y: number }) => p.x > 240 - 30 && p.x < 240 + 600 + 30 && p.y > 340 - 30 && p.y < 340 + 400 + 30;

  test('has no petal across its words, and the rest of the petals are exactly where they would be', () => {
    const doc = petalDoc();
    const moving = petals(renderPageSvg(ctx(doc), 0, 4200));
    const rest = petals(renderPageSvg(ctx(doc), 0, REST));
    assert.ok(moving.some(overWords), 'this page has petals over its words at the moment the finished look is taken (otherwise this test proves nothing)');
    assert.ok(rest.length > 0, 'petals remain where there are no words');
    assert.ok(!rest.some(overWords));
    assert.deepEqual(rest, moving.filter((p) => !overWords(p)));
  });

  test('while it plays, petals may pass over the words', () => {
    const doc = petalDoc();
    let crossed = false;
    for (let t = 0; t <= 8000 && !crossed; t += 250) crossed = petals(renderPageSvg(ctx(doc), 0, t)).some(overWords);
    assert.ok(crossed);
  });

  test('a box with no words in it does not push petals away', () => {
    const doc = petalDoc('   ');
    assert.deepEqual(petals(renderPageSvg(ctx(doc), 0, REST)), petals(renderPageSvg(ctx(doc), 0, 4200)));
  });

  test('a hidden text box does not either', () => {
    const doc = petalDoc();
    (doc.pages[0]!.objects[0] as { hidden: boolean }).hidden = true;
    assert.deepEqual(petals(renderPageSvg(ctx(doc), 0, REST)), petals(renderPageSvg(ctx(doc), 0, 4200)));
  });
});
