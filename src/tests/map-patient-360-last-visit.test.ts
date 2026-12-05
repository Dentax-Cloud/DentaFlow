import { describe, expect, it } from "vitest";
import { mapPatientTo360Profile, type PatientWith360 } from "@/app/(dashboard)/patients/[id]/map-patient-360";

// Regression test for a confirmed product-audit finding: a patient who was
// actually seen (an appointment invoiced directly from chairside, which sets
// status: "INVOICED" without going through completeVisit()'s lastVisitAt
// update) must never show "No visits yet" just because the denormalized
// patient.lastVisitAt field was never written.
function basePatient(overrides: Partial<PatientWith360>): PatientWith360 {
  return {
    id: "patient-1",
    patientId: "P-0001",
    patientNumber: "P-0001",
    firstName: "Jane",
    lastName: "Doe",
    createdAt: new Date("2024-01-01T00:00:00Z"),
    teeth: [],
    recalls: [],
    appointments: [],
    treatmentPlans: [],
    invoices: [],
    clinicalNotes: [],
    attachments: [],
    customFieldValues: [],
    lastVisitAt: null,
    derivedLastVisitAt: null,
    ...overrides,
  } as unknown as PatientWith360;
}

describe("mapPatientTo360Profile — last-visit reconciliation", () => {
  it("surfaces the derived last-visit date even when lastVisitAt was never written", () => {
    const invoicedVisitDate = new Date("2026-03-10T09:00:00Z");
    const profile = mapPatientTo360Profile(
      basePatient({
        lastVisitAt: null, // completeVisit() was bypassed for this appointment
        derivedLastVisitAt: invoicedVisitDate,
      }),
    );
    expect(profile.lastVisitAt).toBe(invoicedVisitDate.toISOString());
  });

  it("falls back to the denormalized lastVisitAt when no derived date is available", () => {
    const completedVisitDate = new Date("2026-02-01T09:00:00Z");
    const profile = mapPatientTo360Profile(
      basePatient({
        lastVisitAt: completedVisitDate,
        derivedLastVisitAt: null,
      }),
    );
    expect(profile.lastVisitAt).toBe(completedVisitDate.toISOString());
  });

  it("reports no visit when neither source has one, so the UI correctly shows 'No visits yet'", () => {
    const profile = mapPatientTo360Profile(
      basePatient({ lastVisitAt: null, derivedLastVisitAt: null }),
    );
    expect(profile.lastVisitAt).toBeUndefined();
  });
});
