// Simple shapes: blocks of colour to sit behind words, hearts and stars, frames and dividing lines.

import { PALETTE } from '../../../shared/color.ts';
import { shapeBody } from '../../../shared/render.ts';
import { newShapeObject } from '../../../shared/scene.ts';
import type { ShapeObj } from '../../../shared/types.ts';
import { useStudio } from '../context.tsx';
import { PanelHead } from './common.tsx';

interface ShapeStyle {
  id: string;
  label: string;
  fields: Partial<ShapeObj>;
  /** the proportions of a new one, as a fraction of the page's shorter side */
  w: number;
  h: number;
}

const SHAPES: ShapeStyle[] = [
  { id: 'rect', label: 'Rectangle', fields: { shape: 'rect', fill: PALETTE.blush }, w: 0.5, h: 0.34 },
  { id: 'rounded', label: 'Rounded rectangle', fields: { shape: 'rect', fill: '#DDE8D6', radius: 56 }, w: 0.5, h: 0.34 },
  { id: 'circle', label: 'Circle', fields: { shape: 'ellipse', fill: '#E9E0F4' }, w: 0.36, h: 0.36 },
  { id: 'heart', label: 'Heart', fields: { shape: 'heart', fill: PALETTE.dustyRose }, w: 0.3, h: 0.28 },
  { id: 'star', label: 'Star', fields: { shape: 'star', fill: '#D9B25F' }, w: 0.24, h: 0.24 },
  { id: 'arch', label: 'Arch', fields: { shape: 'arch', fill: '#F2C6A0' }, w: 0.3, h: 0.42 },
  { id: 'blob', label: 'Soft blob', fields: { shape: 'blob', fill: '#DDE8D6' }, w: 0.4, h: 0.36 },
  { id: 'frame', label: 'Outlined rectangle', fields: { shape: 'rect', fill: null, stroke: PALETTE.deepRose, strokeWidth: 6, radius: 14 }, w: 0.5, h: 0.34 },
  { id: 'line', label: 'Line', fields: { shape: 'line', fill: null, stroke: PALETTE.dustyRose, strokeWidth: 6 }, w: 0.5, h: 0.03 },
];

function Sample({ s }: { s: ShapeStyle }) {
  const box = 76;
  const o = newShapeObject({ ...s.fields, w: s.fields.shape === 'line' ? box : box * Math.min(1, s.w / s.h), h: s.fields.shape === 'line' ? 24 : box * Math.min(1, s.h / s.w) });
  return (
    <svg viewBox="0 0 100 100" width="52" height="52" aria-hidden="true" focusable="false">
      <g transform={`translate(${(100 - o.w) / 2} ${(100 - o.h) / 2})`} dangerouslySetInnerHTML={{ __html: shapeBody({ ...o, strokeWidth: Math.min(o.strokeWidth, 3), radius: Math.min(o.radius, 14) }) }} />
    </svg>
  );
}

export function ShapesPanel() {
  const { editor, actions } = useStudio();
  const add = (s: ShapeStyle) => {
    const doc = editor.state().doc;
    const side = Math.min(doc.width, doc.height);
    const isLine = s.fields.shape === 'line';
    actions.addObjects([newShapeObject({ name: s.label, ...s.fields, w: Math.round(side * s.w), h: isLine ? 24 : Math.round(side * s.h) })]);
  };
  return (
    <div className="panel-body">
      <PanelHead title="Shapes">Blocks of colour to sit behind words, and little shapes to scatter.</PanelHead>
      <ul className="shape-grid">
        {SHAPES.map((s) => (
          <li key={s.id}>
            <button type="button" className="shape-tile" onClick={() => add(s)} title={s.label}>
              <Sample s={s} />
              <span className="sr-only">Add a {s.label.toLowerCase()}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
