import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'operator' | 'admin';
export type UserStatus = 'active' | 'inactive';
export type InstallationStatus = 'Normal' | 'Waspada' | 'Rusak';
export type WorkOrderStatus = 'Menunggu' | 'Selesai' | 'Tervalidasi';
export type ClaimStatus = 'Menunggu ACC' | 'Disetujui' | 'Ditolak';
export type StockMutationType = 'Masuk' | 'Keluar';
export type StockMutationSource =
  | 'Restock Admin'
  | 'Koreksi Admin'
  | 'Ambil Langsung OPT'
  | 'Tugas WO';
export type MediaCategory = 'selfie' | 'report' | 'task';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'pamdestirtamakmur@gmail.com';
export const DEFAULT_ADMIN_CODE = '1234';

// Precomputed SHA-256 of uppercase "1234" is computed at runtime when needed
export const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH_REGEX = /^\d{4}-\d{2}$/;
export const ACCESS_CODE_REGEX = /^[a-zA-Z0-9]{4,20}$/;

export const LIMITS = {
  DISPLAY_NAME_MAX: 100,
  JABATAN_MIN: 2,
  JABATAN_MAX: 80,
  PHONE_MAX: 30,
  CODE_MIN: 4,
  CODE_MAX: 20,
  PHOTO_URL_MAX: 500,
  UTILITY_NAME_MIN: 2,
  UTILITY_NAME_MAX: 100,
  INSTALASI_MIN: 1,
  INSTALASI_MAX: 20,
  INSTALASI_NAME_MAX: 80,
  TIER_MIN: 1,
  TIER_MAX: 10,
  TIER_LABEL_MAX: 60,
  TIER_DESC_MAX: 160,
  SHIFT_MIN: 1,
  SHIFT_MAX: 10,
  SHIFT_LABEL_MAX: 40,
  WO_CODE_MAX: 40,
  CUSTOMER_MIN: 2,
  CUSTOMER_MAX: 120,
  ADDRESS_MIN: 3,
  ADDRESS_MAX: 240,
  NOTE_MAX: 600,
  SHORT_NOTE_MAX: 300,
  CLAIM_NOTE_MAX: 400,
  MATERIAL_MAX: 500,
  USED_ITEMS_MAX: 20,
  CLAIM_TASKS_MAX: 50,
  TIME_MAX: 12,
  ISO_MAX: 40,
  MEDIA_DATA_URL_MAX: 160000,
  SKU_MAX: 40,
  ITEM_NAME_MAX: 120,
  ITEM_CAT_MAX: 60,
  UNIT_MAX: 20,
  MAX_NUMBER: 100000000,
} as const;

export interface WorkloadTier {
  label: string;
  tarif: number;
  deskripsi: string;
}

export interface ShiftDefinition {
  label: string;
  start: string;
  end: string;
}

export const DEFAULT_WORKLOAD_TIERS: WorkloadTier[] = [
  { label: 'Ringan', tarif: 25000, deskripsi: 'Perbaikan ringan, penyegelan atau cek meter' },
  { label: 'Sedang', tarif: 50000, deskripsi: 'Pemasangan SR standar atau bocor pipa cabang' },
  { label: 'Berat', tarif: 85000, deskripsi: 'Galian dalam, pipa utama, atau perbaikan pompa' },
];

export const DEFAULT_SHIFTS: ShiftDefinition[] = [
  { label: 'Pagi', start: '07:00', end: '15:00' },
  { label: 'Sore', start: '15:00', end: '23:00' },
  { label: 'Malam', start: '23:00', end: '07:00' },
];

export const DEFAULT_INSTALASI_UNITS: string[] = [
  'Pompa Intake',
  'Pompa Distribusi',
  'Panel & Kelistrikan',
  'Bak Pengolah',
  'Bak Penampung (Reservoir)',
  'Mesin Dosing Obat',
];

export const DEFAULT_WO_TYPES: string[] = [
  'Pemasangan Baru',
  'Perbaikan',
  'Penyegelan WM',
  'Pencopotan WM',
  'Pengecekan Jaringan',
  'Perawatan Instalasi',
];

export const DEFAULT_SETTINGS: Omit<AppSettings, 'updatedAt' | 'updatedBy'> = {
  utilityName: 'PAMDES Tirta Makmur',
  workloadTiers: DEFAULT_WORKLOAD_TIERS,
  shifts: DEFAULT_SHIFTS,
  instalasiUnits: DEFAULT_INSTALASI_UNITS,
  adminCodeHash: '',
};

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  status: UserStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Employee {
  id: string;
  name: string;
  jabatan: string;
  status: UserStatus;
  codeHash: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface EmployeeCredentials {
  accessCode: string;
  phone: string;
}

export interface AccessCodeLookup {
  kind: 'operator' | 'admin';
  employeeId: string;
  employeeName: string;
  jabatan: string;
  active: boolean;
}

export interface AppSettings {
  utilityName: string;
  workloadTiers: WorkloadTier[];
  shifts: ShiftDefinition[];
  instalasiUnits: string[];
  adminCodeHash: string;
  updatedBy: string;
  updatedAt?: Timestamp;
}

export interface TeamSchedule {
  id: string;
  tanggal: string;
  employeeId: string;
  employeeName: string;
  shiftLabel: string;
  note: string;
  scope: 'team';
  updatedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  stock: number;
  minStock: number;
  scope: 'team';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StockMutation {
  id: string;
  itemId: string;
  itemName: string;
  unit: string;
  type: StockMutationType;
  qty: number;
  stockAfter: number;
  source: StockMutationSource;
  refCode: string;
  actorUid: string;
  actorName: string;
  note: string;
  tanggal: string;
  createdAt?: Timestamp;
}

export interface UsedStockItem {
  itemId: string;
  itemName: string;
  qty: number;
  unit: string;
}

export interface InstallationItem {
  nama: string;
  status: InstallationStatus;
}

export interface DailyReport {
  id: string;
  reportCode: string;
  tanggal: string;
  shift: string;
  ownerId: string;
  employeeId: string;
  petugasName: string;
  meterAwal: number;
  meterAkhir: number;
  produksi: number;
  ph: number;
  ntu: number;
  klor: number;
  instalasi: InstallationItem[];
  hasAlert: boolean;
  catatan: string;
  photoId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WorkOrder {
  id: string;
  woCode: string;
  scope: 'team';
  tanggal: string;
  jenis: string;
  pelanggan: string;
  alamat: string;
  catatan: string;
  status: WorkOrderStatus;
  beban: string;
  insentif: number;
  createdBy: string;
  createdByRole: 'admin' | 'operator';
  operatorId: string;
  employeeId: string;
  operatorName: string;
  material: string;
  usedItems: UsedStockItem[];
  catatanSelesai: string;
  photoId: string;
  completedAt: string;
  validatedBy: string;
  validatedAt: string;
  claimId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AttendanceRecord {
  id: string;
  ownerId: string;
  employeeId: string;
  petugasName: string;
  tanggal: string;
  shift: string;
  jamMasuk: string;
  jamPulang: string;
  selfieInId: string;
  selfieOutId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface IncentiveClaim {
  id: string;
  claimCode: string;
  monthKey: string;
  ownerId: string;
  employeeId: string;
  petugasName: string;
  taskCount: number;
  totalAmount: number;
  taskIds: string[];
  status: ClaimStatus;
  note: string;
  adminNote: string;
  reviewedBy: string;
  reviewedAt: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AccessSession {
  mode: 'admin' | 'operator';
  employeeId: string;
  name: string;
  jabatan: string;
}

export type OperatorTab = 'home' | 'harian' | 'tugas' | 'stok' | 'absen' | 'insentif';
export type AdminTab = 'dash' | 'tim' | 'absensi' | 'tugas' | 'stok' | 'setting';
