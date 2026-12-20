import type {
  AttendanceRecord,
  DailyReport,
  IncentiveClaim,
  InventoryItem,
  StockMutation,
  WorkOrder,
} from '@/src/types/pamdes';

export function formatRp(value: number): string {
  return 'Rp ' + Number(value || 0).toLocaleString('id-ID');
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKey(): string {
  return getTodayIsoDate().slice(0, 7);
}

export function formatShortDateId(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '-';
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatMonthId(monthKey: string): string {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return monthKey || '-';
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });
}

export function formatNowTimeId(): string {
  return new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function generateDocId(prefix: string): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${ts}-${rand}`;
}

export function generateShortCode(prefix: string): string {
  const tail = Date.now().toString().slice(-4);
  const rand = Math.floor(10 + Math.random() * 90);
  return `${prefix}-${tail}${rand}`;
}

export function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

/**
 * Checks whether a record belongs to the currently unlocked operator session.
 * Prefers exact employeeId match; falls back to case-insensitive name match
 * for legacy records that lack employeeId.
 */
export function matchesOperator(
  record: {
    employeeId?: string;
    petugasName?: string;
    operatorName?: string;
    actorName?: string;
  },
  employeeId: string,
  operatorName: string
): boolean {
  if (employeeId && record.employeeId) {
    return record.employeeId === employeeId;
  }
  const recName = (
    record.petugasName ||
    record.operatorName ||
    record.actorName ||
    ''
  )
    .trim()
    .toLowerCase();
  const targetName = operatorName.trim().toLowerCase();
  if (!recName || !targetName) return false;
  return recName === targetName;
}

export function exportWorkOrdersCsv(tasks: WorkOrder[]): void {
  const headers = [
    'Kode WO',
    'Tanggal',
    'Sumber',
    'Jenis',
    'Pelanggan',
    'Alamat',
    'Status',
    'Beban Kerja',
    'Petugas',
    'Barang / Material',
    'Insentif (Rp)',
    'Klaim ID',
    'Catatan Tugas',
    'Catatan Selesai',
  ];
  const rows = tasks.map((t) => [
    t.woCode,
    t.tanggal,
    t.createdByRole === 'operator' ? 'Mandiri OPT' : 'Admin',
    t.jenis,
    t.pelanggan,
    t.alamat,
    t.status,
    t.beban,
    t.operatorName || '-',
    t.material || '-',
    t.insentif,
    t.claimId || '-',
    t.catatan || '-',
    t.catatanSelesai || '-',
  ]);
  downloadCsv(`rekap_tugas_pamdes_${getTodayIsoDate()}.csv`, [headers, ...rows]);
}

export function exportReportsCsv(reports: DailyReport[]): void {
  const headers = [
    'Kode Laporan',
    'Tanggal',
    'Shift',
    'Petugas',
    'Meter Awal (m3)',
    'Meter Akhir (m3)',
    'Produksi (m3)',
    'pH',
    'NTU',
    'Klor',
    'Peringatan Alat',
    'Catatan',
  ];
  const rows = reports.map((r) => [
    r.reportCode,
    r.tanggal,
    r.shift,
    r.petugasName,
    r.meterAwal,
    r.meterAkhir,
    r.produksi,
    r.ph,
    r.ntu,
    r.klor,
    r.hasAlert ? 'Ada' : 'Normal',
    r.catatan || '-',
  ]);
  downloadCsv(`rekap_produksi_pamdes_${getTodayIsoDate()}.csv`, [headers, ...rows]);
}

export function exportAttendanceCsv(attendance: AttendanceRecord[]): void {
  const headers = ['Tanggal', 'Petugas', 'Shift', 'Jam Masuk', 'Jam Pulang', 'Foto Masuk', 'Foto Pulang'];
  const rows = attendance.map((a) => [
    a.tanggal,
    a.petugasName,
    a.shift,
    a.jamMasuk || '-',
    a.jamPulang || '-',
    a.selfieInId ? 'Ada' : '-',
    a.selfieOutId ? 'Ada' : '-',
  ]);
  downloadCsv(`rekap_absensi_pamdes_${getTodayIsoDate()}.csv`, [headers, ...rows]);
}

export function exportInventoryCsv(items: InventoryItem[]): void {
  const headers = ['SKU', 'Nama Barang', 'Kategori', 'Stok', 'Stok Min', 'Satuan', 'Status'];
  const rows = items.map((i) => [
    i.sku,
    i.name,
    i.category,
    i.stock,
    i.minStock,
    i.unit,
    i.stock <= i.minStock ? 'Menipis' : 'Aman',
  ]);
  downloadCsv(`daftar_stok_pamdes_${getTodayIsoDate()}.csv`, [headers, ...rows]);
}

export function exportMutationsCsv(mutations: StockMutation[]): void {
  const headers = ['Tanggal', 'Barang', 'Tipe', 'Jumlah', 'Satuan', 'Stok Akhir', 'Sumber', 'Ref', 'Petugas', 'Catatan'];
  const rows = mutations.map((m) => [
    m.tanggal,
    m.itemName,
    m.type,
    m.qty,
    m.unit,
    m.stockAfter,
    m.source,
    m.refCode || '-',
    m.actorName,
    m.note || '-',
  ]);
  downloadCsv(`mutasi_stok_pamdes_${getTodayIsoDate()}.csv`, [headers, ...rows]);
}

export function exportClaimsCsv(claims: IncentiveClaim[]): void {
  const headers = ['Kode Klaim', 'Periode', 'Petugas', 'Jumlah WO', 'Total Insentif (Rp)', 'Status', 'Catatan Admin'];
  const rows = claims.map((c) => [
    c.claimCode,
    c.monthKey,
    c.petugasName,
    c.taskCount,
    c.totalAmount,
    c.status,
    c.adminNote || '-',
  ]);
  downloadCsv(`klaim_insentif_pamdes_${getTodayIsoDate()}.csv`, [headers, ...rows]);
}

function downloadCsv(filename: string, matrix: (string | number)[][]): void {
  const csv = matrix
    .map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
