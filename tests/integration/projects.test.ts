// A person's projects: create (blank or from a template), list, open, save, duplicate, delete,
// and the rule that nobody else can touch them.

import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { MAX_PROJECTS } from '../../server/routes/projects.ts';
import { MAX_DOC_BYTES } from '../../server/schema.ts';
import { newTextObject } from '../../shared/scene.ts';
import type { ProjectDoc } from '../../shared/types.ts';
import { docWithAsset, firstInCollection, helloDoc, purchase, startTestApp, type TestApp } from './helpers.ts';


/** A copy of `base` padded with long text boxes until its JSON is `target` bytes (give or take a few). */
function docOfSize(base: ProjectDoc, target: number): ProjectDoc {
  const doc = structuredClone(base);
  const textBox = (i: number, len: number) => newTextObject({ id: `pad${i}`, text: 'z'.repeat(len), x: 0, y: 0, w: 900, h: 100 });
  let i = 0;
  const put = (len: number): void => {
    let page = doc.pages[doc.pages.length - 1]!;
    if (page.objects.length >= 100) {
      page = structuredClone(doc.pages[0]!);
      page.id = `pg_pad${doc.pages.length}`;
      page.objects = [];
      doc.pages.push(page);
    }
    page.objects.push(textBox(i++, len));
  };
  const size = () => Buffer.byteLength(JSON.stringify(doc));
  // a text box may hold 5000 characters, so stop while the gap still fits in the last one
  while (target - size() > 4700) put(4000);
  // one last box, sized so the whole document lands on the target
  put(1);
  const missing = target - size();
  const tail = doc.pages[doc.pages.length - 1]!.objects.at(-1)!;
  if (tail.type === 'text') tail.text = 'z'.repeat(Math.max(1, 1 + missing));
  return doc;
}

let t: TestApp;
before(async () => {
  t = await startTestApp();
});
after(async () => {
  await t.close();
});
beforeEach(() => {
  t.running.app.limiter.reset();
});

describe('creating', () => {
  test('a blank project is a card with one empty page', async () => {
    const c = await t.client();
    const r = await c.post('/api/projects', {});
    assert.equal(r.status, 200);
    assert.match(r.json.id, /^prj_/);
    assert.equal(r.json.rev, 1);
    assert.equal(r.json.mode, 'card');
    assert.equal(r.json.doc.pages.length, 1);
    assert.equal(r.json.doc.pages[0].objects.length, 0);
    assert.equal(r.json.templateId, null);
  });

  test('mode, format, occasion and title are honoured, and the title is trimmed', async () => {
    const c = await t.client();
    const r = await c.post('/api/projects', { mode: 'letter', format: 'story', occasion: 'anniversary', title: '  For Sam  ' });
    assert.equal(r.status, 200);
    assert.equal(r.json.doc.mode, 'letter');
    assert.equal(r.json.doc.format, 'story');
    assert.equal(r.json.doc.width, 1080);
    assert.equal(r.json.doc.height, 1920);
    assert.equal(r.json.doc.occasion, 'anniversary');
    assert.equal(r.json.title, 'For Sam');
  });

  test('an unknown occasion falls back to "just because" instead of failing', async () => {
    const c = await t.client();
    const r = await c.post('/api/projects', { occasion: 'not-an-occasion' });
    assert.equal(r.status, 200);
    assert.equal(r.json.doc.occasion, 'just-because');
  });

  test('bad values are refused with a message that says what to fix', async () => {
    const c = await t.client();
    for (const body of [{ mode: 'poster' }, { format: 'huge' }, { title: 'x'.repeat(121) }]) {
      const r = await c.post('/api/projects', body);
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.ok(r.json.error.message.length > 10);
    }
  });

  test('a free template becomes a project that keeps the template id', async () => {
    const c = await t.client();
    const tpl = (await c.get('/api/templates/cozy-storybook')).json;
    const r = await c.post('/api/projects', { templateId: 'cozy-storybook' });
    assert.equal(r.status, 200);
    assert.equal(r.json.templateId, 'cozy-storybook');
    assert.equal(r.json.doc.templateId, 'cozy-storybook');
    assert.equal(r.json.mode, tpl.doc.mode);
    assert.equal(r.json.doc.pages.length, tpl.doc.pages.length);
    assert.deepEqual(
      r.json.doc.pages.map((p: { id: string }) => p.id),
      tpl.doc.pages.map((p: { id: string }) => p.id),
    );
  });

  test('two projects from one template do not share anything', async () => {
    const c = await t.client();
    const a = await c.post('/api/projects', { templateId: 'minimal-botanical' });
    const b = await c.post('/api/projects', { templateId: 'minimal-botanical' });
    assert.notEqual(a.json.id, b.json.id);
    const edited = structuredClone(a.json.doc);
    edited.title = 'Changed only here';
    assert.equal((await c.put(`/api/projects/${a.json.id}`, { rev: a.json.rev, doc: edited })).status, 200);
    assert.notEqual((await c.get(`/api/projects/${b.json.id}`)).json.doc.title, 'Changed only here');
  });

  test('a premium template needs its pack, then works', async () => {
    const c = await t.client();
    const locked = await c.post('/api/projects', { templateId: 'starlit-birthday' });
    assert.equal(locked.status, 402);
    assert.equal(locked.json.error.collection, 'birthday-premium');
    assert.equal((await c.get('/api/projects')).json.projects.length, 0, 'nothing was created');

    await purchase(c, 'premium-birthday-templates');
    const ok = await c.post('/api/projects', { templateId: 'starlit-birthday' });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.templateId, 'starlit-birthday');
  });

  test('an unknown template is a 404 and creates nothing', async () => {
    const c = await t.client();
    assert.equal((await c.post('/api/projects', { templateId: 'nope' })).status, 404);
    assert.equal((await c.get('/api/projects')).json.projects.length, 0);
  });

  test('creating is rate limited, and the answer says how long to wait', async () => {
    const c = await t.client();
    for (let i = 0; i < 40; i++) assert.equal((await c.post('/api/projects', { title: `n${i}` })).status, 200);
    const r = await c.post('/api/projects', {});
    assert.equal(r.status, 429);
    assert.equal(r.json.error.code, 'rate_limited');
    assert.ok(Number(r.headers.get('retry-after')) >= 1);
  });

  test('there is a ceiling on projects per person', async () => {
    const c = await t.client();
    const owner = t.running.app.db.get<{ id: string }>('SELECT p.id FROM principals p JOIN sessions s ON s.principal_id = p.id WHERE p.kind = ? ORDER BY p.created_at DESC LIMIT 1', 'guest');
    assert.ok(owner);
    const now = Date.now();
    for (let i = 0; i < MAX_PROJECTS; i++) {
      t.running.app.db.run("INSERT INTO projects (id, owner_id, title, occasion, mode, doc, rev, created_at, updated_at) VALUES (?, ?, 'x', 'just-because', 'card', '{}', 1, ?, ?)", `prj_fill${i}`, owner.id, now, now);
    }
    const r = await c.post('/api/projects', {});
    assert.equal(r.status, 409);
    assert.match(r.json.error.message, /100 projects/);
  });
});

describe('listing and opening', () => {
  test('the list is newest first, carries no documents, and marks shared projects', async () => {
    const c = await t.client();
    const a = await c.createProject(helloDoc('First'));
    const b = await c.createProject(helloDoc('Second'));
    const list = (await c.get('/api/projects')).json;
    assert.equal(list.limit, MAX_PROJECTS);
    assert.deepEqual(
      list.projects.map((p: { id: string }) => p.id),
      [b.id, a.id],
    );
    assert.ok(list.projects.every((p: { doc?: unknown; shared: boolean }) => p.doc === undefined && p.shared === false));
    assert.equal((await c.post(`/api/projects/${a.id}/publish`, {})).status, 200);
    const after = (await c.get('/api/projects')).json.projects;
    assert.equal(after.find((p: { id: string }) => p.id === a.id).shared, true);
    assert.equal(after.find((p: { id: string }) => p.id === b.id).shared, false);
  });

  test('opening a project returns its document and no locked packs when it is all free', async () => {
    const c = await t.client();
    const p = await c.createProject(helloDoc('Open me'));
    const r = await c.get(`/api/projects/${p.id}`);
    assert.equal(r.status, 200);
    assert.equal(r.json.doc.title, 'Open me');
    assert.deepEqual(r.json.lockedCollections, []);
  });

  test('an unknown project id is a 404', async () => {
    const c = await t.client();
    assert.equal((await c.get('/api/projects/prj_doesnotexist')).status, 404);
  });
});

describe('saving', () => {
  test('a save returns the next revision, and opening shows the change', async () => {
    const c = await t.client();
    const p = await c.createProject();
    const doc = structuredClone(p.doc);
    doc.title = 'Retitled';
    doc.pages[0]!.objects.push(newTextObject({ text: 'A second line', x: 100, y: 800, w: 600, h: 100 }));
    const r = await c.put(`/api/projects/${p.id}`, { rev: p.rev, doc });
    assert.equal(r.status, 200);
    assert.equal(r.json.rev, p.rev + 1);
    const back = (await c.get(`/api/projects/${p.id}`)).json;
    assert.equal(back.rev, p.rev + 1);
    assert.equal(back.title, 'Retitled');
    assert.equal(back.doc.pages[0].objects.length, 2);
    assert.equal((await c.get('/api/projects')).json.projects[0].title, 'Retitled');
  });

  test('a save from an out-of-date tab is refused and says which revision is current', async () => {
    const c = await t.client();
    const p = await c.createProject();
    const doc = structuredClone(p.doc);
    doc.title = 'Tab one';
    assert.equal((await c.put(`/api/projects/${p.id}`, { rev: p.rev, doc })).status, 200);
    doc.title = 'Tab two (stale)';
    const stale = await c.put(`/api/projects/${p.id}`, { rev: p.rev, doc });
    assert.equal(stale.status, 409);
    assert.equal(stale.json.error.currentRev, p.rev + 1);
    assert.equal((await c.get(`/api/projects/${p.id}`)).json.title, 'Tab one', 'the newer work was not overwritten');
  });

  test('an invalid document is refused with the reason, and the stored one is untouched', async () => {
    const c = await t.client();
    const p = await c.createProject(helloDoc('Keep me'));
    const noPages = { ...p.doc, pages: [] };
    const r = await c.put(`/api/projects/${p.id}`, { rev: p.rev, doc: noPages });
    assert.equal(r.status, 400);
    assert.match(r.json.error.message, /at least one page/);
    assert.equal((await c.put(`/api/projects/${p.id}`, { rev: p.rev, doc: 'nonsense' })).status, 400);
    assert.equal((await c.put(`/api/projects/${p.id}`, { doc: p.doc })).status, 400, 'a missing revision');
    const still = (await c.get(`/api/projects/${p.id}`)).json;
    assert.equal(still.title, 'Keep me');
    assert.equal(still.rev, p.rev);
  });

  test('a drawing that does not exist is refused and named', async () => {
    const c = await t.client();
    const p = await c.createProject();
    const r = await c.put(`/api/projects/${p.id}`, { rev: p.rev, doc: docWithAsset('no.such-thing') });
    assert.equal(r.status, 400);
    assert.equal(r.json.error.assetId, 'no.such-thing');
  });

  test('a premium drawing can be saved without the pack, and the project reports what is locked', async () => {
    const c = await t.client();
    const premium = firstInCollection(t, 'botanical-flowers');
    const p = await c.createProject(docWithAsset(premium.id));
    const r = (await c.get(`/api/projects/${p.id}`)).json;
    assert.deepEqual(r.lockedCollections, [{ id: 'botanical-flowers', name: 'Botanical flower pack' }]);
    await purchase(c, 'botanical-flower-pack');
    assert.deepEqual((await c.get(`/api/projects/${p.id}`)).json.lockedCollections, []);
  });

  test('a request far over the limit is refused before it is read', async () => {
    const c = await t.client();
    const p = await c.createProject();
    const r = await c.put(`/api/projects/${p.id}`, { rev: p.rev, doc: docOfSize(p.doc, MAX_DOC_BYTES + 400_000) });
    assert.equal(r.status, 413);
    assert.match(r.json.error.message, /too large to send/);
    assert.equal((await c.get(`/api/projects/${p.id}`)).json.rev, p.rev, 'nothing was saved');
  });

  test('a document just over the stored-size limit is refused, and one just under is saved', async () => {
    const c = await t.client();
    const p = await c.createProject();
    const under = await c.put(`/api/projects/${p.id}`, { rev: p.rev, doc: docOfSize(p.doc, MAX_DOC_BYTES - 20_000) });
    assert.equal(under.status, 200);
    const over = await c.put(`/api/projects/${p.id}`, { rev: under.json.rev, doc: docOfSize(p.doc, MAX_DOC_BYTES + 20_000) });
    assert.equal(over.status, 413);
    assert.match(over.json.error.message, /too large to save/);
    assert.equal((await c.get(`/api/projects/${p.id}`)).json.rev, under.json.rev, 'the refused save changed nothing');
  });
});

describe('duplicating and deleting', () => {
  test('a duplicate is a separate project with the same content and a "copy" title', async () => {
    const c = await t.client();
    const p = await c.createProject(helloDoc('Original'));
    const d = await c.post(`/api/projects/${p.id}/duplicate`);
    assert.equal(d.status, 200);
    assert.notEqual(d.json.id, p.id);
    assert.equal(d.json.title, 'Original copy');
    assert.equal(d.json.rev, 1);
    const copy = (await c.get(`/api/projects/${d.json.id}`)).json;
    assert.equal(copy.doc.pages[0].objects[0].text, 'Happy birthday, Maya');
    assert.equal((await c.get(`/api/projects/${p.id}`)).json.title, 'Original');
  });

  test('deleting removes the project and turns off its shared link for good', async () => {
    const c = await t.client();
    const p = await c.createProject();
    const pub = (await c.post(`/api/projects/${p.id}/publish`, {})).json;
    assert.equal((await c.get(`/api/public/${pub.publicId}`)).status, 200);

    const del = await c.del(`/api/projects/${p.id}`);
    assert.equal(del.status, 200);
    assert.deepEqual(del.json, { ok: true });
    assert.equal((await c.get(`/api/projects/${p.id}`)).status, 404);
    assert.ok(!(await c.get('/api/projects')).json.projects.some((x: { id: string }) => x.id === p.id));

    const gone = await c.get(`/api/public/${pub.publicId}`);
    assert.equal(gone.status, 410);
    assert.equal(gone.json.error.status, 'revoked');
    assert.equal((await c.post(`/api/projects/${p.id}/publish`, {})).status, 404, 'a deleted project cannot be shared again');
    assert.equal((await c.del(`/api/projects/${p.id}`)).status, 404, 'deleting twice is a 404, not a crash');
  });
});

describe('other people', () => {
  test('nobody can open, save, copy, delete or share a project that is not theirs', async () => {
    const owner = await t.client();
    const stranger = await t.client();
    const p = await owner.createProject(helloDoc('Private'));
    const id = p.id;
    assert.equal((await stranger.get(`/api/projects/${id}`)).status, 404);
    assert.equal((await stranger.put(`/api/projects/${id}`, { rev: p.rev, doc: p.doc })).status, 404);
    assert.equal((await stranger.post(`/api/projects/${id}/duplicate`)).status, 404);
    assert.equal((await stranger.post(`/api/projects/${id}/publish`, {})).status, 404);
    assert.equal((await stranger.get(`/api/projects/${id}/publication`)).status, 404);
    assert.equal((await stranger.post(`/api/projects/${id}/render`, {})).status, 404);
    assert.equal((await stranger.get(`/api/projects/${id}/renders`)).status, 404);
    assert.equal((await stranger.del(`/api/projects/${id}`)).status, 404);
    assert.ok(!(await stranger.get('/api/projects')).json.projects.some((x: { id: string }) => x.id === id));
    assert.equal((await owner.get(`/api/projects/${id}`)).status, 200, 'and the owner still has it');
  });

  test('without a session there is nothing to see', async () => {
    const { Client } = await import('./helpers.ts');
    const nobody = new Client(t.base);
    assert.equal((await nobody.get('/api/projects')).status, 401);
    assert.equal((await nobody.post('/api/projects', {}, { csrf: false })).status, 401);
  });
});
