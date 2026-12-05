-- Manual rollback for 20261205000001_finalize_patient_id_not_null_unique.
-- NOT picked up by `prisma migrate deploy` (only files literally named
-- migration.sql are) -- run by hand via psql only if this needs reverting
-- after the fact. This does not un-backfill any patientId values; it only
-- relaxes the constraints this migration added.
ALTER TABLE "Patient" DROP CONSTRAINT IF EXISTS "Patient_tenantId_patientId_key";
ALTER TABLE "Patient" ALTER COLUMN "patientId" DROP NOT NULL;
