// Quick Make: zero-editing auto-designer for people who just want to pick an occasion or template,
// type names and a message, optionally drop in photos or a voice note, and immediately share a gift.

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { SOUNDSCAPES, SOUNDSCAPE_BY_ID } from '../../shared/audio.ts';
import {
  AUTO_THEMES,
  AUTO_THEME_BY_ID,
  MESSAGE_STARTERS,
  OCCASION_DEFAULT_THEME,
  QUICK_FX_OPTIONS,
  buildAutoWish,
  personalizeTemplate,
  type AutoAnimStyle,
  type AutoPaletteOverride,
  type AutoThemeId,
} from '../../shared/automake.ts';
import { OCCASIONS, OCCASION_BY_ID } from '../../shared/occasions.ts';
import { REST } from '../../shared/render.ts';
import { usedAssetIds } from '../../shared/scene.ts';
import type { ImageFilter, LetterSettings, Mode, OccasionId, ProjectDoc, ScratchFoil, ScratchReveal, SoundscapeId } from '../../shared/types.ts';
import { api, messageOf } from '../lib/api.ts';
import { drawingsStore, loadDrawings, lockedStore, useCatalog } from '../lib/catalog.ts';
import { Modal } from '../lib/dialog.tsx';
import { loadFontsFor } from '../lib/draw.ts';
import { sharePreview } from '../lib/export.ts';
import { fromLocalInput, toLocalInput } from '../lib/format.ts';
import { Icon } from '../lib/icons.tsx';
import { EnvelopeSvg, PageSvg } from '../lib/PageSvg.tsx';
import { extractPaletteFromUrl } from '../lib/palette.ts';
import { Link, navigate, useQuery } from '../lib/router.tsx';
import { sessionStore } from '../lib/session.ts';
import { canNativeShare, downloadQrKeepsakeCard, nativeShare, whatsappShareUrl } from '../lib/share.ts';
import { startSoundscape, type SoundHandle } from '../lib/sound.ts';
import { toast } from '../lib/toast.tsx';
import type { MediaItem, ProjectFull, Publication } from '../lib/types.ts';
import { copyText, useDocumentTitle, useReducedMotion } from '../lib/use.ts';
import {
  VOICE_MAX_SECONDS,
  deleteVoiceNote,
  formatVoiceDuration,
  isVoiceRecordingSupported,
  startVoiceRecording,
  uploadVoiceNote,
  type RecordedVoice,
  type VoiceRecorderHandle,
} from '../lib/voice.ts';
import { prepareUpload } from '../studio/actions.ts';
import { FxCanvas } from '../viewer/FxCanvas.tsx';
import { Player } from '../viewer/Player.tsx';

interface QuickPhoto extends MediaItem {
  caption: string;
}

interface QuickDraft {
  occasion: OccasionId;
  mode: Mode;
  theme: AutoThemeId;
  recipient: string;
  sender: string;
  headline: string;
  message: string;
  fxPreset: string;
  animStyle: AutoAnimStyle;
  sound: SoundscapeId;
  envelope: string;
  seal: LetterSettings['seal'];
  scratch: ScratchReveal;
}

const DRAFT_STORAGE_KEY = 'lovelit.quickmake.draft.v1';
const DEFAULT_SCRATCH_LABEL = 'Scratch to reveal your surprise';

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: 'letter', label: 'Sealed letter', hint: 'Arrives in an opening wax-sealed envelope.' },
  { id: 'card', label: 'Animated card', hint: 'Floral cover + heartfelt message page.' },
  { id: 'scrapbook', label: 'Photo scrapbook', hint: 'Cover + photo memory pages + closing letter.' },
];

const FILTERS: { id: ImageFilter; label: string }[] = [
  { id: 'none', label: 'Original' },
  { id: 'warm', label: 'Warm film' },
  { id: 'vintage', label: 'Vintage' },
  { id: 'dreamy', label: 'Dreamy' },
  { id: 'golden', label: 'Golden' },
  { id: 'bw', label: 'Monochrome' },
];

const ANIM_STYLES: { id: AutoAnimStyle; label: string }[] = [
  { id: 'playful', label: 'Cute & playful' },
  { id: 'dreamy', label: 'Starry & dreamy' },
  { id: 'gentle', label: 'Soft & classic' },
];

const ENVELOPE_OPTIONS: { id: string; label: string; swatch: string; collection?: string }[] = [
  { id: 'env.blush', label: 'Blush', swatch: '#F4DCE3' },
  { id: 'env.ivory', label: 'Ivory', swatch: '#F6EBDD' },
  { id: 'env.kraft', label: 'Kraft', swatch: '#C9A27A' },
  { id: 'env.midnight', label: 'Midnight', swatch: '#26335A', collection: 'vintage-envelopes' },
];

const SEAL_OPTIONS: { id: LetterSettings['seal']; label: string }[] = [
  { id: 'wax', label: 'Wax seal' },
  { id: 'heart', label: 'Heart seal' },
  { id: 'flower', label: 'Flower seal' },
];

const SCRATCH_FOILS: { id: ScratchFoil; label: string; swatch: string }[] = [
  { id: 'gold', label: 'Gold foil', swatch: 'linear-gradient(135deg, #F3D999, #C6933A)' },
  { id: 'rose', label: 'Rose gold', swatch: 'linear-gradient(135deg, #F2C4D0, #B86D82)' },
  { id: 'silver', label: 'Silver foil', swatch: 'linear-gradient(135deg, #E7EBF0, #9AA3AE)' },
];

const VALID_MODES = new Set<string>(['letter', 'card', 'scrapbook']);
const VALID_ANIMS = new Set<string>(['playful', 'dreamy', 'gentle']);
const VALID_SEALS = new Set<string>(['wax', 'heart', 'flower', 'none']);
const VALID_FOILS = new Set<string>(['gold', 'rose', 'silver']);

const ALL_STARTER_TEXTS = new Set<string>(
  Object.values(MESSAGE_STARTERS).flatMap((list) => list.map((s) => s.text)),
);

function readSavedDraft(): QuickDraft | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (!data || typeof data !== 'object') return null;
    const occ: OccasionId = typeof data.occasion === 'string' && data.occasion in OCCASION_BY_ID ? (data.occasion as OccasionId) : 'birthday';
    const mode: Mode = typeof data.mode === 'string' && VALID_MODES.has(data.mode) ? (data.mode as Mode) : (OCCASION_BY_ID[occ]?.suggestedMode ?? 'letter');
    const theme: AutoThemeId = typeof data.theme === 'string' && data.theme in AUTO_THEME_BY_ID ? (data.theme as AutoThemeId) : (OCCASION_DEFAULT_THEME[occ] ?? 'blush-garden');
    const themeDef = AUTO_THEME_BY_ID[theme] ?? AUTO_THEMES[0]!;
    const animStyle: AutoAnimStyle = typeof data.animStyle === 'string' && VALID_ANIMS.has(data.animStyle) ? (data.animStyle as AutoAnimStyle) : 'playful';
    const sound: SoundscapeId = typeof data.sound === 'string' && data.sound in SOUNDSCAPE_BY_ID ? (data.sound as SoundscapeId) : themeDef.defaultSound;
    const envelope = typeof data.envelope === 'string' && data.envelope.startsWith('env.') ? data.envelope : themeDef.envelope;
    const seal: LetterSettings['seal'] = typeof data.seal === 'string' && VALID_SEALS.has(data.seal) ? (data.seal as LetterSettings['seal']) : themeDef.seal;
    const rawScratch = data.scratch && typeof data.scratch === 'object' ? (data.scratch as Record<string, unknown>) : null;
    const scratch: ScratchReveal = {
      enabled: Boolean(rawScratch?.enabled),
      foil: typeof rawScratch?.foil === 'string' && VALID_FOILS.has(rawScratch.foil) ? (rawScratch.foil as ScratchFoil) : 'gold',
      label: typeof rawScratch?.label === 'string' && rawScratch.label.trim() ? rawScratch.label.slice(0, 80) : DEFAULT_SCRATCH_LABEL,
    };
    return {
      occasion: occ,
      mode,
      theme,
      recipient: typeof data.recipient === 'string' ? data.recipient.slice(0, 80) : '',
      sender: typeof data.sender === 'string' ? data.sender.slice(0, 80) : '',
      headline: typeof data.headline === 'string' ? data.headline.slice(0, 120) : '',
      message: typeof data.message === 'string' ? data.message.slice(0, 1200) : (MESSAGE_STARTERS[occ]?.[0]?.text ?? ''),
      fxPreset: typeof data.fxPreset === 'string' ? data.fxPreset : 'auto',
      animStyle,
      sound,
      envelope,
      seal,
      scratch,
    };
  } catch {
    return null;
  }
}

function writeSavedDraft(draft: QuickDraft): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    }
  } catch {
    // storage full or private mode: ignore silently
  }
}

function clearSavedDraft(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function MicIcon({ size = 16 }: { size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="9" y="3.5" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
      <path d="M12 18v3 M8.5 21h7" />
    </svg>
  );
}

export default function QuickMake() {
  useDocumentTitle('Quick make a wish');
  const reduced = useReducedMotion();
  const q = useQuery();
  const cat = useCatalog();
  const sess = sessionStore.use();
  const drawings = drawingsStore.use();
  const locked = lockedStore.use();
  const allFree = Boolean(sess.payload?.capabilities.allFree);
  const entitlements = sess.payload?.entitlements ?? [];
  const availableEnvelopes = useMemo(
    () =>
      ENVELOPE_OPTIONS.filter((opt) => {
        const meta = cat.assetById.get(opt.id);
        const isFree = meta ? meta.tier === 'free' : !opt.collection;
        if (isFree || allFree) return true;
        const col = meta?.collection ?? opt.collection ?? null;
        return col !== null && entitlements.includes(col);
      }),
    [cat.assetById, allFree, entitlements],
  );
  const occasionParam = q.get('occasion');
  const hasExplicitOccasion = Boolean(occasionParam && occasionParam in OCCASION_BY_ID);
  const initialOccasion = (hasExplicitOccasion ? occasionParam : 'birthday') as OccasionId;
  const initialTemplateId = q.get('template') ?? '';

  // Restore saved draft only when starting a fresh Quick Make (not personalizing a ?template= or explicit ?occasion=)
  const [initialDraft] = useState<QuickDraft | null>(() => (initialTemplateId || hasExplicitOccasion ? null : readSavedDraft()));
  const [hasSavedDraft, setHasSavedDraft] = useState(() => initialDraft !== null);

  const defaultThemeForInitial = initialDraft?.theme ?? (OCCASION_DEFAULT_THEME[initialOccasion] ?? 'blush-garden');
  const defaultThemeDef = AUTO_THEME_BY_ID[defaultThemeForInitial] ?? AUTO_THEMES[0]!;

  const [templateId, setTemplateId] = useState(initialTemplateId);
  const [templateDoc, setTemplateDoc] = useState<ProjectDoc | null>(null);
  const [loadingTemplate, setLoadingTemplate] = useState(() => Boolean(initialTemplateId));

  const [occasion, setOccasion] = useState<OccasionId>(() => initialDraft?.occasion ?? initialOccasion);
  const [mode, setMode] = useState<Mode>(() => initialDraft?.mode ?? OCCASION_BY_ID[initialOccasion]?.suggestedMode ?? 'letter');
  const [theme, setTheme] = useState<AutoThemeId>(() => defaultThemeForInitial);
  const [envelope, setEnvelope] = useState<string>(() => initialDraft?.envelope ?? defaultThemeDef.envelope);
  const [seal, setSeal] = useState<LetterSettings['seal']>(() => initialDraft?.seal ?? defaultThemeDef.seal);
  const [recipient, setRecipient] = useState(() => initialDraft?.recipient ?? '');
  const [sender, setSender] = useState(() => initialDraft?.sender ?? '');
  const [headline, setHeadline] = useState(() => initialDraft?.headline ?? '');
  const [message, setMessage] = useState(() => {
    if (initialTemplateId) return '';
    if (initialDraft) return initialDraft.message;
    return MESSAGE_STARTERS[initialOccasion]?.[0]?.text ?? '';
  });
  const [photos, setPhotos] = useState<QuickPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [photoFilter, setPhotoFilter] = useState<ImageFilter>('warm');
  const [matchPalette, setMatchPalette] = useState(false);
  const [autoPalette, setAutoPalette] = useState<AutoPaletteOverride | null>(null);
  const [sound, setSound] = useState<SoundscapeId>(() => initialDraft?.sound ?? defaultThemeDef.defaultSound);
  const [fxPreset, setFxPreset] = useState<string>(() => initialDraft?.fxPreset ?? 'auto');
  const [animStyle, setAnimStyle] = useState<AutoAnimStyle>(() => initialDraft?.animStyle ?? 'playful');
  const [auditioning, setAuditioning] = useState(false);
  const soundRef = useRef<SoundHandle | null>(null);

  // Scratch-to-reveal foil surprise & Pass the Card group signing
  const [scratchEnabled, setScratchEnabled] = useState(() => initialDraft?.scratch.enabled ?? false);
  const [scratchFoil, setScratchFoil] = useState<ScratchFoil>(() => initialDraft?.scratch.foil ?? 'gold');
  const [scratchLabel, setScratchLabel] = useState(() => initialDraft?.scratch.label ?? DEFAULT_SCRATCH_LABEL);
  const [allowSigning, setAllowSigning] = useState(false);

  // Voice note recorder state
  const voiceSupported = useMemo(() => isVoiceRecordingSupported(), []);
  const [voiceState, setVoiceState] = useState<'idle' | 'recording' | 'uploading' | 'ready'>('idle');
  const [voiceElapsed, setVoiceElapsed] = useState(0);
  const [voiceDuration, setVoiceDuration] = useState(0);
  const [voicePreviewUrl, setVoicePreviewUrl] = useState<string | null>(null);
  const [voiceId, setVoiceId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [pendingVoice, setPendingVoice] = useState<RecordedVoice | null>(null);
  const recorderRef = useRef<VoiceRecorderHandle | null>(null);
  const voicePreviewUrlRef = useRef<string | null>(null);

  // Optional countdown or secret-question protection when sharing
  const [unlockDate, setUnlockDate] = useState('');
  const [passcodeHint, setPasscodeHint] = useState('');
  const [passcode, setPasscode] = useState('');

  // Preview & result state
  const [previewPage, setPreviewPage] = useState(0);
  const [previewView, setPreviewView] = useState<'page' | 'envelope'>('page');
  const [playOpen, setPlayOpen] = useState(false);
  const [busy, setBusy] = useState<'share' | 'studio' | 'qr' | null>(null);
  const [result, setResult] = useState<{ projectId: string; pub: Publication } | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedSign, setCopiedSign] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewRef = useRef<HTMLElement>(null);
  const didMountRef = useRef(false);

  const scratchSpec = useMemo<ScratchReveal>(
    () => ({ enabled: scratchEnabled, foil: scratchFoil, label: scratchLabel }),
    [scratchEnabled, scratchFoil, scratchLabel],
  );

  // Cleanup audio audition, voice recorder, and object URLs on unmount
  useEffect(
    () => () => {
      soundRef.current?.stop();
      soundRef.current = null;
      recorderRef.current?.cancel();
      recorderRef.current = null;
      if (voicePreviewUrlRef.current) {
        URL.revokeObjectURL(voicePreviewUrlRef.current);
        voicePreviewUrlRef.current = null;
      }
    },
    [],
  );

  // Auto-save form state to localStorage when not personalizing a template
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (templateId || result) return;
    writeSavedDraft({
      occasion,
      mode,
      theme,
      recipient,
      sender,
      headline,
      message,
      fxPreset,
      animStyle,
      sound,
      envelope,
      seal,
      scratch: scratchSpec,
    });
    setHasSavedDraft(true);
  }, [templateId, result, occasion, mode, theme, recipient, sender, headline, message, fxPreset, animStyle, sound, envelope, seal, scratchSpec]);

  // Load chosen template document when personalizing an existing template
  useEffect(() => {
    if (!templateId) {
      setTemplateDoc(null);
      setLoadingTemplate(false);
      return;
    }
    let alive = true;
    setTemplateDoc(null);
    setLoadingTemplate(true);
    api
      .get<{ doc: ProjectDoc }>(`/api/templates/${encodeURIComponent(templateId)}`)
      .then((res) => {
        if (!alive) return;
        setTemplateDoc(res.doc);
        if (res.doc.occasion in OCCASION_BY_ID) setOccasion(res.doc.occasion);
        setMode(res.doc.mode);
        if (res.doc.letter?.envelope) setEnvelope(res.doc.letter.envelope);
        if (res.doc.letter?.seal) setSeal(res.doc.letter.seal);
        if (res.doc.sound && res.doc.sound in SOUNDSCAPE_BY_ID) setSound(res.doc.sound);
        setPreviewPage(0);
      })
      .catch(() => {
        if (alive) {
          setTemplateDoc(null);
          setTemplateId('');
          setMessage((prev) => prev || (MESSAGE_STARTERS[occasion]?.[0]?.text ?? ''));
          toast.error('Could not load that template. Using automatic design instead.');
        }
      })
      .finally(() => alive && setLoadingTemplate(false));
    return () => {
      alive = false;
    };
  }, [templateId]);

  // Extract Magic Palette from the first uploaded photo when opted in
  useEffect(() => {
    const first = photos[0];
    if (!matchPalette || !first) {
      setAutoPalette(null);
      return;
    }
    let alive = true;
    void extractPaletteFromUrl(first.thumbUrl || first.url)
      .then((p) => alive && setAutoPalette(p))
      .catch(() => alive && setAutoPalette(null));
    return () => {
      alive = false;
    };
  }, [matchPalette, photos[0]?.id]);

  // While a template is loading, never construct the fallback Birthday wish or fetch Birthday assets
  const waitingForTemplate = Boolean(templateId) && (loadingTemplate || !templateDoc);

  // Build the live auto-designed ProjectDoc whenever inputs change
  const doc = useMemo<ProjectDoc | null>(() => {
    if (waitingForTemplate) return null;
    const photoInputs = photos.map((p) => ({ mediaId: p.id, width: p.width, height: p.height, caption: p.caption }));
    if (templateDoc) {
      return personalizeTemplate(templateDoc, {
        recipient,
        sender,
        headline,
        message,
        photos: photoInputs,
        photoFilter,
        sound,
        fxPreset,
        envelope,
        seal,
        scratch: scratchSpec,
        voiceId,
      });
    }
    return buildAutoWish({
      occasion,
      mode,
      theme,
      recipient,
      sender,
      headline,
      message,
      photos: photoInputs,
      photoFilter,
      sound,
      fxPreset,
      animationStyle: animStyle,
      palette: matchPalette ? autoPalette : null,
      envelope,
      seal,
      scratch: scratchSpec,
      voiceId,
    });
  }, [waitingForTemplate, templateDoc, occasion, mode, theme, envelope, seal, recipient, sender, headline, message, photos, photoFilter, sound, fxPreset, animStyle, matchPalette, autoPalette, scratchSpec, voiceId]);

  // Keep preview page index in bounds when photo count changes
  useEffect(() => {
    if (!doc) return;
    if (previewPage >= doc.pages.length) setPreviewPage(Math.max(0, doc.pages.length - 1));
  }, [doc, previewPage]);

  // Load illustrations & fonts used by the live auto-designed doc (skipped while waiting for template)
  const assetKey = useMemo(() => (doc ? usedAssetIds(doc).sort().join(',') : ''), [doc]);
  useEffect(() => {
    if (!doc) return;
    const ids = assetKey ? assetKey.split(',') : [];
    if (ids.length) void loadDrawings(ids).catch(() => {});
    void loadFontsFor(doc, 3000).catch(() => {});
  }, [assetKey, doc]);

  // If a restored draft or selection points at a locked or unavailable envelope, fall back cleanly to a free envelope
  useEffect(() => {
    if (envelope in locked || (!templateId && sess.status === 'ready' && !availableEnvelopes.some((o) => o.id === envelope))) {
      setEnvelope(AUTO_THEME_BY_ID[theme]?.envelope ?? 'env.blush');
    }
  }, [templateId, sess.status, availableEnvelopes, envelope, locked, theme]);

  const mediaMap = useMemo(
    () => Object.fromEntries(photos.map((p) => [p.id, { url: p.url, width: p.width, height: p.height }])),
    [photos],
  );

  const envCamera = useMemo(() => {
    if (!doc) return undefined;
    const aspect = doc.width / doc.height;
    const w = Math.max(580, 420 * aspect);
    const h = w / aspect;
    return { x: 240 - w / 2, y: 165 - h / 2, w, h };
  }, [doc]);

  const handleTemplateChange = (nextId: string) => {
    if (nextId) {
      setTemplateDoc(null);
      setLoadingTemplate(true);
      setMessage((prev) => (ALL_STARTER_TEXTS.has(prev) ? '' : prev));
    } else {
      setTemplateDoc(null);
      setLoadingTemplate(false);
      setMessage((prev) => (prev.trim() ? prev : (MESSAGE_STARTERS[occasion]?.[0]?.text ?? '')));
    }
    setTemplateId(nextId);
  };

  const chooseOccasion = (next: OccasionId) => {
    setOccasion(next);
    if (!templateId) {
      const nextThemeId = OCCASION_DEFAULT_THEME[next] ?? 'blush-garden';
      const nextThemeDef = AUTO_THEME_BY_ID[nextThemeId] ?? AUTO_THEMES[0]!;
      setTheme(nextThemeId);
      setMode(OCCASION_BY_ID[next]?.suggestedMode ?? 'letter');
      setEnvelope(nextThemeDef.envelope);
      setSeal(nextThemeDef.seal);
    }
    const starters = MESSAGE_STARTERS[next];
    if (starters?.[0]) setMessage(starters[0].text);
  };

  const resetDraft = () => {
    clearSavedDraft();
    setHasSavedDraft(false);
    const defOcc: OccasionId = 'birthday';
    const defTheme = OCCASION_DEFAULT_THEME[defOcc] ?? 'celebration-bloom';
    const defThemeObj = AUTO_THEME_BY_ID[defTheme] ?? AUTO_THEMES[0]!;
    setOccasion(defOcc);
    setMode(OCCASION_BY_ID[defOcc]?.suggestedMode ?? 'letter');
    setTheme(defTheme);
    setEnvelope(defThemeObj.envelope);
    setSeal(defThemeObj.seal);
    setRecipient('');
    setSender('');
    setHeadline('');
    setMessage(MESSAGE_STARTERS[defOcc]?.[0]?.text ?? '');
    setFxPreset('auto');
    setAnimStyle('playful');
    setSound(defThemeObj.defaultSound);
    setScratchEnabled(false);
    setScratchFoil('gold');
    setScratchLabel(DEFAULT_SCRATCH_LABEL);
    setAllowSigning(false);
    setUnlockDate('');
    setPasscodeHint('');
    setPasscode('');
    setPreviewView('page');
    setPreviewPage(0);
    toast.success('Draft reset.');
  };

  const uploadFiles = async (list: FileList | File[]) => {
    const files = [...list].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif)$/i.test(f.name));
    if (files.length === 0) {
      toast.error('Choose JPG, PNG, WebP, AVIF or GIF photos.');
      return;
    }
    const room = Math.max(0, 6 - photos.length);
    if (room === 0) {
      toast.info('Quick make holds up to 6 photos. You can add more later in the studio.');
      return;
    }
    const batch = files.slice(0, room);
    const maxBytes = sessionStore.get().payload?.limits.uploadMaxBytes ?? 10_000_000;
    setUploading(true);
    const added: QuickPhoto[] = [];
    for (const file of batch) {
      try {
        const blob = await prepareUpload(file, maxBytes);
        const item = await api.post<MediaItem>('/api/media', undefined, { body: blob, contentType: blob.type || 'application/octet-stream' });
        added.push({ ...item, caption: '' });
      } catch (e) {
        toast.error(`${file.name}: ${messageOf(e)}`);
      }
    }
    if (added.length > 0) {
      setPhotos((prev) => [...prev, ...added].slice(0, 6));
      toast.success(added.length === 1 ? 'Photo added to your design.' : `${added.length} photos added to your design.`);
    }
    setUploading(false);
  };

  const onFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) void uploadFiles(e.target.files);
    e.target.value = '';
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) void uploadFiles(e.dataTransfer.files);
  };

  const toggleAudition = () => {
    if (auditioning) {
      soundRef.current?.stop();
      soundRef.current = null;
      setAuditioning(false);
      return;
    }
    if (sound === 'none') return;
    soundRef.current = startSoundscape(sound);
    if (soundRef.current) setAuditioning(true);
  };

  // ---- Voice note recording & upload ----
  const attachRecordedVoice = async (rec: RecordedVoice) => {
    recorderRef.current = null;
    if (voicePreviewUrlRef.current && voicePreviewUrlRef.current !== rec.objectUrl) {
      URL.revokeObjectURL(voicePreviewUrlRef.current);
    }
    voicePreviewUrlRef.current = rec.objectUrl;
    setVoicePreviewUrl(rec.objectUrl);
    setVoiceDuration(rec.durationSec);
    setPendingVoice(rec);
    setVoiceState('uploading');
    setVoiceError(null);
    try {
      const uploaded = await uploadVoiceNote(rec.blob, rec.mime);
      setVoiceId(uploaded.id);
      setVoiceState('ready');
      setPendingVoice(null);
      toast.success('Voice note attached to your wish.');
    } catch (e) {
      setVoiceError(messageOf(e));
      setVoiceState('idle');
    }
  };

  const beginVoiceRecording = async () => {
    if (voiceState === 'recording' || voiceState === 'uploading') return;
    setVoiceError(null);
    // Stop ambient soundscape preview so the mic stays clean
    if (auditioning) {
      soundRef.current?.stop();
      soundRef.current = null;
      setAuditioning(false);
    }
    if (voiceId) {
      const oldId = voiceId;
      setVoiceId(null);
      void deleteVoiceNote(oldId).catch(() => {});
    }
    if (voicePreviewUrlRef.current) {
      URL.revokeObjectURL(voicePreviewUrlRef.current);
      voicePreviewUrlRef.current = null;
      setVoicePreviewUrl(null);
    }
    setPendingVoice(null);
    setVoiceElapsed(0);
    try {
      const handle = await startVoiceRecording({
        maxSeconds: VOICE_MAX_SECONDS,
        onTick: (sec) => setVoiceElapsed(sec),
        onAutoStop: (rec) => {
          toast.info(`Reached ${VOICE_MAX_SECONDS}s limit. Saving your voice note...`);
          void attachRecordedVoice(rec);
        },
        onError: (err) => {
          recorderRef.current = null;
          setVoiceError(err.message);
          setVoiceState('idle');
        },
      });
      recorderRef.current = handle;
      setVoiceState('recording');
    } catch (e) {
      setVoiceError(e instanceof Error ? e.message : messageOf(e));
      setVoiceState('idle');
    }
  };

  const stopVoiceRecording = async () => {
    const handle = recorderRef.current;
    if (!handle) return;
    try {
      const rec = await handle.stop();
      await attachRecordedVoice(rec);
    } catch (e) {
      recorderRef.current = null;
      setVoiceError(e instanceof Error ? e.message : messageOf(e));
      setVoiceState('idle');
    }
  };

  const cancelVoiceRecording = () => {
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setVoiceElapsed(0);
    setVoiceState(voiceId ? 'ready' : 'idle');
  };

  const removeVoiceNote = () => {
    if (voiceId) {
      const oldId = voiceId;
      setVoiceId(null);
      void deleteVoiceNote(oldId).catch(() => {});
    }
    if (voicePreviewUrlRef.current) {
      URL.revokeObjectURL(voicePreviewUrlRef.current);
      voicePreviewUrlRef.current = null;
    }
    setVoicePreviewUrl(null);
    setPendingVoice(null);
    setVoiceDuration(0);
    setVoiceElapsed(0);
    setVoiceError(null);
    setVoiceState('idle');
    toast.info('Voice note removed.');
  };

  const saveProject = async (targetDoc: ProjectDoc): Promise<ProjectFull> => {
    const created = await api.post<ProjectFull>('/api/projects', {
      title: targetDoc.title,
      occasion: targetDoc.occasion,
      mode: targetDoc.mode,
      format: targetDoc.format === 'custom' ? 'portrait' : targetDoc.format,
    });
    const saved = await api.put<{ rev: number; updatedAt: number }>(`/api/projects/${encodeURIComponent(created.id)}`, { rev: created.rev, doc: targetDoc });
    return { ...created, rev: saved.rev, doc: targetDoc };
  };

  const createAndShare = async () => {
    if (busy || !doc) return;
    setError(null);
    let unlockAt: number | null = null;
    if (unlockDate.trim()) {
      const ms = fromLocalInput(unlockDate);
      if (!Number.isFinite(ms) || ms <= Date.now() + 60_000) {
        setError('Choose a countdown unlock time at least a minute from now, or leave it blank.');
        return;
      }
      unlockAt = ms;
    }
    setBusy('share');
    try {
      const proj = await saveProject(doc);
      await loadDrawings(usedAssetIds(doc)).catch(() => {});
      let preview: string | undefined;
      try {
        preview = await sharePreview({ doc, assets: drawingsStore.get(), media: mediaMap });
      } catch {
        preview = undefined;
      }
      const pub = await api.post<Publication>(`/api/projects/${encodeURIComponent(proj.id)}/publish`, {
        description: recipient ? `A personal wish made for ${recipient}` : 'Someone made this just for you.',
        ...(unlockAt ? { unlockAt } : {}),
        ...(passcode.trim() ? { passcode: passcode.trim(), passcodeHint: passcodeHint.trim() } : {}),
        ...(allowSigning ? { allowSigning: true } : {}),
        ...(preview ? { preview } : {}),
      });
      if (!templateId) {
        clearSavedDraft();
        setHasSavedDraft(false);
      }
      setResult({ projectId: proj.id, pub });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast.success('Your wish is ready to share!');
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  const openInStudio = async () => {
    if (busy || !doc) return;
    setError(null);
    setBusy('studio');
    try {
      const proj = await saveProject(doc);
      navigate(`/studio/${proj.id}`);
    } catch (e) {
      setError(messageOf(e));
      setBusy(null);
    }
  };

  const copyShareUrl = async () => {
    if (!result) return;
    const ok = await copyText(result.pub.url);
    if (ok) {
      setCopied(true);
      toast.success('Link copied.');
      window.setTimeout(() => setCopied(false), 2500);
    } else {
      toast.error('Select the link and copy it manually.');
    }
  };

  const copySignUrl = async () => {
    if (!result?.pub.signUrl) return;
    const ok = await copyText(result.pub.signUrl);
    if (ok) {
      setCopiedSign(true);
      toast.success('Friend signing link copied.');
      window.setTimeout(() => setCopiedSign(false), 2500);
    } else {
      toast.error('Select the signing link and copy it manually.');
    }
  };

  const handleDownloadQrCard = async () => {
    if (!result || busy) return;
    setBusy('qr');
    try {
      await downloadQrKeepsakeCard({
        qrSvgUrl: result.pub.qrSvgUrl,
        title: result.pub.title,
        recipient,
        sender,
        url: result.pub.url,
      });
      toast.success('QR keepsake card downloaded.');
    } catch (e) {
      toast.error(messageOf(e, 'Could not build the QR keepsake card.'));
    } finally {
      setBusy(null);
    }
  };

  const scrollToPreview = () => {
    previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const starters = MESSAGE_STARTERS[occasion] ?? MESSAGE_STARTERS['just-because'];
  const occ = OCCASION_BY_ID[occasion] ?? OCCASION_BY_ID['just-because']!;
  const isLetterMode = (doc?.mode ?? mode) === 'letter';
  const effectivePreviewView: 'page' | 'envelope' = isLetterMode ? previewView : 'page';
  const nativeShareAvailable = canNativeShare();
  const shareMessage = recipient ? `I made a personal wish for ${recipient}:` : 'I made something special for you:';
  const signingShareMessage = recipient
    ? `Sign this group wish card for ${recipient} before we send it:`
    : 'Sign this group wish card before we send it:';

  return (
    <div className="container page quick-page">
      <header className="page-head">
        <p className="eyebrow">No editing needed</p>
        <h1>Quick make a wish</h1>
        <p className="lede">Type their name, write a few lines, and drop in photos or a voice greeting if you like. LOVELIT automatically arranges flowers, borders, frames, animations and music so you can share it in seconds.</p>
      </header>

      {result ? (
        <section className="quick-ready" aria-label="Your wish is ready">
          <div className="quick-ready-main">
            <span className="badge">Ready to share</span>
            <h2>{result.pub.title}</h2>
            <p className="muted">Send this private link or QR keepsake card. Only people with the link can open it.</p>
            <div className="field">
              <label htmlFor="quick-share-url">Your private wish link</label>
              <div className="share-link-row">
                <input id="quick-share-url" name="shareUrl" className="input" readOnly value={result.pub.url} onFocus={(e) => e.currentTarget.select()} />
                <button type="button" className="btn btn-primary" onClick={() => void copyShareUrl()}>
                  <Icon name={copied ? 'check' : 'link'} size={18} /> {copied ? 'Copied' : 'Copy link'}
                </button>
              </div>
            </div>
            <div className="quick-ready-actions">
              <a
                className="btn btn-primary"
                href={whatsappShareUrl(result.pub.url, shareMessage)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="message" size={18} /> WhatsApp
              </a>
              {nativeShareAvailable ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void nativeShare({ title: result.pub.title, text: shareMessage, url: result.pub.url })}
                >
                  <Icon name="share" size={18} /> Share
                </button>
              ) : null}
              <button type="button" className="btn btn-secondary" disabled={busy === 'qr'} onClick={() => void handleDownloadQrCard()}>
                <Icon name="qr" size={18} /> {busy === 'qr' ? 'Making card...' : 'Download QR card'}
              </button>
              <a className="btn btn-secondary" href={result.pub.url} target="_blank" rel="noopener">
                <Icon name="eye" size={18} /> Open as recipient
              </a>
              <Link to={`/studio/${result.projectId}`} className="btn btn-quiet">
                <Icon name="edit" size={18} /> Fine-tune in studio
              </Link>
              <button type="button" className="btn btn-quiet" onClick={() => setResult(null)}>
                <Icon name="refresh" size={18} /> Edit details
              </button>
            </div>

            {result.pub.allowSigning && result.pub.signUrl ? (
              <div className="quick-signing-card">
                <div className="quick-signing-head">
                  <strong>Pass the Card: Friend signing link</strong>
                  <span className="badge">Group signing on</span>
                </div>
                <p className="field-hint">Share this link with friends first so they can add their signed notes to the final page of the wish.</p>
                <div className="share-link-row">
                  <input id="quick-sign-url" name="signUrl" className="input" readOnly value={result.pub.signUrl} onFocus={(e) => e.currentTarget.select()} />
                  <button type="button" className="btn btn-secondary" onClick={() => void copySignUrl()}>
                    <Icon name={copiedSign ? 'check' : 'link'} size={16} /> {copiedSign ? 'Copied' : 'Copy link'}
                  </button>
                </div>
                <div className="quick-ready-actions">
                  <a
                    className="btn btn-quiet btn-small"
                    href={whatsappShareUrl(result.pub.signUrl, signingShareMessage)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Icon name="message" size={16} /> Invite friends on WhatsApp
                  </a>
                </div>
              </div>
            ) : null}
          </div>
          <figure className="share-qr">
            <img src={result.pub.qrSvgUrl} alt="QR code that opens your wish" width={180} height={180} />
            <figcaption>
              <span>Scan to open</span>
              <span className="share-qr-links">
                <a href={`${result.pub.qrPngUrl}?download=1`} download>
                  Download PNG
                </a>
                <a href={`${result.pub.qrSvgUrl}?download=1`} download>
                  Download SVG
                </a>
              </span>
            </figcaption>
          </figure>
        </section>
      ) : (
        <div className="quick-grid">
          <div className="quick-form">
            {hasSavedDraft && !templateId ? (
              <div className="quick-draft-bar" role="status">
                <span className="small muted">Draft saved automatically in this browser.</span>
                <button type="button" className="link-button small" onClick={resetDraft}>
                  Reset draft
                </button>
              </div>
            ) : null}

            <section className="quick-step">
              <h2>1. Choose the occasion or a template</h2>
              <div className="field">
                <label htmlFor="quick-template">Design source</label>
                <select
                  id="quick-template"
                  name="templateId"
                  className="select"
                  value={templateId}
                  onChange={(e) => handleTemplateChange(e.target.value)}
                >
                  <option value="">Auto-design with flowers and theme (recommended)</option>
                  {(cat.data?.templates ?? []).map((t) => (
                    <option key={t.id} value={t.id}>
                      Template: {t.name} ({t.mode})
                    </option>
                  ))}
                </select>
                {loadingTemplate ? <span className="field-hint">Loading template...</span> : null}
              </div>

              {!templateId ? (
                <>
                  <div className="field">
                    <span className="field-label">Occasion</span>
                    <div className="chip-row" role="group" aria-label="Occasion">
                      {OCCASIONS.map((o) => (
                        <button key={o.id} type="button" className="chip" aria-pressed={occasion === o.id} onClick={() => chooseOccasion(o.id)}>
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="field">
                    <span className="field-label">How should it open?</span>
                    <div className="quick-mode-row" role="group" aria-label="Gift style">
                      {MODES.map((m) => (
                        <button key={m.id} type="button" className="quick-mode" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
                          <strong>{m.label}</strong>
                          <span>{m.hint}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="field">
                    <span className="field-label">Floral style</span>
                    <div className="quick-theme-grid" role="group" aria-label="Floral theme">
                      {AUTO_THEMES.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          className="quick-theme"
                          aria-pressed={theme === t.id}
                          onClick={() => {
                            setTheme(t.id);
                            setSound(t.defaultSound);
                            setEnvelope(t.envelope);
                            setSeal(t.seal);
                          }}
                        >
                          <span className="quick-swatches" aria-hidden="true">
                            {t.swatches.map((c) => (
                              <span key={c} style={{ background: c }} />
                            ))}
                          </span>
                          <strong>{t.name}</strong>
                          <span>{t.blurb}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}

              {isLetterMode ? (
                <div className="quick-envelope-box">
                  <div className="field">
                    <span className="field-label">Envelope style</span>
                    <div className="chip-row" role="group" aria-label="Envelope style">
                      {availableEnvelopes.map((envOpt) => (
                        <button
                          key={envOpt.id}
                          type="button"
                          className="chip"
                          aria-pressed={envelope === envOpt.id}
                          onClick={() => {
                            setEnvelope(envOpt.id);
                            setPreviewView('envelope');
                          }}
                        >
                          <span className="quick-chip-swatch" style={{ background: envOpt.swatch }} aria-hidden="true" />
                          {envOpt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="field">
                    <span className="field-label">Envelope seal</span>
                    <div className="chip-row" role="group" aria-label="Envelope seal">
                      {SEAL_OPTIONS.map((sOpt) => (
                        <button
                          key={sOpt.id}
                          type="button"
                          className="chip"
                          aria-pressed={seal === sOpt.id}
                          onClick={() => {
                            setSeal(sOpt.id);
                            setPreviewView('envelope');
                          }}
                        >
                          {sOpt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
            </section>

            <section className="quick-step">
              <h2>2. Add names and your message</h2>
              <div className="quick-row-2">
                <div className="field">
                  <label htmlFor="quick-recipient">Who is it for?</label>
                  <input id="quick-recipient" name="recipient" className="input" maxLength={80} value={recipient} placeholder="e.g. Maya" onChange={(e) => setRecipient(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="quick-sender">Your name</label>
                  <input id="quick-sender" name="sender" className="input" maxLength={80} value={sender} placeholder="e.g. Arjun" onChange={(e) => setSender(e.target.value)} />
                </div>
              </div>

              <div className="field">
                <label htmlFor="quick-headline">Cover headline (optional)</label>
                <input
                  id="quick-headline"
                  name="headline"
                  className="input"
                  maxLength={120}
                  value={headline}
                  placeholder={recipient ? `${occ.greeting}, ${recipient}` : occ.greeting}
                  onChange={(e) => setHeadline(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="quick-message">Your letter or wish</label>
                <div className="quick-starters" role="group" aria-label="Message starters">
                  <span className="small muted">Need inspiration?</span>
                  {starters.map((s) => (
                    <button key={s.label} type="button" className="chip" onClick={() => setMessage(s.text)}>
                      {s.label}
                    </button>
                  ))}
                </div>
                <textarea
                  id="quick-message"
                  name="message"
                  className="textarea"
                  rows={5}
                  maxLength={1200}
                  value={message}
                  placeholder={templateId ? 'Leave blank to keep the template message, or write your own...' : occ.opening}
                  onChange={(e) => setMessage(e.target.value)}
                />
              </div>
            </section>

            <section className="quick-step">
              <h2>3. Add photos (optional)</h2>
              <div
                className={dragging ? 'quick-drop is-dropping' : 'quick-drop'}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
              >
                <Icon name="camera" size={26} />
                <p>Drop up to 6 photos here, or pick them from your device. Frames and flowers are added automatically.</p>
                <label className="btn btn-secondary btn-small" htmlFor="quick-photo-upload">
                  <Icon name="upload" size={16} /> {uploading ? 'Uploading...' : 'Choose photos'}
                </label>
                <input id="quick-photo-upload" name="photos" type="file" accept="image/*" multiple className="sr-only" disabled={uploading} onChange={onFileInput} />
              </div>

              {photos.length > 0 ? (
                <>
                  <ul className="quick-photo-list">
                    {photos.map((p, idx) => (
                      <li key={p.id} className="quick-photo-item">
                        <img src={p.thumbUrl} alt="" width={68} height={68} />
                        <div className="quick-photo-meta">
                          <label htmlFor={`quick-cap-${p.id}`} className="sr-only">
                            Caption for photo {idx + 1}
                          </label>
                          <input
                            id={`quick-cap-${p.id}`}
                            name={`caption-${idx}`}
                            className="input input-small"
                            maxLength={120}
                            value={p.caption}
                            placeholder={`Caption for photo ${idx + 1} (optional)`}
                            onChange={(e) => setPhotos((prev) => prev.map((x) => (x.id === p.id ? { ...x, caption: e.target.value } : x)))}
                          />
                        </div>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Remove photo ${idx + 1}`}
                          onClick={() => setPhotos((prev) => prev.filter((x) => x.id !== p.id))}
                        >
                          <Icon name="trash" size={16} />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="field">
                    <span className="field-label">Photo look</span>
                    <div className="chip-row" role="group" aria-label="Photo look">
                      {FILTERS.map((f) => (
                        <button key={f.id} type="button" className="chip" aria-pressed={photoFilter === f.id} onClick={() => setPhotoFilter(f.id)}>
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {!templateId ? (
                    <label className="check">
                      <input id="quick-magic-palette" name="matchPalette" type="checkbox" checked={matchPalette} onChange={(e) => setMatchPalette(e.target.checked)} />
                      <span>Automatically match paper and border colours to my first photo</span>
                    </label>
                  ) : null}
                </>
              ) : null}
            </section>

            <section className="quick-step">
              <h2>4. Cute animations & finishing touches</h2>
              <div className="field">
                <span className="field-label">Floating animation effect</span>
                <div className="chip-row" role="group" aria-label="Floating animation effect">
                  {QUICK_FX_OPTIONS.map((opt) => (
                    <button key={opt.id} type="button" className="chip" aria-pressed={fxPreset === opt.id} onClick={() => setFxPreset(opt.id)}>
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              {!templateId ? (
                <div className="field">
                  <span className="field-label">Motion style</span>
                  <div className="chip-row" role="group" aria-label="Motion style">
                    {ANIM_STYLES.map((st) => (
                      <button key={st.id} type="button" className="chip" aria-pressed={animStyle === st.id} onClick={() => setAnimStyle(st.id)}>
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              <div className="quick-music-row">
                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor="quick-sound">Ambient music</label>
                  <select
                    id="quick-sound"
                    name="sound"
                    className="select"
                    value={sound}
                    onChange={(e) => {
                      soundRef.current?.stop();
                      soundRef.current = null;
                      setAuditioning(false);
                      setSound(e.target.value as SoundscapeId);
                    }}
                  >
                    {SOUNDSCAPES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} - {s.blurb}
                      </option>
                    ))}
                  </select>
                </div>
                {sound !== 'none' ? (
                  <button type="button" className="btn btn-quiet btn-small" onClick={toggleAudition}>
                    <Icon name={auditioning ? 'stop' : 'music'} size={16} /> {auditioning ? 'Stop' : 'Preview'}
                  </button>
                ) : null}
              </div>

              <div className="quick-voice-box">
                <div className="quick-voice-head">
                  <span className="field-label">Personal voice greeting (optional, up to {VOICE_MAX_SECONDS}s)</span>
                  {voiceState === 'ready' ? <span className="badge">Attached ({formatVoiceDuration(voiceDuration)})</span> : null}
                </div>
                {!voiceSupported ? (
                  <p className="field-hint">Voice recording is not available in this browser.</p>
                ) : voiceState === 'recording' ? (
                  <div className="quick-voice-recording" role="status">
                    <div className="quick-voice-status">
                      <span className="quick-voice-dot" aria-hidden="true" />
                      <strong>Recording</strong>
                      <span className="quick-voice-timer">
                        {formatVoiceDuration(voiceElapsed)} / {formatVoiceDuration(VOICE_MAX_SECONDS)}
                      </span>
                    </div>
                    <div className="quick-voice-meter" aria-hidden="true">
                      <span style={{ width: `${Math.min(100, (voiceElapsed / VOICE_MAX_SECONDS) * 100)}%` }} />
                    </div>
                    <div className="quick-voice-actions">
                      <button type="button" className="btn btn-primary btn-small" onClick={() => void stopVoiceRecording()}>
                        <Icon name="stop" size={16} /> Stop & attach
                      </button>
                      <button type="button" className="btn btn-quiet btn-small" onClick={cancelVoiceRecording}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : voiceState === 'uploading' ? (
                  <div className="quick-voice-status" role="status">
                    <span className="spinner" aria-hidden="true" />
                    <span>Saving voice greeting...</span>
                  </div>
                ) : voiceState === 'ready' && voicePreviewUrl ? (
                  <div className="quick-voice-ready">
                    <audio controls src={voicePreviewUrl} className="quick-voice-audio" />
                    <div className="quick-voice-actions">
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => void beginVoiceRecording()}>
                        <MicIcon size={15} /> Re-record
                      </button>
                      <button type="button" className="btn btn-quiet btn-small" onClick={removeVoiceNote}>
                        <Icon name="trash" size={15} /> Delete
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="quick-voice-idle">
                    <p className="field-hint">Record a short spoken wish that plays automatically when they open their gift.</p>
                    <div className="quick-voice-actions">
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => void beginVoiceRecording()}>
                        <MicIcon size={15} /> Record voice note
                      </button>
                      {pendingVoice ? (
                        <button type="button" className="btn btn-quiet btn-small" onClick={() => void attachRecordedVoice(pendingVoice)}>
                          Retry upload
                        </button>
                      ) : null}
                    </div>
                  </div>
                )}
                {voiceError ? (
                  <p className="field-error" role="alert">
                    {voiceError}
                  </p>
                ) : null}
              </div>

              <div className="quick-extras-box">
                <label className="check">
                  <input
                    id="quick-scratch-enabled"
                    name="scratchEnabled"
                    type="checkbox"
                    checked={scratchEnabled}
                    onChange={(e) => setScratchEnabled(e.target.checked)}
                  />
                  <span>
                    <strong>Scratch-to-reveal foil surprise</strong>
                    <span className="field-hint" style={{ display: 'block' }}>
                      Coats the opening page in shimmering foil that the recipient rubs away to reveal your wish.
                    </span>
                  </span>
                </label>

                {scratchEnabled ? (
                  <div className="quick-scratch-options">
                    <div className="field">
                      <span className="field-label">Foil colour</span>
                      <div className="chip-row" role="group" aria-label="Scratch foil colour">
                        {SCRATCH_FOILS.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            className="chip"
                            aria-pressed={scratchFoil === f.id}
                            onClick={() => setScratchFoil(f.id)}
                          >
                            <span className="quick-chip-swatch" style={{ background: f.swatch }} aria-hidden="true" />
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="field">
                      <label htmlFor="quick-scratch-label">Scratch prompt</label>
                      <input
                        id="quick-scratch-label"
                        name="scratchLabel"
                        className="input"
                        maxLength={80}
                        value={scratchLabel}
                        placeholder={DEFAULT_SCRATCH_LABEL}
                        onChange={(e) => setScratchLabel(e.target.value)}
                      />
                    </div>
                  </div>
                ) : null}

                <label className="check">
                  <input
                    id="quick-allow-signing"
                    name="allowSigning"
                    type="checkbox"
                    checked={allowSigning}
                    onChange={(e) => setAllowSigning(e.target.checked)}
                  />
                  <span>
                    <strong>Allow friends to sign this card (Pass the Card)</strong>
                    <span className="field-hint" style={{ display: 'block' }}>
                      Generates a separate friend signing link so others can add warm notes to the final spread.
                    </span>
                  </span>
                </label>
              </div>

              <details className="share-more">
                <summary>Optional: countdown lock or secret question</summary>
                <div className="share-more-body">
                  <div className="field">
                    <label htmlFor="quick-unlock">Do not open until (countdown envelope)</label>
                    <input id="quick-unlock" name="unlockAt" className="input" type="datetime-local" min={toLocalInput(Date.now() + 120_000)} value={unlockDate} onChange={(e) => setUnlockDate(e.target.value)} />
                  </div>
                  <div className="quick-row-2">
                    <div className="field">
                      <label htmlFor="quick-pass-hint">Secret question</label>
                      <input id="quick-pass-hint" name="passcodeHint" className="input" maxLength={120} value={passcodeHint} placeholder="Where did we meet?" onChange={(e) => setPasscodeHint(e.target.value)} />
                    </div>
                    <div className="field">
                      <label htmlFor="quick-pass">Secret answer</label>
                      <input id="quick-pass" name="passcode" className="input" maxLength={80} value={passcode} placeholder="Not case-sensitive" onChange={(e) => setPasscode(e.target.value)} />
                    </div>
                  </div>
                </div>
              </details>
            </section>

            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}

            <div className="quick-submit">
              <button type="button" className="btn btn-primary btn-large" disabled={busy !== null || uploading || !doc || voiceState === 'recording' || voiceState === 'uploading'} onClick={() => void createAndShare()}>
                <Icon name="share" size={18} /> {busy === 'share' ? 'Creating and publishing...' : 'Create & get share link'}
              </button>
              <button type="button" className="btn btn-secondary btn-large" disabled={busy !== null || uploading || !doc || voiceState === 'recording' || voiceState === 'uploading'} onClick={() => void openInStudio()}>
                <Icon name="edit" size={18} /> {busy === 'studio' ? 'Opening studio...' : 'Customize in studio'}
              </button>
            </div>
          </div>

          <aside className="quick-preview" ref={previewRef} aria-label="Live preview of your wish">
            <div className="quick-preview-card">
              <div className="quick-preview-head">
                <strong>Live design preview</strong>
                {doc && isLetterMode ? (
                  <div className="segmented quick-view-toggle" role="group" aria-label="Preview view">
                    <button
                      type="button"
                      aria-pressed={effectivePreviewView === 'envelope'}
                      onClick={() => setPreviewView('envelope')}
                    >
                      Envelope
                    </button>
                    <button
                      type="button"
                      aria-pressed={effectivePreviewView === 'page'}
                      onClick={() => setPreviewView('page')}
                    >
                      Inside letter
                    </button>
                  </div>
                ) : doc ? (
                  <span className="small muted">
                    Page {previewPage + 1} of {doc.pages.length}
                  </span>
                ) : (
                  <span className="small muted">Loading...</span>
                )}
              </div>

              <div className="quick-preview-frame" style={{ aspectRatio: doc ? `${doc.width} / ${doc.height}` : '4 / 5' }}>
                {!doc ? (
                  <div className="quick-preview-loading" role="status">
                    <span className="spinner" aria-hidden="true" />
                    <span>Loading template preview...</span>
                  </div>
                ) : effectivePreviewView === 'envelope' ? (
                  drawings[doc.letter.envelope]?.layers ? (
                    <EnvelopeSvg
                      doc={doc}
                      assets={drawings}
                      media={mediaMap}
                      state={{ flap: 0, rise: 0, fill: 0 }}
                      camera={envCamera}
                      prefix="qmenv"
                      label={`Sealed envelope${recipient ? ` for ${recipient}` : ''}`}
                    />
                  ) : doc.letter.envelope in locked ? (
                    <div className="quick-preview-loading" role="status">
                      <span>This envelope style is part of a locked pack.</span>
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => setEnvelope('env.blush')}>
                        Use Blush envelope
                      </button>
                    </div>
                  ) : (
                    <div className="quick-preview-loading" role="status">
                      <span className="spinner" aria-hidden="true" />
                      <span>Drawing envelope...</span>
                    </div>
                  )
                ) : (
                  <>
                    <PageSvg doc={doc} assets={drawings} media={mediaMap} page={previewPage} t={REST} includeFx={reduced} prefix="qm" label={`Preview of ${doc.title}, page ${previewPage + 1}`} />
                    {!reduced && doc.pages[previewPage] ? (
                      <FxCanvas page={doc.pages[previewPage]!} docWidth={doc.width} docHeight={doc.height} startOffsetMs={0} runKey={previewPage * 10 + (fxPreset === 'none' ? 0 : 1)} />
                    ) : null}
                  </>
                )}
              </div>

              <div className="quick-preview-controls">
                {doc && effectivePreviewView === 'page' && doc.pages.length > 1 ? (
                  <div className="player-nav" role="group" aria-label="Preview pages">
                    <button type="button" className="icon-button" aria-label="Previous page" disabled={previewPage === 0} onClick={() => setPreviewPage((p) => Math.max(0, p - 1))}>
                      <Icon name="left" />
                    </button>
                    <span className="player-count">
                      {previewPage + 1} / {doc.pages.length}
                    </span>
                    <button type="button" className="icon-button" aria-label="Next page" disabled={previewPage >= doc.pages.length - 1} onClick={() => setPreviewPage((p) => Math.min(doc.pages.length - 1, p + 1))}>
                      <Icon name="right" />
                    </button>
                  </div>
                ) : null}
                <button type="button" className="btn btn-quiet btn-small" disabled={!doc} onClick={() => setPlayOpen(true)}>
                  <Icon name="play" size={16} /> Play animated preview
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {!result ? (
        <div className="quick-mobile-bar" role="region" aria-label="Quick preview shortcuts">
          <button type="button" className="btn btn-primary btn-small" onClick={scrollToPreview}>
            <Icon name="eye" size={16} /> Preview wish
          </button>
          <button type="button" className="btn btn-secondary btn-small" disabled={!doc} onClick={() => setPlayOpen(true)}>
            <Icon name="play" size={16} /> Play
          </button>
        </div>
      ) : null}

      {playOpen && doc ? (
        <Modal open onClose={() => setPlayOpen(false)} title="Animated preview" size="lg">
          <div style={{ height: 'min(72vh, 640px)' }}>
            <Player doc={doc} assets={drawings} media={mediaMap} prefix="qmplay" voiceUrl={voicePreviewUrl} />
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
