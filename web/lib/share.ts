// Viral sharing helpers: WhatsApp deep link, Web Share API wrapper, and a printable
// 1080x1350 ivory/blush QR keepsake PNG card rendered locally via HTML5 Canvas.

import { canvasToBlob, downloadBlob, fileSlug } from './export.ts';

export interface NativeShareInput {
  title: string;
  text: string;
  url: string;
}

export interface QrKeepsakeCardInput {
  qrSvgUrl: string;
  title: string;
  recipient?: string;
  sender?: string;
  url?: string;
}

/** Builds a WhatsApp share URL carrying a warm message and the wish link. */
export function whatsappShareUrl(url: string, text: string): string {
  const cleanUrl = url.trim();
  const cleanText = text.trim();
  const body = cleanText
    ? cleanText.includes(cleanUrl)
      ? cleanText
      : `${cleanText}\n${cleanUrl}`
    : cleanUrl;
  return `https://wa.me/?text=${encodeURIComponent(body)}`;
}

/** True when the browser exposes the Web Share API. */
export function canNativeShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

/** Opens the system share sheet if supported; returns false when unsupported or cancelled. */
export async function nativeShare(input: NativeShareInput): Promise<boolean> {
  if (!canNativeShare()) return false;
  try {
    await navigator.share({
      title: input.title,
      text: input.text,
      url: input.url,
    });
    return true;
  } catch {
    return false;
  }
}

function roundRectPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + radius, y);
  g.arcTo(x + w, y, x + w, y + h, radius);
  g.arcTo(x + w, y + h, x, y + h, radius);
  g.arcTo(x, y + h, x, y, radius);
  g.arcTo(x, y, x + w, y, radius);
  g.closePath();
}

function wrapLines(g: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const candidate = cur ? `${cur} ${word}` : word;
    if (g.measureText(candidate).width <= maxWidth || !cur) {
      cur = candidate;
    } else {
      lines.push(cur);
      cur = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  const usedWords = lines.join(' ').split(/\s+/).filter(Boolean).length;
  const remaining = words.slice(usedWords).join(' ');
  if (remaining) {
    let last = remaining;
    while (last.length > 4 && g.measureText(`${last}...`).width > maxWidth) {
      last = last.slice(0, -1).trimEnd();
    }
    lines.push(last === remaining ? last : `${last}...`);
  }
  return lines.slice(0, maxLines);
}

function drawCornerAccent(g: CanvasRenderingContext2D, cx: number, cy: number, sx: number, sy: number): void {
  g.save();
  g.translate(cx, cy);
  g.scale(sx, sy);
  g.strokeStyle = '#D29BAE';
  g.lineWidth = 2.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(22, 4, 48, 28);
  g.moveTo(0, 0);
  g.quadraticCurveTo(4, 22, 28, 48);
  g.stroke();

  g.fillStyle = '#E8C5D0';
  g.beginPath();
  g.ellipse(26, 12, 11, 5, 0.45, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(12, 26, 5, 11, -0.45, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = '#C98799';
  g.beginPath();
  g.arc(0, 0, 4.5, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function drawMiniMark(g: CanvasRenderingContext2D, cx: number, cy: number): void {
  g.save();
  g.translate(cx - 18, cy - 13);
  roundRectPath(g, 0, 0, 36, 26, 4);
  g.fillStyle = '#F4DCE3';
  g.fill();
  g.strokeStyle = '#8B4F63';
  g.lineWidth = 2;
  g.stroke();
  g.beginPath();
  g.moveTo(2, 3);
  g.lineTo(18, 15);
  g.lineTo(34, 3);
  g.stroke();
  g.restore();
}

function formatDisplayUrl(url: string): string {
  try {
    const u = new URL(url);
    const short = `${u.host}${u.pathname}`;
    return short.length > 48 ? `${short.slice(0, 45)}...` : short;
  } catch {
    return url.length > 48 ? `${url.slice(0, 45)}...` : url;
  }
}

async function loadQrImage(qrSvgUrl: string): Promise<{ img: HTMLImageElement; cleanup: () => void }> {
  const res = await fetch(qrSvgUrl, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`Could not load QR code (${res.status}).`);
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = objectUrl;
    await img.decode();
    return { img, cleanup: () => URL.revokeObjectURL(objectUrl) };
  } catch (e) {
    URL.revokeObjectURL(objectUrl);
    throw e;
  }
}

/**
 * Renders a framed 1080x1350 ivory/blush keepsake PNG card with double rose border,
 * heading, recipient line, crisp QR code, scan prompt, and LOVELIT footer, then downloads it.
 */
export async function downloadQrKeepsakeCard(input: QrKeepsakeCardInput): Promise<void> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('This browser could not create the QR keepsake card.');

  const { img, cleanup } = await loadQrImage(input.qrSvgUrl);
  try {
    // Soft ivory-to-blush stationery background
    const bg = g.createLinearGradient(0, 0, W * 0.25, H);
    bg.addColorStop(0, '#FFFDF9');
    bg.addColorStop(0.55, '#FFF7F0');
    bg.addColorStop(1, '#F7E4EA');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    // Subtle soft radial halo behind the QR area
    const glow = g.createRadialGradient(W / 2, 680, 60, W / 2, 680, 460);
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);

    // Double rose border
    g.strokeStyle = '#C98799';
    g.lineWidth = 3.5;
    roundRectPath(g, 46, 46, W - 92, H - 92, 18);
    g.stroke();

    g.strokeStyle = '#E5C0CB';
    g.lineWidth = 1.6;
    roundRectPath(g, 62, 62, W - 124, H - 124, 12);
    g.stroke();

    // Botanical corner accents inside the frame
    drawCornerAccent(g, 82, 82, 1, 1);
    drawCornerAccent(g, W - 82, 82, -1, 1);
    drawCornerAccent(g, 82, H - 82, 1, -1);
    drawCornerAccent(g, W - 82, H - 82, -1, -1);

    // Top eyebrow
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#9D6276';
    g.font = "600 22px 'Lovelit Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";
    g.fillText('A  P E R S O N A L  W I S H', W / 2, 146);

    // Heading
    const heading = (input.title || 'A wish made for you').trim();
    g.fillStyle = '#8B4F63';
    g.font = "600 60px 'Pagella', Georgia, 'Times New Roman', serif";
    const titleLines = wrapLines(g, heading, W - 220, 2);
    const titleStartY = titleLines.length > 1 ? 218 : 238;
    titleLines.forEach((line, idx) => {
      g.fillText(line, W / 2, titleStartY + idx * 70);
    });

    // Recipient line
    const recipient = (input.recipient ?? '').trim();
    const sender = (input.sender ?? '').trim();
    const afterTitleY = titleLines.length > 1 ? 338 : 306;
    if (recipient) {
      g.fillStyle = '#5B4851';
      g.font = "italic 34px 'Pagella', Georgia, 'Times New Roman', serif";
      g.fillText(`For ${recipient}`, W / 2, afterTitleY);
    }

    // Thin decorative rose divider with center diamond
    const divY = recipient ? afterTitleY + 46 : afterTitleY + 24;
    g.strokeStyle = '#DFB6C2';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(W / 2 - 150, divY);
    g.lineTo(W / 2 - 18, divY);
    g.moveTo(W / 2 + 18, divY);
    g.lineTo(W / 2 + 150, divY);
    g.stroke();
    g.fillStyle = '#C98799';
    g.beginPath();
    g.moveTo(W / 2, divY - 7);
    g.lineTo(W / 2 + 7, divY);
    g.lineTo(W / 2, divY + 7);
    g.lineTo(W / 2 - 7, divY);
    g.closePath();
    g.fill();

    // Crisp white QR frame card
    const cardSize = 532;
    const cardX = Math.round((W - cardSize) / 2);
    const cardY = 432;
    g.save();
    g.shadowColor = 'rgba(139, 79, 99, 0.18)';
    g.shadowBlur = 32;
    g.shadowOffsetY = 14;
    roundRectPath(g, cardX, cardY, cardSize, cardSize, 26);
    g.fillStyle = '#FFFFFF';
    g.fill();
    g.restore();

    roundRectPath(g, cardX, cardY, cardSize, cardSize, 26);
    g.strokeStyle = '#E6CCD4';
    g.lineWidth = 2;
    g.stroke();

    const qrInset = 36;
    const qrDraw = cardSize - qrInset * 2;
    g.save();
    g.imageSmoothingEnabled = false;
    g.drawImage(img, cardX + qrInset, cardY + qrInset, qrDraw, qrDraw);
    g.restore();

    // Scan prompt & sender signature
    g.fillStyle = '#30262C';
    g.font = "600 32px 'Lovelit Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";
    g.fillText('Scan to open your wish', W / 2, 1028);

    if (sender) {
      g.fillStyle = '#675760';
      g.font = "italic 28px 'Pagella', Georgia, 'Times New Roman', serif";
      g.fillText(`With warmth, ${sender}`, W / 2, 1080);
    }

    if (input.url) {
      g.fillStyle = '#8A7880';
      g.font = "400 20px 'Lovelit Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";
      g.fillText(formatDisplayUrl(input.url), W / 2, sender ? 1132 : 1084);
    }

    // LOVELIT footer
    const footY = 1228;
    drawMiniMark(g, W / 2 - 110, footY);
    g.fillStyle = '#8B4F63';
    g.font = "600 28px 'Pagella', Georgia, 'Times New Roman', serif";
    g.fillText('L O V E L I T', W / 2 + 24, footY + 1);

    const pngBlob = await canvasToBlob(canvas, 'image/png');
    downloadBlob(pngBlob, `${fileSlug(heading || 'lovelit-wish')}-qr-card.png`);
  } finally {
    cleanup();
  }
}
