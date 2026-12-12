/**
 * Gate 3 — sterilization is checked per-procedure (after parallel consent/insurance).
 *
 * Item #63 rebuild: previously this only checked whether a bare timestamp
 * existed (EncounterProcedureLine.sterilizationLoggedAt), so "blocked" could
 * only ever mean "hasn't been clicked yet" — never "a cycle ran and failed
 * inspection." This now reads the latest structured SterilizationLog row per
 * procedure line and distinguishes three real states:
 *   - pending: no log at all yet — nothing has been attempted
 *   - blocked: a log exists and it failed (computeSterilizationOutcome) —
 *     instruments are quarantined, this is a genuine stop, not "not done yet"
 *   - cleared: the latest log passed
 * Read-safe: never throws; missing/failed log → not cleared + reason.
 */
export type SterilizationLatestLog = {
  passed: boolean;
};

export type SterilizationLogInput = {
  procedureLineId: string;
  latestLog: SterilizationLatestLog | null;
};

export type SterilizationGateStatus = "cleared" | "pending" | "blocked";

export type SterilizationGateResult =
  | { status: "cleared"; cleared: true; procedureLineId: string }
  | {
      status: "pending" | "blocked";
      cleared: false;
      reason: string;
      procedureLineId: string;
    };

const PENDING_REASON =
  "Not yet sterilized for this procedure — log a sterilization cycle before starting.";
const BLOCKED_REASON =
  "Sterilization cycle failed inspection — instruments are quarantined. Do not proceed until re-tested and passed.";

export function evaluateSterilizationGate(
  input: SterilizationLogInput,
): SterilizationGateResult {
  if (!input.latestLog) {
    return {
      status: "pending",
      cleared: false,
      reason: PENDING_REASON,
      procedureLineId: input.procedureLineId,
    };
  }
  if (!input.latestLog.passed) {
    return {
      status: "blocked",
      cleared: false,
      reason: BLOCKED_REASON,
      procedureLineId: input.procedureLineId,
    };
  }
  return { status: "cleared", cleared: true, procedureLineId: input.procedureLineId };
}

export function evaluateSterilizationGates(
  logs: SterilizationLogInput[],
): SterilizationGateResult[] {
  return logs.map(evaluateSterilizationGate);
}
