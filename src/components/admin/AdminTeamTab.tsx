import { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Copy,
  Download,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { OperationType, db, handleFirestoreError } from '@/src/lib/firebase';
import {
  generateRandomAccessCode,
  hashAccessCode,
  normalizeAccessCode,
} from '@/src/lib/crypto';
import { clampString, generateDocId, getTodayIsoDate } from '@/src/lib/format';
import {
  DEFAULT_ADMIN_CODE,
  LIMITS,
  type AppSettings,
  type Employee,
  type EmployeeCredentials,
  type UserProfile,
} from '@/src/types/pamdes';
import type { ToastType } from '@/src/components/Toast';

interface AdminTeamTabProps {
  uid: string;
  settings: AppSettings;
  employees: Employee[];
  onToast: (msg: string, type?: ToastType) => void;
  onBackupJson: () => void;
}

type TeamSubTab = 'karyawan' | 'sistem' | 'akun';

export function AdminTeamTab({
  uid,
  settings,
  employees,
  onToast,
  onBackupJson,
}: AdminTeamTabProps) {
  const [subTab, setSubTab] = useState<TeamSubTab>('karyawan');
  const [credsMap, setCredsMap] = useState<Record<string, EmployeeCredentials>>({});

  // New / Edit Employee Form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [jabatan, setJabatan] = useState('Operator Lapangan');
  const [phone, setPhone] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [savingEmp, setSavingEmp] = useState(false);

  // Admin code & system config
  const [utilityName, setUtilityName] = useState(settings.utilityName);
  const [newAdminCode, setNewAdminCode] = useState('');
  const [units, setUnits] = useState<string[]>(settings.instalasiUnits);
  const [newUnit, setNewUnit] = useState('');
  const [savingSys, setSavingSys] = useState(false);

  // Google users
  const [googleUsers, setGoogleUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  useEffect(() => {
    setUtilityName(settings.utilityName);
    setUnits(settings.instalasiUnits);
  }, [settings]);

  // Load admin-only credentials for each employee
  useEffect(() => {
    let active = true;
    async function loadCreds() {
      const next: Record<string, EmployeeCredentials> = {};
      await Promise.all(
        employees.map(async (emp) => {
          try {
            const snap = await getDoc(doc(db, 'employees', emp.id, 'private', 'credentials'));
            if (snap.exists()) {
              next[emp.id] = {
                accessCode: String(snap.data().accessCode || ''),
                phone: String(snap.data().phone || ''),
              };
            }
          } catch {
            // ignore
          }
        })
      );
      if (active) setCredsMap(next);
    }
    if (employees.length > 0) void loadCreds();
    else setCredsMap({});
    return () => {
      active = false;
    };
  }, [employees]);

  useEffect(() => {
    if (subTab !== 'akun') return;
    let active = true;
    setLoadingUsers(true);
    getDocs(query(collection(db, 'users'), limit(50)))
      .then((snap) => {
        if (active) setGoogleUsers(snap.docs.map((d) => d.data() as UserProfile));
      })
      .catch((err) => handleFirestoreError(err, OperationType.LIST, 'users'))
      .finally(() => {
        if (active) setLoadingUsers(false);
      });
    return () => {
      active = false;
    };
  }, [subTab]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setJabatan('Operator Lapangan');
    setPhone('');
    setAccessCode('');
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    const safeName = clampString(name, LIMITS.DISPLAY_NAME_MAX);
    const safeJabatan = clampString(jabatan, LIMITS.JABATAN_MAX);
    const safePhone = clampString(phone, LIMITS.PHONE_MAX);
    const cleanCode = normalizeAccessCode(accessCode);

    if (safeName.length < 2) return onToast('Nama karyawan minimal 2 karakter.', 'error');
    if (safeJabatan.length < 2) return onToast('Jabatan minimal 2 karakter.', 'error');
    if (cleanCode.length < LIMITS.CODE_MIN || cleanCode.length > LIMITS.CODE_MAX) {
      return onToast('Kode akses harus 4–20 huruf/angka tanpa spasi.', 'error');
    }

    setSavingEmp(true);
    try {
      const codeHash = await hashAccessCode(cleanCode);
      const empId = editingId || generateDocId('EMP');
      const existingEmp = editingId ? employees.find((x) => x.id === editingId) : null;

      // Check collision if creating or changing code
      if (!existingEmp || existingEmp.codeHash !== codeHash) {
        const collision = await getDoc(doc(db, 'accessCodes', codeHash));
        if (collision.exists() && collision.data().employeeId !== empId) {
          onToast('Kode akses sudah dipakai karyawan lain. Gunakan kode berbeda.', 'error');
          setSavingEmp(false);
          return;
        }
      }

      // Remove old hash lookup if code changed
      if (existingEmp && existingEmp.codeHash && existingEmp.codeHash !== codeHash) {
        await deleteDoc(doc(db, 'accessCodes', existingEmp.codeHash));
      }

      if (existingEmp) {
        await updateDoc(doc(db, 'employees', empId), {
          name: safeName,
          jabatan: safeJabatan,
          status: existingEmp.status,
          codeHash,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'employees', empId), {
          name: safeName,
          jabatan: safeJabatan,
          status: 'active',
          codeHash,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await setDoc(doc(db, 'employees', empId, 'private', 'credentials'), {
        accessCode: cleanCode,
        phone: safePhone,
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'accessCodes', codeHash), {
        kind: 'operator',
        employeeId: empId,
        employeeName: safeName,
        jabatan: safeJabatan,
        active: existingEmp ? existingEmp.status === 'active' : true,
        updatedAt: serverTimestamp(),
      });

      setCredsMap((prev) => ({
        ...prev,
        [empId]: { accessCode: cleanCode, phone: safePhone },
      }));
      onToast(editingId ? `Data ${safeName} diperbarui.` : `Karyawan ${safeName} ditambahkan.`);
      resetForm();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'employees');
    } finally {
      setSavingEmp(false);
    }
  };

  const handleToggleEmployee = async (emp: Employee) => {
    const nextStatus = emp.status === 'active' ? 'inactive' : 'active';
    try {
      await updateDoc(doc(db, 'employees', emp.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'accessCodes', emp.codeHash), {
        active: nextStatus === 'active',
        updatedAt: serverTimestamp(),
      });
      onToast(`${emp.name} sekarang ${nextStatus === 'active' ? 'aktif' : 'nonaktif'}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `employees/${emp.id}`);
    }
  };

  const handleDeleteEmployee = async (emp: Employee) => {
    try {
      await deleteDoc(doc(db, 'accessCodes', emp.codeHash));
      await deleteDoc(doc(db, 'employees', emp.id, 'private', 'credentials'));
      await deleteDoc(doc(db, 'employees', emp.id));
      onToast(`Data ${emp.name} dihapus.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `employees/${emp.id}`);
    }
  };

  const handleCopyCode = async (empName: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      onToast(`Kode akses ${empName} (${code}) disalin.`);
    } catch {
      onToast(`Kode akses ${empName}: ${code}`, 'info');
    }
  };

  const handleSaveSystem = async () => {
    const safeName = clampString(utilityName, LIMITS.UTILITY_NAME_MAX);
    if (safeName.length < 2) return onToast('Nama unit PAMDES minimal 2 karakter.', 'error');

    let adminCodeHash = settings.adminCodeHash;
    if (newAdminCode.trim()) {
      const cleanAdmin = normalizeAccessCode(newAdminCode);
      if (cleanAdmin.length < 4 || cleanAdmin.length > 20) {
        return onToast('Kode akses Admin harus 4–20 huruf/angka.', 'error');
      }
      adminCodeHash = await hashAccessCode(cleanAdmin);
    } else if (!adminCodeHash) {
      adminCodeHash = await hashAccessCode(DEFAULT_ADMIN_CODE);
    }

    setSavingSys(true);
    try {
      await setDoc(doc(db, 'settings', 'config'), {
        utilityName: safeName,
        workloadTiers: settings.workloadTiers,
        shifts: settings.shifts,
        instalasiUnits: units.slice(0, LIMITS.INSTALASI_MAX),
        adminCodeHash,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
      setNewAdminCode('');
      onToast('Pengaturan Admin & instalasi tersimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/config');
    } finally {
      setSavingSys(false);
    }
  };

  const handleToggleGoogleRole = async (member: UserProfile) => {
    if (member.uid === uid) return;
    const nextRole = member.role === 'admin' ? 'operator' : 'admin';
    try {
      if (nextRole === 'admin') {
        await setDoc(doc(db, 'admins', member.uid), {
          uid: member.uid,
          grantedBy: uid,
          createdAt: serverTimestamp(),
        });
      } else {
        await deleteDoc(doc(db, 'admins', member.uid));
      }
      await updateDoc(doc(db, 'users', member.uid), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      setGoogleUsers((prev) =>
        prev.map((m) => (m.uid === member.uid ? { ...m, role: nextRole } : m))
      );
      onToast(`Peran ${member.displayName} diubah ke ${nextRole}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${member.uid}`);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Manajemen Tim</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Data karyawan, kode akses masuk Operator, dan pengaturan akses Admin.
        </p>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto">
        {(
          [
            ['karyawan', `Karyawan & Kode (${employees.length})`],
            ['sistem', 'Kode Admin & Unit'],
            ['akun', 'Akun Google'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`flex-1 min-h-[38px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              subTab === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'karyawan' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Form Tambah / Edit Karyawan */}
          <form
            onSubmit={handleSaveEmployee}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <UserPlus className="w-4 h-4 text-brand-600" />
                <span>{editingId ? 'Edit Karyawan' : 'Tambah Karyawan Baru'}</span>
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Batal
                </button>
              )}
            </div>

            <input
              type="text"
              value={name}
              maxLength={LIMITS.DISPLAY_NAME_MAX}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama Lengkap (mis. Andi Saputra)"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-600"
            />
            <input
              type="text"
              value={jabatan}
              maxLength={LIMITS.JABATAN_MAX}
              onChange={(e) => setJabatan(e.target.value)}
              placeholder="Jabatan (mis. Operator Lapangan)"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-600"
            />
            <input
              type="tel"
              value={phone}
              maxLength={LIMITS.PHONE_MAX}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="No. HP / WhatsApp (opsional)"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-600"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={accessCode}
                maxLength={LIMITS.CODE_MAX}
                onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                placeholder="Kode Akses (min 4)"
                className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 font-mono font-bold text-sm tracking-wider uppercase focus:outline-none focus:border-brand-600"
              />
              <button
                type="button"
                onClick={() => setAccessCode(generateRandomAccessCode(name))}
                aria-label="Buat kode akses acak"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            <button
              type="submit"
              disabled={savingEmp}
              className="w-full min-h-[46px] rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              {savingEmp && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{editingId ? 'Simpan Perubahan' : 'Simpan Karyawan & Kode'}</span>
            </button>
          </form>

          {/* List Karyawan */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
            {employees.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                Belum ada karyawan. Tambahkan karyawan beserta kode aksesnya agar Operator dapat login.
              </div>
            ) : (
              employees.map((emp) => {
                const creds = credsMap[emp.id];
                return (
                  <div key={emp.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900">{emp.name}</div>
                        <div className="text-xs text-slate-500">
                          {emp.jabatan}
                          {creds?.phone ? ` · ${creds.phone}` : ''} ·{' '}
                          <span
                            className={
                              emp.status === 'active'
                                ? 'text-emerald-700 font-semibold'
                                : 'text-rose-700 font-semibold'
                            }
                          >
                            {emp.status === 'active' ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>
                      </div>

                      {creds?.accessCode && (
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(emp.name, creds.accessCode)}
                          className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-mono text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 shrink-0"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-brand-600" />
                          <span>{creds.accessCode}</span>
                          <Copy className="w-3 h-3 text-slate-500" />
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(emp.id);
                          setName(emp.name);
                          setJabatan(emp.jabatan);
                          setPhone(creds?.phone || '');
                          setAccessCode(creds?.accessCode || '');
                        }}
                        className="min-h-[34px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleEmployee(emp)}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold ${
                          emp.status === 'active'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-emerald-50 text-emerald-800'
                        }`}
                      >
                        {emp.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteEmployee(emp)}
                        aria-label={`Hapus ${emp.name}`}
                        className="min-w-[34px] min-h-[34px] rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center ml-auto"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {subTab === 'sistem' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-600 block">Nama Unit PAMDES</label>
              <input
                type="text"
                value={utilityName}
                maxLength={LIMITS.UTILITY_NAME_MAX}
                onChange={(e) => setUtilityName(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-600 block">
                Ganti Kode Akses Admin (kosongkan jika tidak ingin mengubah)
              </label>
              <input
                type="password"
                value={newAdminCode}
                maxLength={LIMITS.CODE_MAX}
                onChange={(e) => setNewAdminCode(e.target.value.toUpperCase())}
                placeholder="Kode Admin baru (4–20 karakter)"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 font-mono text-sm focus:outline-none focus:border-brand-600"
              />
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="text-xs font-bold text-slate-800">
                Unit Instalasi Dipantau ({units.length}/{LIMITS.INSTALASI_MAX})
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl px-3">
                {units.map((u) => (
                  <div key={u} className="flex items-center justify-between py-2 text-xs">
                    <span className="text-slate-700">{u}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (units.length <= 1) return;
                        setUnits((p) => p.filter((x) => x !== u));
                      }}
                      className="text-slate-400 hover:text-rose-600 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newUnit}
                  maxLength={LIMITS.INSTALASI_NAME_MAX}
                  onChange={(e) => setNewUnit(e.target.value)}
                  placeholder="Tambah unit instalasi..."
                  className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
                />
                <button
                  type="button"
                  onClick={() => {
                    const t = clampString(newUnit, LIMITS.INSTALASI_NAME_MAX);
                    if (!t || units.length >= LIMITS.INSTALASI_MAX || units.includes(t)) return;
                    setUnits((p) => [...p, t]);
                    setNewUnit('');
                  }}
                  className="min-w-[42px] min-h-[42px] rounded-xl bg-slate-900 text-white flex items-center justify-center"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={savingSys}
              onClick={() => void handleSaveSystem()}
              className="w-full min-h-[46px] rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              {savingSys && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Simpan Pengaturan Sistem</span>
            </button>
          </section>

          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Backup Data Lengkap</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Unduh arsip JSON seluruh data tim, stok barang, mutasi, absensi, tugas WO, dan klaim insentif ({getTodayIsoDate()}).
            </p>
            <button
              type="button"
              onClick={onBackupJson}
              className="w-full min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Unduh Backup JSON</span>
            </button>
          </section>
        </div>
      )}

      {subTab === 'akun' && (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {loadingUsers ? (
            <div className="p-6 text-center text-sm text-slate-500">Memuat daftar akun...</div>
          ) : (
            googleUsers.map((m) => (
              <div key={m.uid} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {m.displayName} {m.uid === uid && '(Anda)'}
                  </div>
                  <div className="text-xs text-slate-500 capitalize">
                    Peran Google: {m.role} · {m.status === 'active' ? 'Aktif' : 'Nonaktif'}
                  </div>
                </div>
                {m.uid !== uid && (
                  <button
                    type="button"
                    onClick={() => void handleToggleGoogleRole(m)}
                    className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 whitespace-nowrap"
                  >
                    {m.role === 'admin' ? 'Set Operator' : 'Set Admin'}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
