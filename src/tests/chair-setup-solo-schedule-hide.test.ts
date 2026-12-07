/**
 * Solo §5.2: Chair & Tray (chair-setup) solo-weighted presentation. A
 * one-doctor, one-chair solo practice has no doctor-to-chair assignment to
 * manage -- the sole practitioner is obviously the one at the only chair
 * every day. ChairSetupClient
 * (src/app/(dashboard)/clinical/chair-setup/chair-setup-client.tsx) hides
 * the "Doctor-Chair Schedule" tab for solo tenants with at most one doctor
 * on staff, and the chair cards (ChairCard,
 * src/components/chair-setup/chair-card.tsx) stop showing the "No doctor
 * assigned today" warning in that case -- that warning would otherwise be
 * permanently (and misleadingly) shown, since this page's `doctors` list
 * only includes DOCTOR/DENTIST/HYGIENIST roles and a solo practice's owner
 * is typically the OWNER role.
 *
 * Guarded on doctor count, not isSolo alone, so a solo-type tenant that
 * genuinely has more than one doctor on staff still gets the full
 * scheduling tools and the normal empty-state warning -- mirrors the
 * booking-flow single-doctor auto-select's defensive fallback.
 *
 * See claude/solo-clinic-futuristic-ai-redesign-proposal.md (project docs), §5.2.
 */
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("@/app/(dashboard)/features/clinical/chair-setup-actions", () => ({
  openDaySession: vi.fn(),
  closeDaySession: vi.fn(),
  assignDoctorToChair: vi.fn(),
  removeDoctorChairAssignment: vi.fn(),
  createTrayTemplate: vi.fn(),
  updateTrayTemplate: vi.fn(),
  deleteTrayTemplate: vi.fn(),
  setupChairForDay: vi.fn(),
  returnChairItems: vi.fn(),
  getChairDaySummary: vi.fn(),
  updateChair: vi.fn(),
  toggleChairPrepItem: vi.fn(),
  setChairPrepReady: vi.fn(),
  getTraySuggestionForChair: vi.fn(),
}));

// Heavy/unrelated sub-screens have their own coverage elsewhere (or none
// yet); stub them out so this test only exercises the Overview tab and the
// Doctor-Chair Schedule tab's presence, which is what this change touches.
// ChairCard and DayStatusBar are deliberately NOT mocked -- they're the
// actual presentational surface being asserted on.
vi.mock("@/components/chair-setup/schedule-table", () => ({
  ScheduleTable: () =>
    createElement("div", { "data-testid": "schedule-table-stub" }),
}));
vi.mock("@/components/chair-setup/appointment-schedule-table", () => ({
  AppointmentScheduleTable: () =>
    createElement("div", { "data-testid": "appt-schedule-table-stub" }),
}));
vi.mock("@/components/chair-setup/tray-setup-accordion", () => ({
  TraySetupAccordion: () =>
    createElement("div", { "data-testid": "tray-setup-accordion-stub" }),
}));
vi.mock("@/components/chair-setup/template-cards", () => ({
  TemplateCards: () =>
    createElement("div", { "data-testid": "template-cards-stub" }),
}));
vi.mock("@/components/chair-setup/tray-setup-modal", () => ({
  TraySetupModal: () => null,
}));
vi.mock("@/components/chair-setup/template-form-dialog", () => ({
  TemplateFormDialog: () => null,
}));
vi.mock("@/components/chair-setup/chair-manage-panel", () => ({
  ChairManagePanel: () => null,
}));

afterEach(() => {
  cleanup();
});

const chair1 = {
  id: "chair_1",
  name: "Chair 1",
  number: 1,
  branchId: "branch_1",
  chairType: "GENERAL",
  roomName: "Room A",
  colorCode: "#0ea5e9",
  equipment: [] as string[],
  status: "ACTIVE",
};

const doctor1 = { id: "doc_1", firstName: "Alex", lastName: "Smith", role: "DOCTOR" };
const doctor2 = { id: "doc_2", firstName: "Jamie", lastName: "Lee", role: "DOCTOR" };

async function renderChairSetup(overrides: Record<string, unknown> = {}) {
  const { default: ChairSetupClient } = await import(
    "@/app/(dashboard)/clinical/chair-setup/chair-setup-client"
  );
  return render(
    createElement(ChairSetupClient, {
      session: null,
      templates: [],
      doctorSchedules: [],
      appointmentSchedule: [],
      chairs: [chair1],
      doctors: [],
      inventoryItems: [],
      apptStatsByChair: {},
      today: "2026-12-07",
      userRole: "OWNER",
      currency: "AED",
      countryCode: "AE",
      ...overrides,
    }),
  );
}

describe("ChairSetupClient solo doctor-chair schedule hiding", () => {
  it("hides the Doctor-Chair Schedule tab and the unassigned-doctor warning for solo with at most one doctor", async () => {
    await renderChairSetup({ isSolo: true, doctors: [doctor1] });

    expect(
      screen.queryByRole("tab", { name: "Doctor-Chair Schedule" }),
    ).toBeNull();
    expect(screen.queryByText("No doctor assigned today")).toBeNull();
  });

  it("hides it for solo with zero doctors on staff too", async () => {
    await renderChairSetup({ isSolo: true, doctors: [] });

    expect(
      screen.queryByRole("tab", { name: "Doctor-Chair Schedule" }),
    ).toBeNull();
    expect(screen.queryByText("No doctor assigned today")).toBeNull();
  });

  it("keeps the full schedule tab and warning for Enterprise (isSolo=false, the default)", async () => {
    await renderChairSetup({ doctors: [doctor1] });

    expect(
      screen.getByRole("tab", { name: "Doctor-Chair Schedule" }),
    ).toBeTruthy();
    expect(screen.getByText("No doctor assigned today")).toBeTruthy();
  });

  it("falls back to the full schedule tab + warning for a solo-type tenant that genuinely has more than one doctor", async () => {
    await renderChairSetup({ isSolo: true, doctors: [doctor1, doctor2] });

    expect(
      screen.getByRole("tab", { name: "Doctor-Chair Schedule" }),
    ).toBeTruthy();
    expect(screen.getByText("No doctor assigned today")).toBeTruthy();
  });
});
