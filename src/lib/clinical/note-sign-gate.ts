/**
 * Pure, dependency-free validation for the clinical-note sign gate (F-07).
 * Extracted out of signClinicalNote so the exact safety-critical rules —
 * never sign an already-signed note, never skip the allergy acknowledgment,
 * never let AI-generated/AI-enhanced content become a signed record without
 * an explicit clinician review confirmation — are independently unit-tested
 * without a database.
 *
 * Returns an error message to show/throw, or null when signing may proceed.
 */
export function validateNoteSignRequest(input: {
  alreadySigned: boolean;
  aiTouched: boolean;
  allergyAcknowledged: boolean;
  aiReviewConfirmed?: boolean;
}): string | null {
  if (input.alreadySigned) {
    return "This note is already signed.";
  }

  if (!input.allergyAcknowledged) {
    return "Please acknowledge the patient's allergy/medication information before signing.";
  }

  if (input.aiTouched && !input.aiReviewConfirmed) {
    return "Please confirm you have reviewed this AI-assisted content before signing.";
  }

  return null;
}
