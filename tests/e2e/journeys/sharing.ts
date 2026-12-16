// Sharing a wish and receiving one: publish, copy the link, read the QR code back, open the link as a stranger in
// a separate browser, keep edits private until they are published, turn the link off and on, turn it off for good,
// and then the recipient's side: opening a sealed letter and turning the pages of a scrapbook on a phone.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { publishDraft, skip, startFromTemplate, type Journey, type Watched } from '../harness.ts';

const DECODER = ['import sys, cv2', 'img = cv2.imread(sys.argv[1], cv2.IMREAD_GRAYSCALE)', 'text, pts, _ = cv2.QRCodeDetector().detectAndDecode(img)', 'sys.stdout.write(text)'].join('\n');
const haveDecoder = (): boolean => spawnSync('python3', ['-I', '-c', 'import cv2'], { encoding: 'utf8' }).status === 0;

/** Every wrapped line of a text is a drawing of its own; read them back in order. */
const wordsOn = (w: Watched, scope: string): Promise<string> =>
  w.page.evaluate((sel) => [...document.querySelectorAll(`${sel} text`)].map((t) => t.textContent).join(' ').replace(/\s+/g, ' '), scope);

export const sharing: Journey = {
  name: 'sharing',
  async run(j) {
    const owner = await j.open({ viewport: { width: 1440, height: 900 } });
    await owner.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: j.base });
    const stranger = await j.open();
    // a link that is off answers 410 and a picture that is gone answers 404; the journey looks for those on purpose
    stranger.allow(410, '/api/public/');
    stranger.allow(410, '/w/'); // the page of a link that is off is itself answered 410
    stranger.allow(404, '/preview.jpg');
    stranger.allow(410, '/preview.jpg');
    const op = owner.page;
    const sp = stranger.page;
    let link = '';
    let publicId = '';

    const saved = async () => {
      await op.waitForTimeout(150);
      await op.waitForFunction(() => /Saved/.test(document.querySelector('.save-status')?.textContent ?? ''), null, { timeout: 10_000 });
    };
    const openShare = async () => {
      await op.getByRole('button', { name: 'Share' }).click();
      await op.waitForSelector('dialog[open] .share');
    };
    const closeShare = async () => {
      await op.keyboard.press('Escape');
      await op.waitForFunction(() => document.querySelector('dialog[open]') === null);
    };
    const strangerSees = async () => {
      await sp.goto(link);
      await sp.waitForSelector('.player-stage', { timeout: 15_000 });
      await sp.waitForTimeout(500);
    };

    // ---- publishing ---------------------------------------------------------------------------------------

    await j.step('a new wish is private: the Share dialog says so', async () => {
      await op.goto(`${j.base}/templates/blooming-garden`);
      await op.getByRole('button', { name: 'Use this template' }).click();
      await op.waitForURL(/\/studio\/prj_/);
      await op.waitForSelector('.stage-page');
      await op.waitForTimeout(1000);
      await openShare();
      assert.match((await op.locator('.share').textContent()) ?? '', /This wish is private/);
      assert.equal(await op.locator('.share-live').count(), 0, 'no link exists yet');
    });

    await j.step('Publish gives a /w/ link with a long unguessable id, and Copy link puts exactly that on the clipboard', async () => {
      await op.getByRole('button', { name: 'Publish', exact: true }).click();
      await op.waitForSelector('.share-live', { timeout: 30_000 });
      link = await op.locator('#share-link').inputValue();
      const m = /^http:\/\/127\.0\.0\.1:\d+\/w\/([A-Za-z0-9_-]{16,})$/.exec(link);
      assert.ok(m, `the link looks like ${link}`);
      publicId = m[1]!;
      await op.getByRole('button', { name: 'Copy link' }).click();
      await op.waitForTimeout(300);
      assert.equal(await op.evaluate(() => navigator.clipboard.readText()), link);
    });

    await j.step('the QR code is made from the real link: a separate decoder reads it back as exactly that address', async () => {
      if (!haveDecoder()) skip('OpenCV is not installed here (python3 -c "import cv2" fails), so the QR image cannot be read back');
      await op.waitForFunction(() => {
        const img = document.querySelector<HTMLImageElement>('.share-qr img');
        return Boolean(img && img.complete && img.naturalWidth > 0);
      });
      const href = await op.locator('.share-qr a').first().getAttribute('href');
      assert.ok(href, 'there is a download link for the code');
      const png = await op.request.get(new URL(href, j.base).toString());
      assert.equal(png.status(), 200);
      assert.match(png.headers()['content-type'] ?? '', /image\/png/);
      const file = join(j.out, 'qr.png');
      writeFileSync(file, await png.body());
      const r = spawnSync('python3', ['-I', '-c', DECODER, file], { encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, link, 'the code says the address of the published wish');
    });

    await j.step('a stranger in a separate browser opens the link and sees the wish, and the page gives them no way into the owner\'s work', async () => {
      await strangerSees();
      assert.match(await wordsOn(stranger, '.player-stage'), /With thanks/);
      assert.match(await sp.title(), /thanks|wish/i);
      assert.equal((await stranger.ctx.cookies()).length, 0, 'opening a link sets no cookie');
      const drafts = await sp.request.get(`${j.base}/api/projects`);
      assert.equal(drafts.status(), 401, 'the stranger has no session and no drafts');
    });

    await j.step('the link carries a title, a description and a picture for when it is sent in a message', async () => {
      const html = await (await sp.request.get(link)).text();
      assert.match(html, /<meta property="og:title" content="[^"]+"/);
      assert.match(html, /<meta property="og:description" content="[^"]+"/);
      assert.ok(html.includes(`<meta property="og:image" content="${link}/preview.jpg"`), 'the picture is at the link\'s own address');
      assert.match(html, /<meta name="twitter:card" content="summary_large_image"/);
      const pic = await sp.request.get(`${link}/preview.jpg`);
      assert.equal(pic.status(), 200);
      assert.match(pic.headers()['content-type'] ?? '', /image\/jpeg/);
      assert.equal(pic.headers()['x-robots-tag'] === undefined || /noindex/.test(pic.headers()['x-robots-tag']!), true);
    });

    await j.step('edits stay private until they are published: the stranger keeps seeing the published words until Publish changes', async () => {
      await closeShare();
      const box = (await op.locator('.stage-page').boundingBox())!;
      const doc = (await (await op.request.get(`${j.base}/api/projects/${op.url().split('/studio/')[1]}`)).json()).doc as { width: number; pages: { objects: { type: string; text?: string; x: number; y: number; w: number; h: number }[] }[] };
      const heading = doc.pages[0]!.objects.find((o) => o.type === 'text' && /thanks/i.test(o.text ?? ''))!;
      const scale = box.width / doc.width;
      const cx = box.x + (heading.x + heading.w / 2) * scale;
      const cy = box.y + (heading.y + heading.h / 2) * scale;
      await op.mouse.dblclick(cx, cy);
      await op.locator('textarea.inline-text').waitFor();
      await op.keyboard.press('Control+a');
      await op.keyboard.type('Only for me');
      await op.keyboard.press('Escape');
      await saved();
      await strangerSees();
      const before = await wordsOn(stranger, '.player-stage');
      assert.match(before, /With thanks/, 'still the published words');
      assert.ok(!before.includes('Only for me'), 'the unpublished edit is not visible');

      await openShare();
      await op.getByRole('button', { name: 'Publish changes' }).click();
      await op.waitForFunction(() => !/Publishing/.test(document.querySelector('.share-actions')?.textContent ?? ''), null, { timeout: 30_000 });
      await op.waitForTimeout(500);
      await closeShare();
      await strangerSees();
      const after = await wordsOn(stranger, '.player-stage');
      assert.ok(after.includes('Only for me'), `now the new words are shown (${after.slice(0, 80)})`);
    });

    // ---- turning the link off ---------------------------------------------------------------------------------

    await j.step('Unpublish turns the link off: the stranger sees a plain notice and none of the wish', async () => {
      await openShare();
      await op.getByRole('button', { name: 'Unpublish', exact: true }).click();
      await op.waitForFunction(() => !document.querySelector('.share-live'), null, { timeout: 15_000 });
      await sp.reload();
      await sp.getByRole('heading', { name: 'This wish is not shared right now' }).waitFor();
      const body = (await sp.locator('body').innerText()).replace(/\s+/g, ' ');
      assert.ok(!/Only for me|With thanks/.test(body), 'the words of the wish are not on the page');
      assert.equal(await sp.locator('.player-stage').count(), 0);
      assert.equal((await sp.request.get(`${j.base}/api/public/${publicId}`)).status(), 410);
      const html = await (await sp.request.get(link)).text();
      assert.ok(!html.includes('og:title'), 'a link that is off gives message previews nothing to show');
      assert.ok(!/Only for me|With thanks/.test(html), 'and none of the words either');
      const pic = await sp.request.get(`${link}/preview.jpg`);
      assert.ok(pic.status() === 404 || pic.status() === 410, `the picture is not served (${pic.status()})`);
    });

    await j.step('publishing again turns the same link back on', async () => {
      await op.getByRole('button', { name: 'Publish', exact: true }).click();
      await op.waitForSelector('.share-live', { timeout: 30_000 });
      assert.equal(await op.locator('#share-link').inputValue(), link, 'the same address');
      await strangerSees();
      assert.ok((await wordsOn(stranger, '.player-stage')).includes('Only for me'));
    });

    await j.step('turning the link off for good keeps it off, and a link made afterwards is a different address', async () => {
      await op.locator('.share-more summary').click();
      await op.getByRole('button', { name: 'Turn this link off for good' }).click();
      await op.locator('dialog[open]').filter({ hasText: 'Turn it off' }).last().getByRole('button', { name: 'Turn it off' }).click();
      await op.waitForFunction(() => !document.querySelector('.share-live'), null, { timeout: 15_000 });
      await sp.reload();
      await sp.getByRole('heading', { name: 'This link has been turned off' }).waitFor();
      assert.ok(!/Only for me/.test(await sp.locator('body').innerText()));
      assert.equal((await sp.request.get(`${j.base}/api/public/${publicId}`)).status(), 410);

      await op.getByRole('button', { name: 'Publish', exact: true }).click();
      await op.waitForSelector('.share-live', { timeout: 30_000 });
      const fresh = await op.locator('#share-link').inputValue();
      assert.notEqual(fresh, link, 'a new address');
      assert.equal((await sp.request.get(`${j.base}/api/public/${publicId}`)).status(), 410, 'the old address stays off');
      assert.equal((await sp.request.get(fresh.replace(/^https?:\/\/[^/]+/, j.base).replace('/w/', '/api/public/'))).status(), 200, 'the new one works');
      await closeShare();
    });

    // ---- the recipient's side --------------------------------------------------------------------------------

    await j.step('a sealed letter shows its envelope, opens on request with a way to skip, and then can be read', async () => {
      const maker = await j.open();
      const id = await startFromTemplate(maker, j.base, 'vintage-love-letter');
      const pub = await publishDraft(maker, j.base, id);
      const reader = await j.open({ viewport: { width: 1280, height: 860 } });
      await reader.page.goto(`${j.base}/w/${pub.publicId}`);
      await reader.page.waitForSelector('.player-stage', { timeout: 15_000 });
      const open = reader.page.getByRole('button', { name: 'Open the letter' });
      await open.waitFor();
      assert.equal(await reader.page.locator('.player').getAttribute('data-phase'), 'sealed');
      await open.click();
      await reader.page.getByRole('button', { name: 'Skip the animation' }).waitFor({ timeout: 5000 });
      await reader.page.waitForFunction(() => document.querySelector('.player')?.getAttribute('data-phase') === 'reading', null, { timeout: 20_000 });
      assert.match(await wordsOn(reader, '.player-stage'), /My dearest/);
      j.expectQuiet(reader);
    });

    await j.step('skipping the opening goes straight to the letter', async () => {
      const maker = await j.open();
      const id = await startFromTemplate(maker, j.base, 'midnight-constellation');
      const pub = await publishDraft(maker, j.base, id);
      const reader = await j.open({ viewport: { width: 1280, height: 860 } });
      await reader.page.goto(`${j.base}/w/${pub.publicId}`);
      await reader.page.getByRole('button', { name: 'Open the letter' }).click();
      await reader.page.getByRole('button', { name: 'Skip the animation' }).click();
      await reader.page.waitForFunction(() => document.querySelector('.player')?.getAttribute('data-phase') === 'reading', null, { timeout: 3000 });
      assert.match(await wordsOn(reader, '.player-stage'), /Under the same sky/);
    });

    await j.step('a scrapbook on a phone turns pages by button, by arrow keys and by swiping, and stops at the ends', async () => {
      const maker = await j.open();
      const id = await startFromTemplate(maker, j.base, 'cozy-storybook');
      const pub = await publishDraft(maker, j.base, id);
      const phone = await j.open({ phone: true, viewport: { width: 390, height: 780 } });
      await phone.page.goto(`${j.base}/w/${pub.publicId}`);
      await phone.page.waitForSelector('.player-stage');
      await phone.page.waitForTimeout(2500);
      const count = async () => ((await phone.page.locator('.player-count').textContent()) ?? '').trim();
      const first = await count();
      assert.match(first, /^1\b.*\d/, `starts on page 1 (${first})`);
      const turn = async (n: string, act: () => Promise<void>) => {
        const before = await count();
        await act();
        await phone.page.waitForFunction((b) => document.querySelector('.player-count')?.textContent?.trim() !== b, before, { timeout: 5000 }).catch(() => undefined);
        await phone.page.waitForTimeout(1500);
        return `${n}: ${await count()}`;
      };
      const seen: string[] = [first];
      seen.push(await turn('next', () => phone.page.getByRole('button', { name: 'Next page' }).click()));
      assert.match(seen[1]!, /next: 2\b/, seen.join(' | '));
      seen.push(await turn('ArrowRight', () => phone.page.keyboard.press('ArrowRight')));
      assert.match(seen[2]!, /ArrowRight: 3\b/, seen.join(' | '));
      seen.push(await turn('ArrowLeft', () => phone.page.keyboard.press('ArrowLeft')));
      assert.match(seen[3]!, /ArrowLeft: 2\b/, seen.join(' | '));
      const cdp = await phone.ctx.newCDPSession(phone.page);
      const swipe = async (x0: number, x1: number, y = 380) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
        for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / 6, y }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      seen.push(await turn('swipe left', () => swipe(300, 60)));
      assert.match(seen[4]!, /swipe left: 3\b/, seen.join(' | '));
      seen.push(await turn('swipe right', () => swipe(60, 320)));
      assert.match(seen[5]!, /swipe right: 2\b/, seen.join(' | '));
      await phone.page.keyboard.press('End');
      await phone.page.waitForTimeout(1800);
      assert.equal(await phone.page.getByRole('button', { name: 'Next page' }).isDisabled(), true, 'there is nothing after the last page');
      await phone.page.keyboard.press('Home');
      await phone.page.waitForTimeout(1800);
      assert.equal(await phone.page.getByRole('button', { name: 'Previous page' }).isDisabled(), true, 'nothing before the first');
      const over = await phone.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      assert.equal(over, false, 'no sideways scroll on a phone');
      j.expectQuiet(phone);
    });

    await j.step('nothing unexpected went wrong in the owner\'s and the stranger\'s browsers', () => {
      j.expectQuiet(owner, stranger);
    });
  },
};
