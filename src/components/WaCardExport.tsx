import { useState } from 'react';
import { Download, Loader2, Share2, X } from 'lucide-react';
import { formatShortDateId } from '@/src/lib/format';
import { parseReportQuality } from '@/src/lib/reportQuality';
import type { DailyReport } from '@/src/types/pamdes';

export interface WaExportPayload {
  utilityName: string;
  report: DailyReport;
  photoDataUrl?: string | null;
}

export interface GeneratedWaCard {
  blob: Blob;
  dataUrl: string;
  filename: string;
  report: DailyReport;
  utilityName: string;
}

const FONT_FAMILY =
  '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const MONO_FAMILY = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function getToneColors(tone: 'emerald' | 'amber' | 'rose' | 'slate') {
  if (tone === 'emerald') {
    return { bg: '#ecfdf5', border: '#a7f3d0', text: '#047857', label: '#065f46' };
  }
  if (tone === 'amber') {
    return { bg: '#fffbeb', border: '#fde68a', text: '#b45309', label: '#92400e' };
  }
  if (tone === 'rose') {
    return { bg: '#fff1f2', border: '#fecdd3', text: '#be123c', label: '#9f1239' };
  }
  return { bg: '#f8fafc', border: '#e2e8f0', text: '#0f172a', label: '#475569' };
}

/**
 * Pure HTML5 Canvas generator (2x DPR = 840px wide) — completely immune to
 * Tailwind CSS v4 `oklch()` / `color-mix()` bugs that break html2canvas.
 */
export async function generateWaCardImage(
  payload: WaExportPayload
): Promise<GeneratedWaCard> {
  const { utilityName, report, photoDataUrl } = payload;
  const parsed = parseReportQuality(report);
  const photoImg = photoDataUrl ? await loadImage(photoDataUrl) : null;

  const SCALE = 2;
  const W = 420;
  const PAD = 20;
  const INNER_W = W - PAD * 2;
  const HEADER_H = 92;

  // Measure dynamic text height using a temporary 2D context
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) {
    throw new Error('Browser tidak mendukung kanvas gambar.');
  }

  mctx.font = `500 12px ${FONT_FAMILY}`;
  const noteText = report.catatan?.trim() || 'Operasional berjalan lancar.';
  const noteLines = wrapText(mctx, noteText, INNER_W - 28);
  const noteBoxH = Math.max(44, 24 + noteLines.length * 18);

  const units = parsed.unitItems;
  const unitRowH = 34;
  const unitSectionH = units.length > 0 ? 24 + units.length * unitRowH : 0;

  const qualityCardH = 74;
  const legacyCardH = parsed.hasLegacyMetrics && !parsed.hasQualityFields ? 68 : 0;
  // 4:5 portrait frame so phone photos fit cleanly without cropping
  const photoH = photoImg ? Math.round(INNER_W * (5 / 4)) : 0;

  let totalH = HEADER_H + 16;
  totalH += parsed.hasQualityFields ? qualityCardH + 14 : 0;
  totalH += legacyCardH > 0 ? legacyCardH + 14 : 0;
  if (parsed.hasQualityFields && parsed.hasLegacyMetrics) {
    totalH += 44 + 12;
  }
  if (photoH > 0) totalH += photoH + 14;
  if (unitSectionH > 0) totalH += unitSectionH + 14;
  totalH += noteBoxH + 16;
  totalH += 34; // footer

  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = totalH * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gagal membuat konteks kanvas gambar.');
  }
  ctx.scale(SCALE, SCALE);

  // Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, totalH);

  // Header gradient band (cyan-600 -> teal-600)
  const grad = ctx.createLinearGradient(0, 0, W, HEADER_H);
  grad.addColorStop(0, '#0e7490');
  grad.addColorStop(1, '#0891b2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, HEADER_H);

  // Decorative subtle circle
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.arc(W - 24, 10, 56, 0, Math.PI * 2);
  ctx.fill();

  // Header left text
  ctx.fillStyle = '#cffafe';
  ctx.font = `600 11px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(utilityName.toUpperCase(), PAD, 18);

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 18px ${FONT_FAMILY}`;
  ctx.fillText('Laporan Harian', PAD, 35);

  ctx.fillStyle = '#e0f2fe';
  ctx.font = `500 11px ${MONO_FAMILY}`;
  ctx.fillText(`${report.reportCode} · ${formatShortDateId(report.tanggal)}`, PAD, 62);

  // Header right badge (Petugas + Shift)
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 12px ${FONT_FAMILY}`;
  const petugasDisplay =
    report.petugasName.length > 20
      ? `${report.petugasName.slice(0, 19)}…`
      : report.petugasName;
  ctx.fillText(petugasDisplay, W - PAD, 36);

  const shiftLabel = `Shift ${report.shift}`;
  ctx.font = `600 10px ${FONT_FAMILY}`;
  const badgeW = Math.min(130, ctx.measureText(shiftLabel).width + 18);
  roundRect(ctx, W - PAD - badgeW, 56, badgeW, 20, 10);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(shiftLabel, W - PAD - badgeW / 2, 61);

  ctx.textAlign = 'left';
  let y = HEADER_H + 16;

  // Kejernihan & Kapasitas cards
  if (parsed.hasQualityFields) {
    const gap = 12;
    const cardW = (INNER_W - gap) / 2;

    const kTone =
      parsed.kejernihan === 'Keruh'
        ? 'rose'
        : parsed.kejernihan === 'Sedikit Keruh'
          ? 'amber'
          : 'emerald';
    const kColors = getToneColors(kTone);

    roundRect(ctx, PAD, y, cardW, qualityCardH, 14);
    ctx.fillStyle = kColors.bg;
    ctx.fill();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = kColors.border;
    ctx.stroke();

    ctx.fillStyle = kColors.label;
    ctx.font = `600 11px ${FONT_FAMILY}`;
    ctx.fillText('Kejernihan Air', PAD + 14, y + 14);

    ctx.fillStyle = kColors.text;
    ctx.font = `800 18px ${FONT_FAMILY}`;
    ctx.fillText(parsed.kejernihan || '-', PAD + 14, y + 36);

    const kapTone = parsed.kapasitas === 'Kurang' ? 'amber' : 'emerald';
    const kapColors = getToneColors(kapTone);
    const x2 = PAD + cardW + gap;

    roundRect(ctx, x2, y, cardW, qualityCardH, 14);
    ctx.fillStyle = kapColors.bg;
    ctx.fill();
    ctx.strokeStyle = kapColors.border;
    ctx.stroke();

    ctx.fillStyle = kapColors.label;
    ctx.font = `600 11px ${FONT_FAMILY}`;
    ctx.fillText('Kapasitas Air', x2 + 14, y + 14);

    ctx.fillStyle = kapColors.text;
    ctx.font = `800 18px ${FONT_FAMILY}`;
    ctx.fillText(parsed.kapasitas || '-', x2 + 14, y + 36);

    y += qualityCardH + 14;
  }

  // Legacy numeric metrics fallback for older reports
  if (parsed.hasLegacyMetrics && !parsed.hasQualityFields) {
    const gap = 12;
    const cardW = (INNER_W - gap) / 2;

    roundRect(ctx, PAD, y, cardW, legacyCardH, 14);
    ctx.fillStyle = '#ecfeff';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#a5f3fc';
    ctx.stroke();

    ctx.fillStyle = '#0e7490';
    ctx.font = `600 11px ${FONT_FAMILY}`;
    ctx.fillText('Total Produksi', PAD + 14, y + 12);

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 18px ${MONO_FAMILY}`;
    ctx.fillText(`${report.produksi.toLocaleString('id-ID')} m³`, PAD + 14, y + 32);

    const x2 = PAD + cardW + gap;
    roundRect(ctx, x2, y, cardW, legacyCardH, 14);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = `600 11px ${FONT_FAMILY}`;
    ctx.fillText('Kualitas Air', x2 + 14, y + 12);

    ctx.fillStyle = '#0f172a';
    ctx.font = `600 12px ${MONO_FAMILY}`;
    ctx.fillText(`pH ${report.ph} · NTU ${report.ntu}`, x2 + 14, y + 32);
    ctx.fillText(`Klor ${report.klor}`, x2 + 14, y + 48);

    y += legacyCardH + 14;
  } else if (parsed.hasQualityFields && parsed.hasLegacyMetrics) {
    roundRect(ctx, PAD, y, INNER_W, 44, 12);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#475569';
    ctx.font = `600 11px ${MONO_FAMILY}`;
    ctx.fillText(
      `Produksi ${report.produksi} m³  ·  pH ${report.ph}  ·  NTU ${report.ntu}  ·  Klor ${report.klor}`,
      PAD + 14,
      y + 16
    );
    y += 44 + 12;
  }

  // Real-time photo (4:5 portrait frame, contain-fit so nothing is cropped)
  if (photoImg) {
    ctx.save();
    roundRect(ctx, PAD, y, INNER_W, photoH, 14);
    ctx.clip();

    // Soft neutral backdrop behind any aspect-ratio margin
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(PAD, y, INNER_W, photoH);

    const nw = Math.max(1, photoImg.naturalWidth);
    const nh = Math.max(1, photoImg.naturalHeight);
    const fitScale = Math.min(INNER_W / nw, photoH / nh);
    const dw = nw * fitScale;
    const dh = nh * fitScale;
    const dx = PAD + (INNER_W - dw) / 2;
    const dy = y + (photoH - dh) / 2;

    ctx.drawImage(photoImg, dx, dy, dw, dh);
    ctx.restore();

    roundRect(ctx, PAD, y, INNER_W, photoH, 14);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Top-left label so it never covers the bottom timestamp watermark
    roundRect(ctx, PAD + 10, y + 10, 108, 20, 10);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 10px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText('Foto Real-Time', PAD + 64, y + 15);
    ctx.textAlign = 'left';

    y += photoH + 14;
  }

  // Kondisi Instalasi table
  if (units.length > 0) {
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 12px ${FONT_FAMILY}`;
    ctx.fillText('Kondisi Instalasi', PAD, y);
    y += 22;

    const tableH = units.length * unitRowH;
    roundRect(ctx, PAD, y, INNER_W, tableH, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.stroke();

    units.forEach((item, idx) => {
      const rowY = y + idx * unitRowH;
      if (idx > 0) {
        ctx.beginPath();
        ctx.moveTo(PAD + 12, rowY);
        ctx.lineTo(W - PAD - 12, rowY);
        ctx.strokeStyle = '#f1f5f9';
        ctx.stroke();
      }

      ctx.fillStyle = '#334155';
      ctx.font = `500 12px ${FONT_FAMILY}`;
      ctx.textAlign = 'left';
      const nama = item.nama.length > 28 ? `${item.nama.slice(0, 27)}…` : item.nama;
      ctx.fillText(nama, PAD + 14, rowY + 11);

      const sColor =
        item.status === 'Normal'
          ? '#047857'
          : item.status === 'Waspada'
            ? '#b45309'
            : '#be123c';
      ctx.fillStyle = sColor;
      ctx.font = `700 12px ${FONT_FAMILY}`;
      ctx.textAlign = 'right';
      ctx.fillText(item.status, W - PAD - 14, rowY + 11);
    });

    ctx.textAlign = 'left';
    y += tableH + 14;
  }

  // Catatan box
  roundRect(ctx, PAD, y, INNER_W, noteBoxH, 12);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = `700 11px ${FONT_FAMILY}`;
  ctx.fillText('Catatan:', PAD + 14, y + 10);

  ctx.fillStyle = '#334155';
  ctx.font = `500 12px ${FONT_FAMILY}`;
  noteLines.forEach((line, i) => {
    ctx.fillText(line, PAD + 14, y + 27 + i * 18);
  });

  y += noteBoxH + 14;

  // Footer
  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 10px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  const statusSummary = report.hasAlert ? 'Ada catatan perhatian' : 'Semua kondisi baik';
  ctx.fillText(`PAMDES Ops · ${statusSummary}`, W / 2, y + 2);

  const safeShift = (report.shift || 'shift').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `laporan_pamdes_${report.tanggal}_${safeShift}_${report.reportCode}.png`;

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Gagal membentuk file gambar PNG.'));
      },
      'image/png',
      1
    );
  });

  const dataUrl = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => resolve('');
    reader.readAsDataURL(blob);
  });

  return { blob, dataUrl: dataUrl || canvas.toDataURL('image/png'), filename, report, utilityName };
}

export function downloadWaCardBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

interface WaCardPreviewModalProps {
  card: GeneratedWaCard | null;
  onClose: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export function WaCardPreviewModal({ card, onClose, onToast }: WaCardPreviewModalProps) {
  const [sharing, setSharing] = useState(false);

  if (!card) return null;

  const parsed = parseReportQuality(card.report);
  const shareText = [
    `*${card.utilityName} — Laporan Harian*`,
    `Tanggal: ${formatShortDateId(card.report.tanggal)} · Shift ${card.report.shift}`,
    `Petugas: ${card.report.petugasName}`,
    parsed.kejernihan ? `Kejernihan: ${parsed.kejernihan}` : null,
    parsed.kapasitas ? `Kapasitas: ${parsed.kapasitas}` : null,
    card.report.catatan ? `Catatan: ${card.report.catatan}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const handleDownload = () => {
    try {
      downloadWaCardBlob(card.blob, card.filename);
      onToast('Gambar kartu WA berhasil diunduh.');
    } catch {
      onToast('Tekan tahan gambar untuk menyimpan ke galeri.', 'info');
    }
  };

  const handleShare = async () => {
    setSharing(true);
    try {
      const file = new File([card.blob], card.filename, { type: 'image/png' });
      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };
      if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await nav.share({
          files: [file],
          title: `Laporan ${card.utilityName} · ${card.report.reportCode}`,
          text: shareText,
        });
        onToast('Kartu laporan berhasil dibagikan.');
      } else {
        downloadWaCardBlob(card.blob, card.filename);
        onToast('Gambar diunduh. Silakan kirim dari galeri ke WhatsApp.', 'info');
      }
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name !== 'AbortError') {
        downloadWaCardBlob(card.blob, card.filename);
        onToast('Gambar diunduh. Silakan kirim dari galeri ke WhatsApp.', 'info');
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-4 sm:p-5 space-y-3 max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-bold text-slate-900">Kartu Laporan WhatsApp</h3>
            <p className="text-[11px] text-slate-500">
              {card.report.reportCode} · Siap dikirim atau disimpan
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau kartu"
            className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-100 p-2">
          <img
            src={card.dataUrl}
            alt="Kartu laporan harian WhatsApp"
            className="w-full h-auto rounded-xl shadow-sm bg-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5 shrink-0 pt-1">
          <button
            type="button"
            disabled={sharing}
            onClick={() => void handleShare()}
            className="min-h-[46px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
          >
            {sharing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Share2 className="w-4 h-4" />
            )}
            <span>Bagikan ke WA</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="min-h-[46px] px-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>Unduh PNG</span>
          </button>
        </div>

        <p className="text-[10px] text-slate-500 text-center shrink-0">
          Di HP, Anda juga dapat menekan tahan gambar di atas untuk menyimpannya langsung.
        </p>
      </div>
    </div>
  );
}
