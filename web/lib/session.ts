// Who is using the page. Visitors who only browse have no session at all (nothing is stored for them). The
// first thing that needs one (starting a creation, adding to a cart) creates a guest session; the guest can
// later register or sign in, and the work they made is carried over.

import { api, registerSessionHooks, setCsrf } from './api.ts';
import { createStore } from './store.ts';
import type { SessionPayload, SessionUser } from './types.ts';

export interface SessionState {
  status: 'loading' | 'ready' | 'failed';
  user: SessionUser | null;
  entitlements: string[];
  payload: SessionPayload | null;
}

export const sessionStore = createStore<SessionState>({ status: 'loading', user: null, entitlements: [], payload: null });

function apply(payload: SessionPayload): void {
  setCsrf(payload.csrf);
  sessionStore.set({ status: 'ready', user: payload.user, entitlements: payload.entitlements, payload });
}

/** Read the current session without creating one. */
export async function loadSession(): Promise<void> {
  try {
    apply(await api.get<SessionPayload>('/api/session?peek=1', { noSession: true }));
  } catch {
    sessionStore.set((s) => ({ ...s, status: 'failed' }));
  }
}

let starting: Promise<void> | null = null;

/** Make sure there is a session (a guest one if the person has none), so changes can be saved. */
export function ensureSession(): Promise<void> {
  if (sessionStore.get().user) return Promise.resolve();
  starting ??= api
    .get<SessionPayload>('/api/session', { noSession: true })
    .then(apply)
    .finally(() => {
      starting = null;
    });
  return starting;
}

/** Reload the session after something changed it (signing in, buying a pack). */
export async function refreshSession(): Promise<void> {
  const current = sessionStore.get().user;
  apply(await api.get<SessionPayload>(current ? '/api/session' : '/api/session?peek=1', { noSession: true }));
}

registerSessionHooks(ensureSession, refreshSession);

export function setSession(payload: SessionPayload): void {
  apply(payload);
}

export const isSignedIn = (s: SessionState): boolean => s.user?.kind === 'user';
export const isAdmin = (s: SessionState): boolean => s.user?.kind === 'user' && s.user.role === 'admin';

/** Does this person own the pack? */
export const owns = (s: SessionState, collection: string | null): boolean => collection === null || s.entitlements.includes(collection);
