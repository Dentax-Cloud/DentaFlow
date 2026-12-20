"use client";

import { FDI_UPPER, FDI_LOWER } from "@/lib/clinical/odontogram-notation";
import { cn } from "@/lib/utils";

/**
 * Compact multi-select tooth-number picker, FDI notation. Replaces the
 * free-text "e.g. 46, 47" input (encounter-spine-architectural-review-
 * 2026-12-14.md gap #5) with buttons constrained to real tooth numbers, so
 * a typo can no longer silently produce an unrecognizable tooth number.
 *
 * Deliberately lighter than the full `Odontogram` (@/components/clinical/
 * dental-chart) — no condition coloring, no per-tooth SVG — since this is
 * an inline form control for "which teeth does this note concern", not a
 * clinical chart.
 *
 * `addSpineProcedureLine` accepts `toothNumbers`/`surfaces` server-side and
 * this component is now wired into the procedure "Add line" form too
 * (2026-12-20), not just exam findings. A shared `ToothSurfaceOverlay` that
 * also captures per-tooth *surfaces* at add-time (not just tooth numbers)
 * remains a reasonable follow-up — this picker still only selects whole
 * teeth.
 */
export function ToothPicker({
  value,
  onChange,
  disabled,
  id,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  id?: string;
}) {
  function toggle(fdi: string) {
    if (disabled) return;
    if (value.includes(fdi)) {
      onChange(value.filter((t) => t !== fdi));
    } else {
      onChange([...value, fdi]);
    }
  }

  function renderArch(teeth: readonly string[], label: string) {
    return (
      <div>
        <p className="mb-1 text-center text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
        <div className="flex flex-wrap justify-center gap-1">
          {teeth.map((fdi) => {
            const selected = value.includes(fdi);
            return (
              <button
                key={fdi}
                type="button"
                id={id ? `${id}-${fdi}` : undefined}
                disabled={disabled}
                aria-pressed={selected}
                className={cn(
                  "min-h-9 min-w-9 rounded-md border px-1.5 text-xs font-medium transition",
                  selected
                    ? "border-teal-700 bg-teal-700 text-white"
                    : "border-border bg-card text-foreground hover:bg-muted",
                )}
                onClick={() => toggle(fdi)}
              >
                {fdi}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const sortedSelection = value.slice().sort((a, b) => Number(a) - Number(b));

  return (
    <div className="space-y-2 rounded-md border border-border bg-muted/30 p-2">
      {renderArch(FDI_UPPER, "Upper arch")}
      <div className="h-px bg-border" />
      {renderArch(FDI_LOWER, "Lower arch")}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <p className="text-xs text-muted-foreground">
          {sortedSelection.length > 0
            ? `Selected: ${sortedSelection.join(", ")}`
            : "No teeth selected"}
        </p>
        {sortedSelection.length > 0 ? (
          <button
            type="button"
            disabled={disabled}
            className="text-xs font-medium text-muted-foreground underline hover:text-foreground"
            onClick={() => onChange([])}
          >
            Clear
          </button>
        ) : null}
      </div>
    </div>
  );
}
