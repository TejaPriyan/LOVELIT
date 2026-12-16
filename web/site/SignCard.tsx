// Zero-login group signing page at /sign/<token>. Friends follow the signing link, see who the
// wish is for, browse notes already left by others, choose a cute vector sticker, and add their
// own warm note directly onto the wish's final "Signed by everyone" spread.

import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { api, isApiError, messageOf } from '../lib/api.ts';
import { relativeTime } from '../lib/format.ts';
import { Icon, type IconName } from '../lib/icons.tsx';
import { Link } from '../lib/router.tsx';
import { playChime, playTapSparkle } from '../lib/sound.ts';
import { toast } from '../lib/toast.tsx';
import type { SignCardPayload, SignatureItem, SignatureSticker } from '../lib/types.ts';
import { useDocumentTitle } from '../lib/use.ts';

type State =
  | { status: 'loading' }
  | { status: 'ready'; payload: SignCardPayload }
  | { status: 'gone'; message: string }
  | { status: 'missing'; message: string }
  | { status: 'failed'; message: string };

const STICKERS: { id: SignatureSticker; label: string; icon: IconName }[] = [
  { id: 'heart', label: 'Heart', icon: 'heart' },
  { id: 'flower', label: 'Blossom', icon: 'sprig' },
  { id: 'star', label: 'Star', icon: 'star' },
  { id: 'party', label: 'Gift', icon: 'gift' },
  { id: 'sparkle', label: 'Sparkle', icon: 'sparkle' },
];

const STICKER_ICON: Record<SignatureSticker, IconName> = {
  heart: 'heart',
  flower: 'sprig',
  star: 'star',
  party: 'gift',
  sparkle: 'sparkle',
};

const OCCASION_LABELS: Record<string, string> = {
  birthday: 'Birthday wish',
  friendship: 'Friendship wish',
  anniversary: 'Anniversary wish',
  'love-letter': 'Love letter',
  'family-appreciation': 'Family wish',
  'mothers-day': "Mother's Day wish",
  'fathers-day': "Father's Day wish",
  graduation: 'Graduation wish',
  congratulations: 'Congratulations card',
  'thank-you': 'Thank-you card',
  apology: 'Heartfelt note',
  'get-well-soon': 'Get well soon card',
  farewell: 'Farewell card',
  'long-distance-friendship': 'Across-the-miles wish',
  'just-because': 'Group wish',
};

const NOTE_TILTS = [-1.6, 1.4, -0.9, 1.8, -1.2, 0.8];

function SignFrame({ children }: { children: ReactNode }) {
  return (
    <div className="sign-page">
      <header className="viewer-top">
        <Link to="/" className="viewer-brand">
          LOVELIT
        </Link>
        <Link to="/quick" className="btn btn-quiet btn-small viewer-make">
          Make your own
        </Link>
      </header>
      <main id="main" className="sign-main" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}

export default function SignCard({ token }: { token: string }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [signatures, setSignatures] = useState<SignatureItem[]>([]);
  const [signerName, setSignerName] = useState('');
  const [sticker, setSticker] = useState<SignatureSticker>('heart');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState<SignatureItem | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    setJustAdded(null);
    setError(null);
    api.get<SignCardPayload>(`/api/sign/${encodeURIComponent(token)}`, { signal: controller.signal, noSession: true }).then(
      (payload) => {
        setSignatures(payload.signatures ?? []);
        setState({ status: 'ready', payload });
      },
      (e: unknown) => {
        if (controller.signal.aborted) return;
        if (isApiError(e) && e.status === 410) setState({ status: 'gone', message: e.message });
        else if (isApiError(e) && e.status === 404) setState({ status: 'missing', message: e.message });
        else setState({ status: 'failed', message: messageOf(e) });
      },
    );
    return () => controller.abort();
  }, [token, attempt]);

  const recipient = state.status === 'ready' ? state.payload.recipient.trim() : '';
  const sender = state.status === 'ready' ? state.payload.sender.trim() : '';
  const heading =
    state.status === 'ready'
      ? recipient
        ? `Sign the wish for ${recipient}`
        : state.payload.title.trim()
          ? `Sign "${state.payload.title.trim()}"`
          : 'Sign this wish'
      : 'Sign this wish';

  useDocumentTitle(state.status === 'ready' ? heading : 'Sign a wish');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = signerName.trim();
    const cleanMsg = message.trim();
    if (!cleanName || !cleanMsg || busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api.post<SignatureItem>(`/api/sign/${encodeURIComponent(token)}`, {
        signerName: cleanName,
        sticker,
        message: cleanMsg,
      });
      setSignatures((prev) => [...prev, created]);
      setJustAdded(created);
      setSignerName('');
      setMessage('');
      playChime([523.25, 659.25, 783.99, 1046.5]);
      toast.success('Your note was added to the card.');
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  if (state.status === 'loading') {
    return (
      <SignFrame>
        <div className="viewer-state" role="status">
          <span className="spinner" aria-hidden="true" />
          <span className="sr-only">Loading signing page</span>
        </div>
      </SignFrame>
    );
  }

  if (state.status === 'gone') {
    return (
      <SignFrame>
        <div className="viewer-state">
          <h1>Signing is closed for this wish</h1>
          <p>{state.message}</p>
          <p>Ask the person who sent you this link if they are still collecting signatures.</p>
        </div>
      </SignFrame>
    );
  }

  if (state.status === 'missing') {
    return (
      <SignFrame>
        <div className="viewer-state">
          <h1>We could not find this signing link</h1>
          <p>{state.message} Double-check the address or ask your friend to send it again.</p>
        </div>
      </SignFrame>
    );
  }

  if (state.status === 'failed') {
    return (
      <SignFrame>
        <div className="viewer-state" role="alert">
          <h1>This signing page could not be opened</h1>
          <p>{state.message}</p>
          <div className="viewer-actions">
            <button type="button" className="btn btn-primary" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          </div>
        </div>
      </SignFrame>
    );
  }

  const eyebrow = OCCASION_LABELS[state.payload.occasion] ?? 'Group wish';
  const canSubmit = signerName.trim().length > 0 && message.trim().length > 0 && !busy;

  return (
    <SignFrame>
      <div className="sign-container">
        <header className="sign-hero">
          <span className="sign-seal" aria-hidden="true">
            <Icon name="edit" size={24} />
          </span>
          <p className="gate-eyebrow">{eyebrow}</p>
          <h1>{heading}</h1>
          <p className="sign-subtitle">
            {sender
              ? `${sender} started a group wish${recipient ? ` for ${recipient}` : ''}. Add your name, pick a sticker, and write a warm note to appear inside the card.`
              : `Add your name, pick a sticker, and write a warm note to appear inside the card${recipient ? ` for ${recipient}` : ''}.`}
          </p>
        </header>

        <div className="sign-grid">
          <section className="sign-card-panel" aria-labelledby="sign-form-heading">
            {justAdded ? (
              <div className="sign-confirmed" role="status">
                <span className={`sign-confirmed-badge sticker-${justAdded.sticker}`} aria-hidden="true">
                  <Icon name={STICKER_ICON[justAdded.sticker] ?? 'heart'} size={24} />
                </span>
                <h2 id="sign-form-heading">You signed the card!</h2>
                <p>
                  Thank you, <strong>{justAdded.signerName}</strong>. Your note is now part of the keepsake{recipient ? ` for ${recipient}` : ''}.
                </p>
                <div className="sign-confirmed-preview">
                  <p>{justAdded.message}</p>
                  <span>- {justAdded.signerName}</span>
                </div>
                <div className="sign-confirmed-actions">
                  <button type="button" className="btn btn-secondary btn-small" onClick={() => setJustAdded(null)}>
                    <Icon name="plus" size={16} /> Add another note
                  </button>
                  <Link to="/quick" className="btn btn-quiet btn-small">
                    Make your own wish
                  </Link>
                </div>
              </div>
            ) : (
              <form className="sign-form" onSubmit={(e) => void submit(e)}>
                <h2 id="sign-form-heading">Leave your note</h2>

                <div className="field">
                  <span className="field-label">Pick a sticker badge</span>
                  <div className="sticker-picker" role="group" aria-label="Sticker badge">
                    {STICKERS.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        className={`sticker-option sticker-${s.id}`}
                        aria-pressed={sticker === s.id}
                        onClick={() => {
                          setSticker(s.id);
                          playTapSparkle();
                        }}
                      >
                        <Icon name={s.icon} size={18} />
                        <span>{s.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="sign-name">Your name</label>
                  <input
                    id="sign-name"
                    name="signerName"
                    className="input"
                    type="text"
                    required
                    maxLength={60}
                    value={signerName}
                    placeholder="How they know you"
                    onChange={(e) => setSignerName(e.target.value)}
                  />
                </div>

                <div className="field">
                  <div className="sign-field-head">
                    <label htmlFor="sign-message">Your message</label>
                    <span className="sign-char-count" aria-hidden="true">
                      {message.length} / 400
                    </span>
                  </div>
                  <textarea
                    id="sign-message"
                    name="message"
                    className="textarea"
                    rows={4}
                    required
                    maxLength={400}
                    value={message}
                    placeholder={recipient ? `Write something warm for ${recipient}...` : 'Write a warm message...'}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </div>

                {error ? (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                ) : null}

                <button type="submit" className="btn btn-primary btn-large btn-block" disabled={!canSubmit}>
                  <Icon name="heart" size={18} /> {busy ? 'Adding your note...' : 'Sign the card'}
                </button>
              </form>
            )}
          </section>

          <section className="sign-wall-panel" aria-labelledby="sign-wall-heading">
            <div className="sign-wall-head">
              <h2 id="sign-wall-heading">Notes so far</h2>
              <span className="badge badge-quiet">
                {signatures.length} {signatures.length === 1 ? 'note' : 'notes'}
              </span>
            </div>

            {signatures.length === 0 ? (
              <div className="sign-empty">
                <span className="sign-empty-icon" aria-hidden="true">
                  <Icon name="sparkle" size={24} />
                </span>
                <p>No notes yet. Be the first friend to sign this keepsake!</p>
              </div>
            ) : (
              <div className="sign-notes-list">
                {signatures.map((sig, i) => {
                  const tilt = NOTE_TILTS[i % NOTE_TILTS.length] ?? 0;
                  const isNew = justAdded?.id === sig.id;
                  return (
                    <article
                      key={sig.id}
                      className={`wish-note wish-note-tone-${i % 5}${isNew ? ' is-fresh-note' : ''}`}
                      style={{ '--note-tilt': `${tilt}deg` } as CSSProperties}
                    >
                      <span className={`wish-note-sticker sticker-${sig.sticker}`} aria-hidden="true">
                        <Icon name={STICKER_ICON[sig.sticker] ?? 'heart'} size={15} strokeWidth={1.8} />
                      </span>
                      <p className="wish-note-msg">{sig.message}</p>
                      <footer className="wish-note-meta">
                        <span className="wish-note-author">- {sig.signerName}</span>
                        <span className="wish-note-time">{isNew ? 'Just added' : relativeTime(sig.createdAt)}</span>
                      </footer>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </SignFrame>
  );
}
