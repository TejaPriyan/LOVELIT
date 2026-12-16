// Accounts: signing in goes wrong in the right ways, a guest's work follows them into a new account, sign-in only
// ever returns to this site, the account page changes what it says it changes, and deleting an account really
// deletes it. Also the forms themselves: labelled, with the right autocomplete hints, and usable on a phone.

import assert from 'node:assert/strict';
import { csrfOf, type Journey } from '../harness.ts';

const PASSWORD = 'a-long-test-password-1';
const NEXT_PASSWORD = 'another-long-password-2';

export const accounts: Journey = {
  name: 'accounts',
  async run(j) {
    const w = await j.open();
    const { page } = w;
    // wrong credentials, a refused password and a refused deletion each answer with an error on purpose
    w.allow(401, '/api/auth/login');
    w.allow(400, '/api/auth/register');
    w.allow(400, '/api/auth/password');
    w.allow(401, '/api/auth/password');
    w.allow(400, '/api/account/delete');
    w.allow(401, '/api/account/delete');
    w.allow(403, '/api/account/delete');
    w.allow(429, '/api/auth/');
    const email = `acct-${Date.now()}@example.test`;
    let draftId = '';

    const nameInHeader = () => page.locator('.account-button').innerText();
    const signOut = async () => {
      await page.locator('.account-button').click();
      await page.getByRole('menuitem', { name: 'Sign out' }).click();
      await page.getByRole('link', { name: 'Sign in' }).first().waitFor();
    };

    await j.step('the sign-in form is labelled and says which kind of thing goes in each box', async () => {
      await page.goto(`${j.base}/sign-in`);
      await page.waitForSelector('form');
      for (const [id, auto] of [
        ['#si-email', 'email'],
        ['#si-password', 'current-password'],
      ] as const) {
        assert.equal(await page.locator(id).getAttribute('autocomplete'), auto, id);
        const label = await page.locator(`label[for="${id.slice(1)}"]`).count();
        assert.equal(label, 1, `${id} has a label`);
      }
      assert.equal(await page.locator('#si-password').getAttribute('type'), 'password');
      await page.getByLabel('Show password').check();
      assert.equal(await page.locator('#si-password').getAttribute('type'), 'text', 'the password can be shown');
      await page.getByLabel('Show password').uncheck();
      assert.equal(await page.locator('#si-password').getAttribute('type'), 'password');
    });

    await j.step('a wrong password and an unknown email get the same plain answer, so nobody can tell which accounts exist', async () => {
      const messages: string[] = [];
      for (const [mail, pass] of [
        ['nobody@example.test', 'not-the-password'],
        [email, 'not-the-password'],
      ] as const) {
        await page.fill('#si-email', mail);
        await page.fill('#si-password', pass);
        await page.getByRole('button', { name: 'Sign in' }).click();
        await page.waitForSelector('.form-error');
        messages.push((await page.locator('.form-error').innerText()).trim());
      }
      assert.match(messages[0]!, /do not match/);
      assert.equal(messages[0], messages[1]);
    });

    await j.step('a guest makes a wish, then registers: a common password is refused with advice, a good one is accepted', async () => {
      await page.goto(`${j.base}/templates/blooming-garden`);
      await page.getByRole('button', { name: 'Use this template' }).click();
      await page.waitForURL(/\/studio\/prj_/);
      draftId = page.url().split('/studio/')[1]!;
      await page.waitForSelector('.stage-page');
      await page.waitForTimeout(800);

      await page.goto(`${j.base}/register`);
      assert.equal(await page.locator('#rg-password').getAttribute('autocomplete'), 'new-password');
      await page.fill('#rg-name', 'Asha');
      await page.fill('#rg-email', email);
      await page.fill('#rg-password', 'password');
      await page.getByRole('button', { name: 'Create account' }).click();
      await page.waitForSelector('.form-error');
      assert.match(await page.locator('.form-error').innerText(), /too common/);
      await page.fill('#rg-password', PASSWORD);
      await page.getByRole('button', { name: 'Create account' }).click();
      await page.waitForURL(/\/my$/);
      await page.waitForSelector('.account-button');
      assert.match(await nameInHeader(), /Asha/);
    });

    await j.step('the wish the guest made is still theirs after registering', async () => {
      await page.waitForSelector(`a[href="/studio/${draftId}"]`);
      const r = await page.request.get(`${j.base}/api/projects/${draftId}`);
      assert.equal(r.status(), 200, 'the draft opens for the same person under their account');
    });

    await j.step('signing out leaves the work private; the next visitor of this browser cannot open it', async () => {
      await signOut();
      const session = (await (await page.request.get(`${j.base}/api/session?peek=1`)).json()) as { user: { kind: string; email: string | null } | null };
      assert.ok(session.user === null || (session.user.kind === 'guest' && session.user.email === null), 'nobody is signed in: at most a new, empty guest');
      const r = await page.request.get(`${j.base}/api/projects/${draftId}`);
      assert.ok(r.status() === 401 || r.status() === 404, `the draft is not reachable (${r.status()})`);
    });

    await j.step('signing in returns to the page that asked for it, but never to another site', async () => {
      // the sign-in limit counts every attempt for an email (8 in 10 minutes), so this step keeps its attempts few;
      // the full list of hostile addresses is in the unit tests of safeNext
      await page.goto(`${j.base}/sign-in?next=/cart`);
      await page.fill('#si-email', email);
      await page.fill('#si-password', PASSWORD);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.waitForURL(/\/cart$/);
      await signOut();
      for (const hostile of ['//evil.example', 'https://evil.example/x']) {
        await page.goto(`${j.base}/sign-in?next=${encodeURIComponent(hostile)}`);
        await page.fill('#si-email', email);
        await page.fill('#si-password', PASSWORD);
        await page.getByRole('button', { name: 'Sign in' }).click();
        await page.waitForURL(/\/my$/, { timeout: 10_000 });
        assert.equal(new URL(page.url()).origin, j.base, `${hostile} stayed on this site`);
        if (hostile !== 'https://evil.example/x') await signOut();
      }
      // being signed in already is not an error: the page says so instead of asking again
      await page.goto(`${j.base}/sign-in`);
      await page.getByRole('heading', { name: 'You are signed in' }).waitFor();
      assert.match(await page.locator('main').innerText(), new RegExp(`signed in as ${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    });

    await j.step('the account page saves the name, and the header shows it', async () => {
      await page.goto(`${j.base}/account`);
      await page.waitForSelector('#ac-name');
      await page.fill('#ac-name', 'Asha K');
      await page.getByRole('button', { name: 'Save' }).click();
      await page.waitForSelector('text=Saved');
      await page.waitForFunction(() => document.querySelector('.account-button')?.textContent?.includes('Asha K'));
    });

    await j.step('changing the password asks for the current one, and afterwards only the new one works', async () => {
      await page.fill('#ac-current', 'wrong-current-password');
      await page.fill('#ac-next', NEXT_PASSWORD);
      await page.getByRole('button', { name: 'Change password' }).click();
      await page.waitForSelector('.form-error');
      assert.match(await page.locator('.form-error').innerText(), /not right/);
      await page.fill('#ac-current', PASSWORD);
      await page.getByRole('button', { name: 'Change password' }).click();
      await page.waitForSelector('text=Password changed');

      const other = await j.open();
      other.allow(401, '/api/auth/login');
      const csrf = await csrfOf(other, j.base);
      const old = await other.page.request.post(`${j.base}/api/auth/login`, { data: { email, password: PASSWORD }, headers: { 'x-csrf-token': csrf } });
      assert.equal(old.status(), 401, 'the old password stopped working');
      const fresh = await other.page.request.post(`${j.base}/api/auth/login`, { data: { email, password: NEXT_PASSWORD }, headers: { 'x-csrf-token': csrf } });
      assert.equal(fresh.status(), 200, 'the new one works');
    });

    await j.step('deleting the account needs the password, and then the account and its work are gone', async () => {
      await page.getByRole('button', { name: 'Delete my account' }).first().click();
      await page.waitForSelector('dialog[open] #ac-del-password');
      await page.fill('#ac-del-password', 'wrong-password-here');
      await page.locator('dialog[open]').getByRole('button', { name: 'Delete my account' }).click();
      await page.waitForSelector('dialog[open] .form-error');
      await page.fill('#ac-del-password', NEXT_PASSWORD);
      await page.locator('dialog[open]').getByRole('button', { name: 'Delete my account' }).click();
      await page.waitForURL(`${j.base}/`);
      await page.getByRole('link', { name: 'Sign in' }).first().waitFor();

      const csrf = await csrfOf(w, j.base);
      const again = await page.request.post(`${j.base}/api/auth/login`, { data: { email, password: NEXT_PASSWORD }, headers: { 'x-csrf-token': csrf } });
      assert.equal(again.status(), 401, 'the deleted account cannot sign in');
      const draft = await page.request.get(`${j.base}/api/projects/${draftId}`);
      assert.equal(draft.status(), 404, 'the wish went with it');
    });

    await j.step('the privacy page is there and readable', async () => {
      await page.goto(`${j.base}/privacy`);
      await page.waitForSelector('.policy');
      assert.equal(await page.locator('h1').count(), 1);
      assert.ok((await page.locator('.policy').innerText()).length > 1500, 'it says something real');
    });

    await j.step('the account pages fit a phone without sideways scrolling', async () => {
      const phone = await j.open({ phone: true });
      for (const path of ['/sign-in', '/register', '/privacy', '/account']) {
        await phone.page.goto(`${j.base}${path}`);
        await phone.page.waitForSelector('h1');
        await phone.page.waitForTimeout(250);
        assert.equal(await phone.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, `${path} fits 390 px`);
      }
      j.expectQuiet(phone);
    });

    await j.step('nothing unexpected went wrong in the browser', () => {
      j.expectQuiet(w);
    });
  },
};
