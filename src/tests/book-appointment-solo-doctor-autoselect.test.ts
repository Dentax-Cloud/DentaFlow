/**
 * Solo §5.2: appointment booking flow. A one-doctor solo practice has
 * nothing to meaningfully "select" on step 3 -- once availability loads down
 * to exactly one bookable doctor, BookAppointmentClient
 * (src/app/(dashboard)/appointments/book/book-appointment-client.tsx) should
 * auto-select that doctor and show a compact read-only "Provider" summary
 * instead of the clickable doctor-card list, with the step heading/label
 * shortened to "Select Date". Enterprise (isSolo=false) always keeps the
 * full picker regardless of doctor count, and a solo tenant whose single
 * doctor isn't actually bookable today (no schedule / not working / fully
 * booked) must still fall back to the normal list with its existing status
 * messaging -- never auto-select someone who can't actually take the booking.
 *
 * See claude/solo-clinic-futuristic-ai-redesign-proposal.md (project docs), §5.2.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const mockGetDoctorsWithAvailability = vi.hoisted(() => vi.fn());
const mockGetSlotsForDoctor = vi.hoisted(() => vi.fn());
const mockBookAppointment = vi.hoisted(() => vi.fn());

vi.mock(
  "@/app/(dashboard)/features/appointments/appointment-booking-actions",
  () => ({
    getDoctorsWithAvailability: (...a: unknown[]) =>
      mockGetDoctorsWithAvailability(...a),
    getSlotsForDoctor: (...a: unknown[]) => mockGetSlotsForDoctor(...a),
    bookAppointment: (...a: unknown[]) => mockBookAppointment(...a),
  }),
);

// The patient picker's own search/quick-register internals have their own
// coverage elsewhere; stub it down to a single button that reports a fixed
// patient, since this test only cares about the step-3 doctor presentation.
vi.mock("@/components/patients/patient-search-picker", () => ({
  PatientSearchPicker: (props: {
    onSelect: (patient: Record<string, unknown>) => void;
  }) =>
    createElement(
      "button",
      {
        type: "button",
        onClick: () =>
          props.onSelect({
            id: "pat_1",
            firstName: "Jane",
            lastName: "Doe",
            patientId: "P-1",
            patientNumber: "1001",
            phone: "+1000000",
            allergies: [],
            insuranceProvider: null,
          }),
      },
      "Pick Test Patient",
    ),
}));

const availableDoctor = {
  doctorId: "doc_1",
  doctorName: "Dr Alex Smith",
  specialization: "General Dentistry",
  calendarColor: "#336699",
  hasScheduleConfigured: true,
  isWorkingToday: true,
  availableSlots: 5,
  nextSlot: "09:00",
};

const unavailableDoctor = {
  ...availableDoctor,
  isWorkingToday: false,
  availableSlots: 0,
  nextSlot: null,
};

beforeEach(() => {
  mockGetDoctorsWithAvailability.mockReset().mockResolvedValue([]);
  mockGetSlotsForDoctor.mockReset().mockResolvedValue([]);
  mockBookAppointment.mockReset();
});

afterEach(() => {
  cleanup();
});

async function renderAtStep3(
  isSolo: boolean,
  doctors: Record<string, unknown>[],
) {
  mockGetDoctorsWithAvailability.mockResolvedValue(doctors);

  const { default: BookAppointmentClient } = await import(
    "@/app/(dashboard)/appointments/book/book-appointment-client"
  );

  const utils = render(
    createElement(BookAppointmentClient, {
      procedures: [],
      branches: [{ id: "b1", name: "Main" }],
      isSolo,
    }),
  );

  fireEvent.click(screen.getByText("Pick Test Patient"));
  fireEvent.click(screen.getByText("Continue →"));
  fireEvent.click(screen.getByText("General Consultation (procedure TBD)"));
  fireEvent.click(screen.getByText("Continue →"));

  const dateInput = utils.container.querySelector(
    'input[type="date"]',
  ) as HTMLInputElement;
  fireEvent.change(dateInput, { target: { value: "2026-12-10" } });

  await waitFor(() => expect(mockGetDoctorsWithAvailability).toHaveBeenCalled());

  return utils;
}

describe("BookAppointmentClient solo single-doctor auto-select", () => {
  it("auto-selects the doctor and shows a compact Provider summary for solo with exactly one bookable doctor", async () => {
    await renderAtStep3(true, [availableDoctor]);

    await waitFor(() =>
      expect(screen.getByText("Dr Alex Smith")).toBeTruthy(),
    );

    expect(
      screen.getByRole("heading", { name: "Select Date" }),
    ).toBeTruthy();
    expect(screen.getByText("Provider")).toBeTruthy();
    expect(screen.queryByText("Select Doctor")).toBeNull();

    const continueButton = screen.getByText(
      "Continue →",
    ) as HTMLButtonElement;
    await waitFor(() => expect(continueButton.disabled).toBe(false));
  });

  it("falls back to the full picker when the solo tenant's single doctor isn't actually bookable today", async () => {
    await renderAtStep3(true, [unavailableDoctor]);

    await waitFor(() =>
      expect(screen.getByText("Select Doctor")).toBeTruthy(),
    );

    expect(
      screen.getByRole("heading", { name: "Select Doctor & Date" }),
    ).toBeTruthy();
    expect(screen.queryByText("Provider")).toBeNull();
    expect(screen.getByText("Not working today")).toBeTruthy();

    const continueButton = screen.getByText(
      "Continue →",
    ) as HTMLButtonElement;
    expect(continueButton.disabled).toBe(true);
  });

  it("always shows the full picker for Enterprise (isSolo=false), even with exactly one available doctor", async () => {
    await renderAtStep3(false, [availableDoctor]);

    await waitFor(() =>
      expect(screen.getByText("Dr Alex Smith")).toBeTruthy(),
    );

    expect(
      screen.getByRole("heading", { name: "Select Doctor & Date" }),
    ).toBeTruthy();
    expect(screen.getByText("Select Doctor")).toBeTruthy();
    expect(screen.queryByText("Provider")).toBeNull();

    // Not auto-selected: Continue stays disabled until the card is clicked.
    const continueButton = screen.getByText(
      "Continue →",
    ) as HTMLButtonElement;
    expect(continueButton.disabled).toBe(true);

    fireEvent.click(screen.getByText("Dr Alex Smith"));
    await waitFor(() => expect(continueButton.disabled).toBe(false));
  });
});
