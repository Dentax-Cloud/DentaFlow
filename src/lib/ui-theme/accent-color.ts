import type { CSSProperties } from "react";

/**
 * Tenant-chosen accent color for the futuristic-UI badge/picker (Phase 1,
 * gated behind FUTURISTIC_UI_ENABLED — see ./feature-flag.ts). Stored in
 * Tenant.metadata.uiAccentColor (no schema migration needed; metadata is
 * already a free-form JSON column on Tenant). Semantic status colors
 * (success/warning/critical) are never driven by this — only brand/selection
 * surfaces (badge, active tab, buttons) are.
 *
 * `hsl` (Phase 2) is the same color expressed as a bare "H S% L%" triplet —
 * the format shadcn/Tailwind's CSS variables expect (consumed as
 * hsl(var(--primary)) etc., see globals.css) — so it can be injected as an
 * inline custom property without a runtime color-conversion dependency.
 */
export type AccentColorId = "azure" | "amber" | "violet" | "emerald" | "rose" | "slate";

export type AccentColorSwatch = {
  id: AccentColorId;
  color: string;
  dim: string;
  hsl: string;
  label: string;
};

export const ACCENT_PALETTE: ReadonlyArray<AccentColorSwatch> = [
  { id: "azure", color: "#3EC6FF", dim: "rgba(62,198,255,0.12)", hsl: "198 100% 62%", label: "Azure" },
  { id: "amber", color: "#F2A94D", dim: "rgba(242,169,77,0.12)", hsl: "33 86% 63%", label: "Amber" },
  { id: "violet", color: "#A78BFA", dim: "rgba(167,139,250,0.12)", hsl: "255 92% 76%", label: "Violet" },
  { id: "emerald", color: "#34D399", dim: "rgba(52,211,153,0.12)", hsl: "158 64% 52%", label: "Emerald" },
  { id: "rose", color: "#FB7185", dim: "rgba(251,113,133,0.12)", hsl: "351 95% 71%", label: "Rose" },
  { id: "slate", color: "#94A3B8", dim: "rgba(148,163,184,0.12)", hsl: "215 20% 65%", label: "Slate" },
];

const DEFAULT_ACCENT_BY_CLINIC_TYPE: Record<string, AccentColorId> = {
  solo: "amber",
};

export function isAccentColorId(value: unknown): value is AccentColorId {
  return typeof value === "string" && ACCENT_PALETTE.some((swatch) => swatch.id === value);
}

export function getTenantAccentColorId(
  tenant: { metadata?: unknown; clinicType?: string | null } | null | undefined,
): AccentColorId {
  const metadata = tenant?.metadata;
  if (metadata && typeof metadata === "object" && !Array.isArray(metadata)) {
    const stored = (metadata as Record<string, unknown>).uiAccentColor;
    if (isAccentColorId(stored)) return stored;
  }
  return DEFAULT_ACCENT_BY_CLINIC_TYPE[tenant?.clinicType ?? ""] ?? "azure";
}

export function getAccentColorSwatch(id: AccentColorId): AccentColorSwatch {
  return ACCENT_PALETTE.find((swatch) => swatch.id === id) ?? ACCENT_PALETTE[0];
}

/**
 * Inline CSS custom properties (Phase 2) that re-point the shadcn
 * --primary/--ring tokens at the tenant's chosen accent, so every component
 * already built on bg-primary/text-primary/ring-ring (buttons, active nav
 * state, focus rings) follows the tenant's pick with no per-component edits.
 * Spread onto the same element that carries the "theme-futuristic" class
 * (see globals.css) — e.g. style={getAccentCssVars(accentColorId)}.
 */
export function getAccentCssVars(id: AccentColorId): CSSProperties {
  const { hsl } = getAccentColorSwatch(id);
  return {
    "--primary": hsl,
    "--ring": hsl,
    "--primary-foreground": "220 20% 10%",
  } as CSSProperties;
}
