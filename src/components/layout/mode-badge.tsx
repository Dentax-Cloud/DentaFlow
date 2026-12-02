import { Building2, User } from "lucide-react";

/**
 * Persistent Solo/Enterprise mode badge (Phase 1 of the futuristic redesign
 * concept). Rendered only when FUTURISTIC_UI_ENABLED is on for the tenant —
 * see src/lib/ui-theme/feature-flag.ts. Color follows the tenant's chosen
 * accent (src/lib/ui-theme/accent-color.ts), never a fixed hue, and the icon
 * + label mean the mode is never conveyed by color alone.
 */
export function ModeBadge({
  mode,
  accentColor,
  accentColorDim,
}: {
  mode: "solo" | "enterprise";
  accentColor: string;
  accentColorDim: string;
}) {
  const Icon = mode === "solo" ? User : Building2;
  const label = mode === "solo" ? "Solo Mode" : "Enterprise Mode";

  return (
    <span
      className="inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide"
      style={{ backgroundColor: accentColorDim, color: accentColor }}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {label}
    </span>
  );
}
