import { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Camera, Loader2, Send, Share2, Wallet } from 'lucide-react';
import { OperationType, db, handleFirestoreError } from '@/src/lib/firebase';
import {
  clampString,
  formatMonthId,
  formatRp,
  formatShortDateId,
  generateDocId,
  generateShortCode,
  getCurrentMonthKey,
  matchesOperator,
} from '@/src/lib/format';
import {
  exportClaimsExcel,
  exportClaimsPdf,
  exportReportsExcel,
  exportReportsPdf,
} from '@/src/lib/exportUtils';
import { ExportButtons } from '@/src/components/ExportButtons';
import { fetchRealTimePhoto } from '@/src/lib/mediaStore';
import { parseReportQuality } from '@/src/lib/reportQuality';
import {
  LIMITS,
  type DailyReport,
  type IncentiveClaim,
  type WorkOrder,
} from '@/src/types/pamdes';
import { PhotoPreviewModal } from '@/src/components/PhotoPreviewModal';
import type { ToastType } from '@/src/components/Toast';

interface OperatorInsentifTabProps {
  uid: string;
  employeeId: string;
  petugasName: string;
  utilityName?: string;
  tasks: WorkOrder[];
  claims: IncentiveClaim[];
  reports: DailyReport[];
  onExportWa: (report: DailyReport, photoDataUrl: string | null) => Promise<void>;
  onToast: (msg: string, type?: ToastType) => void;
}

export function OperatorInsentifTab({
  uid,
  employeeId,
  petugasName,
  utilityName,
  tasks,
  claims,
  reports,
  onExportWa,
  onToast,
}: OperatorInsentifTabProps) {
  const [subTab, setSubTab] = useState<'klaim' | 'laporan'>('klaim');
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey());
  const [claimNote, setClaimNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<{ id: string; title: string } | null>(null);

  const claimableTasks = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.status === 'Tervalidasi' &&
          t.operatorId === uid &&
          matchesOperator(t, employeeId, petugasName) &&
          !t.claimId &&
          t.tanggal.startsWith(monthKey)
      ),
    [tasks, uid, employeeId, petugasName, monthKey]
  );

  const totalClaimable = useMemo(
    () => claimableTasks.reduce((sum, t) => sum + (Number(t.insentif) || 0), 0),
    [claimableTasks]
  );

  const handleSubmitClaim = async () => {
    if (claimableTasks.length === 0) {
      return onToast('Tidak ada tugas tervalidasi yang bisa diklaim pada bulan ini.', 'info');
    }
    const limitedTasks = claimableTasks.slice(0, LIMITS.CLAIM_TASKS_MAX);
    const taskIds = limitedTasks.map((t) => t.id);
    const totalAmount = Math.round(
      limitedTasks.reduce((sum, t) => sum + (Number(t.insentif) || 0), 0)
    );
    const claimId = generateDocId('CLM');
    const claimCode = generateShortCode('CLM');

    setSubmitting(true);
    try {
      await setDoc(doc(db, 'incentiveClaims', claimId), {
        claimCode,
        monthKey,
        ownerId: uid,
        employeeId,
        petugasName: clampString(petugasName, LIMITS.DISPLAY_NAME_MAX),
        taskCount: limitedTasks.length,
        totalAmount,
        taskIds,
        status: 'Menunggu ACC',
        note: clampString(claimNote, LIMITS.CLAIM_NOTE_MAX),
        adminNote: '',
        reviewedBy: '',
        reviewedAt: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await Promise.all(
        taskIds.map((taskId) =>
          updateDoc(doc(db, 'tasks', taskId), {
            claimId,
            updatedAt: serverTimestamp(),
          })
        )
      );

      setClaimNote('');
      onToast(`Klaim ${claimCode} (${formatRp(totalAmount)}) diajukan untuk ACC Admin!`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `incentiveClaims/${claimId}`);
    } finally {
      setSubmitting(false);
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
          <h2 className="text-lg font-bold text-slate-900">Insentif & Riwayat</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Klaim insentif bulanan Anda dan riwayat laporan harian.
          </p>
        </div>
        <ExportButtons
          onExcel={() => {
            if (subTab === 'klaim') {
              exportClaimsExcel(claims);
              onToast('Rekap klaim Excel (.xlsx) diunduh.');
            } else {
              exportReportsExcel(reports);
              onToast('Riwayat laporan Excel (.xlsx) diunduh.');
            }
          }}
          onPdf={() => {
            if (subTab === 'klaim') {
              exportClaimsPdf(claims, petugasName, utilityName);
              onToast('Rekap klaim PDF diunduh.');
            } else {
              exportReportsPdf(reports, petugasName, utilityName);
              onToast('Riwayat laporan PDF diunduh.');
            }
          }}
        />
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
        <button
          type="button"
          onClick={() => setSubTab('klaim')}
          className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold ${
            subTab === 'klaim' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Klaim Bulanan
        </button>
        <button
          type="button"
          onClick={() => setSubTab('laporan')}
          className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold ${
            subTab === 'laporan' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Riwayat Laporan ({reports.length})
        </button>
      </div>

      {subTab === 'klaim' ? (
        <div className="space-y-4">
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Wallet className="w-4 h-4 text-brand-600" />
                <span>Ajukan Klaim Bulanan</span>
              </div>
              <input
                type="month"
                value={monthKey}
                onChange={(e) => setMonthKey(e.target.value)}
                className="min-h-[36px] px-2 rounded-lg border border-slate-200 text-xs font-mono"
              />
            </div>

            <div className="bg-brand-50 rounded-xl p-3.5 flex items-center justify-between">
              <div>
                <div className="text-xs text-brand-800">
                  Siap Klaim · {formatMonthId(monthKey)}
                </div>
                <div className="text-[11px] text-brand-700 mt-0.5">
                  {claimableTasks.length} tugas tervalidasi
                </div>
              </div>
              <div className="font-mono tabular-nums text-xl font-bold text-brand-900">
                {formatRp(totalClaimable)}
              </div>
            </div>

            <input
              type="text"
              value={claimNote}
              maxLength={LIMITS.CLAIM_NOTE_MAX}
              onChange={(e) => setClaimNote(e.target.value)}
              placeholder="Catatan pengajuan (opsional)..."
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
            />

            <button
              type="button"
              disabled={submitting || claimableTasks.length === 0}
              onClick={() => void handleSubmitClaim()}
              className="w-full min-h-[46px] rounded-xl bg-brand-600 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>Ajukan Klaim ke Admin</span>
            </button>
          </section>

          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 text-sm font-bold text-slate-900">
              Status Klaim Insentif
            </div>
            {claims.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Belum ada pengajuan klaim insentif.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {claims.map((c) => (
                  <div key={c.id} className="p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-slate-500">
                        {c.claimCode} · {formatMonthId(c.monthKey)}
                      </span>
                      <span
                        className={`font-bold ${
                          c.status === 'Menunggu ACC'
                            ? 'text-amber-700'
                            : c.status === 'Disetujui'
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs text-slate-600">{c.taskCount} tugas</span>
                      <span className="font-mono font-bold text-slate-900">
                        {formatRp(c.totalAmount)}
                      </span>
                    </div>
                    {c.adminNote && (
                      <p className="text-xs text-slate-600 pt-1">Admin: {c.adminNote}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {reports.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Belum ada riwayat laporan harian.
            </div>
          ) : (
            reports.map((r) => {
              const parsed = parseReportQuality(r);
              return (
                <div key={r.id} className="p-4 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-mono text-slate-500">
                      {r.reportCode} · {formatShortDateId(r.tanggal)} · {r.shift}
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5 truncate">
                      {parsed.hasQualityFields
                        ? `${parsed.kejernihan || '-'} · Kapasitas ${parsed.kapasitas || '-'}`
                        : `${r.produksi.toLocaleString('id-ID')} m³`}
                    </div>
                  </div>
                <div className="flex items-center gap-2 shrink-0">
                  {r.photoId && (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewPhoto({
                          id: r.photoId,
                          title: `Foto Air · ${r.reportCode}`,
                        })
                      }
                      className="min-w-[36px] min-h-[36px] rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleReExportWa(r)}
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                  >
                    <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>WA</span>
                  </button>
                </div>
              </div>
              );
            })
          )}
        </div>
      )}

      <PhotoPreviewModal
        mediaId={previewPhoto?.id || null}
        title={previewPhoto?.title || ''}
        onClose={() => setPreviewPhoto(null)}
      />
    </div>
  );
}
