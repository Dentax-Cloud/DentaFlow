import { describe, expect, it } from "vitest";
import { validateNoteSignRequest } from "@/lib/clinical/note-sign-gate";

describe("validateNoteSignRequest", () => {
  it("rejects signing a note that is already signed", () => {
    const error = validateNoteSignRequest({
      alreadySigned: true,
      aiTouched: false,
      allergyAcknowledged: true,
    });
    expect(error).toBe("This note is already signed.");
  });

  it("rejects signing without allergy acknowledgment", () => {
    const error = validateNoteSignRequest({
      alreadySigned: false,
      aiTouched: false,
      allergyAcknowledged: false,
    });
    expect(error).toContain("allergy");
  });

  it("rejects signing AI-touched content without explicit review confirmation", () => {
    const error = validateNoteSignRequest({
      alreadySigned: false,
      aiTouched: true,
      allergyAcknowledged: true,
      aiReviewConfirmed: false,
    });
    expect(error).toContain("AI-assisted content");
  });

  it("rejects signing AI-touched content when aiReviewConfirmed is omitted", () => {
    const error = validateNoteSignRequest({
      alreadySigned: false,
      aiTouched: true,
      allergyAcknowledged: true,
    });
    expect(error).toContain("AI-assisted content");
  });

  it("allows signing non-AI content once allergies are acknowledged", () => {
    const error = validateNoteSignRequest({
      alreadySigned: false,
      aiTouched: false,
      allergyAcknowledged: true,
    });
    expect(error).toBeNull();
  });

  it("allows signing AI-touched content once both checks are satisfied", () => {
    const error = validateNoteSignRequest({
      alreadySigned: false,
      aiTouched: true,
      allergyAcknowledged: true,
      aiReviewConfirmed: true,
    });
    expect(error).toBeNull();
  });
});
