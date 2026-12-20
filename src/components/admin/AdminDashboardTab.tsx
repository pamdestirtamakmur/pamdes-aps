import { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Camera,
  Clock,
  Droplets,
  Loader2,
  Package,
  Pencil,
  Share2,
  Trash2,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatMonthId,
  formatRp,
  formatShortDateId,
  getCurrentMonthKey,
  getTodayIsoDate,
} from '@/src/lib/format';
import { exportReportsExcel, exportReportsPdf } from '@/src/lib/exportUtils';
import { OperationType, db, handleFirestoreError } from '@/src/lib/firebase';
import { fetchRealTimePhoto } from '@/src/lib/mediaStore';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { ExportButtons } from '@/src/components/ExportButtons';
import { PhotoPreviewModal } from '@/src/components/PhotoPreviewModal';
import type { ToastType } from '@/src/components/Toast';
import {
  LIMITS,
  type AdminTab,
  type DailyReport,
  type Employee,
  type IncentiveClaim,
  type InstallationItem,
  type InstallationStatus,
  type InventoryItem,
  type WorkOrder,
} from '@/src/types/pamdes';

interface AdminDashboardTabProps {
  utilityName: string;
  employees: Employee[];
  reports: DailyReport[];
  tasks: WorkOrder[];
  inventory: InventoryItem[];
  claims: IncentiveClaim[];
  loading: boolean;
  onNavigate: (tab: AdminTab) => void;
  onExportWa: (report: DailyReport, photoDataUrl: string | null) => Promise<void>;
  onToast: (msg: string, type?: ToastType) => void;
}

type DashSubTab = 'ringkasan' | 'riwayat';
type ReportPeriodMode = 'today' | 'month' | 'range' | 'all';

export function AdminDashboardTab({
  utilityName,
  employees,
  reports,
  tasks,
  inventory,
  claims,
  loading,
  onNavigate,
  onExportWa,
  onToast,
}: AdminDashboardTabProps) {
  const today = getTodayIsoDate();
  const currentMonth = getCurrentMonthKey();

  const [subTab, setSubTab] = useState<DashSubTab>('ringkasan');

  // Riwayat Laporan filters
  const [periodMode, setPeriodMode] = useState<ReportPeriodMode>('today');
  const [reportMonth, setReportMonth] = useState(currentMonth);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [selectedEmpFilter, setSelectedEmpFilter] = useState('ALL');
  const [alertFilter, setAlertFilter] = useState<'ALL' | 'NORMAL' | 'ALERT'>('ALL');
  const [previewPhoto, setPreviewPhoto] = useState<{ id: string; title: string } | null>(null);

  // Edit & delete report state
  const [editReport, setEditReport] = useState<DailyReport | null>(null);
  const [editShift, setEditShift] = useState('');
  const [editMeterAwal, setEditMeterAwal] = useState('0');
  const [editMeterAkhir, setEditMeterAkhir] = useState('0');
  const [editPh, setEditPh] = useState('7.0');
  const [editNtu, setEditNtu] = useState('1.0');
  const [editKlor, setEditKlor] = useState('0.3');
  const [editCatatan, setEditCatatan] = useState('');
  const [editInstalasi, setEditInstalasi] = useState<InstallationItem[]>([]);
  const [savingReport, setSavingReport] = useState(false);

  const [deleteReport, setDeleteReport] = useState<DailyReport | null>(null);
  const [deletingReport, setDeletingReport] = useState(false);

  const stats = useMemo(() => {
    const todayReports = reports.filter((r) => r.tanggal === today);
    const totalProduksi = todayReports.reduce((sum, r) => sum + (Number(r.produksi) || 0), 0);
    const pendingWO = tasks.filter((t) => t.status === 'Menunggu').length;
    const readyValidate = tasks.filter((t) => t.status === 'Selesai').length;
    const pendingClaims = claims.filter((c) => c.status === 'Menunggu ACC');
    const pendingClaimTotal = pendingClaims.reduce((s, c) => s + (Number(c.totalAmount) || 0), 0);
    const lowStock = inventory.filter((i) => i.stock <= i.minStock);

    const instAlerts: string[] = [];
    todayReports.forEach((r) => {
      (r.instalasi || []).forEach((inst) => {
        if (inst.status === 'Waspada' || inst.status === 'Rusak') {
          instAlerts.push(`${inst.nama} (${inst.status} · ${r.shift})`);
        }
      });
    });

    return {
      totalProduksi: Number(totalProduksi.toFixed(1)),
      todayReportCount: todayReports.length,
      pendingWO,
      readyValidate,
      pendingClaimsCount: pendingClaims.length,
      pendingClaimTotal,
      lowStock,
      instAlerts,
    };
  }, [reports, tasks, inventory, claims, today]);

  const chartData = useMemo(() => {
    const days: { label: string; produksi: number }[] = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const label = d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric' });
      const sum = reports
        .filter((r) => r.tanggal === iso)
        .reduce((acc, r) => acc + (Number(r.produksi) || 0), 0);
      days.push({ label, produksi: Number(sum.toFixed(1)) });
    }
    return days;
  }, [reports]);

  // Unique employee filter options for Riwayat Laporan
  const employeeFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    employees.forEach((e) => map.set(e.id, e.name));
    reports.forEach((r) => {
      const key = r.employeeId || `NAME:${r.petugasName}`;
      if (!map.has(key)) map.set(key, r.petugasName);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [employees, reports]);

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (periodMode === 'today') {
        if (r.tanggal !== today) return false;
      } else if (periodMode === 'month') {
        if (!r.tanggal.startsWith(reportMonth)) return false;
      } else if (periodMode === 'range') {
        if (startDate && r.tanggal < startDate) return false;
        if (endDate && r.tanggal > endDate) return false;
      }

      if (selectedEmpFilter !== 'ALL') {
        if (selectedEmpFilter.startsWith('NAME:')) {
          if (r.petugasName !== selectedEmpFilter.slice(5)) return false;
        } else {
          const matchedEmp = employees.find((e) => e.id === selectedEmpFilter);
          const matchById = r.employeeId === selectedEmpFilter;
          const matchByName =
            !r.employeeId &&
            matchedEmp &&
            r.petugasName.toLowerCase() === matchedEmp.name.toLowerCase();
          if (!matchById && !matchByName) return false;
        }
      }

      if (alertFilter === 'NORMAL' && r.hasAlert) return false;
      if (alertFilter === 'ALERT' && !r.hasAlert) return false;

      return true;
    });
  }, [reports, periodMode, today, reportMonth, startDate, endDate, selectedEmpFilter, alertFilter, employees]);

  const historySummary = useMemo(() => {
    const count = filteredReports.length;
    const totalProd = Number(
      filteredReports.reduce((s, r) => s + (Number(r.produksi) || 0), 0).toFixed(1)
    );
    const avgPh =
      count > 0
        ? (filteredReports.reduce((s, r) => s + (Number(r.ph) || 0), 0) / count).toFixed(1)
        : '-';
    const alertCount = filteredReports.filter((r) => r.hasAlert).length;
    return { count, totalProd, avgPh, alertCount };
  }, [filteredReports]);

  const periodLabel =
    periodMode === 'today'
      ? `Hari ini (${formatShortDateId(today)})`
      : periodMode === 'month'
        ? formatMonthId(reportMonth)
        : periodMode === 'range'
          ? `${startDate ? formatShortDateId(startDate) : 'Awal'} – ${endDate ? formatShortDateId(endDate) : 'Akhir'}`
          : 'Semua Periode';

  const handleReExportWa = async (report: DailyReport) => {
    try {
      const photoUrl = report.photoId ? await fetchRealTimePhoto(report.photoId) : null;
      await onExportWa(report, photoUrl);
      onToast('Gambar laporan WA berhasil diunduh.');
    } catch {
      onToast('Gagal mengekspor gambar WA.', 'error');
    }
  };

  const openEditReport = (r: DailyReport) => {
    setEditReport(r);
    setEditShift(r.shift);
    setEditMeterAwal(String(r.meterAwal));
    setEditMeterAkhir(String(r.meterAkhir));
    setEditPh(String(r.ph));
    setEditNtu(String(r.ntu));
    setEditKlor(String(r.klor));
    setEditCatatan(r.catatan || '');
    setEditInstalasi(r.instalasi ? r.instalasi.map((i) => ({ ...i })) : []);
  };

  const handleSaveReportEdit = async () => {
    if (!editReport) return;
    const awal = Math.max(0, Number(editMeterAwal) || 0);
    const akhir = Math.max(0, Number(editMeterAkhir) || 0);
    if (akhir < awal) {
      return onToast('Meter Akhir tidak boleh lebih kecil dari Meter Awal.', 'error');
    }
    const produksi = Number((akhir - awal).toFixed(2));
    const hasAlert = editInstalasi.some((i) => i.status !== 'Normal');

    setSavingReport(true);
    try {
      await updateDoc(doc(db, 'reports', editReport.id), {
        shift: (editShift.trim() || editReport.shift).slice(0, 60),
        meterAwal: awal,
        meterAkhir: akhir,
        produksi,
        ph: Math.min(14, Math.max(0, Number(editPh) || 0)),
        ntu: Math.min(10000, Math.max(0, Number(editNtu) || 0)),
        klor: Math.min(100, Math.max(0, Number(editKlor) || 0)),
        instalasi: editInstalasi.length > 0 ? editInstalasi : editReport.instalasi,
        hasAlert,
        catatan: editCatatan.trim().slice(0, LIMITS.NOTE_MAX),
        updatedAt: serverTimestamp(),
      });
      onToast(`Laporan ${editReport.reportCode} berhasil diperbarui.`);
      setEditReport(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reports/${editReport.id}`);
    } finally {
      setSavingReport(false);
    }
  };

  const handleConfirmDeleteReport = async () => {
    if (!deleteReport) return;
    setDeletingReport(true);
    try {
      await deleteDoc(doc(db, 'reports', deleteReport.id));
      onToast(`Laporan ${deleteReport.reportCode} berhasil dihapus.`);
      setDeleteReport(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `reports/${deleteReport.id}`);
    } finally {
      setDeletingReport(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {subTab === 'ringkasan' ? 'Ringkasan Admin' : 'Riwayat Laporan Harian'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {subTab === 'ringkasan'
              ? 'Pantau produksi air, tugas lapangan, stok barang, dan pengajuan klaim insentif.'
              : 'Pantau seluruh riwayat produksi, kualitas air, kondisi alat, dan dokumentasi foto.'}
          </p>
        </div>

        {subTab === 'riwayat' && (
          <ExportButtons
            onExcel={() => {
              exportReportsExcel(filteredReports, periodMode === 'month' ? reportMonth : today);
              onToast('Laporan harian Excel (.xlsx) berhasil diunduh.');
            }}
            onPdf={() => {
              exportReportsPdf(filteredReports, periodLabel, utilityName);
              onToast('Laporan harian PDF berhasil diunduh.');
            }}
          />
        )}
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl no-print">
        <button
          type="button"
          onClick={() => setSubTab('ringkasan')}
          className={`flex-1 min-h-[38px] px-2 rounded-lg text-xs font-semibold transition-colors ${
            subTab === 'ringkasan' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Ringkasan
        </button>
        <button
          type="button"
          onClick={() => setSubTab('riwayat')}
          className={`flex-1 min-h-[38px] px-2 rounded-lg text-xs font-semibold transition-colors ${
            subTab === 'riwayat' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Riwayat Laporan ({reports.length})
        </button>
      </div>

      {subTab === 'ringkasan' ? (
        <div className="space-y-4">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setSubTab('riwayat')}
              className="text-left bg-white border border-slate-200 hover:border-brand-300 rounded-2xl p-4 space-y-1 transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>Produksi Hari Ini</span>
                <Droplets className="w-4 h-4 text-brand-600" />
              </div>
              <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-slate-900">
                {loading ? '—' : stats.totalProduksi.toLocaleString('id-ID')}
                <span className="text-xs font-sans font-medium text-slate-500 ml-1">m³</span>
              </div>
              <div className="text-[11px] text-brand-700 font-semibold">
                {stats.todayReportCount} laporan masuk →
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('tugas')}
              className="text-left bg-white border border-slate-200 hover:border-brand-300 rounded-2xl p-4 space-y-1 transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>Siap Validasi</span>
                <Wrench className="w-4 h-4 text-brand-600" />
              </div>
              <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-brand-700">
                {loading ? '—' : stats.readyValidate}
                <span className="text-xs font-sans font-medium text-slate-500 ml-1">
                  WO ({stats.pendingWO} antre)
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('tugas')}
              className="text-left bg-white border border-slate-200 hover:border-amber-300 rounded-2xl p-4 space-y-1 transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>Klaim Insentif</span>
                <Wallet className="w-4 h-4 text-amber-600" />
              </div>
              <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-amber-700">
                {loading ? '—' : stats.pendingClaimsCount}
                <span className="text-xs font-sans font-medium text-slate-500 ml-1">ACC</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('stok')}
              className="text-left bg-white border border-slate-200 hover:border-rose-300 rounded-2xl p-4 space-y-1 transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>Stok Menipis</span>
                <Package
                  className={`w-4 h-4 ${stats.lowStock.length > 0 ? 'text-rose-600' : 'text-emerald-600'}`}
                />
              </div>
              <div
                className={`font-mono tabular-nums text-xl sm:text-2xl font-bold ${
                  stats.lowStock.length > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {loading ? '—' : stats.lowStock.length}
                <span className="text-xs font-sans font-medium text-slate-500 ml-1">item</span>
              </div>
            </button>
          </div>

          {/* Actionable Alerts */}
          {stats.instAlerts.length > 0 && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 flex items-start gap-3 text-xs text-rose-900">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Peringatan Instalasi Hari Ini</div>
                <p className="mt-0.5">{stats.instAlerts.join(' · ')}</p>
              </div>
            </div>
          )}

          {stats.lowStock.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-start justify-between gap-3 text-xs text-amber-900">
              <div className="flex items-start gap-2.5">
                <Package className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Stok Barang Perlu Restock</div>
                  <p className="mt-0.5">
                    {stats.lowStock
                      .slice(0, 4)
                      .map((i) => `${i.name} (${i.stock} ${i.unit})`)
                      .join(' · ')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('stok')}
                className="font-bold text-amber-800 whitespace-nowrap inline-flex items-center gap-1 shrink-0"
              >
                <span>Cek</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {stats.pendingClaimsCount > 0 && (
            <div className="bg-brand-50 border border-brand-200 rounded-2xl p-3.5 flex items-center justify-between gap-3 text-xs text-brand-900">
              <div className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-brand-700 shrink-0" />
                <span>
                  <strong>{stats.pendingClaimsCount} klaim insentif</strong> menunggu ACC (
                  <span className="font-mono tabular-nums font-bold">
                    {formatRp(stats.pendingClaimTotal)}
                  </span>
                  )
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tugas')}
                className="font-bold text-brand-800 whitespace-nowrap inline-flex items-center gap-1 shrink-0"
              >
                <span>Tinjau</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 7-Day Production Chart */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Produksi Air 7 Hari Terakhir</h3>
              <p className="text-xs text-slate-500 mt-0.5">Akumulasi kubikasi produksi harian (m³)</p>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val) => [`${Number(val).toLocaleString('id-ID')} m³`, 'Produksi']}
                    contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                  />
                  <Bar dataKey="produksi" fill="#0891b2" radius={[6, 6, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Preview Laporan Terbaru */}
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Laporan Harian Terbaru</h3>
              <button
                type="button"
                onClick={() => setSubTab('riwayat')}
                className="text-xs font-semibold text-brand-700 inline-flex items-center gap-1"
              >
                <span>Pantau Semua</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {reports.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Belum ada laporan harian yang dikirim.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {reports.slice(0, 4).map((r) => (
                  <div key={r.id} className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{r.petugasName}</div>
                      <div className="text-slate-500">
                        {formatShortDateId(r.tanggal)} · Shift {r.shift} · pH {r.ph}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono tabular-nums font-bold text-slate-900">
                        {r.produksi.toLocaleString('id-ID')} m³
                      </div>
                      <div
                        className={`text-[10px] font-bold ${
                          r.hasAlert ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {r.hasAlert ? 'Peringatan' : 'Normal'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* ==================== RIWAYAT LAPORAN HARIAN ==================== */
        <div className="space-y-3">
          {/* Filters */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-3 no-print">
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  ['today', 'Hari Ini'],
                  ['month', 'Bulan'],
                  ['range', 'Range'],
                  ['all', 'Semua'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPeriodMode(mode)}
                  className={`min-h-[34px] px-1.5 rounded-lg text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors ${
                    periodMode === mode
                      ? 'bg-white text-brand-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              {periodMode === 'today' && (
                <div className="sm:col-span-5 min-h-[40px] px-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center text-xs font-semibold text-slate-700">
                  <Calendar className="w-4 h-4 text-brand-600 mr-2 shrink-0" />
                  <span>{formatShortDateId(today)}</span>
                </div>
              )}

              {periodMode === 'month' && (
                <div className="sm:col-span-5">
                  <input
                    type="month"
                    aria-label="Pilih bulan laporan"
                    value={reportMonth}
                    onChange={(e) => setReportMonth(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-sm font-mono"
                  />
                </div>
              )}

              {periodMode === 'range' && (
                <>
                  <div className="sm:col-span-3">
                    <input
                      type="date"
                      aria-label="Dari tanggal"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="date"
                      aria-label="Sampai tanggal"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                  </div>
                </>
              )}

              {periodMode === 'all' && (
                <div className="sm:col-span-5 min-h-[40px] px-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center text-xs font-semibold text-slate-600">
                  Menampilkan seluruh periode
                </div>
              )}

              <div className="sm:col-span-4">
                <select
                  aria-label="Filter petugas"
                  value={selectedEmpFilter}
                  onChange={(e) => setSelectedEmpFilter(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800"
                >
                  <option value="ALL">Semua Petugas</option>
                  {employeeFilterOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3">
                <select
                  aria-label="Filter kondisi instalasi"
                  value={alertFilter}
                  onChange={(e) => setAlertFilter(e.target.value as 'ALL' | 'NORMAL' | 'ALERT')}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800"
                >
                  <option value="ALL">Semua Status</option>
                  <option value="NORMAL">Normal</option>
                  <option value="ALERT">Ada Peringatan</option>
                </select>
              </div>
            </div>
          </div>

          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-white border border-slate-200 rounded-xl p-3 text-center">
              <div className="text-[11px] text-slate-500 font-medium">Total Laporan</div>
              <div className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                {historySummary.count}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3 text-center">
              <div className="text-[11px] text-slate-500 font-medium">Total Produksi</div>
              <div className="font-mono tabular-nums text-lg font-bold text-brand-700 mt-0.5">
                {historySummary.totalProd.toLocaleString('id-ID')} <span className="text-xs font-sans">m³</span>
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3 text-center">
              <div className="text-[11px] text-slate-500 font-medium">Rata-rata pH</div>
              <div className="font-mono tabular-nums text-lg font-bold text-emerald-700 mt-0.5">
                {historySummary.avgPh}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3 text-center">
              <div className="text-[11px] text-slate-500 font-medium">Peringatan Alat</div>
              <div
                className={`font-mono tabular-nums text-lg font-bold mt-0.5 ${
                  historySummary.alertCount > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {historySummary.alertCount}
              </div>
            </div>
          </div>

          {/* List Laporan */}
          {filteredReports.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
              Belum ada riwayat laporan harian pada filter ini.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReports.map((r) => {
                const alertItems = (r.instalasi || []).filter((i) => i.status !== 'Normal');
                return (
                  <article key={r.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-mono text-slate-500">
                          {r.reportCode} · {formatShortDateId(r.tanggal)} · Shift {r.shift}
                        </div>
                        <div className="text-sm font-bold text-slate-900 mt-0.5">{r.petugasName}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-bold shrink-0 ${
                          r.hasAlert
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {r.hasAlert ? 'Ada Peringatan' : 'Normal'}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-2 bg-slate-50 rounded-xl p-2.5 text-center">
                      <div>
                        <div className="text-[10px] text-slate-500">Produksi</div>
                        <div className="font-mono tabular-nums text-xs sm:text-sm font-bold text-brand-800">
                          {r.produksi.toLocaleString('id-ID')} m³
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">pH</div>
                        <div className="font-mono tabular-nums text-xs sm:text-sm font-bold text-slate-900">
                          {r.ph}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">NTU</div>
                        <div className="font-mono tabular-nums text-xs sm:text-sm font-bold text-slate-900">
                          {r.ntu}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Klor</div>
                        <div className="font-mono tabular-nums text-xs sm:text-sm font-bold text-slate-900">
                          {r.klor}
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-500 font-mono">
                      Meter: {r.meterAwal.toLocaleString('id-ID')} → {r.meterAkhir.toLocaleString('id-ID')} m³
                    </div>

                    {alertItems.length > 0 && (
                      <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                        <span className="font-bold">Kondisi perlu perhatian:</span>{' '}
                        {alertItems.map((i) => `${i.nama} (${i.status})`).join(', ')}
                      </div>
                    )}

                    {r.catatan && (
                      <p className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2">
                        {r.catatan}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1 no-print">
                      {r.photoId && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewPhoto({
                              id: r.photoId,
                              title: `Foto Kualitas Air · ${r.reportCode} (${r.petugasName})`,
                            })
                          }
                          className="min-h-[34px] px-3 rounded-lg bg-brand-50 text-brand-700 text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>Lihat Foto</span>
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

                      <div className="flex items-center gap-1 ml-auto">
                        <button
                          type="button"
                          onClick={() => openEditReport(r)}
                          className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteReport(r)}
                          aria-label={`Hapus laporan ${r.reportCode}`}
                          className="min-w-[34px] min-h-[34px] rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal Edit Laporan Harian */}
      {editReport && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 no-print">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-mono text-slate-500">
                  {editReport.reportCode} · {formatShortDateId(editReport.tanggal)}
                </div>
                <h3 className="text-base font-bold text-slate-900">Edit Laporan Harian</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditReport(null)}
                className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-600">Shift</label>
              <input
                type="text"
                value={editShift}
                onChange={(e) => setEditShift(e.target.value)}
                className="w-full mt-0.5 min-h-[40px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Meter Awal (m³)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editMeterAwal}
                  onChange={(e) => setEditMeterAwal(e.target.value)}
                  className="w-full mt-0.5 min-h-[40px] px-3 rounded-xl border border-slate-200 font-mono text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Meter Akhir (m³)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editMeterAkhir}
                  onChange={(e) => setEditMeterAkhir(e.target.value)}
                  className="w-full mt-0.5 min-h-[40px] px-3 rounded-xl border border-slate-200 font-mono text-sm"
                />
              </div>
            </div>

            <div className="text-xs bg-brand-50 border border-brand-100 rounded-xl px-3 py-2 flex justify-between">
              <span className="text-brand-800 font-medium">Produksi Otomatis</span>
              <span className="font-mono font-bold text-brand-900">
                {Math.max(0, Number(((Number(editMeterAkhir) || 0) - (Number(editMeterAwal) || 0)).toFixed(2)))} m³
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-slate-600">pH</label>
                <input
                  type="number"
                  step="0.1"
                  value={editPh}
                  onChange={(e) => setEditPh(e.target.value)}
                  className="w-full mt-0.5 min-h-[40px] px-2.5 rounded-xl border border-slate-200 font-mono text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">NTU</label>
                <input
                  type="number"
                  step="0.1"
                  value={editNtu}
                  onChange={(e) => setEditNtu(e.target.value)}
                  className="w-full mt-0.5 min-h-[40px] px-2.5 rounded-xl border border-slate-200 font-mono text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Klor</label>
                <input
                  type="number"
                  step="0.1"
                  value={editKlor}
                  onChange={(e) => setEditKlor(e.target.value)}
                  className="w-full mt-0.5 min-h-[40px] px-2.5 rounded-xl border border-slate-200 font-mono text-sm"
                />
              </div>
            </div>

            {editInstalasi.length > 0 && (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 px-3">
                {editInstalasi.map((inst, idx) => (
                  <div key={`${inst.nama}-${idx}`} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-700 font-medium truncate">{inst.nama}</span>
                    <select
                      value={inst.status}
                      onChange={(e) => {
                        const val = e.target.value as InstallationStatus;
                        setEditInstalasi((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, status: val } : item))
                        );
                      }}
                      className="min-h-[32px] px-2 rounded-lg border border-slate-200 text-xs font-semibold"
                    >
                      <option value="Normal">Normal</option>
                      <option value="Waspada">Waspada</option>
                      <option value="Rusak">Rusak</option>
                    </select>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="text-[11px] font-semibold text-slate-600">Catatan</label>
              <textarea
                rows={2}
                value={editCatatan}
                maxLength={LIMITS.NOTE_MAX}
                onChange={(e) => setEditCatatan(e.target.value)}
                className="w-full mt-0.5 px-3 py-2 rounded-xl border border-slate-200 text-sm resize-none"
              />
            </div>

            <button
              type="button"
              disabled={savingReport}
              onClick={() => void handleSaveReportEdit()}
              className="w-full min-h-[46px] rounded-xl bg-brand-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              {savingReport && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Simpan Perubahan</span>
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteReport !== null}
        title="Hapus Laporan Harian?"
        message={`Laporan ${deleteReport?.reportCode || ''} (${deleteReport?.petugasName || ''}) akan dihapus permanen.`}
        busy={deletingReport}
        onConfirm={() => void handleConfirmDeleteReport()}
        onCancel={() => setDeleteReport(null)}
      />

      <PhotoPreviewModal
        mediaId={previewPhoto?.id || null}
        title={previewPhoto?.title || ''}
        onClose={() => setPreviewPhoto(null)}
      />
    </div>
  );
}
