-- Encounter-spine structured exam findings (CHIEF_COMPLAINT_EXAM stage).
-- Additive only: ClinicalNote.objective keeps holding a flattened plain-text
-- summary (via formatExamFindingsSummary) for backward compatibility with
-- any existing reader of that column; examFindings holds the real structured
-- sections. DifferentialDiagnosisSuggestion is a self-building, usage-ranked
-- autocomplete list for the Differential Diagnosis field, scoped per tenant.
ALTER TABLE "ClinicalNote" ADD COLUMN IF NOT EXISTS "examFindings" JSONB;

CREATE TABLE IF NOT EXISTS "DifferentialDiagnosisSuggestion" (
  "id"         TEXT NOT NULL,
  "tenantId"   TEXT NOT NULL,
  "label"      TEXT NOT NULL,
  "usageCount" INTEGER NOT NULL DEFAULT 1,
  "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DifferentialDiagnosisSuggestion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DifferentialDiagnosisSuggestion_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "DifferentialDiagnosisSuggestion_tenantId_label_key"
  ON "DifferentialDiagnosisSuggestion"("tenantId", "label");

CREATE INDEX IF NOT EXISTS "DifferentialDiagnosisSuggestion_tenantId_usageCount_idx"
  ON "DifferentialDiagnosisSuggestion"("tenantId", "usageCount");
