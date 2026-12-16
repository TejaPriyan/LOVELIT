// "Share": turn the wish into a link anyone can open, keep it up to date, turn it off again. A wish is private
// until it is published. The link, the QR code and the picture shown when the link is sent in a message all
// come from the real published address; nothing here is shown unless the server has made it.

import { useEffect, useMemo, useState } from 'react';
import { usedAssetIds } from '../../../shared/scene.ts';
import { api, messageOf } from '../../lib/api.ts';
import { drawingsStore, loadDrawings } from '../../lib/catalog.ts';
import { Modal, confirmAction } from '../../lib/dialog.tsx';
import { sharePreview } from '../../lib/export.ts';
import { formatDateTime, fromLocalInput, relativeTime, toLocalInput } from '../../lib/format.ts';
import { Icon } from '../../lib/icons.tsx';
import { canNativeShare, downloadQrKeepsakeCard, nativeShare, whatsappShareUrl } from '../../lib/share.ts';
import { toast } from '../../lib/toast.tsx';
import type { Publication, PublicationReply, ReactionKind } from '../../lib/types.ts';
import { copyText } from '../../lib/use.ts';
import { useStudio } from '../context.tsx';
import { useMediaMap } from '../hooks.ts';

const REACTION_LABEL: Record<ReactionKind, string> = {
  heart: 'Touched my heart',
  smile: 'Made me smile',
  tears: 'Teared up',
  keepsake: 'Kept forever',
};

type ExpiryKind = 'never' | 'day' | 'week' | 'month' | 'quarter' | 'date';

const EXPIRY_OPTIONS: { value: ExpiryKind; label: string; ms: number }[] = [
  { value: 'never', label: 'Never', ms: 0 },
  { value: 'day', label: 'After 1 day', ms: 86_400_000 },
  { value: 'week', label: 'After 1 week', ms: 7 * 86_400_000 },
  { value: 'month', label: 'After 1 month', ms: 30 * 86_400_000 },
  { value: 'quarter', label: 'After 3 months', ms: 90 * 86_400_000 },
  { value: 'date', label: 'On a date I choose', ms: 0 },
];

function ExpiryField({ kind, date, onKind, onDate, error }: { kind: ExpiryKind; date: string; onKind: (k: ExpiryKind) => void; onDate: (v: string) => void; error?: string | null }) {
  const min = toLocalInput(Date.now() + 3_600_000);
  return (
    <div className="field">
      <label htmlFor="share-expiry">The link stops working</label>
      <select id="share-expiry" className="select" value={kind} onChange={(e) => onKind(e.target.value as ExpiryKind)}>
        {EXPIRY_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {kind === 'date' ? (
        <>
          <label className="sr-only" htmlFor="share-expiry-date">
            Date and time the link stops working
          </label>
          <input id="share-expiry-date" className="input" type="datetime-local" min={min} value={date} onChange={(e) => onDate(e.target.value)} />
        </>
      ) : null}
      {error ? <span className="field-error">{error}</span> : <span className="field-hint">After that, the link says the wish has expired. You can extend it later.</span>}
    </div>
  );
}

/** the time the link should stop working, or null for never; a string is a sentence about what to fix */
function expiryFrom(kind: ExpiryKind, date: string): number | null | string {
  if (kind === 'never') return null;
  if (kind === 'date') {
    const ms = fromLocalInput(date);
    if (!date || !Number.isFinite(ms)) return 'Choose the date and time.';
    if (ms < Date.now() + 3_600_000) return 'Choose a time at least an hour from now.';
    return ms;
  }
  return Date.now() + (EXPIRY_OPTIONS.find((o) => o.value === kind)?.ms ?? 0);
}

export default function ShareDialog({ onClose }: { onClose: () => void }) {
  const { editor } = useStudio();
  const media = useMediaMap();
  const doc = useMemo(() => editor.state().doc, [editor]);
  const [pub, setPub] = useState<Publication | null | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<ExpiryKind>('never');
  const [date, setDate] = useState('');
  const [unlockDate, setUnlockDate] = useState('');
  const [passcodeHint, setPasscodeHint] = useState('');
  const [passcode, setPasscode] = useState('');
  const [clearPasscode, setClearPasscode] = useState(false);
  const [replies, setReplies] = useState<PublicationReply[]>([]);
  const [note, setNote] = useState('');
  const [allowSigning, setAllowSigning] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedSign, setCopiedSign] = useState(false);
  const [loadFailed, setLoadFailed] = useState<string | null>(null);

  const syncFromPub = (p: Publication | null) => {
    setPub(p);
    if (p) {
      setNote(p.description);
      setAllowSigning(Boolean(p.allowSigning));
      if (p.expiresAt) {
        setKind('date');
        setDate(toLocalInput(p.expiresAt));
      } else {
        setKind('never');
        setDate('');
      }
      setUnlockDate(p.unlockAt && p.unlockAt > Date.now() ? toLocalInput(p.unlockAt) : '');
      setPasscodeHint(p.passcodeHint ?? '');
      setPasscode('');
      setClearPasscode(false);
    }
  };

  useEffect(() => {
    let alive = true;
    api.get<{ publication: Publication | null }>(`/api/projects/${encodeURIComponent(editor.id)}/publication`).then(
      (r) => {
        if (!alive) return;
        syncFromPub(r.publication);
        if (r.publication && r.publication.replyCount > 0) {
          void api
            .get<{ replies: PublicationReply[] }>(`/api/publications/${encodeURIComponent(r.publication.id)}/replies`)
            .then((res) => alive && setReplies(res.replies))
            .catch(() => {});
        }
      },
      (e: unknown) => alive && setLoadFailed(messageOf(e)),
    );
    return () => {
      alive = false;
    };
  }, [editor]);

  const parsedUnlock = (): number | null | string => {
    if (!unlockDate.trim()) return null;
    const ms = fromLocalInput(unlockDate);
    if (!Number.isFinite(ms)) return 'Choose a valid unlock date and time.';
    if (ms <= Date.now() + 60_000) return 'Choose an unlock time at least a minute from now, or leave it blank to open right away.';
    return ms;
  };

  const publish = async (opts: { newLink?: boolean } = {}) => {
    const expiresAt = expiryFrom(kind, date);
    if (typeof expiresAt === 'string') {
      setError(expiresAt);
      return;
    }
    const unlockAt = parsedUnlock();
    if (typeof unlockAt === 'string') {
      setError(unlockAt);
      return;
    }
    setBusy('publish');
    setError(null);
    try {
      // what is published is the saved copy, so make sure it is the latest one
      if (!(await editor.flush())) throw new Error('Your latest changes are not saved yet. Check your connection and try again.');
      await loadDrawings([...usedAssetIds(doc)]).catch(() => {});
      let preview: string | undefined;
      try {
        preview = await sharePreview({ doc: editor.state().doc, assets: drawingsStore.get(), media });
      } catch {
        // the wish is still published; its link just has no picture in a message
        preview = undefined;
      }
      const wasActive = pub?.status === 'active';
      const next = await api.post<Publication>(`/api/projects/${encodeURIComponent(editor.id)}/publish`, {
        expiresAt,
        unlockAt,
        passcodeHint: passcodeHint.trim(),
        ...(clearPasscode ? { passcode: null } : passcode.trim() ? { passcode: passcode.trim() } : {}),
        description: note.trim(),
        allowSigning,
        ...(preview ? { preview } : {}),
        ...(opts.newLink ? { newLink: true } : {}),
      });
      syncFromPub(next);
      toast.success(wasActive && !opts.newLink ? 'Published. The link now shows your latest changes.' : 'Published.');
    } catch (e) {
      setError(e instanceof Error && !('status' in e) ? e.message : messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  const unpublish = async () => {
    if (!pub) return;
    setBusy('unpublish');
    setError(null);
    try {
      setPub(await api.post<Publication>(`/api/publications/${encodeURIComponent(pub.id)}/unpublish`));
      toast.success('Unpublished. The link is off until you publish again.');
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  const revoke = async () => {
    if (!pub) return;
    const ok = await confirmAction({
      title: 'Turn this link off for good?',
      message: 'Anyone who opens it will be told it has been turned off. This cannot be undone, but you can publish again to make a new link.',
      confirmLabel: 'Turn it off',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy('revoke');
    setError(null);
    try {
      await api.post(`/api/publications/${encodeURIComponent(pub.id)}/revoke`, {});
      setPub(null);
      toast.success('The link is turned off.');
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  const newLink = async () => {
    const ok = await confirmAction({
      title: 'Make a new link?',
      message: 'The current link stops working for good, and a new one is made. Use this if the link went to someone it should not have.',
      confirmLabel: 'Make a new link',
    });
    if (ok) await publish({ newLink: true });
  };

  const saveExpiry = async () => {
    if (!pub) return;
    const expiresAt = expiryFrom(kind, date);
    if (typeof expiresAt === 'string') {
      setError(expiresAt);
      return;
    }
    setBusy('expiry');
    setError(null);
    try {
      setPub(await api.patch<Publication>(`/api/publications/${encodeURIComponent(pub.id)}`, { expiresAt }));
      toast.success('Saved.');
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  const saveProtection = async () => {
    if (!pub) return;
    const unlockAt = parsedUnlock();
    if (typeof unlockAt === 'string') {
      setError(unlockAt);
      return;
    }
    setBusy('protection');
    setError(null);
    try {
      const next = await api.patch<Publication>(`/api/publications/${encodeURIComponent(pub.id)}`, {
        unlockAt,
        passcodeHint: passcodeHint.trim(),
        ...(clearPasscode ? { passcode: null } : passcode.trim() ? { passcode: passcode.trim() } : {}),
      });
      syncFromPub(next);
      toast.success('Protection settings saved.');
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  const savePublicNote = async () => {
    if (!pub) return;
    setBusy('note');
    setError(null);
    try {
      setPub(await api.patch<Publication>(`/api/publications/${encodeURIComponent(pub.id)}`, { description: note.trim() }));
      toast.success('Saved.');
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  const copy = async () => {
    if (!pub) return;
    const ok = await copyText(pub.url);
    if (ok) {
      setCopied(true);
      toast.success('Link copied.');
      window.setTimeout(() => setCopied(false), 2500);
    } else {
      toast.error('Your browser did not allow copying. Select the link and copy it yourself.');
    }
  };

  const copySignLink = async () => {
    if (!pub?.signUrl) return;
    const ok = await copyText(pub.signUrl);
    if (ok) {
      setCopiedSign(true);
      toast.success('Friend signing link copied.');
      window.setTimeout(() => setCopiedSign(false), 2500);
    } else {
      toast.error('Your browser did not allow copying. Select the link and copy it yourself.');
    }
  };

  const toggleSigning = async (nextVal: boolean) => {
    setAllowSigning(nextVal);
    if (!pub || pub.status !== 'active') return;
    setBusy('signing');
    setError(null);
    try {
      const updated = await api.patch<Publication>(`/api/publications/${encodeURIComponent(pub.id)}`, { allowSigning: nextVal });
      syncFromPub(updated);
      toast.success(nextVal ? 'Friend signing link enabled.' : 'Friend signing link turned off.');
    } catch (e) {
      setAllowSigning(Boolean(pub.allowSigning));
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadQrCard = async () => {
    if (!pub || busy) return;
    const latestDoc = editor.state().doc;
    setBusy('qr');
    try {
      await downloadQrKeepsakeCard({
        qrSvgUrl: `${pub.qrSvgUrl}?v=${pub.version}`,
        title: pub.title,
        recipient: latestDoc.recipient,
        sender: latestDoc.sender,
        url: pub.url,
      });
      toast.success('QR keepsake card downloaded.');
    } catch (e) {
      toast.error(messageOf(e, 'Could not build the QR keepsake card.'));
    } finally {
      setBusy(null);
    }
  };

  const canShare = canNativeShare();
  const live = pub?.status === 'active';
  const latestDoc = editor.state().doc;
  const shareText = pub?.description?.trim() || (latestDoc.recipient ? `I made a wish for ${latestDoc.recipient}:` : 'I made something for you:');
  const signingShareText = latestDoc.recipient
    ? `Sign this group wish card for ${latestDoc.recipient}:`
    : 'Sign this group wish card before we send it:';

  return (
    <Modal open onClose={onClose} title="Share" size="lg" description="Anyone with the link can open your wish. They cannot change it, and they never see your other work.">
      {loadFailed ? (
        <p className="form-error" role="alert">
          {loadFailed}
        </p>
      ) : pub === undefined ? (
        <div className="state" role="status">
          <span className="spinner" aria-hidden="true" />
          <span className="sr-only">Loading</span>
        </div>
      ) : (
        <div className="share">
          {pub && pub.status !== 'revoked' ? <StatusLine pub={pub} /> : <p className="share-private">This wish is private. Only you can see it, and any photos you added stay private too, until you publish.</p>}

          {live && pub ? (
            <div className="share-live">
              <div className="share-main">
                <div className="field">
                  <label htmlFor="share-link">Link to your wish</label>
                  <div className="share-link-row">
                    <input id="share-link" className="input" readOnly value={pub.url} onFocus={(e) => e.currentTarget.select()} />
                    <button type="button" className="btn btn-primary" onClick={() => void copy()}>
                      <Icon name={copied ? 'check' : 'link'} size={18} /> {copied ? 'Copied' : 'Copy link'}
                    </button>
                  </div>
                </div>
                <div className="share-buttons">
                  <a
                    className="btn btn-primary btn-small"
                    href={whatsappShareUrl(pub.url, shareText)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Icon name="message" size={16} /> WhatsApp
                  </a>
                  {canShare ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      onClick={() => void nativeShare({ title: pub.title, text: shareText, url: pub.url })}
                    >
                      <Icon name="share" size={16} /> Share
                    </button>
                  ) : null}
                  <button type="button" className="btn btn-secondary btn-small" disabled={busy !== null} onClick={() => void handleDownloadQrCard()}>
                    <Icon name="qr" size={16} /> {busy === 'qr' ? 'Making card...' : 'Download QR card'}
                  </button>
                  <a className="btn btn-secondary btn-small" href={pub.url} target="_blank" rel="noopener">
                    <Icon name="eye" size={16} /> Open it as they will
                  </a>
                </div>
                <p className="field-hint">
                  Opened {pub.views === 0 ? 'no times yet' : pub.views === 1 ? 'once' : `${pub.views} times`}. Repeat visits from the same place within an hour are counted once.
                </p>
              </div>
              <figure className="share-qr">
                <img src={`${pub.qrSvgUrl}?v=${pub.version}`} alt="QR code that opens your wish" width={168} height={168} />
                <figcaption>
                  <span>QR code for this link</span>
                  <span className="share-qr-links">
                    <a href={`${pub.qrPngUrl}?download=1`} download>
                      Download PNG
                    </a>
                    <a href={`${pub.qrSvgUrl}?download=1`} download>
                      Download SVG
                    </a>
                  </span>
                </figcaption>
              </figure>
            </div>
          ) : null}

          {pub?.status === 'expired' ? <p className="form-note">This link has expired. Choose a new time below and publish again to turn it back on.</p> : null}
          {pub?.status === 'unpublished' ? <p className="form-note">This link is off. Publishing again turns the same link back on.</p> : null}

          <div className="share-form">
            {!live ? <ExpiryField kind={kind} date={date} onKind={setKind} onDate={setDate} error={null} /> : null}
            <div className="field">
              <label htmlFor="share-note">Sentence shown when the link is sent in a message (optional)</label>
              <input id="share-note" name="shareNote" className="input" maxLength={160} value={note} placeholder="Something I made just for you" onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="share-signing-box">
              <label className="check">
                <input
                  id="share-allow-signing"
                  name="allowSigning"
                  type="checkbox"
                  checked={allowSigning}
                  disabled={busy !== null}
                  onChange={(e) => void toggleSigning(e.target.checked)}
                />
                <span>
                  <strong>Allow friends to sign this card (Pass the Card)</strong>
                  <span className="field-hint" style={{ display: 'block' }}>
                    Creates a separate signing link so friends can leave notes on the final spread.
                  </span>
                </span>
              </label>
              {live && pub && pub.allowSigning && pub.signUrl ? (
                <div className="share-signing-link">
                  <div className="share-signing-head">
                    <label htmlFor="share-sign-url">Friend signing link</label>
                    {pub.signatureCount > 0 ? (
                      <span className="badge">
                        {pub.signatureCount} {pub.signatureCount === 1 ? 'signature' : 'signatures'}
                      </span>
                    ) : null}
                  </div>
                  <div className="share-link-row">
                    <input id="share-sign-url" className="input" readOnly value={pub.signUrl} onFocus={(e) => e.currentTarget.select()} />
                    <button type="button" className="btn btn-secondary" onClick={() => void copySignLink()}>
                      <Icon name={copiedSign ? 'check' : 'link'} size={16} /> {copiedSign ? 'Copied' : 'Copy link'}
                    </button>
                  </div>
                  <div className="share-buttons">
                    <a
                      className="btn btn-quiet btn-small"
                      href={whatsappShareUrl(pub.signUrl, signingShareText)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Icon name="message" size={16} /> Share signing link on WhatsApp
                    </a>
                  </div>
                </div>
              ) : null}
            </div>
            {!live ? (
              <div className="share-lock-box">
                <div className="field">
                  <label htmlFor="share-unlock-date">Countdown lock: do not open until (optional)</label>
                  <input id="share-unlock-date" name="unlockAt" className="input" type="datetime-local" min={toLocalInput(Date.now() + 120_000)} value={unlockDate} onChange={(e) => setUnlockDate(e.target.value)} />
                  <span className="field-hint">Recipients see a ticking countdown envelope until this exact date and time.</span>
                </div>
                <div className="share-lock-grid">
                  <div className="field">
                    <label htmlFor="share-passcode-hint">Secret question or hint (optional)</label>
                    <input id="share-passcode-hint" name="passcodeHint" className="input" maxLength={120} value={passcodeHint} placeholder="Where did we first meet?" onChange={(e) => setPasscodeHint(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="share-passcode">Secret answer (optional)</label>
                    <input id="share-passcode" name="passcode" className="input" type="text" autoComplete="off" maxLength={80} value={passcode} placeholder="Not case-sensitive" onChange={(e) => setPasscode(e.target.value)} />
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}

          <div className="share-actions">
            <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => void publish()}>
              <Icon name="upload" size={18} /> {busy === 'publish' ? 'Publishing' : live ? 'Publish changes' : 'Publish'}
            </button>
            {live ? (
              <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => void unpublish()}>
                Unpublish
              </button>
            ) : null}
            {live && note.trim() !== pub?.description ? (
              <button type="button" className="btn btn-quiet" disabled={busy !== null} onClick={() => void savePublicNote()}>
                Save the sentence only
              </button>
            ) : null}
          </div>
          {live ? <p className="field-hint">Publish changes updates what people see at the same link. Anything you edit stays private until you do.</p> : null}

          {live && pub && replies.length > 0 ? (
            <section className="share-replies" aria-label="Notes from recipients">
              <h3>
                <Icon name="message" size={16} /> Thank-you notes ({replies.length})
              </h3>
              <ul className="reply-list">
                {replies.map((r) => (
                  <li key={r.id} className="reply-item">
                    <div className="reply-head">
                      <strong>{r.senderName}</strong>
                      <span className="badge">{REACTION_LABEL[r.reaction]}</span>
                      <span className="reply-time">{relativeTime(r.createdAt)}</span>
                    </div>
                    {r.message ? <p>{r.message}</p> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {live && pub ? (
            <details className="share-more">
              <summary>More options (countdown, secret lock, expiry)</summary>
              <div className="share-more-body">
                <div className="share-lock-box">
                  <div className="field">
                    <label htmlFor="share-unlock-date-live">Countdown lock: do not open until</label>
                    <input id="share-unlock-date-live" name="unlockAtLive" className="input" type="datetime-local" value={unlockDate} onChange={(e) => setUnlockDate(e.target.value)} />
                    <span className="field-hint">Leave blank so the wish opens immediately.</span>
                  </div>
                  <div className="share-lock-grid">
                    <div className="field">
                      <label htmlFor="share-passcode-hint-live">Secret question or hint</label>
                      <input id="share-passcode-hint-live" name="passcodeHintLive" className="input" maxLength={120} value={passcodeHint} placeholder="Where did we first meet?" onChange={(e) => setPasscodeHint(e.target.value)} />
                    </div>
                    <div className="field">
                      <label htmlFor="share-passcode-live">{pub.hasPasscode ? 'New secret answer (leave blank to keep)' : 'Secret answer'}</label>
                      <input id="share-passcode-live" name="passcodeLive" className="input" type="text" autoComplete="off" maxLength={80} value={passcode} placeholder={pub.hasPasscode ? 'Passcode is set' : 'Not case-sensitive'} onChange={(e) => { setPasscode(e.target.value); setClearPasscode(false); }} />
                    </div>
                  </div>
                  {pub.hasPasscode ? (
                    <label className="check check-small">
                      <input id="clear-passcode-check" name="clearPasscode" type="checkbox" checked={clearPasscode} onChange={(e) => setClearPasscode(e.target.checked)} />
                      <span>Remove the secret answer lock</span>
                    </label>
                  ) : null}
                  <div>
                    <button type="button" className="btn btn-secondary btn-small" disabled={busy !== null} onClick={() => void saveProtection()}>
                      Save countdown and lock
                    </button>
                  </div>
                </div>
                <ExpiryField kind={kind} date={date} onKind={setKind} onDate={setDate} error={null} />
                <div>
                  <button type="button" className="btn btn-secondary btn-small" disabled={busy !== null} onClick={() => void saveExpiry()}>
                    Save when it stops working
                  </button>
                </div>
                {pub.hasPreview ? (
                  <figure className="share-preview">
                    <img src={`/w/${encodeURIComponent(pub.publicId)}/preview.jpg?v=${pub.version}`} alt="The picture shown when the link is sent in a message" width={300} height={158} />
                    <figcaption className="field-hint">The picture shown when the link is sent in a message. It is made again each time you publish.</figcaption>
                  </figure>
                ) : null}
                <div className="share-danger">
                  <button type="button" className="btn btn-quiet btn-small" disabled={busy !== null} onClick={() => void newLink()}>
                    Make a new link
                  </button>
                  <button type="button" className="btn btn-quiet btn-small share-revoke" disabled={busy !== null} onClick={() => void revoke()}>
                    Turn this link off for good
                  </button>
                </div>
              </div>
            </details>
          ) : null}
        </div>
      )}
    </Modal>
  );
}

function StatusLine({ pub }: { pub: Publication }) {
  const text =
    pub.status === 'active'
      ? `Published ${relativeTime(pub.publishedAt)}${pub.version > 1 ? `, version ${pub.version}` : ''}.${pub.expiresAt ? ` The link stops working on ${formatDateTime(pub.expiresAt)}.` : ' The link does not expire.'}`
      : pub.status === 'expired'
        ? `Expired ${pub.expiresAt ? formatDateTime(pub.expiresAt) : ''}.`
        : `Unpublished ${pub.unpublishedAt ? relativeTime(pub.unpublishedAt) : ''}.`;
  return (
    <p className={pub.status === 'active' ? 'share-status share-status-live' : 'share-status'} role="status">
      <span className="share-dot" aria-hidden="true" />
      {text}
    </p>
  );
}
