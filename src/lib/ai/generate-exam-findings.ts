import { generateObject } from "ai";
import { z } from "zod";
import { DEFAULT_MODEL, resolveOpenAIModel, SYSTEM_SAFETY } from "./client";

/**
 * Structured chief-complaint/exam draft, matching the encounter-spine's
 * exam-stage fields: extraoral/intraoral/radiographic findings, provisional
 * diagnosis, differential diagnosis, and recommended investigations.
 *
 * This is a DRAFT only — nothing here is ever persisted or treated as a
 * finalized record by itself. The clinician reviews and edits every field
 * in the exam form, and completing the exam with an AI-drafted note requires
 * an explicit "I have reviewed this AI-assisted content" confirmation
 * (enforced server-side by assertAiReviewConfirmedIfNeeded in
 * src/lib/encounter/exam.ts) before it can be marked complete — the same
 * safety pattern already used for AI-assisted Clinical Notes (F-07).
 */
const examFindingsSchema = z.object({
  chiefComplaint: z.string(),
  extraoralFindings: z.array(z.string()),
  intraoralFindings: z.array(z.string()),
  radiographicFindings: z.array(z.string()),
  provisionalDiagnosis: z.string(),
  differentialDiagnosis: z.array(z.string()),
  recommendedInvestigations: z.array(z.string()),
});

export type ExamFindingsDraft = z.infer<typeof examFindingsSchema>;

export async function generateExamFindings(input: {
  rawNotes: string;
  toothNumbers?: string[];
}): Promise<ExamFindingsDraft> {
  const model = await resolveOpenAIModel(DEFAULT_MODEL);
  if (!model) throw new Error("AI not configured");

  const toothContext =
    input.toothNumbers && input.toothNumbers.length > 0
      ? `The exam concerns tooth number(s): ${input.toothNumbers.join(", ")}.`
      : "";

  const { object } = await generateObject({
    model,
    schema: examFindingsSchema,
    system:
      `${SYSTEM_SAFETY} Convert a dentist's rough, informally-dictated exam notes into a ` +
      "structured chief-complaint/exam record, in the standard dental exam-note format: " +
      "Extraoral Examination, Intraoral Examination, Radiographic Findings (each a list of " +
      "short, specific clinical observations), a single-sentence Provisional Diagnosis, a " +
      "Differential Diagnosis (a short ranked list of plausible alternative diagnoses), and " +
      "Recommended Investigations (a list of specific tests/views to order). Only include a " +
      "finding the raw notes actually support — never invent clinical detail that wasn't " +
      "dictated. Leave a section's list empty if the raw notes say nothing about it.",
    prompt: `${toothContext}\n\nRaw exam notes:\n\n${input.rawNotes}`,
  });
  return object;
}
