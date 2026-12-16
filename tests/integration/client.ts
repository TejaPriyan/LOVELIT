// A small HTTP client that behaves like a browser: it keeps cookies, sends the CSRF header on
// state-changing calls, and parses JSON. Used by the integration tests (against an in-process app)
// and by the browser journeys (against a spawned server). It loads no server code.

import { blankDoc, newAssetObject, newImageObject, newTextObject } from '../../shared/scene.ts';
import type { ProjectDoc } from '../../shared/types.ts';

export interface Res<T = any> {
  status: number;
  json: T;
  text: string;
  headers: Headers;
  buffer: Buffer;
}

export class Client {
  base: string;
  cookie = '';
  csrf = '';
  session: any = null;
  constructor(base: string) {
    this.base = base;
  }

  async init(): Promise<void> {
    const r = await this.get('/api/session');
    this.csrf = r.json.csrf;
    this.session = r.json;
  }

  async request(method: string, path: string, body?: unknown, extra: { headers?: Record<string, string>; csrf?: boolean | string; raw?: Buffer | string; contentType?: string } = {}): Promise<Res> {
    const headers: Record<string, string> = { ...(extra.headers ?? {}) };
    if (this.cookie) headers.cookie = this.cookie;
    const unsafe = !['GET', 'HEAD'].includes(method);
    if (unsafe && extra.csrf !== false) headers['x-csrf-token'] = typeof extra.csrf === 'string' ? extra.csrf : this.csrf;
    let payload: string | Buffer | undefined;
    if (extra.raw !== undefined) {
      payload = extra.raw;
      headers['content-type'] = extra.contentType ?? 'application/octet-stream';
    } else if (body !== undefined) {
      payload = JSON.stringify(body);
      headers['content-type'] = 'application/json';
    }
    const res = await fetch(this.base + path, { method, headers, body: payload as BodyInit | undefined, redirect: 'manual' });
    for (const sc of res.headers.getSetCookie()) {
      const pair = sc.split(';')[0] as string;
      const [name, ...rest] = pair.split('=');
      const value = rest.join('=');
      const others = this.cookie.split('; ').filter((c) => c && !c.startsWith(`${name}=`));
      this.cookie = value ? [...others, `${name}=${value}`].join('; ') : others.join('; ');
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    const text = buffer.toString('utf8');
    let json: any = null;
    if ((res.headers.get('content-type') ?? '').includes('json')) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return { status: res.status, json, text, headers: res.headers, buffer };
  }

  get(path: string, extra?: Parameters<Client['request']>[3]) {
    return this.request('GET', path, undefined, extra);
  }
  post(path: string, body?: unknown, extra?: Parameters<Client['request']>[3]) {
    return this.request('POST', path, body ?? {}, extra);
  }
  put(path: string, body?: unknown, extra?: Parameters<Client['request']>[3]) {
    return this.request('PUT', path, body ?? {}, extra);
  }
  patch(path: string, body?: unknown, extra?: Parameters<Client['request']>[3]) {
    return this.request('PATCH', path, body ?? {}, extra);
  }
  del(path: string, extra?: Parameters<Client['request']>[3]) {
    return this.request('DELETE', path, undefined, extra);
  }

  /** Creates a project and saves the given document into it. Returns its id and revision. */
  async createProject(doc?: ProjectDoc): Promise<{ id: string; rev: number; doc: ProjectDoc }> {
    const d = doc ?? helloDoc();
    const created = await this.post('/api/projects', { title: d.title, mode: d.mode });
    if (created.status !== 200) throw new Error(`createProject failed: ${created.status} ${created.text}`);
    const saved = await this.put(`/api/projects/${created.json.id}`, { rev: created.json.rev, doc: d });
    if (saved.status !== 200) throw new Error(`saving the project failed: ${saved.status} ${saved.text}`);
    return { id: created.json.id, rev: saved.json.rev, doc: d };
  }
}

/** A small but real document: one page with a line of text. */
export function helloDoc(title = 'For Maya'): ProjectDoc {
  const doc = blankDoc({ title, occasion: 'birthday', mode: 'card' });
  doc.pages[0]!.objects.push(newTextObject({ text: 'Happy birthday, Maya', x: 140, y: 400, w: 800, h: 160, size: 96 }));
  return doc;
}

/** helloDoc with one illustration placed on the page. */
export function docWithAsset(assetId: string, title = 'With a drawing'): ProjectDoc {
  const doc = helloDoc(title);
  doc.pages[0]!.objects.push(newAssetObject({ asset: assetId, x: 200, y: 700, w: 300, h: 300 }));
  return doc;
}

/** helloDoc with one uploaded picture placed on the page. */
export function docWithPicture(mediaId: string, title = 'With a picture'): ProjectDoc {
  const doc = helloDoc(title);
  doc.pages[0]!.objects.push(newImageObject({ mediaId, x: 100, y: 600, w: 500, h: 400 }));
  return doc;
}

export async function registerUser(c: Client, email: string, password = 'a-long-test-password-1'): Promise<Res> {
  const r = await c.post('/api/auth/register', { email, password, displayName: 'Test person' });
  if (r.status === 200) {
    c.csrf = r.json.csrf;
    c.session = r.json;
  }
  return r;
}
