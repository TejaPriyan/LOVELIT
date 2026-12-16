// "Download": the wish as picture files (PNG or JPG, in a size for where it is going), one page or all of them
// in a zip, and, only when this server can really make one, a video. Pictures are made in the browser from the
// same drawing the viewer shows; nothing is uploaded to make them.

import { useEffect, useMemo, useState } from 'react';
import { usedAssetIds } from '../../../shared/scene.ts';
import { api, messageOf } from '../../lib/api.ts';
import { drawingsStore, loadDrawings } from '../../lib/catalog.ts';
import { Modal } from '../../lib/dialog.tsx';
import { ExportError, EXPORT_SIZES, canvasToBlob, downloadBlob, fileSlug, matteOf, renderToCanvas, sizeFor, sizeProblem, type ExportSizeId } from '../../lib/export.ts';
import { formatBytes, formatDate, plural } from '../../lib/format.ts';
import { Icon } from '../../lib/icons.tsx';
import { buildJpegPdf, type PdfJpegPage } from '../../lib/pdf.ts';
import { sessionStore } from '../../lib/session.ts';
import { toast } from '../../lib/toast.tsx';
import type { RenderJob } from '../../lib/types.ts';
import { useInterval } from '../../lib/use.ts';
import { Choice, NumberField } from '../fields.tsx';
import { useStudio } from '../context.tsx';
import { useMediaMap } from '../hooks.ts';

export default function ExportDialog({ onClose }: { onClose: () => void }) {
  const { editor } = useStudio();
  return (
    <Modal open onClose={onClose} title="Download" size="lg" description="Save your wish as pictures to keep, print or send.">
      <div className="export">
        <PictureSection pageIndex={editor.state().page} />
        <VideoSection projectId={editor.id} />
      </div>
    </Modal>
  );
}

// ---- pictures ------------------------------------------------------------------------------------------------------------------------

function PictureSection({ pageIndex }: { pageIndex: number }) {
  const { editor } = useStudio();
  const doc = useMemo(() => editor.state().doc, [editor]);
  const media = useMediaMap();
  const drawings = drawingsStore.use();
  const [format, setFormat] = useState<'png' | 'jpg' | 'pdf'>('png');
  const [sizeId, setSizeId] = useState<ExportSizeId>('page');
  const [custom, setCustom] = useState({ w: doc.width, h: doc.height });
  const [scope, setScope] = useState<'this' | 'all'>('this');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);

  const size = sizeFor(sizeId, doc, custom);
  const problem = sizeId === 'custom' ? sizeProblem(size) : null;
  const unavailable = [...usedAssetIds(doc)].filter((id) => !drawings[id]).length;
  const many = doc.pages.length > 1;
  const slug = fileSlug(doc.title);
  const ext = format === 'png' ? 'png' : 'jpg';

  const run = async () => {
    const bad = sizeProblem(size);
    if (bad) {
      setError(bad);
      return;
    }
    setBusy(true);
    setError(null);
    setNotes([]);
    try {
      await loadDrawings([...usedAssetIds(doc)]).catch(() => {});
      const input = { doc, assets: drawingsStore.get(), media };
      const pages = format === 'pdf' || scope === 'all' ? doc.pages.map((_, i) => i) : [pageIndex];
      const sameShape = Math.abs(size.w / size.h - doc.width / doc.height) < 0.002;
      const type = format === 'png' ? 'image/png' : 'image/jpeg';
      const files: { name: string; blob: Blob }[] = [];
      const pdfPages: PdfJpegPage[] = [];
      const collected: string[] = [];
      for (const [n, i] of pages.entries()) {
        setStatus(pages.length > 1 ? `Making page ${n + 1} of ${pages.length}` : 'Making your picture');
        const page = doc.pages[i];
        if (!page) continue;
        // JPG and PDF have no see-through areas, and a picture of another shape needs something around the page
        const matte = format !== 'png' || !sameShape ? matteOf(page.bg) : undefined;
        const { canvas, warnings } = await renderToCanvas(input, { kind: 'page', page: i }, { size, ...(matte ? { matte } : {}) });
        collected.push(...warnings);
        const blob = await canvasToBlob(canvas, type);
        if (format === 'pdf') {
          pdfPages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), widthPx: canvas.width, heightPx: canvas.height });
        } else {
          files.push({ name: doc.pages.length > 1 ? `${slug}-page-${i + 1}.${ext}` : `${slug}.${ext}`, blob });
        }
      }
      if (format === 'pdf') {
        setStatus('Building print-ready PDF');
        const bytes = buildJpegPdf(pdfPages);
        downloadBlob(new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }), `${slug}-keepsake.pdf`);
      } else if (files.length === 1 && files[0]) {
        downloadBlob(files[0].blob, files[0].name);
      } else {
        setStatus('Putting the pages in a zip');
        const { default: JSZip } = await import('jszip');
        const zip = new JSZip();
        for (const f of files) zip.file(f.name, f.blob);
        downloadBlob(await zip.generateAsync({ type: 'blob', compression: 'STORE' }), `${slug}-pages.zip`);
      }
      setNotes([...new Set(collected)]);
      toast.success('Downloaded.');
    } catch (e) {
      setError(e instanceof ExportError ? e.message : 'The picture could not be made. Check your connection and try again, or choose a smaller size.');
    } finally {
      setBusy(false);
      setStatus('');
    }
  };

  return (
    <section className="export-section" aria-labelledby="export-pictures">
      <h3 id="export-pictures">Pictures</h3>
      <div className="export-grid">
        <div className="field">
          <span className="field-label" id="export-format">
            File type
          </span>
          <Choice
            label="File type"
            value={format}
            onChange={setFormat}
            options={[
              { value: 'png', label: 'PNG' },
              { value: 'jpg', label: 'JPG' },
              { value: 'pdf', label: 'PDF booklet' },
            ]}
          />
          <span className="field-hint">
            {format === 'png'
              ? 'Sharpest. Keeps rounded corners see-through when the shape matches.'
              : format === 'pdf'
                ? 'Print-ready keepsake booklet with all pages in one PDF file.'
                : 'Smaller files, easiest to send in a message.'}
          </span>
        </div>
        {many && format !== 'pdf' ? (
          <div className="field">
            <span className="field-label">Pages</span>
            <Choice
              label="Pages"
              value={scope}
              onChange={setScope}
              options={[
                { value: 'this', label: `This page (${pageIndex + 1})` },
                { value: 'all', label: `All ${doc.pages.length} in a zip` },
              ]}
            />
          </div>
        ) : null}
      </div>

      <fieldset className="export-sizes">
        <legend className="field-label">Size</legend>
        <div className="export-size-list">
          {EXPORT_SIZES.map((o) => (
            <button key={o.id} type="button" className="export-size" aria-pressed={sizeId === o.id} onClick={() => setSizeId(o.id)}>
              <strong>{o.label}</strong>
              <span>{o.id === 'page' ? `${doc.width} x ${doc.height} pixels` : o.note}</span>
            </button>
          ))}
        </div>
        {sizeId === 'custom' ? (
          <div className="ins-grid-2 export-custom">
            <NumberField label="Width" unit="px" value={custom.w} min={64} max={4096} step={10} onChange={(v) => setCustom((c) => ({ ...c, w: v }))} />
            <NumberField label="Height" unit="px" value={custom.h} min={64} max={4096} step={10} onChange={(v) => setCustom((c) => ({ ...c, h: v }))} />
          </div>
        ) : null}
        {problem ? <p className="field-error">{problem}</p> : null}
        {sizeId !== 'page' && sizeId !== 'custom' ? <p className="field-hint">The page is centred in the picture. Where the shapes differ, the space around it is filled with the page colour.</p> : null}
      </fieldset>

      {unavailable > 0 ? (
        <p className="form-note" role="note">
          {plural(unavailable, 'illustration')} on your pages {unavailable === 1 ? 'is' : 'are'} from a pack that is not in your library, so {unavailable === 1 ? 'it is' : 'they are'} left out of the file.
        </p>
      ) : null}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {notes.map((n) => (
        <p key={n} className="form-note" role="note">
          {n}
        </p>
      ))}
      <div className="export-actions">
        <button type="button" className="btn btn-primary" onClick={() => void run()} disabled={busy || problem !== null}>
          <Icon name="download" size={18} /> {busy ? 'Making it' : format === 'pdf' ? 'Download PDF booklet' : scope === 'all' && many ? 'Download all pages' : 'Download picture'}
        </button>
        <span className="export-status" role="status">
          {status}
        </span>
      </div>
    </section>
  );
}

// ---- video -----------------------------------------------------------------------------------------------------------------------------

function VideoSection({ projectId }: { projectId: string }) {
  const session = sessionStore.use();
  const capability = session.payload?.capabilities.videoRender;
  const [jobs, setJobs] = useState<RenderJob[] | null>(null);
  const [quality, setQuality] = useState<'standard' | 'high'>('standard');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = () => api.get<{ jobs: RenderJob[] }>(`/api/projects/${encodeURIComponent(projectId)}/renders`).then((r) => setJobs(r.jobs), () => setJobs([]));
  useEffect(() => {
    if (capability?.available) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capability?.available, projectId]);

  const latest = jobs?.[0] ?? null;
  const active = latest && (latest.status === 'queued' || latest.status === 'running');
  useInterval(() => void load(), active ? 1500 : null);

  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      const job = await api.post<RenderJob>(`/api/projects/${encodeURIComponent(projectId)}/render`, { quality });
      setJobs((list) => [job, ...(list ?? [])]);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="export-section" aria-labelledby="export-video">
      <h3 id="export-video">Video</h3>
      {!capability?.available ? (
        <p className="panel-note">
          Video (MP4) is not available on this server. {capability?.reason ?? ''} Your wish can still be downloaded as pictures, or shared as a link that plays it with all its animation.
        </p>
      ) : (
        <>
          <p className="panel-note">A video of the wish as it plays, with its animation and page turns. It is made on the server from the last saved version, and can take a few minutes.</p>
          <Choice
            label="Video quality"
            value={quality}
            onChange={setQuality}
            options={[
              { value: 'standard', label: 'Standard' },
              { value: 'high', label: 'High' },
            ]}
          />
          {latest ? <VideoJob job={latest} /> : null}
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="export-actions">
            <button type="button" className="btn btn-secondary" disabled={busy || Boolean(active)} onClick={() => void make()}>
              <Icon name="film" size={18} /> {latest ? 'Make a new video' : 'Make a video'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function VideoJob({ job }: { job: RenderJob }) {
  if (job.status === 'queued') {
    return (
      <p className="export-job" role="status">
        Waiting for its turn{job.position ? ` (${plural(job.position, 'video')} ahead)` : ''}.
      </p>
    );
  }
  if (job.status === 'running') {
    const pct = Math.round(job.progress * 100);
    return (
      <div className="export-job" role="status">
        <p>Making your video: {pct}%</p>
        <progress max={100} value={pct} aria-label="Video progress" />
      </div>
    );
  }
  if (job.status === 'failed') {
    return (
      <p className="form-error" role="alert">
        The video could not be made. {job.error ?? 'Try again in a moment.'}
      </p>
    );
  }
  return (
    <div className="export-job">
      <p>
        Your video is ready: {job.width} x {job.height} pixels{job.durationMs ? `, ${Math.round(job.durationMs / 1000)} seconds` : ''}
        {job.bytes ? `, ${formatBytes(job.bytes)}` : ''}.
        {job.expiresAt ? ` It stays on the server until ${formatDate(job.expiresAt)}.` : ''}
      </p>
      {job.downloadUrl ? (
        <a className="btn btn-primary btn-small" href={job.downloadUrl} download>
          <Icon name="download" size={16} /> Download video
        </a>
      ) : null}
    </div>
  );
}
