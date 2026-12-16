// Browser voice note recorder helper for Quick Make: wraps MediaRecorder with automatic
// 30-second max cap, live elapsed timer, local audio preview, and upload/delete via /api/voice.

import { api } from './api.ts';

export const VOICE_MAX_SECONDS = 30;
export const VOICE_MAX_BYTES = 3_400_000;

export interface VoiceUploadResult {
  id: string;
  mime: string;
  bytes: number;
  url: string;
}

export interface RecordedVoice {
  blob: Blob;
  mime: string;
  durationSec: number;
  objectUrl: string;
}

export interface VoiceRecorderOptions {
  maxSeconds?: number;
  onTick?: (elapsedSec: number) => void;
  onAutoStop?: (recorded: RecordedVoice) => void;
  onError?: (err: Error) => void;
}

export interface VoiceRecorderHandle {
  stop: () => Promise<RecordedVoice>;
  cancel: () => void;
  mime: string;
}

const PREFERRED_MIMES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

/** True when this browser supports microphone capture and MediaRecorder. */
export function isVoiceRecordingSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof MediaRecorder === 'function'
  );
}

/** Chooses the best supported audio MIME type for MediaRecorder. */
export function pickVoiceMimeType(): string | null {
  if (typeof MediaRecorder !== 'function') return null;
  if (typeof MediaRecorder.isTypeSupported !== 'function') return '';
  for (const candidate of PREFERRED_MIMES) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return '';
}

/** Formats whole seconds as M:SS (for example, 0:09 or 0:30). */
export function formatVoiceDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/** Normalizes a MIME string to its base content-type without codec parameters. */
export function baseAudioMime(mime: string | undefined): string {
  const raw = (mime ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (raw === 'audio/webm' || raw === 'audio/mp4' || raw === 'audio/ogg' || raw === 'audio/mpeg' || raw === 'audio/wav') {
    return raw;
  }
  if (raw === 'audio/x-m4a' || raw === 'audio/m4a') return 'audio/mp4';
  return 'audio/webm';
}

function friendlyMicError(err: unknown): Error {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      return new Error('Microphone permission was denied. Allow microphone access in your browser to record a voice greeting.');
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return new Error('No microphone was found on this device.');
    }
    if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
      return new Error('Your microphone is already in use by another app.');
    }
  }
  if (err instanceof Error && err.message) return err;
  return new Error('Could not start voice recording in this browser.');
}

/**
 * Starts a microphone recording capped at `maxSeconds` (default 30s).
 * Always releases microphone tracks when stopped or cancelled.
 */
export async function startVoiceRecording(opts: VoiceRecorderOptions = {}): Promise<VoiceRecorderHandle> {
  if (!isVoiceRecordingSupported()) {
    throw new Error('Voice recording is not supported in this browser.');
  }
  const maxSeconds = Math.max(1, Math.min(VOICE_MAX_SECONDS, opts.maxSeconds ?? VOICE_MAX_SECONDS));
  const picked = pickVoiceMimeType();
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
  } catch (err) {
    throw friendlyMicError(err);
  }

  let recorder: MediaRecorder;
  try {
    const config: MediaRecorderOptions = { audioBitsPerSecond: 64_000 };
    if (picked) config.mimeType = picked;
    recorder = new MediaRecorder(stream, config);
  } catch (err) {
    for (const track of stream.getTracks()) track.stop();
    throw friendlyMicError(err);
  }

  const chunks: BlobPart[] = [];
  const startedAt = Date.now();
  let cancelled = false;
  let finished = false;
  let autoTriggered = false;
  let stopPromise: Promise<RecordedVoice> | null = null;
  let resolveStop: ((r: RecordedVoice) => void) | null = null;
  let rejectStop: ((err: Error) => void) | null = null;

  const stopTracks = () => {
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // ignore track cleanup errors
      }
    }
  };

  let timer = 0;
  const clearTimer = () => {
    if (timer) {
      window.clearInterval(timer);
      timer = 0;
    }
  };

  recorder.ondataavailable = (e: BlobEvent) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  recorder.onerror = () => {
    clearTimer();
    stopTracks();
    const err = new Error('Voice recording stopped unexpectedly. Please try again.');
    finished = true;
    rejectStop?.(err);
    opts.onError?.(err);
  };

  recorder.onstop = () => {
    clearTimer();
    stopTracks();
    finished = true;
    if (cancelled) return;
    const rawMime = recorder.mimeType || picked || 'audio/webm';
    const mime = baseAudioMime(rawMime);
    const blob = new Blob(chunks, { type: mime });
    if (blob.size === 0) {
      const err = new Error('No audio was captured. Check your microphone and try again.');
      rejectStop?.(err);
      opts.onError?.(err);
      return;
    }
    const durationSec = Math.max(1, Math.min(maxSeconds, Math.round((Date.now() - startedAt) / 1000)));
    const recorded: RecordedVoice = {
      blob,
      mime,
      durationSec,
      objectUrl: URL.createObjectURL(blob),
    };
    resolveStop?.(recorded);
    if (autoTriggered && !stopPromise) {
      opts.onAutoStop?.(recorded);
    }
  };

  try {
    recorder.start(250);
  } catch (err) {
    stopTracks();
    throw friendlyMicError(err);
  }
  opts.onTick?.(0);
  timer = window.setInterval(() => {
    const elapsedSec = Math.min(maxSeconds, Math.floor((Date.now() - startedAt) / 1000));
    opts.onTick?.(elapsedSec);
    if (Date.now() - startedAt >= maxSeconds * 1000 && recorder.state === 'recording') {
      autoTriggered = true;
      clearTimer();
      try {
        recorder.stop();
      } catch {
        // ignore if already stopping
      }
    }
  }, 200);

  return {
    mime: baseAudioMime(recorder.mimeType || picked || 'audio/webm'),
    stop: () => {
      if (stopPromise) return stopPromise;
      stopPromise = new Promise<RecordedVoice>((resolve, reject) => {
        resolveStop = resolve;
        rejectStop = reject;
        if (finished) {
          reject(new Error('Recording has already ended.'));
          return;
        }
        clearTimer();
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch (err) {
          stopTracks();
          reject(friendlyMicError(err));
        }
      });
      return stopPromise;
    },
    cancel: () => {
      cancelled = true;
      clearTimer();
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // ignore
      }
      stopTracks();
    },
  };
}

/** Uploads a recorded voice blob to POST /api/voice and returns its server id & url. */
export async function uploadVoiceNote(blob: Blob, mime?: string): Promise<VoiceUploadResult> {
  if (blob.size === 0) throw new Error('The recorded voice note is empty.');
  if (blob.size > VOICE_MAX_BYTES) throw new Error('Voice note is too large. Keep recordings under 30 seconds.');
  const contentType = baseAudioMime(mime || blob.type);
  return api.post<VoiceUploadResult>('/api/voice', undefined, { body: blob, contentType });
}

/** Deletes a previously uploaded voice note from DELETE /api/voice/:id. */
export async function deleteVoiceNote(id: string): Promise<void> {
  if (!id) return;
  await api.del<void>(`/api/voice/${encodeURIComponent(id)}`);
}
