// Money is stored and calculated as whole paise (1 rupee = 100 paise). Floating point never touches
// an amount; it is only turned into text at the very end.

export const CURRENCY = 'INR';

export function formatPaise(paise: number): string {
  if (!Number.isSafeInteger(paise)) return 'unknown price';
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rest = abs % 100;
  // Indian digit grouping: 12,34,567
  const s = String(rupees);
  const grouped = s.length > 3 ? `${s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${s.slice(-3)}` : s;
  return `${sign}₹${grouped}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

/** "19" or "19.50" to 1900 or 1950. Returns null for anything that is not a plain amount. */
export function parseRupees(text: string): number | null {
  const m = /^\s*(\d{1,9})(?:\.(\d{1,2}))?\s*$/.exec(text);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || '0');
}
