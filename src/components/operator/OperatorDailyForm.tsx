import { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  Camera,
  Droplets,
  History,
  Loader2,
  Save,
  Settings2,
  Share2,
  Trash2,
} from 'lucide-react';
import { OperationType, db, handleFirestoreError } from '@/src/lib/firebase';
import {
  clampString,
  formatMonthId,
  formatShortDateId,
  generateDocId,
  generateShortCode,
  getCurrentMonthKey,
  getTodayIsoDate,
} from '@/src/lib/format';
import { exportReportsExcel, exportReportsPdf } from '@/src/lib/exportUtils';
import { fetchRealTimePhoto, uploadRealTimePhoto } from '@/src/lib/mediaStore';
import {
  KAPASITAS_OPTIONS,
  KEJERNIHAN_OPTIONS,
  buildQualityInstalasi,
  getKapasitasBadgeClass,
  getKejernihanBadgeClass,
  parseReportQuality,
  type KapasitasOption,
  type KejernihanOption,
} from '@/src/lib/reportQuality';
import {
  DEFAULT_INSTALASI_UNITS,
  DEFAULT_SHIFTS,
  LIMITS,
  type AppSettings,
  type DailyReport,
  type InstallationItem,
  type InstallationStatus,
} from '@/src/types/pamdes';
import { CameraModal } from '@/src/components/CameraModal';
import { ExportButtons } from '@/src/components/ExportButtons';
import { PhotoPreviewModal } from '@/src/components/PhotoPreviewModal';
import type { ToastType } from '@/src/components/Toast';

interface OperatorDailyFormProps {
  uid: string;
  employeeId: string;
  petugasName: string;
  settings: AppSettings;
  reports: DailyReport[];
  onToast: (msg: string, type?: ToastType) => void;
  onExportWa: (report: DailyReport, photoDataUrl: string | null) => Promise<void>;
}

type HarianSubTab = 'input' | 'riwayat';
type PeriodFilter = 'all' | 'today' | 'month';

export function OperatorDailyForm({
  uid,
  employeeId,
  petugasName,
  settings,
  reports,
  onToast,
  onExportWa,
}: OperatorDailyFormProps) {
  const units = settings.instalasiUnits?.length
    ? settings.instalasiUnits
    : DEFAULT_INSTALASI_UNITS;
  const shiftList = settings.shifts?.length ? settings.shifts : DEFAULT_SHIFTS;

  const today = getTodayIsoDate();
  const currentMonth = getCurrentMonthKey();

  const [subTab, setSubTab] = useState<HarianSubTab>('input');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('all');
  const [filterMonth, setFilterMonth] = useState(currentMonth);
  const [previewPhoto, setPreviewPhoto] = useState<{ id: string; title: string } | null>(null);

  const [shift, setShift] = useState(shiftList[0]?.label || 'Pagi');
  const [kejernihan, setKejernihan] = useState<KejernihanOption>('Jernih');
  const [kapasitas, setKapasitas] = useState<KapasitasOption>('Cukup');
  const [catatan, setCatatan] = useState('');
  const [statuses, setStatuses] = useState<Record<string, InstallationStatus>>({});
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [submitting, setSubmitting] = useState<'save' | 'wa' | null>(null);

  useEffect(() => {
    setStatuses((prev) => {
      const next: Record<string, InstallationStatus> = {};
      units.forEach((u) => {
        next[u] = prev[u] || 'Normal';
      });
      return next;
    });
  }, [units]);


  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (periodFilter === 'today') return r.tanggal === today;
      if (periodFilter === 'month') return r.tanggal.startsWith(filterMonth);
      return true;
    });
  }, [reports, periodFilter, today, filterMonth]);

  const periodSubtitle =
    periodFilter === 'today'
      ? `Hari ini (${formatShortDateId(today)})`
      : periodFilter === 'month'
        ? formatMonthId(filterMonth)
        : `Semua Riwayat · ${petugasName}`;

  const handleSave = async (exportWa: boolean) => {
    if (!photoDataUrl) {
      return onToast('Ambil foto kualitas air real-time terlebih dahulu.', 'error');
    }

    const unitItems: InstallationItem[] = units
      .slice(0, LIMITS.INSTALASI_MAX - 2)
      .map((nama) => ({
        nama: clampString(nama, LIMITS.INSTALASI_NAME_MAX),
        status: statuses[nama] || 'Normal',
      }));
    const instalasi = buildQualityInstalasi(kejernihan, kapasitas, unitItems, LIMITS.INSTALASI_MAX);
    const hasAlert = instalasi.some((i) => i.status !== 'Normal');
    const docId = generateDocId('LAP');
    const reportCode = generateShortCode('LAP');

    setSubmitting(exportWa ? 'wa' : 'save');
    try {
      const photoId = await uploadRealTimePhoto(uid, 'report', photoDataUrl);

      const payload = {
        reportCode,
        tanggal: today,
        shift: clampString(shift, 60),
        ownerId: uid,
        employeeId,
        petugasName: clampString(petugasName, LIMITS.DISPLAY_NAME_MAX),
        meterAwal: 0,
        meterAkhir: 0,
        produksi: 0,
        ph: 0,
        ntu: 0,
        klor: 0,
        instalasi,
        hasAlert,
        catatan: clampString(catatan, LIMITS.NOTE_MAX),
        photoId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'reports', docId), payload);

      const savedReport: DailyReport = {
        id: docId,
        ...payload,
        createdAt: undefined,
        updatedAt: undefined,
      };

      if (exportWa) {
        try {
          await onExportWa(savedReport, photoDataUrl);
          onToast('Laporan tersimpan! Silakan bagikan atau unduh kartu WA.');
        } catch {
          onToast('Laporan tersimpan, tetapi kartu WA gagal dibuat.', 'info');
        }
      } else {
        onToast('Laporan harian tersimpan real-time.');
      }

      setKejernihan('Jernih');
      setKapasitas('Cukup');
      setCatatan('');
      setPhotoDataUrl(null);
      const reset: Record<string, InstallationStatus> = {};
      units.forEach((u) => {
        reset[u] = 'Normal';
      });
      setStatuses(reset);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `reports/${docId}`);
    } finally {
      setSubmitting(null);
    }
  };

  const handleReExportWa = async (report: DailyReport) => {
    try {
      const photoUrl = report.photoId ? await fetchRealTimePhoto(report.photoId) : null;
      await onExportWa(report, photoUrl);
    } catch {
      onToast('Gagal membuat kartu WA.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Laporan Harian</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {formatShortDateId(today)} · {petugasName}
          </p>
        </div>

        {subTab === 'riwayat' && (
          <ExportButtons
            onExcel={() => {
              exportReportsExcel(filteredReports, periodFilter === 'month' ? filterMonth : today);
              onToast('Riwayat laporan Excel (.xlsx) diunduh.');
            }}
            onPdf={() => {
              exportReportsPdf(filteredReports, periodSubtitle, settings.utilityName);
              onToast('Riwayat laporan PDF diunduh.');
            }}
          />
        )}
      </div>

      {/* Sub-tabs: Input | Riwayat */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl no-print">
        <button
          type="button"
          onClick={() => setSubTab('input')}
          className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
            subTab === 'input' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Input Laporan
        </button>
        <button
          type="button"
          onClick={() => setSubTab('riwayat')}
          className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
            subTab === 'riwayat' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Riwayat ({reports.length})</span>
        </button>
      </div>

      {subTab === 'input' ? (
        <div className="space-y-4">
          {/* Produksi & Kualitas Air */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Droplets className="w-4 h-4 text-brand-600" />
              <span>Produksi & Kualitas Air</span>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600">Shift</label>
              <select
                value={shift}
                onChange={(e) => setShift(e.target.value)}
                className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium"
              >
                {shiftList.map((s) => (
                  <option key={s.label} value={s.label}>
                    {s.label} ({s.start}-{s.end})
                  </option>
                ))}
              </select>
            </div>

            {/* Kejernihan */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-600 block">Kejernihan Air</span>
              <div className="grid grid-cols-3 gap-2">
                {KEJERNIHAN_OPTIONS.map((opt) => {
                  const active = kejernihan === opt;
                  const activeCls =
                    opt === 'Keruh'
                      ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                      : opt === 'Sedikit Keruh'
                        ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                        : 'bg-emerald-600 text-white border-emerald-600 shadow-sm';
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setKejernihan(opt)}
                      className={`min-h-[46px] px-2 rounded-xl border text-xs font-bold transition-all active:scale-[0.98] ${
                        active
                          ? activeCls
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Kapasitas */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-600 block">Kapasitas Air</span>
              <div className="grid grid-cols-2 gap-2.5">
                {KAPASITAS_OPTIONS.map((opt) => {
                  const active = kapasitas === opt;
                  const activeCls =
                    opt === 'Kurang'
                      ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                      : 'bg-emerald-600 text-white border-emerald-600 shadow-sm';
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setKapasitas(opt)}
                      className={`min-h-[46px] px-3 rounded-xl border text-sm font-bold transition-all active:scale-[0.98] ${
                        active
                          ? activeCls
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Real-time Camera Only */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-600 block">
                Foto Kualitas Air (Kamera Real-Time)
              </span>
              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                className="w-full min-h-[46px] px-4 rounded-xl border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-800 text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Camera className="w-4 h-4" />
                <span>{photoDataUrl ? 'Ambil Ulang Foto Air' : 'Ambil Foto Real-Time'}</span>
              </button>

              {photoDataUrl && (
                <div className="relative w-full max-w-[300px] mx-auto aspect-[4/5] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                  <img
                    src={photoDataUrl}
                    alt="Foto kualitas air"
                    className="w-full h-full object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setPhotoDataUrl(null)}
                    aria-label="Hapus foto"
                    className="absolute top-2 right-2 min-w-[36px] min-h-[36px] rounded-lg bg-slate-900/80 text-white flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Checklist Instalasi */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Settings2 className="w-4 h-4 text-brand-600" />
              <span>Kondisi Instalasi</span>
            </div>

            <div className="divide-y divide-slate-100">
              {units.map((unit) => {
                const val = statuses[unit] || 'Normal';
                return (
                  <div key={unit} className="py-2.5 flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-medium text-slate-700">{unit}</span>
                    <select
                      value={val}
                      onChange={(e) =>
                        setStatuses((p) => ({ ...p, [unit]: e.target.value as InstallationStatus }))
                      }
                      className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-semibold ${
                        val === 'Normal'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : val === 'Waspada'
                            ? 'bg-amber-50 border-amber-200 text-amber-800'
                            : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      <option value="Normal">Normal</option>
                      <option value="Waspada">Waspada</option>
                      <option value="Rusak">Rusak</option>
                    </select>
                  </div>
                );
              })}
            </div>

            <textarea
              rows={2}
              value={catatan}
              maxLength={LIMITS.NOTE_MAX}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Catatan tambahan operasional..."
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm resize-none"
            />
          </section>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={submitting !== null}
              onClick={() => void handleSave(true)}
              className="w-full min-h-[48px] rounded-2xl bg-emerald-600 text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-[0.99]"
            >
              {submitting === 'wa' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
              <span>Simpan & Buat Kartu WA</span>
            </button>
            <button
              type="button"
              disabled={submitting !== null}
              onClick={() => void handleSave(false)}
              className="w-full min-h-[46px] rounded-2xl bg-brand-600 text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-[0.99]"
            >
              {submitting === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Simpan Laporan Saja</span>
            </button>
          </div>
        </div>
      ) : (
        /* ==================== RIWAYAT LAPORAN OPERATOR ==================== */
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2.5 no-print">
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  ['all', 'Semua'],
                  ['today', 'Hari Ini'],
                  ['month', 'Per Bulan'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPeriodFilter(mode)}
                  className={`min-h-[34px] rounded-lg text-xs font-semibold transition-colors ${
                    periodFilter === mode ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {periodFilter === 'month' && (
              <input
                type="month"
                value={filterMonth}
                onChange={(e) => setFilterMonth(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 font-mono text-xs"
              />
            )}
          </div>

          {filteredReports.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
              Belum ada riwayat laporan pada filter ini.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReports.map((r) => {
                const parsed = parseReportQuality(r);
                return (
                  <article key={r.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {r.reportCode} · {formatShortDateId(r.tanggal)} · Shift {r.shift}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                          r.hasAlert
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {r.hasAlert ? 'Perlu Perhatian' : 'Normal'}
                      </span>
                    </div>

                    {parsed.hasQualityFields ? (
                      <div className="grid grid-cols-2 gap-2">
                        <div className={`rounded-xl border px-3 py-2 ${getKejernihanBadgeClass(parsed.kejernihan)}`}>
                          <div className="text-[10px] font-medium opacity-80">Kejernihan</div>
                          <div className="text-sm font-bold mt-0.5">{parsed.kejernihan || '-'}</div>
                        </div>
                        <div className={`rounded-xl border px-3 py-2 ${getKapasitasBadgeClass(parsed.kapasitas)}`}>
                          <div className="text-[10px] font-medium opacity-80">Kapasitas</div>
                          <div className="text-sm font-bold mt-0.5">{parsed.kapasitas || '-'}</div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-600 bg-slate-50 rounded-xl px-3 py-2">
                        <span className="font-bold text-slate-900">{r.produksi.toLocaleString('id-ID')} m³</span>
                        <span>pH {r.ph}</span>
                        <span>NTU {r.ntu}</span>
                        <span>Klor {r.klor}</span>
                      </div>
                    )}

                    {r.catatan && <p className="text-xs text-slate-600">{r.catatan}</p>}

                  <div className="flex items-center gap-2 pt-0.5">
                    {r.photoId && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewPhoto({
                            id: r.photoId,
                            title: `Foto Kualitas Air · ${r.reportCode}`,
                          })
                        }
                        className="min-h-[34px] px-3 rounded-lg bg-brand-50 text-brand-700 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>Foto</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleReExportWa(r)}
                      className="min-h-[34px] px-3 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Kartu WA</span>
                    </button>
                  </div>
                </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      <CameraModal
        isOpen={cameraOpen}
        title="Foto Kualitas Air (Real-Time)"
        defaultFacingMode="environment"
        allowGallery={false}
        watermarkLabel={`${petugasName} · Shift ${shift}`}
        onClose={() => setCameraOpen(false)}
        onCapture={(url) => {
          setPhotoDataUrl(url);
          setCameraOpen(false);
          onToast('Foto kualitas air berhasil diambil.');
        }}
      />

      <PhotoPreviewModal
        mediaId={previewPhoto?.id || null}
        title={previewPhoto?.title || ''}
        onClose={() => setPreviewPhoto(null)}
      />
    </div>
  );
}
