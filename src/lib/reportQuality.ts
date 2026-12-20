import type { DailyReport, InstallationItem, InstallationStatus } from '@/src/types/pamdes';

export type KejernihanOption = 'Jernih' | 'Sedikit Keruh' | 'Keruh';
export type KapasitasOption = 'Cukup' | 'Kurang';

export const KEJERNIHAN_OPTIONS: KejernihanOption[] = ['Jernih', 'Sedikit Keruh', 'Keruh'];
export const KAPASITAS_OPTIONS: KapasitasOption[] = ['Cukup', 'Kurang'];

const KEJERNIHAN_PREFIX = 'Kejernihan: ';
const KAPASITAS_PREFIX = 'Kapasitas: ';

export function kejernihanToStatus(value: KejernihanOption): InstallationStatus {
  if (value === 'Keruh') return 'Rusak';
  if (value === 'Sedikit Keruh') return 'Waspada';
  return 'Normal';
}

export function kapasitasToStatus(value: KapasitasOption): InstallationStatus {
  return value === 'Kurang' ? 'Waspada' : 'Normal';
}

/**
 * Encodes Kejernihan & Kapasitas into the existing `instalasi` list so saved
 * documents stay 100% compatible with strict Firestore security rules without
 * requiring schema or rule redeployment.
 */
export function buildQualityInstalasi(
  kejernihan: KejernihanOption,
  kapasitas: KapasitasOption,
  unitItems: InstallationItem[],
  maxItems = 20
): InstallationItem[] {
  const cleanUnits = unitItems.filter(
    (item) =>
      !item.nama.startsWith(KEJERNIHAN_PREFIX) && !item.nama.startsWith(KAPASITAS_PREFIX)
  );
  const head: InstallationItem[] = [
    { nama: `${KEJERNIHAN_PREFIX}${kejernihan}`, status: kejernihanToStatus(kejernihan) },
    { nama: `${KAPASITAS_PREFIX}${kapasitas}`, status: kapasitasToStatus(kapasitas) },
  ];
  return [...head, ...cleanUnits].slice(0, maxItems);
}

export interface ParsedReportQuality {
  kejernihan: KejernihanOption | null;
  kapasitas: KapasitasOption | null;
  unitItems: InstallationItem[];
  hasQualityFields: boolean;
  hasLegacyMetrics: boolean;
}

export function parseReportQuality(report: DailyReport): ParsedReportQuality {
  const list = Array.isArray(report.instalasi) ? report.instalasi : [];
  let kejernihan: KejernihanOption | null = null;
  let kapasitas: KapasitasOption | null = null;
  const unitItems: InstallationItem[] = [];

  for (const item of list) {
    if (item.nama.startsWith(KEJERNIHAN_PREFIX)) {
      const val = item.nama.slice(KEJERNIHAN_PREFIX.length).trim();
      if (val === 'Jernih' || val === 'Sedikit Keruh' || val === 'Keruh') {
        kejernihan = val;
      }
    } else if (item.nama.startsWith(KAPASITAS_PREFIX)) {
      const val = item.nama.slice(KAPASITAS_PREFIX.length).trim();
      if (val === 'Cukup' || val === 'Kurang') {
        kapasitas = val;
      }
    } else {
      unitItems.push(item);
    }
  }

  const hasLegacyMetrics =
    (Number(report.produksi) || 0) > 0 ||
    (Number(report.meterAkhir) || 0) > 0 ||
    (Number(report.ph) || 0) > 0 ||
    (Number(report.ntu) || 0) > 0 ||
    (Number(report.klor) || 0) > 0;

  return {
    kejernihan,
    kapasitas,
    unitItems,
    hasQualityFields: kejernihan !== null || kapasitas !== null,
    hasLegacyMetrics,
  };
}

export function getKejernihanBadgeClass(value: KejernihanOption | null): string {
  if (value === 'Keruh') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (value === 'Sedikit Keruh') return 'bg-amber-50 text-amber-700 border-amber-200';
  if (value === 'Jernih') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  return 'bg-slate-50 text-slate-600 border-slate-200';
}

export function getKapasitasBadgeClass(value: KapasitasOption | null): string {
  if (value === 'Kurang') return 'bg-amber-50 text-amber-700 border-amber-200';
  if (value === 'Cukup') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  return 'bg-slate-50 text-slate-600 border-slate-200';
}
