// A small router: addresses are real paths (/templates/birthday-surprise), pages are found by matching
// patterns, and moving between pages uses the History API so the back button works as people expect.

import { useSyncExternalStore, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';

export interface Location {
  path: string;
  search: string;
  hash: string;
}

const read = (): Location => ({ path: window.location.pathname || '/', search: window.location.search, hash: window.location.hash });

let current: Location = typeof window === 'undefined' ? { path: '/', search: '', hash: '' } : read();
const listeners = new Set<() => void>();

function publish(): void {
  const next = read();
  if (next.path === current.path && next.search === current.search && next.hash === current.hash) return;
  current = next;
  for (const l of [...listeners]) l();
}

if (typeof window !== 'undefined') window.addEventListener('popstate', publish);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useLocation = (): Location => useSyncExternalStore(subscribe, () => current, () => current);

export interface NavigateOptions {
  replace?: boolean;
  /** keep the scroll position (for changes to filters, tabs and the like) */
  keepScroll?: boolean;
}

export function navigate(to: string, opts: NavigateOptions = {}): void {
  if (/^[a-z]+:/i.test(to) || to.startsWith('//')) {
    window.location.assign(to);
    return;
  }
  const before = current.path;
  if (opts.replace) window.history.replaceState(null, '', to);
  else window.history.pushState(null, '', to);
  publish();
  if (!opts.keepScroll) {
    const hash = window.location.hash;
    const target = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
    if (target) target.scrollIntoView();
    else if (before !== current.path) window.scrollTo(0, 0);
  }
}

/** Match `/templates/:id` against a path. Returns the named parts, or null when it does not match. */
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean);
  const b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    const p = a[i] as string;
    const v = b[i] as string;
    if (p.startsWith(':')) {
      try {
        params[p.slice(1)] = decodeURIComponent(v);
      } catch {
        return null;
      }
    } else if (p !== v) return null;
  }
  return params;
}

export function useQuery(): URLSearchParams {
  const { search } = useLocation();
  return new URLSearchParams(search);
}

/** Change some query parameters without leaving the page. A value of null or '' removes the parameter. */
export function setQuery(changes: Record<string, string | null>, opts: NavigateOptions = { replace: true, keepScroll: true }): void {
  const q = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(changes)) {
    if (v === null || v === '') q.delete(k);
    else q.set(k, v);
  }
  const s = q.toString();
  navigate(`${window.location.pathname}${s ? `?${s}` : ''}${window.location.hash}`, opts);
}

export interface LinkProps {
  to: string;
  children?: ReactNode;
  className?: string;
  title?: string;
  'aria-label'?: string;
  'aria-current'?: 'page' | undefined;
  onClick?: (e: ReactMouseEvent<HTMLAnchorElement>) => void;
  [attribute: string]: unknown;
}

/** An ordinary link that moves within the app without reloading the page. */
export function Link({ to, children, onClick, ...rest }: LinkProps) {
  return (
    <a
      href={to}
      {...rest}
      onClick={(e: ReactMouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (e.currentTarget.target && e.currentTarget.target !== '_self') return;
        if (/^[a-z]+:/i.test(to) || to.startsWith('//')) return;
        e.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}
