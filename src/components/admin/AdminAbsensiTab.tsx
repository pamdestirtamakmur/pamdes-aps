import { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Calendar,
  Camera,
  Clock,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { OperationType, db, handleFirestoreError } from '@/src/lib/firebase';
import {
  clampString,
  formatMonthId,
  formatShortDateId,
  getCurrentMonthKey,
  getTodayIsoDate,
} from '@/src/lib/format';
import {
  exportAttendanceExcel,
  exportAttendancePdf,
  exportScheduleMatrixExcel,
  exportScheduleMatrixPdf,
} from '@/src/lib/exportUtils';
import { ExportButtons } from '@/src/components/ExportButtons';
import {
  LIMITS,
  type AppSettings,
  type AttendanceRecord,
  type Employee,
  type ShiftDefinition,
  type TeamSchedule,
} from '@/src/types/pamdes';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { PhotoPreviewModal } from '@/src/components/PhotoPreviewModal';
import type { ToastType } from '@/src/components/Toast';

interface AdminAbsensiTabProps {
  uid: string;
  settings: AppSettings;
  employees: Employee[];
  schedules: TeamSchedule[];
  attendance: AttendanceRecord[];
  onToast: (msg: string, type?: ToastType) => void;
}

type AbsensiSubTab = 'laporan' | 'jadwal' | 'shift';
type ReportPeriodMode = 'today' | 'month' | 'range';

const SHIFT_COLOR_STYLES = [
  'bg-cyan-50 text-cyan-900 border-cyan-200',
  'bg-amber-50 text-amber-900 border-amber-200',
  'bg-indigo-50 text-indigo-900 border-indigo-200',
  'bg-emerald-50 text-emerald-900 border-emerald-200',
  'bg-rose-50 text-rose-900 border-rose-200',
];

const DAY_NAMES_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function getDaysInMonth(monthKey: string): { iso: string; dayNum: number; dayName: string; isWeekend: boolean }[] {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return [];
  const [y, m] = monthKey.split('-').map(Number);
  const total = new Date(y, m, 0).getDate();
  const days: { iso: string; dayNum: number; dayName: string; isWeekend: boolean }[] = [];
  for (let d = 1; d <= total; d += 1) {
    const dt = new Date(y, m - 1, d);
    const dow = dt.getDay();
    days.push({
      iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      dayNum: d,
      dayName: DAY_NAMES_ID[dow],
      isWeekend: dow === 0 || dow === 6,
    });
  }
  return days;
}

function getScheduleDocId(employeeId: string, isoDate: string): string {
  return `SCH_${employeeId}_${isoDate}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export function AdminAbsensiTab({
  uid,
  settings,
  employees,
  schedules,
  attendance,
  onToast,
}: AdminAbsensiTabProps) {
  const today = getTodayIsoDate();
  const currentMonth = getCurrentMonthKey();

  const [subTab, setSubTab] = useState<AbsensiSubTab>('laporan');

  // Report filters: Hari Ini / Bulan / Range Tanggal + Per Karyawan
  const [periodMode, setPeriodMode] = useState<ReportPeriodMode>('today');
  const [reportMonth, setReportMonth] = useState(currentMonth);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [selectedEmpFilter, setSelectedEmpFilter] = useState('ALL');
  const [previewPhoto, setPreviewPhoto] = useState<{ id: string; title: string } | null>(null);

  // Edit & Delete Attendance
  const [editAtt, setEditAtt] = useState<AttendanceRecord | null>(null);
  const [editAttName, setEditAttName] = useState('');
  const [editAttShift, setEditAttShift] = useState('');
  const [editJamMasuk, setEditJamMasuk] = useState('');
  const [editJamPulang, setEditJamPulang] = useState('');
  const [savingAtt, setSavingAtt] = useState(false);
  const [deleteAtt, setDeleteAtt] = useState<AttendanceRecord | null>(null);
  const [deletingAtt, setDeletingAtt] = useState(false);

  // Schedule matrix state
  const [scheduleMonth, setScheduleMonth] = useState(currentMonth);
  const [savingCellKey, setSavingCellKey] = useState<string | null>(null);

  // Shift settings
  const [shiftDrafts, setShiftDrafts] = useState<ShiftDefinition[]>(settings.shifts);
  const [newShiftLabel, setNewShiftLabel] = useState('');
  const [newShiftStart, setNewShiftStart] = useState('07:00');
  const [newShiftEnd, setNewShiftEnd] = useState('15:00');
  const [savingShifts, setSavingShifts] = useState(false);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active'),
    [employees]
  );

  // Build unique employee options for report filter (roster + any historical names in attendance)
  const employeeFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    employees.forEach((e) => map.set(e.id, e.name));
    attendance.forEach((a) => {
      const key = a.employeeId || `NAME:${a.petugasName}`;
      if (!map.has(key)) map.set(key, a.petugasName);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [employees, attendance]);

  const filteredAttendance = useMemo(() => {
    return attendance.filter((a) => {
      // Period filter
      if (periodMode === 'today') {
        if (a.tanggal !== today) return false;
      } else if (periodMode === 'month') {
        if (!a.tanggal.startsWith(reportMonth)) return false;
      } else {
        if (startDate && a.tanggal < startDate) return false;
        if (endDate && a.tanggal > endDate) return false;
      }

      // Per-employee filter
      if (selectedEmpFilter !== 'ALL') {
        if (selectedEmpFilter.startsWith('NAME:')) {
          const targetName = selectedEmpFilter.slice(5);
          if (a.petugasName !== targetName) return false;
        } else {
          const matchedEmp = employees.find((e) => e.id === selectedEmpFilter);
          const matchById = a.employeeId === selectedEmpFilter;
          const matchByName =
            !a.employeeId && matchedEmp && a.petugasName.toLowerCase() === matchedEmp.name.toLowerCase();
          if (!matchById && !matchByName) return false;
        }
      }

      return true;
    });
  }, [attendance, periodMode, today, reportMonth, startDate, endDate, selectedEmpFilter, employees]);

  const reportSummary = useMemo(() => {
    const total = filteredAttendance.length;
    const completed = filteredAttendance.filter((a) => Boolean(a.jamPulang)).length;
    const ongoing = total - completed;
    return { total, completed, ongoing };
  }, [filteredAttendance]);

  // Matrix days and lookup map (employeeId|isoDate -> TeamSchedule)
  const monthDays = useMemo(() => getDaysInMonth(scheduleMonth), [scheduleMonth]);

  const scheduleLookup = useMemo(() => {
    const map = new Map<string, TeamSchedule>();
    schedules.forEach((s) => {
      map.set(`${s.employeeId}|${s.tanggal}`, s);
    });
    return map;
  }, [schedules]);

  const getShiftShortLabel = (shiftLabel: string): string => {
    if (!shiftLabel) return '';
    return shiftLabel.split(' (')[0].trim();
  };

  const getShiftColorClass = (shortLabel: string): string => {
    if (!shortLabel || shortLabel === 'Libur') {
      return 'bg-slate-100 text-slate-500 border-slate-200';
    }
    const idx = settings.shifts.findIndex(
      (s) => s.label.toLowerCase() === shortLabel.toLowerCase()
    );
    if (idx >= 0) return SHIFT_COLOR_STYLES[idx % SHIFT_COLOR_STYLES.length];
    return 'bg-brand-50 text-brand-800 border-brand-200';
  };

  const handleCellChange = async (
    emp: Employee,
    isoDate: string,
    selectedShiftLabel: string
  ) => {
    const cellKey = `${emp.id}|${isoDate}`;
    const docId = getScheduleDocId(emp.id, isoDate);
    const existing = scheduleLookup.get(cellKey);
    setSavingCellKey(cellKey);

    try {
      if (!selectedShiftLabel) {
        if (existing) {
          await deleteDoc(doc(db, 'schedules', existing.id));
        }
        onToast(`Jadwal ${emp.name} (${isoDate.slice(8)}) dikosongkan.`);
        return;
      }

      const shiftDef = settings.shifts.find((s) => s.label === selectedShiftLabel);
      const fullLabel = shiftDef
        ? `${shiftDef.label} (${shiftDef.start}-${shiftDef.end})`
        : selectedShiftLabel;

      if (existing) {
        await updateDoc(doc(db, 'schedules', existing.id), {
          tanggal: isoDate,
          employeeId: emp.id,
          employeeName: clampString(emp.name, LIMITS.DISPLAY_NAME_MAX),
          shiftLabel: clampString(fullLabel, 60),
          note: existing.note || '',
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'schedules', docId), {
          tanggal: isoDate,
          employeeId: emp.id,
          employeeName: clampString(emp.name, LIMITS.DISPLAY_NAME_MAX),
          shiftLabel: clampString(fullLabel, 60),
          note: '',
          scope: 'team',
          updatedBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `schedules/${docId}`);
    } finally {
      setSavingCellKey(null);
    }
  };

  const handleExportScheduleExcel = () => {
    exportScheduleMatrixExcel(scheduleMonth, activeEmployees, monthDays, schedules);
    onToast(`Jadwal ${formatMonthId(scheduleMonth)} berhasil diunduh (Excel).`);
  };

  const handleExportSchedulePdf = () => {
    exportScheduleMatrixPdf(
      scheduleMonth,
      activeEmployees,
      monthDays,
      schedules,
      settings.utilityName
    );
    onToast(`Jadwal ${formatMonthId(scheduleMonth)} berhasil diunduh (PDF).`);
  };

  const openEditAttendance = (a: AttendanceRecord) => {
    setEditAtt(a);
    setEditAttName(a.petugasName);
    setEditAttShift(a.shift);
    setEditJamMasuk(a.jamMasuk || '');
    setEditJamPulang(a.jamPulang || '');
  };

  const handleSaveAttendanceEdit = async () => {
    if (!editAtt) return;
    const safeName = clampString(editAttName, LIMITS.DISPLAY_NAME_MAX);
    const safeMasuk = editJamMasuk.trim().slice(0, LIMITS.TIME_MAX);
    if (!safeName) return onToast('Nama petugas wajib diisi.', 'error');
    if (safeMasuk.length < 4) return onToast('Jam masuk tidak valid (contoh: 07:00).', 'error');

    setSavingAtt(true);
    try {
      await updateDoc(doc(db, 'attendance', editAtt.id), {
        petugasName: safeName,
        shift: clampString(editAttShift || editAtt.shift, 60),
        jamMasuk: safeMasuk,
        jamPulang: editJamPulang.trim().slice(0, LIMITS.TIME_MAX),
        updatedAt: serverTimestamp(),
      });
      onToast(`Data absensi ${safeName} berhasil diperbarui.`);
      setEditAtt(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `attendance/${editAtt.id}`);
    } finally {
      setSavingAtt(false);
    }
  };

  const handleConfirmDeleteAttendance = async () => {
    if (!deleteAtt) return;
    setDeletingAtt(true);
    try {
      await deleteDoc(doc(db, 'attendance', deleteAtt.id));
      onToast(`Data absensi ${deleteAtt.petugasName} berhasil dihapus.`);
      setDeleteAtt(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `attendance/${deleteAtt.id}`);
    } finally {
      setDeletingAtt(false);
    }
  };

  const handleAddShift = () => {
    const label = clampString(newShiftLabel, LIMITS.SHIFT_LABEL_MAX);
    if (!label) return onToast('Nama shift wajib diisi.', 'error');
    if (shiftDrafts.length >= LIMITS.SHIFT_MAX) {
      return onToast(`Maksimal ${LIMITS.SHIFT_MAX} shift.`, 'error');
    }
    setShiftDrafts((prev) => [
      ...prev,
      { label, start: newShiftStart.slice(0, 5), end: newShiftEnd.slice(0, 5) },
    ]);
    setNewShiftLabel('');
  };

  const handleSaveShifts = async () => {
    if (shiftDrafts.length < 1) return onToast('Minimal harus ada 1 shift.', 'error');
    setSavingShifts(true);
    try {
      await setDoc(doc(db, 'settings', 'config'), {
        ...settings,
        shifts: shiftDrafts,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
      onToast('Pengaturan shift berhasil diperbarui.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/config');
    } finally {
      setSavingShifts(false);
    }
  };

  const periodLabel =
    periodMode === 'today'
      ? `Hari ini (${formatShortDateId(today)})`
      : periodMode === 'month'
        ? formatMonthId(reportMonth)
        : `${startDate ? formatShortDateId(startDate) : 'Awal'} – ${endDate ? formatShortDateId(endDate) : 'Akhir'}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Menu Absensi</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Matriks jadwal shift bulanan, laporan absensi selfie real-time, dan unduh rekap.
          </p>
        </div>

        <div className="flex items-center gap-2 no-print">
          {subTab === 'laporan' && (
            <ExportButtons
              onExcel={() => {
                exportAttendanceExcel(filteredAttendance);
                onToast('Rekap absensi Excel (.xlsx) diunduh.');
              }}
              onPdf={() => {
                exportAttendancePdf(filteredAttendance, periodLabel, settings.utilityName);
                onToast('Rekap absensi PDF diunduh.');
              }}
            />
          )}
          {subTab === 'jadwal' && (
            <ExportButtons
              onExcel={handleExportScheduleExcel}
              onPdf={handleExportSchedulePdf}
            />
          )}
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl no-print">
        {(
          [
            ['laporan', `Laporan (${filteredAttendance.length})`],
            ['jadwal', 'Jadwal Tim'],
            ['shift', 'Setting Shift'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setSubTab(key);
              if (key === 'shift') setShiftDrafts(settings.shifts);
            }}
            className={`flex-1 min-h-[38px] px-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              subTab === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ==================== TAB 1: LAPORAN ABSENSI ==================== */}
      {subTab === 'laporan' && (
        <div className="space-y-3">
          {/* Period mode + date + employee filters */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-3 no-print">
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  ['today', 'Hari Ini'],
                  ['month', 'Bulan'],
                  ['range', 'Range Tanggal'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPeriodMode(mode)}
                  className={`min-h-[36px] px-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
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
                <div className="sm:col-span-6 min-h-[42px] px-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center text-xs font-semibold text-slate-700">
                  <Calendar className="w-4 h-4 text-brand-600 mr-2 shrink-0" />
                  <span>{formatShortDateId(today)}</span>
                </div>
              )}

              {periodMode === 'month' && (
                <div className="sm:col-span-6">
                  <input
                    type="month"
                    aria-label="Pilih bulan laporan"
                    value={reportMonth}
                    onChange={(e) => setReportMonth(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-sm font-mono"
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
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <input
                      type="date"
                      aria-label="Sampai tanggal"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                  </div>
                </>
              )}

              <div className="sm:col-span-6">
                <select
                  aria-label="Filter per karyawan"
                  value={selectedEmpFilter}
                  onChange={(e) => setSelectedEmpFilter(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-medium text-slate-800"
                >
                  <option value="ALL">Semua Karyawan</option>
                  {employeeFilterOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Summary line */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-white border border-slate-200 rounded-xl p-3 text-center">
              <div className="text-[11px] text-slate-500 font-medium">Total Hadir</div>
              <div className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                {reportSummary.total}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3 text-center">
              <div className="text-[11px] text-slate-500 font-medium">Sudah Pulang</div>
              <div className="font-mono tabular-nums text-lg font-bold text-emerald-700 mt-0.5">
                {reportSummary.completed}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3 text-center">
              <div className="text-[11px] text-slate-500 font-medium">Masih Bertugas</div>
              <div className="font-mono tabular-nums text-lg font-bold text-amber-700 mt-0.5">
                {reportSummary.ongoing}
              </div>
            </div>
          </div>

          <div className="text-xs text-slate-500 px-0.5">
            Periode: <strong className="text-slate-700">{periodLabel}</strong>
            {selectedEmpFilter !== 'ALL' && (
              <>
                {' '}
                · Karyawan:{' '}
                <strong className="text-slate-700">
                  {employeeFilterOptions.find((e) => e.id === selectedEmpFilter)?.name || '-'}
                </strong>
              </>
            )}
          </div>

          {/* Attendance List */}
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {filteredAttendance.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Belum ada laporan absensi pada filter ini.
              </div>
            ) : (
              filteredAttendance.map((a) => (
                <div
                  key={a.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900">{a.petugasName}</div>
                    <div className="text-xs text-slate-500">
                      {formatShortDateId(a.tanggal)} · {a.shift}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <div className="flex items-center gap-1.5 font-mono tabular-nums">
                      <span className="text-emerald-700 font-bold">In {a.jamMasuk || '-'}</span>
                      {a.selfieInId && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewPhoto({
                              id: a.selfieInId,
                              title: `Selfie Masuk · ${a.petugasName} (${a.tanggal})`,
                            })
                          }
                          className="no-print min-h-[30px] px-2 rounded-lg bg-emerald-50 text-emerald-700 font-sans font-semibold inline-flex items-center gap-1"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>Foto</span>
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 font-mono tabular-nums">
                      <span className="text-amber-700 font-bold">Out {a.jamPulang || '-'}</span>
                      {a.selfieOutId && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewPhoto({
                              id: a.selfieOutId,
                              title: `Selfie Pulang · ${a.petugasName} (${a.tanggal})`,
                            })
                          }
                          className="no-print min-h-[30px] px-2 rounded-lg bg-amber-50 text-amber-700 font-sans font-semibold inline-flex items-center gap-1"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>Foto</span>
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1 no-print">
                      <button
                        type="button"
                        onClick={() => openEditAttendance(a)}
                        aria-label={`Edit absensi ${a.petugasName}`}
                        className="min-h-[30px] px-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-sans font-semibold inline-flex items-center gap-1"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteAtt(a)}
                        aria-label={`Hapus absensi ${a.petugasName}`}
                        className="min-w-[30px] min-h-[30px] rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: MATRIKS JADWAL TIM ==================== */}
      {subTab === 'jadwal' && (
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <label htmlFor="schedule-month" className="text-xs font-semibold text-slate-600">
                Bulan Jadwal:
              </label>
              <input
                id="schedule-month"
                type="month"
                value={scheduleMonth}
                onChange={(e) => setScheduleMonth(e.target.value)}
                className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 text-xs font-mono font-semibold"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {settings.shifts.map((s, idx) => (
                <span
                  key={s.label}
                  className={`px-2 py-0.5 rounded-md border font-semibold ${
                    SHIFT_COLOR_STYLES[idx % SHIFT_COLOR_STYLES.length]
                  }`}
                >
                  {s.label} ({s.start}-{s.end})
                </span>
              ))}
              <span className="px-2 py-0.5 rounded-md border bg-slate-100 text-slate-600 border-slate-200 font-semibold">
                Libur
              </span>
            </div>
          </div>

          {activeEmployees.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
              Belum ada karyawan aktif. Tambahkan data karyawan terlebih dahulu di menu <strong>Tim</strong>.
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="border-collapse text-xs min-w-max w-full">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="sticky left-0 z-20 bg-slate-50 text-left px-3 py-2.5 font-bold text-slate-800 border-r border-slate-200 min-w-[140px]">
                        Karyawan
                      </th>
                      {monthDays.map((d) => {
                        const isToday = d.iso === today;
                        return (
                          <th
                            key={d.iso}
                            className={`px-1.5 py-2 text-center border-r border-slate-100 min-w-[74px] ${
                              isToday
                                ? 'bg-brand-50 text-brand-800'
                                : d.isWeekend
                                  ? 'bg-rose-50/60 text-rose-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            <div className="text-[10px] font-medium">{d.dayName}</div>
                            <div className="font-mono tabular-nums text-xs font-bold">
                              {d.dayNum}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeEmployees.map((emp) => (
                      <tr key={emp.id} className="hover:bg-slate-50/40">
                        <td className="sticky left-0 z-10 bg-white px-3 py-2.5 border-r border-slate-200">
                          <div className="font-bold text-slate-900 truncate max-w-[140px]">
                            {emp.name}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate max-w-[140px]">
                            {emp.jabatan}
                          </div>
                        </td>
                        {monthDays.map((d) => {
                          const cellKey = `${emp.id}|${d.iso}`;
                          const rec = scheduleLookup.get(cellKey);
                          const currentVal = rec ? getShiftShortLabel(rec.shiftLabel) : '';
                          const isSaving = savingCellKey === cellKey;
                          const colorClass = getShiftColorClass(currentVal);

                          return (
                            <td
                              key={d.iso}
                              className={`p-1 border-r border-slate-100 align-middle ${
                                d.iso === today ? 'bg-brand-50/30' : ''
                              }`}
                            >
                              {isSaving ? (
                                <div className="h-9 flex items-center justify-center">
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-600" />
                                </div>
                              ) : (
                                <select
                                  aria-label={`Shift ${emp.name} tanggal ${d.dayNum}`}
                                  value={currentVal}
                                  onChange={(e) =>
                                    void handleCellChange(emp, d.iso, e.target.value)
                                  }
                                  className={`w-full min-h-[36px] px-1 rounded-lg border text-[11px] font-semibold text-center focus:outline-none focus:ring-2 focus:ring-brand-500/40 cursor-pointer ${
                                    currentVal
                                      ? colorClass
                                      : 'bg-white text-slate-400 border-slate-200'
                                  }`}
                                >
                                  <option value="">-</option>
                                  {settings.shifts.map((s) => (
                                    <option key={s.label} value={s.label}>
                                      {s.label}
                                    </option>
                                  ))}
                                  <option value="Libur">Libur</option>
                                  {currentVal &&
                                    currentVal !== 'Libur' &&
                                    !settings.shifts.some((s) => s.label === currentVal) && (
                                      <option value={currentVal}>{currentVal}</option>
                                    )}
                                </select>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 no-print">
                Geser tabel ke kanan/kiri untuk melihat semua tanggal di bulan{' '}
                <strong>{formatMonthId(scheduleMonth)}</strong>. Perubahan tersimpan otomatis secara real-time.
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: SETTING SHIFT ==================== */}
      {subTab === 'shift' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 max-w-xl">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Clock className="w-4 h-4 text-brand-600" />
            <span>Daftar Shift Kerja</span>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl px-3">
            {shiftDrafts.map((s, idx) => (
              <div
                key={`${s.label}-${idx}`}
                className="py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm"
              >
                <div>
                  <span className="font-bold text-slate-900">{s.label}</span>
                  <span className="font-mono text-slate-500 ml-2">
                    {s.start} - {s.end}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (shiftDrafts.length <= 1) return;
                    setShiftDrafts((prev) => prev.filter((_, i) => i !== idx));
                  }}
                  className="text-slate-400 hover:text-rose-600 p-1.5"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-12 gap-2">
            <input
              type="text"
              value={newShiftLabel}
              maxLength={LIMITS.SHIFT_LABEL_MAX}
              onChange={(e) => setNewShiftLabel(e.target.value)}
              placeholder="Nama shift"
              className="col-span-5 min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
            />
            <input
              type="time"
              value={newShiftStart}
              onChange={(e) => setNewShiftStart(e.target.value)}
              className="col-span-3 min-h-[42px] px-2 rounded-xl border border-slate-200 text-xs"
            />
            <input
              type="time"
              value={newShiftEnd}
              onChange={(e) => setNewShiftEnd(e.target.value)}
              className="col-span-3 min-h-[42px] px-2 rounded-xl border border-slate-200 text-xs"
            />
            <button
              type="button"
              onClick={handleAddShift}
              aria-label="Tambah shift"
              className="col-span-1 min-h-[42px] rounded-xl bg-slate-900 text-white flex items-center justify-center"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            disabled={savingShifts}
            onClick={() => void handleSaveShifts()}
            className="w-full min-h-[46px] rounded-xl bg-brand-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            {savingShifts && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Simpan Setting Shift</span>
          </button>
        </div>
      )}

      {/* Modal Edit Absensi */}
      {editAtt && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 no-print">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-mono text-slate-500">
                  {formatShortDateId(editAtt.tanggal)}
                </div>
                <h3 className="text-base font-bold text-slate-900">Edit Data Absensi</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditAtt(null)}
                className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600">Nama Petugas</label>
              <input
                type="text"
                value={editAttName}
                maxLength={LIMITS.DISPLAY_NAME_MAX}
                onChange={(e) => setEditAttName(e.target.value)}
                className="w-full mt-0.5 min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600">Shift</label>
              <input
                type="text"
                value={editAttShift}
                maxLength={60}
                onChange={(e) => setEditAttShift(e.target.value)}
                className="w-full mt-0.5 min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Jam Masuk</label>
                <input
                  type="time"
                  value={editJamMasuk}
                  onChange={(e) => setEditJamMasuk(e.target.value)}
                  className="w-full mt-0.5 min-h-[42px] px-3 rounded-xl border border-slate-200 font-mono text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Jam Pulang</label>
                <input
                  type="time"
                  value={editJamPulang}
                  onChange={(e) => setEditJamPulang(e.target.value)}
                  className="w-full mt-0.5 min-h-[42px] px-3 rounded-xl border border-slate-200 font-mono text-sm"
                />
              </div>
            </div>
            <button
              type="button"
              disabled={savingAtt}
              onClick={() => void handleSaveAttendanceEdit()}
              className="w-full min-h-[46px] rounded-xl bg-brand-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              {savingAtt && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Simpan Perubahan</span>
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteAtt !== null}
        title="Hapus Data Absensi?"
        message={`Absensi ${deleteAtt?.petugasName || ''} tanggal ${deleteAtt ? formatShortDateId(deleteAtt.tanggal) : ''} akan dihapus permanen.`}
        busy={deletingAtt}
        onConfirm={() => void handleConfirmDeleteAttendance()}
        onCancel={() => setDeleteAtt(null)}
      />

      <PhotoPreviewModal
        mediaId={previewPhoto?.id || null}
        title={previewPhoto?.title || ''}
        onClose={() => setPreviewPhoto(null)}
      />
    </div>
  );
}
