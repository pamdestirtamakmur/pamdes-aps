import { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Calendar, Camera, Clock, Loader2, LogIn, LogOut } from 'lucide-react';
import { OperationType, db, handleFirestoreError } from '@/src/lib/firebase';
import {
  clampString,
  formatNowTimeId,
  formatShortDateId,
  generateDocId,
  getTodayIsoDate,
  matchesOperator,
} from '@/src/lib/format';
import { uploadRealTimePhoto } from '@/src/lib/mediaStore';
import { exportAttendanceExcel, exportAttendancePdf } from '@/src/lib/exportUtils';
import {
  DEFAULT_SHIFTS,
  LIMITS,
  type AppSettings,
  type AttendanceRecord,
  type TeamSchedule,
} from '@/src/types/pamdes';
import { CameraModal } from '@/src/components/CameraModal';
import { ExportButtons } from '@/src/components/ExportButtons';
import { PhotoPreviewModal } from '@/src/components/PhotoPreviewModal';
import type { ToastType } from '@/src/components/Toast';

interface OperatorAttendanceTabProps {
  uid: string;
  employeeId: string;
  petugasName: string;
  settings: AppSettings;
  schedules: TeamSchedule[];
  attendance: AttendanceRecord[];
  loading: boolean;
  onToast: (msg: string, type?: ToastType) => void;
}

export function OperatorAttendanceTab({
  uid,
  employeeId,
  petugasName,
  settings,
  schedules,
  attendance,
  loading,
  onToast,
}: OperatorAttendanceTabProps) {
  const today = getTodayIsoDate();
  const shiftList = settings.shifts?.length ? settings.shifts : DEFAULT_SHIFTS;
  const shiftOptions = shiftList.map((s) => `${s.label} (${s.start}-${s.end})`);

  const [selectedShift, setSelectedShift] = useState(shiftOptions[0] || 'Pagi (07:00-15:00)');
  const [cameraMode, setCameraMode] = useState<'masuk' | 'pulang' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<{ id: string; title: string } | null>(null);

  const todayRecord = useMemo(
    () =>
      attendance.find(
        (a) => a.tanggal === today && matchesOperator(a, employeeId, petugasName)
      ),
    [attendance, today, employeeId, petugasName]
  );

  const mySchedules = useMemo(
    () =>
      schedules
        .filter((s) => (employeeId ? s.employeeId === employeeId : s.employeeName === petugasName))
        .slice(0, 7),
    [schedules, employeeId, petugasName]
  );

  const handleSelfieCaptured = async (dataUrl: string) => {
    const mode = cameraMode;
    setCameraMode(null);
    if (!mode) return;

    const nowTime = formatNowTimeId().slice(0, LIMITS.TIME_MAX);
    setSubmitting(true);
    try {
      const selfieId = await uploadRealTimePhoto(uid, 'selfie', dataUrl);

      if (mode === 'masuk') {
        const docId = generateDocId('ABS');
        await setDoc(doc(db, 'attendance', docId), {
          ownerId: uid,
          employeeId,
          petugasName: clampString(petugasName, LIMITS.DISPLAY_NAME_MAX),
          tanggal: today,
          shift: clampString(selectedShift, 60),
          jamMasuk: nowTime,
          jamPulang: '',
          selfieInId: selfieId,
          selfieOutId: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onToast(`Absen masuk selfie berhasil (${nowTime}).`);
      } else if (todayRecord) {
        await updateDoc(doc(db, 'attendance', todayRecord.id), {
          jamPulang: nowTime,
          selfieOutId: selfieId,
          updatedAt: serverTimestamp(),
        });
        onToast(`Absen pulang selfie berhasil (${nowTime}).`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'attendance');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Absensi Selfie Real-Time</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          {formatShortDateId(today)} · Wajib menggunakan foto selfie langsung.
        </p>
      </div>

      {/* Jadwal Shift Saya */}
      {mySchedules.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Calendar className="w-4 h-4 text-brand-600" />
            <span>Jadwal Shift Anda</span>
          </div>
          <div className="divide-y divide-slate-100">
            {mySchedules.map((s) => (
              <div key={s.id} className="py-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">{formatShortDateId(s.tanggal)}</span>
                <span className="text-brand-700 font-medium">{s.shiftLabel}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Absen Card */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Clock className="w-4 h-4 text-brand-600" />
          <span>Kehadiran Hari Ini</span>
        </div>

        <select
          value={todayRecord ? todayRecord.shift : selectedShift}
          disabled={Boolean(todayRecord)}
          onChange={(e) => setSelectedShift(e.target.value)}
          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium disabled:opacity-70"
        >
          {shiftOptions.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>

        <div className="grid grid-cols-2 gap-3 bg-slate-50 rounded-xl p-3 text-center">
          <div>
            <div className="text-xs text-slate-500">Masuk</div>
            <div className="font-mono text-xl font-bold text-emerald-700 mt-0.5">
              {todayRecord?.jamMasuk || '--:--'}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Pulang</div>
            <div className="font-mono text-xl font-bold text-amber-700 mt-0.5">
              {todayRecord?.jamPulang || '--:--'}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={submitting || Boolean(todayRecord)}
            onClick={() => setCameraMode('masuk')}
            className="min-h-[50px] rounded-2xl bg-emerald-600 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
            <span>Selfie Masuk</span>
          </button>
          <button
            type="button"
            disabled={submitting || !todayRecord || Boolean(todayRecord?.jamPulang)}
            onClick={() => setCameraMode('pulang')}
            className="min-h-[50px] rounded-2xl bg-amber-600 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
            <span>Selfie Pulang</span>
          </button>
        </div>
      </section>

      {/* Riwayat */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-slate-900">Riwayat Absensi Anda</span>
          <ExportButtons
            compact
            onExcel={() => {
              exportAttendanceExcel(attendance);
              onToast('Riwayat absensi Excel (.xlsx) diunduh.');
            }}
            onPdf={() => {
              exportAttendancePdf(attendance, petugasName, settings.utilityName);
              onToast('Riwayat absensi PDF diunduh.');
            }}
          />
        </div>
        {loading ? (
          <div className="p-5 text-center text-xs text-slate-500">Memuat...</div>
        ) : attendance.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">Belum ada riwayat absensi.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {attendance.slice(0, 20).map((a) => (
              <div key={a.id} className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-slate-900">{formatShortDateId(a.tanggal)}</div>
                  <div className="text-slate-500">{a.shift}</div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="text-right font-mono">
                    <div className="text-emerald-700 font-bold">In: {a.jamMasuk || '-'}</div>
                    <div className="text-amber-700 font-bold">Out: {a.jamPulang || '-'}</div>
                  </div>
                  {(a.selfieInId || a.selfieOutId) && (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewPhoto({
                          id: a.selfieInId || a.selfieOutId,
                          title: `Selfie · ${formatShortDateId(a.tanggal)}`,
                        })
                      }
                      className="min-w-[34px] min-h-[34px] rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <CameraModal
        isOpen={cameraMode !== null}
        title={cameraMode === 'pulang' ? 'Selfie Absen Pulang' : 'Selfie Absen Masuk'}
        defaultFacingMode="user"
        allowGallery={false}
        watermarkLabel={`${petugasName} · Absen ${cameraMode === 'pulang' ? 'Pulang' : 'Masuk'}`}
        onClose={() => setCameraMode(null)}
        onCapture={(url) => void handleSelfieCaptured(url)}
      />

      <PhotoPreviewModal
        mediaId={previewPhoto?.id || null}
        title={previewPhoto?.title || ''}
        onClose={() => setPreviewPhoto(null)}
      />
    </div>
  );
}
