// Video export, on a server that cannot make videos (the setting these tests run with), and the parts of
// the feature that need no browser: asking, listing, downloading, removing and cleaning up finished
// videos. Making a real MP4 needs the built web app, ffmpeg with H.264 and Chromium, so that is checked in
// the browser journeys and not here.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { Client, helloDoc, makeAdmin, newUser, startTestApp, type TestApp } from './helpers.ts';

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

const HOUR = 3_600_000;
const db = () => t.running.app.db;
const count = (sql: string, ...p: (string | number)[]): number => (db().get<{ n: number }>(sql, ...p) as { n: number }).n;
const ownerOf = (projectId: string): string => (db().get<{ owner_id: string }>('SELECT owner_id FROM projects WHERE id = ?', projectId) as { owner_id: string }).owner_id;
const anonymous = () => new Client(t.base);

/** A job as the renderer leaves it, with or without its file, for the parts that do not need a browser. */
function addJob(o: { id: string; projectId: string; status?: 'queued' | 'running' | 'done' | 'failed'; file?: Buffer | null; finishedAt?: number | null; createdAt?: number }): void {
  const status = o.status ?? 'done';
  const file = o.file === undefined ? Buffer.alloc(4000, 7) : o.file;
  mkdirSync(t.cfg.rendersDir, { recursive: true });
  if (file) writeFileSync(join(t.cfg.rendersDir, `${o.id}.mp4`), file);
  db().run(
    'INSERT INTO render_jobs (id, project_id, owner_id, status, progress, width, height, fps, file, bytes, duration_ms, error, created_at, finished_at) VALUES (?, ?, ?, ?, ?, 1080, 1080, 30, ?, ?, 6000, ?, ?, ?)',
    o.id,
    o.projectId,
    ownerOf(o.projectId),
    status,
    status === 'done' ? 1 : 0,
    file ? `${o.id}.mp4` : null,
    file ? file.length : null,
    status === 'failed' ? 'It did not work.' : null,
    o.createdAt ?? Date.now(),
    status === 'done' || status === 'failed' ? (o.finishedAt === undefined ? Date.now() : o.finishedAt) : null,
  );
}

describe('a server that cannot make videos', () => {
  test('says so in the session, with the reason and each thing it looked for', async () => {
    const c = await t.client();
    const cap = c.session.capabilities.videoRender;
    assert.equal(cap.available, false);
    assert.match(cap.reason, /RENDER_ENABLED is false/);
    assert.deepEqual({ ffmpeg: cap.ffmpeg, h264: cap.h264, browser: cap.browser, ffprobe: cap.ffprobe }, { ffmpeg: false, h264: false, browser: false, ffprobe: false });
  });

  test('refuses a request for a video with that reason, and queues nothing', async () => {
    const c = await t.client();
    const project = await c.createProject(helloDoc('No video here'));
    const reason = c.session.capabilities.videoRender.reason;
    for (const body of [{}, { quality: 'standard' }, { quality: 'high' }]) {
      const r = await c.post(`/api/projects/${project.id}/render`, body);
      assert.equal(r.status, 503, JSON.stringify(body));
      assert.equal(r.json.error.message, reason, 'the message is about the server, so the person knows it is not their wish');
    }
    assert.equal(count('SELECT COUNT(*) AS n FROM render_jobs WHERE project_id = ?', project.id), 0);
  });

  test('checks the request before the server: a made-up quality is a 400, and a project that is not theirs is a 404', async () => {
    const mine = await t.client();
    const project = await mine.createProject(helloDoc('Mine'));
    assert.equal((await mine.post(`/api/projects/${project.id}/render`, { quality: 'ultra' })).status, 400);
    assert.equal((await mine.post(`/api/projects/${project.id}/render`, { quality: 5 })).status, 400);

    const other = await t.client();
    const theirs = await other.post(`/api/projects/${project.id}/render`, {});
    assert.equal(theirs.status, 404, 'nothing about the server or the wish is revealed to someone else');
    assert.equal(theirs.json.error.message, 'That project does not exist.');
    assert.equal((await mine.post('/api/projects/p_doesnotexist/render', {})).status, 404);
  });

  test('lists the jobs of a project with the server\'s capability, and only to its owner', async () => {
    const c = await t.client();
    const project = await c.createProject(helloDoc('Listed'));
    const r = await c.get(`/api/projects/${project.id}/renders`);
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.json).sort(), ['capability', 'jobs']);
    assert.deepEqual(r.json.jobs, []);
    assert.equal(r.json.capability.available, false);
    assert.equal((await (await t.client()).get(`/api/projects/${project.id}/renders`)).status, 404);
  });

  test('the administrator summary counts finished and failed videos', async () => {
    const admin = await makeAdmin(t, 'render-admin@example.com');
    const before = (await admin.get('/api/admin/summary')).json.videos;
    const c = await t.client();
    const project = await c.createProject(helloDoc('Counted'));
    addJob({ id: 'job_counted_ok', projectId: project.id });
    addJob({ id: 'job_counted_bad', projectId: project.id, status: 'failed', file: null });
    const now = (await admin.get('/api/admin/summary')).json.videos;
    assert.deepEqual(now, { done: before.done + 1, failed: before.failed + 1 });
  });
});

describe('a finished video', () => {
  let owner: Client;
  let projectId: string;
  const jobId = 'job_finished_one';
  const bytes = Buffer.concat([Buffer.from('not really an mp4, but bytes the test can compare '), Buffer.alloc(3000, 9)]);

  before(async () => {
    owner = await newUser(t, 'video-owner@example.com');
    const project = await owner.createProject(helloDoc('For Maya'));
    projectId = project.id;
    addJob({ id: jobId, projectId, file: bytes });
  });

  test('is described with its size, length and when it will be removed', async () => {
    const r = await owner.get(`/api/render/${jobId}`);
    assert.equal(r.status, 200);
    const j = r.json;
    assert.equal(j.status, 'done');
    assert.equal(j.progress, 1);
    assert.equal(j.projectId, projectId);
    assert.equal(j.bytes, bytes.length);
    assert.equal(j.durationMs, 6000);
    assert.equal(j.width, 1080);
    assert.equal(j.downloadUrl, `/api/render/${jobId}/file`);
    assert.equal(j.expiresAt, j.finishedAt + t.cfg.render.retentionHours * HOUR, 'the removal time is in the answer, so the person is not surprised');
    assert.equal(j.error, null);
    assert.equal(j.position, null);
  });

  test('is listed for its project, newest first', async () => {
    addJob({ id: 'job_finished_two', projectId, createdAt: Date.now() + 1000 });
    const jobs = (await owner.get(`/api/projects/${projectId}/renders`)).json.jobs as { id: string }[];
    assert.deepEqual(jobs.map((j) => j.id).slice(0, 2), ['job_finished_two', jobId]);
    await owner.del('/api/render/job_finished_two');
  });

  test('downloads as an attachment named after the wish, and is never cached', async () => {
    const r = await owner.get(`/api/render/${jobId}/file`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'video/mp4');
    assert.equal(r.headers.get('content-disposition'), 'attachment; filename="for-maya.mp4"');
    assert.equal(r.headers.get('cache-control'), 'private, no-store');
    assert.ok(r.buffer.equals(bytes), 'exactly the bytes that were written');
  });

  test('belongs to its owner alone: another person, a guest and a visitor get "does not exist"', async () => {
    const stranger = await newUser(t, 'video-stranger@example.com');
    const guest = await t.client();
    for (const c of [stranger, guest]) {
      for (const [method, path] of [['GET', `/api/render/${jobId}`], ['GET', `/api/render/${jobId}/file`], ['DELETE', `/api/render/${jobId}`]] as const) {
        const r = await c.request(method, path);
        assert.equal(r.status, 404, `${method} ${path}`);
      }
    }
    assert.equal((await anonymous().get(`/api/render/${jobId}/file`)).status, 401, 'a visitor with no session at all');
    assert.ok(existsSync(join(t.cfg.rendersDir, `${jobId}.mp4`)), 'and the delete attempts removed nothing');
  });

  test('a job id that does not exist is a clear 404 for every action', async () => {
    for (const [method, path] of [['GET', '/api/render/nothing'], ['GET', '/api/render/nothing/file'], ['DELETE', '/api/render/nothing']] as const) {
      const r = await owner.request(method, path);
      assert.equal(r.status, 404, `${method} ${path}`);
    }
    assert.equal((await owner.get('/api/render/nothing')).json.error.message, 'That video does not exist.');
    assert.match((await owner.get('/api/render/nothing/file')).json.error.message, /not ready, or it was removed/);
  });

  test('whose file has gone from the server is shown as failed with what to do, not as a broken download', async () => {
    addJob({ id: 'job_file_missing', projectId, file: null, status: 'done' });
    db().run("UPDATE render_jobs SET file = 'job_file_missing.mp4' WHERE id = 'job_file_missing'");
    const j = (await owner.get('/api/render/job_file_missing')).json;
    assert.equal(j.status, 'failed');
    assert.equal(j.error, 'This video was removed from the server. Make it again.');
    assert.equal(j.downloadUrl, null);
    assert.equal((await owner.get('/api/render/job_file_missing/file')).status, 404);
    await owner.del('/api/render/job_file_missing');
  });

  test('can be removed by its owner, which deletes the file and the record', async () => {
    addJob({ id: 'job_to_remove', projectId });
    const path = join(t.cfg.rendersDir, 'job_to_remove.mp4');
    assert.ok(existsSync(path));
    const r = await owner.del('/api/render/job_to_remove');
    assert.deepEqual(r.json, { ok: true });
    assert.ok(!existsSync(path));
    assert.equal(count("SELECT COUNT(*) AS n FROM render_jobs WHERE id = 'job_to_remove'"), 0);
    assert.equal((await owner.del('/api/render/job_to_remove')).status, 404, 'a second removal is not a silent success');
  });

  test('a failed job carries its reason and no download', async () => {
    addJob({ id: 'job_failed_one', projectId, status: 'failed', file: null });
    const j = (await owner.get('/api/render/job_failed_one')).json;
    assert.equal(j.status, 'failed');
    assert.equal(j.error, 'It did not work.');
    assert.equal(j.downloadUrl, null);
    assert.equal(j.expiresAt, null);
    await owner.del('/api/render/job_failed_one');
  });
});

describe('clean-up', () => {
  test('removes finished videos after their retention, and keeps the ones inside it', async () => {
    const c = await t.client();
    const project = await c.createProject(helloDoc('Retention'));
    const keep = Date.now() - (t.cfg.render.retentionHours - 1) * HOUR;
    const drop = Date.now() - (t.cfg.render.retentionHours + 1) * HOUR;
    addJob({ id: 'job_inside', projectId: project.id, finishedAt: keep });
    addJob({ id: 'job_outside', projectId: project.id, finishedAt: drop });
    t.running.app.render.sweep();
    assert.equal(count("SELECT COUNT(*) AS n FROM render_jobs WHERE id = 'job_inside'"), 1);
    assert.ok(existsSync(join(t.cfg.rendersDir, 'job_inside.mp4')));
    assert.equal(count("SELECT COUNT(*) AS n FROM render_jobs WHERE id = 'job_outside'"), 0);
    assert.ok(!existsSync(join(t.cfg.rendersDir, 'job_outside.mp4')), 'the file goes with the record');
  });

  test('removes a file that no job knows about once it is over an hour old, but not a fresh one', async () => {
    mkdirSync(t.cfg.rendersDir, { recursive: true });
    const old = join(t.cfg.rendersDir, 'orphan-old.mp4');
    const fresh = join(t.cfg.rendersDir, 'orphan-fresh.mp4');
    writeFileSync(old, 'x');
    writeFileSync(fresh, 'x');
    const twoHoursAgo = new Date(Date.now() - 2 * HOUR);
    utimesSync(old, twoHoursAgo, twoHoursAgo);
    t.running.app.render.sweep();
    assert.ok(!existsSync(old), 'left over from a crash');
    assert.ok(existsSync(fresh), 'might be a video that is being written right now');
    rmSync(fresh, { force: true });
  });
});

describe('the page that draws the frames', () => {
  test('answers "nothing to draw" for any job and key when no video is being made, with no session needed', async () => {
    const v = anonymous();
    for (const path of ['/api/render-feed/job_nothing?t=abc', '/api/render-feed/job_nothing', '/api/render-feed/job_nothing/media/m_x?t=abc']) {
      const r = await v.get(path);
      assert.equal(r.status, 404, path);
      assert.equal(r.json.error.message, 'Nothing to draw.');
    }
  });

  test('a finished or queued job is not a feed either, even with its own id', async () => {
    const c = await t.client();
    const project = await c.createProject(helloDoc('No feed'));
    addJob({ id: 'job_done_feed', projectId: project.id });
    addJob({ id: 'job_queued_feed', projectId: project.id, status: 'queued', file: null });
    assert.equal((await anonymous().get('/api/render-feed/job_done_feed?t=x')).status, 404);
    assert.equal((await anonymous().get('/api/render-feed/job_queued_feed?t=x')).status, 404);
  });
});

describe('a restarted server', () => {
  test('marks a video that was being made as failed, because it can never finish, and leaves finished ones alone', async () => {
    const first = await startTestApp();
    let second: TestApp | undefined;
    try {
      const c = await first.client();
      const project = await c.createProject(helloDoc('Interrupted'));
      const owner = (first.running.app.db.get<{ owner_id: string }>('SELECT owner_id FROM projects WHERE id = ?', project.id) as { owner_id: string }).owner_id;
      mkdirSync(first.cfg.rendersDir, { recursive: true });
      writeFileSync(join(first.cfg.rendersDir, 'job_kept.mp4'), Buffer.alloc(2000, 3));
      const add = (id: string, status: string, file: string | null) =>
        first.running.app.db.run('INSERT INTO render_jobs (id, project_id, owner_id, status, progress, width, height, fps, file, bytes, created_at, finished_at) VALUES (?, ?, ?, ?, 0.4, 1080, 1080, 30, ?, ?, ?, ?)', id, project.id, owner, status, file, file ? 2000 : null, Date.now(), status === 'done' ? Date.now() : null);
      add('job_was_running', 'running', null);
      add('job_was_queued', 'queued', null);
      add('job_kept', 'done', 'job_kept.mp4');
      await first.running.close(); // stop the server but keep its data folder

      second = await startTestApp({ DATA_DIR: first.dir });
      const rows = second.running.app.db.all<{ id: string; status: string; error: string | null }>('SELECT id, status, error FROM render_jobs ORDER BY id');
      const by = Object.fromEntries(rows.map((r) => [r.id, r]));
      for (const id of ['job_was_running', 'job_was_queued']) {
        assert.equal(by[id]?.status, 'failed', id);
        assert.equal(by[id]?.error, 'The server was restarted before this video was finished. Make it again.');
      }
      assert.equal(by.job_kept?.status, 'done');
    } finally {
      await second?.close();
      rmSync(first.dir, { recursive: true, force: true });
    }
  });
});
