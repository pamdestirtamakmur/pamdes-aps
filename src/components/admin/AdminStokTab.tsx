import { useMemo, useState } from 'react';
import {
  deleteDoc,
  doc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ClipboardList,
  Loader2,
  PackagePlus,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { OperationType, db, handleFirestoreError } from '@/src/lib/firebase';
import {
  clampString,
  formatShortDateId,
  generateDocId,
  generateShortCode,
  getTodayIsoDate,
} from '@/src/lib/format';
import {
  exportInventoryExcel,
  exportInventoryPdf,
  exportMutationsExcel,
  exportMutationsPdf,
  exportStockCardExcel,
  exportStockCardPdf,
} from '@/src/lib/exportUtils';
import { ConfirmDialog } from '@/src/components/ConfirmDialog';
import { ExportButtons } from '@/src/components/ExportButtons';
import {
  LIMITS,
  type InventoryItem,
  type StockMutation,
  type StockMutationType,
} from '@/src/types/pamdes';
import type { ToastType } from '@/src/components/Toast';

interface AdminStokTabProps {
  uid: string;
  actorName: string;
  utilityName?: string;
  inventory: InventoryItem[];
  mutations: StockMutation[];
  onToast: (msg: string, type?: ToastType) => void;
}

export function AdminStokTab({
  uid,
  actorName,
  utilityName,
  inventory,
  mutations,
  onToast,
}: AdminStokTabProps) {
  const [subTab, setSubTab] = useState<'barang' | 'mutasi'>('barang');

  // Add item form
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Pipa & Fitting');
  const [unit, setUnit] = useState('bh');
  const [stock, setStock] = useState('0');
  const [minStock, setMinStock] = useState('5');
  const [savingItem, setSavingItem] = useState(false);

  // Edit item modal
  const [editItem, setEditItem] = useState<InventoryItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editUnit, setEditUnit] = useState('');
  const [editStock, setEditStock] = useState('0');
  const [editMinStock, setEditMinStock] = useState('0');
  const [savingEdit, setSavingEdit] = useState(false);

  // Mutation modal
  const [mutItem, setMutItem] = useState<InventoryItem | null>(null);
  const [mutType, setMutType] = useState<StockMutationType>('Masuk');
  const [mutQty, setMutQty] = useState('1');
  const [mutNote, setMutNote] = useState('');
  const [savingMut, setSavingMut] = useState(false);

  // Kartu Stok modal (per item mutation table)
  const [cardItem, setCardItem] = useState<InventoryItem | null>(null);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'item'; item: InventoryItem }
    | { kind: 'mutation'; mut: StockMutation }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  // Chronological mutations for selected Kartu Stok item (oldest -> newest)
  const cardMutations = useMemo(() => {
    if (!cardItem) return [];
    return mutations
      .filter((m) => m.itemId === cardItem.id)
      .sort((a, b) => {
        if (a.tanggal !== b.tanggal) return a.tanggal.localeCompare(b.tanggal);
        const aMs = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const bMs = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return aMs - bMs;
      });
  }, [cardItem, mutations]);

  const cardSummary = useMemo(() => {
    const totalIn = cardMutations
      .filter((m) => m.type === 'Masuk')
      .reduce((s, m) => s + (Number(m.qty) || 0), 0);
    const totalOut = cardMutations
      .filter((m) => m.type === 'Keluar')
      .reduce((s, m) => s + (Number(m.qty) || 0), 0);
    return {
      totalIn: Number(totalIn.toFixed(2)),
      totalOut: Number(totalOut.toFixed(2)),
    };
  }, [cardMutations]);

  // Keep fresh stock reference in Kartu Stok modal
  const liveCardItem = useMemo(
    () => (cardItem ? inventory.find((i) => i.id === cardItem.id) || cardItem : null),
    [cardItem, inventory]
  );

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const safeName = clampString(name, LIMITS.ITEM_NAME_MAX);
    if (safeName.length < 2) return onToast('Nama barang minimal 2 karakter.', 'error');

    const itemId = generateDocId('BRG');
    const sku = generateShortCode('BRG');
    const numStock = Math.max(0, Number(stock) || 0);
    const numMin = Math.max(0, Number(minStock) || 0);

    setSavingItem(true);
    try {
      await setDoc(doc(db, 'inventory', itemId), {
        sku,
        name: safeName,
        category: clampString(category || 'Umum', LIMITS.ITEM_CAT_MAX),
        unit: clampString(unit || 'bh', LIMITS.UNIT_MAX),
        stock: numStock,
        minStock: numMin,
        scope: 'team',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (numStock > 0) {
        await setDoc(doc(db, 'stockMutations', generateDocId('MUT')), {
          itemId,
          itemName: safeName,
          unit: clampString(unit || 'bh', LIMITS.UNIT_MAX),
          type: 'Masuk',
          qty: numStock,
          stockAfter: numStock,
          source: 'Restock Admin',
          refCode: sku,
          actorUid: uid,
          actorName: clampString(actorName, LIMITS.DISPLAY_NAME_MAX),
          note: 'Stok awal barang baru',
          tanggal: getTodayIsoDate(),
          createdAt: serverTimestamp(),
        });
      }
      setName('');
      setStock('0');
      onToast(`${safeName} ditambahkan ke daftar stok.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `inventory/${itemId}`);
    } finally {
      setSavingItem(false);
    }
  };

  const openEditModal = (item: InventoryItem) => {
    setEditItem(item);
    setEditName(item.name);
    setEditCategory(item.category);
    setEditUnit(item.unit);
    setEditStock(String(item.stock));
    setEditMinStock(String(item.minStock));
  };

  const handleSaveEdit = async () => {
    if (!editItem) return;
    const safeName = clampString(editName, LIMITS.ITEM_NAME_MAX);
    if (safeName.length < 2) return onToast('Nama barang minimal 2 karakter.', 'error');
    const nextStock = Math.max(0, Number(editStock) || 0);
    const nextMin = Math.max(0, Number(editMinStock) || 0);

    setSavingEdit(true);
    try {
      await updateDoc(doc(db, 'inventory', editItem.id), {
        sku: editItem.sku,
        name: safeName,
        category: clampString(editCategory || 'Umum', LIMITS.ITEM_CAT_MAX),
        unit: clampString(editUnit || 'bh', LIMITS.UNIT_MAX),
        stock: Number(nextStock.toFixed(2)),
        minStock: Number(nextMin.toFixed(2)),
        updatedAt: serverTimestamp(),
      });
      onToast(`Data barang ${safeName} berhasil diperbarui.`);
      setEditItem(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `inventory/${editItem.id}`);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'item') {
        await deleteDoc(doc(db, 'inventory', deleteTarget.item.id));
        if (cardItem?.id === deleteTarget.item.id) setCardItem(null);
        onToast(`${deleteTarget.item.name} berhasil dihapus.`);
      } else {
        await deleteDoc(doc(db, 'stockMutations', deleteTarget.mut.id));
        onToast(`Riwayat mutasi ${deleteTarget.mut.itemName} berhasil dihapus.`);
      }
      setDeleteTarget(null);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        deleteTarget.kind === 'item'
          ? `inventory/${deleteTarget.item.id}`
          : `stockMutations/${deleteTarget.mut.id}`
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleSubmitMutation = async () => {
    if (!mutItem) return;
    const qty = Number(mutQty);
    if (!qty || qty <= 0) return onToast('Jumlah mutasi harus lebih dari 0.', 'error');

    setSavingMut(true);
    const mutId = generateDocId('MUT');
    try {
      await runTransaction(db, async (tx) => {
        const itemRef = doc(db, 'inventory', mutItem.id);
        const snap = await tx.get(itemRef);
        if (!snap.exists()) throw new Error('Barang tidak ditemukan.');
        const currentStock = Number(snap.data().stock) || 0;
        const nextStock = mutType === 'Masuk' ? currentStock + qty : currentStock - qty;
        if (nextStock < 0) throw new Error('Stok tidak mencukupi untuk pengeluaran ini.');

        tx.update(itemRef, {
          stock: Number(nextStock.toFixed(2)),
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'stockMutations', mutId), {
          itemId: mutItem.id,
          itemName: mutItem.name,
          unit: mutItem.unit,
          type: mutType,
          qty,
          stockAfter: Number(nextStock.toFixed(2)),
          source: mutType === 'Masuk' ? 'Restock Admin' : 'Koreksi Admin',
          refCode: mutItem.sku,
          actorUid: uid,
          actorName: clampString(actorName, LIMITS.DISPLAY_NAME_MAX),
          note: clampString(mutNote, LIMITS.SHORT_NOTE_MAX),
          tanggal: getTodayIsoDate(),
          createdAt: serverTimestamp(),
        });
      });

      onToast(`Mutasi ${mutType} ${mutItem.name} (${qty} ${mutItem.unit}) berhasil.`);
      setMutItem(null);
      setMutNote('');
      setMutQty('1');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menyimpan mutasi.', 'error');
    } finally {
      setSavingMut(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Manajemen Stok Barang</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Daftar barang, kartu stok per barang, dan mutasi keluar-masuk tersinkron dengan Operator.
          </p>
        </div>
        <ExportButtons
          onExcel={() => {
            if (subTab === 'barang') {
              exportInventoryExcel(inventory);
              onToast('Daftar stok Excel (.xlsx) berhasil diunduh.');
            } else {
              exportMutationsExcel(mutations);
              onToast('Mutasi stok Excel (.xlsx) berhasil diunduh.');
            }
          }}
          onPdf={() => {
            if (subTab === 'barang') {
              exportInventoryPdf(inventory, utilityName);
              onToast('Daftar stok PDF berhasil diunduh.');
            } else {
              exportMutationsPdf(mutations, utilityName);
              onToast('Mutasi stok PDF berhasil diunduh.');
            }
          }}
        />
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl no-print">
        <button
          type="button"
          onClick={() => setSubTab('barang')}
          className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold ${
            subTab === 'barang' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Daftar Barang ({inventory.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('mutasi')}
          className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold ${
            subTab === 'mutasi' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Mutasi ({mutations.length})
        </button>
      </div>

      {subTab === 'barang' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <form
            onSubmit={handleAddItem}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <PackagePlus className="w-4 h-4 text-brand-600" />
              <span>Tambah Barang Baru</span>
            </div>
            <input
              type="text"
              value={name}
              maxLength={LIMITS.ITEM_NAME_MAX}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama Barang (mis. Pipa PVC 1/2)"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={category}
                maxLength={LIMITS.ITEM_CAT_MAX}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Kategori"
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm"
              />
              <input
                type="text"
                value={unit}
                maxLength={LIMITS.UNIT_MAX}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="Satuan (bh/btg)"
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-slate-500">Stok Awal</label>
                <input
                  type="number"
                  min="0"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="w-full mt-0.5 min-h-[44px] px-3 rounded-xl border border-slate-200 font-mono text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-500">Stok Minimum</label>
                <input
                  type="number"
                  min="0"
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  className="w-full mt-0.5 min-h-[44px] px-3 rounded-xl border border-slate-200 font-mono text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingItem}
              className="w-full min-h-[46px] rounded-xl bg-brand-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              {savingItem && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Simpan Barang</span>
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {inventory.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Belum ada barang terdaftar. Tambahkan barang agar Operator dapat mengambil dan mencatat penggunaannya.
              </div>
            ) : (
              inventory.map((item) => {
                const isLow = item.stock <= item.minStock;
                const mutCount = mutations.filter((m) => m.itemId === item.id).length;
                return (
                  <div key={item.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900">{item.name}</div>
                        <div className="text-xs text-slate-500">
                          {item.sku} · {item.category} · Min: {item.minStock} {item.unit}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span
                          className={`font-mono tabular-nums text-base font-bold ${
                            isLow ? 'text-rose-600' : 'text-slate-900'
                          }`}
                        >
                          {item.stock} {item.unit}
                        </span>
                        {isLow && (
                          <div className="text-[10px] font-bold text-rose-600">Stok Menipis</div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 no-print">
                      <button
                        type="button"
                        onClick={() => setCardItem(item)}
                        className="min-h-[34px] px-2.5 rounded-lg bg-brand-50 text-brand-700 hover:bg-brand-100 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <ClipboardList className="w-3.5 h-3.5" />
                        <span>Kartu Stok ({mutCount})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMutItem(item);
                          setMutType('Masuk');
                          setMutQty('1');
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                        <span>Masuk</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMutItem(item);
                          setMutType('Keluar');
                          setMutQty('1');
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg bg-amber-50 text-amber-800 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        <span>Keluar</span>
                      </button>

                      <div className="flex items-center gap-1 ml-auto">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          aria-label={`Edit ${item.name}`}
                          className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ kind: 'item', item })}
                          aria-label={`Hapus ${item.name}`}
                          className="min-w-[34px] min-h-[34px] rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {mutations.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada riwayat mutasi keluar-masuk barang.
            </div>
          ) : (
            mutations.map((m) => (
              <div key={m.id} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">{m.itemName}</div>
                  <div className="text-xs text-slate-500">
                    {formatShortDateId(m.tanggal)} · {m.source} · {m.actorName}
                    {m.refCode ? ` · ${m.refCode}` : ''}
                  </div>
                  {m.note && <div className="text-xs text-slate-600 mt-0.5">{m.note}</div>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right">
                    <div
                      className={`font-mono tabular-nums text-sm font-bold ${
                        m.type === 'Masuk' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {m.type === 'Masuk' ? '+' : '-'}
                      {m.qty} {m.unit}
                    </div>
                    <div className="font-mono text-[11px] text-slate-400">
                      Sisa {m.stockAfter}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ kind: 'mutation', mut: m })}
                    aria-label="Hapus mutasi"
                    className="no-print min-w-[34px] min-h-[34px] rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ==================== MODAL KARTU STOK BARANG ==================== */}
      {liveCardItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 no-print">
          <div className="bg-white w-full max-w-4xl rounded-t-3xl sm:rounded-2xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-mono text-brand-700 font-bold">
                  KARTU STOK BARANG · {liveCardItem.sku}
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 mt-0.5 truncate">
                  {liveCardItem.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {liveCardItem.category} · Satuan: {liveCardItem.unit} · Min:{' '}
                  {liveCardItem.minStock} {liveCardItem.unit}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <ExportButtons
                  compact
                  onExcel={() => {
                    exportStockCardExcel(liveCardItem, cardMutations);
                    onToast(`Kartu stok ${liveCardItem.name} (Excel) diunduh.`);
                  }}
                  onPdf={() => {
                    exportStockCardPdf(liveCardItem, cardMutations, utilityName);
                    onToast(`Kartu stok ${liveCardItem.name} (PDF) diunduh.`);
                  }}
                />
                <button
                  type="button"
                  onClick={() => setCardItem(null)}
                  aria-label="Tutup kartu stok"
                  className="min-w-[34px] min-h-[34px] rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Summary Strip */}
            <div className="grid grid-cols-3 gap-2.5 px-5 py-3 bg-slate-50 border-b border-slate-200">
              <div className="bg-white border border-slate-200 rounded-xl p-2.5 text-center">
                <div className="text-[10px] text-slate-500 font-medium">Total Masuk</div>
                <div className="font-mono tabular-nums text-sm sm:text-base font-bold text-emerald-700">
                  +{cardSummary.totalIn} <span className="text-[11px] font-sans">{liveCardItem.unit}</span>
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-2.5 text-center">
                <div className="text-[10px] text-slate-500 font-medium">Total Keluar</div>
                <div className="font-mono tabular-nums text-sm sm:text-base font-bold text-rose-700">
                  -{cardSummary.totalOut} <span className="text-[11px] font-sans">{liveCardItem.unit}</span>
                </div>
              </div>
              <div className="bg-white border border-brand-200 rounded-xl p-2.5 text-center">
                <div className="text-[10px] text-brand-700 font-medium">Stok Saat Ini</div>
                <div className="font-mono tabular-nums text-sm sm:text-base font-bold text-brand-900">
                  {liveCardItem.stock} <span className="text-[11px] font-sans">{liveCardItem.unit}</span>
                </div>
              </div>
            </div>

            {/* Tabel Riwayat Mutasi */}
            <div className="flex-1 overflow-auto p-4">
              {cardMutations.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Belum ada riwayat mutasi keluar-masuk untuk barang ini.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full min-w-[680px] border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                        <th className="px-2.5 py-2.5 text-center font-bold w-10">No</th>
                        <th className="px-3 py-2.5 text-left font-bold whitespace-nowrap">Tanggal</th>
                        <th className="px-3 py-2.5 text-left font-bold">Sumber / Ref</th>
                        <th className="px-2.5 py-2.5 text-right font-bold text-emerald-700">Masuk</th>
                        <th className="px-2.5 py-2.5 text-right font-bold text-rose-700">Keluar</th>
                        <th className="px-2.5 py-2.5 text-right font-bold text-slate-900">Saldo</th>
                        <th className="px-3 py-2.5 text-left font-bold">Petugas</th>
                        <th className="px-3 py-2.5 text-left font-bold">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cardMutations.map((m, idx) => (
                        <tr key={m.id} className="hover:bg-slate-50/70">
                          <td className="px-2.5 py-2.5 text-center font-mono text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 font-mono whitespace-nowrap text-slate-700">
                            {formatShortDateId(m.tanggal)}
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">
                            <div className="font-semibold">{m.source}</div>
                            {m.refCode && (
                              <div className="text-[10px] font-mono text-slate-400">{m.refCode}</div>
                            )}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-700">
                            {m.type === 'Masuk' ? `+${m.qty}` : '-'}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-mono tabular-nums font-bold text-rose-700">
                            {m.type === 'Keluar' ? `-${m.qty}` : '-'}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                            {m.stockAfter} {m.unit}
                          </td>
                          <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                            {m.actorName}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">{m.note || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL EDIT BARANG ==================== */}
      {editItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-mono text-slate-500">{editItem.sku}</div>
                <h3 className="text-base font-bold text-slate-900">Edit Data Barang</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditItem(null)}
                className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600">Nama Barang</label>
              <input
                type="text"
                value={editName}
                maxLength={LIMITS.ITEM_NAME_MAX}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full mt-0.5 min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Kategori</label>
                <input
                  type="text"
                  value={editCategory}
                  maxLength={LIMITS.ITEM_CAT_MAX}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="w-full mt-0.5 min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Satuan</label>
                <input
                  type="text"
                  value={editUnit}
                  maxLength={LIMITS.UNIT_MAX}
                  onChange={(e) => setEditUnit(e.target.value)}
                  className="w-full mt-0.5 min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Stok Saat Ini</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editStock}
                  onChange={(e) => setEditStock(e.target.value)}
                  className="w-full mt-0.5 min-h-[42px] px-3 rounded-xl border border-slate-200 font-mono text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Stok Minimum</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editMinStock}
                  onChange={(e) => setEditMinStock(e.target.value)}
                  className="w-full mt-0.5 min-h-[42px] px-3 rounded-xl border border-slate-200 font-mono text-sm"
                />
              </div>
            </div>
            <button
              type="button"
              disabled={savingEdit}
              onClick={() => void handleSaveEdit()}
              className="w-full min-h-[46px] rounded-xl bg-brand-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              {savingEdit && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Simpan Perubahan</span>
            </button>
          </div>
        </div>
      )}

      {/* ==================== MODAL MUTASI ==================== */}
      {mutItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Mutasi {mutType}: {mutItem.name}
              </h3>
              <button
                type="button"
                onClick={() => setMutItem(null)}
                className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Stok saat ini:{' '}
              <strong className="font-mono text-slate-900">
                {mutItem.stock} {mutItem.unit}
              </strong>
            </p>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={mutQty}
              onChange={(e) => setMutQty(e.target.value)}
              placeholder={`Jumlah (${mutItem.unit})`}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 font-mono text-sm"
            />
            <input
              type="text"
              value={mutNote}
              maxLength={LIMITS.SHORT_NOTE_MAX}
              onChange={(e) => setMutNote(e.target.value)}
              placeholder="Keterangan / catatan (mis. pembelian toko / koreksi opname)"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm"
            />
            <button
              type="button"
              disabled={savingMut}
              onClick={() => void handleSubmitMutation()}
              className={`w-full min-h-[46px] rounded-xl text-white text-sm font-semibold inline-flex items-center justify-center gap-2 ${
                mutType === 'Masuk' ? 'bg-emerald-600' : 'bg-amber-600'
              }`}
            >
              {savingMut && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Simpan Mutasi {mutType}</span>
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={deleteTarget?.kind === 'item' ? 'Hapus Barang Stok?' : 'Hapus Riwayat Mutasi?'}
        message={
          deleteTarget?.kind === 'item'
            ? `Barang "${deleteTarget.item.name}" akan dihapus permanen dari daftar stok.`
            : `Catatan mutasi "${deleteTarget?.mut.itemName}" (${deleteTarget?.mut.qty} ${deleteTarget?.mut.unit}) akan dihapus permanen.`
        }
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
