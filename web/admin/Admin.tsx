// The administrator's area: a summary, people, shared wishes, the shop and the activity log. Everything here
// is checked again by the server on every request; this page only decides what to show.

import { useState, type ReactNode } from 'react';
import { api, messageOf } from '../lib/api.ts';
import { confirmAction, Modal } from '../lib/dialog.tsx';
import { formatDate, formatDateTime, formatPaise, plural } from '../lib/format.ts';
import { Link, useQuery } from '../lib/router.tsx';
import { isAdmin, sessionStore } from '../lib/session.ts';
import { toast } from '../lib/toast.tsx';
import { useDocumentTitle, useLoad } from '../lib/use.ts';
import { Failed, Loading } from './parts.tsx';
import ShopAdmin from './ShopAdmin.tsx';
import type { AdminPublication, AdminUser, AuditEntry, Summary } from './types.ts';

const TABS = [
  { id: 'overview', label: 'Summary' },
  { id: 'people', label: 'People' },
  { id: 'wishes', label: 'Shared wishes' },
  { id: 'shop', label: 'Shop' },
  { id: 'activity', label: 'Activity' },
] as const;

export default function Admin() {
  useDocumentTitle('Administration');
  const session = sessionStore.use();
  const tab = useQuery().get('tab') ?? 'overview';

  if (session.status === 'loading') {
    return (
      <div className="container page">
        <div className="state" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>Loading</span>
        </div>
      </div>
    );
  }
  if (!isAdmin(session)) {
    return (
      <div className="container page">
        <div className="state">
          <h1>This area is for administrators</h1>
          <p>{session.user?.kind === 'user' ? 'Your account is not an administrator.' : 'Sign in with an administrator account to continue.'}</p>
          <Link to={session.user?.kind === 'user' ? '/my' : '/sign-in?next=/admin'} className="btn btn-primary">
            {session.user?.kind === 'user' ? 'Back to My creations' : 'Sign in'}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container page admin">
      <header className="page-head">
        <h1>Administration</h1>
        <p className="lede">Look after people, shared wishes and the shop. Every change you make here is written to the activity log with your name on it.</p>
      </header>
      <nav className="admin-tabs" aria-label="Administration sections">
        {TABS.map((t) => (
          <Link key={t.id} to={t.id === 'overview' ? '/admin' : `/admin?tab=${t.id}`} aria-current={tab === t.id ? 'page' : undefined}>
            {t.label}
          </Link>
        ))}
      </nav>
      {tab === 'people' ? <People /> : tab === 'wishes' ? <Wishes /> : tab === 'shop' ? <ShopAdmin /> : tab === 'activity' ? <Activity /> : <Overview />}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="admin-group" aria-label={title}>
      <h2>{title}</h2>
      <dl className="admin-facts">{children}</dl>
    </section>
  );
}
const Fact = ({ label, value, note }: { label: string; value: ReactNode; note?: string }) => (
  <div>
    <dt>{label}</dt>
    <dd>
      {value}
      {note ? <span className="small muted"> {note}</span> : null}
    </dd>
  </div>
);

// ---- summary -----------------------------------------------------------------------------------------------------------------

function Overview() {
  const s = useLoad((signal) => api.get<Summary>('/api/admin/summary', { signal }), []);
  if (s.error && !s.data) return <Failed message={s.error} retry={s.reload} />;
  if (!s.data) return <Loading what="the summary" />;
  const d = s.data;
  const provider = d.payments.provider === 'simulator' ? 'Simulator (testing only, no real money)' : d.payments.provider === 'razorpay' ? 'Razorpay' : 'Not set up';
  return (
    <div className="admin-overview">
      {d.payments.simulated ? (
        <p className="notice" role="note">
          Payments are simulated on this site. Simulated orders are listed below but never counted as money.
        </p>
      ) : null}
      {d.seller.missing.length ? (
        <p className="notice" role="note">
          Receipts still show placeholder seller details. Set {d.seller.missing.join(' and ')} in your settings file and restart the server before you take real orders.
        </p>
      ) : null}
      <Group title="People">
        <Fact label="Accounts" value={d.users} />
        <Fact label="Administrators" value={d.admins} />
        <Fact label="Guests with a live session" value={d.guests} />
      </Group>
      <Group title="Wishes">
        <Fact label="Wishes in progress or shared" value={d.projects} />
        <Fact label="Pictures stored" value={d.pictures} />
        <Fact label="Links open now" value={d.publications.active} note={`of ${d.publications.total} that have not been taken down`} />
        <Fact label="Videos made" value={d.videos.done} note={d.videos.failed ? `${d.videos.failed} failed` : undefined} />
      </Group>
      <Group title="Shop">
        <Fact label="Paid orders" value={d.orders.paid} />
        <Fact label="Waiting for payment" value={d.orders.pending} />
        <Fact label="Failed payments" value={d.orders.failed} />
        <Fact label="Money received" value={formatPaise(d.revenuePaise)} />
        <Fact label="Simulated, not money" value={formatPaise(d.simulatedPaise)} />
      </Group>
      <Group title="This site">
        <Fact label="Payments" value={provider} />
        <Fact label="Video making" value={d.rendering.available ? 'Available' : 'Not available'} note={d.rendering.available ? undefined : (d.rendering.reason ?? undefined)} />
        <Fact label="Running as" value={d.environment === 'production' ? 'Production' : 'Development'} />
        <Fact label="Public address" value={d.baseUrl} />
      </Group>
      <p className="small muted">Counted {formatDateTime(d.generatedAt)}.</p>
    </div>
  );
}

// ---- people ------------------------------------------------------------------------------------------------------------------

function People() {
  const [q, setQ] = useState('');
  const [applied, setApplied] = useState('');
  const list = useLoad((signal) => api.get<{ users: AdminUser[] }>(`/api/admin/users?limit=200&q=${encodeURIComponent(applied)}`, { signal }), [applied]);
  const [busy, setBusy] = useState('');

  const toggle = async (u: AdminUser) => {
    const disabling = !u.disabledAt;
    if (disabling) {
      const ok = await confirmAction({
        title: `Disable ${u.email}?`,
        message: 'They are signed out at once and cannot sign in. Their wishes and shared links stay as they are; take a link down from Shared wishes if it should go. You can enable the account again.',
        confirmLabel: 'Disable account',
        tone: 'danger',
      });
      if (!ok) return;
    }
    setBusy(u.id);
    try {
      await api.post(`/api/admin/users/${encodeURIComponent(u.id)}/${disabling ? 'disable' : 'enable'}`);
      toast.success(disabling ? 'Account disabled' : 'Account enabled');
      list.reload();
    } catch (e) {
      toast.error(messageOf(e));
    }
    setBusy('');
  };

  return (
    <section aria-labelledby="adm-people">
      <h2 id="adm-people" className="sr-only">
        People
      </h2>
      <form
        className="admin-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied(q.trim());
        }}
      >
        <label className="sr-only" htmlFor="adm-q">
          Search by email
        </label>
        <input id="adm-q" className="input" type="search" placeholder="Search by email" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className="btn btn-secondary">
          Search
        </button>
      </form>
      {list.error && !list.data ? (
        <Failed message={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading what="people" />
      ) : list.data.users.length === 0 ? (
        <div className="state">
          <p>{applied ? `No account has an email containing "${applied}".` : 'There are no accounts yet.'}</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Accounts, newest first</caption>
            <thead>
              <tr>
                <th scope="col">Email</th>
                <th scope="col">Name</th>
                <th scope="col">Role</th>
                <th scope="col" className="num">
                  Wishes
                </th>
                <th scope="col">Joined</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.data.users.map((u) => (
                <tr key={u.id}>
                  <td>{u.email}</td>
                  <td>{u.displayName || <span className="muted">none</span>}</td>
                  <td>{u.role === 'admin' ? <span className="badge badge-premium">Administrator</span> : 'Member'}</td>
                  <td className="num">{u.projects}</td>
                  <td>{formatDate(u.createdAt)}</td>
                  <td>{u.disabledAt ? <span className="badge badge-danger">Disabled</span> : <span className="badge badge-success">Active</span>}</td>
                  <td>
                    <button type="button" className="btn btn-quiet btn-small" disabled={busy === u.id} onClick={() => void toggle(u)}>
                      {u.disabledAt ? 'Enable' : 'Disable'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted">Administrators are made on the server with a command, never from this page. See the install guide.</p>
    </section>
  );
}

// ---- shared wishes -----------------------------------------------------------------------------------------------------------

const STATUS_BADGE: Record<AdminPublication['status'], { label: string; tone: string }> = {
  active: { label: 'Open', tone: 'badge-success' },
  unpublished: { label: 'Stopped by its owner', tone: 'badge-quiet' },
  expired: { label: 'Ended', tone: 'badge-quiet' },
  revoked: { label: 'Taken down', tone: 'badge-danger' },
};

function Wishes() {
  const [status, setStatus] = useState('');
  const list = useLoad((signal) => api.get<{ publications: AdminPublication[] }>(`/api/admin/publications?limit=200${status ? `&status=${status}` : ''}`, { signal }), [status]);
  const [target, setTarget] = useState<AdminPublication | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    setTarget(null);
    setReason('');
    setError('');
  };
  const takeDown = async (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (!target) return;
    setBusy(true);
    setError('');
    try {
      await api.post(`/api/admin/publications/${encodeURIComponent(target.id)}/takedown`, { reason });
      toast.success('Link taken down');
      close();
      list.reload();
    } catch (err) {
      setError(messageOf(err));
    }
    setBusy(false);
  };

  return (
    <section aria-labelledby="adm-wishes">
      <h2 id="adm-wishes" className="sr-only">
        Shared wishes
      </h2>
      <div className="admin-filter">
        <label className="field-label" htmlFor="adm-status">
          Show
        </label>
        <select id="adm-status" className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All links</option>
          <option value="active">Open</option>
          <option value="unpublished">Stopped by their owners</option>
          <option value="expired">Ended</option>
          <option value="revoked">Taken down</option>
        </select>
      </div>
      {list.error && !list.data ? (
        <Failed message={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading what="shared wishes" />
      ) : list.data.publications.length === 0 ? (
        <div className="state">
          <p>No links match.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Shared wishes, newest first</caption>
            <thead>
              <tr>
                <th scope="col">Title</th>
                <th scope="col">Owner</th>
                <th scope="col">Status</th>
                <th scope="col">Shared</th>
                <th scope="col" className="num">
                  Opened
                </th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.data.publications.map((p) => {
                const b = STATUS_BADGE[p.status];
                return (
                  <tr key={p.id}>
                    <td>{p.title || <span className="muted">Untitled</span>}</td>
                    <td>{p.ownerEmail ?? <span className="muted">Guest</span>}</td>
                    <td>
                      <span className={`badge ${b.tone}`}>{b.label}</span>
                      {p.revokedReason ? <div className="small muted">{p.revokedReason}</div> : null}
                    </td>
                    <td>{formatDate(p.publishedAt)}</td>
                    <td className="num">{p.views}</td>
                    <td className="admin-row-actions">
                      {p.status === 'active' ? (
                        <>
                          <a className="btn btn-quiet btn-small" href={p.url} target="_blank" rel="noopener noreferrer">
                            Open
                          </a>
                          <button type="button" className="btn btn-quiet btn-small" onClick={() => setTarget(p)}>
                            Take down
                          </button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted">Taking a link down removes that link for good. It does not remove the person or their account. The reason you give is shown to the owner.</p>

      <Modal
        open={target !== null}
        onClose={close}
        title="Take this link down?"
        size="sm"
        description={target ? `${target.title || 'This wish'} stops opening for everyone at once. This cannot be undone.` : ''}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={close} disabled={busy}>
              Keep it open
            </button>
            <button type="submit" form="takedown-form" className="btn btn-danger" disabled={busy || reason.trim().length < 3}>
              {busy ? 'Taking down' : 'Take down'}
            </button>
          </>
        }
      >
        <form id="takedown-form" className="form-stack" onSubmit={takeDown}>
          <div className="field">
            <label className="field-label" htmlFor="adm-reason">
              Reason
            </label>
            <input id="adm-reason" className="input" type="text" maxLength={200} required value={reason} onChange={(e) => setReason(e.target.value)} />
            <span className="field-hint">A few words. The owner sees this, and it goes in the activity log.</span>
          </div>
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      </Modal>
    </section>
  );
}

// ---- activity ----------------------------------------------------------------------------------------------------------------

function Activity() {
  const [prefix, setPrefix] = useState('');
  const [applied, setApplied] = useState('');
  const [older, setOlder] = useState<AuditEntry[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const first = useLoad((signal) => api.get<{ entries: AuditEntry[]; next: number | null }>(`/api/admin/audit?limit=100&action=${encodeURIComponent(applied)}`, { signal }), [applied]);
  const entries = [...(first.data?.entries ?? []), ...older];
  const last = entries[entries.length - 1];
  const more = first.data && (older.length === 0 ? first.data.next !== null : older.length % 100 === 0);

  const loadMore = async () => {
    if (!last) return;
    setLoadingMore(true);
    try {
      const r = await api.get<{ entries: AuditEntry[]; next: number | null }>(`/api/admin/audit?limit=100&before=${last.id}&action=${encodeURIComponent(applied)}`);
      setOlder((o) => [...o, ...r.entries]);
    } catch (e) {
      toast.error(messageOf(e));
    }
    setLoadingMore(false);
  };

  return (
    <section aria-labelledby="adm-activity">
      <h2 id="adm-activity" className="sr-only">
        Activity
      </h2>
      <form
        className="admin-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setOlder([]);
          setApplied(prefix.trim());
        }}
      >
        <label className="sr-only" htmlFor="adm-action">
          Show actions starting with
        </label>
        <input id="adm-action" className="input" type="search" placeholder="Actions starting with, for example admin." value={prefix} onChange={(e) => setPrefix(e.target.value)} />
        <button type="submit" className="btn btn-secondary">
          Filter
        </button>
      </form>
      {first.error && !first.data ? (
        <Failed message={first.error} retry={first.reload} />
      ) : !first.data ? (
        <Loading what="the activity log" />
      ) : entries.length === 0 ? (
        <div className="state">
          <p>Nothing has been logged{applied ? ` for "${applied}"` : ''} yet.</p>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="table">
              <caption className="sr-only">Activity, newest first</caption>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Who</th>
                  <th scope="col">What</th>
                  <th scope="col">On</th>
                  <th scope="col">Details</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((en) => (
                  <tr key={en.id}>
                    <td className="nowrap">{formatDateTime(en.at)}</td>
                    <td>
                      {en.actorRole ?? 'visitor'}
                      {en.actorId ? <div className="small muted mono">{en.actorId}</div> : null}
                    </td>
                    <td className="mono">{en.action}</td>
                    <td>
                      {en.targetType ? `${en.targetType} ` : ''}
                      {en.targetId ? <span className="mono small">{en.targetId}</span> : null}
                    </td>
                    <td>
                      {en.detail ? (
                        <details>
                          <summary>Show</summary>
                          <pre className="admin-json">{JSON.stringify(en.detail, null, 2)}</pre>
                        </details>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small muted">
            {plural(entries.length, 'entry', 'entries')} shown. Addresses are not kept in the log, only a short tag made from them.
          </p>
          {more ? (
            <button type="button" className="btn btn-secondary" disabled={loadingMore} onClick={() => void loadMore()}>
              {loadingMore ? 'Loading' : 'Show older entries'}
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}
