// The settings of whatever is selected: its words, picture, colours, size and place. With nothing selected it
// shows the page itself (its size, its name, who the wish is for and how it opens).

import { useEffect, useRef, useState } from 'react';
import { PRESET_BY_ID } from '../../shared/anim.ts';
import { SOUNDSCAPES } from '../../shared/audio.ts';
import { FONTS, canBold, canItalic, fontDef, fontStack, nearestStyle } from '../../shared/fonts.ts';
import { FORMATS, MAX_SIDE, MIN_SIDE, clampSize } from '../../shared/formats.ts';
import { MIN_BOX } from '../../shared/geometry.ts';
import { OCCASIONS } from '../../shared/occasions.ts';
import { LIMITS } from '../../shared/scene.ts';
import type { AssetObj, ImageFilter, ImageFrame, ImageObj, Mode, Obj, OccasionId, ShapeKind, ShapeObj, SoundscapeId, TextObj } from '../../shared/types.ts';
import { drawingsStore } from '../lib/catalog.ts';
import { loadFontsFor } from '../lib/draw.ts';
import { Icon } from '../lib/icons.tsx';
import { extractPaletteFromUrl } from '../lib/palette.ts';
import { startSoundscape, type SoundHandle } from '../lib/sound.ts';
import { toast } from '../lib/toast.tsx';
import { ColorField, Choice, NumberField, Section, SliderField, TextField, ToolButton } from './fields.tsx';
import { useStudio } from './context.tsx';
import { currentPage, selectedObjects } from './editor.ts';
import * as ops from './ops.ts';
import { stopPreview } from './preview.ts';

const TYPE_LABEL: Record<Obj['type'], string> = { text: 'Text', image: 'Photo', asset: 'Illustration', shape: 'Shape' };

/** A font menu that shows each font in its own letters. */
function FontField({ value, onChange }: { value: string; onChange: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (root.current && e.target instanceof Node && !root.current.contains(e.target)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);
  const def = fontDef(value);
  return (
    <div className="ins-field font-field" ref={root}>
      <span className="ins-label" id="font-field-label">
        Font
      </span>
      <button ref={button} type="button" className="font-button" style={{ fontFamily: fontStack(value) }} aria-haspopup="true" aria-expanded={open} aria-labelledby="font-field-label font-field-value" onClick={() => setOpen((o) => !o)}>
        <span id="font-field-value">{def.label}</span>
        <Icon name="down" size={14} />
      </button>
      {open ? (
        <div className="font-pop" role="group" aria-label="Fonts">
          {FONTS.map((f) => (
            <button
              key={f.key}
              type="button"
              className={f.key === value ? 'font-option is-on' : 'font-option'}
              aria-pressed={f.key === value}
              onClick={() => {
                onChange(f.key);
                setOpen(false);
                button.current?.focus();
              }}
            >
              <span className="font-sample" style={{ fontFamily: fontStack(f.key) }}>
                {f.label}
              </span>
              <span className="font-note">{f.note}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// ---- position, size, order ------------------------------------------------------------------------------

function Arrange({ o }: { o: Obj }) {
  const { editor } = useStudio();
  const [keep, setKeep] = useState(o.type === 'image' || o.type === 'asset');
  const set = (fields: ops.ObjPatch, key: string) => editor.patch([o.id], fields, `${key}:${o.id}`);
  const ratio = o.h > 0 ? o.w / o.h : 1;
  const off = o.locked;
  return (
    <>
      <Section title="Position and size" hint={off ? 'This is locked. Unlock it to move or resize it.' : undefined}>
        <div className="ins-grid-2">
          <NumberField label="Left" value={o.x} min={-LIMITS.COORD} max={LIMITS.COORD} disabled={off} onChange={(v) => set({ x: v }, 'x')} />
          <NumberField label="Top" value={o.y} min={-LIMITS.COORD} max={LIMITS.COORD} disabled={off} onChange={(v) => set({ y: v }, 'y')} />
          <NumberField label="Width" value={o.w} min={MIN_BOX} max={6000} disabled={off} onChange={(v) => set(keep && o.type !== 'text' ? { w: v, h: Math.max(MIN_BOX, Math.round(v / ratio)) } : { w: v }, 'size')} />
          <NumberField label="Height" value={o.h} min={MIN_BOX} max={6000} disabled={off} onChange={(v) => set(keep && o.type !== 'text' ? { h: v, w: Math.max(MIN_BOX, Math.round(v * ratio)) } : { h: v }, 'size')} />
          <NumberField label="Turn" value={o.rot} min={-360} max={360} step={1} unit={'°'} disabled={off} onChange={(v) => set({ rot: v }, 'rot')} />
        </div>
        {o.type !== 'text' ? (
          <label className="check check-small">
            <input id={`keep-ratio-${o.id}`} name="keepRatio" type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            <span>Keep the proportions when resizing</span>
          </label>
        ) : null}
        <SliderField label="Opacity" value={Math.round(o.opacity * 100)} min={0} max={100} format={(v) => `${v}%`} onChange={(v) => set({ opacity: v / 100 }, 'opacity')} />
        <label className="check check-small">
          <input id={`shadow-${o.id}`} name="shadow" type="checkbox" checked={o.shadow} onChange={(e) => set({ shadow: e.target.checked }, 'shadow')} />
          <span>Soft shadow</span>
        </label>
      </Section>
      <Section title="Arrange">
        <div className="tool-row" role="group" aria-label="Stacking order">
          <ToolButton icon="front" label="Bring to the front" onClick={() => editor.reorderSelected('front')} />
          <ToolButton icon="up" label="Bring forward one step" onClick={() => editor.reorderSelected('forward')} />
          <ToolButton icon="down" label="Send back one step" onClick={() => editor.reorderSelected('backward')} />
          <ToolButton icon="back" label="Send to the back" onClick={() => editor.reorderSelected('back')} />
        </div>
        <div className="tool-row" role="group" aria-label="Line up on the page">
          <ToolButton icon="obj-left" label="Line up with the left edge" disabled={off} onClick={() => editor.align('left')} />
          <ToolButton icon="obj-center" label="Centre across the page" disabled={off} onClick={() => editor.align('center')} />
          <ToolButton icon="obj-right" label="Line up with the right edge" disabled={off} onClick={() => editor.align('right')} />
          <ToolButton icon="obj-top" label="Line up with the top edge" disabled={off} onClick={() => editor.align('top')} />
          <ToolButton icon="obj-middle" label="Centre down the page" disabled={off} onClick={() => editor.align('middle')} />
          <ToolButton icon="obj-bottom" label="Line up with the bottom edge" disabled={off} onClick={() => editor.align('bottom')} />
        </div>
        <div className="tool-row tool-row-wide">
          <ToolButton icon={o.locked ? 'lock' : 'unlock'} label={o.locked ? 'Unlock so it can be moved' : 'Lock so it cannot be moved by accident'} pressed={o.locked} text={o.locked ? 'Unlock' : 'Lock'} onClick={() => editor.patch([o.id], { locked: !o.locked }, `lock:${o.id}`)} />
          <ToolButton icon="copy" label="Make a copy" text="Duplicate" onClick={() => editor.duplicateSelected()} />
          <ToolButton icon="trash" label="Remove from the page" text="Delete" disabled={o.locked} onClick={() => editor.removeSelected()} />
        </div>
      </Section>
    </>
  );
}

function AnimationSummary({ o }: { o: Obj }) {
  const { ui } = useStudio();
  const preset = o.anim ? PRESET_BY_ID[o.anim.preset] : null;
  return (
    <Section title="Animation">
      <p className="ins-text">{preset && o.anim ? `${preset.label}, starting at ${(o.anim.start / 1000).toFixed(1)} s` : 'Not animated. It is simply there when the page opens.'}</p>
      <button type="button" className="btn btn-quiet btn-small" onClick={() => ui.set((s) => ({ ...s, panel: 'animate', sheet: 'panel' }))}>
        <Icon name="sparkle" size={16} /> {preset ? 'Change the animation' : 'Add an animation'}
      </button>
    </Section>
  );
}

function NameField({ o }: { o: Obj }) {
  const { editor } = useStudio();
  return (
    <header className="ins-head">
      <span className="ins-kind">{TYPE_LABEL[o.type]}</span>
      <input id={`obj-name-${o.id}`} name="objectName" className="input input-small ins-name" type="text" aria-label="Name in the layers list" value={o.name} maxLength={60} onChange={(e) => editor.patch([o.id], { name: e.target.value }, `name:${o.id}`)} />
    </header>
  );
}

// ---- text -----------------------------------------------------------------------------------------------

function TextInspector({ o }: { o: TextObj }) {
  const { editor } = useStudio();
  const set = (fields: ops.ObjPatch, key: string) => editor.patch([o.id], fields, `${key}:${o.id}`);
  const settle = () => {
    void loadFontsFor(editor.state().doc).then(() => editor.refitText());
  };
  const boldOk = canBold(o.font, o.italic);
  const italicOk = canItalic(o.font, o.weight);
  return (
    <>
      <NameField o={o} />
      <Section title="Words">
        <TextField label="Text" value={o.text} multiline rows={4} maxLength={LIMITS.MAX_TEXT_CHARS} onChange={(v) => set({ text: v }, 'text')} />
        <button type="button" className="btn btn-quiet btn-small" disabled={o.locked} onClick={() => editor.startEditing(o.id)}>
          <Icon name="edit" size={16} /> Type on the page
        </button>
      </Section>
      <Section title="Style">
        <FontField
          value={o.font}
          onChange={(key) => {
            const s = nearestStyle(key, o.weight, o.italic);
            set({ font: key, weight: s.weight, italic: s.italic }, 'font');
            settle();
          }}
        />
        <div className="ins-grid-2">
          <NumberField label="Size" value={o.size} min={8} max={800} onChange={(v) => set({ size: v }, 'size')} />
          <div className="ins-field">
            <span className="ins-label">Emphasis</span>
            <div className="tool-row tool-row-tight">
              <ToolButton
                icon="bold"
                label={boldOk ? 'Bold' : 'This font has no bold'}
                pressed={o.weight >= 600}
                disabled={!boldOk && o.weight < 600}
                onClick={() => {
                  set({ weight: o.weight >= 600 ? 400 : 700 }, 'weight');
                  settle();
                }}
              />
              <ToolButton
                icon="italic"
                label={italicOk ? 'Italic' : 'This font has no italic'}
                pressed={o.italic}
                disabled={!italicOk && !o.italic}
                onClick={() => {
                  set({ italic: !o.italic }, 'italic');
                  settle();
                }}
              />
            </div>
          </div>
        </div>
        <Choice
          label="Alignment"
          value={o.align}
          onChange={(v) => set({ align: v }, 'align')}
          options={[
            { value: 'left', label: 'Align left', icon: 'align-left', iconOnly: true },
            { value: 'center', label: 'Centre', icon: 'align-center', iconOnly: true },
            { value: 'right', label: 'Align right', icon: 'align-right', iconOnly: true },
          ]}
        />
        <ColorField label="Colour" value={o.color} onChange={(c) => c && set({ color: c }, 'color')} />
        <SliderField label="Letter spacing" value={o.letterSpacing} min={-50} max={400} step={5} format={(v) => `${v / 10}`} onChange={(v) => set({ letterSpacing: v }, 'spacing')} />
        <SliderField label="Line height" value={o.lineHeight} min={0.8} max={2.4} step={0.05} format={(v) => v.toFixed(2)} onChange={(v) => set({ lineHeight: v }, 'leading')} />
      </Section>
      <Section title="Behind the words">
        <ColorField label="Box colour" value={o.fill} allowNone noneLabel="No box" onChange={(c) => set({ fill: c }, 'fill')} />
        {o.fill ? (
          <>
            <SliderField label="Padding" value={o.padding} min={0} max={160} onChange={(v) => set({ padding: v }, 'padding')} />
            <SliderField label="Rounded corners" value={o.radius} min={0} max={200} onChange={(v) => set({ radius: v }, 'radius')} />
          </>
        ) : null}
      </Section>
      <Arrange o={o} />
      <AnimationSummary o={o} />
    </>
  );
}

// ---- photo ----------------------------------------------------------------------------------------------

const FRAMES: { value: ImageFrame; label: string }[] = [
  { value: 'none', label: 'Plain' },
  { value: 'polaroid', label: 'Polaroid' },
  { value: 'round', label: 'Round' },
  { value: 'arch', label: 'Arch' },
  { value: 'soft', label: 'Soft edge' },
  { value: 'tape', label: 'Taped' },
];

const PHOTO_FILTERS: { value: ImageFilter; label: string }[] = [
  { value: 'none', label: 'Original' },
  { value: 'warm', label: 'Warm film' },
  { value: 'vintage', label: 'Vintage' },
  { value: 'dreamy', label: 'Dreamy' },
  { value: 'golden', label: 'Golden' },
  { value: 'bw', label: 'Monochrome' },
];

function ImageInspector({ o }: { o: ImageObj }) {
  const { editor, actions } = useStudio();
  const media = actions.media.use();
  const cropping = editor.store.use().cropping === o.id;
  const [matching, setMatching] = useState(false);
  const set = (fields: ops.ObjPatch, key: string) => editor.patch([o.id], fields, `${key}:${o.id}`);
  const item = media.find((m) => m.id === o.mediaId);

  const applyMagicPalette = async () => {
    if (!item || matching) return;
    setMatching(true);
    try {
      const pal = await extractPaletteFromUrl(item.thumbUrl || item.url);
      const pgIndex = editor.state().page;
      editor.commit((d) => {
        const nextBg = ops.setPageProps(d, pgIndex, {
          bg: { kind: 'gradient', from: pal.bgFrom, to: pal.bgTo, angle: 145 },
          border: { ...(d.pages[pgIndex]?.border ?? { style: 'line', color: pal.accent, width: 3, inset: 28 }), color: pal.accent },
        });
        return ops.mapObjects(nextBg, pgIndex, null, (obj) => (obj.type === 'text' && !obj.locked ? { ...obj, color: pal.ink } : obj));
      });
      toast.success('Page colours matched to your photo.');
    } catch {
      toast.error('Could not sample colours from this photo.');
    } finally {
      setMatching(false);
    }
  };
  return (
    <>
      <NameField o={o} />
      <Section title="Photo">
        {o.mediaId ? (
          <div className="photo-current">
            {item ? <img src={item.thumbUrl} alt="" width={64} height={64} /> : <span className="photo-missing">Not available</span>}
            <div className="photo-actions">
              <button type="button" className="btn btn-quiet btn-small" onClick={() => actions.openPhotos(o.id)}>
                <Icon name="refresh" size={16} /> Replace
              </button>
              <button type="button" className="btn btn-quiet btn-small" onClick={() => set({ mediaId: '', zoom: 1, panX: 0, panY: 0 }, 'media')}>
                <Icon name="close" size={16} /> Empty the frame
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn btn-primary btn-small" onClick={() => actions.openPhotos(o.id)}>
            <Icon name="image" size={16} /> Add a photo
          </button>
        )}
        {o.mediaId ? (
          <>
            <Choice
              label="How the photo fills its frame"
              value={o.fit}
              onChange={(v) => set({ fit: v }, 'fit')}
              options={[
                { value: 'cover', label: 'Fill the frame' },
                { value: 'contain', label: 'Show all of it' },
              ]}
            />
            <SliderField label="Zoom" value={o.zoom} min={1} max={6} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ zoom: v }, 'zoom')} />
            <div className="tool-row tool-row-wide">
              <ToolButton icon="crop" label={cropping ? 'Finish moving the photo' : 'Move the photo inside its frame'} pressed={cropping} text={cropping ? 'Done' : 'Crop'} onClick={() => (cropping ? editor.stopCropping() : editor.startCropping(o.id))} />
              <ToolButton icon="refresh" label="Centre the photo and reset the zoom" text="Reset" onClick={() => set({ zoom: 1, panX: 0, panY: 0 }, 'reset')} />
            </div>
          </>
        ) : null}
        <TextField label="Description for screen readers" value={o.alt} maxLength={200} placeholder="Friends laughing on a bench" hint="Read out to people who cannot see the photo." onChange={(v) => set({ alt: v }, 'alt')} />
      </Section>
      <Section title="Frame">
        <div className="chip-row" role="group" aria-label="Frame style">
          {FRAMES.map((f) => (
            <button key={f.value} type="button" className="chip" aria-pressed={o.frame === f.value} onClick={() => set({ frame: f.value }, 'frame')}>
              {f.label}
            </button>
          ))}
        </div>
        {o.frame === 'polaroid' ? <TextField label="Caption under the photo" value={o.caption} maxLength={120} placeholder="Summer, 2019" onChange={(v) => set({ caption: v }, 'caption')} /> : null}
        {o.frame === 'none' || o.frame === 'soft' ? <SliderField label="Rounded corners" value={o.radius} min={0} max={400} onChange={(v) => set({ radius: v }, 'radius')} /> : null}
        <ColorField label="Border colour" value={o.border} allowNone noneLabel="No border" onChange={(c) => set({ border: c, borderWidth: c && o.borderWidth === 0 ? 8 : o.borderWidth }, 'border')} />
        {o.border ? <SliderField label="Border width" value={o.borderWidth} min={0} max={60} onChange={(v) => set({ borderWidth: v }, 'borderw')} /> : null}
      </Section>
      {o.mediaId ? (
        <Section title="Photo look" hint="Applies consistently across preview, picture downloads and video.">
          <div className="chip-row" role="group" aria-label="Photo look">
            {PHOTO_FILTERS.map((f) => (
              <button key={f.value} type="button" className="chip" aria-pressed={(o.filter ?? 'none') === f.value} onClick={() => set({ filter: f.value }, 'filter')}>
                {f.label}
              </button>
            ))}
          </div>
          {item ? (
            <button type="button" className="btn btn-quiet btn-small" disabled={matching} onClick={() => void applyMagicPalette()}>
              <Icon name="sparkle" size={16} /> {matching ? 'Sampling colours...' : 'Match page colours to photo'}
            </button>
          ) : null}
        </Section>
      ) : null}
      <Arrange o={o} />
      <AnimationSummary o={o} />
    </>
  );
}

// ---- illustration ---------------------------------------------------------------------------------------

function AssetInspector({ o }: { o: AssetObj }) {
  const { editor } = useStudio();
  const drawings = drawingsStore.use();
  const asset = drawings[o.asset];
  const set = (fields: ops.ObjPatch, key: string) => editor.patch([o.id], fields, `${key}:${o.id}`);
  const changed = Object.keys(o.colors).length > 0;
  return (
    <>
      <NameField o={o} />
      <Section title="Colours" hint={asset && asset.slots.length > 0 ? 'Change the colours to match your page.' : undefined}>
        {asset ? (
          asset.slots.length > 0 ? (
            <>
              {asset.slots.map((slot) => (
                <ColorField key={slot.key} label={slot.label} value={o.colors[slot.key] ?? slot.default} onChange={(c) => c && set({ colors: { ...o.colors, [slot.key]: c } }, `color-${slot.key}`)} />
              ))}
              {changed ? (
                <button type="button" className="btn btn-quiet btn-small" onClick={() => set({ colors: {} }, 'colors')}>
                  <Icon name="refresh" size={16} /> Back to the original colours
                </button>
              ) : null}
            </>
          ) : (
            <p className="ins-text">This drawing has one fixed set of colours.</p>
          )
        ) : (
          <p className="ins-text">This drawing is not available to you, so its colours cannot be changed.</p>
        )}
        <label className="check check-small">
          <input id={`flip-x-${o.id}`} name="flipX" type="checkbox" checked={o.flipX} onChange={(e) => set({ flipX: e.target.checked }, 'flip')} />
          <span>Flip left to right</span>
        </label>
      </Section>
      <Arrange o={o} />
      <AnimationSummary o={o} />
    </>
  );
}

// ---- shape ----------------------------------------------------------------------------------------------

const SHAPES: { value: ShapeKind; label: string }[] = [
  { value: 'rect', label: 'Rectangle' },
  { value: 'ellipse', label: 'Ellipse' },
  { value: 'heart', label: 'Heart' },
  { value: 'star', label: 'Star' },
  { value: 'arch', label: 'Arch' },
  { value: 'blob', label: 'Blob' },
  { value: 'line', label: 'Line' },
];

function ShapeInspector({ o }: { o: ShapeObj }) {
  const { editor } = useStudio();
  const set = (fields: ops.ObjPatch, key: string) => editor.patch([o.id], fields, `${key}:${o.id}`);
  const isLine = o.shape === 'line';
  return (
    <>
      <NameField o={o} />
      <Section title="Shape">
        <div className="chip-row" role="group" aria-label="Kind of shape">
          {SHAPES.map((s) => (
            <button key={s.value} type="button" className="chip" aria-pressed={o.shape === s.value} onClick={() => set({ shape: s.value, ...(s.value === 'line' ? { h: Math.max(MIN_BOX, 24), strokeWidth: o.strokeWidth || 6, stroke: o.stroke ?? o.fill } : {}) }, 'shape')}>
              {s.label}
            </button>
          ))}
        </div>
        {isLine ? (
          <>
            <ColorField label="Colour" value={o.stroke ?? o.fill} onChange={(c) => c && set({ stroke: c }, 'stroke')} />
            <SliderField label="Thickness" value={o.strokeWidth || 4} min={1} max={40} onChange={(v) => set({ strokeWidth: v }, 'strokew')} />
          </>
        ) : (
          <>
            <ColorField label="Fill" value={o.fill} allowNone noneLabel="No fill" onChange={(c) => set({ fill: c }, 'fill')} />
            <ColorField label="Outline" value={o.stroke} allowNone noneLabel="No outline" onChange={(c) => set({ stroke: c, strokeWidth: c && o.strokeWidth === 0 ? 6 : o.strokeWidth }, 'stroke')} />
            {o.stroke ? <SliderField label="Outline width" value={o.strokeWidth} min={0} max={60} onChange={(v) => set({ strokeWidth: v }, 'strokew')} /> : null}
            {o.shape === 'rect' ? <SliderField label="Rounded corners" value={o.radius} min={0} max={Math.max(40, Math.round(Math.min(o.w, o.h) / 2))} onChange={(v) => set({ radius: v }, 'radius')} /> : null}
          </>
        )}
      </Section>
      <Arrange o={o} />
      <AnimationSummary o={o} />
    </>
  );
}

// ---- several things ------------------------------------------------------------------------------------

function MultiInspector({ objs }: { objs: Obj[] }) {
  const { editor } = useStudio();
  const [toPage, setToPage] = useState(true);
  const allLocked = objs.every((o) => o.locked);
  return (
    <>
      <header className="ins-head">
        <span className="ins-kind">{objs.length} things selected</span>
      </header>
      <Section title="Line up" hint="Move them together by dragging any one of them.">
        <Choice
          label="Line up relative to"
          value={toPage ? 'page' : 'each'}
          onChange={(v) => setToPage(v === 'page')}
          options={[
            { value: 'page', label: 'The page' },
            { value: 'each', label: 'Each other' },
          ]}
        />
        <div className="tool-row" role="group" aria-label="Line up">
          <ToolButton icon="obj-left" label="Line up on the left" onClick={() => editor.align('left', toPage)} />
          <ToolButton icon="obj-center" label="Centre across" onClick={() => editor.align('center', toPage)} />
          <ToolButton icon="obj-right" label="Line up on the right" onClick={() => editor.align('right', toPage)} />
          <ToolButton icon="obj-top" label="Line up at the top" onClick={() => editor.align('top', toPage)} />
          <ToolButton icon="obj-middle" label="Centre down" onClick={() => editor.align('middle', toPage)} />
          <ToolButton icon="obj-bottom" label="Line up at the bottom" onClick={() => editor.align('bottom', toPage)} />
        </div>
        {objs.length >= 3 ? (
          <div className="tool-row tool-row-wide" role="group" aria-label="Space evenly">
            <ToolButton icon="obj-center" label="Space evenly across" text="Space across" onClick={() => editor.distribute('x')} />
            <ToolButton icon="obj-middle" label="Space evenly down" text="Space down" onClick={() => editor.distribute('y')} />
          </div>
        ) : null}
      </Section>
      <Section title="Arrange">
        <div className="tool-row" role="group" aria-label="Stacking order">
          <ToolButton icon="front" label="Bring to the front" onClick={() => editor.reorderSelected('front')} />
          <ToolButton icon="up" label="Bring forward one step" onClick={() => editor.reorderSelected('forward')} />
          <ToolButton icon="down" label="Send back one step" onClick={() => editor.reorderSelected('backward')} />
          <ToolButton icon="back" label="Send to the back" onClick={() => editor.reorderSelected('back')} />
        </div>
        <div className="tool-row tool-row-wide">
          <ToolButton icon={allLocked ? 'lock' : 'unlock'} label={allLocked ? 'Unlock all of them' : 'Lock all of them'} text={allLocked ? 'Unlock' : 'Lock'} onClick={() => editor.patchSelected({ locked: !allLocked }, 'lock-many')} />
          <ToolButton icon="copy" label="Make copies" text="Duplicate" onClick={() => editor.duplicateSelected()} />
          <ToolButton icon="trash" label="Remove from the page" text="Delete" onClick={() => editor.removeSelected()} />
        </div>
      </Section>
    </>
  );
}

// ---- the page --------------------------------------------------------------------------------------------

const MODES: { value: Mode; label: string; note: string }[] = [
  { value: 'card', label: 'Card', note: 'Opens straight to the page.' },
  { value: 'letter', label: 'Letter', note: 'Arrives in an envelope that opens first.' },
  { value: 'scrapbook', label: 'Scrapbook', note: 'Pages the person turns, one memory at a time.' },
];

function PageInspector() {
  const { editor, ui } = useStudio();
  const state = editor.store.use();
  const { doc } = state;
  const page = currentPage(state);
  const [custom, setCustom] = useState<{ w: number; h: number }>({ w: doc.width, h: doc.height });
  const [auditioning, setAuditioning] = useState(false);
  const soundRef = useRef<SoundHandle | null>(null);
  useEffect(() => setCustom({ w: doc.width, h: doc.height }), [doc.width, doc.height]);
  useEffect(
    () => () => {
      soundRef.current?.stop();
      soundRef.current = null;
    },
    [],
  );
  const stopAudition = () => {
    soundRef.current?.stop();
    soundRef.current = null;
    setAuditioning(false);
  };
  const toggleAudition = (soundId: SoundscapeId) => {
    if (auditioning) {
      stopAudition();
      return;
    }
    if (soundId === 'none') return;
    soundRef.current = startSoundscape(soundId);
    if (soundRef.current) setAuditioning(true);
  };
  const setPage = (patch: Partial<typeof page>, key: string) => editor.commit((d) => ops.setPageProps(d, state.page, patch), `${key}:${page.id}`);
  const setDoc = (patch: Partial<typeof doc>, key: string) => editor.commit((d) => ({ ...d, ...patch }), key);
  return (
    <>
      <header className="ins-head">
        <span className="ins-kind">This page</span>
        <input id={`page-name-${page.id}`} name="pageName" className="input input-small ins-name" type="text" aria-label="Page name" value={page.name} maxLength={60} onChange={(e) => setPage({ name: e.target.value }, 'pagename')} />
      </header>
      <Section title="Background">
        <button type="button" className="btn btn-quiet btn-small" onClick={() => ui.set((s) => ({ ...s, panel: 'background', sheet: 'panel' }))}>
          <Icon name="brush" size={16} /> Change the background and border
        </button>
      </Section>
      <Section title="Size" hint="Everything on the page is scaled to fit the new size.">
        <div className="chip-row" role="group" aria-label="Page size">
          {FORMATS.map((f) => (
            <button key={f.id} type="button" className="chip" aria-pressed={doc.format === f.id} onClick={() => editor.commit((d) => ops.resizePage(d, f.id), 'resize')}>
              {f.label}
            </button>
          ))}
          <button type="button" className="chip" aria-pressed={doc.format === 'custom'} onClick={() => editor.commit((d) => ops.resizePage(d, 'custom', { w: d.width, h: d.height }), 'resize')}>
            Custom
          </button>
        </div>
        <p className="ins-text">
          {doc.width} by {doc.height} pixels
        </p>
        {doc.format === 'custom' ? (
          <div className="custom-size">
            <NumberField label="Width" value={custom.w} min={MIN_SIDE} max={MAX_SIDE} onChange={(v) => setCustom((c) => ({ ...c, w: v }))} />
            <NumberField label="Height" value={custom.h} min={MIN_SIDE} max={MAX_SIDE} onChange={(v) => setCustom((c) => ({ ...c, h: v }))} />
            <button type="button" className="btn btn-secondary btn-small" disabled={(() => { const c = clampSize(custom.w, custom.h); return c.w === doc.width && c.h === doc.height; })()} onClick={() => editor.commit((d) => ops.resizePage(d, 'custom', custom), 'resize')}>
              Apply size
            </button>
          </div>
        ) : null}
      </Section>
      {doc.mode === 'scrapbook' || doc.pages.length > 1 ? (
        <Section title="Under this page">
          <TextField label="Caption" value={page.caption} multiline rows={2} maxLength={240} placeholder="Where this was, or what you remember" hint="Shown under the page when someone turns through your pages." onChange={(v) => setPage({ caption: v }, 'caption')} />
          {doc.mode === 'scrapbook' ? (
            <label className="check check-small">
              <input id={`page-closing-${page.id}`} name="pageClosing" type="checkbox" checked={page.closing} onChange={(e) => setPage({ closing: e.target.checked }, 'closing')} />
              <span>This is the closing page</span>
            </label>
          ) : null}
        </Section>
      ) : null}
      <Section title="How it opens">
        <div className="mode-list" role="group" aria-label="How the wish opens">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              className="mode-option"
              aria-pressed={doc.mode === m.value}
              onClick={() => {
                stopPreview(ui);
                setDoc({ mode: m.value }, 'mode');
                if (m.value === 'letter') ui.set((s) => ({ ...s, panel: 'letter', sheet: 'panel' }));
              }}
            >
              <strong>{m.label}</strong>
              <span>{m.note}</span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Ambient music" hint="Optional gentle music played when the recipient opens this wish.">
        <div className="ins-field">
          <label htmlFor="soundscape-select">Soundscape</label>
          <select
            id="soundscape-select"
            name="soundscape"
            className="select input-small"
            value={doc.sound ?? 'none'}
            onChange={(e) => {
              const next = e.target.value as SoundscapeId;
              stopAudition();
              setDoc({ sound: next }, 'sound');
            }}
          >
            {SOUNDSCAPES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        {(doc.sound ?? 'none') !== 'none' ? (
          <button type="button" className="btn btn-quiet btn-small" onClick={() => toggleAudition(doc.sound ?? 'none')}>
            <Icon name={auditioning ? 'stop' : 'music'} size={16} /> {auditioning ? 'Stop preview' : 'Preview music'}
          </button>
        ) : null}
      </Section>
      <Section title="About this wish">
        <TextField label="For" value={doc.recipient} maxLength={80} placeholder="Their name" onChange={(v) => setDoc({ recipient: v }, 'recipient')} />
        <TextField label="From" value={doc.sender} maxLength={80} placeholder="Your name" onChange={(v) => setDoc({ sender: v }, 'sender')} />
        <div className="ins-field">
          <label htmlFor="occasion-select">Occasion</label>
          <select id="occasion-select" className="select input-small" value={doc.occasion} onChange={(e) => setDoc({ occasion: e.target.value as OccasionId }, 'occasion')}>
            {OCCASIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </Section>
    </>
  );
}

export function Inspector() {
  const { editor } = useStudio();
  const state = editor.store.use();
  const selected = selectedObjects(state);
  if (selected.length === 0) return <PageInspector />;
  if (selected.length > 1) return <MultiInspector objs={selected} />;
  const o = selected[0] as Obj;
  switch (o.type) {
    case 'text':
      return <TextInspector key={o.id} o={o} />;
    case 'image':
      return <ImageInspector key={o.id} o={o} />;
    case 'asset':
      return <AssetInspector key={o.id} o={o} />;
    case 'shape':
      return <ShapeInspector key={o.id} o={o} />;
  }
}
