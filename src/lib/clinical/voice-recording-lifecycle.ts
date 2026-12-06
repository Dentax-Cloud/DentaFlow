import { db } from "@/lib/db";
import { getUTApi } from "@/lib/uploadthing-server";

/**
 * Retention cleanup for voice-to-SOAP-note capture (§5.4). Deletes the raw
 * audio file for every ClinicalVoiceRecording past its ~48h review window,
 * leaving the transcript (text only) in place — the transcript is the
 * reviewed input a clinician already turned into (or is still turning into)
 * a signed note, same as any other rawNotes/dictation text; the audio
 * itself is the only thing with a retention policy.
 *
 * Idempotent and safe to run on every tick: rows with `audioDeletedAt`
 * already set, or with no `audioUrl` to begin with, are excluded by the
 * query itself.
 */
export async function deleteExpiredVoiceRecordingAudio(): Promise<{
  checked: number;
  deleted: number;
  failed: number;
}> {
  const expired = await db.clinicalVoiceRecording.findMany({
    where: {
      expiresAt: { lte: new Date() },
      audioDeletedAt: null,
      audioUrl: { not: null },
    },
    select: { id: true, audioUrl: true },
  });

  if (expired.length === 0) {
    return { checked: 0, deleted: 0, failed: 0 };
  }

  const utapi = await getUTApi();
  let deleted = 0;
  let failed = 0;

  for (const recording of expired) {
    try {
      const fileKey = extractFileKey(recording.audioUrl!);
      if (fileKey) {
        await utapi.deleteFiles(fileKey);
      }
      await db.clinicalVoiceRecording.update({
        where: { id: recording.id },
        data: { audioUrl: null, audioDeletedAt: new Date() },
      });
      deleted += 1;
    } catch (err) {
      failed += 1;
      console.error("[voice-recording-lifecycle] failed to delete expired audio", {
        recordingId: recording.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { checked: expired.length, deleted, failed };
}

function extractFileKey(url: string): string | null {
  try {
    const { pathname } = new URL(url);
    const segments = pathname.split("/").filter(Boolean);
    return segments.length > 0 ? segments[segments.length - 1] : null;
  } catch {
    return null;
  }
}
