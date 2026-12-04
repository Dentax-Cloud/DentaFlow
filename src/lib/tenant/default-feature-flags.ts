import { ENCOUNTER_SPINE_FLAG } from "@/lib/encounter/feature-flag";
import { HR_MODULE_FLAG } from "@/lib/hr/feature-flag";
import { FUTURISTIC_UI_FLAG } from "@/lib/ui-theme/feature-flag";

/**
 * Default tenant.featureFlags applied at provision time.
 * Spine is on for every new clinic; existing tenants are flipped via DB rollout.
 * HR defaults OFF — enable per tenant via HR_MODULE_ENABLED for deliberate rollout.
 * Futuristic UI (mode badge + accent picker + dark theme) now defaults ON —
 * graduated from staged opt-in after review on test tenants across both
 * clinic types and a pass converting the remaining pages that still used
 * hardcoded light-mode colors. Existing tenants are flipped via DB rollout
 * (see the bulk UPDATE run alongside this change); new tenants get it from
 * provision time via this default.
 */
export const DEFAULT_TENANT_FEATURE_FLAGS: Readonly<Record<string, boolean>> = {
  [ENCOUNTER_SPINE_FLAG]: true,
  [HR_MODULE_FLAG]: false,
  [FUTURISTIC_UI_FLAG]: true,
};
