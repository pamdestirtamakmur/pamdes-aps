import { useMemo, useState } from 'react';
import { doc, runTransaction, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  Camera,
  CheckCircle2,
  Loader2,
  MapPin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { OperationType, db, handleFirestoreError } from '@/src/lib/firebase';
import {
  clampString,
  formatRp,
  formatShortDateId,
  generateDocId,
  generateShortCode,
  getTodayIsoDate,
  matchesOperator,
} from '@/src/lib/format';
import { uploadRealTimePhoto } from '@/src/lib/mediaStore';
import { exportWorkOrdersExcel, exportWorkOrdersPdf } from '@/src/lib/exportUtils';
import {
  DEFAULT_WO_TYPES,
  LIMITS,
  type InventoryItem,
  type UsedStockItem,
  type WorkOrder,
  type WorkOrderStatus,
} from '@/src/types/pamdes';
import { CameraModal } from '@/src/components/CameraModal';
import { ExportButtons } from '@/src/components/ExportButtons';
import { PhotoPreviewModal } from '@/src/components/PhotoPreviewModal';
import type { ToastType } from '@/src/components/Toast';

interface OperatorTasksTabProps {
  uid: string;
  employeeId: string;
  operatorName: string;
  tasks: WorkOrder[];
  inventory: InventoryItem[];
  loading: boolean;
  onToast: (msg: string, type?: ToastType) => void;
}

export function OperatorTasksTab({
  uid,
  employeeId,
  operatorName,
  tasks,
  inventory,
  loading,
  onToast,
}: OperatorTasksTabProps) {
  const [filterStatus, setFilterStatus] = useState<'Semua' | WorkOrderStatus>('Semua');
  const [createOpen, setCreateOpen] = useState(false);
  const [finishTask, setFinishTask] = useState<WorkOrder | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{ id: string; title: string } | null>(null);

  // Self-initiated task fields
  const [newJenis, setNewJenis] = useState(DEFAULT_WO_TYPES[1]);
  const [newPelanggan, setNewPelanggan] = useState('');
  const [newAlamat, setNewAlamat] = useState('');
  const [newCatatan, setNewCatatan] = useState('');
  const [creating, setCreating] = useState(false);

  // Complete task fields + synchronized stock items
  const [pickedItems, setPickedItems] = useState<UsedStockItem[]>([]);
  const [pickItemId, setPickItemId] = useState('');
  const [pickQty, setPickQty] = useState('1');
  const [extraMaterial, setExtraMaterial] = useState('');
  const [catatanSelesai, setCatatanSelesai] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [savingFinish, setSavingFinish] = useState(false);

  const filteredTasks = useMemo(
    () =>
      tasks.filter((t) => {
        const isMine = matchesOperator(t, employeeId, operatorName);
        if (t.status === 'Menunggu') {
          if (t.createdByRole === 'operator' && !isMine) return false;
        } else if (!isMine) {
          return false;
        }
        return filterStatus === 'Semua' || t.status === filterStatus;
      }),
    [tasks, filterStatus, employeeId, operatorName]
  );

  const handleCreateSelfTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const safePel = clampString(newPelanggan, LIMITS.CUSTOMER_MAX);
    const safeAlm = clampString(newAlamat, LIMITS.ADDRESS_MAX);
    if (safePel.length < 2) return onToast('Nama pelanggan/lokasi minimal 2 karakter.', 'error');
    if (safeAlm.length < 3) return onToast('Alamat minimal 3 karakter.', 'error');

    const docId = generateDocId('WO');
    const woCode = generateShortCode('WO');
    setCreating(true);
    try {
      await setDoc(doc(db, 'tasks', docId), {
        woCode,
        scope: 'team',
        tanggal: getTodayIsoDate(),
        jenis: newJenis,
        pelanggan: safePel,
        alamat: safeAlm,
        catatan: clampString(newCatatan, LIMITS.NOTE_MAX),
        status: 'Menunggu',
        beban: 'Belum Dinilai',
        insentif: 0,
        createdBy: uid,
        createdByRole: 'operator',
        operatorId: uid,
        employeeId,
        operatorName: clampString(operatorName, LIMITS.DISPLAY_NAME_MAX),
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
      setCreateOpen(false);
      setNewPelanggan('');
      setNewAlamat('');
      setNewCatatan('');
      onToast(`Tugas mandiri ${woCode} berhasil dibuat.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `tasks/${docId}`);
    } finally {
      setCreating(false);
    }
  };

  const handleAddPickedItem = () => {
    const item = inventory.find((i) => i.id === pickItemId);
    const qty = Number(pickQty);
    if (!item) return onToast('Pilih barang dari stok terlebih dahulu.', 'error');
    if (!qty || qty <= 0) return onToast('Jumlah barang harus lebih dari 0.', 'error');

    const already = pickedItems.find((p) => p.itemId === item.id);
    const totalNeeded = (already?.qty || 0) + qty;
    if (totalNeeded > item.stock) {
      return onToast(`Stok ${item.name} hanya tersisa ${item.stock} ${item.unit}.`, 'error');
    }

    if (already) {
      setPickedItems((prev) =>
        prev.map((p) => (p.itemId === item.id ? { ...p, qty: Number(totalNeeded.toFixed(2)) } : p))
      );
    } else if (pickedItems.length < LIMITS.USED_ITEMS_MAX) {
      setPickedItems((prev) => [
        ...prev,
        { itemId: item.id, itemName: item.name, qty, unit: item.unit },
      ]);
    }
    setPickQty('1');
  };

  const handleSubmitFinish = async () => {
    if (!finishTask) return;
    if (!photoDataUrl) {
      return onToast('Ambil foto dokumentasi pekerjaan real-time terlebih dahulu.', 'error');
    }

    setSavingFinish(true);
    try {
      const photoId = await uploadRealTimePhoto(uid, 'task', photoDataUrl);
      const stockText = pickedItems.map((i) => `${i.itemName} (${i.qty} ${i.unit})`).join(', ');
      const combinedMaterial = [stockText, extraMaterial.trim()].filter(Boolean).join('; ');

      await runTransaction(db, async (tx) => {
        // 1. Verify & read all used inventory docs before writing
        const snapshots = await Promise.all(
          pickedItems.map((used) => tx.get(doc(db, 'inventory', used.itemId)))
        );

        const nextStocks: number[] = [];
        for (let i = 0; i < pickedItems.length; i += 1) {
          const snap = snapshots[i];
          const used = pickedItems[i];
          if (!snap.exists()) {
            throw new Error(`Barang ${used.itemName} tidak ditemukan di stok.`);
          }
          const currentStock = Number(snap.data().stock) || 0;
          if (currentStock < used.qty) {
            throw new Error(`Stok ${used.itemName} tidak cukup (sisa ${currentStock} ${used.unit}).`);
          }
          nextStocks.push(Number((currentStock - used.qty).toFixed(2)));
        }

        // 2. Decrement inventory & write stock mutation logs
        for (let i = 0; i < pickedItems.length; i += 1) {
          const used = pickedItems[i];
          tx.update(doc(db, 'inventory', used.itemId), {
            stock: nextStocks[i],
            updatedAt: serverTimestamp(),
          });
          tx.set(doc(db, 'stockMutations', generateDocId('MUT')), {
            itemId: used.itemId,
            itemName: used.itemName,
            unit: used.unit,
            type: 'Keluar',
            qty: used.qty,
            stockAfter: nextStocks[i],
            source: 'Tugas WO',
            refCode: finishTask.woCode,
            actorUid: uid,
            actorName: clampString(operatorName, LIMITS.DISPLAY_NAME_MAX),
            note: `Dipakai untuk ${finishTask.pelanggan}`,
            tanggal: getTodayIsoDate(),
            createdAt: serverTimestamp(),
          });
        }

        // 3. Complete task
        tx.update(doc(db, 'tasks', finishTask.id), {
          status: 'Selesai',
          beban: 'Menunggu Penilaian',
          operatorId: uid,
          employeeId,
          operatorName: clampString(operatorName, LIMITS.DISPLAY_NAME_MAX),
          material: clampString(combinedMaterial, LIMITS.MATERIAL_MAX),
          usedItems: pickedItems,
          catatanSelesai: clampString(catatanSelesai, LIMITS.NOTE_MAX),
          photoId,
          completedAt: new Date().toISOString().slice(0, 19),
          updatedAt: serverTimestamp(),
        });
      });

      onToast(`Tugas ${finishTask.woCode} selesai & stok barang tersinkron!`);
      setFinishTask(null);
      setPickedItems([]);
      setExtraMaterial('');
      setCatatanSelesai('');
      setPhotoDataUrl(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menyelesaikan tugas.', 'error');
    } finally {
      setSavingFinish(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Tugas Lapangan</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tugas dari Admin atau buat kerja mandiri.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ExportButtons
            compact
            onExcel={() => {
              exportWorkOrdersExcel(filteredTasks);
              onToast('Rekap tugas Excel (.xlsx) diunduh.');
            }}
            onPdf={() => {
              exportWorkOrdersPdf(filteredTasks, `${operatorName} · ${filterStatus}`);
              onToast('Rekap tugas PDF diunduh.');
            }}
          />
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="min-h-[34px] px-3 rounded-xl bg-brand-600 text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Buat</span>
          </button>
        </div>
      </div>

      {/* Status filter */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto">
        {(['Semua', 'Menunggu', 'Selesai', 'Tervalidasi'] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilterStatus(s)}
            className={`flex-1 min-h-[36px] px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
              filterStatus === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-32 rounded-2xl bg-slate-200/60 animate-pulse" />
          ))}
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
          Belum ada tugas pada status ini.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTasks.map((task) => (
            <article key={task.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="text-[11px] font-mono text-slate-500">
                  {task.woCode} · {formatShortDateId(task.tanggal)} ·{' '}
                  {task.createdByRole === 'operator' ? 'Mandiri' : 'Admin'}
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

              <div>
                <div className="text-xs font-semibold text-brand-700">{task.jenis}</div>
                <h3 className="text-base font-bold text-slate-900">{task.pelanggan}</h3>
                <p className="text-xs text-slate-600 mt-0.5 flex items-start gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>{task.alamat}</span>
                </p>
              </div>

              {task.catatan && (
                <p className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2">{task.catatan}</p>
              )}

              {task.material && (
                <p className="text-xs text-slate-600">
                  <strong className="text-slate-800">Barang:</strong> {task.material}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="text-xs">
                  {task.status === 'Tervalidasi' ? (
                    <span className="font-mono font-bold text-emerald-700">
                      Insentif : {formatRp(task.insentif)}
                    </span>
                  ) : (
                    <span className="text-slate-500">
                      {task.operatorName ? `Petugas: ${task.operatorName}` : 'Menunggu dikerjakan'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {task.photoId && (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewPhoto({
                          id: task.photoId,
                          title: `Dokumentasi ${task.woCode}`,
                        })
                      }
                      className="min-h-[38px] px-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Foto</span>
                    </button>
                  )}
                  {task.status === 'Menunggu' && (
                    <button
                      type="button"
                      onClick={() => {
                        setFinishTask(task);
                        setPickedItems([]);
                        setExtraMaterial('');
                        setCatatanSelesai('');
                        setPhotoDataUrl(null);
                      }}
                      className="min-h-[40px] px-4 rounded-xl bg-brand-600 text-white text-xs font-bold"
                    >
                      Kerjakan / Selesai
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal Buat Tugas Mandiri */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleCreateSelfTask}
            className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 space-y-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Buat Tugas / Kerja Mandiri</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <select
              value={newJenis}
              onChange={(e) => setNewJenis(e.target.value)}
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
              value={newPelanggan}
              maxLength={LIMITS.CUSTOMER_MAX}
              onChange={(e) => setNewPelanggan(e.target.value)}
              placeholder="Nama Pelanggan / Lokasi"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm"
            />
            <input
              type="text"
              value={newAlamat}
              maxLength={LIMITS.ADDRESS_MAX}
              onChange={(e) => setNewAlamat(e.target.value)}
              placeholder="Alamat / RT-RW"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm"
            />
            <textarea
              rows={2}
              value={newCatatan}
              maxLength={LIMITS.NOTE_MAX}
              onChange={(e) => setNewCatatan(e.target.value)}
              placeholder="Keterangan pekerjaan..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm resize-none"
            />
            <button
              type="submit"
              disabled={creating}
              className="w-full min-h-[48px] rounded-2xl bg-brand-600 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
            >
              {creating && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Simpan Tugas Mandiri</span>
            </button>
          </form>
        </div>
      )}

      {/* Modal Selesaikan Tugas + Ambil Barang Stok + Foto Real-Time */}
      {finishTask && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 space-y-3.5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Selesaikan Tugas</h3>
                <p className="text-xs text-slate-500">
                  {finishTask.woCode} · {finishTask.pelanggan}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFinishTask(null)}
                className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sinkron Stok Barang */}
            <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs font-bold text-slate-800">
                Pemakaian Barang dari Stok (otomatis potong stok)
              </div>
              <div className="flex gap-2">
                <select
                  value={pickItemId}
                  onChange={(e) => setPickItemId(e.target.value)}
                  className="flex-1 min-h-[42px] px-2.5 rounded-xl border border-slate-200 bg-white text-xs"
                >
                  <option value="">-- Pilih barang --</option>
                  {inventory
                    .filter((i) => i.stock > 0)
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} (sisa {i.stock} {i.unit})
                      </option>
                    ))}
                </select>
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={pickQty}
                  onChange={(e) => setPickQty(e.target.value)}
                  className="w-16 min-h-[42px] px-2 rounded-xl border border-slate-200 bg-white font-mono text-xs text-center"
                />
                <button
                  type="button"
                  onClick={handleAddPickedItem}
                  className="min-w-[42px] min-h-[42px] rounded-xl bg-slate-900 text-white flex items-center justify-center"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {pickedItems.length > 0 && (
                <div className="divide-y divide-slate-200 pt-1">
                  {pickedItems.map((p) => (
                    <div key={p.itemId} className="py-1.5 flex items-center justify-between text-xs">
                      <span className="text-slate-700">
                        {p.itemName} · <strong className="font-mono">{p.qty} {p.unit}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPickedItems((prev) => prev.filter((x) => x.itemId !== p.itemId))
                        }
                        className="text-rose-600 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <input
              type="text"
              value={extraMaterial}
              maxLength={200}
              onChange={(e) => setExtraMaterial(e.target.value)}
              placeholder="Material lain di luar stok (opsional)"
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
            />

            {/* Foto Dokumentasi Real-Time */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                className="w-full min-h-[46px] rounded-xl border border-brand-200 bg-brand-50 text-brand-800 text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <Camera className="w-4 h-4" />
                <span>{photoDataUrl ? 'Ambil Ulang Dokumentasi' : 'Foto Dokumentasi Real-Time (Wajib)'}</span>
              </button>
              {photoDataUrl && (
                <img
                  src={photoDataUrl}
                  alt="Dokumentasi tugas"
                  className="w-full h-36 object-cover rounded-xl border border-slate-200"
                />
              )}
            </div>

            <textarea
              rows={2}
              value={catatanSelesai}
              maxLength={LIMITS.NOTE_MAX}
              onChange={(e) => setCatatanSelesai(e.target.value)}
              placeholder="Catatan hasil pengerjaan..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm resize-none"
            />

            <button
              type="button"
              disabled={savingFinish}
              onClick={() => void handleSubmitFinish()}
              className="w-full min-h-[48px] rounded-2xl bg-emerald-600 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
            >
              {savingFinish ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>Kirim Laporan Selesai</span>
            </button>
          </div>
        </div>
      )}

      <CameraModal
        isOpen={cameraOpen}
        title="Foto Dokumentasi Pekerjaan"
        defaultFacingMode="environment"
        allowGallery={false}
        watermarkLabel={`${finishTask?.woCode || 'WO'} · ${operatorName}`}
        onClose={() => setCameraOpen(false)}
        onCapture={(url) => {
          setPhotoDataUrl(url);
          setCameraOpen(false);
          onToast('Foto dokumentasi berhasil diambil.');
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
