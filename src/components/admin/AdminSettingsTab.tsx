import { useRef, useState } from 'react';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Bell,
  BellOff,
  Building2,
  CheckCircle2,
  Clock,
  Database,
  Download,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  User,
  Users,
  Volume2,
  Wrench,
  X,
} from 'lucide-react';
import { OperationType, db, handleFirestoreError } from '@/src/lib/firebase';
import { hashAccessCode, normalizeAccessCode } from '@/src/lib/crypto';
import { clampString } from '@/src/lib/format';
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  type NotificationPrefs,
} from '@/src/lib/notifications';
import { PWAInstallButton } from '@/src/components/PWAInstallButton';
import {
  DEFAULT_ADMIN_CODE,
  LIMITS,
  type AdminTab,
  type AppSettings,
} from '@/src/types/pamdes';
import type { ToastType } from '@/src/components/Toast';

interface AdminSettingsTabProps {
  uid: string;
  email: string;
  displayName: string;
  settings: AppSettings;
  notifPrefs: NotificationPrefs;
  onUpdateNotifPrefs: (next: NotificationPrefs) => void;
  onTestNotification: () => void;
  onNavigate: (tab: AdminTab) => void;
  onLockSession: () => void;
  onLogout: () => void;
  onBackupJson: () => void;
  onToast: (msg: string, type?: ToastType) => void;
  counts: {
    employees: number;
    schedules: number;
    inventory: number;
    mutations: number;
    reports: number;
    tasks: number;
    attendance: number;
    claims: number;
  };
}

type SettingSubTab = 'profil' | 'notifikasi' | 'backup' | 'instalasi';

interface BackupPayload {
  version?: number;
  exportedAt?: string;
  settings?: Partial<AppSettings>;
  employees?: Record<string, unknown>[];
  schedules?: Record<string, unknown>[];
  inventory?: Record<string, unknown>[];
  mutations?: Record<string, unknown>[];
  reports?: Record<string, unknown>[];
  tasks?: Record<string, unknown>[];
  attendance?: Record<string, unknown>[];
  claims?: Record<string, unknown>[];
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const VALID_MONTH_RE = /^[0-9]{4}-[0-9]{2}$/;
const VALID_HEX64_RE = /^[a-f0-9]{64}$/;

function asString(val: unknown, fallback = '', maxLen = 500): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function asNumber(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function AdminSettingsTab({
  uid,
  email,
  displayName,
  settings,
  notifPrefs,
  onUpdateNotifPrefs,
  onTestNotification,
  onNavigate,
  onLockSession,
  onLogout,
  onBackupJson,
  onToast,
  counts,
}: AdminSettingsTabProps) {
  const [subTab, setSubTab] = useState<SettingSubTab>('profil');

  // Profil & Usaha state
  const [adminName, setAdminName] = useState(displayName);
  const [utilityName, setUtilityName] = useState(settings.utilityName);
  const [newAdminCode, setNewAdminCode] = useState('');
  const [savingProfil, setSavingProfil] = useState(false);

  // Notification permission state
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserNotificationPermission()
  );
  const [requestingPerm, setRequestingPerm] = useState(false);

  // Instalasi Units state
  const [unitsDraft, setUnitsDraft] = useState<string[]>(settings.instalasiUnits);
  const [newUnit, setNewUnit] = useState('');
  const [savingUnits, setSavingUnits] = useState(false);

  // Backup & Restore state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingRestore, setPendingRestore] = useState<BackupPayload | null>(null);
  const [restoreFileName, setRestoreFileName] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState('');

  const handleSaveProfil = async (e: React.FormEvent) => {
    e.preventDefault();
    const safeAdminName = clampString(adminName, LIMITS.DISPLAY_NAME_MAX);
    const safeUtilityName = clampString(utilityName, LIMITS.UTILITY_NAME_MAX);

    if (safeAdminName.length < 2) {
      return onToast('Nama Admin minimal 2 karakter.', 'error');
    }
    if (safeUtilityName.length < 2) {
      return onToast('Nama unit PAMDES minimal 2 karakter.', 'error');
    }

    let adminCodeHash = settings.adminCodeHash;
    if (newAdminCode.trim()) {
      const cleanAdmin = normalizeAccessCode(newAdminCode);
      if (cleanAdmin.length < 4 || cleanAdmin.length > 20) {
        return onToast('PIN / Kode akses Admin harus 4–20 huruf/angka.', 'error');
      }
      adminCodeHash = await hashAccessCode(cleanAdmin);
    } else if (!adminCodeHash) {
      adminCodeHash = await hashAccessCode(DEFAULT_ADMIN_CODE);
    }

    setSavingProfil(true);
    try {
      await updateDoc(doc(db, 'users', uid), {
        displayName: safeAdminName,
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'settings', 'config'), {
        utilityName: safeUtilityName,
        workloadTiers: settings.workloadTiers,
        shifts: settings.shifts,
        instalasiUnits: settings.instalasiUnits.slice(0, LIMITS.INSTALASI_MAX),
        adminCodeHash,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });

      setNewAdminCode('');
      onToast('Profil Admin & pengaturan usaha berhasil disimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/config');
    } finally {
      setSavingProfil(false);
    }
  };

  const handleRequestPermission = async () => {
    setRequestingPerm(true);
    try {
      const perm = await requestBrowserNotificationPermission();
      setNotifPerm(perm);
      if (perm === 'granted') {
        onToast('Notifikasi HP berhasil diaktifkan.');
        onTestNotification();
      } else if (perm === 'denied') {
        onToast('Izin notifikasi ditolak browser. Aktifkan melalui Pengaturan Situs HP.', 'error');
      } else if (perm === 'unsupported') {
        onToast('Browser ini tidak mendukung notifikasi sistem.', 'info');
      }
    } finally {
      setRequestingPerm(false);
    }
  };

  const handleAddUnit = () => {
    const clean = clampString(newUnit, 80);
    if (!clean) return onToast('Nama unit instalasi wajib diisi.', 'error');
    if (unitsDraft.length >= LIMITS.INSTALASI_MAX) {
      return onToast(`Maksimal ${LIMITS.INSTALASI_MAX} unit instalasi.`, 'error');
    }
    if (unitsDraft.some((u) => u.toLowerCase() === clean.toLowerCase())) {
      return onToast('Unit instalasi tersebut sudah ada.', 'error');
    }
    setUnitsDraft((prev) => [...prev, clean]);
    setNewUnit('');
  };

  const handleSaveUnits = async () => {
    if (unitsDraft.length < 1) {
      return onToast('Minimal 1 unit instalasi harus tersedia.', 'error');
    }
    setSavingUnits(true);
    try {
      await setDoc(doc(db, 'settings', 'config'), {
        utilityName: settings.utilityName,
        workloadTiers: settings.workloadTiers,
        shifts: settings.shifts,
        instalasiUnits: unitsDraft.slice(0, LIMITS.INSTALASI_MAX),
        adminCodeHash: settings.adminCodeHash || (await hashAccessCode(DEFAULT_ADMIN_CODE)),
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
      onToast('Daftar unit instalasi tersimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/config');
    } finally {
      setSavingUnits(false);
    }
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Format JSON tidak valid.');
      }
      const hasAnySection =
        Boolean(parsed.settings) ||
        Array.isArray(parsed.employees) ||
        Array.isArray(parsed.schedules) ||
        Array.isArray(parsed.inventory) ||
        Array.isArray(parsed.mutations) ||
        Array.isArray(parsed.reports) ||
        Array.isArray(parsed.tasks) ||
        Array.isArray(parsed.attendance) ||
        Array.isArray(parsed.claims);

      if (!hasAnySection) {
        return onToast('File JSON tidak berisi data backup PAMDES.', 'error');
      }

      setRestoreFileName(file.name);
      setPendingRestore(parsed);
    } catch {
      onToast('Gagal membaca file JSON backup. Pastikan file valid.', 'error');
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setRestoring(true);
    let restoredCount = 0;
    let skippedCount = 0;

    try {
      // 1. Settings
      if (pendingRestore.settings && typeof pendingRestore.settings === 'object') {
        setRestoreProgress('Memulihkan pengaturan usaha...');
        const s = pendingRestore.settings;
        const utilName = asString(s.utilityName, settings.utilityName, LIMITS.UTILITY_NAME_MAX);
        const tiers =
          Array.isArray(s.workloadTiers) && s.workloadTiers.length > 0
            ? s.workloadTiers.slice(0, 10)
            : settings.workloadTiers;
        const shifts =
          Array.isArray(s.shifts) && s.shifts.length > 0
            ? s.shifts.slice(0, 10)
            : settings.shifts;
        const units =
          Array.isArray(s.instalasiUnits) && s.instalasiUnits.length > 0
            ? s.instalasiUnits.slice(0, 20)
            : settings.instalasiUnits;
        const codeHash =
          typeof s.adminCodeHash === 'string' && s.adminCodeHash.length <= 64 && s.adminCodeHash.length > 0
            ? s.adminCodeHash
            : settings.adminCodeHash;

        await setDoc(doc(db, 'settings', 'config'), {
          utilityName: utilName.length >= 2 ? utilName : settings.utilityName,
          workloadTiers: tiers,
          shifts,
          instalasiUnits: units,
          adminCodeHash: codeHash,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
        restoredCount += 1;
      }

      // 2. Employees
      if (Array.isArray(pendingRestore.employees)) {
        setRestoreProgress('Memulihkan data karyawan...');
        for (const raw of pendingRestore.employees) {
          const id = asString(raw.id);
          const name = asString(raw.name, '', 100);
          const jabatan = asString(raw.jabatan, 'Operator Lapangan', 80);
          const status = raw.status === 'inactive' ? 'inactive' : 'active';
          const codeHash = asString(raw.codeHash);
          if (!VALID_ID_RE.test(id) || name.length < 2 || jabatan.length < 2 || !VALID_HEX64_RE.test(codeHash)) {
            skippedCount += 1;
            continue;
          }
          try {
            const ref = doc(db, 'employees', id);
            const snap = await getDoc(ref);
            await setDoc(ref, {
              name,
              jabatan,
              status,
              codeHash,
              createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            restoredCount += 1;
          } catch {
            skippedCount += 1;
          }
        }
      }

      // 3. Schedules
      if (Array.isArray(pendingRestore.schedules)) {
        setRestoreProgress('Memulihkan jadwal shift...');
        for (const raw of pendingRestore.schedules) {
          const id = asString(raw.id);
          const tanggal = asString(raw.tanggal);
          const employeeId = asString(raw.employeeId);
          const employeeName = asString(raw.employeeName, '', 100);
          const shiftLabel = asString(raw.shiftLabel, '', 60);
          const note = asString(raw.note, '', 200);
          if (
            !VALID_ID_RE.test(id) ||
            !VALID_DATE_RE.test(tanggal) ||
            !VALID_ID_RE.test(employeeId) ||
            !employeeName ||
            !shiftLabel
          ) {
            skippedCount += 1;
            continue;
          }
          try {
            const ref = doc(db, 'schedules', id);
            const snap = await getDoc(ref);
            await setDoc(ref, {
              tanggal,
              employeeId,
              employeeName,
              shiftLabel,
              note,
              scope: 'team',
              updatedBy: uid,
              createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            restoredCount += 1;
          } catch {
            skippedCount += 1;
          }
        }
      }

      // 4. Inventory
      if (Array.isArray(pendingRestore.inventory)) {
        setRestoreProgress('Memulihkan stok barang...');
        for (const raw of pendingRestore.inventory) {
          const id = asString(raw.id);
          const sku = asString(raw.sku);
          const name = asString(raw.name, '', 120);
          const category = asString(raw.category, 'Material', 60);
          const unit = asString(raw.unit, 'pcs', 20);
          const stock = Math.max(0, Math.min(100000000, asNumber(raw.stock, 0)));
          const minStock = Math.max(0, Math.min(100000000, asNumber(raw.minStock, 0)));
          if (!VALID_ID_RE.test(id) || sku.length < 2 || !/^[a-zA-Z0-9_-]+$/.test(sku) || name.length < 2) {
            skippedCount += 1;
            continue;
          }
          try {
            const ref = doc(db, 'inventory', id);
            const snap = await getDoc(ref);
            await setDoc(ref, {
              sku,
              name,
              category,
              unit,
              stock,
              minStock,
              scope: 'team',
              createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            restoredCount += 1;
          } catch {
            skippedCount += 1;
          }
        }
      }

      // 5. Stock Mutations (immutable: create only)
      if (Array.isArray(pendingRestore.mutations)) {
        setRestoreProgress('Memulihkan riwayat mutasi stok...');
        for (const raw of pendingRestore.mutations) {
          const id = asString(raw.id);
          const itemId = asString(raw.itemId);
          const itemName = asString(raw.itemName, '', 120);
          const unit = asString(raw.unit, 'pcs', 20);
          const type = raw.type === 'Masuk' || raw.type === 'Keluar' ? raw.type : 'Masuk';
          const qty = Math.max(0, asNumber(raw.qty, 0));
          const stockAfter = Math.max(0, asNumber(raw.stockAfter, 0));
          const validSources = ['Restock Admin', 'Koreksi Admin', 'Ambil Langsung OPT', 'Tugas WO'];
          const source = validSources.includes(asString(raw.source))
            ? asString(raw.source)
            : 'Koreksi Admin';
          const tanggal = asString(raw.tanggal);
          if (!VALID_ID_RE.test(id) || !VALID_ID_RE.test(itemId) || !itemName || qty <= 0 || !VALID_DATE_RE.test(tanggal)) {
            skippedCount += 1;
            continue;
          }
          try {
            const ref = doc(db, 'stockMutations', id);
            const snap = await getDoc(ref);
            if (snap.exists()) {
              continue;
            }
            await setDoc(ref, {
              itemId,
              itemName,
              unit,
              type,
              qty,
              stockAfter,
              source,
              refCode: asString(raw.refCode, '', 40),
              actorUid: uid,
              actorName: asString(raw.actorName, displayName || 'Admin', 100),
              note: asString(raw.note, '', 300),
              tanggal,
              createdAt: serverTimestamp(),
            });
            restoredCount += 1;
          } catch {
            skippedCount += 1;
          }
        }
      }

      // 6. Daily Reports
      if (Array.isArray(pendingRestore.reports)) {
        setRestoreProgress('Memulihkan laporan harian...');
        for (const raw of pendingRestore.reports) {
          const id = asString(raw.id);
          const reportCode = asString(raw.reportCode);
          const tanggal = asString(raw.tanggal);
          const shift = asString(raw.shift, 'Pagi', 60);
          const petugasName = asString(raw.petugasName, 'Petugas', 100);
          const meterAwal = Math.max(0, asNumber(raw.meterAwal, 0));
          const meterAkhir = Math.max(meterAwal, asNumber(raw.meterAkhir, meterAwal));
          const produksi = Number((meterAkhir - meterAwal).toFixed(2));
          const ph = Math.max(0, Math.min(14, asNumber(raw.ph, 7)));
          const ntu = Math.max(0, Math.min(10000, asNumber(raw.ntu, 0)));
          const klor = Math.max(0, Math.min(100, asNumber(raw.klor, 0)));
          const instalasi =
            Array.isArray(raw.instalasi) && raw.instalasi.length > 0
              ? raw.instalasi.slice(0, 20)
              : [{ nama: 'Instalasi Utama', status: 'Normal' }];
          if (
            !VALID_ID_RE.test(id) ||
            reportCode.length < 3 ||
            !/^[a-zA-Z0-9_-]+$/.test(reportCode) ||
            !VALID_DATE_RE.test(tanggal)
          ) {
            skippedCount += 1;
            continue;
          }
          try {
            const ref = doc(db, 'reports', id);
            const snap = await getDoc(ref);
            await setDoc(ref, {
              reportCode: snap.exists() ? snap.data().reportCode : reportCode,
              tanggal,
              shift,
              ownerId: snap.exists() ? snap.data().ownerId : uid,
              employeeId: asString(raw.employeeId, '', 128),
              petugasName,
              meterAwal,
              meterAkhir,
              produksi,
              ph,
              ntu,
              klor,
              instalasi,
              hasAlert: Boolean(raw.hasAlert),
              catatan: asString(raw.catatan, '', 600),
              photoId: asString(raw.photoId, '', 128),
              createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            restoredCount += 1;
          } catch {
            skippedCount += 1;
          }
        }
      }

      // 7. Work Orders
      if (Array.isArray(pendingRestore.tasks)) {
        setRestoreProgress('Memulihkan data tugas / WO...');
        for (const raw of pendingRestore.tasks) {
          const id = asString(raw.id);
          const woCode = asString(raw.woCode);
          const tanggal = asString(raw.tanggal);
          const jenis = asString(raw.jenis, 'Perbaikan', 60);
          const pelanggan = asString(raw.pelanggan, '', 120);
          const alamat = asString(raw.alamat, '', 240);
          const status =
            raw.status === 'Selesai' || raw.status === 'Tervalidasi' ? raw.status : 'Menunggu';
          const beban = asString(raw.beban, 'Belum Dinilai', 60);
          const insentif = Math.max(0, Math.round(asNumber(raw.insentif, 0)));
          const usedItems = Array.isArray(raw.usedItems) ? raw.usedItems.slice(0, 20) : [];
          if (
            !VALID_ID_RE.test(id) ||
            woCode.length < 3 ||
            !/^[a-zA-Z0-9_-]+$/.test(woCode) ||
            !VALID_DATE_RE.test(tanggal) ||
            pelanggan.length < 2 ||
            alamat.length < 3
          ) {
            skippedCount += 1;
            continue;
          }
          try {
            const ref = doc(db, 'tasks', id);
            const snap = await getDoc(ref);
            if (!snap.exists()) {
              // Create rule-compliant Menunggu draft first
              await setDoc(ref, {
                woCode,
                scope: 'team',
                tanggal,
                jenis,
                pelanggan,
                alamat,
                catatan: asString(raw.catatan, '', 600),
                status: 'Menunggu',
                beban: 'Belum Dinilai',
                insentif: 0,
                createdBy: uid,
                createdByRole: 'admin',
                operatorId: asString(raw.operatorId, '', 128),
                employeeId: asString(raw.employeeId, '', 128),
                operatorName: asString(raw.operatorName, '', 100),
                material: asString(raw.material, '', 500),
                usedItems,
                catatanSelesai: asString(raw.catatanSelesai, '', 600),
                photoId: asString(raw.photoId, '', 128),
                completedAt: asString(raw.completedAt, '', 40),
                validatedBy: '',
                validatedAt: asString(raw.validatedAt, '', 40),
                claimId: '',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              if (status !== 'Menunggu' || insentif > 0 || raw.claimId || raw.validatedBy) {
                await updateDoc(ref, {
                  status,
                  beban,
                  insentif,
                  validatedBy: asString(raw.validatedBy, '', 128),
                  validatedAt: asString(raw.validatedAt, '', 40),
                  claimId: asString(raw.claimId, '', 128),
                  updatedAt: serverTimestamp(),
                });
              }
            } else {
              await updateDoc(ref, {
                tanggal,
                jenis,
                pelanggan,
                alamat,
                catatan: asString(raw.catatan, '', 600),
                status,
                beban,
                insentif,
                operatorId: asString(raw.operatorId, '', 128),
                employeeId: asString(raw.employeeId, '', 128),
                operatorName: asString(raw.operatorName, '', 100),
                material: asString(raw.material, '', 500),
                usedItems,
                catatanSelesai: asString(raw.catatanSelesai, '', 600),
                photoId: asString(raw.photoId, '', 128),
                completedAt: asString(raw.completedAt, '', 40),
                validatedBy: asString(raw.validatedBy, '', 128),
                validatedAt: asString(raw.validatedAt, '', 40),
                claimId: asString(raw.claimId, '', 128),
                updatedAt: serverTimestamp(),
              });
            }
            restoredCount += 1;
          } catch {
            skippedCount += 1;
          }
        }
      }

      // 8. Attendance
      if (Array.isArray(pendingRestore.attendance)) {
        setRestoreProgress('Memulihkan data absensi...');
        for (const raw of pendingRestore.attendance) {
          const id = asString(raw.id);
          const tanggal = asString(raw.tanggal);
          const petugasName = asString(raw.petugasName, 'Petugas', 100);
          const shift = asString(raw.shift, 'Pagi', 60);
          const jamMasuk = asString(raw.jamMasuk, '08:00', 12);
          const jamPulang = asString(raw.jamPulang, '', 12);
          if (!VALID_ID_RE.test(id) || !VALID_DATE_RE.test(tanggal) || jamMasuk.length < 4) {
            skippedCount += 1;
            continue;
          }
          try {
            const ref = doc(db, 'attendance', id);
            const snap = await getDoc(ref);
            if (!snap.exists()) {
              await setDoc(ref, {
                ownerId: uid,
                employeeId: asString(raw.employeeId, '', 128),
                petugasName,
                tanggal,
                shift,
                jamMasuk,
                jamPulang: '',
                selfieInId: asString(raw.selfieInId, '', 128),
                selfieOutId: asString(raw.selfieOutId, '', 128),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              if (jamPulang) {
                await updateDoc(ref, {
                  jamPulang,
                  selfieOutId: asString(raw.selfieOutId, '', 128),
                  updatedAt: serverTimestamp(),
                });
              }
            } else {
              await updateDoc(ref, {
                employeeId: asString(raw.employeeId, '', 128),
                petugasName,
                shift,
                jamMasuk,
                jamPulang,
                selfieInId: asString(raw.selfieInId, '', 128),
                selfieOutId: asString(raw.selfieOutId, '', 128),
                updatedAt: serverTimestamp(),
              });
            }
            restoredCount += 1;
          } catch {
            skippedCount += 1;
          }
        }
      }

      // 9. Incentive Claims
      if (Array.isArray(pendingRestore.claims)) {
        setRestoreProgress('Memulihkan klaim insentif...');
        for (const raw of pendingRestore.claims) {
          const id = asString(raw.id);
          const claimCode = asString(raw.claimCode);
          const monthKey = asString(raw.monthKey);
          const petugasName = asString(raw.petugasName, 'Petugas', 100);
          const taskIds = Array.isArray(raw.taskIds)
            ? raw.taskIds.filter((t): t is string => typeof t === 'string' && t.length > 0).slice(0, 50)
            : [];
          const taskCount = Math.max(1, Math.min(50, Math.round(asNumber(raw.taskCount, taskIds.length))));
          const totalAmount = Math.max(0, Math.round(asNumber(raw.totalAmount, 0)));
          const status =
            raw.status === 'Disetujui' || raw.status === 'Ditolak' ? raw.status : 'Menunggu ACC';
          if (
            !VALID_ID_RE.test(id) ||
            claimCode.length < 3 ||
            !/^[a-zA-Z0-9_-]+$/.test(claimCode) ||
            !VALID_MONTH_RE.test(monthKey) ||
            taskIds.length === 0
          ) {
            skippedCount += 1;
            continue;
          }
          try {
            const ref = doc(db, 'incentiveClaims', id);
            const snap = await getDoc(ref);
            if (!snap.exists()) {
              await setDoc(ref, {
                claimCode,
                monthKey,
                ownerId: uid,
                employeeId: asString(raw.employeeId, '', 128),
                petugasName,
                taskCount,
                totalAmount,
                taskIds,
                status: 'Menunggu ACC',
                note: asString(raw.note, '', 400),
                adminNote: '',
                reviewedBy: '',
                reviewedAt: '',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              if (status !== 'Menunggu ACC' || raw.adminNote || raw.reviewedBy) {
                await updateDoc(ref, {
                  status,
                  adminNote: asString(raw.adminNote, '', 400),
                  reviewedBy: asString(raw.reviewedBy, '', 128),
                  reviewedAt: asString(raw.reviewedAt, '', 40),
                  updatedAt: serverTimestamp(),
                });
              }
            } else {
              await updateDoc(ref, {
                status,
                adminNote: asString(raw.adminNote, '', 400),
                reviewedBy: asString(raw.reviewedBy, '', 128),
                reviewedAt: asString(raw.reviewedAt, '', 40),
                updatedAt: serverTimestamp(),
              });
            }
            restoredCount += 1;
          } catch {
            skippedCount += 1;
          }
        }
      }

      setPendingRestore(null);
      setRestoreFileName('');
      if (skippedCount > 0) {
        onToast(
          `Restore selesai: ${restoredCount} data dipulihkan, ${skippedCount} dilewati.`,
          'info'
        );
      } else {
        onToast(`Restore berhasil: ${restoredCount} data dipulihkan ke database.`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'restore');
    } finally {
      setRestoring(false);
      setRestoreProgress('');
    }
  };

  const restoreSummary = pendingRestore
    ? [
        { label: 'Pengaturan Usaha', count: pendingRestore.settings ? 1 : 0 },
        { label: 'Karyawan', count: Array.isArray(pendingRestore.employees) ? pendingRestore.employees.length : 0 },
        { label: 'Jadwal Shift', count: Array.isArray(pendingRestore.schedules) ? pendingRestore.schedules.length : 0 },
        { label: 'Stok Barang', count: Array.isArray(pendingRestore.inventory) ? pendingRestore.inventory.length : 0 },
        { label: 'Mutasi Stok', count: Array.isArray(pendingRestore.mutations) ? pendingRestore.mutations.length : 0 },
        { label: 'Laporan Harian', count: Array.isArray(pendingRestore.reports) ? pendingRestore.reports.length : 0 },
        { label: 'Tugas / WO', count: Array.isArray(pendingRestore.tasks) ? pendingRestore.tasks.length : 0 },
        { label: 'Absensi', count: Array.isArray(pendingRestore.attendance) ? pendingRestore.attendance.length : 0 },
        { label: 'Klaim Insentif', count: Array.isArray(pendingRestore.claims) ? pendingRestore.claims.length : 0 },
      ].filter((item) => item.count > 0)
    : [];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Setting & Sistem</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Atur profil Admin, identitas unit PAMDES, notifikasi HP, backup & restore data, dan instalasi.
        </p>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto">
        {(
          [
            ['profil', 'Profil & Usaha'],
            ['notifikasi', 'Notifikasi'],
            ['backup', 'Backup & Restore'],
            ['instalasi', 'Instalasi & Pintasan'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setSubTab(key);
              if (key === 'notifikasi') setNotifPerm(getBrowserNotificationPermission());
              if (key === 'instalasi') setUnitsDraft(settings.instalasiUnits);
              if (key === 'profil') {
                setAdminName(displayName);
                setUtilityName(settings.utilityName);
              }
            }}
            className={`flex-1 min-h-[38px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              subTab === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* PROFIL & USAHA */}
      {subTab === 'profil' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <form
            onSubmit={handleSaveProfil}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Building2 className="w-4 h-4 text-brand-600" />
              <span>Profil Admin & Unit Usaha</span>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-slate-400" />
                <span>Nama Tampilan Admin</span>
              </label>
              <input
                type="text"
                value={adminName}
                maxLength={LIMITS.DISPLAY_NAME_MAX}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="Mis. Budi Santoso (Admin)"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-600"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">
                Nama Unit PAMDES (Header Laporan & Kartu WA)
              </label>
              <input
                type="text"
                value={utilityName}
                maxLength={LIMITS.UTILITY_NAME_MAX}
                onChange={(e) => setUtilityName(e.target.value)}
                placeholder="Mis. PAMDES Tirta Makmur"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-600"
              />
            </div>

            <div className="space-y-1 pt-2 border-t border-slate-100">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                <span>Ganti PIN / Kode Akses Admin (opsional)</span>
              </label>
              <input
                type="password"
                value={newAdminCode}
                maxLength={LIMITS.CODE_MAX}
                onChange={(e) => setNewAdminCode(e.target.value)}
                placeholder="Kosongkan jika tidak ingin mengubah PIN"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:border-brand-600"
              />
              <p className="text-[11px] text-slate-500">
                Gunakan 4–20 huruf atau angka. Dipakai untuk membuka kunci Panel Admin.
              </p>
            </div>

            <button
              type="submit"
              disabled={savingProfil}
              className="w-full min-h-[46px] rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              {savingProfil && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Simpan Profil & Usaha</span>
            </button>
          </form>

          {/* Info Akun & Sesi */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Akun Login Aktif</span>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Email</span>
                <span className="font-semibold text-slate-900 truncate">{email || '-'}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Peran</span>
                <span className="font-bold text-brand-700">Administrator</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Status Sesi</span>
                <span className="font-semibold text-emerald-700">Terverifikasi</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={onLockSession}
                className="min-h-[44px] rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Lock className="w-4 h-4" />
                <span>Kunci Sesi</span>
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="min-h-[44px] rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-4 h-4" />
                <span>Keluar Akun</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NOTIFIKASI */}
      {subTab === 'notifikasi' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Bell className="w-4 h-4 text-brand-600" />
                  <span>Notifikasi & Nada Dering</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Terima pop-up, bunyi bel, dan getar saat laporan baru, tugas selesai, atau klaim masuk.
                </p>
              </div>
              <span
                className={`text-[11px] font-bold px-2.5 py-1 rounded-lg shrink-0 ${
                  notifPerm === 'granted'
                    ? 'bg-emerald-50 text-emerald-700'
                    : notifPerm === 'denied'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-amber-50 text-amber-700'
                }`}
              >
                {notifPerm === 'granted'
                  ? 'Aktif'
                  : notifPerm === 'denied'
                    ? 'Ditolak'
                    : notifPerm === 'unsupported'
                      ? 'Tidak Didukung'
                      : 'Belum Aktif'}
              </span>
            </div>

            {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
              <button
                type="button"
                disabled={requestingPerm}
                onClick={() => void handleRequestPermission()}
                className="w-full min-h-[46px] rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                {requestingPerm ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
                <span>Aktifkan Notifikasi HP</span>
              </button>
            )}

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl px-3.5">
              {(
                [
                  {
                    key: 'soundEnabled' as const,
                    title: 'Nada Dering (Chime)',
                    desc: 'Bunyi dua nada halus saat ada aktivitas baru.',
                    icon: Volume2,
                  },
                  {
                    key: 'vibrateEnabled' as const,
                    title: 'Getar HP',
                    desc: 'Getarkan perangkat pada HP yang mendukung.',
                    icon: Smartphone,
                  },
                  {
                    key: 'popupEnabled' as const,
                    title: 'Pop-up di Dalam Aplikasi',
                    desc: 'Tampilkan kartu ringkas di bagian atas layar.',
                    icon: Bell,
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const enabled = notifPrefs[item.key];
                return (
                  <div key={item.key} className="py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900">{item.title}</div>
                        <div className="text-[11px] text-slate-500">{item.desc}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateNotifPrefs({ ...notifPrefs, [item.key]: !enabled })
                      }
                      aria-pressed={enabled}
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                        enabled ? 'bg-brand-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          enabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onTestNotification}
              className="w-full min-h-[44px] rounded-xl border border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100 text-xs font-bold inline-flex items-center justify-center gap-2"
            >
              <Bell className="w-4 h-4" />
              <span>Tes Notifikasi & Nada Sekarang</span>
            </button>
          </div>

          <div className="lg:col-span-5 bg-slate-900 text-white rounded-2xl p-4 sm:p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold">
              <BellOff className="w-4 h-4 text-cyan-300" />
              <span>Info Penting Notifikasi HP</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Notifikasi pop-up, suara, dan getar aktif otomatis selama aplikasi terbuka atau berjalan di latar belakang browser HP.
            </p>
            <p className="text-xs text-slate-300 leading-relaxed">
              Untuk tugas mendesak saat aplikasi sedang ditutup total, gunakan tombol <strong className="text-white">Kirim ke WhatsApp</strong> yang otomatis muncul setelah membuat WO baru di menu Tugas.
            </p>
          </div>
        </div>
      )}

      {/* BACKUP & RESTORE */}
      {subTab === 'backup' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Download className="w-4 h-4 text-brand-600" />
              <span>Backup Data (JSON)</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Unduh seluruh data operasional saat ini ke satu file JSON untuk arsip aman di HP/PC atau pemulihan sewaktu-waktu.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                ['Karyawan', counts.employees],
                ['Jadwal', counts.schedules],
                ['Stok', counts.inventory],
                ['Mutasi', counts.mutations],
                ['Laporan', counts.reports],
                ['Tugas', counts.tasks],
                ['Absensi', counts.attendance],
                ['Klaim', counts.claims],
              ].map(([label, val]) => (
                <div
                  key={label as string}
                  className="bg-slate-50 border border-slate-200/80 rounded-xl px-2.5 py-2 text-center"
                >
                  <div className="text-sm font-bold font-mono tabular-nums text-slate-900">{val}</div>
                  <div className="text-[10px] text-slate-500">{label}</div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={onBackupJson}
              className="w-full min-h-[46px] rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Download Backup JSON</span>
            </button>
          </div>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Upload className="w-4 h-4 text-emerald-600" />
              <span>Restore Data dari JSON</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Pilih file <span className="font-mono">backup_pamdes_*.json</span> untuk memulihkan data. Data dengan ID sama akan diperbarui tanpa menghapus data lain yang tidak ada di file.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleSelectBackupFile(e)}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[46px] rounded-xl border-2 border-dashed border-slate-300 hover:border-brand-400 hover:bg-brand-50/40 text-slate-700 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Database className="w-4 h-4 text-brand-600" />
              <span>Pilih File Backup (.json)</span>
            </button>

            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2.5">
              Disarankan lakukan <strong>Download Backup JSON</strong> terlebih dahulu sebelum menjalankan Restore. Foto kamera disimpan terpisah dan tetap aman.
            </div>
          </div>
        </div>
      )}

      {/* INSTALASI & PINTASAN */}
      {subTab === 'instalasi' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="text-sm font-bold text-slate-900">Unit Instalasi Air</div>
            <p className="text-xs text-slate-500">
              Daftar lokasi/unit instalasi yang ditampilkan pada form & laporan operasional.
            </p>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl px-3">
              {unitsDraft.map((u, idx) => (
                <div key={`${u}-${idx}`} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <span className="font-medium text-slate-800 truncate">{u}</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (unitsDraft.length <= 1) {
                        return onToast('Minimal 1 unit instalasi harus ada.', 'error');
                      }
                      setUnitsDraft((prev) => prev.filter((_, i) => i !== idx));
                    }}
                    className="text-slate-400 hover:text-rose-600 p-1.5 shrink-0"
                    aria-label={`Hapus ${u}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newUnit}
                maxLength={80}
                onChange={(e) => setNewUnit(e.target.value)}
                placeholder="Tambah unit baru (mis. Reservoir Timur)"
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
              />
              <button
                type="button"
                onClick={handleAddUnit}
                className="min-h-[42px] px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah</span>
              </button>
            </div>

            <button
              type="button"
              disabled={savingUnits}
              onClick={() => void handleSaveUnits()}
              className="w-full min-h-[46px] rounded-xl bg-brand-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              {savingUnits && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Simpan Daftar Instalasi</span>
            </button>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="text-sm font-bold text-slate-900">Pintasan Pengaturan Lain</div>
              <div className="space-y-2">
                {(
                  [
                    {
                      tab: 'tim' as AdminTab,
                      title: 'Karyawan & Kode Akses',
                      desc: 'Tambah operator & reset kode masuk',
                      icon: Users,
                    },
                    {
                      tab: 'absensi' as AdminTab,
                      title: 'Setting Shift & Jadwal',
                      desc: 'Atur jam kerja & jadwal piket tim',
                      icon: Clock,
                    },
                    {
                      tab: 'tugas' as AdminTab,
                      title: 'Setting Beban & Tarif Insentif',
                      desc: 'Atur kategori tugas & nominal upah',
                      icon: Wrench,
                    },
                  ] as const
                ).map((link) => {
                  const Icon = link.icon;
                  return (
                    <button
                      key={link.tab}
                      type="button"
                      onClick={() => onNavigate(link.tab)}
                      className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-brand-300 hover:bg-brand-50/40 flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">{link.title}</div>
                          <div className="text-[11px] text-slate-500 truncate">{link.desc}</div>
                        </div>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2.5">
              <div className="text-sm font-bold text-slate-900">Aplikasi HP (PWA)</div>
              <p className="text-xs text-slate-500">
                Pasang PAMDES Ops ke layar utama HP agar lebih cepat dibuka seperti aplikasi native.
              </p>
              <PWAInstallButton variant="sidebar" />
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>Versi Aplikasi</span>
                <span className="font-mono font-semibold text-slate-700">v3.2 PWA</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Restore */}
      {pendingRestore && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 no-print">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
                  <RefreshCw className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Konfirmasi Restore Data</h3>
                  <p className="text-[11px] text-slate-500 truncate max-w-[230px]">{restoreFileName}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={restoring}
                onClick={() => setPendingRestore(null)}
                className="min-w-[34px] min-h-[34px] rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pendingRestore.exportedAt && (
              <div className="text-[11px] text-slate-500 bg-slate-50 rounded-xl px-3 py-2">
                Tanggal backup:{' '}
                <strong className="text-slate-700">
                  {new Date(pendingRestore.exportedAt).toLocaleString('id-ID')}
                </strong>
              </div>
            )}

            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
              {restoreSummary.map((row) => (
                <div key={row.label} className="px-3.5 py-2 flex items-center justify-between text-xs">
                  <span className="text-slate-600 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{row.label}</span>
                  </span>
                  <span className="font-mono font-bold text-slate-900">{row.count}</span>
                </div>
              ))}
            </div>

            {restoring && restoreProgress && (
              <div className="text-xs font-semibold text-brand-700 bg-brand-50 rounded-xl px-3 py-2 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{restoreProgress}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={restoring}
                onClick={() => setPendingRestore(null)}
                className="min-h-[42px] rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={() => void handleConfirmRestore()}
                className="min-h-[42px] rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                {restoring && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Mulai Restore</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
