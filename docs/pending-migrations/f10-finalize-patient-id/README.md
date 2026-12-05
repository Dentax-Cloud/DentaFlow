# F-10: finalize Patient.patientId (NOT NULL + per-tenant unique)

**This folder is intentionally OUTSIDE `prisma/migrations/`.** `prisma migrate
deploy` only looks inside `prisma/migrations/`, so nothing here can run on a
deploy by accident — this is a reviewable draft only, per your "prepare it
now for review" answer on F-10.

Read `PRECHECK.md` first.

## What's here

- `migration.sql` — the actual schema migration, self-checking (it refuses to
  apply if any row would violate the new constraints — see the comment at
  its top).
- `rollback.sql` — manual revert, for use via psql only if ever needed.
- `PRECHECK.md` — what to check on `/admin/id-migration` before this runs.

## To actually ship this (once you've confirmed patientsPending = 0 for every
real tenant)

Tell me, and in one commit I will:

1. Move `migration.sql` into a new `prisma/migrations/<timestamp>_.../`
   folder (this is what makes it live — `prisma migrate deploy` will apply
   it on the next deploy).
2. Update `prisma/schema.prisma`: `patientId String?` → `patientId String`,
   plus `@@unique([tenantId, patientId])`.
3. Fix the two call sites that currently filter on `patientId: null` /
   `patientId: { not: null }` (`src/lib/ids/generate-ids.ts`'s
   `assignCodestoExistingTenant`, and
   `src/app/(dashboard)/features/admin/id-migration-actions.ts`'s
   `getIdMigrationStatus`) — once the column is NOT NULL, Prisma's
   generated types no longer allow expressing that filter at all, so this
   build would otherwise fail the same way the two production builds
   failed earlier in this engagement (both were exactly this class of
   bug: a type that no longer matches reality).
4. Leave `rollback.sql` in place (outside `prisma/migrations/`, so it's
   never auto-applied) for reference.

I'm not doing steps 1-3 yet specifically because step 2 (the schema.prisma
edit) poisons the generated Prisma types for *every* build from that point
on, including before `migrate deploy` has actually run — so the
`/admin/id-migration` page's "pending" count would silently and permanently
read 0 the moment that code ships, whether or not the real migration had
actually been applied yet. That would destroy the one safety check this
whole plan depends on. Keeping schema.prisma untouched until you've
confirmed patientsPending = 0 everywhere is what keeps that check honest.
