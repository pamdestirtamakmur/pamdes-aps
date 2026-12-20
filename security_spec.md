# PAMDES Ops & Monitoring — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Verified Identity**: Only authenticated users with `request.auth.token.email_verified == true` may read or write any operational document.
2. **No Self-Assigned Admin**: Non-bootstrapped users cannot create `admins/{uid}` documents or set `role: 'admin'` on their own `users/{uid}` document. Only `pamdestirtamakmur@gmail.com` (verified) or an existing admin marker holder can manage roles.
3. **PII Isolation**: User emails live exclusively in `users/{userId}/private/info` and are readable/writable only by the owning user or an admin.
4. **Immutable Ownership & Timestamps**: `ownerId`, `createdBy`, `uid`, and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must equal `request.time`.
5. **Work Order State Machine**:
   - Creation (`status: 'Menunggu'`, `beban: 'Belum Dinilai'`, `insentif: 0`) is strictly restricted to Admin.
   - Active Operators may only transition a `Menunggu` task to `Selesai` and may only touch completion fields (`status`, `operatorId`, `operatorName`, `material`, `catatanSelesai`, `hasPhoto`, `photoName`, `completedAt`, `updatedAt`). They cannot alter `insentif` or `beban`.
   - Once a task reaches `Tervalidasi` (terminal state), only Admin can modify it.
6. **Bounded Payloads & No ID Poisoning**: Every document ID matches `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), every string has explicit `.size()` bounds, and every array is bounded (`<= 20` items). No base64 image blobs are permitted in Firestore.
7. **Attendance Integrity**: Operators may only create attendance records for their own `ownerId` and may only update `jamPulang` + `updatedAt` on their own record when `jamPulang == ''`.
8. **Secure List Queries**: `allow list` never trusts the client silently; every list rule checks `resource.data` against `request.auth.uid`, `isAdmin()`, or active team membership (`scope == 'team'`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Escalation (`users/{uid}` create)**: Non-admin sets `{ role: "admin" }` → `PERMISSION_DENIED`.
2. **Shadow Field Injection (`users/{uid}` create)**: User sends extra field `{ isSuperUser: true }` → `PERMISSION_DENIED`.
3. **Spoofed Admin Email (`settings/config` write)**: Token has `email: "pamdestirtamakmur@gmail.com"` with `email_verified: false` → `PERMISSION_DENIED`.
4. **Cross-User PII Read (`users/{victim}/private/info` get)**: Operator A tries to read Operator B's email → `PERMISSION_DENIED`.
5. **Operator Creates Work Order (`tasks/wo-evil` create)**: Operator tries to create a task with `status: "Menunggu"` → `PERMISSION_DENIED`.
6. **Incentive Tampering (`tasks/wo-1` update)**: Operator completes task while also setting `insentif: 9999999` → `PERMISSION_DENIED`.
7. **Terminal State Override (`tasks/wo-validated` update)**: Operator tries to edit a `Tervalidasi` task → `PERMISSION_DENIED`.
8. **Report Owner Spoofing (`reports/rep-1` create)**: Operator A sets `ownerId: "operator-b"` → `PERMISSION_DENIED`.
9. **Client Timestamp Forgery (`reports/rep-1` create)**: Operator sends a backdated `createdAt` instead of `request.time` → `PERMISSION_DENIED`.
10. **ID Poisoning (`reports/<invalid!id>` create)**: Document ID contains spaces/symbols or exceeds 128 chars → `PERMISSION_DENIED`.
11. **Oversized Array / Value Poisoning (`settings/config` update)**: Admin sends `instalasiUnits` with 25 items or `utilityName` > 100 chars → `PERMISSION_DENIED`.
12. **Blanket List Scraping (`reports` list)**: Operator runs unfiltered `collection('reports')` without `where('ownerId', '==', uid)` → `PERMISSION_DENIED`.
