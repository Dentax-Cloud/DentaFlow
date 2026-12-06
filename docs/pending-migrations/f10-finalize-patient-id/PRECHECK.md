# Before deploying this migration

**STATUS: DONE -- checked 2026-12-06, see README.md for the results and what changed.**

This migration (`migration.sql`) makes `Patient.patientId` required and adds
`@@unique([tenantId, patientId])`. It will **refuse to apply** if any row
would violate that (see the `DO $$ ... RAISE EXCEPTION` guard at the top of
`migration.sql`), so it cannot silently corrupt data -- but a failed
`prisma migrate deploy` mid-deploy is still disruptive, so check first.

## 1. Confirm the backfill is actually done, for every real tenant

Open `/admin/id-migration` (superadmin) and check **every real tenant**
shows `patientsPending: 0`. If any tenant still shows a nonzero count,
run its migration from that page first, then re-check.

## 2. Optional: run the same checks yourself via psql first

```sql
-- Should return 0 rows / a 0 count for every tenant before deploying:
SELECT "tenantId", count(*) AS null_patient_id_count
FROM "Patient"
WHERE "patientId" IS NULL
GROUP BY "tenantId";

SELECT "tenantId", "patientId", count(*)
FROM "Patient"
GROUP BY "tenantId", "patientId"
HAVING count(*) > 1;
```

If either query returns any rows, do **not** deploy this migration yet --
resolve those rows first (the first query means the backfill still needs
to run for that tenant; the second would mean a genuine ID collision that
needs investigating by hand, which is not expected given how `patientId`
is generated per-branch).

## 3. Then, and only then, deploy normally

```bash
git pull origin main
docker compose -f docker-compose.prod.yml exec web pnpm prisma migrate deploy
```

## If something goes wrong

`rollback.sql` in this same folder reverts just this migration's schema
change (NOT NULL + unique constraint) by hand via psql. It does not touch
any data.
