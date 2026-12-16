// Adding words to the page. Each button shows its style in its own font; a new text box opens for typing with
// the sample words selected, so the first thing typed replaces them.

import { PALETTE } from '../../../shared/color.ts';
import { fontStack, nearestStyle } from '../../../shared/fonts.ts';
import { newTextObject } from '../../../shared/scene.ts';
import type { ProjectDoc, TextObj } from '../../../shared/types.ts';
import { useStudio } from '../context.tsx';
import { PanelHead } from './common.tsx';

interface TextStyle {
  id: string;
  label: string;
  font: string;
  /** the size of the label in the panel, in pixels */
  preview: number;
  italic?: boolean;
  build: (doc: ProjectDoc, k: number) => { fraction: number; fields: Partial<TextObj> };
}

const dateText = (): string => new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

const STYLES: TextStyle[] = [
  { id: 'heading', label: 'Heading', font: 'pagella', preview: 28, build: (_d, k) => ({ fraction: 0.8, fields: { name: 'Heading', text: 'Your heading', font: 'pagella', size: Math.round(104 * k), align: 'center', lineHeight: 1.1, role: 'title' } }) },
  { id: 'handwriting', label: 'Handwriting', font: 'chorus', preview: 32, build: (_d, k) => ({ fraction: 0.8, fields: { name: 'Handwriting', text: 'With all my love', font: 'chorus', size: Math.round(120 * k), align: 'center', lineHeight: 1.1, role: 'title' } }) },
  { id: 'subheading', label: 'Subheading', font: 'lora', italic: true, preview: 20, build: (_d, k) => ({ fraction: 0.75, fields: { name: 'Subheading', text: 'A smaller line to go with it', font: 'lora', italic: true, size: Math.round(56 * k), align: 'center', lineHeight: 1.25, role: 'body' } }) },
  { id: 'paragraph', label: 'Paragraph', font: 'lora', preview: 16, build: (_d, k) => ({ fraction: 0.75, fields: { name: 'Message', text: 'Write your message here. Say the thing you have been meaning to say.', font: 'lora', size: Math.round(42 * k), align: 'left', lineHeight: 1.5, role: 'body' } }) },
  {
    id: 'note',
    label: 'Note card',
    font: 'lora',
    preview: 16,
    build: (_d, k) => ({ fraction: 0.7, fields: { name: 'Note card', text: 'A few words on a little card.', font: 'lora', size: Math.round(40 * k), align: 'center', lineHeight: 1.45, fill: '#FFFDF9', padding: Math.round(36 * k), radius: Math.round(14 * k), role: 'body' } }),
  },
  { id: 'signature', label: 'Signature', font: 'chorus', preview: 26, build: (d, k) => ({ fraction: 0.5, fields: { name: 'Signature', text: d.sender ? d.sender : 'Your name', font: 'chorus', size: Math.round(84 * k), align: 'right', lineHeight: 1.1, role: 'signature', color: PALETTE.deepRose } }) },
  { id: 'date', label: 'Date', font: 'cursor', preview: 15, build: (_d, k) => ({ fraction: 0.5, fields: { name: 'Date', text: dateText(), font: 'cursor', size: Math.round(36 * k), align: 'center', lineHeight: 1.3, role: 'date', letterSpacing: 40 } }) },
  { id: 'place', label: 'Place', font: 'cursor', preview: 15, build: (_d, k) => ({ fraction: 0.5, fields: { name: 'Place', text: 'Somewhere we loved', font: 'cursor', size: Math.round(34 * k), align: 'center', lineHeight: 1.3, role: 'location', letterSpacing: 40 } }) },
  { id: 'caption', label: 'Small caption', font: 'lora', italic: true, preview: 14, build: (_d, k) => ({ fraction: 0.6, fields: { name: 'Caption', text: 'A caption for a photo', font: 'lora', italic: true, size: Math.round(32 * k), align: 'center', lineHeight: 1.35, role: 'caption', color: '#675760' } }) },
];

export function TextPanel() {
  const { editor, actions } = useStudio();
  const add = (style: TextStyle) => {
    const doc = editor.state().doc;
    const k = Math.min(doc.width, doc.height) / 1080;
    const { fraction, fields } = style.build(doc, k);
    const face = nearestStyle(fields.font ?? 'lora', fields.weight ?? 400, fields.italic ?? false);
    const size = fields.size ?? 56;
    actions.addObjects([newTextObject({ w: Math.round(doc.width * fraction), h: Math.round(size * 1.5), weight: face.weight, ...fields, italic: face.italic })], { edit: true });
  };
  return (
    <div className="panel-body">
      <PanelHead title="Text">Add words, then type straight onto the page. Double-click any text to change it.</PanelHead>
      <ul className="text-styles">
        {STYLES.map((s) => (
          <li key={s.id}>
            <button type="button" className="text-style" onClick={() => add(s)}>
              <span style={{ fontFamily: fontStack(s.font), fontStyle: s.italic ? 'italic' : 'normal', fontSize: s.preview }}>{s.label}</span>
              <span className="sr-only"> (add to the page)</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
