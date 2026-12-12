import { describe, expect, it } from "vitest";
import { computeSterilizationOutcome } from "@/lib/encounter/sterilization-outcome";

describe("computeSterilizationOutcome (item #63 rebuild)", () => {
  it("passes when all indicators pass and no implant is involved", () => {
    const result = computeSterilizationOutcome({
      mechanicalResult: "pass",
      chemicalIndicatorResult: "pass",
      biologicalIndicatorResult: "not_run",
      implantInvolved: false,
    });
    expect(result.passed).toBe(true);
    expect(result.reasons).toEqual([]);
  });

  it("fails when the mechanical indicator fails", () => {
    const result = computeSterilizationOutcome({
      mechanicalResult: "fail",
      chemicalIndicatorResult: "pass",
      biologicalIndicatorResult: "not_run",
      implantInvolved: false,
    });
    expect(result.passed).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/mechanical/i);
  });

  it("fails when the chemical indicator fails", () => {
    const result = computeSterilizationOutcome({
      mechanicalResult: "pass",
      chemicalIndicatorResult: "fail",
      biologicalIndicatorResult: "not_run",
      implantInvolved: false,
    });
    expect(result.passed).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/chemical/i);
  });

  it("fails when the biological (spore) indicator fails", () => {
    const result = computeSterilizationOutcome({
      mechanicalResult: "pass",
      chemicalIndicatorResult: "pass",
      biologicalIndicatorResult: "fail",
      implantInvolved: false,
    });
    expect(result.passed).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/biological/i);
  });

  it("requires a passing biological indicator whenever an implantable device is involved, even with mechanical/chemical passing", () => {
    const notRun = computeSterilizationOutcome({
      mechanicalResult: "pass",
      chemicalIndicatorResult: "pass",
      biologicalIndicatorResult: "not_run",
      implantInvolved: true,
    });
    expect(notRun.passed).toBe(false);
    expect(notRun.reasons.join(" ")).toMatch(/implantable/i);

    const pending = computeSterilizationOutcome({
      mechanicalResult: "pass",
      chemicalIndicatorResult: "pass",
      biologicalIndicatorResult: "pending",
      implantInvolved: true,
    });
    expect(pending.passed).toBe(false);

    const passed = computeSterilizationOutcome({
      mechanicalResult: "pass",
      chemicalIndicatorResult: "pass",
      biologicalIndicatorResult: "pass",
      implantInvolved: true,
    });
    expect(passed.passed).toBe(true);
    expect(passed.reasons).toEqual([]);
  });

  it("does not require a biological indicator when no implant is involved, even if it was never run", () => {
    const result = computeSterilizationOutcome({
      mechanicalResult: "pass",
      chemicalIndicatorResult: "pass",
      biologicalIndicatorResult: "not_run",
      implantInvolved: false,
    });
    expect(result.passed).toBe(true);
  });

  it("collects multiple simultaneous failure reasons rather than stopping at the first", () => {
    const result = computeSterilizationOutcome({
      mechanicalResult: "fail",
      chemicalIndicatorResult: "fail",
      biologicalIndicatorResult: "fail",
      implantInvolved: true,
    });
    expect(result.passed).toBe(false);
    expect(result.reasons.length).toBeGreaterThanOrEqual(3);
  });
});
