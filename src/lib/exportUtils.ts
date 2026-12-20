import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatMonthId, formatRp, formatShortDateId, getTodayIsoDate } from '@/src/lib/format';
import { parseReportQuality } from '@/src/lib/reportQuality';
import type {
  AttendanceRecord,
  DailyReport,
  Employee,
  IncentiveClaim,
  InventoryItem,
  StockMutation,
  TeamSchedule,
  WorkOrder,
} from '@/src/types/pamdes';

type CellValue = string | number;

function downloadExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: CellValue[][]
): void {
  const safeSheet = sheetName.slice(0, 31).replace(/[\\/?*[\]]/g, ' ');
  const wsData = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(wsData);

  // Auto-calculate comfortable column widths
  ws['!cols'] = headers.map((header, colIdx) => {
    let maxLen = String(header).length;
    rows.forEach((r) => {
      const val = String(r[colIdx] ?? '');
      if (val.length > maxLen) maxLen = val.length;
    });
    return { wch: Math.min(42, Math.max(10, maxLen + 3)) };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);
  XLSX.writeFile(wb, filename);
}

function downloadPdf(
  filename: string,
  title: string,
  subtitle: string,
  headers: string[],
  rows: CellValue[][],
  orientation: 'portrait' | 'landscape' = 'landscape',
  utilityName = 'PAMDES Ops'
): void {
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Brand header bar
  doc.setFillColor(8, 145, 178); // cyan-600
  doc.rect(0, 0, pageWidth, 20, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(title, 12, 9);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`${utilityName}  ·  ${subtitle}`, 12, 15);

  const printedAt = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  doc.text(`Dicetak: ${printedAt}`, pageWidth - 12, 15, { align: 'right' });

  autoTable(doc, {
    head: [headers],
    body: rows.length > 0 ? rows.map((r) => r.map((v) => String(v ?? '-'))) : [headers.map(() => '-')],
    startY: 25,
    margin: { left: 10, right: 10, bottom: 14 },
    styles: {
      fontSize: headers.length > 14 ? 5.5 : headers.length > 9 ? 7 : 8,
      cellPadding: headers.length > 14 ? 1.2 : 2.2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [14, 116, 144], // cyan-700
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: headers.length > 14 ? 'center' : 'left',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    didDrawPage: (data) => {
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Halaman ${data.pageNumber}`,
        pageWidth / 2,
        pageHeight - 6,
        { align: 'center' }
      );
    },
  });

  doc.save(filename);
}

// ==================== 1. LAPORAN HARIAN (PRODUKSI & KUALITAS) ====================
function mapReportsRows(reports: DailyReport[]) {
  const headers = [
    'Kode',
    'Tanggal',
    'Shift',
    'Petugas',
    'Kejernihan',
    'Kapasitas',
    'Status Alat',
    'Catatan',
  ];
  const rows: CellValue[][] = reports.map((r) => {
    const parsed = parseReportQuality(r);
    const alertUnits = parsed.unitItems
      .filter((i) => i.status !== 'Normal')
      .map((i) => `${i.nama}: ${i.status}`)
      .join('; ');
    const legacyInfo =
      !parsed.hasQualityFields && parsed.hasLegacyMetrics
        ? `(${r.produksi} m³, pH ${r.ph}, NTU ${r.ntu}, Klor ${r.klor})`
        : '';
    return [
      r.reportCode,
      r.tanggal,
      r.shift,
      r.petugasName,
      parsed.kejernihan || (parsed.hasLegacyMetrics ? `NTU ${r.ntu}` : '-'),
      parsed.kapasitas || (parsed.hasLegacyMetrics ? `${r.produksi} m³` : '-'),
      alertUnits || (r.hasAlert ? 'Perlu Perhatian' : 'Normal'),
      [r.catatan, legacyInfo].filter(Boolean).join(' ') || '-',
    ];
  });
  return { headers, rows };
}

export function exportReportsExcel(reports: DailyReport[], label = getTodayIsoDate()): void {
  const { headers, rows } = mapReportsRows(reports);
  downloadExcel(`laporan_harian_pamdes_${label.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`, 'Laporan Harian', headers, rows);
}

export function exportReportsPdf(
  reports: DailyReport[],
  subtitle: string,
  utilityName?: string
): void {
  const { headers, rows } = mapReportsRows(reports);
  const jernihCount = reports.filter((r) => parseReportQuality(r).kejernihan === 'Jernih').length;
  const cukupCount = reports.filter((r) => parseReportQuality(r).kapasitas === 'Cukup').length;
  downloadPdf(
    `laporan_harian_pamdes_${getTodayIsoDate()}.pdf`,
    'Laporan Harian Kualitas & Operasional Air',
    `${subtitle}  ·  ${reports.length} laporan  ·  Jernih: ${jernihCount}  ·  Kapasitas Cukup: ${cukupCount}`,
    headers,
    rows,
    'landscape',
    utilityName
  );
}

// ==================== 2. LAPORAN ABSENSI ====================
function mapAttendanceRows(attendance: AttendanceRecord[]) {
  const headers = ['Tanggal', 'Petugas', 'Shift', 'Jam Masuk', 'Jam Pulang', 'Status', 'Foto Masuk', 'Foto Pulang'];
  const rows: CellValue[][] = attendance.map((a) => [
    formatShortDateId(a.tanggal),
    a.petugasName,
    a.shift,
    a.jamMasuk || '-',
    a.jamPulang || '-',
    a.jamPulang ? 'Lengkap' : 'Masih Bertugas',
    a.selfieInId ? 'Ada' : '-',
    a.selfieOutId ? 'Ada' : '-',
  ]);
  return { headers, rows };
}

export function exportAttendanceExcel(attendance: AttendanceRecord[]): void {
  const { headers, rows } = mapAttendanceRows(attendance);
  downloadExcel(`laporan_absensi_pamdes_${getTodayIsoDate()}.xlsx`, 'Laporan Absensi', headers, rows);
}

export function exportAttendancePdf(
  attendance: AttendanceRecord[],
  subtitle: string,
  utilityName?: string
): void {
  const { headers, rows } = mapAttendanceRows(attendance);
  downloadPdf(
    `laporan_absensi_pamdes_${getTodayIsoDate()}.pdf`,
    'Laporan Absensi Kehadiran Tim',
    `${subtitle}  ·  ${attendance.length} data`,
    headers,
    rows,
    'landscape',
    utilityName
  );
}

// ==================== 3. MATRIKS JADWAL TIM ====================
function mapScheduleMatrix(
  employees: Employee[],
  monthDays: { iso: string; dayNum: number; dayName: string }[],
  schedules: TeamSchedule[]
) {
  const lookup = new Map<string, TeamSchedule>();
  schedules.forEach((s) => lookup.set(`${s.employeeId}|${s.tanggal}`, s));

  const headers = [
    'Karyawan',
    'Jabatan',
    ...monthDays.map((d) => `${d.dayName} ${d.dayNum}`),
  ];
  const rows: CellValue[][] = employees.map((emp) => [
    emp.name,
    emp.jabatan,
    ...monthDays.map((d) => {
      const rec = lookup.get(`${emp.id}|${d.iso}`);
      return rec ? rec.shiftLabel.split(' (')[0].trim() : '-';
    }),
  ]);
  return { headers, rows };
}

export function exportScheduleMatrixExcel(
  monthKey: string,
  employees: Employee[],
  monthDays: { iso: string; dayNum: number; dayName: string }[],
  schedules: TeamSchedule[]
): void {
  const { headers, rows } = mapScheduleMatrix(employees, monthDays, schedules);
  downloadExcel(`jadwal_tim_pamdes_${monthKey}.xlsx`, `Jadwal ${monthKey}`, headers, rows);
}

export function exportScheduleMatrixPdf(
  monthKey: string,
  employees: Employee[],
  monthDays: { iso: string; dayNum: number; dayName: string }[],
  schedules: TeamSchedule[],
  utilityName?: string
): void {
  const { headers, rows } = mapScheduleMatrix(employees, monthDays, schedules);
  downloadPdf(
    `jadwal_tim_pamdes_${monthKey}.pdf`,
    `Jadwal Shift Tim — ${formatMonthId(monthKey)}`,
    `${employees.length} karyawan aktif`,
    headers,
    rows,
    'landscape',
    utilityName
  );
}

// ==================== 4. REKAP TUGAS / WORK ORDERS ====================
function mapWorkOrdersRows(tasks: WorkOrder[]) {
  const headers = [
    'Kode WO',
    'Tanggal',
    'Sumber',
    'Jenis',
    'Pelanggan',
    'Alamat',
    'Status',
    'Beban',
    'Petugas',
    'Material',
    'Insentif (Rp)',
    'Klaim',
  ];
  const rows: CellValue[][] = tasks.map((t) => [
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
    t.claimId ? 'Diklaim' : '-',
  ]);
  return { headers, rows };
}

export function exportWorkOrdersExcel(tasks: WorkOrder[]): void {
  const { headers, rows } = mapWorkOrdersRows(tasks);
  downloadExcel(`rekap_tugas_pamdes_${getTodayIsoDate()}.xlsx`, 'Rekap Tugas WO', headers, rows);
}

export function exportWorkOrdersPdf(
  tasks: WorkOrder[],
  subtitle: string,
  utilityName?: string
): void {
  const { headers, rows } = mapWorkOrdersRows(tasks);
  const formattedRows = rows.map((r) => {
    const copy = [...r];
    copy[10] = formatRp(Number(copy[10]) || 0);
    return copy;
  });
  downloadPdf(
    `rekap_tugas_pamdes_${getTodayIsoDate()}.pdf`,
    'Rekap Tugas & Penilaian Beban Kerja',
    `${subtitle}  ·  ${tasks.length} tugas`,
    headers,
    formattedRows,
    'landscape',
    utilityName
  );
}

// ==================== 5. KLAIM INSENTIF BULANAN ====================
function mapClaimsRows(claims: IncentiveClaim[]) {
  const headers = ['Kode Klaim', 'Periode', 'Petugas', 'Jumlah WO', 'Total Insentif (Rp)', 'Status', 'Catatan OPT', 'Catatan Admin'];
  const rows: CellValue[][] = claims.map((c) => [
    c.claimCode,
    formatMonthId(c.monthKey),
    c.petugasName,
    c.taskCount,
    c.totalAmount,
    c.status,
    c.note || '-',
    c.adminNote || '-',
  ]);
  return { headers, rows };
}

export function exportClaimsExcel(claims: IncentiveClaim[]): void {
  const { headers, rows } = mapClaimsRows(claims);
  downloadExcel(`klaim_insentif_pamdes_${getTodayIsoDate()}.xlsx`, 'Klaim Insentif', headers, rows);
}

export function exportClaimsPdf(
  claims: IncentiveClaim[],
  subtitle: string,
  utilityName?: string
): void {
  const { headers, rows } = mapClaimsRows(claims);
  const formattedRows = rows.map((r) => {
    const copy = [...r];
    copy[4] = formatRp(Number(copy[4]) || 0);
    return copy;
  });
  const total = claims.reduce((s, c) => s + (Number(c.totalAmount) || 0), 0);
  downloadPdf(
    `klaim_insentif_pamdes_${getTodayIsoDate()}.pdf`,
    'Rekap Klaim Insentif Bulanan',
    `${subtitle}  ·  Total ${formatRp(total)}`,
    headers,
    formattedRows,
    'landscape',
    utilityName
  );
}

// ==================== 6. DAFTAR STOK BARANG ====================
function mapInventoryRows(items: InventoryItem[]) {
  const headers = ['SKU', 'Nama Barang', 'Kategori', 'Stok', 'Stok Min', 'Satuan', 'Status'];
  const rows: CellValue[][] = items.map((i) => [
    i.sku,
    i.name,
    i.category,
    i.stock,
    i.minStock,
    i.unit,
    i.stock <= i.minStock ? 'Menipis' : 'Aman',
  ]);
  return { headers, rows };
}

export function exportInventoryExcel(items: InventoryItem[]): void {
  const { headers, rows } = mapInventoryRows(items);
  downloadExcel(`daftar_stok_pamdes_${getTodayIsoDate()}.xlsx`, 'Daftar Stok', headers, rows);
}

export function exportInventoryPdf(items: InventoryItem[], utilityName?: string): void {
  const { headers, rows } = mapInventoryRows(items);
  downloadPdf(
    `daftar_stok_pamdes_${getTodayIsoDate()}.pdf`,
    'Laporan Daftar Stok Barang',
    `${items.length} jenis barang`,
    headers,
    rows,
    'portrait',
    utilityName
  );
}

// ==================== 7. MUTASI STOK BARANG ====================
function mapMutationsRows(mutations: StockMutation[]) {
  const headers = ['Tanggal', 'Barang', 'Tipe', 'Jumlah', 'Satuan', 'Stok Akhir', 'Sumber', 'Ref', 'Petugas', 'Catatan'];
  const rows: CellValue[][] = mutations.map((m) => [
    formatShortDateId(m.tanggal),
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
  return { headers, rows };
}

export function exportMutationsExcel(mutations: StockMutation[]): void {
  const { headers, rows } = mapMutationsRows(mutations);
  downloadExcel(`mutasi_stok_pamdes_${getTodayIsoDate()}.xlsx`, 'Mutasi Stok', headers, rows);
}

export function exportMutationsPdf(mutations: StockMutation[], utilityName?: string): void {
  const { headers, rows } = mapMutationsRows(mutations);
  downloadPdf(
    `mutasi_stok_pamdes_${getTodayIsoDate()}.pdf`,
    'Laporan Mutasi Keluar-Masuk Barang',
    `${mutations.length} transaksi`,
    headers,
    rows,
    'landscape',
    utilityName
  );
}

// ==================== 8. KARTU STOK PER BARANG ====================
function mapStockCardRows(mutations: StockMutation[]) {
  const headers = ['No', 'Tanggal', 'Sumber / Ref', 'Masuk', 'Keluar', 'Saldo / Sisa', 'Petugas', 'Keterangan'];
  const rows: CellValue[][] = mutations.map((m, idx) => [
    idx + 1,
    formatShortDateId(m.tanggal),
    m.refCode ? `${m.source} (${m.refCode})` : m.source,
    m.type === 'Masuk' ? `${m.qty} ${m.unit}` : '-',
    m.type === 'Keluar' ? `${m.qty} ${m.unit}` : '-',
    `${m.stockAfter} ${m.unit}`,
    m.actorName,
    m.note || '-',
  ]);
  return { headers, rows };
}

export function exportStockCardExcel(item: InventoryItem, mutations: StockMutation[]): void {
  const { headers, rows } = mapStockCardRows(mutations);
  const safeName = item.sku.replace(/[^a-zA-Z0-9_-]/g, '_');
  downloadExcel(
    `kartu_stok_${safeName}_${getTodayIsoDate()}.xlsx`,
    `Kartu ${item.sku}`,
    headers,
    rows
  );
}

export function exportStockCardPdf(
  item: InventoryItem,
  mutations: StockMutation[],
  utilityName?: string
): void {
  const { headers, rows } = mapStockCardRows(mutations);
  const totalIn = mutations
    .filter((m) => m.type === 'Masuk')
    .reduce((s, m) => s + (Number(m.qty) || 0), 0);
  const totalOut = mutations
    .filter((m) => m.type === 'Keluar')
    .reduce((s, m) => s + (Number(m.qty) || 0), 0);
  const safeName = item.sku.replace(/[^a-zA-Z0-9_-]/g, '_');
  downloadPdf(
    `kartu_stok_${safeName}_${getTodayIsoDate()}.pdf`,
    `Kartu Stok: ${item.name} (${item.sku})`,
    `Kategori: ${item.category}  ·  Masuk: ${totalIn} ${item.unit}  ·  Keluar: ${totalOut} ${item.unit}  ·  Sisa: ${item.stock} ${item.unit}`,
    headers,
    rows,
    'landscape',
    utilityName
  );
}
