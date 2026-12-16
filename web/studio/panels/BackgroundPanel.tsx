// What the page is made of: a colour, a gradient, a sheet of paper, a pattern or one of the person's photos,
// plus an optional border and rounded corners.

import { useEffect, useState } from 'react';
import { PATTERNS, TEXTURES, patternSvg } from '../../../shared/backgrounds.ts';
import { PALETTE } from '../../../shared/color.ts';
import type { Background, Border } from '../../../shared/types.ts';
import { Icon } from '../../lib/icons.tsx';
import { Choice, ColorField, SliderField, SWATCHES } from '../fields.tsx';
import { useStudio } from '../context.tsx';
import { currentPage } from '../editor.ts';
import { useMediaMap } from '../hooks.ts';
import * as ops from '../ops.ts';
import { PanelHead } from './common.tsx';

type Tab = 'colour' | 'gradient' | 'paper' | 'pattern' | 'photo';

const tabOf = (bg: Background): Tab => (bg.kind === 'solid' ? 'colour' : bg.kind === 'gradient' ? 'gradient' : bg.kind === 'texture' ? 'paper' : bg.kind === 'pattern' ? 'pattern' : 'photo');

const GRADIENTS = [
  { id: 'rose', label: 'Rose petal', from: '#F4DCE3', to: '#FFF8F1', angle: 160 },
  { id: 'garden', label: 'Morning garden', from: '#DDE8D6', to: '#FFF8F1', angle: 180 },
  { id: 'lavender', label: 'Lavender dusk', from: '#E9E0F4', to: '#F4DCE3', angle: 150 },
  { id: 'candle', label: 'Candlelight', from: '#FBE9D0', to: '#F4DCE3', angle: 200 },
  { id: 'peach', label: 'Peach sky', from: '#F2C6A0', to: '#F4DCE3', angle: 170 },
  { id: 'night', label: 'Midnight letter', from: '#30262C', to: '#5B3A4A', angle: 160 },
];

const BORDERS: { value: Border['style']; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'line', label: 'Line' },
  { value: 'double', label: 'Double' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'dotted', label: 'Dotted' },
];

function PatternSample({ id, color, base }: { id: string; color: string; base: string }) {
  const p = patternSvg(id, color, base, 0.6, `pp-${id}`);
  return <svg viewBox="0 0 72 72" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: `<defs>${p.defs}</defs><rect width="72" height="72" fill="${p.baseFill}"/><rect width="72" height="72" fill="${p.fill}"/>` }} />;
}

export function BackgroundPanel() {
  const { editor, actions } = useStudio();
  const state = editor.store.use();
  const page = currentPage(state);
  const bg = page.bg;
  const media = actions.media.use();
  const mediaMap = useMediaMap(true);
  const [tab, setTab] = useState<Tab>(tabOf(bg));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setTab(tabOf(page.bg)), [page.id]);

  const setBg = (next: Background, key = 'bg') => editor.commit((d) => ops.setPageProps(d, editor.state().page, { bg: next }), `${key}:${page.id}`);
  const setBorder = (patch: Partial<Border>, key: string) => editor.commit((d) => ops.setPageProps(d, editor.state().page, { border: { ...currentPage(editor.state()).border, ...patch } }), `border-${key}:${page.id}`);

  return (
    <div className="panel-body">
      <PanelHead title="Background">Choose what the page is made of, then give it a border if you like.</PanelHead>
      <Choice
        label="Kind of background"
        dense
        value={tab}
        onChange={setTab}
        options={[
          { value: 'colour', label: 'Colour' },
          { value: 'gradient', label: 'Gradient' },
          { value: 'paper', label: 'Paper' },
          { value: 'pattern', label: 'Pattern' },
          { value: 'photo', label: 'Photo' },
        ]}
      />

      {tab === 'colour' ? (
        <>
          <div className="swatch-grid swatch-grid-big" role="group" aria-label="Background colours">
            {SWATCHES.map((c) => (
              <button key={c} type="button" className={bg.kind === 'solid' && bg.color.toUpperCase() === c ? 'swatch-cell is-on' : 'swatch-cell'} style={{ background: c }} aria-label={c} aria-pressed={bg.kind === 'solid' && bg.color.toUpperCase() === c} onClick={() => setBg({ kind: 'solid', color: c })} />
            ))}
          </div>
          <ColorField label="Any colour" value={bg.kind === 'solid' ? bg.color : null} noneLabel="Choose" onChange={(c) => c && setBg({ kind: 'solid', color: c }, 'bg-colour')} />
        </>
      ) : null}

      {tab === 'gradient' ? (
        <>
          <ul className="bg-grid">
            {GRADIENTS.map((g) => (
              <li key={g.id}>
                <button type="button" className="bg-tile" style={{ background: `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})` }} title={g.label} aria-pressed={bg.kind === 'gradient' && bg.from === g.from && bg.to === g.to} onClick={() => setBg({ kind: 'gradient', from: g.from, to: g.to, angle: g.angle })}>
                  <span className="sr-only">{g.label}</span>
                </button>
              </li>
            ))}
          </ul>
          {bg.kind === 'gradient' ? (
            <>
              <ColorField label="From" value={bg.from} onChange={(c) => c && setBg({ ...bg, from: c }, 'bg-from')} />
              <ColorField label="To" value={bg.to} onChange={(c) => c && setBg({ ...bg, to: c }, 'bg-to')} />
              <SliderField label="Direction" value={bg.angle} min={0} max={360} step={5} format={(v) => `${v}°`} onChange={(v) => setBg({ ...bg, angle: v }, 'bg-angle')} />
            </>
          ) : (
            <p className="panel-note">Choose a gradient to start, then change its colours.</p>
          )}
        </>
      ) : null}

      {tab === 'paper' ? (
        <>
          <ul className="bg-grid">
            {TEXTURES.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  className="bg-tile"
                  style={{ backgroundColor: t.base, backgroundImage: `url(/textures/${t.id}.png)`, backgroundSize: '96px' }}
                  title={t.label}
                  aria-pressed={bg.kind === 'texture' && bg.id === t.id}
                  onClick={() => setBg({ kind: 'texture', id: t.id, base: bg.kind === 'texture' ? bg.base : t.base, strength: bg.kind === 'texture' ? bg.strength : 1 })}
                >
                  <span className="sr-only">{t.label}</span>
                </button>
              </li>
            ))}
          </ul>
          {bg.kind === 'texture' ? (
            <>
              <ColorField label="Paper colour" value={bg.base} onChange={(c) => c && setBg({ ...bg, base: c }, 'bg-base')} />
              <SliderField label="Texture" value={Math.round(bg.strength * 100)} min={0} max={100} format={(v) => `${v}%`} onChange={(v) => setBg({ ...bg, strength: v / 100 }, 'bg-strength')} />
            </>
          ) : (
            <p className="panel-note">Choose a paper to start, then tint it.</p>
          )}
        </>
      ) : null}

      {tab === 'pattern' ? (
        <>
          <ul className="bg-grid">
            {PATTERNS.map((p) => {
              const color = bg.kind === 'pattern' ? bg.color : PALETTE.dustyRose;
              const base = bg.kind === 'pattern' ? bg.base : PALETTE.ivory;
              return (
                <li key={p.id}>
                  <button type="button" className="bg-tile" title={p.label} aria-pressed={bg.kind === 'pattern' && bg.id === p.id} onClick={() => setBg({ kind: 'pattern', id: p.id, color, base, scale: bg.kind === 'pattern' ? bg.scale : 1 })}>
                    <PatternSample id={p.id} color={color} base={base} />
                    <span className="sr-only">{p.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {bg.kind === 'pattern' ? (
            <>
              <ColorField label="Pattern colour" value={bg.color} onChange={(c) => c && setBg({ ...bg, color: c }, 'bg-pcolor')} />
              <ColorField label="Behind it" value={bg.base} onChange={(c) => c && setBg({ ...bg, base: c }, 'bg-pbase')} />
              <SliderField label="Size" value={bg.scale} min={0.5} max={3} step={0.1} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setBg({ ...bg, scale: v }, 'bg-pscale')} />
            </>
          ) : (
            <p className="panel-note">Choose a pattern to start, then pick its colours.</p>
          )}
        </>
      ) : null}

      {tab === 'photo' ? (
        <>
          {media.length === 0 ? (
            <div className="panel-empty">
              <p>Upload a photo first, then choose it here.</p>
              <button type="button" className="btn btn-secondary btn-small" onClick={() => actions.openPhotos()}>
                Go to photos
              </button>
            </div>
          ) : (
            <ul className="bg-grid">
              {media.map((m, i) => (
                <li key={m.id}>
                  <button type="button" className="bg-tile" style={{ backgroundImage: `url(${mediaMap[m.id]?.url ?? m.thumbUrl})`, backgroundSize: 'cover' }} aria-pressed={bg.kind === 'image' && bg.mediaId === m.id} onClick={() => setBg({ kind: 'image', mediaId: m.id, fit: bg.kind === 'image' ? bg.fit : 'cover', dim: bg.kind === 'image' ? bg.dim : 0 })}>
                    <span className="sr-only">Use photo {i + 1} as the background</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {bg.kind === 'image' ? (
            <>
              <Choice
                label="How the photo fills the page"
                value={bg.fit}
                onChange={(v) => setBg({ ...bg, fit: v })}
                options={[
                  { value: 'cover', label: 'Fill the page' },
                  { value: 'contain', label: 'Show all of it' },
                ]}
              />
              <SliderField label="Darken for easier reading" value={Math.round(bg.dim * 100)} min={0} max={80} format={(v) => `${v}%`} onChange={(v) => setBg({ ...bg, dim: v / 100 }, 'bg-dim')} />
            </>
          ) : null}
        </>
      ) : null}

      <h3 className="panel-subhead">Border</h3>
      <Choice label="Border style" wrap value={page.border.style} onChange={(v) => setBorder({ style: v, width: page.border.width || 4 }, 'style')} options={BORDERS} />
      {page.border.style !== 'none' ? (
        <>
          <ColorField label="Border colour" value={page.border.color} onChange={(c) => c && setBorder({ color: c }, 'color')} />
          <SliderField label="Thickness" value={page.border.width} min={1} max={40} onChange={(v) => setBorder({ width: v }, 'width')} />
          <SliderField label="Distance from the edge" value={page.border.inset} min={0} max={200} onChange={(v) => setBorder({ inset: v }, 'inset')} />
        </>
      ) : null}
      <SliderField label="Rounded page corners" value={page.cornerRadius} min={0} max={200} onChange={(v) => editor.commit((d) => ops.setPageProps(d, editor.state().page, { cornerRadius: v }), `corner:${page.id}`)} />

      {state.doc.pages.length > 1 ? (
        <button type="button" className="btn btn-secondary btn-small btn-block" onClick={() => editor.commit((d) => ops.applyLookToAll(d, editor.state().page))}>
          <Icon name="layers" size={16} /> Use this look on every page
        </button>
      ) : null}
    </div>
  );
}
