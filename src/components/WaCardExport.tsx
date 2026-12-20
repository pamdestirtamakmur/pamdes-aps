import html2canvas from 'html2canvas';
import { formatShortDateId } from '@/src/lib/format';
import type { DailyReport } from '@/src/types/pamdes';

export interface WaExportPayload {
  utilityName: string;
  report: DailyReport;
  photoDataUrl?: string | null;
}

export async function exportReportAsWaImage(
  element: HTMLElement | null,
  report: DailyReport
): Promise<void> {
  if (!element) {
    throw new Error('Elemen kartu ekspor tidak ditemukan.');
  }
  const canvas = await html2canvas(element, {
    scale: 2,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
  });
  const link = document.createElement('a');
  link.download = `laporan_pamdes_${report.tanggal}_${report.shift}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export function WaCardExport({
  cardRef,
  payload,
}: {
  cardRef: React.RefObject<HTMLDivElement | null>;
  payload: WaExportPayload | null;
}) {
  return (
    <div
      ref={cardRef}
      aria-hidden="true"
      className="fixed -left-[9999px] top-0 w-[420px] bg-white p-6 rounded-2xl border border-slate-200 text-slate-900 space-y-4"
    >
      {payload && (
        <>
          <div className="flex items-start justify-between border-b border-slate-200 pb-3.5">
            <div>
              <div className="text-xs font-semibold text-brand-700">
                {payload.utilityName}
              </div>
              <div className="text-lg font-bold text-slate-900 mt-0.5">
                Laporan Harian Produksi
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {payload.report.reportCode} · {formatShortDateId(payload.report.tanggal)}
              </div>
            </div>
            <div className="text-right text-xs">
              <div className="font-semibold text-slate-800">
                {payload.report.petugasName}
              </div>
              <div className="text-brand-700 font-medium mt-0.5">
                Shift {payload.report.shift}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-brand-50 p-3 rounded-xl">
              <div className="text-brand-700 font-medium">Total Produksi</div>
              <div className="font-mono tabular-nums text-xl font-bold text-slate-900 mt-1">
                {payload.report.produksi.toLocaleString('id-ID')} m³
              </div>
              <div className="font-mono tabular-nums text-[11px] text-slate-600 mt-0.5">
                {payload.report.meterAwal} → {payload.report.meterAkhir}
              </div>
            </div>
            <div className="bg-slate-50 p-3 rounded-xl">
              <div className="text-slate-600 font-medium">Kualitas Air</div>
              <div className="font-mono tabular-nums text-xs font-semibold text-slate-900 mt-1.5 space-y-1">
                <div>pH: {payload.report.ph}</div>
                <div>NTU: {payload.report.ntu}</div>
                <div>Klor: {payload.report.klor}</div>
              </div>
            </div>
          </div>

          {payload.photoDataUrl && (
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <img
                src={payload.photoDataUrl}
                alt="Foto kualitas air"
                className="w-full h-44 object-cover"
              />
            </div>
          )}

          <div className="space-y-1.5 text-xs">
            <div className="font-semibold text-slate-800">Kondisi Instalasi</div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl px-3">
              {payload.report.instalasi.map((item) => (
                <div
                  key={item.nama}
                  className="flex items-center justify-between py-2"
                >
                  <span className="text-slate-700">{item.nama}</span>
                  <span
                    className={`font-semibold ${
                      item.status === 'Normal'
                        ? 'text-emerald-700'
                        : item.status === 'Waspada'
                          ? 'text-amber-700'
                          : 'text-rose-700'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-50 rounded-xl p-3 text-xs text-slate-700">
            <span className="font-semibold text-slate-900">Catatan: </span>
            {payload.report.catatan || 'Operasional berjalan lancar.'}
          </div>
        </>
      )}
    </div>
  );
}
