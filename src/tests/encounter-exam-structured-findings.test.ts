import { describe, expect, it } from "vitest";
import { GateAssertionError } from "@/lib/encounter/errors";
import {
  assertAiReviewConfirmedIfNeeded,
  assertExamDocumentationComplete,
  formatExamFindingsSummary,
  missingExamDocumentationLabels,
  type ExamDocumentationInput,
} from "@/lib/encounter/exam";

function baseInput(overrides: Partial<ExamDocumentationInput> = {}): ExamDocumentationInput {
  return {
    chiefComplaint: "Pain on chewing, tooth #46",
    toothNumbers: ["46"],
    extraoralFindings: ["No facial swelling.", "No lymph node enlargement."],
    intraoralFindings: [
      "Deep carious lesion on tooth #46 (mandibular right first molar).",
      "Tooth sensitive to cold test.",
    ],
    radiographicFindings: ["Deep caries extending close to the pulp chamber."],
    provisionalDiagnosis:
      "Symptomatic Irreversible Pulpitis associated with deep dental caries in tooth #46.",
    differentialDiagnosis: [
      "Reversible Pulpitis",
      "Symptomatic Apical Periodontitis",
      "Cracked Tooth Syndrome",
    ],
    recommendedInvestigations: [
      "Periapical radiograph (IOPA)",
      "Pulp vitality test",
      "Percussion and palpation tests",
    ],
    ...overrides,
  };
}

describe("assertExamDocumentationComplete — structured findings (2026-12-12)", () => {
  it("accepts a fully populated structured exam, matching the requested dental-exam shape", () => {
    const result = assertExamDocumentationComplete(baseInput());
    expect(result.toothNumbers).toEqual(["46"]);
    expect(result.intraoralFindings).toHaveLength(2);
    expect(result.differentialDiagnosis).toEqual([
      "Reversible Pulpitis",
      "Symptomatic Apical Periodontitis",
      "Cracked Tooth Syndrome",
    ]);
  });

  it("only requires chief complaint, at least one intraoral finding, and provisional diagnosis", () => {
    const result = assertExamDocumentationComplete(
      baseInput({
        extraoralFindings: [],
        radiographicFindings: [],
        differentialDiagnosis: [],
        recommendedInvestigations: [],
        toothNumbers: [],
      }),
    );
    expect(result.extraoralFindings).toEqual([]);
    expect(result.radiographicFindings).toEqual([]);
    expect(result.toothNumbers).toEqual([]);
  });

  it("rejects an exam with zero intraoral findings even if other sections are filled in", () => {
    expect(() =>
      assertExamDocumentationComplete(baseInput({ intraoralFindings: [] })),
    ).toThrow(GateAssertionError);
    expect(
      missingExamDocumentationLabels({
        chiefComplaint: "Pain",
        intraoralFindings: [],
        provisionalDiagnosis: "K02.9",
      }),
    ).toEqual(["Intraoral findings"]);
  });

  it("whitespace-only intraoral entries count as empty, same as the chief-complaint/diagnosis trim rule", () => {
    expect(() =>
      assertExamDocumentationComplete(baseInput({ intraoralFindings: ["   ", ""] })),
    ).toThrow(GateAssertionError);
  });
});

describe("assertAiReviewConfirmedIfNeeded — clinical-safety gate for AI-drafted exams", () => {
  it("blocks an AI-drafted exam from completing without an explicit review confirmation", () => {
    expect(() =>
      assertAiReviewConfirmedIfNeeded({ aiGenerated: true, aiReviewConfirmed: false }),
    ).toThrow(/reviewed this AI-assisted content/);
  });

  it("allows an AI-drafted exam once the clinician confirms review", () => {
    expect(() =>
      assertAiReviewConfirmedIfNeeded({ aiGenerated: true, aiReviewConfirmed: true }),
    ).not.toThrow();
  });

  it("never requires confirmation for a manually-typed (non-AI) exam", () => {
    expect(() =>
      assertAiReviewConfirmedIfNeeded({ aiGenerated: false, aiReviewConfirmed: false }),
    ).not.toThrow();
  });
});

describe("formatExamFindingsSummary — backward-compat flat text for ClinicalNote.objective", () => {
  it("renders each populated section as a labeled, bulleted block", () => {
    const summary = formatExamFindingsSummary({
      extraoralFindings: ["No facial swelling."],
      intraoralFindings: ["Deep carious lesion on #46."],
      radiographicFindings: [],
    });
    expect(summary).toContain("Extraoral Examination");
    expect(summary).toContain("- No facial swelling.");
    expect(summary).toContain("Intraoral Examination");
    expect(summary).not.toContain("Radiographic Findings");
  });

  it("returns an empty string when every section is empty (never throws)", () => {
    expect(
      formatExamFindingsSummary({
        extraoralFindings: [],
        intraoralFindings: [],
        radiographicFindings: [],
      }),
    ).toBe("");
  });
});
