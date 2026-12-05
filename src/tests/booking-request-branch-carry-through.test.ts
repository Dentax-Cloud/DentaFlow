/**
 * F-11 (branch-scoped query audit): confirming a booking request creates a
 * real Appointment, but BookingRequest.branchId was never copied onto it —
 * silently dropping the branch association that field exists to carry,
 * even though it's currently always null (no branch-selection step exists
 * yet in either booking flow). Carrying it through keeps this correct and
 * forward-compatible once one is added, rather than a trap waiting to be
 * rediscovered later.
 *
 * Mocks @prisma/client directly (not importOriginal) per this suite's
 * established workaround for the stale generated client in this sandbox.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

const mockRequireRouteAccess = vi.hoisted(() => vi.fn());
const mockBookingRequestFindFirst = vi.hoisted(() => vi.fn());
const mockBookingRequestUpdate = vi.hoisted(() => vi.fn());
const mockAppointmentCreate = vi.hoisted(() => vi.fn());
const mockSendMail = vi.hoisted(() => vi.fn());

vi.mock("@prisma/client", () => ({
  UserRole: new Proxy({}, { get: (_t, p) => p }),
  AuditAction: new Proxy({}, { get: (_t, p) => p }),
  SubscriptionPlan: new Proxy({}, { get: (_t, p) => p }),
  SubscriptionStatus: new Proxy({}, { get: (_t, p) => p }),
  TenantStatus: new Proxy({}, { get: (_t, p) => p }),
  Prisma: {},
}));

vi.mock("@/lib/rbac/require-route-access", () => ({
  requireRouteAccess: () => mockRequireRouteAccess(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    bookingRequest: {
      findFirst: mockBookingRequestFindFirst,
      update: mockBookingRequestUpdate,
    },
    appointment: { create: mockAppointmentCreate },
  },
}));

vi.mock("@/lib/mail", () => ({ sendMail: mockSendMail }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { confirmBookingRequest } from "@/app/(dashboard)/appointments/booking-requests/actions";

describe("confirmBookingRequest — carries branchId through to the created appointment (F-11)", () => {
  beforeEach(() => {
    mockRequireRouteAccess.mockReset().mockResolvedValue({
      tenant: { id: "ten_1", name: "Test Clinic", timezone: "UTC" },
    });
    mockBookingRequestFindFirst.mockReset().mockResolvedValue({
      id: "book_1",
      patientId: "pat_1",
      doctorId: "doc_1",
      branchId: "branch_a",
      requestedDate: "2026-01-05",
      requestedTime: "09:00",
      durationMins: 30,
      notes: null,
      patient: { firstName: "Jane", lastName: "Doe", email: "jane@example.com" },
      portalAccount: { email: null },
    });
    mockAppointmentCreate.mockReset().mockResolvedValue({ id: "appt_1" });
    mockBookingRequestUpdate.mockReset().mockResolvedValue({});
    mockSendMail.mockReset().mockResolvedValue(true);
  });

  it("passes the booking's branchId onto the new appointment", async () => {
    await confirmBookingRequest("book_1");

    expect(mockAppointmentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ branchId: "branch_a" }),
      }),
    );
  });

  it("passes branchId through as null when the booking has none (today's default — no branch-selection step exists yet)", async () => {
    mockBookingRequestFindFirst.mockResolvedValue({
      id: "book_1",
      patientId: "pat_1",
      doctorId: "doc_1",
      branchId: null,
      requestedDate: "2026-01-05",
      requestedTime: "09:00",
      durationMins: 30,
      notes: null,
      patient: { firstName: "Jane", lastName: "Doe", email: "jane@example.com" },
      portalAccount: { email: null },
    });

    await confirmBookingRequest("book_1");

    expect(mockAppointmentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ branchId: null }),
      }),
    );
  });
});
