/**
 * Pure pass/fail computation for a sterilization cycle log — shared between
 * the server action that creates a SterilizationLog row (so the stored
 * `passed`/`failureNote` are computed once, consistently) and tests.
 *
 * Modeled on CDC's current sterilization-monitoring guidance: a mechanical
 * (temperature/pressure/exposure-time) reading on every load, a chemical
 * indicator inside every package, and a biological (spore) test at least
 * weekly and for every load containing an implantable device. This helper
 * only judges a single submitted cycle — the "at least weekly" cadence is a
 * clinic-process question, not something one log row can enforce on its own.
 */
export type SterilizationIndicatorResult = "pass" | "fail" | "not_recorded";
export type ChemicalIndicatorResult = "pass" | "fail" | "not_used";
export type BiologicalIndicatorResult = "pass" | "fail" | "pending" | "not_run";

export type SterilizationCycleInput = {
  mechanicalResult: SterilizationIndicatorResult;
  chemicalIndicatorResult: ChemicalIndicatorResult;
  biologicalIndicatorResult: BiologicalIndicatorResult;
  implantInvolved: boolean;
};

export type SterilizationOutcome = {
  passed: boolean;
  /** Empty when passed is true. Joined into SterilizationLog.failureNote when non-empty. */
  reasons: string[];
};

export function computeSterilizationOutcome(
  input: SterilizationCycleInput,
): SterilizationOutcome {
  const reasons: string[] = [];

  if (input.mechanicalResult === "fail") {
    reasons.push("Mechanical indicator (temperature/pressure/exposure time) failed.");
  }
  if (input.chemicalIndicatorResult === "fail") {
    reasons.push("Chemical indicator failed.");
  }
  if (input.biologicalIndicatorResult === "fail") {
    reasons.push("Biological (spore) test failed.");
  }
  if (input.implantInvolved && input.biologicalIndicatorResult !== "pass") {
    reasons.push(
      "This load includes an implantable device — a passing biological indicator is required before use, per CDC guidance.",
    );
  }

  return { passed: reasons.length === 0, reasons };
}
