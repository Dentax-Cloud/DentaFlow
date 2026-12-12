import { GateAssertionError } from "@/lib/encounter/errors";
import { examToGatesBlocker } from "@/lib/encounter/stage-transition-blockers";

export type ExamGateEncounter = {
  examCompletedAt: Date | string | null;
  examinedByStaffId: string | null;
};

/**
 * Structured exam documentation. Replaces the single free-text "Findings"
 * box with sectioned clinical findings (extraoral/intraoral/radiographic),
 * plus Differential Diagnosis and Recommended Investigations alongside the
 * existing Provisional Diagnosis - matching standard dental exam-note
 * structure (see claude/encounter-exam-structured-findings-2026-12-12.md).
 *
 * Only chief complaint, at least one intraoral finding, and a provisional
 * diagnosis are required - not every exam has radiographs, and a simple
 * case may have no real differential to record. toothNumbers is optional:
 * not every chief complaint is tooth-specific (e.g. "generalized jaw pain").
 */
export type ExamDocumentationInput = {
  chiefComplaint: string;
  toothNumbers: string[];
  extraoralFindings: string[];
  intraoralFindings: string[];
  radiographicFindings: string[];
  provisionalDiagnosis: string;
  differentialDiagnosis: string[];
  recommendedInvestigations: string[];
};

export type SanitizedExamDocumentation = {
  chiefComplaint: string;
  toothNumbers: string[];
  extraoralFindings: string[];
  intraoralFindings: string[];
  radiographicFindings: string[];
  provisionalDiagnosis: string;
  differentialDiagnosis: string[];
  recommendedInvestigations: string[];
};

function cleanList(values: string[]): string[] {
  return values.map((v) => v.trim()).filter((v) => v.length > 0);
}

/** Required-field check. String fields use their trimmed length; list fields require at least one entry. */
const REQUIRED_FIELDS = [
  { key: "chiefComplaint", label: "Chief complaint", kind: "string" },
  { key: "intraoralFindings", label: "Intraoral findings", kind: "list" },
  { key: "provisionalDiagnosis", label: "Provisional diagnosis", kind: "string" },
] as const;

/** Examination must be documented before entering the existing gate workflow. */
export function assertExamCompleteForGatesTransition(encounter: ExamGateEncounter): void {
  const blocker = examToGatesBlocker(encounter);
  if (blocker) throw new GateAssertionError(blocker);
}

export function missingExamDocumentationLabels(input: {
  chiefComplaint: string;
  intraoralFindings: string[];
  provisionalDiagnosis: string;
}): string[] {
  return REQUIRED_FIELDS.filter(({ key, kind }) => {
    if (kind === "list") return cleanList(input[key as "intraoralFindings"]).length === 0;
    return !input[key as "chiefComplaint" | "provisionalDiagnosis"].trim();
  }).map(({ label }) => label);
}

export function formatMissingExamDocumentation(missing: string[]): string {
  if (missing.length === 1) {
    return `${missing[0]} is required to complete the exam.`;
  }
  if (missing.length === 2) {
    return `${missing[0]} and ${missing[1]} are required to complete the exam.`;
  }
  return "Chief complaint, Intraoral findings, and Provisional diagnosis are required to complete the exam.";
}

/** Chief complaint, at least one intraoral finding, and provisional diagnosis are required product fields. */
export function assertExamDocumentationComplete(
  input: ExamDocumentationInput,
): SanitizedExamDocumentation {
  const chiefComplaint = input.chiefComplaint.trim();
  const provisionalDiagnosis = input.provisionalDiagnosis.trim();
  const intraoralFindings = cleanList(input.intraoralFindings);
  const missing = missingExamDocumentationLabels({
    chiefComplaint,
    intraoralFindings,
    provisionalDiagnosis,
  });
  if (missing.length > 0) {
    throw new GateAssertionError(formatMissingExamDocumentation(missing));
  }
  return {
    chiefComplaint,
    toothNumbers: cleanList(input.toothNumbers),
    extraoralFindings: cleanList(input.extraoralFindings),
    intraoralFindings,
    radiographicFindings: cleanList(input.radiographicFindings),
    provisionalDiagnosis,
    differentialDiagnosis: cleanList(input.differentialDiagnosis),
    recommendedInvestigations: cleanList(input.recommendedInvestigations),
  };
}

/**
 * Clinical-safety gate (mirrors note-sign-gate.ts's validateNoteSignRequest):
 * AI-drafted exam findings must never finalize the exam (completeSpineExam
 * is this stage's equivalent of "signing") without an explicit clinician
 * confirmation that they reviewed the AI-assisted content first.
 */
export function assertAiReviewConfirmedIfNeeded(input: {
  aiGenerated: boolean;
  aiReviewConfirmed: boolean;
}): void {
  if (input.aiGenerated && !input.aiReviewConfirmed) {
    throw new GateAssertionError(
      "Please confirm you have reviewed this AI-assisted content before completing the exam.",
    );
  }
}

/** Flattens structured sections into the plain-text summary stored in ClinicalNote.objective, for anything that only reads the flat SOAP fields (print/export, notifications, older UI). */
export function formatExamFindingsSummary(input: {
  extraoralFindings: string[];
  intraoralFindings: string[];
  radiographicFindings: string[];
}): string {
  const sections: string[] = [];
  if (input.extraoralFindings.length > 0) {
    sections.push(`Extraoral Examination\n${input.extraoralFindings.map((f) => `- ${f}`).join("\n")}`);
  }
  if (input.intraoralFindings.length > 0) {
    sections.push(`Intraoral Examination\n${input.intraoralFindings.map((f) => `- ${f}`).join("\n")}`);
  }
  if (input.radiographicFindings.length > 0) {
    sections.push(`Radiographic Findings\n${input.radiographicFindings.map((f) => `- ${f}`).join("\n")}`);
  }
  return sections.join("\n\n");
}
