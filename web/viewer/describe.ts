// What a page says, in words, for people who cannot see it: the text in reading order and the descriptions
// of the pictures. Screen readers get this instead of a drawing they cannot read.

import type { ProjectDoc } from '../../shared/types.ts';

export function describePage(doc: ProjectDoc, index: number): string {
  const page = doc.pages[index];
  if (!page) return doc.title;
  const spoken: string[] = [];
  const objects = page.objects.filter((o) => !o.hidden).sort((a, b) => Math.round(a.y / 30) - Math.round(b.y / 30) || a.x - b.x);
  for (const o of objects) {
    if (o.type === 'text') {
      const words = o.text.replace(/\s+/g, ' ').trim();
      if (words) spoken.push(words);
    } else if (o.type === 'image' && o.alt.trim()) {
      spoken.push(`Picture: ${o.alt.trim()}.`);
    }
  }
  const head = doc.pages.length > 1 ? `Page ${index + 1} of ${doc.pages.length}. ` : '';
  return head + (spoken.join(' ') || 'A page of drawings and pictures.');
}

/** The envelope's own description, read while it is still closed. */
export function describeEnvelope(doc: ProjectDoc): string {
  const who = doc.letter.label.trim() || (doc.recipient.trim() ? `For ${doc.recipient.trim()}` : '');
  return `A sealed envelope${who ? `. ${who}` : ''}. Open it to read the letter.`;
}
