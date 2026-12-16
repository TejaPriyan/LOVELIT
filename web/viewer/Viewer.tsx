// The public page of a wish, at /w/<id>. The person who receives the link sees only this: the wish, played the
// way its maker designed it. They need no account and nothing is stored for them until they interact (unlocking
// a passcode-protected wish or sending a thank-you note). A link that is off, expired or wrong says so plainly,
// and never shows what was behind it.

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import type { RenderContext } from '../../shared/render.ts';
import type { EmbeddedAsset, ProjectDoc } from '../../shared/types.ts';
import { api, isApiError, messageOf } from '../lib/api.ts';
import { Modal } from '../lib/dialog.tsx';
import { ExportError, canvasToBlob, downloadBlob, fileSlug, matteOf, renderToCanvas } from '../lib/export.ts';
import { Icon, type IconName } from '../lib/icons.tsx';
import { buildJpegPdf, type PdfJpegPage } from '../lib/pdf.ts';
import { Link } from '../lib/router.tsx';
import { playChime, playTapSparkle } from '../lib/sound.ts';
import { toast } from '../lib/toast.tsx';
import type { LockedCountdownPayload, LockedPasscodePayload, PublicWishResponse, PublishedWishPayload, ReactionKind } from '../lib/types.ts';
import { useDocumentTitle } from '../lib/use.ts';
import { Player } from './Player.tsx';

type State =
  | { status: 'loading' }
  | { status: 'ready'; payload: PublishedWishPayload }
  | { status: 'countdown'; payload: LockedCountdownPayload; clockOffsetMs: number }
  | { status: 'passcode'; payload: LockedPasscodePayload }
  | { status: 'gone'; reason: string; message: string }
  | { status: 'missing'; message: string }
  | { status: 'failed'; message: string };

const GONE_TITLE: Record<string, string> = {
  unpublished: 'This wish is not shared right now',
  revoked: 'This link has been turned off',
  expired: 'This wish has expired',
};

const REACTIONS: { id: ReactionKind; label: string; icon: IconName; toastText: string }[] = [
  { id: 'heart', label: 'Touched my heart', icon: 'heart', toastText: 'Your heartfelt thank-you was sent to the maker.' },
  { id: 'smile', label: 'Made me smile', icon: 'sparkle', toastText: 'Your joyful thank-you note was sent to the maker.' },
  { id: 'tears', label: 'Teared up', icon: 'drop', toastText: 'Your warm thank-you note was sent to the maker.' },
  { id: 'keepsake', label: 'Kept forever', icon: 'gift', toastText: 'Sent! They will love knowing you are keeping this forever.' },
];

function Frame({ children, showMake = true }: { children: ReactNode; showMake?: boolean }) {
  return (
    <div className="viewer">
      <header className="viewer-top">
        <Link to="/" className="viewer-brand">
          LOVELIT
        </Link>
        {showMake ? (
          <Link to="/quick" className="btn btn-quiet btn-small viewer-make">
            Make your own
          </Link>
        ) : null}
      </header>
      <main id="main" className="viewer-body" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}

function CountdownGate({ payload, clockOffsetMs, onReady }: { payload: LockedCountdownPayload; clockOffsetMs: number; onReady: () => void }) {
  const [now, setNow] = useState(() => Date.now() + clockOffsetMs);
  const remaining = Math.max(0, payload.unlockAt - now);

  useEffect(() => {
    if (remaining <= 0) {
      onReady();
      return;
    }
    const id = window.setInterval(() => {
      const next = Date.now() + clockOffsetMs;
      setNow(next);
      if (payload.unlockAt - next <= 0) {
        window.clearInterval(id);
        onReady();
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [payload.unlockAt, clockOffsetMs, onReady, remaining]);

  const totalSec = Math.ceil(remaining / 1000);
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const openLabel = new Date(payload.unlockAt).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' });

  return (
    <div className="viewer-gate">
      <div className="gate-card">
        <span className="gate-seal" aria-hidden="true">
          <Icon name="clock" size={28} />
        </span>
        <p className="gate-eyebrow">Sealed until its moment</p>
        <h1>{payload.title || 'A wish is waiting for you'}</h1>
        {payload.description ? <p className="gate-desc">{payload.description}</p> : null}
        <div className="countdown-grid" role="timer" aria-live="off">
          <div className="countdown-unit">
            <strong>{String(days).padStart(2, '0')}</strong>
            <span>{days === 1 ? 'Day' : 'Days'}</span>
          </div>
          <div className="countdown-unit">
            <strong>{String(hours).padStart(2, '0')}</strong>
            <span>{hours === 1 ? 'Hour' : 'Hours'}</span>
          </div>
          <div className="countdown-unit">
            <strong>{String(mins).padStart(2, '0')}</strong>
            <span>{mins === 1 ? 'Min' : 'Mins'}</span>
          </div>
          <div className="countdown-unit">
            <strong>{String(secs).padStart(2, '0')}</strong>
            <span>{secs === 1 ? 'Sec' : 'Secs'}</span>
          </div>
        </div>
        <p className="gate-note">Opens automatically on {openLabel}.</p>
      </div>
    </div>
  );
}

function PasscodeGate({ payload, onUnlocked }: { payload: LockedPasscodePayload; onUnlocked: (wish: PublishedWishPayload) => void }) {
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!answer.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const unlocked = await api.post<PublishedWishPayload>(`/api/public/${encodeURIComponent(payload.publicId)}/unlock`, { passcode: answer.trim() });
      playChime([523.25, 659.25, 783.99, 1046.5]);
      onUnlocked(unlocked);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="viewer-gate">
      <form className="gate-card" onSubmit={(e) => void submit(e)}>
        <span className="gate-seal" aria-hidden="true">
          <Icon name="key" size={28} />
        </span>
        <p className="gate-eyebrow">Protected wish</p>
        <h1>{payload.title || 'A wish for you'}</h1>
        {payload.passcodeHint ? <p className="gate-hint">{payload.passcodeHint}</p> : <p className="gate-desc">Enter the secret answer from the person who sent this link.</p>}
        <div className="field gate-field">
          <label htmlFor="wish-passcode">Secret answer</label>
          <input
            id="wish-passcode"
            name="passcode"
            className="input"
            type="text"
            autoComplete="off"
            maxLength={80}
            value={answer}
            placeholder="Type your answer"
            onChange={(e) => setAnswer(e.target.value)}
            autoFocus
          />
        </div>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary btn-large" disabled={busy || !answer.trim()}>
          <Icon name="unlock" size={18} /> {busy ? 'Opening...' : 'Open the wish'}
        </button>
      </form>
    </div>
  );
}

function KeepsakeDialog({
  doc,
  assets,
  media,
  pageIndex,
  onClose,
}: {
  doc: ProjectDoc;
  assets: Record<string, EmbeddedAsset>;
  media: RenderContext['media'];
  pageIndex: number;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState<'png' | 'pdf' | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);

  const safeIndex = Math.max(0, Math.min(doc.pages.length - 1, pageIndex));
  const slug = fileSlug(doc.title || 'lovelit-wish');

  const downloadPng = async () => {
    if (busy) return;
    setBusy('png');
    setError(null);
    setStatus('Preparing your picture...');
    try {
      const size = { w: doc.width, h: doc.height };
      const { canvas } = await renderToCanvas({ doc, assets, media }, { kind: 'page', page: safeIndex }, { size });
      const blob = await canvasToBlob(canvas, 'image/png');
      const name = doc.pages.length > 1 ? `${slug}-page-${safeIndex + 1}.png` : `${slug}.png`;
      downloadBlob(blob, name);
      playChime([523.25, 659.25, 783.99]);
      toast.success('Keepsake PNG downloaded.');
      onClose();
    } catch (err) {
      setError(err instanceof ExportError ? err.message : 'Could not prepare the picture. Try again in a moment.');
    } finally {
      setBusy(null);
      setStatus('');
    }
  };

  const downloadPdf = async () => {
    if (busy) return;
    setBusy('pdf');
    setError(null);
    try {
      const input = { doc, assets, media };
      const size = { w: doc.width, h: doc.height };
      const pdfPages: PdfJpegPage[] = [];
      for (let i = 0; i < doc.pages.length; i++) {
        const pg = doc.pages[i];
        if (!pg) continue;
        setStatus(doc.pages.length > 1 ? `Preparing page ${i + 1} of ${doc.pages.length}...` : 'Preparing printable booklet...');
        const { canvas } = await renderToCanvas(input, { kind: 'page', page: i }, { size, matte: matteOf(pg.bg) });
        const blob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
        pdfPages.push({
          jpeg: new Uint8Array(await blob.arrayBuffer()),
          widthPx: canvas.width,
          heightPx: canvas.height,
        });
      }
      setStatus('Building PDF booklet...');
      const bytes = buildJpegPdf(pdfPages);
      downloadBlob(new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }), `${slug}-keepsake.pdf`);
      playChime([523.25, 659.25, 783.99, 1046.5]);
      toast.success('Printable PDF booklet downloaded.');
      onClose();
    } catch (err) {
      setError(err instanceof ExportError ? err.message : 'Could not build the printable booklet. Try again in a moment.');
    } finally {
      setBusy(null);
      setStatus('');
    }
  };

  return (
    <Modal open onClose={onClose} title="Save keepsake" size="sm" description="Download a crisp copy of this wish to save or print.">
      <div className="keepsake-dialog">
        <button type="button" className="keepsake-option" disabled={busy !== null} onClick={() => void downloadPng()}>
          <span className="keepsake-option-icon" aria-hidden="true">
            <Icon name="image" size={22} />
          </span>
          <span className="keepsake-option-body">
            <strong>Download page as PNG</strong>
            <span>{doc.pages.length > 1 ? `Saves page ${safeIndex + 1} in sharp full resolution.` : 'Sharp full-resolution image to keep or share.'}</span>
          </span>
        </button>

        <button type="button" className="keepsake-option" disabled={busy !== null} onClick={() => void downloadPdf()}>
          <span className="keepsake-option-icon" aria-hidden="true">
            <Icon name="pages" size={22} />
          </span>
          <span className="keepsake-option-body">
            <strong>Download printable PDF booklet</strong>
            <span>{doc.pages.length > 1 ? `All ${doc.pages.length} pages gathered in one print-ready PDF.` : 'Print-ready PDF keepsake of this wish.'}</span>
          </span>
        </button>

        {status ? (
          <p className="keepsake-status" role="status">
            <span className="spinner" aria-hidden="true" /> {status}
          </p>
        ) : null}

        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="keepsake-foot">
          <button type="button" className="btn btn-quiet btn-small" onClick={onClose} disabled={busy !== null}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}

function ReplyDialog({ publicId, onClose, onSent }: { publicId: string; onClose: () => void; onSent: () => void }) {
  const [name, setName] = useState('');
  const [reaction, setReaction] = useState<ReactionKind>('heart');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/public/${encodeURIComponent(publicId)}/replies`, {
        senderName: name.trim() || undefined,
        reaction,
        message: message.trim(),
      });
      const chosen = REACTIONS.find((r) => r.id === reaction);
      playChime([587.33, 739.99, 880, 1174.66]);
      toast.success(chosen?.toastText ?? 'Your note was sent back to the maker.');
      onSent();
      onClose();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Send a thank-you note" size="md" description="Leave a short note or feeling for the person who made this wish.">
      <form className="reply-form" onSubmit={(e) => void submit(e)}>
        <div className="field">
          <span className="field-label">How it felt</span>
          <div className="chip-row" role="group" aria-label="Reaction">
            {REACTIONS.map((r) => (
              <button
                key={r.id}
                type="button"
                className="chip reaction-chip"
                aria-pressed={reaction === r.id}
                onClick={() => {
                  setReaction(r.id);
                  playTapSparkle();
                }}
              >
                <Icon name={r.icon} size={15} className="reaction-chip-icon" /> {r.label}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="reply-name">Your name (optional)</label>
          <input id="reply-name" name="senderName" className="input" maxLength={60} value={name} placeholder="Your name" onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="reply-message">Your note (optional)</label>
          <textarea id="reply-message" name="message" className="textarea" rows={3} maxLength={500} value={message} placeholder="Thank you so much for making this..." onChange={(e) => setMessage(e.target.value)} />
        </div>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="reply-form-actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Icon name="heart" size={16} /> {busy ? 'Sending...' : 'Send note'}
          </button>
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function Viewer({ publicId }: { publicId: string }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [replyOpen, setReplyOpen] = useState(false);
  const [keepsakeOpen, setKeepsakeOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(0);
  const [replied, setReplied] = useState(false);

  useEffect(() => {
    setCurrentPage(0);
  }, [publicId]);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    api.get<PublicWishResponse>(`/api/public/${encodeURIComponent(publicId)}`, { signal: controller.signal, noSession: true }).then(
      (payload) => {
        if (payload.locked === 'countdown') {
          setState({ status: 'countdown', payload, clockOffsetMs: payload.serverNow - Date.now() });
        } else if (payload.locked === 'passcode') {
          setState({ status: 'passcode', payload });
        } else {
          setState({ status: 'ready', payload });
        }
      },
      (e: unknown) => {
        if (controller.signal.aborted) return;
        if (isApiError(e) && e.status === 410) setState({ status: 'gone', reason: typeof e.extra.status === 'string' ? e.extra.status : 'revoked', message: e.message });
        else if (isApiError(e) && e.status === 404) setState({ status: 'missing', message: e.message });
        else setState({ status: 'failed', message: messageOf(e) });
      },
    );
    return () => controller.abort();
  }, [publicId, attempt]);

  const payload = state.status === 'ready' ? state.payload : null;
  const pageTitle =
    state.status === 'ready'
      ? state.payload.wish.title
      : state.status === 'countdown' || state.status === 'passcode'
        ? state.payload.title || 'A wish for you'
        : state.status === 'loading'
          ? ''
          : 'A wish for you';
  useDocumentTitle(pageTitle);

  const media = useMemo(
    () => (payload ? Object.fromEntries(Object.entries(payload.wish.media).map(([id, m]) => [id, { url: `/m/${encodeURIComponent(payload.publicId)}/${encodeURIComponent(id)}`, width: m.w, height: m.h }])) : {}),
    [payload],
  );

  if (state.status === 'ready') {
    const wish = state.payload;
    return (
      <Frame>
        <Player
          key={wish.publicId + wish.version}
          doc={wish.wish.doc}
          assets={wish.wish.assets}
          media={media}
          prefix="wish"
          voiceUrl={wish.voiceUrl ?? null}
          signatures={wish.signatures ?? []}
          onPageChange={setCurrentPage}
          extra={
            <div className="viewer-extra-actions">
              <button type="button" className="btn btn-quiet btn-small" onClick={() => setKeepsakeOpen(true)}>
                <Icon name="download" size={16} /> Save keepsake
              </button>
              <button type="button" className="btn btn-secondary btn-small" onClick={() => setReplyOpen(true)}>
                <Icon name="heart" size={16} /> {replied ? 'Send another note' : 'Send a thank-you note'}
              </button>
            </div>
          }
        />
        {keepsakeOpen ? (
          <KeepsakeDialog
            doc={wish.wish.doc}
            assets={wish.wish.assets}
            media={media}
            pageIndex={currentPage}
            onClose={() => setKeepsakeOpen(false)}
          />
        ) : null}
        {replyOpen ? <ReplyDialog publicId={wish.publicId} onClose={() => setReplyOpen(false)} onSent={() => setReplied(true)} /> : null}
      </Frame>
    );
  }
  if (state.status === 'countdown') {
    return (
      <Frame>
        <CountdownGate payload={state.payload} clockOffsetMs={state.clockOffsetMs} onReady={() => setAttempt((n) => n + 1)} />
      </Frame>
    );
  }
  if (state.status === 'passcode') {
    return (
      <Frame>
        <PasscodeGate payload={state.payload} onUnlocked={(wish) => setState({ status: 'ready', payload: wish })} />
      </Frame>
    );
  }
  if (state.status === 'loading') {
    return (
      <Frame showMake={false}>
        <div className="viewer-state" role="status">
          <span className="spinner" aria-hidden="true" />
          <span className="sr-only">Opening this wish</span>
        </div>
      </Frame>
    );
  }
  if (state.status === 'gone') {
    return (
      <Frame>
        <div className="viewer-state">
          <h1>{GONE_TITLE[state.reason] ?? 'This wish is not available'}</h1>
          <p>{state.message}</p>
          <p>If someone sent you this link, you can ask them to share it again.</p>
        </div>
      </Frame>
    );
  }
  if (state.status === 'missing') {
    return (
      <Frame>
        <div className="viewer-state">
          <h1>We could not find this wish</h1>
          <p>{state.message} If someone sent you the link, ask them to send it again.</p>
        </div>
      </Frame>
    );
  }
  return (
    <Frame showMake={false}>
      <div className="viewer-state" role="alert">
        <h1>This wish could not be opened</h1>
        <p>{state.message}</p>
        <div className="viewer-actions">
          <button type="button" className="btn btn-primary" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      </div>
    </Frame>
  );
}
