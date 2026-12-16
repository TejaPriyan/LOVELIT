// Where to go after signing in or registering. The address comes from the page's own link (?next=...), which
// anyone can edit, so only an address on this site is followed.

/**
 * Only a path on this site, and never one that comes straight back to the sign-in or register page.
 * Anything else, including anything that a browser could read as another site (scheme-relative addresses,
 * backslashes, and addresses with tabs or line breaks hidden in them), gives the fallback.
 */
export function safeNext(raw: string | null | undefined, fallback: string): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return fallback;
  // browsers drop tabs and line breaks from addresses and treat a backslash as a slash, so "/\t/host" means "//host"
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return fallback;
  if (/^\/(sign-in|register)(\/|\?|#|$)/.test(raw)) return fallback;
  return raw;
}
