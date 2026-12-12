import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { EncounterGateSummary } from "@/components/clinical/encounter-gate-summary";
import type { GateSummary } from "@/lib/encounter/types";

afterEach(() => {
  cleanup();
});

const baseGates: GateSummary = {
  risk: "cleared",
  consent: "cleared",
  insurance: "cleared",
  sterilization: "pending",
};

describe("EncounterGateSummary", () => {
  it("renders each gate chip with its own underlying status", () => {
    const gates: GateSummary = {
      risk: "cleared",
      consent: "blocked",
      insurance: "pending",
      sterilization: "unknown",
    };
    render(createElement(EncounterGateSummary, { gates }));

    // Each chip's visible status text must match the gate it was given —
    // this is what would catch a chip silently drifting from the data.
    expect(screen.getByText("Risk").nextSibling?.textContent).toMatch(/CLEARED/i);
    expect(screen.getByText("Consent").nextSibling?.textContent).toMatch(/BLOCKED/i);
    expect(screen.getByText("Insurance").nextSibling?.textContent).toMatch(/PENDING/i);
    expect(screen.getByText("Sterilization").nextSibling?.textContent).toMatch(/UNKNOWN/i);
  });

  it("shows overridden when the underlying insurance gate is actually cleared and an override was applied", () => {
    render(
      createElement(EncounterGateSummary, {
        gates: { ...baseGates, insurance: "cleared" },
        insuranceOverridden: true,
      }),
    );
    expect(screen.getByText("Insurance").nextSibling?.textContent).toMatch(/OVERRIDDEN/i);
  });

  it("still shows blocked when override is set but the underlying gate is not actually cleared (regression)", () => {
    render(
      createElement(EncounterGateSummary, {
        gates: { ...baseGates, insurance: "blocked" },
        insuranceOverridden: true,
      }),
    );
    const text = screen.getByText("Insurance").nextSibling?.textContent;
    expect(text).toMatch(/BLOCKED/i);
    expect(text).not.toMatch(/OVERRIDDEN/i);
  });

  it.each([
    ["cleared"],
    ["pending"],
    ["blocked"],
    ["unknown"],
  ] as const)(
    "always shows the per-procedure-line sterilization explainer, regardless of chip status (%s) — item #3",
    (sterilization) => {
      render(
        createElement(EncounterGateSummary, {
          gates: { ...baseGates, sterilization },
        }),
      );

      const explainer = screen.getByText(
        /Sterilization clears per procedure line/i,
      );
      expect(explainer).toBeTruthy();
      // Must not read as a Gates-stage action/blocker — it points at the
      // real, currently visible stage label ("Procedures", per
      // spine-stage-nav.tsx STAGE_LABELS) and names the actual control
      // (the "Sterilize" button), not an invented/old section name.
      expect(explainer.textContent).toMatch(/Procedures/i);
      expect(explainer.textContent).toMatch(/Sterilize/i);
      expect(explainer.textContent).not.toMatch(/blocker|blocked here|required here/i);
    },
  );
});
