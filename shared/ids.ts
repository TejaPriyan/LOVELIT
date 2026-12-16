// Short random ids for things inside a document (objects, pages). They only need to be unique within
// one project, but they come from the platform's random generator so two tabs never collide.

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

export function uid(prefix = 'o', length = 8): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return `${prefix}_${out}`;
}

/** ids as they may appear in a stored document */
export const ID_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;
