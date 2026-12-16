// The timeline of a finished project: how long it plays and what is on screen at any moment. The
// public viewer plays it live, the video renderer steps through it frame by frame, and both ask the
// same function, so the MP4 matches what the recipient sees.

import { ENVELOPE_TOTAL, pageDuration, TURN_MS } from './anim.ts';
import type { ProjectDoc } from './types.ts';

export const VIDEO_FPS = 30;
export const MAX_VIDEO_MS = 90_000;
/** a video frame is never larger than this many pixels */
export const MAX_VIDEO_PIXELS = 2_304_000;
export const MAX_VIDEO_SIDE = 1920;

export type SegmentKind = 'envelope' | 'page' | 'turn';

export interface Segment {
  kind: SegmentKind;
  /** index of the page that is playing (for a turn, the one being turned away from) */
  page: number;
  start: number;
  end: number;
}

export interface Timeline {
  total: number;
  segments: Segment[];
}

export function buildTimeline(doc: Pick<ProjectDoc, 'mode' | 'pages'>): Timeline {
  const segments: Segment[] = [];
  let t = 0;
  if (doc.mode === 'letter') {
    segments.push({ kind: 'envelope', page: 0, start: 0, end: ENVELOPE_TOTAL });
    t = ENVELOPE_TOTAL;
  }
  doc.pages.forEach((p, i) => {
    const d = pageDuration(p);
    segments.push({ kind: 'page', page: i, start: t, end: t + d });
    t += d;
    if (i < doc.pages.length - 1) {
      segments.push({ kind: 'turn', page: i, start: t, end: t + TURN_MS });
      t += TURN_MS;
    }
  });
  return { total: t, segments };
}

export interface MomentState {
  segment: Segment;
  /** milliseconds into the envelope opening */
  envelopeT: number;
  /** the page on screen (or being turned away from) and the time within it */
  page: number;
  pageT: number;
  /** while turning: the page being revealed, and how far the turn has gone (0 to 1) */
  nextPage: number;
  turn: number;
}

export function momentAt(tl: Timeline, t: number): MomentState {
  const time = Math.max(0, Math.min(tl.total, t));
  const last = tl.segments[tl.segments.length - 1] as Segment;
  const seg = tl.segments.find((s) => time >= s.start && time < s.end) ?? last;
  return {
    segment: seg,
    envelopeT: seg.kind === 'envelope' ? time - seg.start : seg.kind === 'page' || seg.kind === 'turn' ? Number.MAX_SAFE_INTEGER : 0,
    page: seg.page,
    pageT: seg.kind === 'page' ? time - seg.start : seg.kind === 'turn' ? Number.MAX_SAFE_INTEGER : 0,
    nextPage: seg.kind === 'turn' ? seg.page + 1 : seg.page,
    turn: seg.kind === 'turn' ? (time - seg.start) / (seg.end - seg.start) : 0,
  };
}

export type VideoQuality = 'standard' | 'high';

export interface VideoQualityDef {
  id: VideoQuality;
  label: string;
  /** the long side of the video is at most this many pixels */
  maxSide: number;
  /** x264 constant rate factor: lower is sharper and larger */
  crf: number;
  note: string;
}

export const VIDEO_QUALITIES: Record<VideoQuality, VideoQualityDef> = {
  standard: { id: 'standard', label: 'Standard', maxSide: 1280, crf: 24, note: 'Up to 1280 pixels on the long side. A smaller file that is easy to send.' },
  high: { id: 'high', label: 'High', maxSide: MAX_VIDEO_SIDE, crf: 20, note: 'Up to 1920 pixels on the long side. Sharper, and a larger file.' },
};

export type RenderStatus = 'queued' | 'running' | 'done' | 'failed';

/** What the person sees about a video that is being made, or was made. */
export interface RenderJobView {
  id: string;
  projectId: string;
  status: RenderStatus;
  /** 0 to 1 while running */
  progress: number;
  width: number;
  height: number;
  fps: number;
  /** how many videos are ahead of this one, while it waits */
  position: number | null;
  bytes: number | null;
  durationMs: number | null;
  /** what to do about it, when the job failed */
  error: string | null;
  createdAt: number;
  finishedAt: number | null;
  /** when the finished file will be removed from the server */
  expiresAt: number | null;
  downloadUrl: string | null;
}

/** The size of the video: the page size scaled down to fit, with even sides (H.264 needs them). */
export function videoSize(w: number, h: number, maxSide: number = MAX_VIDEO_SIDE): { w: number; h: number } {
  const k = Math.min(1, maxSide / Math.max(w, h), Math.sqrt(MAX_VIDEO_PIXELS / (w * h)));
  const even = (v: number) => Math.max(2, Math.round((v * k) / 2) * 2);
  return { w: even(w), h: even(h) };
}

export function videoFrames(totalMs: number): number {
  return Math.max(1, Math.ceil((totalMs / 1000) * VIDEO_FPS));
}

export function videoTooLong(totalMs: number): boolean {
  return totalMs > MAX_VIDEO_MS;
}
