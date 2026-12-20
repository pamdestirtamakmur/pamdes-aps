import { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { OperationType, db, handleFirestoreError } from '@/src/lib/firebase';
import {
  clampString,
  formatMonthId,
  formatRp,
  formatShortDateId,
  generateDocId,
  generateShortCode,
  getTodayIsoDate,
} from '@/src/lib/format';
import {
  exportClaimsExcel,
  exportClaimsPdf,
  exportWorkOrdersExcel,
  exportWorkOrdersPdf,
} from '@/src/lib/exportUtils';
import { ExportButtons } from '@/src/components/ExportButtons';
import {
  DEFAULT_WO_TYPES,
  LIMITS,
  type AppSettings,
  type IncentiveClaim,
  type WorkOrder,
  type WorkOrderStatus,
  type WorkloadTier,
} from '@/src/types/pamdes';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { PhotoPreviewModal } from '@/src/components/PhotoPreviewModal';
import type { ToastType } from '@/src/components/Toast';

interface AdminTugasTabProps {
  uid: string;
  settings: AppSettings;
  tasks: WorkOrder[];
  claims: IncentiveClaim[];
  onToast: (msg: string, type?: ToastType) => void;
}

type TugasSubTab = 'rekap' | 'klaim' | 'beban';

function buildTaskWaMessage(utilityName: string, task: WorkOrder): string {
  const lines = [
    `*TUGAS BARU — ${utilityName.toUpperCase()}*`,
    `No. WO: ${task.woCode}`,
    `Tanggal: ${formatShortDateId(task.tanggal)}`,
    `Jenis: ${task.jenis}`,
    `Pelanggan: ${task.pelanggan}`,
    `Alamat: ${task.alamat}`,
  ];
  if (task.catatan) {
    lines.push(`Catatan: ${task.catatan}`);
  }
  lines.push('', 'Mohon segera dicek & dikerjakan melalui aplikasi PAMDES Ops. Terima kasih.');
  return lines.join('\n');
}

function buildTaskWaUrl(utilityName: string, task: WorkOrder): string {
  return `https://wa.me/?text=${encodeURIComponent(buildTaskWaMessage(utilityName, task))}`;
}

export function AdminTugasTab({
  uid,
  settings,
  tasks,
  claims,
  onToast,
}: AdminTugasTabProps) {
  const [subTab, setSubTab] = useState<TugasSubTab>('rekap');

  // Create WO form
  const [jenis, setJenis] = useState(DEFAULT_WO_TYPES[0]);
  const [pelanggan, setPelanggan] = useState('');
  const [alamat, setAlamat] = useState('');
  const [catatan, setCatatan] = useState('');
  const [creating, setCreating] = useState(false);

  // Filter & validation
  const [statusFilter, setStatusFilter] = useState<'Semua' | WorkOrderStatus>('Semua');
  const [ratingMap, setRatingMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{ id: string; title: string } | null>(null);

  // Claims review
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});

  // Workload tier settings
  const [tiersDraft, setTiersDraft] = useState<WorkloadTier[]>(settings.workloadTiers);
  const [newTierLabel, setNewTierLabel] = useState('');
  const [newTierTarif, setNewTierTarif] = useState('');
  const [newTierDesc, setNewTierDesc] = useState('');
  const [savingTiers, setSavingTiers] = useState(false);

  // Edit Task modal & Delete confirmation
  const [editTask, setEditTask] = useState<WorkOrder | null>(null);
  const [editJenis, setEditJenis] = useState(DEFAULT_WO_TYPES[0]);
  const [editPelanggan, setEditPelanggan] = useState('');
  const [editAlamat, setEditAlamat] = useState('');
  const [editCatatan, setEditCatatan] = useState('');
  const [editStatus, setEditStatus] = useState<WorkOrderStatus>('Menunggu');
  const [editBeban, setEditBeban] = useState('');
  const [editInsentif, setEditInsentif] = useState('0');
  const [savingEditTask, setSavingEditTask] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'task'; task: WorkOrder }
    | { kind: 'claim'; claim: IncentiveClaim }
    | null
  >(null);
  const [deletingTarget, setDeletingTarget] = useState(false);

  // WhatsApp share modal opened right after creating a new task
  const [waModalTask, setWaModalTask] = useState<WorkOrder | null>(null);

  const filteredTasks = useMemo(
    () => tasks.filter((t) => statusFilter === 'Semua' || t.status === statusFilter),
    [tasks, statusFilter]
  );

  const pendingClaimsCount = useMemo(
    () => claims.filter((c) => c.status === 'Menunggu ACC').length,
    [claims]
  );

  const handleCreateWO = async (e: React.FormEvent) => {
    e.preventDefault();
    const safePel = clampString(pelanggan, LIMITS.CUSTOMER_MAX);
    const safeAlm = clampString(alamat, LIMITS.ADDRESS_MAX);
    if (safePel.length < 2) return onToast('Nama pelanggan minimal 2 karakter.', 'error');
    if (safeAlm.length < 3) return onToast('Alamat minimal 3 karakter.', 'error');

    const todayIso = getTodayIsoDate();
    const safeNote = clampString(catatan, LIMITS.NOTE_MAX);
    const docId = generateDocId('WO');
    const woCode = generateShortCode('WO');
    setCreating(true);
    try {
      await setDoc(doc(db, 'tasks', docId), {
        woCode,
        scope: 'team',
        tanggal: todayIso,
        jenis,
        pelanggan: safePel,
        alamat: safeAlm,
        catatan: safeNote,
        status: 'Menunggu',
        beban: 'Belum Dinilai',
        insentif: 0,
        createdBy: uid,
        createdByRole: 'admin',
        operatorId: '',
        employeeId: '',
        operatorName: '',
        material: '',
        usedItems: [],
        catatanSelesai: '',
        photoId: '',
        completedAt: '',
        validatedBy: '',
        validatedAt: '',
        claimId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setWaModalTask({
        id: docId,
        woCode,
        scope: 'team',
        tanggal: todayIso,
        jenis,
        pelanggan: safePel,
        alamat: safeAlm,
        catatan: safeNote,
        status: 'Menunggu',
        beban: 'Belum Dinilai',
        insentif: 0,
        createdBy: uid,
        createdByRole: 'admin',
        operatorId: '',
        employeeId: '',
        operatorName: '',
        material: '',
        usedItems: [],
        catatanSelesai: '',
        photoId: '',
        completedAt: '',
        validatedBy: '',
        validatedAt: '',
        claimId: '',
      });
      setPelanggan('');
      setAlamat('');
      setCatatan('');
      onToast(`Tugas ${woCode} dikirim ke Operator.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `tasks/${docId}`);
    } finally {
      setCreating(false);
    }
  };

  const handleValidateTask = async (task: WorkOrder) => {
    const defaultTier = settings.workloadTiers[0];
    const selectedLabel = ratingMap[task.id] || defaultTier?.label || 'Sedang';
    const tier = settings.workloadTiers.find((t) => t.label === selectedLabel) || defaultTier;
    const insentif = Math.max(0, Math.round(tier?.tarif || 0));

    setBusyId(task.id);
    try {
      await updateDoc(doc(db, 'tasks', task.id), {
        status: 'Tervalidasi',
        beban: selectedLabel,
        insentif,
        validatedBy: uid,
        validatedAt: new Date().toISOString().slice(0, 19),
        updatedAt: serverTimestamp(),
      });
      onToast(`${task.woCode} dinilai ${selectedLabel} (${formatRp(insentif)}) & tervalidasi.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const openEditTask = (task: WorkOrder) => {
    setEditTask(task);
    setEditJenis(task.jenis);
    setEditPelanggan(task.pelanggan);
    setEditAlamat(task.alamat);
    setEditCatatan(task.catatan || '');
    setEditStatus(task.status);
    setEditBeban(task.beban);
    setEditInsentif(String(task.insentif || 0));
  };

  const handleSaveTaskEdit = async () => {
    if (!editTask) return;
    const safePel = clampString(editPelanggan, LIMITS.CUSTOMER_MAX);
    const safeAlm = clampString(editAlamat, LIMITS.ADDRESS_MAX);
    if (safePel.length < 2) return onToast('Nama pelanggan minimal 2 karakter.', 'error');
    if (safeAlm.length < 3) return onToast('Alamat minimal 3 karakter.', 'error');

    setSavingEditTask(true);
    try {
      await updateDoc(doc(db, 'tasks', editTask.id), {
        jenis: clampString(editJenis, 60),
        pelanggan: safePel,
        alamat: safeAlm,
        catatan: clampString(editCatatan, LIMITS.NOTE_MAX),
        status: editStatus,
        beban: clampString(editBeban || editTask.beban, 60),
        insentif: Math.max(0, Math.round(Number(editInsentif) || 0)),
        updatedAt: serverTimestamp(),
      });
      onToast(`Tugas ${editTask.woCode} berhasil diperbarui.`);
      setEditTask(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tasks/${editTask.id}`);
    } finally {
      setSavingEditTask(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingTarget(true);
    try {
      if (deleteTarget.kind === 'task') {
        await deleteDoc(doc(db, 'tasks', deleteTarget.task.id));
        onToast(`Tugas ${deleteTarget.task.woCode} berhasil dihapus.`);
      } else {
        await deleteDoc(doc(db, 'incentiveClaims', deleteTarget.claim.id));
        onToast(`Klaim ${deleteTarget.claim.claimCode} berhasil dihapus.`);
      }
      setDeleteTarget(null);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        deleteTarget.kind === 'task'
          ? `tasks/${deleteTarget.task.id}`
          : `incentiveClaims/${deleteTarget.claim.id}`
      );
    } finally {
      setDeletingTarget(false);
    }
  };

  const handleReviewClaim = async (claim: IncentiveClaim, decision: 'Disetujui' | 'Ditolak') => {
    setBusyId(claim.id);
    try {
      await updateDoc(doc(db, 'incentiveClaims', claim.id), {
        status: decision,
        adminNote: clampString(adminNotes[claim.id] || '', LIMITS.CLAIM_NOTE_MAX),
        reviewedBy: uid,
        reviewedAt: new Date().toISOString().slice(0, 19),
        updatedAt: serverTimestamp(),
      });

      // If rejected, release linked tasks so operator can re-claim after correction
      if (decision === 'Ditolak') {
        await Promise.all(
          claim.taskIds.map((taskId) =>
            updateDoc(doc(db, 'tasks', taskId), {
              claimId: '',
              updatedAt: serverTimestamp(),
            }).catch(() => undefined)
          )
        );
      }

      onToast(`Klaim ${claim.claimCode} ${decision === 'Disetujui' ? 'di-ACC!' : 'ditolak.'}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `incentiveClaims/${claim.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleAddTier = () => {
    const label = clampString(newTierLabel, LIMITS.TIER_LABEL_MAX);
    const tarif = Math.max(0, Math.round(Number(newTierTarif) || 0));
    if (!label) return onToast('Nama beban tugas wajib diisi.', 'error');
    if (tiersDraft.length >= LIMITS.TIER_MAX) return onToast('Maksimal 10 kategori beban.', 'error');
    setTiersDraft((p) => [
      ...p,
      { label, tarif, deskripsi: clampString(newTierDesc, LIMITS.TIER_DESC_MAX) },
    ]);
    setNewTierLabel('');
    setNewTierTarif('');
    setNewTierDesc('');
  };

  const handleSaveTiers = async () => {
    if (tiersDraft.length < 1) return onToast('Minimal 1 kategori beban tugas.', 'error');
    setSavingTiers(true);
    try {
      await setDoc(doc(db, 'settings', 'config'), {
        ...settings,
        workloadTiers: tiersDraft,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
      onToast('Setting beban tugas & tarif insentif tersimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/config');
    } finally {
      setSavingTiers(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Manajemen Tugas & Insentif</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Buat WO, nilai beban kerja, ACC klaim insentif bulanan, dan atur tarif beban.
          </p>
        </div>
        {subTab !== 'beban' && (
          <ExportButtons
            onExcel={() => {
              if (subTab === 'klaim') {
                exportClaimsExcel(claims);
                onToast('Klaim insentif Excel (.xlsx) berhasil diunduh.');
              } else {
                exportWorkOrdersExcel(filteredTasks);
                onToast('Rekap tugas Excel (.xlsx) berhasil diunduh.');
              }
            }}
            onPdf={() => {
              if (subTab === 'klaim') {
                exportClaimsPdf(claims, 'Semua Periode', settings.utilityName);
                onToast('Klaim insentif PDF berhasil diunduh.');
              } else {
                exportWorkOrdersPdf(
                  filteredTasks,
                  `Status: ${statusFilter}`,
                  settings.utilityName
                );
                onToast('Rekap tugas PDF berhasil diunduh.');
              }
            }}
          />
        )}
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto">
        {(
          [
            ['rekap', `Buat & Rekap (${tasks.length})`],
            ['klaim', `Klaim ACC (${pendingClaimsCount})`],
            ['beban', 'Setting Beban'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setSubTab(key);
              if (key === 'beban') setTiersDraft(settings.workloadTiers);
            }}
            className={`flex-1 min-h-[38px] px-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              subTab === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'rekap' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Form Buat Tugas */}
          <form
            onSubmit={handleCreateWO}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
          >
            <div className="text-sm font-bold text-slate-900">Buat Tugas Baru (WO)</div>
            <select
              value={jenis}
              onChange={(e) => setJenis(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm"
            >
              {DEFAULT_WO_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={pelanggan}
              maxLength={LIMITS.CUSTOMER_MAX}
              onChange={(e) => setPelanggan(e.target.value)}
              placeholder="Nama Pelanggan / Lokasi"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm"
            />
            <input
              type="text"
              value={alamat}
              maxLength={LIMITS.ADDRESS_MAX}
              onChange={(e) => setAlamat(e.target.value)}
              placeholder="Alamat Lengkap"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm"
            />
            <textarea
              rows={2}
              value={catatan}
              maxLength={LIMITS.NOTE_MAX}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Instruksi pekerjaan..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm resize-none"
            />
            <button
              type="submit"
              disabled={creating}
              className="w-full min-h-[46px] rounded-xl bg-brand-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>Kirim ke Operator</span>
            </button>
          </form>

          {/* List Rekap Tugas */}
          <div className="lg:col-span-8 space-y-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
              {(['Semua', 'Menunggu', 'Selesai', 'Tervalidasi'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`flex-1 min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    statusFilter === s ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            {filteredTasks.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                Belum ada tugas pada status ini.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredTasks.map((task) => {
                  const selectedBeban =
                    ratingMap[task.id] || settings.workloadTiers[0]?.label || 'Sedang';
                  return (
                    <div key={task.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-mono text-slate-500">
                            {task.woCode} · {formatShortDateId(task.tanggal)} ·{' '}
                            {task.createdByRole === 'operator' ? 'Mandiri OPT' : 'Admin'}
                          </div>
                          <div className="text-sm font-bold text-slate-900 mt-0.5">
                            {task.jenis} — {task.pelanggan}
                          </div>
                          <div className="text-xs text-slate-600">
                            {task.alamat}
                            {task.operatorName ? ` · Petugas: ${task.operatorName}` : ''}
                          </div>
                        </div>
                        <span
                          className={`text-xs font-bold shrink-0 ${
                            task.status === 'Menunggu'
                              ? 'text-amber-700'
                              : task.status === 'Selesai'
                                ? 'text-brand-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {task.status}
                        </span>
                      </div>

                      {task.material && (
                        <div className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2">
                          <span className="font-semibold text-slate-800">Barang terpakai:</span>{' '}
                          {task.material}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {task.photoId && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewPhoto({
                                id: task.photoId,
                                title: `Dokumentasi ${task.woCode} · ${task.pelanggan}`,
                              })
                            }
                            className="min-h-[34px] px-2.5 rounded-lg bg-brand-50 text-brand-700 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            <span>Lihat Foto</span>
                          </button>
                        )}
                        <div className="flex items-center gap-1 ml-auto no-print">
                          <a
                            href={buildTaskWaUrl(settings.utilityName, task)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Kirim info tugas ${task.woCode} ke WhatsApp`}
                            className="min-h-[34px] px-2.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WA</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => openEditTask(task)}
                            className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ kind: 'task', task })}
                            aria-label={`Hapus tugas ${task.woCode}`}
                            className="min-w-[34px] min-h-[34px] rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {task.status === 'Selesai' ? (
                        <div className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row gap-2">
                          <select
                            value={selectedBeban}
                            onChange={(e) =>
                              setRatingMap((prev) => ({ ...prev, [task.id]: e.target.value }))
                            }
                            className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold"
                          >
                            {settings.workloadTiers.map((t) => (
                              <option key={t.label} value={t.label}>
                                {t.label} ({formatRp(t.tarif)})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={busyId === task.id}
                            onClick={() => void handleValidateTask(task)}
                            className="min-h-[40px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                          >
                            <Check className="w-4 h-4" />
                            <span>Nilai & Validasi</span>
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                          <span className="text-slate-500">
                            Beban: <strong className="text-slate-800">{task.beban}</strong>
                            {task.claimId ? ' · Sudah diklaim' : ''}
                          </span>
                          <span className="font-mono tabular-nums font-bold text-emerald-700">
                            {formatRp(task.insentif)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'klaim' && (
        <div className="space-y-3">
          {claims.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
              Belum ada pengajuan klaim insentif bulanan dari Operator.
            </div>
          ) : (
            claims.map((claim) => (
              <div key={claim.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono text-slate-500">
                      {claim.claimCode} · Periode {formatMonthId(claim.monthKey)}
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">{claim.petugasName}</div>
                    <div className="text-xs text-slate-600">
                      {claim.taskCount} tugas tervalidasi ·{' '}
                      <span className="font-mono tabular-nums font-bold text-emerald-700">
                        {formatRp(claim.totalAmount)}
                      </span>
                    </div>
                    {claim.note && <p className="text-xs text-slate-600 mt-1">Catatan OPT: {claim.note}</p>}
                    {claim.adminNote && (
                      <p className="text-xs text-slate-600 mt-0.5">Catatan Admin: {claim.adminNote}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-xs font-bold ${
                        claim.status === 'Menunggu ACC'
                          ? 'text-amber-700'
                          : claim.status === 'Disetujui'
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                      }`}
                    >
                      {claim.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ kind: 'claim', claim })}
                      aria-label={`Hapus klaim ${claim.claimCode}`}
                      className="no-print min-w-[30px] min-h-[30px] rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {claim.status === 'Menunggu ACC' && (
                  <div className="pt-2.5 border-t border-slate-100 space-y-2">
                    <input
                      type="text"
                      value={adminNotes[claim.id] || ''}
                      maxLength={LIMITS.CLAIM_NOTE_MAX}
                      onChange={(e) =>
                        setAdminNotes((prev) => ({ ...prev, [claim.id]: e.target.value }))
                      }
                      placeholder="Catatan Admin (opsional, mis. dibayar tgl 25)..."
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={busyId === claim.id}
                        onClick={() => void handleReviewClaim(claim, 'Disetujui')}
                        className="min-h-[42px] rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <Check className="w-4 h-4" />
                        <span>ACC / Setujui</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === claim.id}
                        onClick={() => void handleReviewClaim(claim, 'Ditolak')}
                        className="min-h-[42px] rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <X className="w-4 h-4" />
                        <span>Tolak</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'beban' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 max-w-xl">
          <div className="text-sm font-bold text-slate-900">Setting Beban Tugas & Tarif Insentif</div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl px-3">
            {tiersDraft.map((t, idx) => (
              <div key={`${t.label}-${idx}`} className="py-3 flex items-center justify-between gap-2 text-xs sm:text-sm">
                <div className="min-w-0">
                  <div className="font-bold text-slate-900">
                    {t.label}{' '}
                    <span className="font-mono text-emerald-700 ml-1">{formatRp(t.tarif)}</span>
                  </div>
                  {t.deskripsi && <div className="text-xs text-slate-500">{t.deskripsi}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (tiersDraft.length <= 1) return;
                    setTiersDraft((p) => p.filter((_, i) => i !== idx));
                  }}
                  className="text-slate-400 hover:text-rose-600 p-1.5 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={newTierLabel}
                maxLength={LIMITS.TIER_LABEL_MAX}
                onChange={(e) => setNewTierLabel(e.target.value)}
                placeholder="Nama beban (mis. Darurat)"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
              />
              <input
                type="number"
                min="0"
                value={newTierTarif}
                onChange={(e) => setNewTierTarif(e.target.value)}
                placeholder="Tarif (Rp)"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 font-mono text-sm"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newTierDesc}
                maxLength={LIMITS.TIER_DESC_MAX}
                onChange={(e) => setNewTierDesc(e.target.value)}
                placeholder="Keterangan singkat..."
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
              />
              <button
                type="button"
                onClick={handleAddTier}
                className="min-h-[42px] px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={savingTiers}
            onClick={() => void handleSaveTiers()}
            className="w-full min-h-[46px] rounded-xl bg-brand-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            {savingTiers && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Simpan Setting Beban Tugas</span>
          </button>
        </div>
      )}

      {/* Modal Edit Tugas */}
      {editTask && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 no-print">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-mono text-slate-500">{editTask.woCode}</div>
                <h3 className="text-base font-bold text-slate-900">Edit Tugas / WO</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditTask(null)}
                className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-600">Jenis Pekerjaan</label>
              <select
                value={editJenis}
                onChange={(e) => setEditJenis(e.target.value)}
                className="w-full mt-0.5 min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm"
              >
                {DEFAULT_WO_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
                {!DEFAULT_WO_TYPES.includes(editJenis) && (
                  <option value={editJenis}>{editJenis}</option>
                )}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-600">Pelanggan / Lokasi</label>
              <input
                type="text"
                value={editPelanggan}
                maxLength={LIMITS.CUSTOMER_MAX}
                onChange={(e) => setEditPelanggan(e.target.value)}
                className="w-full mt-0.5 min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-600">Alamat</label>
              <input
                type="text"
                value={editAlamat}
                maxLength={LIMITS.ADDRESS_MAX}
                onChange={(e) => setEditAlamat(e.target.value)}
                className="w-full mt-0.5 min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as WorkOrderStatus)}
                  className="w-full mt-0.5 min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                >
                  <option value="Menunggu">Menunggu</option>
                  <option value="Selesai">Selesai</option>
                  <option value="Tervalidasi">Tervalidasi</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Beban</label>
                <select
                  value={editBeban}
                  onChange={(e) => {
                    const label = e.target.value;
                    setEditBeban(label);
                    const tier = settings.workloadTiers.find((t) => t.label === label);
                    if (tier) setEditInsentif(String(tier.tarif));
                  }}
                  className="w-full mt-0.5 min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                >
                  <option value="Belum Dinilai">Belum Dinilai</option>
                  <option value="Menunggu Penilaian">Menunggu Penilaian</option>
                  {settings.workloadTiers.map((t) => (
                    <option key={t.label} value={t.label}>
                      {t.label}
                    </option>
                  ))}
                  {editBeban &&
                    !['Belum Dinilai', 'Menunggu Penilaian'].includes(editBeban) &&
                    !settings.workloadTiers.some((t) => t.label === editBeban) && (
                      <option value={editBeban}>{editBeban}</option>
                    )}
                </select>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-600">Nominal Insentif (Rp)</label>
              <input
                type="number"
                min="0"
                value={editInsentif}
                onChange={(e) => setEditInsentif(e.target.value)}
                className="w-full mt-0.5 min-h-[42px] px-3 rounded-xl border border-slate-200 font-mono text-sm"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-600">Catatan Tugas</label>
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
              disabled={savingEditTask}
              onClick={() => void handleSaveTaskEdit()}
              className="w-full min-h-[46px] rounded-xl bg-brand-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              {savingEditTask && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Simpan Perubahan</span>
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={deleteTarget?.kind === 'task' ? 'Hapus Tugas / WO?' : 'Hapus Klaim Insentif?'}
        message={
          deleteTarget?.kind === 'task'
            ? `Tugas ${deleteTarget.task.woCode} (${deleteTarget.task.pelanggan}) akan dihapus permanen.`
            : `Klaim ${deleteTarget?.claim.claimCode || ''} (${deleteTarget?.claim.petugasName || ''}) akan dihapus permanen.`
        }
        busy={deletingTarget}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <PhotoPreviewModal
        mediaId={previewPhoto?.id || null}
        title={previewPhoto?.title || ''}
        onClose={() => setPreviewPhoto(null)}
      />

      {/* Modal Tugas Terkirim — Kirim Info ke WhatsApp */}
      {waModalTask && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 no-print">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Tugas Terkirim</h3>
                  <p className="text-xs text-slate-500 font-mono">{waModalTask.woCode}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWaModalTask(null)}
                aria-label="Tutup"
                className="min-w-[34px] min-h-[34px] rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700 whitespace-pre-line leading-relaxed">
              {buildTaskWaMessage(settings.utilityName, waModalTask)}
            </div>

            <p className="text-[11px] text-slate-500">
              Teruskan ke grup atau nomor WhatsApp Operator agar langsung terbaca meskipun aplikasi sedang ditutup.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href={buildTaskWaUrl(settings.utilityName, waModalTask)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setWaModalTask(null)}
                className="min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Kirim ke WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      buildTaskWaMessage(settings.utilityName, waModalTask)
                    );
                    onToast('Pesan tugas berhasil disalin.');
                  } catch {
                    onToast('Gagal menyalin otomatis. Silakan tekan Kirim ke WhatsApp.', 'info');
                  }
                }}
                className="min-h-[46px] rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Copy className="w-4 h-4" />
                <span>Salin Teks</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
