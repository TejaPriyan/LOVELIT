// The editing canvas. The page itself is drawn by the shared renderer (the same picture a recipient sees); on
// top of it sits a transparent layer that handles the pointer: selecting, dragging, resizing, rotating,
// marquee selection, panning a photo inside its frame, and typing straight onto text.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { HANDLES, MIN_BOX, angleToward, boundsOf, center, corners, pointInBox, rectsIntersect, resizeBox, rotatePoint, snapMove, unionBounds, type Box, type Handle, type Pt, type Rect } from '../../shared/geometry.ts';
import { REST, imageArea } from '../../shared/render.ts';
import { LIMITS } from '../../shared/scene.ts';
import { fontStack, nearestStyle } from '../../shared/fonts.ts';
import type { Obj, TextObj } from '../../shared/types.ts';
import { drawingsStore } from '../lib/catalog.ts';
import { PageSvg } from '../lib/PageSvg.tsx';
import { useStudio } from './context.tsx';
import { currentPage } from './editor.ts';
import { isTypingTarget, selectAllOnEdit, useElementSize, useMediaMap } from './hooks.ts';
import * as ops from './ops.ts';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round1 = (v: number) => Math.round(v * 10) / 10;
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

type Drag =
  | { kind: 'move'; start: Pt; ids: string[]; startBounds: Rect; others: Rect[]; moved: boolean; clicked: string }
  | { kind: 'resize'; handle: Handle; start: Pt; box: Box; id: string; keepAspect: boolean }
  | { kind: 'rotate'; id: string; center: Pt }
  | { kind: 'marquee'; start: Pt; additive: boolean; base: string[] }
  | { kind: 'pan'; start: Pt; id: string; panX: number; panY: number; slackX: number; slackY: number; rot: number };

function handlePoints(box: Box, scale: number): Record<Handle | 'rotate', Pt> {
  const c = center(box);
  const raw: Record<Handle, Pt> = {
    nw: { x: box.x, y: box.y },
    n: { x: box.x + box.w / 2, y: box.y },
    ne: { x: box.x + box.w, y: box.y },
    e: { x: box.x + box.w, y: box.y + box.h / 2 },
    se: { x: box.x + box.w, y: box.y + box.h },
    s: { x: box.x + box.w / 2, y: box.y + box.h },
    sw: { x: box.x, y: box.y + box.h },
    w: { x: box.x, y: box.y + box.h / 2 },
  };
  const out = {} as Record<Handle | 'rotate', Pt>;
  for (const h of HANDLES) out[h] = rotatePoint(raw[h], c, box.rot);
  out.rotate = rotatePoint({ x: c.x, y: box.y - 36 / scale }, c, box.rot);
  return out;
}

function hitHandle(box: Box, p: Pt, scale: number): Handle | 'rotate' | null {
  const r = 12 / scale;
  const pts = handlePoints(box, scale);
  if (dist(p, pts.rotate) <= r) return 'rotate';
  const small = Math.min(box.w, box.h) * scale < 44;
  for (const h of HANDLES) {
    if (small && h.length === 1) continue;
    if (dist(p, pts[h]) <= r) return h;
  }
  return null;
}

function hitObject(objs: Obj[], p: Pt, scale: number): Obj | null {
  const pad = 6 / scale;
  for (let i = objs.length - 1; i >= 0; i--) {
    const o = objs[i] as Obj;
    if (o.hidden || o.locked) continue;
    if (pointInBox(p, { x: o.x - pad, y: o.y - pad, w: o.w + pad * 2, h: o.h + pad * 2, rot: o.rot })) return o;
  }
  return null;
}

const CURSORS: Record<Handle, string> = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' };

/** A text box you type into directly on the page. */
function InlineText({ o, scale }: { o: TextObj; scale: number }) {
  const { editor } = useStudio();
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    if (selectAllOnEdit.delete(o.id)) el.select();
    else el.setSelectionRange(el.value.length, el.value.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const fontStyle = nearestStyle(o.font, o.weight, o.italic);
  const style: CSSProperties = {
    left: o.x * scale,
    top: o.y * scale,
    width: o.w * scale,
    height: Math.max(o.h * scale, 28),
    transform: `rotate(${o.rot}deg)`,
    fontFamily: fontStack(o.font),
    fontWeight: fontStyle.weight,
    fontStyle: fontStyle.italic ? 'italic' : 'normal',
    fontSize: o.size * scale,
    lineHeight: o.lineHeight,
    letterSpacing: `${o.letterSpacing / 1000}em`,
    textAlign: o.align,
    color: o.color,
    padding: o.padding * scale,
    background: o.fill ?? 'transparent',
    borderRadius: o.radius * scale,
    opacity: o.opacity,
  };
  return (
    <textarea
      ref={ref}
      className="inline-text"
      style={style}
      value={o.text}
      maxLength={LIMITS.MAX_TEXT_CHARS}
      aria-label="Edit the words"
      onChange={(e) => editor.patch([o.id], { text: e.target.value }, `text:${o.id}`)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
          e.preventDefault();
          editor.stopEditing();
        }
      }}
      onBlur={() => editor.stopEditing()}
    />
  );
}

export function Canvas() {
  const { editor, ui, actions } = useStudio();
  const state = editor.store.use();
  const uiState = ui.use();
  const drawings = drawingsStore.use();
  const [area, size] = useElementSize<HTMLDivElement>();
  const overlay = useRef<SVGSVGElement | null>(null);
  const drag = useRef<Drag | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [guides, setGuides] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] });
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [cursor, setCursor] = useState('default');
  const [spaceDown, setSpaceDown] = useState(false);
  const panDrag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const touchPts = useRef(new Map<number, Pt>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; targetId: string | null } | null>(null);

  const { doc, page: pageIndex, selection, editing, cropping } = state;
  const page = currentPage(state);
  const playing = uiState.playing || uiState.t !== REST;

  const media = useMediaMap();

  // the page the renderer draws: the text being typed is hidden, because the text box on top shows it
  const renderDoc = useMemo(() => (editing ? ops.mapObjects(doc, pageIndex, [editing], (o) => ({ ...o, hidden: true })) : doc), [doc, pageIndex, editing]);

  const pad = 40;
  const fit = size.w > 0 && size.h > 0 ? Math.max(0.05, Math.min((size.w - pad * 2) / doc.width, (size.h - pad * 2) / doc.height)) : 0.3;
  const scale = uiState.zoom === 'fit' ? fit : uiState.zoom;
  // the top bar shows the zoom in use, and zooming starts from it
  const fitRef = useRef(fit);
  fitRef.current = fit;
  useEffect(() => {
    ui.set((u) => (Math.abs(u.scale - scale) < 0.0005 ? u : { ...u, scale }));
  }, [ui, scale]);
  // Spacebar toggles hand-pan mode; Escape or clicking away closes the context menu
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !isTypingTarget(e.target) && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        setSpaceDown(true);
      } else if (e.key === 'Escape') {
        setMenu(null);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    const blur = () => {
      setSpaceDown(false);
      setMenu(null);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [menu]);

  // Ctrl or Cmd with the wheel (a trackpad pinch does the same) zooms the page
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const z = ui.get().zoom;
      const cur = z === 'fit' ? fitRef.current : z;
      ui.set((u) => ({ ...u, zoom: clamp(cur * Math.exp(-e.deltaY * 0.0015), 0.1, 4) }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [ui, area]);
  const stageW = doc.width * scale;
  const stageH = doc.height * scale;

  const toPage = (e: { clientX: number; clientY: number }): Pt => {
    const r = (overlay.current as SVGSVGElement).getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * doc.width, y: ((e.clientY - r.top) / r.height) * doc.height };
  };

  const selectedObjs = page.objects.filter((o) => selection.includes(o.id));
  const single = selectedObjs.length === 1 && !editing && !playing ? (selectedObjs[0] as Obj) : null;

  // ---- pointer ----------------------------------------------------------------------------------------

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    setMenu(null);
    if (e.pointerType === 'touch') {
      touchPts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPts.current.size === 2) {
        drag.current = null;
        editor.gesture.cancel();
        const [a, b] = [...touchPts.current.values()] as [Pt, Pt];
        const z = ui.get().zoom;
        pinch.current = { dist: Math.max(10, dist(a, b)), zoom: z === 'fit' ? fitRef.current : z };
        (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
        return;
      }
    }
    if ((spaceDown && e.button === 0) || e.button === 1) {
      const el = area.current;
      if (el) {
        e.preventDefault();
        (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
        panDrag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
        setCursor('grabbing');
      }
      return;
    }
    if (playing || e.button !== 0) return;
    if (editor.state().editing) editor.stopEditing();
    const p = toPage(e);
    const s = editor.state();
    const pg = currentPage(s);
    (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);

    if (s.cropping) {
      const o = pg.objects.find((x) => x.id === s.cropping);
      if (o && o.type === 'image' && pointInBox(p, o)) {
        const m = media[o.mediaId];
        if (m) {
          const a = imageArea(o);
          const k = (o.fit === 'contain' ? Math.min(a.w / m.width, a.h / m.height) : Math.max(a.w / m.width, a.h / m.height)) * clamp(o.zoom, 0.2, 6);
          editor.gesture.begin();
          drag.current = { kind: 'pan', start: p, id: o.id, panX: o.panX, panY: o.panY, slackX: a.w - m.width * k, slackY: a.h - m.height * k, rot: o.rot };
          return;
        }
      }
      editor.stopCropping();
    }

    if (s.selection.length === 1) {
      const o = pg.objects.find((x) => x.id === s.selection[0]);
      if (o && !o.locked && !o.hidden) {
        const h = hitHandle(o, p, scale);
        if (h === 'rotate') {
          editor.gesture.begin();
          drag.current = { kind: 'rotate', id: o.id, center: center(o) };
          return;
        }
        if (h) {
          editor.gesture.begin();
          const aspectDefault = o.type === 'image' || o.type === 'asset';
          drag.current = { kind: 'resize', handle: h, start: p, box: { x: o.x, y: o.y, w: o.w, h: o.h, rot: o.rot }, id: o.id, keepAspect: aspectDefault !== e.shiftKey };
          return;
        }
      }
    }

    const hit = hitObject(pg.objects, p, scale);
    if (hit) {
      if (e.shiftKey) {
        editor.toggle(hit.id);
        drag.current = null;
        return;
      }
      if (!s.selection.includes(hit.id)) editor.select([hit.id]);
      const ids = editor.state().selection;
      const moving = pg.objects.filter((o) => ids.includes(o.id));
      const startBounds = unionBounds(moving.map((o) => boundsOf(o))) as Rect;
      const others = pg.objects.filter((o) => !ids.includes(o.id) && !o.hidden).map((o) => boundsOf(o));
      editor.gesture.begin();
      drag.current = { kind: 'move', start: p, ids, startBounds, others, moved: false, clicked: hit.id };
      return;
    }

    if (!e.shiftKey) editor.clear();
    drag.current = { kind: 'marquee', start: p, additive: e.shiftKey, base: e.shiftKey ? s.selection : [] };
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch' && touchPts.current.has(e.pointerId)) {
      touchPts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPts.current.size === 2 && pinch.current) {
        const [a, b] = [...touchPts.current.values()] as [Pt, Pt];
        const nextZoom = clamp(pinch.current.zoom * (dist(a, b) / pinch.current.dist), 0.1, 4);
        ui.set((u) => ({ ...u, zoom: nextZoom }));
        return;
      }
    }
    if (panDrag.current && area.current) {
      area.current.scrollLeft = panDrag.current.left - (e.clientX - panDrag.current.x);
      area.current.scrollTop = panDrag.current.top - (e.clientY - panDrag.current.y);
      return;
    }
    const p = toPage(e);
    const d = drag.current;
    if (!d) {
      if (playing || editing) return;
      const pg = currentPage(editor.state());
      let c = 'default';
      let over: string | null = null;
      if (single && !single.locked) {
        const h = hitHandle(single, p, scale);
        if (h === 'rotate') c = 'grab';
        else if (h) c = CURSORS[h];
      }
      if (c === 'default') {
        const hit = hitObject(pg.objects, p, scale);
        if (hit) {
          over = hit.id;
          c = cropping === hit.id ? 'grab' : 'move';
        }
      }
      setCursor(c);
      setHover((prev) => (prev === over ? prev : over));
      return;
    }
    const s = editor.state();
    switch (d.kind) {
      case 'move': {
        let dx = p.x - d.start.x;
        let dy = p.y - d.start.y;
        if (!d.moved) {
          if (Math.hypot(dx, dy) * scale < 3) return;
          d.moved = true;
        }
        if (e.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        if (uiState.snap && !e.altKey) {
          const r = snapMove(d.startBounds, dx, dy, d.others, { w: doc.width, h: doc.height }, 7 / scale);
          dx = r.dx;
          dy = r.dy;
          setGuides(r.guides);
        } else setGuides({ x: [], y: [] });
        editor.gesture.preview((base) => ops.moveObjects(base, s.page, d.ids, round1(dx), round1(dy)));
        setCursor('move');
        break;
      }
      case 'resize': {
        const nb = resizeBox(d.box, d.handle, p.x - d.start.x, p.y - d.start.y, { keepAspect: d.keepAspect });
        editor.gesture.preview((base) =>
          ops.mapObjects(base, s.page, [d.id], (o) => {
            const n = { ...o, x: round1(nb.x), y: round1(nb.y), w: Math.max(MIN_BOX, round1(nb.w)), h: Math.max(MIN_BOX, round1(nb.h)) } as Obj;
            return n.type === 'text' ? ops.growToFit(n, editor.measure) : n;
          }),
        );
        break;
      }
      case 'rotate': {
        const a = angleToward(d.center, p, e.shiftKey);
        editor.gesture.preview((base) => ops.patchObjects(base, s.page, [d.id], { rot: a }));
        break;
      }
      case 'marquee': {
        const r: Rect = { x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y), w: Math.abs(p.x - d.start.x), h: Math.abs(p.y - d.start.y) };
        setMarquee(r);
        const hits = currentPage(s).objects.filter((o) => !o.hidden && !o.locked && rectsIntersect(boundsOf(o), r)).map((o) => o.id);
        editor.select(d.additive ? [...new Set([...d.base, ...hits])] : hits);
        break;
      }
      case 'pan': {
        const local = rotatePoint({ x: p.x - d.start.x, y: p.y - d.start.y }, { x: 0, y: 0 }, -d.rot);
        const px = Math.abs(d.slackX) > 1 ? clamp(d.panX + (2 * local.x) / d.slackX, -1, 1) : d.panX;
        const py = Math.abs(d.slackY) > 1 ? clamp(d.panY + (2 * local.y) / d.slackY, -1, 1) : d.panY;
        editor.gesture.preview((base) => ops.patchObjects(base, s.page, [d.id], { panX: Math.round(px * 1000) / 1000, panY: Math.round(py * 1000) / 1000 }));
        break;
      }
    }
  };

  const finish = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch') {
      touchPts.current.delete(e.pointerId);
      if (touchPts.current.size < 2) pinch.current = null;
    }
    if (panDrag.current) {
      panDrag.current = null;
      setCursor(spaceDown ? 'grab' : 'default');
      if (overlay.current?.hasPointerCapture(e.pointerId)) overlay.current.releasePointerCapture(e.pointerId);
      return;
    }
    const d = drag.current;
    drag.current = null;
    setGuides({ x: [], y: [] });
    setMarquee(null);
    if (overlay.current?.hasPointerCapture(e.pointerId)) overlay.current.releasePointerCapture(e.pointerId);
    if (!d) return;
    if (d.kind === 'marquee') return;
    editor.gesture.end();
    if (d.kind === 'move' && !d.moved) {
      // a click on an empty picture slot asks for a photo
      const o = currentPage(editor.state()).objects.find((x) => x.id === d.clicked);
      if (o && o.type === 'image' && !o.mediaId && editor.state().selection.length === 1) actions.openPhotos(o.id);
    }
  };

  const onDoubleClick = (e: ReactMouseEvent<SVGSVGElement>) => {
    if (playing) return;
    const hit = hitObject(currentPage(editor.state()).objects, toPage(e), scale);
    if (!hit) return;
    if (hit.type === 'text') editor.startEditing(hit.id);
    else if (hit.type === 'image') {
      if (hit.mediaId) editor.startCropping(hit.id);
      else actions.openPhotos(hit.id);
    }
  };

  // ---- keyboard ---------------------------------------------------------------------------------------

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || document.querySelector('dialog[open]')) return;
      const mod = e.metaKey || e.ctrlKey;
      const s = editor.state();
      const key = e.key.toLowerCase();
      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) editor.redo();
        else editor.undo();
      } else if (mod && key === 'y') {
        e.preventDefault();
        editor.redo();
      } else if (mod && key === 'c') {
        editor.copy();
      } else if (mod && key === 'x') {
        e.preventDefault();
        editor.cut();
      } else if (mod && key === 'd') {
        e.preventDefault();
        editor.duplicateSelected();
      } else if (mod && key === 'a') {
        e.preventDefault();
        editor.selectAll();
      } else if (mod && (e.key === ']' || e.key === '[')) {
        e.preventDefault();
        editor.reorderSelected(e.key === ']' ? (e.shiftKey ? 'front' : 'forward') : e.shiftKey ? 'back' : 'backward');
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (s.selection.length) {
          e.preventDefault();
          editor.removeSelected();
        }
      } else if (e.key === 'Escape') {
        if (s.cropping) editor.stopCropping();
        else editor.clear();
      } else if (e.key === 'Enter') {
        const o = s.selection.length === 1 ? currentPage(s).objects.find((x) => x.id === s.selection[0]) : undefined;
        if (o?.type === 'text' && !o.locked) {
          e.preventDefault();
          editor.startEditing(o.id);
        } else if (o?.type === 'image') {
          e.preventDefault();
          if (s.cropping) editor.stopCropping();
          else if (o.mediaId) editor.startCropping(o.id);
          else actions.openPhotos(o.id);
        }
      } else if (e.key.startsWith('Arrow') && s.selection.length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        editor.nudge(e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editor, actions]);

  // ---- drawing the layer on top ------------------------------------------------------------------------

  const px = 1 / scale; // one screen pixel, in page units
  const poly = (b: Box) =>
    corners(b)
      .map((c) => `${round1(c.x)},${round1(c.y)}`)
      .join(' ');
  const hoverObj = hover && !selection.includes(hover) && !playing && !editing ? page.objects.find((o) => o.id === hover) : null;
  const handles = single && !single.locked ? handlePoints(single, scale) : null;
  const editingObj = editing ? (page.objects.find((o) => o.id === editing) as Obj | undefined) : undefined;

  const onContextMenu = (e: ReactMouseEvent<SVGSVGElement>) => {
    if (playing || editing) return;
    e.preventDefault();
    const p = toPage(e);
    const pg = currentPage(editor.state());
    const hit = hitObject(pg.objects, p, scale);
    if (hit && !editor.state().selection.includes(hit.id)) editor.select([hit.id]);
    const mx = Math.min(window.innerWidth - 210, Math.max(8, e.clientX));
    const my = Math.min(window.innerHeight - 280, Math.max(8, e.clientY));
    setMenu({ x: mx, y: my, targetId: hit?.id ?? (editor.state().selection[0] ?? null) });
  };

  return (
    <div className="canvas-area" ref={area} onPointerDown={(e) => e.target === e.currentTarget && editor.clear()}>
      <div className="stage" style={{ width: stageW, height: stageH }}>
        <div className="stage-page" style={{ borderRadius: page.cornerRadius * scale }}>
          <PageSvg doc={renderDoc} assets={drawings} media={media} page={pageIndex} t={uiState.t} mode="edit" prefix="cv" label={`${doc.title}, ${page.name}`} />
        </div>
        <svg
          ref={overlay}
          className={playing ? 'overlay overlay-off' : 'overlay'}
          viewBox={`0 0 ${doc.width} ${doc.height}`}
          style={{ cursor: playing ? 'default' : panDrag.current ? 'grabbing' : spaceDown ? 'grab' : cursor }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finish}
          onPointerCancel={finish}
          onPointerLeave={() => !drag.current && !panDrag.current && setHover(null)}
          onDoubleClick={onDoubleClick}
          onContextMenu={onContextMenu}
          aria-hidden="true"
        >
          {hoverObj ? <polygon points={poly(hoverObj)} className="ov-hover" /> : null}
          {!playing && !editing
            ? selectedObjs.map((o) => <polygon key={o.id} points={poly(o)} className={o.locked ? 'ov-sel ov-locked' : cropping === o.id ? 'ov-sel ov-crop' : 'ov-sel'} />)
            : null}
          {guides.x.map((x) => (
            <line key={`gx${x}`} x1={x} x2={x} y1={0} y2={doc.height} className="ov-guide" />
          ))}
          {guides.y.map((y) => (
            <line key={`gy${y}`} y1={y} y2={y} x1={0} x2={doc.width} className="ov-guide" />
          ))}
          {handles && single && !cropping ? (
            <g>
              <line x1={handles.n.x} y1={handles.n.y} x2={handles.rotate.x} y2={handles.rotate.y} className="ov-stem" />
              <circle cx={handles.rotate.x} cy={handles.rotate.y} r={7 * px} className="ov-handle ov-rotate" />
              {HANDLES.filter((h) => !(Math.min(single.w, single.h) * scale < 44 && h.length === 1)).map((h) => (
                <rect key={h} x={handles[h].x - 5 * px} y={handles[h].y - 5 * px} width={10 * px} height={10 * px} className="ov-handle" transform={`rotate(${single.rot} ${handles[h].x} ${handles[h].y})`} />
              ))}
            </g>
          ) : null}
          {marquee ? <rect x={marquee.x} y={marquee.y} width={marquee.w} height={marquee.h} className="ov-marquee" /> : null}
        </svg>
        {editingObj && editingObj.type === 'text' ? <InlineText o={editingObj} scale={scale} /> : null}
        {cropping ? <div className="crop-hint">Drag to move the photo inside its frame. Press Enter when you are done.</div> : null}
      </div>
      {menu ? (
        <div className="ctx-menu" role="menu" aria-label="Item actions" style={{ left: menu.x, top: menu.y }} onPointerDown={(e) => e.stopPropagation()}>
          {(() => {
            const sel = currentPage(editor.state()).objects.filter((o) => selection.includes(o.id));
            const one = sel.length === 1 ? sel[0] : null;
            const anyUnlocked = sel.some((o) => !o.locked);
            const allLocked = sel.length > 0 && sel.every((o) => o.locked);
            const act = (fn: () => void) => () => {
              fn();
              setMenu(null);
            };
            return sel.length > 0 ? (
              <>
                {one?.type === 'text' && !one.locked ? (
                  <button type="button" role="menuitem" onClick={act(() => editor.startEditing(one.id))}>
                    Edit text
                  </button>
                ) : null}
                {one?.type === 'image' && one.mediaId && !one.locked ? (
                  <button type="button" role="menuitem" onClick={act(() => editor.startCropping(one.id))}>
                    Crop photo
                  </button>
                ) : null}
                <button type="button" role="menuitem" onClick={act(() => editor.duplicateSelected())}>
                  Duplicate
                </button>
                <button type="button" role="menuitem" onClick={act(() => editor.copy())}>
                  Copy
                </button>
                <hr />
                <button type="button" role="menuitem" onClick={act(() => editor.reorderSelected('front'))}>
                  Bring to front
                </button>
                <button type="button" role="menuitem" onClick={act(() => editor.reorderSelected('forward'))}>
                  Bring forward
                </button>
                <button type="button" role="menuitem" onClick={act(() => editor.reorderSelected('backward'))}>
                  Send backward
                </button>
                <button type="button" role="menuitem" onClick={act(() => editor.reorderSelected('back'))}>
                  Send to back
                </button>
                <hr />
                <button type="button" role="menuitem" onClick={act(() => editor.patchSelected({ locked: !allLocked }, 'lock-ctx'))}>
                  {allLocked ? 'Unlock' : 'Lock'}
                </button>
                <button type="button" role="menuitem" className="is-danger" disabled={!anyUnlocked} onClick={act(() => editor.removeSelected())}>
                  Delete
                </button>
              </>
            ) : (
              <>
                <button type="button" role="menuitem" onClick={act(() => editor.paste())}>
                  Paste
                </button>
                <button type="button" role="menuitem" onClick={act(() => editor.selectAll())}>
                  Select all
                </button>
              </>
            );
          })()}
        </div>
      ) : null}
    </div>
  );
}

