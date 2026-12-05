/**
 * F-11 (branch-scoped query audit): getAllDoctorAvailability's
 * `hasScheduleConfigured` flag is computed via a separate groupBy over
 * DoctorSchedule, independent of the per-doctor findDoctorSchedule() call
 * used to actually compute slots. Before this fix, that groupBy ignored
 * `branchId` entirely, so a doctor configured with a schedule only at
 * Branch A would still show "schedule configured" when viewing Branch B's
 * availability — even though the real per-day slot computation (which
 * does respect branchId, falling back to a tenant-wide schedule) would
 * correctly find nothing and report them as not working that day.
 *
 * This sandbox's generated @prisma/client is stale (network egress to run
 * `prisma generate` is blocked here), so mock @prisma/client directly
 * rather than via importOriginal — see other test files in this suite for
 * the same established pattern.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

const mockStaffMemberFindMany = vi.hoisted(() => vi.fn());
const mockDoctorScheduleGroupBy = vi.hoisted(() => vi.fn());
const mockDoctorScheduleFindFirst = vi.hoisted(() => vi.fn());
const mockDoctorScheduleExceptionFindFirst = vi.hoisted(() => vi.fn());
const mockTenantFindUnique = vi.hoisted(() => vi.fn());

vi.mock("@prisma/client", () => ({
  UserRole: new Proxy({}, { get: (_t, p) => p }),
  AuditAction: new Proxy({}, { get: (_t, p) => p }),
  SubscriptionPlan: new Proxy({}, { get: (_t, p) => p }),
  SubscriptionStatus: new Proxy({}, { get: (_t, p) => p }),
  TenantStatus: new Proxy({}, { get: (_t, p) => p }),
  Prisma: {},
}));

vi.mock("@/lib/db", () => ({
  db: {
    staffMember: { findMany: mockStaffMemberFindMany },
    doctorSchedule: {
      groupBy: mockDoctorScheduleGroupBy,
      findFirst: mockDoctorScheduleFindFirst,
    },
    doctorScheduleException: { findFirst: mockDoctorScheduleExceptionFindFirst },
    tenant: { findUnique: mockTenantFindUnique },
  },
}));

import { getAllDoctorAvailability } from "@/lib/appointments/availability";

describe("getAllDoctorAvailability — branch-aware hasScheduleConfigured (F-11)", () => {
  beforeEach(() => {
    mockStaffMemberFindMany.mockReset().mockResolvedValue([
      {
        id: "staff_1",
        firstName: "Jane",
        lastName: "Doe",
        role: "DOCTOR",
        doctor: { color: "#000", specialty: null },
      },
    ]);
    mockDoctorScheduleGroupBy.mockReset().mockResolvedValue([]);
    mockDoctorScheduleFindFirst.mockReset().mockResolvedValue(null);
    mockDoctorScheduleExceptionFindFirst.mockReset().mockResolvedValue(null);
    mockTenantFindUnique.mockReset().mockResolvedValue({ timezone: "UTC" });
  });

  it("scopes the groupBy to the given branch (with tenant-wide fallback) when a branchId is provided", async () => {
    await getAllDoctorAvailability({
      tenantId: "ten_1",
      date: "2026-01-05",
      durationMins: 30,
      branchId: "branch_a",
    });

    expect(mockDoctorScheduleGroupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: "ten_1",
          OR: [{ branchId: "branch_a" }, { branchId: null }],
        }),
      }),
    );
  });

  it("does not add a branch OR-filter when no branchId is given (unchanged tenant-wide behavior)", async () => {
    await getAllDoctorAvailability({
      tenantId: "ten_1",
      date: "2026-01-05",
      durationMins: 30,
    });

    const call = mockDoctorScheduleGroupBy.mock.calls[0]![0];
    expect(call.where).not.toHaveProperty("OR");
    expect(call.where).toEqual(
      expect.objectContaining({ tenantId: "ten_1" }),
    );
  });
});
