// Animation: how each thing arrives, effects that drift over the whole page, how long the page rests, and a
// timeline to see and move when things happen. Playing it here shows exactly what the recipient will see.

import { useRef, useState } from 'react';
import { FX_PRESETS, PRESET_BY_ID, newAnim, pageDuration, presetsFor, type AnimPreset } from '../../../shared/anim.ts';
import { uid } from '../../../shared/ids.ts';
import { REST } from '../../../shared/render.ts';
import type { Ease, FxSpec, Obj, Page } from '../../../shared/types.ts';
import { Icon } from '../../lib/icons.tsx';
import { Link } from '../../lib/router.tsx';
import { sessionStore } from '../../lib/session.ts';
import { useReducedMotion } from '../../lib/use.ts';
import { Choice, ColorField, NumberField, SliderField } from '../fields.tsx';
import { useStudio } from '../context.tsx';
import { currentPage, selectedObjects } from '../editor.ts';
import * as ops from '../ops.ts';
import { playPreview, scrubPreview, stopPreview } from '../preview.ts';
import { PanelHead } from './common.tsx';

const EASES: { value: Ease; label: string }[] = [
  { value: 'out', label: 'Smooth' },
  { value: 'inOut', label: 'Gentle' },
  { value: 'spring', label: 'Springy' },
  { value: 'linear', label: 'Steady' },
];

const labelOf = (o: Obj): string => (o.type === 'text' ? o.text.replace(/\s+/g, ' ').trim().slice(0, 24) || o.name : o.name);

/** One bar on the timeline. Drag it, or use the arrow keys, to change when the animation starts. */
function Bar({ o, total, pageIndex }: { o: Obj; total: number; pageIndex: number }) {
  const { editor } = useStudio();
  const drag = useRef<{ x0: number; start0: number; width: number } | null>(null);
  const anim = o.anim;
  if (!anim) return null;
  const pct = (ms: number) => `${Math.max(0, Math.min(100, (ms / total) * 100))}%`;
  const move = (start: number) => {
    const s = Math.max(0, Math.min(60_000, Math.round(start / 100) * 100));
    editor.gesture.preview((base) => ops.mapObjects(base, pageIndex, [o.id], (x) => (x.anim ? { ...x, anim: { ...x.anim, start: s } } : x)));
  };
  return (
    <button
      type="button"
      className="tl-bar"
      style={{ left: pct(anim.start), width: `max(10px, ${Math.min(100, (anim.duration / total) * 100)}%)` }}
      aria-label={`${labelOf(o)}: starts at ${(anim.start / 1000).toFixed(1)} seconds and lasts ${(anim.duration / 1000).toFixed(1)} seconds. Use the arrow keys to start it earlier or later.`}
      onPointerDown={(e) => {
        const track = e.currentTarget.parentElement;
        if (!track) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x0: e.clientX, start0: anim.start, width: track.getBoundingClientRect().width };
        editor.select([o.id]);
        editor.gesture.begin();
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d && d.width > 0) move(d.start0 + ((e.clientX - d.x0) / d.width) * total);
      }}
      onPointerUp={() => {
        if (drag.current) editor.gesture.end();
        drag.current = null;
      }}
      onPointerCancel={() => {
        editor.gesture.cancel();
        drag.current = null;
      }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 500 : 100;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          const next = Math.max(0, anim.start + (e.key === 'ArrowLeft' ? -step : step));
          editor.patch([o.id], { anim: { ...anim, start: next } }, `anim-start:${o.id}`);
        }
      }}
    />
  );
}

function Timeline({ page, pageIndex }: { page: Page; pageIndex: number }) {
  const { editor, ui } = useStudio();
  const { t } = ui.use();
  const state = editor.store.use();
  const rows = page.objects.filter((o) => o.anim);
  const total = Math.max(2000, Math.ceil(pageDuration(page) / 500) * 500);
  if (rows.length === 0) return <p className="panel-note">Things that have an animation appear here, so you can see who arrives when.</p>;
  return (
    <div className="timeline">
      <div className="tl-ruler" aria-hidden="true">
        <span>0 s</span>
        <span>{(total / 2000).toFixed(1)} s</span>
        <span>{(total / 1000).toFixed(1)} s</span>
      </div>
      <ul className="tl-rows">
        {rows.map((o) => (
          <li key={o.id} className={state.selection.includes(o.id) ? 'tl-row is-selected' : 'tl-row'}>
            <button type="button" className="tl-name" onClick={() => editor.select([o.id])}>
              {labelOf(o)}
            </button>
            <div className="tl-track">
              <Bar o={o} total={total} pageIndex={pageIndex} />
              {t !== REST ? <span className="tl-playhead" style={{ left: `${Math.min(100, (t / total) * 100)}%` }} aria-hidden="true" /> : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AnimatePanel() {
  const { editor, ui } = useStudio();
  const state = editor.store.use();
  const page = currentPage(state);
  const { t, playing } = ui.use();
  const session = sessionStore.use();
  const reduced = useReducedMotion();
  const [note, setNote] = useState<AnimPreset | null>(null);
  const selected = selectedObjects(state);
  const one = selected.length === 1 ? (selected[0] as Obj) : null;
  const total = pageDuration(page);
  const allFree = Boolean(session.payload?.capabilities.allFree);
  const owns = (p: AnimPreset) => allFree || p.collection === null || session.entitlements.includes(p.collection);
  const previewing = playing || t !== REST;

  const setAnim = (o: Obj, preset: AnimPreset | null) => {
    if (!preset) return editor.patch([o.id], { anim: null }, `anim:${o.id}`);
    if (!owns(preset)) return setNote(preset);
    setNote(null);
    // a new entrance starts where the last entrance on the page ends, ignoring looping ambient motions
    const latest = page.objects.reduce(
      (m, x) => (x.anim && PRESET_BY_ID[x.anim.preset]?.kind === 'entrance' ? Math.max(m, x.anim.start + x.anim.duration) : m),
      0,
    );
    const start = preset.kind === 'ambient' ? 0 : Math.min(latest, 12000);
    editor.patch([o.id], { anim: newAnim(preset.id, start, o.type === 'text' ? o.text.length : 0) }, `anim:${o.id}`);
  };

  const updateFx = (id: string, patch: Partial<FxSpec>, key: string) =>
    editor.commit((d) => {
      const p = currentPage(editor.state());
      return ops.setPageProps(d, editor.state().page, { fx: p.fx.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
    }, `fx-${key}:${id}`);
  const addFx = (p: AnimPreset) => {
    if (!owns(p)) return setNote(p);
    setNote(null);
    const fx: FxSpec = { id: uid('fx'), preset: p.id, density: 3, seed: Math.floor(Math.random() * 2 ** 31), start: 0, color: null };
    editor.commit((d) => ops.setPageProps(d, editor.state().page, { fx: [...currentPage(editor.state()).fx, fx] }));
  };
  const removeFx = (id: string) => editor.commit((d) => ops.setPageProps(d, editor.state().page, { fx: currentPage(editor.state()).fx.filter((f) => f.id !== id) }));

  return (
    <div className="panel-body">
      <PanelHead title="Animation">Make things arrive gently, one after another. Everything here is optional.</PanelHead>

      <div className="play-bar">
        {previewing ? (
          <button type="button" className="btn btn-secondary btn-small" onClick={() => stopPreview(ui)}>
            <Icon name="stop" size={16} /> Back to editing
          </button>
        ) : (
          <button type="button" className="btn btn-primary btn-small" onClick={() => playPreview(ui, page)}>
            <Icon name="play" size={16} /> Play this page
          </button>
        )}
        <span className="muted small">{(total / 1000).toFixed(1)} s in all</span>
      </div>
      {reduced ? <p className="panel-note">Your device asks for less motion. Playing here is only for you; the person who opens the wish is not forced to watch it.</p> : null}
      <SliderField label="Look at one moment" value={t === REST ? 0 : t} min={0} max={Math.max(total, 1000)} step={50} format={(v) => `${(v / 1000).toFixed(1)} s`} onChange={(v) => scrubPreview(ui, v)} />

      <h3 className="panel-subhead">Entrance & cute motion</h3>
      {one ? (
        <>
          <ul className="preset-list">
            <li>
              <button type="button" className="preset" aria-pressed={!one.anim} onClick={() => setAnim(one, null)}>
                <strong>None</strong>
                <span>It is there when the page opens.</span>
              </button>
            </li>
            {presetsFor(one.type)
              .filter((p) => p.kind === 'entrance')
              .map((p) => (
                <li key={p.id}>
                  <button type="button" className="preset" aria-pressed={one.anim?.preset === p.id} onClick={() => setAnim(one, p)}>
                    <strong>
                      {p.label}
                      {owns(p) ? null : (
                        <span className="preset-lock">
                          <Icon name="lock" size={13} />
                          <span className="sr-only">Premium</span>
                        </span>
                      )}
                    </strong>
                    <span>{p.blurb}</span>
                  </button>
                </li>
              ))}
          </ul>
          <h4 className="panel-subhead">Continuous cute motion</h4>
          <ul className="preset-list">
            {presetsFor(one.type)
              .filter((p) => p.kind === 'ambient')
              .map((p) => (
                <li key={p.id}>
                  <button type="button" className="preset" aria-pressed={one.anim?.preset === p.id} onClick={() => setAnim(one, p)}>
                    <strong>{p.label}</strong>
                    <span>{p.blurb}</span>
                  </button>
                </li>
              ))}
          </ul>
          {one.anim && PRESET_BY_ID[one.anim.preset]?.kind === 'entrance' ? (
            <div className="anim-settings">
              <div className="ins-grid-2">
                <NumberField label="Starts at (s)" value={one.anim.start / 1000} min={0} max={600} step={0.1} decimals={1} onChange={(v) => editor.patch([one.id], { anim: { ...(one.anim as NonNullable<Obj['anim']>), start: Math.round(v * 1000) } }, `anim-start:${one.id}`)} />
                <NumberField label="Lasts (s)" value={one.anim.duration / 1000} min={0.1} max={120} step={0.1} decimals={1} onChange={(v) => editor.patch([one.id], { anim: { ...(one.anim as NonNullable<Obj['anim']>), duration: Math.round(v * 1000) } }, `anim-duration:${one.id}`)} />
              </div>
              <Choice label="Pace" wrap value={one.anim.ease} onChange={(v) => editor.patch([one.id], { anim: { ...(one.anim as NonNullable<Obj['anim']>), ease: v } }, `anim-ease:${one.id}`)} options={EASES} />
              {PRESET_BY_ID[one.anim.preset]?.directional ? (
                <Choice
                  label="Comes in from"
                  value={one.anim.direction}
                  onChange={(v) => editor.patch([one.id], { anim: { ...(one.anim as NonNullable<Obj['anim']>), direction: v } }, `anim-dir:${one.id}`)}
                  options={[
                    { value: 'left', label: 'Left' },
                    { value: 'right', label: 'Right' },
                    { value: 'up', label: 'Below' },
                    { value: 'down', label: 'Above' },
                  ]}
                />
              ) : null}
            </div>
          ) : null}
        </>
      ) : (
        <p className="panel-note">{selected.length > 1 ? 'Select one thing at a time to choose how it arrives.' : 'Select something on the page to choose how it arrives.'}</p>
      )}

      {note ? (
        <div className="lock-note" role="status">
          <p>
            <strong>{note.label}</strong> is part of a premium pack. Add it from the shop to use it.
          </p>
          <div className="lock-note-actions">
            <Link to="/shop" className="btn btn-primary btn-small">
              See the pack
            </Link>
            <button type="button" className="btn btn-quiet btn-small" onClick={() => setNote(null)}>
              Not now
            </button>
          </div>
        </div>
      ) : null}

      <h3 className="panel-subhead">Effects over the page</h3>
      {page.fx.length > 0 ? (
        <ul className="fx-list">
          {page.fx.map((f) => (
            <li key={f.id} className="fx-item">
              <div className="fx-head">
                <strong>{PRESET_BY_ID[f.preset]?.label ?? f.preset}</strong>
                <button type="button" className="icon-button icon-button-small" aria-label={`Remove ${PRESET_BY_ID[f.preset]?.label ?? 'effect'}`} onClick={() => removeFx(f.id)}>
                  <Icon name="trash" size={16} />
                </button>
              </div>
              <SliderField label="Amount" value={f.density} min={1} max={5} onChange={(v) => updateFx(f.id, { density: v }, 'density')} />
              <ColorField label="Colour" value={f.color} allowNone noneLabel="Natural colours" onChange={(c) => updateFx(f.id, { color: c }, 'color')} />
            </li>
          ))}
        </ul>
      ) : null}
      <div className="chip-row">
        {FX_PRESETS.map((p) => (
          <button key={p.id} type="button" className="chip" title={p.blurb} disabled={page.fx.length >= 6} onClick={() => addFx(p)}>
            {owns(p) ? <Icon name="plus" size={14} /> : <Icon name="lock" size={14} />} {p.label}
          </button>
        ))}
      </div>
      {page.fx.length >= 6 ? <p className="panel-note">A page can have up to six effects.</p> : null}

      <h3 className="panel-subhead">Timeline</h3>
      <Timeline page={page} pageIndex={state.page} />
      <SliderField label="Rest on this page for" value={page.hold / 1000} min={0} max={20} step={0.5} format={(v) => `${v} s`} onChange={(v) => editor.commit((d) => ops.setPageProps(d, editor.state().page, { hold: Math.round(v * 1000) }), `hold:${page.id}`)} />
    </div>
  );
}
