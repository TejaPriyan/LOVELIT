// Quick Make: zero-editing auto-designer for people who just want to pick an occasion or template,
// type names and a message, optionally drop in photos, and immediately share a floral-designed gift.

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { SOUNDSCAPES } from '../../shared/audio.ts';
import {
  AUTO_THEMES,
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
import type { ImageFilter, Mode, OccasionId, ProjectDoc, SoundscapeId } from '../../shared/types.ts';
import { api, messageOf } from '../lib/api.ts';
import { drawingsStore, loadDrawings, useCatalog } from '../lib/catalog.ts';
import { Modal } from '../lib/dialog.tsx';
import { loadFontsFor } from '../lib/draw.ts';
import { sharePreview } from '../lib/export.ts';
import { fromLocalInput, toLocalInput } from '../lib/format.ts';
import { Icon } from '../lib/icons.tsx';
import { PageSvg } from '../lib/PageSvg.tsx';
import { extractPaletteFromUrl } from '../lib/palette.ts';
import { Link, navigate, useQuery } from '../lib/router.tsx';
import { sessionStore } from '../lib/session.ts';
import { startSoundscape, type SoundHandle } from '../lib/sound.ts';
import { toast } from '../lib/toast.tsx';
import type { MediaItem, ProjectFull, Publication } from '../lib/types.ts';
import { copyText, useDocumentTitle, useReducedMotion } from '../lib/use.ts';
import { prepareUpload } from '../studio/actions.ts';
import { FxCanvas } from '../viewer/FxCanvas.tsx';
import { Player } from '../viewer/Player.tsx';

interface QuickPhoto extends MediaItem {
  caption: string;
}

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

export default function QuickMake() {
  useDocumentTitle('Quick make a wish');
  const reduced = useReducedMotion();
  const q = useQuery();
  const cat = useCatalog();
  const drawings = drawingsStore.use();
  const initialOccasion = (q.get('occasion') && q.get('occasion')! in OCCASION_BY_ID ? q.get('occasion') : 'birthday') as OccasionId;
  const initialTemplateId = q.get('template') ?? '';

  const [templateId, setTemplateId] = useState(initialTemplateId);
  const [templateDoc, setTemplateDoc] = useState<ProjectDoc | null>(null);
  const [loadingTemplate, setLoadingTemplate] = useState(false);

  const [occasion, setOccasion] = useState<OccasionId>(initialOccasion);
  const [mode, setMode] = useState<Mode>(() => OCCASION_BY_ID[initialOccasion]?.suggestedMode ?? 'letter');
  const [theme, setTheme] = useState<AutoThemeId>(() => OCCASION_DEFAULT_THEME[initialOccasion] ?? 'blush-garden');
  const [recipient, setRecipient] = useState('');
  const [sender, setSender] = useState('');
  const [headline, setHeadline] = useState('');
  const [message, setMessage] = useState(() => MESSAGE_STARTERS[initialOccasion]?.[0]?.text ?? '');
  const [photos, setPhotos] = useState<QuickPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [photoFilter, setPhotoFilter] = useState<ImageFilter>('warm');
  const [matchPalette, setMatchPalette] = useState(false);
  const [autoPalette, setAutoPalette] = useState<AutoPaletteOverride | null>(null);
  const [sound, setSound] = useState<SoundscapeId>('music-box');
  const [fxPreset, setFxPreset] = useState<string>('auto');
  const [animStyle, setAnimStyle] = useState<AutoAnimStyle>('playful');
  const [auditioning, setAuditioning] = useState(false);
  const soundRef = useRef<SoundHandle | null>(null);

  // Optional countdown or secret-question protection when sharing
  const [unlockDate, setUnlockDate] = useState('');
  const [passcodeHint, setPasscodeHint] = useState('');
  const [passcode, setPasscode] = useState('');

  // Preview & result state
  const [previewPage, setPreviewPage] = useState(0);
  const [playOpen, setPlayOpen] = useState(false);
  const [busy, setBusy] = useState<'share' | 'studio' | null>(null);
  const [result, setResult] = useState<{ projectId: string; pub: Publication } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () => () => {
      soundRef.current?.stop();
      soundRef.current = null;
    },
    [],
  );

  // Load chosen template document when personalizing an existing template
  useEffect(() => {
    if (!templateId) {
      setTemplateDoc(null);
      return;
    }
    let alive = true;
    setLoadingTemplate(true);
    api
      .get<{ doc: ProjectDoc }>(`/api/templates/${encodeURIComponent(templateId)}`)
      .then((res) => {
        if (!alive) return;
        setTemplateDoc(res.doc);
        if (res.doc.occasion in OCCASION_BY_ID) setOccasion(res.doc.occasion);
        setMode(res.doc.mode);
      })
      .catch(() => {
        if (alive) {
          setTemplateDoc(null);
          setTemplateId('');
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

  // Build the live auto-designed ProjectDoc whenever inputs change
  const doc = useMemo<ProjectDoc>(() => {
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
    });
  }, [templateDoc, occasion, mode, theme, recipient, sender, headline, message, photos, photoFilter, sound, fxPreset, animStyle, matchPalette, autoPalette]);

  // Keep preview page index in bounds when photo count changes
  useEffect(() => {
    if (previewPage >= doc.pages.length) setPreviewPage(Math.max(0, doc.pages.length - 1));
  }, [doc.pages.length, previewPage]);

  // Load illustrations & fonts used by the live auto-designed doc
  const assetKey = useMemo(() => usedAssetIds(doc).sort().join(','), [doc]);
  useEffect(() => {
    const ids = assetKey ? assetKey.split(',') : [];
    if (ids.length) void loadDrawings(ids).catch(() => {});
    void loadFontsFor(doc, 3000).catch(() => {});
  }, [assetKey, doc]);

  const mediaMap = useMemo(
    () => Object.fromEntries(photos.map((p) => [p.id, { url: p.url, width: p.width, height: p.height }])),
    [photos],
  );

  const chooseOccasion = (next: OccasionId) => {
    setOccasion(next);
    if (!templateId) {
      setTheme(OCCASION_DEFAULT_THEME[next] ?? 'blush-garden');
      setMode(OCCASION_BY_ID[next]?.suggestedMode ?? 'letter');
    }
    const starters = MESSAGE_STARTERS[next];
    if (starters?.[0]) setMessage(starters[0].text);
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

  const saveProject = async (): Promise<ProjectFull> => {
    const created = await api.post<ProjectFull>('/api/projects', {
      title: doc.title,
      occasion: doc.occasion,
      mode: doc.mode,
      format: doc.format === 'custom' ? 'portrait' : doc.format,
    });
    const saved = await api.put<{ rev: number; updatedAt: number }>(`/api/projects/${encodeURIComponent(created.id)}`, { rev: created.rev, doc });
    return { ...created, rev: saved.rev, doc };
  };

  const createAndShare = async () => {
    if (busy) return;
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
      const proj = await saveProject();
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
        ...(preview ? { preview } : {}),
      });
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
    if (busy) return;
    setError(null);
    setBusy('studio');
    try {
      const proj = await saveProject();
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

  const starters = MESSAGE_STARTERS[occasion] ?? MESSAGE_STARTERS['just-because'];
  const occ = OCCASION_BY_ID[occasion] ?? OCCASION_BY_ID['just-because']!;

  return (
    <div className="container page quick-page">
      <header className="page-head">
        <p className="eyebrow">No editing needed</p>
        <h1>Quick make a wish</h1>
        <p className="lede">Type their name, write a few lines, and drop in photos if you like. LOVELIT automatically arranges flowers, borders, frames, animations and music so you can share it in seconds.</p>
      </header>

      {result ? (
        <section className="quick-ready" aria-label="Your wish is ready">
          <div className="quick-ready-main">
            <span className="badge">Ready to share</span>
            <h2>{result.pub.title}</h2>
            <p className="muted">Send this private link or QR code. Only people with the link can open it.</p>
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
            <section className="quick-step">
              <h2>1. Choose the occasion or a template</h2>
              <div className="field">
                <label htmlFor="quick-template">Design source</label>
                <select
                  id="quick-template"
                  name="templateId"
                  className="select"
                  value={templateId}
                  onChange={(e) => setTemplateId(e.target.value)}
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
                  placeholder={occ.opening}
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
              <button type="button" className="btn btn-primary btn-large" disabled={busy !== null || uploading} onClick={() => void createAndShare()}>
                <Icon name="share" size={18} /> {busy === 'share' ? 'Creating and publishing...' : 'Create & get share link'}
              </button>
              <button type="button" className="btn btn-secondary btn-large" disabled={busy !== null || uploading} onClick={() => void openInStudio()}>
                <Icon name="edit" size={18} /> {busy === 'studio' ? 'Opening studio...' : 'Customize in studio'}
              </button>
            </div>
          </div>

          <aside className="quick-preview" aria-label="Live preview of your wish">
            <div className="quick-preview-card">
              <div className="quick-preview-head">
                <strong>Live design preview</strong>
                <span className="small muted">
                  Page {previewPage + 1} of {doc.pages.length}
                </span>
              </div>
              <div className="quick-preview-frame" style={{ aspectRatio: `${doc.width} / ${doc.height}` }}>
                <PageSvg doc={doc} assets={drawings} media={mediaMap} page={previewPage} t={REST} includeFx={reduced} prefix="qm" label={`Preview of ${doc.title}, page ${previewPage + 1}`} />
                {!reduced && doc.pages[previewPage] ? (
                  <FxCanvas page={doc.pages[previewPage]!} docWidth={doc.width} docHeight={doc.height} startOffsetMs={0} runKey={previewPage * 10 + (fxPreset === 'none' ? 0 : 1)} />
                ) : null}
              </div>
              <div className="quick-preview-controls">
                {doc.pages.length > 1 ? (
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
                <button type="button" className="btn btn-quiet btn-small" onClick={() => setPlayOpen(true)}>
                  <Icon name="play" size={16} /> Play animated preview
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {playOpen ? (
        <Modal open onClose={() => setPlayOpen(false)} title="Animated preview" size="lg">
          <div style={{ height: 'min(72vh, 640px)' }}>
            <Player doc={doc} assets={drawings} media={mediaMap} prefix="qmplay" />
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
