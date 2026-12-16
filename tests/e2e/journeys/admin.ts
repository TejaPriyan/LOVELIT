// The administrator's pages. An administrator cannot be made from the website (only from the command line, which
// the test stands in for), nobody else can open these pages or read their data or make the changes they make,
// and what an administrator does is written to a log: disabling and enabling people, taking a shared wish down,
// changing a price, giving and removing access.

import assert from 'node:assert/strict';
import { csrfOf, publishDraft, startFromTemplate, type Journey, type Watched } from '../harness.ts';
import { makeAdmin } from '../../integration/helpers.ts';

const MEMBER_PASSWORD = 'member-password-12';
const ADMIN_PASSWORD = 'an-admin-password-123';
const BOTANICAL = 'botanical-flower-pack';
const BOTANICAL_PRICE = 1900;

/** every address an administrator can read */
const ADMIN_READS = ['/api/admin/summary', '/api/admin/users', '/api/admin/publications', '/api/admin/products', '/api/admin/orders', '/api/admin/payment-events', '/api/admin/audit'];

const refused = (status: number): boolean => status === 401 || status === 403;

export const admin: Journey = {
  name: 'admin',
  async run(j) {
    const db = j.app.running.app.db;
    const stamp = Date.now();
    const adminEmail = `admin-${stamp}@example.test`;
    const memberEmail = `member-${stamp}@example.test`;
    await makeAdmin(j.app, adminEmail, ADMIN_PASSWORD);
    const adminPid = db.get<{ principal_id: string }>('SELECT principal_id FROM users WHERE email = ?', adminEmail)!.principal_id;

    // a member with a shared wish, made through the API in a browser of its own
    const member = await j.open();
    const guestToken = await (async () => {
      const r = await member.page.request.get(`${j.base}/api/session`);
      return ((await r.json()) as { csrf: string }).csrf;
    })();
    const reg = await member.page.request.post(`${j.base}/api/auth/register`, { data: { email: memberEmail, password: MEMBER_PASSWORD }, headers: { 'x-csrf-token': guestToken } });
    assert.equal(reg.status(), 200, 'the member registers');
    const memberPid = db.get<{ principal_id: string }>('SELECT principal_id FROM users WHERE email = ?', memberEmail)!.principal_id;
    const projectId = await startFromTemplate(member, j.base, 'blooming-garden');
    const wish = await publishDraft(member, j.base, projectId);

    const boss = await j.open();
    const { page } = boss;
    const tab = (name: string) => page.locator('.admin-tabs').getByRole('link', { name });
    const priceOnShelf = async (w: Watched): Promise<number> => {
      const r = await w.page.request.get(`${j.base}/api/shop/products`);
      const products = ((await r.json()) as { products: { id: string; pricePaise: number }[] }).products;
      return products.find((p) => p.id === BOTANICAL)!.pricePaise;
    };

    try {
      // ---- who may come in -----------------------------------------------------------------------------

      await j.step('a visitor is told the area is for administrators and is shown no figures', async () => {
        await page.goto(`${j.base}/admin`);
        await page.waitForSelector('h1');
        assert.match(await page.locator('h1').innerText(), /administrators/);
        assert.equal(await page.locator('.admin-facts').count(), 0, 'no figures are on the page');
        assert.equal(await page.locator('.admin-tabs').count(), 0, 'and none of the administration sections');
      });

      await j.step('no administrator address answers a visitor, a guest or a member, and none of their changes can be made', async () => {
        const visitor = await j.open();
        const guest = await j.open();
        // the visitor has no session at all; the guest has one and a valid anti-forgery token, which is not enough
        for (const path of ADMIN_READS) {
          const r = await visitor.page.request.get(`${j.base}${path}`);
          assert.ok(refused(r.status()), `${path} answered ${r.status()} to a visitor`);
        }
        const guestToken2 = await csrfOf(guest, j.base);
        const memberToken = await csrfOf(member, j.base);
        const people = [
          { who: 'a guest', w: guest, token: guestToken2 },
          { who: 'a member', w: member, token: memberToken },
        ];
        for (const { who, w, token } of people) {
          for (const path of ADMIN_READS) {
            const r = await w.page.request.get(`${j.base}${path}`);
            assert.ok(refused(r.status()), `${path} answered ${r.status()} to ${who}`);
            assert.ok(!(await r.text()).includes(memberEmail), `${path} told ${who} an email address`);
          }
          const headers = { 'x-csrf-token': token };
          const attempts = [
            await w.page.request.patch(`${j.base}/api/admin/products/${BOTANICAL}`, { data: { pricePaise: 1 }, headers }),
            await w.page.request.post(`${j.base}/api/admin/publications/${wish.id}/takedown`, { data: { reason: 'Not yours to take down' }, headers }),
            await w.page.request.post(`${j.base}/api/admin/users/${memberPid}/disable`, { headers }),
            await w.page.request.post(`${j.base}/api/admin/entitlements`, { data: { email: memberEmail, collectionId: 'vintage-envelopes' }, headers }),
            await w.page.request.post(`${j.base}/api/admin/entitlements/revoke`, { data: { email: memberEmail, collectionId: 'vintage-envelopes' }, headers }),
          ];
          attempts.forEach((r, i) => assert.ok(refused(r.status()), `change ${i + 1} answered ${r.status()} to ${who}`));
        }
        // and none of those attempts did anything
        assert.equal(await priceOnShelf(visitor), BOTANICAL_PRICE, 'the price is as it was');
        assert.equal((await visitor.page.request.get(`${j.base}/api/public/${wish.publicId}`)).status(), 200, 'the shared wish still opens');
        assert.equal((await member.page.request.get(`${j.base}/api/projects/${projectId}`)).status(), 200, 'the member is still signed in');
        const lib = (await (await member.page.request.get(`${j.base}/api/library`)).json()) as { collections: unknown[] };
        assert.deepEqual(lib.collections, [], 'nothing was given to the member');
      });

      await j.step('an administrator signs in through the page and lands on a summary that says payments are simulated', async () => {
        await page.goto(`${j.base}/sign-in?next=/admin`);
        await page.fill('#si-email', adminEmail);
        await page.fill('#si-password', ADMIN_PASSWORD);
        await page.getByRole('button', { name: 'Sign in' }).click();
        await page.waitForURL((u) => u.pathname === '/admin');
        await page.waitForSelector('.admin-facts');
        assert.ok((await page.locator('.admin-facts > div').count()) >= 12, 'the summary lists its facts');
        assert.equal(await page.locator('text=Payments are simulated').count(), 1);
        // this server has no seller details set, and the summary says so instead of leaving a placeholder on receipts unnoticed
        const sellerNotice = page.locator('.notice', { hasText: 'placeholder seller details' });
        assert.equal(await sellerNotice.count(), 1);
        assert.match(await sellerNotice.innerText(), /MERCHANT_NAME and MERCHANT_ADDRESS/);
        assert.equal(await page.locator('.admin-tabs a').count(), 5, 'five sections');
      });

      await j.step('an administrator\'s own requests need the anti-forgery token too, so another site cannot act for them', async () => {
        const none = await page.request.patch(`${j.base}/api/admin/products/${BOTANICAL}`, { data: { pricePaise: 1 } });
        assert.equal(none.status(), 403, 'without a token');
        const wrong = await page.request.patch(`${j.base}/api/admin/products/${BOTANICAL}`, { data: { pricePaise: 1 }, headers: { 'x-csrf-token': 'not-the-token' } });
        assert.equal(wrong.status(), 403, 'with the wrong token');
        assert.equal(await priceOnShelf(boss), BOTANICAL_PRICE, 'the price did not move');
      });

      // ---- people ------------------------------------------------------------------------------------------

      await j.step('disabling a member signs them out and stops them signing in, and leaves their shared link alone; enabling undoes it', async () => {
        await tab('People').click();
        await page.waitForSelector('.table');
        await page.fill('#adm-q', memberEmail);
        await page.getByRole('button', { name: 'Search' }).click();
        await page.waitForSelector(`td:has-text("${memberEmail}")`);
        await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 1);

        await page.getByRole('button', { name: 'Disable' }).click();
        await page.locator('dialog[open]').getByRole('button', { name: 'Disable account' }).click();
        await page.waitForSelector('.badge-danger:has-text("Disabled")');

        const stillIn = await member.page.request.get(`${j.base}/api/projects/${projectId}`);
        assert.ok(refused(stillIn.status()) || stillIn.status() === 404, `the member's open session ended (${stillIn.status()})`);
        const stranger = await j.open();
        const sc = await csrfOf(stranger, j.base);
        const blocked = await stranger.page.request.post(`${j.base}/api/auth/login`, { data: { email: memberEmail, password: MEMBER_PASSWORD }, headers: { 'x-csrf-token': sc } });
        assert.ok(refused(blocked.status()), `a disabled member cannot sign in (${blocked.status()})`);
        assert.equal((await stranger.page.request.get(`${j.base}/api/public/${wish.publicId}`)).status(), 200, 'their shared link is not touched by disabling the account');

        await page.getByRole('button', { name: 'Enable' }).click();
        await page.waitForSelector('.badge-success:has-text("Active")');
      });

      await j.step('an administrator cannot disable their own account', async () => {
        boss.allow(409, `/api/admin/users/${adminPid}/disable`);
        await page.fill('#adm-q', adminEmail);
        await page.getByRole('button', { name: 'Search' }).click();
        await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 1);
        await page.waitForSelector(`td:has-text("${adminEmail}")`);
        await page.getByRole('button', { name: 'Disable' }).click();
        await page.locator('dialog[open]').getByRole('button', { name: 'Disable account' }).click();
        await page.waitForSelector('text=You cannot disable your own account');
        assert.equal(await page.locator('.badge-danger:has-text("Disabled")').count(), 0, 'the account is still active');
      });

      // ---- shared wishes -------------------------------------------------------------------------------------

      await j.step('taking a wish down needs a reason, ends the link at once and shows the reason', async () => {
        await tab('Shared wishes').click();
        const row = page.locator('tbody tr', { hasText: memberEmail }).first();
        await row.waitFor();
        const title = (await row.locator('td').first().innerText()).trim();
        await row.getByRole('button', { name: 'Take down' }).click();
        await page.waitForSelector('dialog[open] #adm-reason');
        assert.equal(await page.locator('dialog[open]').getByRole('button', { name: 'Take down' }).isDisabled(), true, 'a reason is required');
        await page.fill('#adm-reason', 'Breaks the rules');
        await page.locator('dialog[open]').getByRole('button', { name: 'Take down' }).click();
        await page.waitForSelector('.badge-danger:has-text("Taken down")');

        const visitor = await j.open();
        visitor.allow(410, `/w/${wish.publicId}`);
        const api = await visitor.page.request.get(`${j.base}/api/public/${wish.publicId}`);
        assert.equal(api.status(), 410, 'the link answers "gone"');
        assert.ok(!(await api.text()).includes(title) || title.length < 6, 'and its answer does not carry the wish');
        const html = await visitor.page.request.get(`${j.base}/w/${wish.publicId}`);
        assert.equal(html.status(), 410, 'the page answers "gone" too');
        assert.ok(title.length < 6 || !(await html.text()).includes(title), 'and carries nothing of the wish');
        await page.waitForFunction((e) => [...document.querySelectorAll('tbody tr')].some((tr) => tr.textContent?.includes(e) && tr.textContent.includes('Breaks the rules')), memberEmail);
        // an administrator cannot take down what is already down
        assert.equal(await row.getByRole('button', { name: 'Take down' }).count(), 0, 'no second takedown is offered');
      });

      // ---- the shop ------------------------------------------------------------------------------------------

      await j.step('changing a price here changes what the shop sells it for, and putting it back restores it', async () => {
        await tab('Shop').click();
        await page.waitForSelector('#adm-products');
        await page.waitForSelector('tbody tr');
        await page.locator('tr', { hasText: 'Botanical flower pack' }).getByRole('button', { name: 'Edit' }).click();
        await page.waitForSelector('dialog[open] #pr-price');
        await page.fill('#pr-price', '21.50');
        await page.locator('dialog[open]').getByRole('button', { name: 'Save' }).click();
        await page.waitForSelector('text=₹21.50');
        assert.equal(await priceOnShelf(member), 2150, 'the shop sells it for the new price');

        await page.locator('tr', { hasText: 'Botanical flower pack' }).getByRole('button', { name: 'Edit' }).click();
        await page.waitForSelector('dialog[open] #pr-price');
        await page.fill('#pr-price', '19');
        await page.locator('dialog[open]').getByRole('button', { name: 'Save' }).click();
        await page.waitForSelector('tr:has-text("Botanical flower pack"):has-text("₹19")');
        assert.equal(await priceOnShelf(member), BOTANICAL_PRICE, 'and back to what it was');
      });

      await j.step('access to a pack can be given to a person and taken away again', async () => {
        await page.fill('#ac-email', memberEmail);
        await page.selectOption('#ac-collection', 'botanical-flowers');
        await page.getByRole('button', { name: 'Give access' }).click();
        await page.waitForSelector('text=Access given');

        const reader = await j.open();
        const rc = await csrfOf(reader, j.base);
        const login = await reader.page.request.post(`${j.base}/api/auth/login`, { data: { email: memberEmail, password: MEMBER_PASSWORD }, headers: { 'x-csrf-token': rc } });
        assert.equal(login.status(), 200, 'the member can sign in again after being enabled');
        const lib = (await (await reader.page.request.get(`${j.base}/api/library`)).json()) as { collections: { id: string; source: string }[] };
        assert.ok(lib.collections.some((c) => c.id === 'botanical-flowers' && c.source === 'admin'), 'the pack is theirs, marked as given by an administrator');

        await page.getByRole('button', { name: 'Remove access' }).click();
        await page.waitForSelector('text=Access removed');
        const after = (await (await reader.page.request.get(`${j.base}/api/library`)).json()) as { collections: unknown[] };
        assert.deepEqual(after.collections, [], 'and it is gone again');
      });

      // ---- the record ----------------------------------------------------------------------------------------

      await j.step('the activity log lists what was just done and who did it, and keeps no address or password', async () => {
        await tab('Activity').click();
        await page.waitForSelector('tbody tr');
        const text = await page.locator('table').innerText();
        for (const action of ['admin.publication_takedown', 'admin.product_updated', 'admin.entitlement_granted', 'admin.entitlement_revoked', 'admin.user_disabled', 'admin.user_enabled']) {
          assert.ok(text.includes(action), `the log shows ${action}`);
        }
        const raw = await page.request.get(`${j.base}/api/admin/audit?limit=100`);
        const body = await raw.text();
        const entries = (JSON.parse(body) as { entries: { action: string; actorId: string | null; actorRole: string | null }[] }).entries;
        // Exactly the seven changes this journey made, each with the administrator's name on it. The refused
        // attempts (a visitor, a guest, a member, a missing token, disabling oneself) changed nothing, so they
        // left no entry that says something was changed.
        const changes = entries.filter((e) => e.action.startsWith('admin.'));
        assert.deepEqual(
          changes.map((e) => e.action).sort(),
          ['admin.entitlement_granted', 'admin.entitlement_revoked', 'admin.product_updated', 'admin.product_updated', 'admin.publication_takedown', 'admin.user_disabled', 'admin.user_enabled'],
        );
        for (const e of changes) {
          assert.equal(e.actorRole, 'admin', `${e.action} says an administrator did it`);
          assert.equal(e.actorId, adminPid, `${e.action} says which administrator`);
        }
        assert.ok(!body.includes('127.0.0.1') && !body.includes('::ffff:'), 'no network address is kept');
        assert.ok(!body.includes(MEMBER_PASSWORD) && !body.includes(ADMIN_PASSWORD), 'no password is in the log');
      });

      await j.step('the administrator pages fit a phone without the page scrolling sideways', async () => {
        const phone = await j.open({ phone: true });
        await phone.page.goto(`${j.base}/sign-in?next=/admin`);
        await phone.page.fill('#si-email', adminEmail);
        await phone.page.fill('#si-password', ADMIN_PASSWORD);
        await phone.page.getByRole('button', { name: 'Sign in' }).click();
        await phone.page.waitForURL((u) => u.pathname === '/admin');
        for (const q of ['', '?tab=people', '?tab=wishes', '?tab=shop', '?tab=activity']) {
          await phone.page.goto(`${j.base}/admin${q}`);
          await phone.page.waitForSelector('.admin-tabs');
          await phone.page.waitForSelector('table, .admin-facts');
          await phone.page.waitForTimeout(300);
          const wide = await phone.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          assert.ok(wide <= 1, `/admin${q} is ${wide}px wider than a 390 px screen`);
        }
        j.expectQuiet(phone);
      });

      await j.step('nothing unexpected went wrong in the administrator\'s browser', () => {
        j.expectQuiet(boss);
      });
    } finally {
      // whatever happened above, the next journey meets the shop as the seed left it
      db.run('UPDATE products SET price_paise = ? WHERE id = ?', BOTANICAL_PRICE, BOTANICAL);
    }
  },
};
