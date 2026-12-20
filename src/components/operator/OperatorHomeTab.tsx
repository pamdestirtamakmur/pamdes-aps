import { useMemo } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Droplets,
  Heart,
  Package,
  Sparkles,
  Wallet,
  Wrench,
} from 'lucide-react';
import { formatRp, formatShortDateId, getTodayIsoDate, matchesOperator } from '@/src/lib/format';
import { parseReportQuality } from '@/src/lib/reportQuality';
import type {
  AttendanceRecord,
  DailyReport,
  IncentiveClaim,
  OperatorTab,
  TeamSchedule,
  WorkOrder,
} from '@/src/types/pamdes';

interface OperatorHomeTabProps {
  uid: string;
  employeeId: string;
  petugasName: string;
  utilityName: string;
  tasks: WorkOrder[];
  reports: DailyReport[];
  attendance: AttendanceRecord[];
  schedules: TeamSchedule[];
  claims: IncentiveClaim[];
  loading: boolean;
  onNavigate: (tab: OperatorTab) => void;
}

const APPRECIATION_MESSAGES = [
  {
    title: 'Terima kasih atas dedikasi Anda!',
    body: 'Setiap tetes air bersih yang sampai ke rumah warga adalah buah dari ketelitian dan kerja keras tim kita hari ini.',
  },
  {
    title: 'Pahlawan Air Bersih Desa',
    body: 'Menjaga aliran air tetap jernih dan lancar adalah amal jariyah yang dirasakan setiap keluarga. Semangat bertugas!',
  },
  {
    title: 'Kerja Hebat, Tim Kompak!',
    body: 'Kedisiplinan absensi dan ketepatan laporan Anda menjaga kualitas pelayanan air minum tetap yang terbaik.',
  },
  {
    title: 'Tetap Semangat & Utamakan Keselamatan',
    body: 'Terima kasih sudah selalu sigap di lapangan. Semoga setiap langkah tugas hari ini penuh berkah dan kelancaran.',
  },
  {
    title: 'Apresiasi Tinggi untuk Seluruh Tim',
    body: 'Di balik nyamannya warga memakai air bersih, ada kerja nyata dan kepedulian Anda yang tidak pernah lelah.',
  },
  {
    title: 'Bersama Kita Jaga Sumber Kehidupan',
    body: 'Konsistensi kecil setiap shift menghasilkan dampak besar bagi desa kita. Terus pertahankan kinerja terbaik!',
  },
  {
    title: 'Bangga Punya Tim Tangguh!',
    body: 'Dari cek pompa sampai perbaikan pipa, ketangguhan Anda adalah kebanggaan kita semua. Selamat mengabdi!',
  },
];

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 11) return 'Selamat Pagi';
  if (hour < 15) return 'Selamat Siang';
  if (hour < 18) return 'Selamat Sore';
  return 'Selamat Malam';
}

export function OperatorHomeTab({
  uid,
  employeeId,
  petugasName,
  utilityName,
  tasks,
  reports,
  attendance,
  schedules,
  claims,
  loading,
  onNavigate,
}: OperatorHomeTabProps) {
  const today = getTodayIsoDate();
  const dayOfYear = useMemo(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 0);
    return Math.floor((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  }, []);

  const motivation = APPRECIATION_MESSAGES[dayOfYear % APPRECIATION_MESSAGES.length];
  const greeting = getTimeGreeting();

  const todaySchedule = useMemo(
    () =>
      schedules.find(
        (s) =>
          s.tanggal === today &&
          (employeeId ? s.employeeId === employeeId : s.employeeName === petugasName)
      ),
    [schedules, today, employeeId, petugasName]
  );

  const todayAttendance = useMemo(
    () =>
      attendance.find(
        (a) => a.tanggal === today && matchesOperator(a, employeeId, petugasName)
      ),
    [attendance, today, employeeId, petugasName]
  );

  const todayReports = useMemo(
    () => reports.filter((r) => r.tanggal === today && matchesOperator(r, employeeId, petugasName)),
    [reports, today, employeeId, petugasName]
  );

  const taskStats = useMemo(() => {
    const menunggu = tasks.filter((t) => {
      if (t.status !== 'Menunggu') return false;
      if (t.createdByRole === 'operator') return matchesOperator(t, employeeId, petugasName);
      return true;
    });
    const selesai = tasks.filter(
      (t) => t.status === 'Selesai' && matchesOperator(t, employeeId, petugasName)
    );
    const tervalidasi = tasks.filter(
      (t) => t.status === 'Tervalidasi' && matchesOperator(t, employeeId, petugasName)
    );
    const readyClaim = tervalidasi
      .filter((t) => !t.claimId)
      .reduce((sum, t) => sum + (Number(t.insentif) || 0), 0);
    const pendingClaimCount = claims.filter((c) => c.status === 'Menunggu ACC').length;
    return {
      menungguList: menunggu,
      menungguCount: menunggu.length,
      selesaiCount: selesai.length,
      tervalidasiCount: tervalidasi.length,
      readyClaim,
      pendingClaimCount,
    };
  }, [tasks, claims, employeeId, petugasName]);

  const latestTodayReport = todayReports[0] ? parseReportQuality(todayReports[0]) : null;

  const firstName = petugasName.trim().split(/\s+/)[0] || 'Tim';

  return (
    <div className="space-y-4">
      {/* Banner Ucapan Apresiasi & Motivasi Tim */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-700 via-brand-600 to-teal-600 text-white p-5 shadow-sm">
        <div className="absolute -right-8 -top-10 w-36 h-36 rounded-full bg-white/10 pointer-events-none" />
        <div className="absolute -right-2 -bottom-12 w-28 h-28 rounded-full bg-cyan-300/15 pointer-events-none" />

        <div className="relative space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-100">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{formatShortDateId(today)}</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight mt-0.5">
                {greeting}, {firstName}!
              </h1>
              <p className="text-xs text-cyan-100/90 mt-0.5">{utilityName}</p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-sm flex items-center justify-center shrink-0">
              <Heart className="w-5 h-5 text-cyan-100" />
            </div>
          </div>

          <div className="rounded-2xl bg-white/12 backdrop-blur-sm border border-white/15 p-3.5">
            <div className="text-xs font-bold text-white">{motivation.title}</div>
            <p className="text-xs text-cyan-50/95 leading-relaxed mt-1">
              {motivation.body}
            </p>
          </div>

          {todaySchedule && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-[11px] font-semibold text-white">
              <Calendar className="w-3.5 h-3.5 text-cyan-100" />
              <span>Shift Hari Ini: {todaySchedule.shiftLabel}</span>
            </div>
          )}
        </div>
      </section>

      {/* Strip Status Hari Ini */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onNavigate('absen')}
          className="text-left bg-white border border-slate-200 hover:border-brand-300 rounded-2xl p-3.5 flex items-center gap-3 transition-colors"
        >
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              todayAttendance?.jamPulang
                ? 'bg-emerald-50 text-emerald-700'
                : todayAttendance?.jamMasuk
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Clock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] text-slate-500 font-medium">Absensi</div>
            <div className="text-xs font-bold text-slate-900 truncate">
              {todayAttendance?.jamPulang
                ? `Pulang ${todayAttendance.jamPulang}`
                : todayAttendance?.jamMasuk
                  ? `Masuk ${todayAttendance.jamMasuk}`
                  : 'Belum Absen'}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('harian')}
          className="text-left bg-white border border-slate-200 hover:border-brand-300 rounded-2xl p-3.5 flex items-center gap-3 transition-colors"
        >
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              todayReports.length > 0
                ? 'bg-brand-50 text-brand-700'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Droplets className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] text-slate-500 font-medium">Laporan Hari Ini</div>
            <div className="text-xs font-bold text-slate-900 truncate">
              {todayReports.length > 0
                ? latestTodayReport?.hasQualityFields
                  ? `${todayReports.length}x · ${latestTodayReport.kejernihan || '-'}`
                  : `${todayReports.length}x terkirim`
                : 'Belum Lapor'}
            </div>
          </div>
        </button>
      </div>

      {/* Dashboard Tugas KPI (2x2) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-sm font-bold text-slate-900">Dashboard Tugas Anda</h2>
          <button
            type="button"
            onClick={() => onNavigate('tugas')}
            className="text-xs font-semibold text-brand-700 inline-flex items-center gap-1"
          >
            <span>Lihat Semua</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('tugas')}
            className="text-left bg-white border border-slate-200 hover:border-amber-300 rounded-2xl p-3.5 space-y-1 transition-colors"
          >
            <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium">
              <span>Menunggu</span>
              <Wrench className="w-4 h-4 text-amber-600" />
            </div>
            <div className="font-mono tabular-nums text-2xl font-bold text-amber-700">
              {loading ? '—' : taskStats.menungguCount}
            </div>
            <div className="text-[10px] text-slate-500">Perlu dikerjakan</div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('tugas')}
            className="text-left bg-white border border-slate-200 hover:border-brand-300 rounded-2xl p-3.5 space-y-1 transition-colors"
          >
            <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium">
              <span>Selesai</span>
              <Clock className="w-4 h-4 text-brand-600" />
            </div>
            <div className="font-mono tabular-nums text-2xl font-bold text-brand-700">
              {loading ? '—' : taskStats.selesaiCount}
            </div>
            <div className="text-[10px] text-slate-500">Menunggu penilaian</div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('tugas')}
            className="text-left bg-white border border-slate-200 hover:border-emerald-300 rounded-2xl p-3.5 space-y-1 transition-colors"
          >
            <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium">
              <span>Tervalidasi</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="font-mono tabular-nums text-2xl font-bold text-emerald-700">
              {loading ? '—' : taskStats.tervalidasiCount}
            </div>
            <div className="text-[10px] text-slate-500">Dinilai Admin</div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('insentif')}
            className="text-left bg-white border border-slate-200 hover:border-emerald-300 rounded-2xl p-3.5 space-y-1 transition-colors"
          >
            <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium">
              <span>Siap Klaim</span>
              <Wallet className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="font-mono tabular-nums text-lg font-bold text-emerald-700 truncate">
              {loading ? '—' : formatRp(taskStats.readyClaim)}
            </div>
            <div className="text-[10px] text-slate-500">
              {taskStats.pendingClaimCount > 0
                ? `${taskStats.pendingClaimCount} klaim tunggu ACC`
                : 'Belum diajukan'}
            </div>
          </button>
        </div>
      </section>

      {/* Akses Cepat */}
      <section className="grid grid-cols-4 gap-2">
        {(
          [
            { id: 'harian', label: 'Lapor', icon: ClipboardList, color: 'bg-brand-50 text-brand-700' },
            { id: 'tugas', label: 'Tugas', icon: Wrench, color: 'bg-amber-50 text-amber-700' },
            { id: 'absen', label: 'Absen', icon: Clock, color: 'bg-emerald-50 text-emerald-700' },
            { id: 'stok', label: 'Stok', icon: Package, color: 'bg-indigo-50 text-indigo-700' },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className="bg-white border border-slate-200 hover:border-brand-300 rounded-2xl py-3 px-2 flex flex-col items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
            >
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${item.color}`}>
                <Icon className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-bold text-slate-800">{item.label}</span>
            </button>
          );
        })}
      </section>

      {/* Daftar Tugas Aktif Terbaru */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Wrench className="w-4 h-4 text-amber-600" />
            <span>Tugas Perlu Dikerjakan</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('tugas')}
            className="text-xs font-semibold text-brand-700"
          >
            Buka ({taskStats.menungguCount})
          </button>
        </div>

        {loading ? (
          <div className="p-6 text-center text-xs text-slate-500">Memuat tugas...</div>
        ) : taskStats.menungguList.length === 0 ? (
          <div className="p-6 text-center space-y-1">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
            <div className="text-xs font-bold text-slate-800">Semua tugas sudah tertangani!</div>
            <p className="text-[11px] text-slate-500">
              Anda juga dapat membuat tugas mandiri langsung di menu Tugas.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {taskStats.menungguList.slice(0, 4).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onNavigate('tugas')}
                className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-mono text-slate-500">
                    {t.woCode} · {formatShortDateId(t.tanggal)} ·{' '}
                    {t.createdByRole === 'operator' ? 'Mandiri' : 'Admin'}
                  </div>
                  <div className="text-sm font-bold text-slate-900 truncate mt-0.5">
                    {t.jenis} — {t.pelanggan}
                  </div>
                  <div className="text-xs text-slate-500 truncate">{t.alamat}</div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Riwayat Laporan Harian Terbaru */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ClipboardList className="w-4 h-4 text-brand-600" />
            <span>Riwayat Laporan Terakhir</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('harian')}
            className="text-xs font-semibold text-brand-700"
          >
            Semua ({reports.length})
          </button>
        </div>

        {reports.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Belum ada laporan harian yang dikirim.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {reports.slice(0, 3).map((r) => {
              const parsed = parseReportQuality(r);
              return (
                <div key={r.id} className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-mono text-slate-500">
                      {formatShortDateId(r.tanggal)} · Shift {r.shift}
                    </div>
                    <div className="text-slate-700 font-semibold mt-0.5 truncate">
                      {parsed.hasQualityFields
                        ? `${parsed.kejernihan || '-'} · Kapasitas ${parsed.kapasitas || '-'}`
                        : `pH ${r.ph} · NTU ${r.ntu} · Klor ${r.klor}`}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {!parsed.hasQualityFields && parsed.hasLegacyMetrics && (
                      <div className="font-mono tabular-nums font-bold text-slate-900">
                        {r.produksi.toLocaleString('id-ID')} m³
                      </div>
                    )}
                    <div
                      className={`text-[10px] font-bold ${
                        r.hasAlert ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      {r.hasAlert ? 'Perlu Perhatian' : 'Normal'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
