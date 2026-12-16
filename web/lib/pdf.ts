// Pure client-side PDF 1.4 generator for print-ready keepsake booklets.
// Embeds JPEG page images directly using /DCTDecode (zero recompression, zero external dependencies)
// with exact byte-offset xref tables so every PDF viewer and print shop reads the file cleanly.

export interface PdfJpegPage {
  jpeg: Uint8Array;
  widthPx: number;
  heightPx: number;
}

const enc = new TextEncoder();

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/**
 * Builds a multi-page PDF 1.4 document from JPEG images.
 * Each page is sized proportionally so its longest side prints at `maxPrintInches` (default 8 in = 576 pt).
 */
export function buildJpegPdf(pages: readonly PdfJpegPage[], maxPrintInches = 8): Uint8Array {
  if (pages.length === 0) throw new Error('At least one page is required to create a PDF.');

  const chunks: Uint8Array[] = [];
  let offset = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? enc.encode(part) : part;
    chunks.push(bytes);
    offset += bytes.length;
  };

  // Binary comment line marks the file as containing binary streams per PDF spec
  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // Object numbering:
  // 1: Catalog
  // 2: Pages
  // For page i (0-based):
  //   pageObjId    = 3 + i * 3
  //   contentObjId = 4 + i * 3
  //   imageObjId   = 5 + i * 3
  const totalObjects = 2 + pages.length * 3;
  const offsets: number[] = new Array(totalObjects + 1).fill(0);

  const beginObj = (id: number) => {
    offsets[id] = offset;
    push(`${id} 0 obj\n`);
  };

  // 1: Catalog
  beginObj(1);
  push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  beginObj(2);
  push(`<< /Type /Pages /Kids [ ${kids} ] /Count ${pages.length} >>\nendobj\n`);

  const maxPt = Math.max(144, Math.round(maxPrintInches * 72));
  pages.forEach((p, i) => {
    const pageId = 3 + i * 3;
    const contentId = 4 + i * 3;
    const imageId = 5 + i * 3;
    const wPx = Math.max(1, Math.round(p.widthPx));
    const hPx = Math.max(1, Math.round(p.heightPx));
    const scale = maxPt / Math.max(wPx, hPx);
    const wPt = +(wPx * scale).toFixed(2);
    const hPt = +(hPx * scale).toFixed(2);

    // Page object
    beginObj(pageId);
    push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] ` +
        `/Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );

    // Content stream drawing the full-bleed JPEG image onto the page
    const stream = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im0 Do\nQ\n`;
    const streamBytes = enc.encode(stream);
    beginObj(contentId);
    push(`<< /Length ${streamBytes.length} >>\nstream\n`);
    push(streamBytes);
    push('endstream\nendobj\n');

    // Image XObject
    beginObj(imageId);
    push(
      `<< /Type /XObject /Subtype /Image /Width ${wPx} /Height ${hPx} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`,
    );
    push(p.jpeg);
    push('\nendstream\nendobj\n');
  });

  // Cross-reference table
  const xrefOffset = offset;
  push(`xref\n0 ${totalObjects + 1}\n`);
  push('0000000000 65535 f \n');
  for (let id = 1; id <= totalObjects; id++) {
    push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return concat(chunks);
}
