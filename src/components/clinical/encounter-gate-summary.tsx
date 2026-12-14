"use client";

import type { GateSummary, GateReasons } from "@/lib/encounter/types";
import { GateStatusChip, type GateChipStatus } from "@/components/clinical/gate-status-chip";

export function EncounterGateSummary({
  gates,
  reasons,
  footer,
  className,
  insuranceOverridden,
}: {
  gates: GateSummary;
  /** Optional "why" text per gate - display only, see lib/encounter/gate-enforcement.ts. */
  reasons?: GateReasons;
  footer?: React.ReactNode;
  className?: string;
  insuranceOverridden?: boolean;
}) {
  const insuranceStatus: GateChipStatus =
    gates.insurance === "cleared" && insuranceOverridden
      ? "overridden"
      : gates.insurance;

  return (
    <section className={className ?? "space-y-3"}>
      <h2 className="text-sm font-medium uppercase tracking-[0.12em] text-muted-foreground">
        Gate summary
      </h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <GateStatusChip label="Risk" status={gates.risk} reason={reasons?.risk} />
        <GateStatusChip label="Consent" status={gates.consent} reason={reasons?.consent} />
        <GateStatusChip
          label="Insurance"
          status={insuranceStatus}
          reason={insuranceStatus === "overridden" ? undefined : reasons?.insurance}
        />
        <GateStatusChip
          label="Sterilization"
          status={gates.sterilization}
          reason={reasons?.sterilization}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Sterilization clears per procedure line — use the Sterilize button under
        Procedures below, not here.
      </p>
      {footer}
    </section>
  );
}
