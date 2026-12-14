import { AuditAction } from "@prisma/client";
import { db } from "@/lib/db";
import { createAuditLog } from "@/lib/actions/safe-action";
import { evaluateEncounterGates, canOverridePreAuth, overridePreAuthGate } from "./gates";
import { evaluateRiskGate } from "./gates/risk";
import { evaluateConsentGate } from "./gates/consent";
import { evaluateInsuranceGate } from "./gates/insurance";
import { evaluateSterilizationGates } from "./gates/sterilization";
import {
  resolveEncounterSpineSettings,
  staleAfterMinutesFromSettings,
} from "./tenant-settings";
import type { UserRole } from "@prisma/client";
import { GateAssertionError } from "./errors";
import type { GateSummary, GateReasons } from "./types";
import { assertProcedureStartGatesFromSummary } from "./stage-transition-blockers";

export { GateAssertionError } from "./errors";

const UNKNOWN_GATES: GateSummary = {
  risk: "unknown",
  consent: "unknown",
  insurance: "unknown",
  sterilization: "unknown",
};

/**
 * Read-path gate summary from already-loaded records.
 * Evaluates each gate independently for UI display — missing/empty records
 * become blocked/pending statuses (evaluate* helpers return, never throw).
 * Write-path asserts remain: assertRiskClearedForEncounter /
 * assertProcedureStartGatesAllowed (illegal ops only).
 */
export function summarizeGatesFromRecords(input: {
  risk: Parameters<typeof evaluateRiskGate>[0];
  consent: Parameters<typeof evaluateConsentGate>[0];
  insurance: Parameters<typeof evaluateInsuranceGate>[0];
  sterilizationLogs: Parameters<typeof evaluateSterilizationGates>[0];
  preAuthOverridden?: boolean;
  now?: Date;
}): GateSummary {
  const risk = evaluateRiskGate(input.risk ?? null);
  const consent = evaluateConsentGate(input.consent ?? null);
  const insurance = evaluateInsuranceGate(input.insurance ?? null, {
    preAuthOverridden: input.preAuthOverridden,
    now: input.now,
  });
  const sterilization = evaluateSterilizationGates(input.sterilizationLogs ?? []);

  return {
    risk: risk.cleared ? "cleared" : "blocked",
    consent: consent.cleared ? "cleared" : "blocked",
    insurance: insurance.cleared ? "cleared" : "blocked",
    sterilization: rollupSterilizationStatus(sterilization),
  };
}

/**
 * Aggregates per-line sterilization results to one encounter-level status.
 * A genuine failure (blocked) always wins over an unlogged line (pending) —
 * "something actively failed inspection" is more urgent than "nothing
 * attempted yet," and both are more urgent than "cleared."
 */
function rollupSterilizationStatus(
  results: ReturnType<typeof evaluateSterilizationGates>,
): "cleared" | "pending" | "blocked" {
  if (results.length === 0) return "pending";
  if (results.some((s) => s.status === "blocked")) return "blocked";
  if (results.some((s) => s.status === "pending")) return "pending";
  return "cleared";
}

export async function assertRiskClearedForEncounter(
  tenantId: string,
  encounterId: string,
): Promise<void> {
  const risk = await db.riskAssessment.findFirst({
    where: { tenantId, encounterId },
    orderBy: { createdAt: "desc" },
  });
  const result = evaluateRiskGate(risk);
  if (!result.cleared) {
    throw new GateAssertionError(
      result.reason ?? "Risk assessment must be cleared before this step.",
    );
  }
}

export async function loadGateBundleForEncounter(tenantId: string, encounterId: string) {
  const [encounter, settings] = await Promise.all([
    db.encounter.findFirst({
      where: { id: encounterId, tenantId, deletedAt: null },
      include: {
        riskAssessments: { orderBy: { createdAt: "desc" }, take: 1 },
        consentRecords: {
          where: { purpose: "clinical", revokedAt: null },
          orderBy: { grantedAt: "desc" },
          take: 1,
        },
        insuranceVerifications: { orderBy: { createdAt: "desc" }, take: 1 },
        procedureLines: {
          where: { status: { in: ["planned", "in_progress", "completed", "interrupted"] } },
          select: {
            id: true,
            sterilizationLogs: {
              orderBy: { loggedAt: "desc" },
              take: 1,
              select: { passed: true },
            },
          },
        },
      },
    }),
    db.settings.findUnique({
      where: { tenantId },
      select: { encounterSpineSettings: true },
    }),
  ]);

  if (!encounter) return null;

  const tenant = await db.tenant.findFirst({
    where: { id: tenantId },
    select: { featureFlags: true },
  });

  const spineSettings = resolveEncounterSpineSettings({
    settingsJson: settings?.encounterSpineSettings as Record<string, unknown> | null,
    featureFlags: tenant?.featureFlags as Record<string, unknown> | null,
  });

  return {
    encounter,
    spineSettings,
    staleAfterMinutes: staleAfterMinutesFromSettings(spineSettings),
  };
}

export async function assertProcedureStartGatesAllowed(params: {
  tenantId: string;
  encounterId: string;
  procedureLineId: string;
}): Promise<void> {
  const loaded = await loadGateBundleForEncounter(params.tenantId, params.encounterId);
  if (!loaded) throw new Error("Encounter not found.");

  const { encounter } = loaded;
  const line = encounter.procedureLines.find((l) => l.id === params.procedureLineId);
  if (!line) throw new Error("Procedure line not found on encounter.");

  const latestLog = line.sterilizationLogs[0]
    ? { passed: line.sterilizationLogs[0].passed }
    : null;

  const summary = summarizeGatesFromRecords({
    risk: encounter.riskAssessments[0] ?? null,
    consent: encounter.consentRecords[0] ?? null,
    insurance: encounter.insuranceVerifications[0] ?? null,
    sterilizationLogs: [
      {
        procedureLineId: line.id,
        latestLog,
      },
    ],
    preAuthOverridden: encounter.preAuthOverridden,
  });
  assertProcedureStartGatesFromSummary(summary);

  const steril = evaluateSterilizationGates([
    {
      procedureLineId: line.id,
      latestLog,
    },
  ]);
  const sterilGate = steril[0];
  if (sterilGate && !sterilGate.cleared) {
    throw new GateAssertionError(sterilGate.reason);
  }
}

/**
 * Companion to summarizeGatesFromRecords - identical inputs, but returns the
 * evaluators' own human-readable reason strings (already computed for every
 * non-cleared gate, previously thrown away at this layer) instead of the
 * bare status. Deliberately a separate function rather than a field merged
 * into summarizeGatesFromRecords's return, so the enforcement path
 * (assertProcedureStartGatesFromSummary) and the existing exact-shape tests
 * on summarizeGatesFromRecords/gateBundleToSummary are unaffected. Display
 * only - never consulted for any gating decision.
 */
export function summarizeGateReasons(input: {
  risk: Parameters<typeof evaluateRiskGate>[0];
  consent: Parameters<typeof evaluateConsentGate>[0];
  insurance: Parameters<typeof evaluateInsuranceGate>[0];
  sterilizationLogs: Parameters<typeof evaluateSterilizationGates>[0];
  preAuthOverridden?: boolean;
  now?: Date;
}): GateReasons {
  const risk = evaluateRiskGate(input.risk ?? null);
  const consent = evaluateConsentGate(input.consent ?? null);
  const insurance = evaluateInsuranceGate(input.insurance ?? null, {
    preAuthOverridden: input.preAuthOverridden,
    now: input.now,
  });
  const sterilization = evaluateSterilizationGates(input.sterilizationLogs ?? []);
  const sterilizationReason = sterilization.find((s) => !s.cleared)?.reason;

  return {
    risk: risk.cleared ? undefined : risk.reason,
    consent: consent.cleared ? undefined : consent.reason,
    insurance: insurance.cleared ? undefined : insurance.reason,
    sterilization: sterilizationReason,
  };
}

/**
 * Map an evaluateEncounterGates() result to GateSummary.
 * Prefer summarizeGatesFromRecords for page/read paths.
 */
export function gateBundleToSummary(
  result: ReturnType<typeof evaluateEncounterGates>,
): GateSummary {
  return {
    risk: result.risk.cleared ? "cleared" : "blocked",
    consent: result.consent
      ? result.consent.cleared
        ? "cleared"
        : "blocked"
      : "pending",
    insurance: result.insurance
      ? result.insurance.cleared
        ? "cleared"
        : "blocked"
      : "pending",
    sterilization: rollupSterilizationStatus(result.sterilization),
  };
}

/**
 * Live gate summary for spine UI. Empty/initial encounters return
 * blocked/pending statuses via summarizeGatesFromRecords — no catch-all:
 * load/DB failures still surface. Write-path asserts still throw on illegal ops.
 */
export async function buildLiveGateSummary(
  tenantId: string,
  encounterId: string,
): Promise<GateSummary & { reasons: GateReasons }> {
  const loaded = await loadGateBundleForEncounter(tenantId, encounterId);
  if (!loaded) return { ...UNKNOWN_GATES, reasons: {} };

  const { encounter } = loaded;
  const gateInput = {
    risk: encounter.riskAssessments[0] ?? null,
    consent: encounter.consentRecords[0] ?? null,
    insurance: encounter.insuranceVerifications[0] ?? null,
    sterilizationLogs: encounter.procedureLines.map((l) => ({
      procedureLineId: l.id,
      latestLog: l.sterilizationLogs[0] ? { passed: l.sterilizationLogs[0].passed } : null,
    })),
    preAuthOverridden: encounter.preAuthOverridden,
  };
  return {
    ...summarizeGatesFromRecords(gateInput),
    reasons: summarizeGateReasons(gateInput),
  };
}

export async function applyPreAuthOverride(params: {
  tenantId: string;
  encounterId: string;
  userId: string;
  staffMemberId: string;
  role: UserRole;
  reason: string;
  patientAcknowledged: boolean;
}) {
  if (!params.patientAcknowledged) {
    throw new Error("Patient acknowledgment is required for a pre-auth SLA override.");
  }
  if (!canOverridePreAuth(params.role)) {
    throw new Error("You do not have permission to override pre-authorization.");
  }

  const encounter = await db.encounter.findFirst({
    where: { id: params.encounterId, tenantId: params.tenantId, deletedAt: null },
    include: { insuranceVerifications: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!encounter) throw new Error("Encounter not found.");

  const override = await overridePreAuthGate({
    tenantId: params.tenantId,
    userId: params.userId,
    role: params.role,
    encounterId: params.encounterId,
    insuranceVerificationId: encounter.insuranceVerifications[0]?.id,
    reason: params.reason,
  });
  if (!override.ok) throw new Error(override.error);

  const now = new Date();
  await db.encounter.update({
    where: { id: encounter.id },
    data: {
      preAuthOverridden: true,
      preAuthOverrideReason: params.reason.trim(),
      preAuthOverrideByStaffId: params.staffMemberId,
      patientAckPreAuthAt: now,
    },
  });

  await createAuditLog({
    tenantId: params.tenantId,
    userId: params.userId,
    action: AuditAction.PERMISSION_CHANGE,
    entity: "Encounter",
    entityId: encounter.id,
    metadata: {
      kind: "pre_auth_override_applied",
      reason: params.reason.trim(),
      patientAckAt: now.toISOString(),
    },
  });
}
