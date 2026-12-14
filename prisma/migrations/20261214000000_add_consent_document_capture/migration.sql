-- Encounter-spine Gate #2 (clinical consent): previously ConsentRecord had
-- no document reference, version, or signature field at all - "Grant
-- clinical consent" was a single undifferentiated button
-- (kensington-pilot-snag-tracker.md item #48; encounter-spine-ux-flow-review.md).
-- Additive only, all columns nullable - every pre-existing row (granted
-- before this capture existed, or any revoked/marketing-purpose row) simply
-- has these as NULL and behaves exactly as before.
ALTER TABLE "ConsentRecord" ADD COLUMN IF NOT EXISTS "documentVersion" INTEGER;
ALTER TABLE "ConsentRecord" ADD COLUMN IF NOT EXISTS "documentText" TEXT;
ALTER TABLE "ConsentRecord" ADD COLUMN IF NOT EXISTS "attestedName" TEXT;
