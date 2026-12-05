-- AlterTable
-- Adds Patient.marketingOptOut (F-12). Additive, NOT NULL with a default,
-- so existing rows need no backfill and this is safe to run with the app
-- online. Default false preserves current behavior (every patient with an
-- email is currently a CRM target) -- this field only excludes a patient
-- once a staff member or the patient explicitly opts them out.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'Patient' AND column_name = 'marketingOptOut'
  ) THEN
    ALTER TABLE "Patient" ADD COLUMN "marketingOptOut" BOOLEAN NOT NULL DEFAULT false;
  END IF;
END $$;
