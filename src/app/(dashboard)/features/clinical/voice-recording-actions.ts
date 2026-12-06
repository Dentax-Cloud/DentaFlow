"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { createAction } from "@/lib/actions/safe-action";
import { requirePermission } from "@/lib/rbac/guard";
import { requireFeature } from "@/lib/features/gate";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { tenantWhere } from "@/lib/tenant/scoped";
import { resolveRawOpenAIClient } from "@/lib/ai/client";

/**
 * Voice-to-SOAP-note capture (Solo clinic redesign §5.4).
 *
 * Policy decisions this implements (confirmed with the user before building):
 *  - Recording is always clinician-initiated (manual start/stop) -- there is
 *    no passive/always-on listening anywhere in this flow.
 *  - A per-recording consent acknowledgement is required every time, not a
 *    one-time setting -- `consentAcknowledged` must be true on every call to
 *    createVoiceRecording, enforced server-side (not just a UI checkbox the
 *    client could skip).
 *  - Raw audio is retained for a short review window (~48h) then deleted by
 *    a worker job (see voice-recording-lifecycle.ts) -- this module never
 *    deletes audio itself, it only ever creates rows and reads/writes the
 *    transcript.
 *
 * The transcript this produces is handed back to the existing
 * "Rough notes or dictation…" field in the clinical note editor, so it goes
 * through the exact same generateSoapNote → draft → review → sign pipeline
 * (F-07) as manually typed or live-dictated notes. Nothing here creates or
 * signs a clinical note by itself.
 */

const PENDING_STATUSES = ["recorded", "transcribing", "transcribed", "failed"] as const;

const AUDIO_RETENTION_MS = 48 * 60 * 60 * 1000; // ~48h review window

async function requirePatientInTenant(tenantId: string, patientId: string) {
  const patient = await db.patient.findFirst({
    where: tenantWhere(tenantId, { id: patientId, deletedAt: null }),
  });
  if (!patient) throw new Error("Patient not found");
  return patient;
}

const createVoiceRecordingSchema = z.object({
  patientId: z.string().min(1),
  appointmentId: z.string().min(1).optional(),
  audioUrl: z.string().url(),
  // Not a UI nicety -- without this being literally true, the row is
  // refused outright. The client only calls this after the clinician has
  // explicitly confirmed the per-visit consent notice.
  consentAcknowledged: z.literal(true),
});

export const createVoiceRecording = createAction({
  schema: createVoiceRecordingSchema,
  permission: () => requirePermission(PERMISSIONS.clinical_chart.write),
  handler: async (input, ctx) => {
    if (!ctx.staffMember) throw new Error("UNAUTHORIZED");
    await requirePatientInTenant(ctx.tenantId, input.patientId);

    if (input.appointmentId) {
      const appointment = await db.appointment.findFirst({
        where: tenantWhere(ctx.tenantId, {
          id: input.appointmentId,
          patientId: input.patientId,
        }),
        select: { id: true },
      });
      if (!appointment) throw new Error("Appointment not found");
    }

    const now = new Date();
    const recording = await db.clinicalVoiceRecording.create({
      data: {
        tenantId: ctx.tenantId,
        patientId: input.patientId,
        appointmentId: input.appointmentId ?? null,
        recordedByStaffId: ctx.staffMember.id,
        status: "recorded",
        audioUrl: input.audioUrl,
        consentAcknowledgedAt: now,
        expiresAt: new Date(now.getTime() + AUDIO_RETENTION_MS),
      },
      select: { id: true, expiresAt: true },
    });

    return { id: recording.id, expiresAt: recording.expiresAt.toISOString() };
  },
});

const transcribeVoiceRecordingSchema = z.object({
  recordingId: z.string().min(1),
});

export const transcribeVoiceRecording = createAction({
  schema: transcribeVoiceRecordingSchema,
  permission: async () => {
    await requireFeature("aiEnabled");
    return requirePermission(PERMISSIONS.ai.use);
  },
  handler: async (input, ctx) => {
    const recording = await db.clinicalVoiceRecording.findFirst({
      where: tenantWhere(ctx.tenantId, {
        id: input.recordingId,
        status: { in: [...PENDING_STATUSES] },
      }),
    });
    if (!recording) throw new Error("Recording not found");

    // Idempotent: a double-click (or a retry) shouldn't re-charge a second
    // Whisper call once a transcript already exists.
    if (recording.status === "transcribed" && recording.transcript) {
      return { transcript: recording.transcript };
    }
    if (!recording.audioUrl) {
      throw new Error("This recording's audio has already been deleted (past the 48h review window)");
    }

    const client = await resolveRawOpenAIClient();
    if (!client) throw new Error("AI not configured");

    await db.clinicalVoiceRecording.update({
      where: { id: recording.id },
      data: { status: "transcribing" },
    });

    try {
      const audioResponse = await fetch(recording.audioUrl);
      if (!audioResponse.ok) {
        throw new Error(`Could not fetch recorded audio (${audioResponse.status})`);
      }
      const audioBlob = await audioResponse.blob();
      const audioFile = new File([audioBlob], "recording.webm", {
        type: audioBlob.type || "audio/webm",
      });

      const result = await client.audio.transcriptions.create({
        file: audioFile,
        model: "whisper-1",
      });

      await db.clinicalVoiceRecording.update({
        where: { id: recording.id },
        data: { status: "transcribed", transcript: result.text },
      });

      return { transcript: result.text };
    } catch (err) {
      await db.clinicalVoiceRecording.update({
        where: { id: recording.id },
        data: { status: "failed" },
      });
      throw new Error(
        err instanceof Error
          ? `Transcription failed: ${err.message}`
          : "Transcription failed",
      );
    }
  },
});
