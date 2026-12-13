-- Nurse-dashboard redesign, Priority 2 — free-text staff-to-staff handover
-- notes (e.g. "Dr Ahmed: patient anxious, administer topical first").
-- Additive only: new table, no existing columns touched.
--
-- IMPORTANT (process note #29, from the 2026-12-13 sterilization-log
-- incident): StaffMember is @@map("User") in schema.prisma — the two staff
-- FKs below reference "User", the real mapped table name, NOT "StaffMember"
-- (the Prisma model name). Tenant, Patient, and Appointment have no @@map
-- override (confirmed: grep "@@map(" schema.prisma returns exactly two
-- matches in the whole schema — StaffMember -> "User" and one unrelated
-- model -> "verification_tokens" — so their default table names are correct
-- as written below).
CREATE TABLE IF NOT EXISTS "HandoverNote" (
  "id"                    TEXT NOT NULL,
  "tenantId"              TEXT NOT NULL,
  "authorStaffId"         TEXT,
  "body"                  TEXT NOT NULL,
  "patientId"             TEXT,
  "appointmentId"         TEXT,
  "createdAt"             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "acknowledgedAt"        TIMESTAMP(3),
  "acknowledgedByStaffId" TEXT,
  CONSTRAINT "HandoverNote_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "HandoverNote_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE,
  CONSTRAINT "HandoverNote_authorStaffId_fkey"
    FOREIGN KEY ("authorStaffId") REFERENCES "User"("id") ON DELETE SET NULL,
  CONSTRAINT "HandoverNote_acknowledgedByStaffId_fkey"
    FOREIGN KEY ("acknowledgedByStaffId") REFERENCES "User"("id") ON DELETE SET NULL,
  CONSTRAINT "HandoverNote_patientId_fkey"
    FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL,
  CONSTRAINT "HandoverNote_appointmentId_fkey"
    FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "HandoverNote_tenantId_idx" ON "HandoverNote"("tenantId");
CREATE INDEX IF NOT EXISTS "HandoverNote_tenantId_createdAt_idx" ON "HandoverNote"("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "HandoverNote_tenantId_acknowledgedAt_idx" ON "HandoverNote"("tenantId", "acknowledgedAt");
