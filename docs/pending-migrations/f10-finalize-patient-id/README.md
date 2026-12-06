# F-10: finalize Patient.patientId (NOT NULL + per-tenant unique)

**STATUS: DONE.** Wired live 2026-12-06. `migration.sql` has been moved to
`prisma/migrations/20261205000001_finalize_patient_id_not_null_unique/` (the
name this file always expected it to use, referenced by `rollback.sql`) and
will apply on the next `prisma migrate deploy`. `schema.prisma` and the two
call sites named below have already been updated in the same commit. This
file and `PRECHECK.md` are kept for historical record; `rollback.sql` is
kept in case it's ever needed (see its own header).

## Precheck results (2026-12-06)

Ran both `PRECHECK.md` queries directly against production via psql:
- Per-tenant `patients_pending` count: **0 across all 49 tenants** (every
  status: ACTIVE, SUSPENDED, CLOSED).
- Duplicate `(tenantId, patientId)` check: **0 rows** (no collisions).

Both clean, so the migration was wired live per the plan below.

## What's here

- `migration.sql` — **moved** to `prisma/migrations/20261205000001_finalize_patient_id_not_null_unique/migration.sql`,
  where `prisma migrate deploy` will actually find and apply it.
- `rollback.sql` — manual revert, for use via psql only if ever needed.
- `PRECHECK.md` — what was checked before this went live (see above).

## What changed, in the commit that finalized this

1. Moved `migration.sql` into `prisma/migrations/20261205000001_finalize_patient_id_not_null_unique/`.
2. Updated `prisma/schema.prisma`: `patientId String?` → `patientId String`,
   plus `@@unique([tenantId, patientId])`.
3. Fixed the two call sites that used to filter on `patientId: null` /
   `patientId: { not: null }` (no longer expressible once the column is
   required):
   - `src/lib/ids/generate-ids.ts`'s `assignCodestoExistingTenant` — its
     patient-backfill loop is now structurally dead (every Patient row is
     guaranteed to already have a patientId), so it's a no-op returning
     `patientsUpdated: 0`. tenantCode/branchCode assignment is unaffected.
   - `src/app/(dashboard)/features/admin/id-migration-actions.ts`'s
     `getIdMigrationStatus` — always reports `patientsPending: 0` /
     `patientsWithId: patientsTotal` now, correctly, since that's
     permanently true post-migration. The `/admin/id-migration` page
     keeps working unchanged (it just always shows 0 pending from here on).
4. Added `src/tests/id-migration-patient-id-required.test.ts` covering both.
