/**
 * Security rules verification checklist & test scenarios (Phase 0 TDD).
 * Run with @firebase/rules-unit-testing against the Firebase Local Emulator Suite
 * when testing rules locally.
 */
export interface RuleTestCase {
  id: number;
  name: string;
  actor: 'unauth' | 'spoofed_admin' | 'operator_a' | 'operator_b' | 'admin';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: RuleTestCase[] = [
  {
    id: 1,
    name: 'Self-admin escalation on user registration',
    actor: 'operator_a',
    operation: 'create',
    path: 'users/operator_a',
    payload: {
      uid: 'operator_a',
      displayName: 'Andi',
      photoURL: '',
      role: 'admin',
      status: 'active',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Shadow field injection on user profile',
    actor: 'operator_a',
    operation: 'create',
    path: 'users/operator_a',
    payload: {
      uid: 'operator_a',
      displayName: 'Andi',
      photoURL: '',
      role: 'operator',
      status: 'active',
      isSuperUser: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified spoofed admin email accessing settings',
    actor: 'spoofed_admin',
    operation: 'update',
    path: 'settings/config',
    payload: { tarifRingan: 1 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-user PII email read',
    actor: 'operator_a',
    operation: 'get',
    path: 'users/operator_b/private/info',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Operator creating a work order',
    actor: 'operator_a',
    operation: 'create',
    path: 'tasks/WO-999',
    payload: { status: 'Menunggu', scope: 'team' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Operator tampering with incentive during completion',
    actor: 'operator_a',
    operation: 'update',
    path: 'tasks/WO-101',
    payload: { status: 'Selesai', operatorId: 'operator_a', insentif: 9999999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Operator modifying a validated (terminal) work order',
    actor: 'operator_a',
    operation: 'update',
    path: 'tasks/WO-validated',
    payload: { status: 'Selesai', material: 'Tampered' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Operator spoofing report ownerId',
    actor: 'operator_a',
    operation: 'create',
    path: 'reports/LAP-001',
    payload: { ownerId: 'operator_b', tanggal: '2026-12-19', shift: 'Pagi' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client timestamp forgery on report creation',
    actor: 'operator_a',
    operation: 'create',
    path: 'reports/LAP-002',
    payload: { ownerId: 'operator_a', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Invalid document ID poisoning',
    actor: 'operator_a',
    operation: 'create',
    path: 'reports/invalid id with spaces!@#',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Oversized array payload in settings',
    actor: 'admin',
    operation: 'update',
    path: 'settings/config',
    payload: { instalasiUnits: Array.from({ length: 25 }, (_, i) => `Unit ${i}`) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unscoped blanket list query on reports by operator',
    actor: 'operator_a',
    operation: 'list',
    path: 'reports',
    expected: 'PERMISSION_DENIED',
  },
];
