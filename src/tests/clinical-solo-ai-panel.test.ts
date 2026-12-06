/**
 * Solo-clinic presentation pass: the "AI treatment assistant" card on
 * /clinical (src/app/(dashboard)/clinical/clinical-client.tsx) should surface
 * the existing `aiSuggestTreatment` trigger at the top level — no tooth
 * selection required — only for solo clinics with a patient selected, and
 * must never appear for Enterprise. See
 * claude/solo-clinic-futuristic-ai-redesign-proposal.md (project docs), §5.2.
 *
 * Every child component and the actions module are mocked out as trivial
 * stubs: this test only asserts the presentational gating (isSolo +
 * patientId), not the chart/odontogram/notes internals, which have their
 * own coverage elsewhere.
 */
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const enumProxy = vi.hoisted(
  () => new Proxy({}, { get: (_target, prop) => prop }) as Record<string, string>,
);
vi.mock("@prisma/client", () => ({ ToothConditionType: enumProxy }));

vi.mock("@/app/(dashboard)/features/clinical/actions", () => ({
  createToothCondition: vi.fn(),
  deleteToothCondition: vi.fn(),
  generateSoapNote: vi.fn(),
  loadPatientChart: vi.fn(),
  aiSuggestTreatment: vi.fn(),
  saveSuggestedTreatmentPlan: vi.fn(),
  markToothMissing: vi.fn(),
  restoreToothStatus: vi.fn(),
}));

vi.mock("@/components/clinical/dental-chart", () => ({
  Odontogram: () => createElement("div", { "data-testid": "odontogram-stub" }),
}));
vi.mock("@/components/clinical/tooth-detail-panel", () => ({
  ToothDetailPanel: () => createElement("div", { "data-testid": "tooth-detail-stub" }),
}));
vi.mock("@/components/clinical/clinical-note-editor", () => ({
  ClinicalNoteEditor: () => createElement("div", { "data-testid": "note-editor-stub" }),
}));
vi.mock("@/components/clinical/treatment-suggestions-panel", () => ({
  TreatmentSuggestionsPanel: () =>
    createElement("div", { "data-testid": "treatment-suggestions-stub" }),
}));
vi.mock("@/components/clinical/chart-history-timeline", () => ({
  ChartHistoryTimeline: () => createElement("div", { "data-testid": "chart-history-stub" }),
}));
vi.mock("@/components/clinical/chart-export", () => ({
  ChartExportButton: () => createElement("div", { "data-testid": "chart-export-stub" }),
}));
vi.mock("@/components/clinical/procedure-visit-panel", () => ({
  ProcedureVisitPanel: () => createElement("div", { "data-testid": "procedure-visit-stub" }),
}));

afterEach(() => {
  cleanup();
});

async function renderClinical(overrides: Record<string, unknown> = {}) {
  const { ClinicalPageClient } = await import(
    "@/app/(dashboard)/clinical/clinical-client"
  );
  return render(
    createElement(ClinicalPageClient, {
      patients: [],
      procedures: [],
      initialChartData: {},
      templates: [],
      countryCode: "AE",
      selectedPatientId: "pat_1",
      canWriteClinical: true,
      ...overrides,
    }),
  );
}

describe("ClinicalPageClient solo AI treatment panel", () => {
  it("shows the top-level 'Suggest treatment plan' trigger for solo clinics with a patient selected", async () => {
    await renderClinical({ isSolo: true });
    expect(screen.getByText("AI treatment assistant")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Suggest treatment plan" }),
    ).toBeTruthy();
  });

  it("does not show it for Enterprise (isSolo=false, the default)", async () => {
    await renderClinical({ isSolo: false });
    expect(screen.queryByText("AI treatment assistant")).toBeNull();
  });

  it("does not show it when no patient is selected, even for solo", async () => {
    await renderClinical({ isSolo: true, selectedPatientId: undefined });
    expect(screen.queryByText("AI treatment assistant")).toBeNull();
  });

  it("does not show it for a read-only (non-writing) solo staff member", async () => {
    await renderClinical({ isSolo: true, canWriteClinical: false });
    expect(screen.queryByText("AI treatment assistant")).toBeNull();
  });
});
