-- Item #63 rebuild: structured sterilization-cycle log, replacing the old
-- loggedAt-only clearance mechanism on EncounterProcedureLine.
-- Additive only: EncounterProcedureLine.sterilizationLoggedAt is left in place
-- (kept as a denormalized display timestamp — "sterilized HH:MM" in the UI —
-- no longer load-bearing for gate evaluation, which now reads the latest
-- SterilizationLog row per procedure line). Append-only table: no UPDATE or
-- DELETE path is wired anywhere; a failed cycle gets a new corrective row.
CREATE TABLE IF NOT EXISTS "SterilizationLog" (
  "id"                         TEXT NOT NULL,
  "tenantId"                   TEXT NOT NULL,
  "procedureLineId"            TEXT NOT NULL,
  "sterilizerId"               TEXT,
  "cycleNumber"                TEXT,
  "instrumentSetDescription"   TEXT,
  "mechanicalResult"           TEXT NOT NULL DEFAULT 'not_recorded',
  "chemicalIndicatorResult"    TEXT NOT NULL DEFAULT 'not_used',
  "biologicalIndicatorResult"  TEXT NOT NULL DEFAULT 'not_run',
  "implantInvolved"            BOOLEAN NOT NULL DEFAULT false,
  "passed"                     BOOLEAN NOT NULL,
  "failureNote"                TEXT,
  "correctiveAction"           TEXT,
  "loggedByStaffId"            TEXT,
  "loggedAt"                   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt"                  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SterilizationLog_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SterilizationLog_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE,
  CONSTRAINT "SterilizationLog_procedureLineId_fkey"
    FOREIGN KEY ("procedureLineId") REFERENCES "EncounterProcedureLine"("id") ON DELETE CASCADE,
  CONSTRAINT "SterilizationLog_loggedByStaffId_fkey"
    FOREIGN KEY ("loggedByStaffId") REFERENCES "StaffMember"("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "SterilizationLog_tenantId_idx"
  ON "SterilizationLog"("tenantId");

CREATE INDEX IF NOT EXISTS "SterilizationLog_tenantId_procedureLineId_idx"
  ON "SterilizationLog"("tenantId", "procedureLineId");

CREATE INDEX IF NOT EXISTS "SterilizationLog_tenantId_passed_idx"
  ON "SterilizationLog"("tenantId", "passed");
