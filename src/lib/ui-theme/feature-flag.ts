import type { Tenant } from "@prisma/client";

export const FUTURISTIC_UI_FLAG = "FUTURISTIC_UI_ENABLED" as const;

type FeatureFlagsBag = unknown;

function readTenantFlag(featureFlags: FeatureFlagsBag): boolean {
  if (!featureFlags || typeof featureFlags !== "object" || Array.isArray(featureFlags)) {
    return false;
  }
  return (featureFlags as Record<string, unknown>)[FUTURISTIC_UI_FLAG] === true;
}

/**
 * Opt-in UI flag for the Solo/Enterprise mode badge + accent-color picker
 * (Phase 1 of the futuristic AI-oriented redesign concept). Defaults OFF for
 * every tenant — enable per tenant via tenant.featureFlags.FUTURISTIC_UI_ENABLED,
 * or env FUTURISTIC_UI_ENABLED=true for local/staging testing. Same pattern as
 * HR_MODULE_ENABLED (see src/lib/hr/feature-flag.ts).
 */
export function isFuturisticUiEnabled(
  tenant?: Pick<Tenant, "featureFlags"> | null,
): boolean {
  if (process.env.FUTURISTIC_UI_ENABLED === "true") return true;
  if (tenant) return readTenantFlag(tenant.featureFlags as FeatureFlagsBag);
  return false;
}
