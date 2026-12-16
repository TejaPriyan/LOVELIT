// "Account": the name on the account, the password, and a way to erase everything.

import { useState } from 'react';
import { api, fieldErrors, messageOf } from '../lib/api.ts';
import { setCart } from '../lib/cart.ts';
import { resetLocked } from '../lib/catalog.ts';
import { Modal } from '../lib/dialog.tsx';
import { Link, navigate } from '../lib/router.tsx';
import { isAdmin, refreshSession, sessionStore, setSession } from '../lib/session.ts';
import { toast } from '../lib/toast.tsx';
import type { SessionPayload } from '../lib/types.ts';
import { useDocumentTitle } from '../lib/use.ts';

function ProfileForm({ initial, email }: { initial: string; email: string }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (e: { preventDefault(): void }) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      setSession(await api.patch<SessionPayload>('/api/auth/profile', { displayName: name.trim() }));
      toast.success('Saved');
    } catch (err) {
      setError(messageOf(err));
    }
    setBusy(false);
  };
  return (
    <section className="account-section" aria-labelledby="acct-profile">
      <h2 id="acct-profile">Profile</h2>
      <form className="form-stack" onSubmit={save}>
        <div className="field">
          <span className="field-label">Email</span>
          <p className="account-email">{email}</p>
          <span className="field-hint">This is what you sign in with. It cannot be changed here.</span>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="ac-name">
            Your name
          </label>
          <input id="ac-name" className="input" type="text" autoComplete="name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <span className="field-hint">Shown in the menu. It is not shown on the wishes you share.</span>
        </div>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <div>
          <button type="submit" className="btn btn-primary" disabled={busy || name.trim() === initial}>
            {busy ? 'Saving' : 'Save'}
          </button>
        </div>
      </form>
    </section>
  );
}

function PasswordForm() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const save = async (e: { preventDefault(): void }) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setFields({});
    try {
      await api.post('/api/auth/password', { current, next });
      setCurrent('');
      setNext('');
      toast.success('Password changed');
    } catch (err) {
      setFields(fieldErrors(err));
      setError(messageOf(err));
    }
    setBusy(false);
  };
  return (
    <section className="account-section" aria-labelledby="acct-password">
      <h2 id="acct-password">Password</h2>
      <form className="form-stack" onSubmit={save}>
        <div className="field">
          <label className="field-label" htmlFor="ac-current">
            Current password
          </label>
          <input id="ac-current" className="input" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="ac-next">
            New password
          </label>
          <input id="ac-next" className="input" type="password" autoComplete="new-password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} aria-invalid={fields.next ? true : undefined} />
          <span className="field-hint">At least 8 characters. Changing it signs you out on your other devices.</span>
        </div>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <div>
          <button type="submit" className="btn btn-primary" disabled={busy || !current || !next}>
            {busy ? 'Saving' : 'Change password'}
          </button>
        </div>
      </form>
    </section>
  );
}

function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => {
    setOpen(false);
    setPassword('');
    setError('');
  };
  const erase = async (e: { preventDefault(): void }) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/api/account/delete', { password });
      setCart(null);
      resetLocked();
      await refreshSession().catch(() => {});
      toast.success('Account deleted');
      navigate('/', { replace: true });
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };
  return (
    <section className="account-section account-danger" aria-labelledby="acct-delete">
      <h2 id="acct-delete">Delete your account</h2>
      <p>
        This deletes your wishes, your uploaded pictures and every link you have shared, straight away, and signs you out. It cannot be undone. Order records stay in the shop&rsquo;s books without your name or email, and anything you bought is no longer
        yours to use.
      </p>
      <div>
        <button type="button" className="btn btn-danger" onClick={() => setOpen(true)}>
          Delete my account
        </button>
      </div>
      <Modal
        open={open}
        onClose={close}
        title="Delete your account?"
        size="sm"
        description="Type your password to confirm. Your wishes, pictures and shared links will be deleted for good."
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={close} disabled={busy}>
              Keep my account
            </button>
            <button type="submit" form="delete-account-form" className="btn btn-danger" disabled={busy || !password}>
              {busy ? 'Deleting' : 'Delete my account'}
            </button>
          </>
        }
      >
        <form id="delete-account-form" className="form-stack" onSubmit={erase}>
          <div className="field">
            <label className="field-label" htmlFor="ac-del-password">
              Password
            </label>
            <input id="ac-del-password" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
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

export default function Account() {
  useDocumentTitle('Account');
  const session = sessionStore.use();
  const user = session.user;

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
  if (!user || user.kind !== 'user') {
    return (
      <div className="container page">
        <div className="state">
          <h1>{user ? 'You are using LOVELIT as a guest' : 'Sign in to see your account'}</h1>
          <p>{user ? 'What you make is saved in this browser. An account keeps it safe and lets you open it on any device, and what you have made so far comes with you.' : 'Your name, password and purchases live in your account.'}</p>
          <div className="auth-actions">
            <Link to="/register" className="btn btn-primary">
              Create an account
            </Link>
            <Link to="/sign-in" className="btn btn-secondary">
              Sign in
            </Link>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="container page">
      <header className="page-head">
        <h1>Your account</h1>
        <p className="lede">
          Signed in as {user.email}.{' '}
          <Link to="/privacy" className="text-link">
            How your photos are handled
          </Link>
        </p>
      </header>
      <div className="account">
        <ProfileForm initial={user.displayName} email={user.email ?? ''} />
        <PasswordForm />
        {isAdmin(session) ? (
          <section className="account-section" aria-labelledby="acct-admin">
            <h2 id="acct-admin">Administration</h2>
            <p>You can review shared links, users and orders for this site.</p>
            <div>
              <Link to="/admin" className="btn btn-secondary">
                Open the admin area
              </Link>
            </div>
          </section>
        ) : null}
        <DeleteAccount />
      </div>
    </div>
  );
}
