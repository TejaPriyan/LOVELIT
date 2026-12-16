// Signing in and creating an account. Both start from whoever is already using the site: a guest who
// registers keeps everything they made, and a guest who signs in to an existing account can choose to bring
// their work along.

import { useState, type ReactNode } from 'react';
import { api, fieldErrors, messageOf } from '../lib/api.ts';
import { cartStore, loadCart } from '../lib/cart.ts';
import { resetLocked } from '../lib/catalog.ts';
import { Mark } from '../lib/icons.tsx';
import { Link, navigate, useQuery } from '../lib/router.tsx';
import { safeNext } from '../lib/safe-next.ts';
import { setSession, sessionStore } from '../lib/session.ts';
import { toast } from '../lib/toast.tsx';
import type { ProjectSummary, SessionPayload } from '../lib/types.ts';
import { useDocumentTitle, useLoad } from '../lib/use.ts';

function PasswordField({ id, label, value, onChange, autoComplete, hint, error }: { id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string; hint?: string; error?: string | undefined }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="input"
        type={shown ? 'text' : 'password'}
        autoComplete={autoComplete}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
      />
      {hint && !error ? (
        <span className="field-hint" id={`${id}-hint`}>
          {hint}
        </span>
      ) : null}
      {error ? (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      ) : null}
      <label className="check check-small">
        <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} />
        <span>Show password</span>
      </label>
    </div>
  );
}

function AuthFrame({ title, lede, children }: { title: string; lede: string; children: ReactNode }) {
  return (
    <div className="container page">
      <div className="auth">
        <div className="auth-mark" aria-hidden="true">
          <Mark size={44} />
        </div>
        <h1>{title}</h1>
        <p className="lede">{lede}</p>
        {children}
      </div>
    </div>
  );
}

/** Someone who is already signed in has no need of these pages. */
function AlreadyIn({ next }: { next: string }) {
  const s = sessionStore.use();
  return (
    <AuthFrame title="You are signed in" lede={`You are signed in as ${s.user?.email ?? 'your account'}.`}>
      <div className="auth-actions">
        <Link to={next} className="btn btn-primary">
          Continue
        </Link>
        <Link to="/account" className="btn btn-secondary">
          Your account
        </Link>
      </div>
    </AuthFrame>
  );
}

export function SignIn() {
  useDocumentTitle('Sign in');
  const session = sessionStore.use();
  const next = safeNext(useQuery().get('next'), '/my');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [claim, setClaim] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const cart = cartStore.use();
  const guest = session.user?.kind === 'guest';
  const made = useLoad(async (signal): Promise<number> => (guest ? (await api.get<{ projects: ProjectSummary[] }>('/api/projects', { signal })).projects.length : 0), [guest]);
  const wishes = made.data ?? 0;
  const packs = cart?.items.length ?? 0;
  const carried = wishes + packs;
  const carriedText = [wishes ? `${wishes} ${wishes === 1 ? 'wish' : 'wishes'}` : '', packs ? `${packs} ${packs === 1 ? 'pack' : 'packs'} in the cart` : ''].filter(Boolean).join(' and ');

  if (session.user?.kind === 'user') return <AlreadyIn next={next} />;

  const submit = async (e: { preventDefault(): void }) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setFields({});
    try {
      const payload = await api.post<SessionPayload>('/api/auth/login', { email, password, claimGuest: guest && claim && carried > 0 });
      setSession(payload);
      resetLocked();
      void loadCart();
      toast.success('Signed in');
      navigate(next, { replace: true });
    } catch (err) {
      setFields(fieldErrors(err));
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <AuthFrame title="Sign in" lede="Welcome back. Your wishes and collections are waiting.">
      <form className="form-stack" onSubmit={submit}>
        <div className="field">
          <label className="field-label" htmlFor="si-email">
            Email
          </label>
          <input id="si-email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={fields.email ? true : undefined} />
          {fields.email ? <p className="field-error">{fields.email}</p> : null}
        </div>
        <PasswordField id="si-password" label="Password" value={password} onChange={setPassword} autoComplete="current-password" error={fields.password} />
        {guest && carried > 0 ? (
          <label className="check">
            <input type="checkbox" checked={claim} onChange={(e) => setClaim(e.target.checked)} />
            <span>
              Bring what I made as a guest into this account
              <span className="field-hint"> {carriedText}</span>
            </span>
          </label>
        ) : null}
        {error && !fields.email && !fields.password ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary btn-large btn-block" disabled={busy}>
          {busy ? 'Signing in' : 'Sign in'}
        </button>
      </form>
      <p className="auth-switch">
        New here? <Link to={next === '/my' ? '/register' : `/register?next=${encodeURIComponent(next)}`}>Create an account</Link>
      </p>
      <details className="auth-forgot">
        <summary>Forgot your password?</summary>
        <p>This site cannot send reset emails yet. Ask the person who runs it to reset your password, and then sign in with the new one.</p>
      </details>
    </AuthFrame>
  );
}

export function Register() {
  useDocumentTitle('Create an account');
  const session = sessionStore.use();
  const next = safeNext(useQuery().get('next'), '/my');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  if (session.user?.kind === 'user') return <AlreadyIn next={next} />;

  const submit = async (e: { preventDefault(): void }) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setFields({});
    try {
      const payload = await api.post<SessionPayload>('/api/auth/register', { email, password, ...(name.trim() ? { displayName: name.trim() } : {}) });
      setSession(payload);
      resetLocked();
      void loadCart();
      toast.success('Account created');
      navigate(next, { replace: true });
    } catch (err) {
      setFields(fieldErrors(err));
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <AuthFrame title="Create an account" lede="An account keeps your wishes safe and lets you open them on any device. What you have made as a guest comes with you.">
      <form className="form-stack" onSubmit={submit}>
        <div className="field">
          <label className="field-label" htmlFor="rg-name">
            Your name <span className="field-optional">(optional)</span>
          </label>
          <input id="rg-name" className="input" type="text" autoComplete="name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="rg-email">
            Email
          </label>
          <input id="rg-email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={fields.email ? true : undefined} aria-describedby={fields.email ? 'rg-email-error' : 'rg-email-hint'} />
          {fields.email ? (
            <p className="field-error" id="rg-email-error">
              {fields.email}
            </p>
          ) : (
            <span className="field-hint" id="rg-email-hint">
              Only used to sign you in.
            </span>
          )}
        </div>
        <PasswordField id="rg-password" label="Password" value={password} onChange={setPassword} autoComplete="new-password" hint="At least 8 characters. A short sentence works well." error={fields.password} />
        {error && !fields.email && !fields.password ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary btn-large btn-block" disabled={busy}>
          {busy ? 'Creating your account' : 'Create account'}
        </button>
      </form>
      <p className="auth-switch">
        Already have an account? <Link to={next === '/my' ? '/sign-in' : `/sign-in?next=${encodeURIComponent(next)}`}>Sign in</Link>
      </p>
      <p className="small muted">
        <Link to="/privacy">How your photos are handled</Link>
      </p>
    </AuthFrame>
  );
}
