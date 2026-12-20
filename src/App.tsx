import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  ClipboardList,
  Clock,
  Home,
  LayoutGrid,
  Lock,
  LogOut,
  Package,
  ShieldAlert,
  Users,
  Wallet,
  Wrench,
  Loader2,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from '@/src/context/AuthContext';
import { OperationType, db, handleFirestoreError } from '@/src/lib/firebase';
import { getTodayIsoDate, matchesOperator } from '@/src/lib/format';
import { ErrorBoundary } from '@/src/components/ErrorBoundary';
import { LoginView } from '@/src/components/LoginView';
import { OfflineIndicator } from '@/src/components/OfflineIndicator';
import { PWAInstallButton } from '@/src/components/PWAInstallButton';
import { Toast, type ToastMessage, type ToastType } from '@/src/components/Toast';
import {
  WaCardExport,
  exportReportAsWaImage,
  type WaExportPayload,
} from '@/src/components/WaCardExport';
import { OperatorHomeTab } from '@/src/components/operator/OperatorHomeTab';
import { OperatorDailyForm } from '@/src/components/operator/OperatorDailyForm';
import { OperatorTasksTab } from '@/src/components/operator/OperatorTasksTab';
import { OperatorStokTab } from '@/src/components/operator/OperatorStokTab';
import { OperatorAttendanceTab } from '@/src/components/operator/OperatorAttendanceTab';
import { OperatorInsentifTab } from '@/src/components/operator/OperatorInsentifTab';
import { AdminDashboardTab } from '@/src/components/admin/AdminDashboardTab';
import { AdminTeamTab } from '@/src/components/admin/AdminTeamTab';
import { AdminAbsensiTab } from '@/src/components/admin/AdminAbsensiTab';
import { AdminTugasTab } from '@/src/components/admin/AdminTugasTab';
import { AdminStokTab } from '@/src/components/admin/AdminStokTab';
import {
  DEFAULT_INSTALASI_UNITS,
  DEFAULT_SETTINGS,
  DEFAULT_SHIFTS,
  DEFAULT_WORKLOAD_TIERS,
  type AdminTab,
  type AppSettings,
  type AttendanceRecord,
  type DailyReport,
  type Employee,
  type IncentiveClaim,
  type InventoryItem,
  type OperatorTab,
  type StockMutation,
  type TeamSchedule,
  type WorkOrder,
} from '@/src/types/pamdes';

function sortByDateDesc<T extends { tanggal: string; createdAt?: { toMillis?: () => number } }>(
  items: T[]
): T[] {
  return [...items].sort((a, b) => {
    if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
    const aMs = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
    const bMs = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
    return bMs - aMs;
  });
}

function PamdesWorkspace() {
  const { user, profile, accessSession, authReady, isAdmin, isActive, lockSession, logout } =
    useAuth();

  const [opTab, setOpTab] = useState<OperatorTab>('home');
  const [admTab, setAdmTab] = useState<AdminTab>('dash');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const [settings, setSettings] = useState<AppSettings>({
    ...DEFAULT_SETTINGS,
    updatedBy: 'system',
  });
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [schedules, setSchedules] = useState<TeamSchedule[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [mutations, setMutations] = useState<StockMutation[]>([]);
  const [reports, setReports] = useState<DailyReport[]>([]);
  const [tasks, setTasks] = useState<WorkOrder[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [claims, setClaims] = useState<IncentiveClaim[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const waCardRef = useRef<HTMLDivElement | null>(null);
  const [waPayload, setWaPayload] = useState<WaExportPayload | null>(null);

  const showToast = useCallback((message: string, type: ToastType = 'success') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), message, type });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  const uid = user?.uid || null;
  const emailVerified = Boolean(user?.emailVerified);
  const activeMode = accessSession?.mode || null;

  // Load settings even on Kode Akses screen so adminCodeHash & utilityName are ready
  useEffect(() => {
    if (!authReady || !uid || !emailVerified || !isActive) return;

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'config'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<AppSettings>;
          setSettings({
            utilityName: data.utilityName || DEFAULT_SETTINGS.utilityName,
            workloadTiers:
              Array.isArray(data.workloadTiers) && data.workloadTiers.length > 0
                ? data.workloadTiers
                : DEFAULT_WORKLOAD_TIERS,
            shifts:
              Array.isArray(data.shifts) && data.shifts.length > 0
                ? data.shifts
                : DEFAULT_SHIFTS,
            instalasiUnits:
              Array.isArray(data.instalasiUnits) && data.instalasiUnits.length > 0
                ? data.instalasiUnits
                : DEFAULT_INSTALASI_UNITS,
            adminCodeHash: typeof data.adminCodeHash === 'string' ? data.adminCodeHash : '',
            updatedBy: data.updatedBy || 'system',
            updatedAt: data.updatedAt,
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'settings/config')
    );

    return () => unsubSettings();
  }, [authReady, uid, emailVerified, isActive]);

  // Real-time operational subscriptions once accessSession is unlocked
  useEffect(() => {
    if (!authReady || !uid || !emailVerified || !isActive || !activeMode) {
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    const unsubs: (() => void)[] = [];

    // 1. Admin-only Employee Roster
    if (isAdmin && activeMode === 'admin') {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'employees'), limit(100)),
          (snap) => {
            setEmployees(
              snap.docs
                .map((d) => ({ id: d.id, ...(d.data() as Omit<Employee, 'id'>) }))
                .sort((a, b) => a.name.localeCompare(b.name))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'employees')
        )
      );
    }

    // 2. Schedules (team-scoped for operator, all for admin)
    unsubs.push(
      onSnapshot(
        isAdmin && activeMode === 'admin'
          ? query(collection(db, 'schedules'), limit(400))
          : query(collection(db, 'schedules'), where('scope', '==', 'team'), limit(400)),
        (snap) => {
          setSchedules(
            sortByDateDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TeamSchedule, 'id'>) }))
            )
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'schedules')
      )
    );

    // 3. Inventory (team-scoped)
    unsubs.push(
      onSnapshot(
        isAdmin && activeMode === 'admin'
          ? query(collection(db, 'inventory'), limit(150))
          : query(collection(db, 'inventory'), where('scope', '==', 'team'), limit(150)),
        (snap) => {
          setInventory(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<InventoryItem, 'id'>) }))
              .sort((a, b) => a.name.localeCompare(b.name))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'inventory')
      )
    );

    // 4. Stock Mutations
    unsubs.push(
      onSnapshot(
        isAdmin && activeMode === 'admin'
          ? query(collection(db, 'stockMutations'), limit(150))
          : query(collection(db, 'stockMutations'), where('actorUid', '==', uid), limit(100)),
        (snap) => {
          setMutations(
            sortByDateDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StockMutation, 'id'>) }))
            )
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'stockMutations')
      )
    );

    // 5. Reports
    unsubs.push(
      onSnapshot(
        isAdmin && activeMode === 'admin'
          ? query(collection(db, 'reports'), limit(150))
          : query(collection(db, 'reports'), where('ownerId', '==', uid), limit(100)),
        (snap) => {
          setReports(
            sortByDateDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DailyReport, 'id'>) }))
            )
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'reports')
      )
    );

    // 6. Work Orders
    unsubs.push(
      onSnapshot(
        isAdmin && activeMode === 'admin'
          ? query(collection(db, 'tasks'), limit(150))
          : query(collection(db, 'tasks'), where('scope', '==', 'team'), limit(120)),
        (snap) => {
          setTasks(
            sortByDateDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkOrder, 'id'>) }))
            )
          );
          setLoadingData(false);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'tasks')
      )
    );

    // 7. Attendance
    unsubs.push(
      onSnapshot(
        isAdmin && activeMode === 'admin'
          ? query(collection(db, 'attendance'), limit(150))
          : query(collection(db, 'attendance'), where('ownerId', '==', uid), limit(100)),
        (snap) => {
          setAttendance(
            sortByDateDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) }))
            )
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
      )
    );

    // 8. Monthly Incentive Claims
    unsubs.push(
      onSnapshot(
        isAdmin && activeMode === 'admin'
          ? query(collection(db, 'incentiveClaims'), limit(150))
          : query(collection(db, 'incentiveClaims'), where('ownerId', '==', uid), limit(100)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<IncentiveClaim, 'id'>) }))
            .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
          setClaims(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'incentiveClaims')
      )
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid, emailVerified, isAdmin, isActive, activeMode]);

  const actorName = accessSession?.name || profile?.displayName || 'Petugas';
  const employeeId = accessSession?.employeeId || '';

  const myReports = useMemo(
    () => reports.filter((r) => matchesOperator(r, employeeId, actorName)),
    [reports, employeeId, actorName]
  );

  const myAttendance = useMemo(
    () => attendance.filter((a) => matchesOperator(a, employeeId, actorName)),
    [attendance, employeeId, actorName]
  );

  const myClaims = useMemo(
    () => claims.filter((c) => matchesOperator(c, employeeId, actorName)),
    [claims, employeeId, actorName]
  );

  const myMutations = useMemo(
    () => mutations.filter((m) => matchesOperator(m, '', actorName)),
    [mutations, actorName]
  );

  const pendingWoCount = useMemo(
    () =>
      tasks.filter((t) => {
        if (t.status !== 'Menunggu') return false;
        if (activeMode === 'admin') return true;
        if (t.createdByRole === 'operator') return matchesOperator(t, employeeId, actorName);
        return true;
      }).length,
    [tasks, activeMode, employeeId, actorName]
  );

  const pendingClaimCount = useMemo(
    () => claims.filter((c) => c.status === 'Menunggu ACC').length,
    [claims]
  );

  const handleExportWa = useCallback(
    async (report: DailyReport, photoDataUrl: string | null) => {
      setWaPayload({ utilityName: settings.utilityName, report, photoDataUrl });
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 120)));
      await exportReportAsWaImage(waCardRef.current, report);
    },
    [settings.utilityName]
  );

  const handleBackupJson = () => {
    const payload = {
      version: 3,
      exportedAt: new Date().toISOString(),
      settings,
      employees,
      schedules,
      inventory,
      mutations,
      reports,
      tasks,
      attendance,
      claims,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup_pamdes_${getTodayIsoDate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup JSON lengkap berhasil diunduh.');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="w-6 h-6 animate-spin text-brand-600" />
        <p className="text-sm font-medium">Menyiapkan PAMDES Ops...</p>
      </div>
    );
  }

  if (!user || !user.emailVerified || !accessSession) {
    return (
      <LoginView
        storedAdminCodeHash={settings.adminCodeHash}
        utilityName={settings.utilityName}
      />
    );
  }

  if (!isActive) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">Akun Dinonaktifkan</h1>
          <p className="text-sm text-slate-600">
            Hubungi Admin PAMDES untuk mengaktifkan kembali akses akun Anda.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold"
          >
            Keluar
          </button>
        </div>
      </div>
    );
  }

  const opNavItems: { id: OperatorTab; label: string; icon: typeof ClipboardList; badge?: number }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'harian', label: 'Harian', icon: ClipboardList },
    { id: 'tugas', label: 'Tugas', icon: Wrench, badge: pendingWoCount },
    { id: 'stok', label: 'Stok', icon: Package },
    { id: 'absen', label: 'Absen', icon: Clock },
    { id: 'insentif', label: 'Klaim', icon: Wallet },
  ];

  const admNavItems: { id: AdminTab; label: string; icon: typeof BarChart3; badge?: number }[] = [
    { id: 'dash', label: 'Home', icon: BarChart3 },
    { id: 'tim', label: 'Tim', icon: Users },
    { id: 'absensi', label: 'Absen', icon: Clock },
    { id: 'tugas', label: 'Tugas', icon: Wrench, badge: pendingClaimCount },
    { id: 'stok', label: 'Stok', icon: Package },
  ];

  const opMobileNavItems: { id: OperatorTab; label: string; icon: typeof ClipboardList; badge?: number }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'harian', label: 'Harian', icon: ClipboardList },
    { id: 'tugas', label: 'Tugas', icon: Wrench, badge: pendingWoCount },
    { id: 'absen', label: 'Absen', icon: Clock },
  ];

  const isAdmView = activeMode === 'admin' && isAdmin;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      <OfflineIndicator />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30 no-print">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-100">
          <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 p-0.5 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
            <img
              src="/pwa-192x192.png"
              alt="PAMDES Tirta Makmur"
              className="w-full h-full object-contain"
            />
          </div>
          <span className="text-base font-bold text-slate-900 truncate">PAMDES Ops</span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {(isAdmView ? admNavItems : opNavItems).map((item) => {
            const Icon = item.icon;
            const active = isAdmView ? admTab === item.id : opTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  isAdmView ? setAdmTab(item.id as AdminTab) : setOpTab(item.id as OperatorTab)
                }
                className={`w-full min-h-[42px] px-3 rounded-xl text-sm font-semibold flex items-center justify-between gap-2 transition-colors ${
                  active
                    ? 'bg-brand-50 text-brand-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="font-mono text-xs font-bold text-rose-600">{item.badge}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 space-y-2.5">
          <PWAInstallButton variant="sidebar" />
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 truncate">{actorName}</div>
            <div className="text-xs text-slate-500">
              {isAdmView ? 'Panel Admin' : accessSession.jabatan}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={lockSession}
              className="min-h-[38px] rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Kunci</span>
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="min-h-[38px] rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Compact Header (<= 52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-13 px-3.5 bg-white/95 backdrop-blur-md border-b border-slate-200 flex items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 p-0.5 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
            <img
              src="/pwa-192x192.png"
              alt="PAMDES Tirta Makmur"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0 leading-tight">
            <div className="text-sm font-bold text-slate-900 truncate">
              {isAdmView ? 'Admin PAMDES' : 'Operator PAMDES'}
            </div>
            <div className="text-[10px] text-slate-500 truncate">{actorName}</div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton variant="header" />
          <button
            type="button"
            onClick={lockSession}
            aria-label="Kunci dan ganti kode akses"
            className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 shrink-0"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Ganti</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 lg:pl-64 pb-24 lg:pb-10 print-area">
        <div className="max-w-5xl mx-auto px-3.5 py-4 sm:px-6 lg:px-8 lg:py-7">
          {isAdmView ? (
            <>
              {admTab === 'dash' && (
                <AdminDashboardTab
                  utilityName={settings.utilityName}
                  employees={employees}
                  reports={reports}
                  tasks={tasks}
                  inventory={inventory}
                  claims={claims}
                  loading={loadingData}
                  onNavigate={setAdmTab}
                  onExportWa={handleExportWa}
                  onToast={showToast}
                />
              )}
              {admTab === 'tim' && (
                <AdminTeamTab
                  uid={user.uid}
                  settings={settings}
                  employees={employees}
                  onToast={showToast}
                  onBackupJson={handleBackupJson}
                />
              )}
              {admTab === 'absensi' && (
                <AdminAbsensiTab
                  uid={user.uid}
                  settings={settings}
                  employees={employees}
                  schedules={schedules}
                  attendance={attendance}
                  onToast={showToast}
                />
              )}
              {admTab === 'tugas' && (
                <AdminTugasTab
                  uid={user.uid}
                  settings={settings}
                  tasks={tasks}
                  claims={claims}
                  onToast={showToast}
                />
              )}
              {admTab === 'stok' && (
                <AdminStokTab
                  uid={user.uid}
                  actorName={actorName}
                  utilityName={settings.utilityName}
                  inventory={inventory}
                  mutations={mutations}
                  onToast={showToast}
                />
              )}
            </>
          ) : (
            <>
              {opTab === 'home' && (
                <OperatorHomeTab
                  uid={user.uid}
                  employeeId={employeeId}
                  petugasName={actorName}
                  utilityName={settings.utilityName}
                  tasks={tasks}
                  reports={myReports}
                  attendance={myAttendance}
                  schedules={schedules}
                  claims={myClaims}
                  loading={loadingData}
                  onNavigate={setOpTab}
                />
              )}
              {opTab === 'harian' && (
                <OperatorDailyForm
                  uid={user.uid}
                  employeeId={employeeId}
                  petugasName={actorName}
                  settings={settings}
                  reports={myReports}
                  onToast={showToast}
                  onExportWa={handleExportWa}
                />
              )}
              {opTab === 'tugas' && (
                <OperatorTasksTab
                  uid={user.uid}
                  employeeId={employeeId}
                  operatorName={actorName}
                  tasks={tasks}
                  inventory={inventory}
                  loading={loadingData}
                  onToast={showToast}
                />
              )}
              {opTab === 'stok' && (
                <OperatorStokTab
                  uid={user.uid}
                  actorName={actorName}
                  inventory={inventory}
                  mutations={myMutations}
                  onToast={showToast}
                />
              )}
              {opTab === 'absen' && (
                <OperatorAttendanceTab
                  uid={user.uid}
                  employeeId={employeeId}
                  petugasName={actorName}
                  settings={settings}
                  schedules={schedules}
                  attendance={myAttendance}
                  loading={loadingData}
                  onToast={showToast}
                />
              )}
              {opTab === 'insentif' && (
                <OperatorInsentifTab
                  uid={user.uid}
                  employeeId={employeeId}
                  petugasName={actorName}
                  utilityName={settings.utilityName}
                  tasks={tasks}
                  claims={myClaims}
                  reports={myReports}
                  onExportWa={handleExportWa}
                  onToast={showToast}
                />
              )}
            </>
          )}
        </div>
      </main>

      {/* Mobile 5-Tab Bottom Navigation — Spacious & Neat */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-2px_12px_rgba(15,23,42,0.04)] safe-bottom no-print">
        <div className="grid grid-cols-5 items-center h-16 px-1">
          {isAdmView ? (
            admNavItems.map((item) => {
              const Icon = item.icon;
              const active = admTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAdmTab(item.id)}
                  className="min-h-[52px] flex flex-col items-center justify-center gap-1 transition-colors"
                >
                  <span
                    className={`relative px-3.5 py-1 rounded-full transition-colors ${
                      active ? 'bg-brand-50 text-brand-700' : 'text-slate-500'
                    }`}
                  >
                    <Icon className="w-[19px] h-[19px]" />
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="absolute -top-0.5 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-mono font-bold flex items-center justify-center ring-2 ring-white">
                        {item.badge}
                      </span>
                    )}
                  </span>
                  <span
                    className={`text-[10px] leading-none font-semibold ${
                      active ? 'text-brand-700' : 'text-slate-500'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })
          ) : (
            <>
              {opMobileNavItems.map((item) => {
                const Icon = item.icon;
                const active = opTab === item.id && !moreMenuOpen;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setOpTab(item.id);
                      setMoreMenuOpen(false);
                    }}
                    className="min-h-[52px] flex flex-col items-center justify-center gap-1 transition-colors"
                  >
                    <span
                      className={`relative px-3.5 py-1 rounded-full transition-colors ${
                        active ? 'bg-brand-50 text-brand-700' : 'text-slate-500'
                      }`}
                    >
                      <Icon className="w-[19px] h-[19px]" />
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span className="absolute -top-0.5 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-mono font-bold flex items-center justify-center ring-2 ring-white">
                          {item.badge}
                        </span>
                      )}
                    </span>
                    <span
                      className={`text-[10px] leading-none font-semibold ${
                        active ? 'text-brand-700' : 'text-slate-500'
                      }`}
                    >
                      {item.label}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setMoreMenuOpen((prev) => !prev)}
                className="min-h-[52px] flex flex-col items-center justify-center gap-1 transition-colors"
              >
                <span
                  className={`relative px-3.5 py-1 rounded-full transition-colors ${
                    moreMenuOpen || opTab === 'stok' || opTab === 'insentif'
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-slate-500'
                  }`}
                >
                  <LayoutGrid className="w-[19px] h-[19px]" />
                </span>
                <span
                  className={`text-[10px] leading-none font-semibold ${
                    moreMenuOpen || opTab === 'stok' || opTab === 'insentif'
                      ? 'text-brand-700'
                      : 'text-slate-500'
                  }`}
                >
                  Lainnya
                </span>
              </button>
            </>
          )}
        </div>
      </nav>

      {/* Slide-up Menu Sheet for Operator (Stok Barang, Klaim Insentif, Akun) */}
      {!isAdmView && moreMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[2px] flex items-end no-print"
          onClick={() => setMoreMenuOpen(false)}
        >
          <div
            className="w-full bg-white rounded-t-3xl p-5 pb-7 space-y-4 shadow-2xl safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto -mt-1" />
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Menu Lainnya</h3>
                <p className="text-[11px] text-slate-500">{actorName} · {accessSession.jabatan}</p>
              </div>
              <button
                type="button"
                onClick={() => setMoreMenuOpen(false)}
                aria-label="Tutup menu"
                className="min-w-[34px] min-h-[34px] rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setOpTab('stok');
                  setMoreMenuOpen(false);
                }}
                className={`text-left p-4 rounded-2xl border transition-colors space-y-2 ${
                  opTab === 'stok'
                    ? 'bg-brand-50 border-brand-200'
                    : 'bg-slate-50 border-slate-200/80 hover:border-brand-200'
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                  <Package className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">Stok Barang</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Ambil & cek riwayat</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpTab('insentif');
                  setMoreMenuOpen(false);
                }}
                className={`text-left p-4 rounded-2xl border transition-colors space-y-2 ${
                  opTab === 'insentif'
                    ? 'bg-brand-50 border-brand-200'
                    : 'bg-slate-50 border-slate-200/80 hover:border-brand-200'
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">Klaim Insentif</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Ajukan klaim bulanan</div>
                </div>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  lockSession();
                }}
                className="min-h-[42px] rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Ganti Kode</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  void logout();
                }}
                className="min-h-[42px] rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar Akun</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <WaCardExport cardRef={waCardRef} payload={waPayload} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PamdesWorkspace />
      </AuthProvider>
    </ErrorBoundary>
  );
}
