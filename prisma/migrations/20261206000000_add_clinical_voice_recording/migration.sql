-- Solo clinic redesign §5.4: voice-to-SOAP-note capture.
-- Clinician-initiated recording, transcribed via Whisper, feeding the
-- existing generateClinicalNotes SOAP pipeline. Raw audio is deleted ~48h
-- after creation by a worker job (src/lib/clinical/voice-recording-lifecycle.ts);
-- only the transcript text is retained past that point.
CREATE TABLE IF NOT EXISTS "ClinicalVoiceRecording" (
  "id"                    TEXT NOT NULL,
  "tenantId"              TEXT NOT NULL,
  "patientId"             TEXT NOT NULL,
  "appointmentId"         TEXT,
  "recordedByStaffId"     TEXT NOT NULL,
  "status"                TEXT NOT NULL DEFAULT 'recorded',
  "audioUrl"              TEXT,
  "audioDeletedAt"        TIMESTAMP(3),
  "transcript"            TEXT,
  "consentAcknowledgedAt" TIMESTAMP(3) NOT NULL,
  "createdAt"             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt"             TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ClinicalVoiceRecording_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClinicalVoiceRecording_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE,
  CONSTRAINT "ClinicalVoiceRecording_patientId_fkey"
    FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "ClinicalVoiceRecording_tenantId_patientId_idx"
  ON "ClinicalVoiceRecording"("tenantId", "patientId");
CREATE INDEX IF NOT EXISTS "ClinicalVoiceRecording_expiresAt_idx"
  ON "ClinicalVoiceRecording"("expiresAt");
