import { useState } from 'react';
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { ArrowUpRight, Loader2, Package } from 'lucide-react';
import { db } from '@/src/lib/firebase';
import { clampString, formatShortDateId, generateDocId, getTodayIsoDate } from '@/src/lib/format';
import { exportMutationsExcel, exportMutationsPdf } from '@/src/lib/exportUtils';
import { ExportButtons } from '@/src/components/ExportButtons';
import { LIMITS, type InventoryItem, type StockMutation } from '@/src/types/pamdes';
import type { ToastType } from '@/src/components/Toast';

interface OperatorStokTabProps {
  uid: string;
  actorName: string;
  inventory: InventoryItem[];
  mutations: StockMutation[];
  onToast: (msg: string, type?: ToastType) => void;
}

export function OperatorStokTab({
  uid,
  actorName,
  inventory,
  mutations,
  onToast,
}: OperatorStokTabProps) {
  const [selectedItemId, setSelectedItemId] = useState('');
  const [qty, setQty] = useState('1');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedItem = inventory.find((i) => i.id === selectedItemId);

  const handleTakeStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return onToast('Pilih barang terlebih dahulu.', 'error');
    const takeQty = Number(qty);
    if (!takeQty || takeQty <= 0) return onToast('Jumlah harus lebih dari 0.', 'error');

    setSubmitting(true);
    try {
      await runTransaction(db, async (tx) => {
        const ref = doc(db, 'inventory', selectedItem.id);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Barang tidak ditemukan.');
        const current = Number(snap.data().stock) || 0;
        if (current < takeQty) {
          throw new Error(`Stok tidak cukup. Sisa ${current} ${selectedItem.unit}.`);
        }
        const next = Number((current - takeQty).toFixed(2));
        tx.update(ref, {
          stock: next,
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'stockMutations', generateDocId('MUT')), {
          itemId: selectedItem.id,
          itemName: selectedItem.name,
          unit: selectedItem.unit,
          type: 'Keluar',
          qty: takeQty,
          stockAfter: next,
          source: 'Ambil Langsung OPT',
          refCode: selectedItem.sku,
          actorUid: uid,
          actorName: clampString(actorName, LIMITS.DISPLAY_NAME_MAX),
          note: clampString(note, LIMITS.SHORT_NOTE_MAX),
          tanggal: getTodayIsoDate(),
          createdAt: serverTimestamp(),
        });
      });
      setQty('1');
      setNote('');
      onToast(`Pengambilan ${selectedItem.name} (${takeQty} ${selectedItem.unit}) tercatat.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal mengambil barang.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Ambil Barang / Stok</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Tersinkron langsung dengan manajemen stok Admin secara real-time.
        </p>
      </div>

      {/* Form Pengambilan Langsung */}
      <form
        onSubmit={handleTakeStock}
        className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Package className="w-4 h-4 text-brand-600" />
          <span>Catat Pengambilan Langsung</span>
        </div>

        <select
          value={selectedItemId}
          onChange={(e) => setSelectedItemId(e.target.value)}
          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm"
        >
          <option value="">-- Pilih Barang dari Stok --</option>
          {inventory.map((i) => (
            <option key={i.id} value={i.id} disabled={i.stock <= 0}>
              {i.name} — sisa {i.stock} {i.unit}
            </option>
          ))}
        </select>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="text-[11px] font-semibold text-slate-500">
              Jumlah {selectedItem ? `(${selectedItem.unit})` : ''}
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="0.1"
              step="0.1"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="w-full mt-0.5 min-h-[44px] px-3 rounded-xl border border-slate-200 font-mono text-sm"
            />
          </div>
          <div className="col-span-2">
            <label className="text-[11px] font-semibold text-slate-500">Keperluan</label>
            <input
              type="text"
              value={note}
              maxLength={LIMITS.SHORT_NOTE_MAX}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Cadangan mobil dinas"
              className="w-full mt-0.5 min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting || !selectedItem}
          className="w-full min-h-[46px] rounded-xl bg-brand-600 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUpRight className="w-4 h-4" />}
          <span>Ambil & Potong Stok</span>
        </button>
      </form>

      {/* Riwayat Pengambilan Saya */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-slate-900">Riwayat Pengambilan Anda</span>
          <ExportButtons
            compact
            onExcel={() => {
              exportMutationsExcel(mutations);
              onToast('Riwayat stok Excel (.xlsx) diunduh.');
            }}
            onPdf={() => {
              exportMutationsPdf(mutations, actorName);
              onToast('Riwayat stok PDF diunduh.');
            }}
          />
        </div>
        {mutations.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Belum ada pengambilan barang tercatat.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {mutations.slice(0, 25).map((m) => (
              <div key={m.id} className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 truncate">{m.itemName}</div>
                  <div className="text-slate-500">
                    {formatShortDateId(m.tanggal)} · {m.source}
                    {m.refCode ? ` · ${m.refCode}` : ''}
                  </div>
                </div>
                <span className="font-mono font-bold text-rose-700 shrink-0">
                  -{m.qty} {m.unit}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
