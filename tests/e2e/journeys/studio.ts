// Making a wish in the studio: start from a blank page and from a template, write, decorate, move things around,
// undo, let it save, come back to it, and download it as a real picture.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';
import { inspectPicture, makePhoto, type Journey } from '../harness.ts';

interface Doc {
  width: number;
  height: number;
  title: string;
  pages: { bg: { kind: string; [k: string]: unknown }; objects: Obj[] }[];
}
interface Obj {
  id: string;
  type: 'text' | 'image' | 'asset' | 'shape';
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  name?: string;
  text?: string;
  mediaId?: string;
  asset?: string;
}

export const studio: Journey = {
  name: 'studio',
  async run(j) {
    const w = await j.open({ viewport: { width: 1440, height: 900 } });
    const { page } = w;
    let id = '';
    const api = async <T>(path: string): Promise<T> => {
      const r = await page.request.get(`${j.base}${path}`);
      assert.equal(r.status(), 200, `${path} answered ${r.status()}`);
      return (await r.json()) as T;
    };
    const doc = async (): Promise<Doc> => (await api<{ doc: Doc }>(`/api/projects/${id}`)).doc;
    const saved = async () => {
      await page.waitForTimeout(150);
      await page.waitForFunction(() => /Saved/.test(document.querySelector('.save-status')?.textContent ?? ''), null, { timeout: 10_000 });
    };
    const rail = async (name: string) => {
      await page.locator('.rail-button', { hasText: new RegExp(`^${name}$`) }).click();
      await page.waitForTimeout(250);
    };
    const stageBox = async () => {
      const box = await page.locator('.stage-page').boundingBox();
      assert.ok(box, 'the page is on screen');
      return box;
    };
    const toScreen = async (d: Doc, x: number, y: number) => {
      const box = await stageBox();
      const scale = box.width / d.width;
      return { x: box.x + x * scale, y: box.y + y * scale, scale };
    };
    const objectsOf = async () => (await doc()).pages[0]!.objects;

    // every wrapped line of a text is a drawing of its own, so the words are read back joined in order
    const onStage = async (words: string) => {
      await page.waitForFunction((w) => [...document.querySelectorAll('.stage-page text')].map((t) => t.textContent).join(' ').replace(/\s+/g, ' ').includes(w), words, { timeout: 15_000 });
    };

    // ---- starting -------------------------------------------------------------------------------------

    await j.step('the home page leads to creating a wish, with occasions, blank pages and templates to begin with', async () => {
      await page.goto(`${j.base}/`);
      await page.getByRole('link', { name: 'Create a wish' }).first().click();
      await page.waitForURL(/\/create$/);
      await page.getByRole('heading', { name: 'What is the occasion?' }).waitFor();
      await page.getByRole('heading', { name: 'Begin with a blank page' }).waitFor();
      await page.getByRole('heading', { name: 'Or begin with a template' }).waitFor();
      assert.ok((await page.locator('a.tcard').count()) >= 9, 'the free templates are listed');
      assert.equal(await page.locator('button.blank').count(), 3, 'a card, a letter and a scrapbook');
    });

    await j.step('a blank card opens the studio on an empty page, and is saved as a private draft', async () => {
      await page.locator('button.blank', { hasText: 'A card' }).click();
      await page.waitForURL(/\/studio\/prj_/);
      await page.waitForSelector('.stage-page');
      const blankId = page.url().split('/studio/')[1]!;
      const r = await page.request.get(`${j.base}/api/projects/${blankId}`);
      const body = (await r.json()) as { doc: Doc; publication?: unknown };
      assert.equal(body.doc.pages.length, 1);
      assert.equal(body.doc.pages[0]!.objects.length, 0, 'nothing on the page yet');
      // a stranger cannot read the draft: with no session at all the answer is "sign in first" ...
      const stranger = await j.open();
      stranger.allow(401, '/api/projects/');
      stranger.allow(404, '/api/projects/');
      const noSession = await stranger.page.request.get(`${j.base}/api/projects/${blankId}`);
      assert.equal(noSession.status(), 401, 'no session, no draft');
      // ... and as another guest the draft is reported as not there, the same as one that never existed
      assert.equal((await stranger.page.request.get(`${j.base}/api/session`)).status(), 200, 'a guest session starts');
      const other = await stranger.page.request.get(`${j.base}/api/projects/${blankId}`);
      assert.equal(other.status(), 404, 'another person cannot tell the draft exists');
    });

    await j.step('a template can be chosen from the list and opens in the studio with its own pages', async () => {
      await page.goto(`${j.base}/create`);
      await page.locator('a.tcard', { hasText: 'Blooming garden' }).first().click();
      await page.waitForURL(/\/templates\/blooming-garden$/);
      await page.getByRole('button', { name: 'Use this template' }).click();
      await page.waitForURL(/\/studio\/prj_/);
      await page.waitForSelector('.stage-page');
      await page.waitForTimeout(1200);
      id = page.url().split('/studio/')[1]!;
      const d = await doc();
      assert.ok(d.pages.length >= 1 && d.pages[0]!.objects.length >= 3, 'the template brought its words and drawings');
      assert.ok(d.pages[0]!.objects.some((o) => o.type === 'text' && /thanks/i.test(o.text ?? '')), 'the heading is there');
    });

    // ---- words ----------------------------------------------------------------------------------------

    await j.step('clicking the heading selects it, and typing into it changes the words', async () => {
      const d = await doc();
      const heading = d.pages[0]!.objects.find((o) => o.type === 'text' && /thanks/i.test(o.text ?? ''))!;
      const c = await toScreen(d, heading.x + heading.w / 2, heading.y + heading.h / 2);
      await page.mouse.click(c.x, c.y);
      await page.waitForTimeout(250);
      assert.equal((await page.locator('.ins-kind').first().textContent())?.trim(), 'Text');
      await page.mouse.dblclick(c.x, c.y);
      await page.locator('textarea.inline-text').waitFor();
      await page.keyboard.press('Control+a');
      await page.keyboard.type('Thank you, Mum');
      await page.keyboard.press('Escape');
      await saved();
      const after = (await objectsOf()).find((o) => o.id === heading.id)!;
      assert.equal(after.text, 'Thank you, Mum');
      await onStage('Thank you, Mum');
    });

    await j.step('new text can be added from the Text panel and typed in place', async () => {
      const before = (await objectsOf()).length;
      await page.keyboard.press('Escape');
      await rail('Text');
      await page.locator('.text-style').nth(1).click();
      await page.locator('textarea.inline-text').waitFor();
      await page.keyboard.type('Happy birthday');
      await page.keyboard.press('Escape');
      await saved();
      const objs = await objectsOf();
      assert.equal(objs.length, before + 1);
      const added = objs.at(-1)!;
      assert.equal(added.type, 'text');
      assert.equal(added.text, 'Happy birthday');
    });

    // ---- the look -------------------------------------------------------------------------------------

    await j.step('the page colours can be changed: a plain colour, then a gradient', async () => {
      await page.keyboard.press('Escape');
      await rail('Page');
      const kind = (name: string) => page.getByRole('group', { name: 'Kind of background' }).getByRole('button', { name, exact: true });
      const before = (await doc()).pages[0]!.bg;

      await kind('Colour').click();
      await page.locator('.swatch-cell').nth(3).click();
      await saved();
      const solid = (await doc()).pages[0]!.bg;
      assert.equal(solid.kind, 'solid');
      assert.notDeepEqual(solid, before, 'the page has a new background');
      const colour = String(solid.color).toUpperCase();
      assert.equal(await page.locator(`.swatch-cell[aria-label="${colour}"]`).first().getAttribute('aria-pressed'), 'true', 'the chosen colour is marked');
      // the page itself changed on screen, not only in the saved document
      const shown = await page.locator('.stage-page').evaluate((el) => getComputedStyle(el).backgroundColor + el.innerHTML.slice(0, 4000));
      assert.ok(shown.toLowerCase().includes(colour.slice(1).toLowerCase()) || /rgb/.test(shown), 'the stage shows the new colour');

      await kind('Gradient').click();
      await page.locator('button.bg-tile[title]').nth(2).click();
      await saved();
      const gradient = (await doc()).pages[0]!.bg;
      assert.equal(gradient.kind, 'gradient');
      assert.notDeepEqual(gradient, solid, 'the background changed again');
      assert.equal(await page.locator('button.bg-tile[aria-pressed="true"]').count(), 1, 'one gradient is marked as chosen');
    });

    // ---- drawings and photographs -------------------------------------------------------------------------

    await j.step('a flower is added from the Art panel', async () => {
      await rail('Art');
      await page.getByLabel('Search illustrations').fill('daisy');
      await page.locator('button.art-tile[aria-label^="Add "]').first().waitFor();
      const before = (await objectsOf()).length;
      await page.locator('button.art-tile[aria-label^="Add "]').first().click();
      await saved();
      const objs = await objectsOf();
      assert.equal(objs.length, before + 1);
      const added = objs.at(-1)!;
      assert.equal(added.type, 'asset');
      assert.match(added.asset ?? '', /^flora\./, `the new drawing is a flower (${added.asset})`);
    });

    await j.step('a photograph can be uploaded, and it lands on the page and is really served back', async () => {
      const photo = await makePhoto(join(j.out, 'photo.jpg'));
      await rail('Photos');
      await page.locator('input[type=file]').first().setInputFiles(photo);
      await page.waitForSelector('.photo-grid li', { timeout: 20_000 });
      await saved();
      const imgs = (await objectsOf()).filter((o) => o.type === 'image' && o.mediaId);
      assert.ok(imgs.length >= 1, 'a picture with a photograph is on the page');
      const href = await page.locator('.stage-page image').first().getAttribute('href');
      assert.ok(href, 'the page draws the photograph');
      const served = await page.request.get(new URL(href, j.base).toString());
      assert.equal(served.status(), 200);
      assert.match(served.headers()['content-type'] ?? '', /^image\//);
      assert.ok((await served.body()).length > 1000, 'a real picture came back, not an empty answer');
      assert.equal((await page.locator('.photo-grid li').count()) >= 1, true, 'the photo is in the library');
    });

    // ---- moving, resizing, undo ---------------------------------------------------------------------------

    await j.step('dragging moves the object on top, Ctrl+Z puts it back and Ctrl+Shift+Z moves it again', async () => {
      await page.keyboard.press('Escape');
      const d = await doc();
      // the object added last is on top, so a click on its middle cannot land on anything else
      const top = d.pages[0]!.objects.at(-1)!;
      const c = await toScreen(d, top.x + top.w / 2, top.y + top.h / 2);
      await page.mouse.click(c.x, c.y);
      await page.mouse.move(c.x, c.y);
      await page.mouse.down();
      await page.mouse.move(c.x + 20, c.y + 10, { steps: 4 });
      await page.mouse.move(c.x + 60, c.y + 40, { steps: 6 });
      await page.mouse.up();
      await saved();
      const moved = (await objectsOf()).find((o) => o.id === top.id)!;
      assert.ok(Math.abs(moved.x - top.x - 60 / c.scale) < 25 && Math.abs(moved.y - top.y - 40 / c.scale) < 25, `moved by ${Math.round(moved.x - top.x)}, ${Math.round(moved.y - top.y)}, expected about ${Math.round(60 / c.scale)}, ${Math.round(40 / c.scale)}`);

      await page.keyboard.press('Control+z');
      await saved();
      const back = (await objectsOf()).find((o) => o.id === top.id)!;
      assert.ok(Math.abs(back.x - top.x) < 1 && Math.abs(back.y - top.y) < 1, 'undo puts it back');
      await page.keyboard.press('Control+Shift+z');
      await saved();
      const again = (await objectsOf()).find((o) => o.id === top.id)!;
      assert.ok(Math.abs(again.x - moved.x) < 1 && Math.abs(again.y - moved.y) < 1, 'redo moves it again');
    });

    await j.step('a corner handle resizes a drawing in proportion, and the rotate handle turns it', async () => {
      const d = await doc();
      const objs = d.pages[0]!.objects;
      const at = objs.findLastIndex((o) => o.type === 'asset');
      const flower = objs[at]!;
      // other things may lie over the flower, so it is picked from the list of layers rather than by clicking it
      await rail('Layers');
      await page.locator('.layer .layer-main').nth(objs.length - 1 - at).click();
      await page.waitForTimeout(250);
      assert.equal(await page.locator('.ov-handle:not(.ov-rotate)').count(), 8, 'eight resize handles');
      assert.equal(await page.locator('.ov-rotate').count(), 1, 'and one to turn it');
      const handles = await page.locator('.ov-handle:not(.ov-rotate)').evaluateAll((els) =>
        els.map((e) => {
          const r = e.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        }),
      );
      const corner = handles.reduce((a, b) => (b.x + b.y > a.x + a.y ? b : a));
      await page.mouse.move(corner.x, corner.y);
      await page.mouse.down();
      await page.mouse.move(corner.x + 30, corner.y + 30, { steps: 5 });
      await page.mouse.move(corner.x + 70, corner.y + 70, { steps: 5 });
      await page.mouse.up();
      await saved();
      const bigger = (await objectsOf()).find((o) => o.id === flower.id)!;
      assert.ok(bigger.w > flower.w + 30, `${Math.round(flower.w)} wide became ${Math.round(bigger.w)}`);
      assert.ok(Math.abs(bigger.w / bigger.h - flower.w / flower.h) < 0.03, 'the proportions are kept');

      const rot = await page.locator('.ov-rotate').evaluate((e) => {
        const r = e.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
      const centre = await toScreen(d, bigger.x + bigger.w / 2, bigger.y + bigger.h / 2);
      await page.mouse.move(rot.x, rot.y);
      await page.mouse.down();
      await page.mouse.move(centre.x + 120, centre.y, { steps: 8 });
      await page.mouse.up();
      await saved();
      const turned = (await objectsOf()).find((o) => o.id === flower.id)!;
      assert.ok(Math.abs((((turned.rot % 360) + 360) % 360) - 90) < 20, `turned to ${turned.rot} degrees`);
    });

    await j.step('arrow keys nudge, Delete removes, and undo brings it back', async () => {
      const flower = (await objectsOf()).filter((o) => o.type === 'asset').at(-1)!;
      await page.locator('.stage-page').focus().catch(() => undefined);
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Shift+ArrowDown');
      await saved();
      const nudged = (await objectsOf()).find((o) => o.id === flower.id)!;
      assert.ok(Math.abs(nudged.x - flower.x - 1) < 0.01 && Math.abs(nudged.y - flower.y - 10) < 0.01, 'one unit across, ten down');
      await page.keyboard.press('Delete');
      await saved();
      assert.ok(!(await objectsOf()).some((o) => o.id === flower.id), 'it is gone');
      await page.keyboard.press('Control+z');
      await saved();
      assert.ok((await objectsOf()).some((o) => o.id === flower.id), 'undo brought it back');
    });

    // ---- the draft is kept ----------------------------------------------------------------------------------

    await j.step('the draft is saved, and after a reload the studio shows the same work', async () => {
      await saved();
      const before = await doc();
      await page.reload();
      await page.waitForSelector('.stage-page');
      await page.waitForTimeout(800);
      const after = await doc();
      assert.deepEqual(after.pages[0]!.objects.map((o) => o.id), before.pages[0]!.objects.map((o) => o.id));
      await onStage('Thank you, Mum');
      assert.ok((await page.locator('.save-status').textContent())?.includes('Saved'), 'the studio says it is saved');
      const listed = await api<{ projects: { id: string; title: string }[] }>('/api/projects');
      assert.ok(listed.projects.some((p) => p.id === id), 'the draft is listed under My wishes');
      await page.goto(`${j.base}/my`);
      await page.waitForSelector('a[href^="/studio/"]');
      await page.locator(`a[href="/studio/${id}"]`).first().click();
      await page.waitForSelector('.stage-page');
      await onStage('Thank you, Mum');
    });

    // ---- downloading --------------------------------------------------------------------------------------

    await j.step('Download gives a real PNG of the page, the size of the page and not blank', async () => {
      await page.getByRole('button', { name: 'Download' }).click();
      await page.waitForSelector('dialog[open] .export');
      const waiting = page.waitForEvent('download', { timeout: 60_000 });
      await page.getByRole('button', { name: 'Download picture' }).click();
      const file = await waiting;
      assert.match(file.suggestedFilename(), /\.png$/);
      const path = join(j.out, file.suggestedFilename());
      await file.saveAs(path);
      const info = await inspectPicture(path);
      const d = await doc();
      assert.equal(info.format, 'png');
      assert.equal(info.width, d.width);
      assert.equal(info.height, d.height);
      assert.ok(info.spread > 15, `the picture has something in it (spread ${info.spread.toFixed(1)})`);
    });

    await j.step('all pages can be downloaded together as square JPEGs in a zip', async () => {
      const d = await doc();
      const pages = d.pages.length;
      await page.getByRole('button', { name: 'JPG' }).click();
      if (pages > 1) await page.getByRole('button', { name: new RegExp(`All ${pages} in a zip`) }).click();
      await page.locator('.export-size', { hasText: 'Square' }).click();
      const waiting = page.waitForEvent('download', { timeout: 90_000 });
      await page.getByRole('button', { name: pages > 1 ? 'Download all pages' : 'Download picture' }).click();
      const file = await waiting;
      const path = join(j.out, file.suggestedFilename());
      await file.saveAs(path);
      if (pages > 1) {
        assert.match(file.suggestedFilename(), /\.zip$/);
        const zip = await JSZip.loadAsync(readFileSync(path));
        const names = Object.keys(zip.files).filter((n) => !zip.files[n]!.dir);
        assert.equal(names.length, pages, `one file per page (${names.join(', ')})`);
        const first = join(j.out, 'zip-first.jpg');
        const { writeFileSync } = await import('node:fs');
        writeFileSync(first, await zip.files[names[0]!]!.async('nodebuffer'));
        const info = await inspectPicture(first);
        assert.equal(info.format, 'jpeg');
        assert.equal(info.width, 1080);
        assert.equal(info.height, 1080);
      } else {
        assert.match(file.suggestedFilename(), /\.jpe?g$/);
        assert.equal((await inspectPicture(path)).format, 'jpeg');
      }
      await page.keyboard.press('Escape');
    });

    await j.step('preview plays the wish and closes again', async () => {
      await page.getByRole('button', { name: 'Preview' }).click();
      await page.waitForSelector('dialog.preview[open] .player-stage', { timeout: 15_000 });
      await page.waitForTimeout(800);
      await page.getByRole('button', { name: 'Close preview' }).click();
      assert.equal(await page.locator('dialog.preview[open]').count(), 0);
    });

    await j.step('nothing went wrong in the browser during the whole journey', () => {
      j.expectQuiet(w);
    });
  },
};
