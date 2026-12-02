"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { setTenantAccentColor } from "@/app/(dashboard)/features/tenant/accent-color-actions";
import { ACCENT_PALETTE, type AccentColorId } from "@/lib/ui-theme/accent-color";

/**
 * Lets a tenant pick their own brand accent color (Phase 1 of the futuristic
 * redesign concept, gated behind FUTURISTIC_UI_ENABLED). Only themes
 * brand/selection surfaces (ModeBadge, active nav state) — never the
 * semantic success/warning/critical colors used elsewhere in the app.
 */
export function AccentColorPicker({ current }: { current: AccentColorId }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function pick(id: AccentColorId) {
    if (id === current || pending) return;
    startTransition(async () => {
      const result = await setTenantAccentColor(id);
      if (result.success) {
        router.refresh();
      }
    });
  }

  return (
    <div className="flex items-center gap-1.5" role="group" aria-label="Accent color">
      {ACCENT_PALETTE.map((swatch) => (
        <button
          key={swatch.id}
          type="button"
          disabled={pending}
          onClick={() => pick(swatch.id)}
          aria-label={`Use ${swatch.label} accent color`}
          aria-pressed={swatch.id === current}
          className="h-4 w-4 rounded-full border-2 transition-transform hover:scale-110 disabled:opacity-50"
          style={{
            backgroundColor: swatch.color,
            borderColor: swatch.id === current ? "#FFFFFF" : "transparent",
          }}
        />
      ))}
    </div>
  );
}
