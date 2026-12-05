-- F-10: finalize Patient.patientId as a true, required, per-tenant unique
-- business identifier. This was the explicitly-deferred half of F-10 --
-- do NOT run this (do not `prisma migrate deploy` past this point) until
-- the /admin/id-migration page has been checked for EVERY real tenant and
-- shows patientsPending = 0. Deploying the earlier backfill fix is not the
-- same thing as having actually run it for each tenant.
--
-- This migration is self-checking: it refuses to apply (the whole
-- transaction aborts, nothing is changed) if any row would violate the new
-- constraints, so a premature run fails loudly with a clear message
-- instead of silently rejecting future inserts or corrupting data.
DO $$
DECLARE
  null_count integer;
  dup_count integer;
BEGIN
  SELECT count(*) INTO null_count FROM "Patient" WHERE "patientId" IS NULL;
  IF null_count > 0 THEN
    RAISE EXCEPTION
      'F-10 migration aborted: % Patient row(s) still have a NULL patientId. Check /admin/id-migration for every real tenant (patientsPending must read 0 everywhere) and re-run the backfill before retrying this migration.',
      null_count;
  END IF;

  SELECT count(*) INTO dup_count FROM (
    SELECT "tenantId", "patientId"
    FROM "Patient"
    GROUP BY "tenantId", "patientId"
    HAVING count(*) > 1
  ) dupes;
  IF dup_count > 0 THEN
    RAISE EXCEPTION
      'F-10 migration aborted: % (tenantId, patientId) pair(s) are duplicated. These must be resolved by hand -- re-running the backfill will not fix an existing collision -- before this unique constraint can be added.',
      dup_count;
  END IF;
END $$;

-- AlterTable
ALTER TABLE "Patient" ALTER COLUMN "patientId" SET NOT NULL;

-- AddConstraint
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_tenantId_patientId_key" UNIQUE ("tenantId", "patientId");
