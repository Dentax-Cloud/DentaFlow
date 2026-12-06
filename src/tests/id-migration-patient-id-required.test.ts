/**
 * F-10 (finalize Patient.patientId as required + per-tenant unique):
 * confirms the two call sites that used to filter on `patientId: null` /
 * `patientId: { not: null }` were updated correctly once that filter is no
 * longer expressible against a required column, and that the dead
 * patient-backfill loop in `assignCodestoExistingTenant` is really gone
 * (not just hidden) rather than silently still running against patients
 * that, post-migration, can never have a null patientId anyway.
 *
 * Mocks @prisma/client directly (not importOriginal) per this suite's
 * established workaround for the stale generated client in this sandbox.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

const enumProxy = vi.hoisted(
  () => new Proxy({}, { get: (_target, prop) => prop }) as Record<string, string>,
);
vi.mock("@prisma/client", () => ({
  UserRole: enumProxy,
  AuditAction: enumProxy,
  SubscriptionPlan: enumProxy,
  SubscriptionStatus: enumProxy,
  TenantStatus: enumProxy,
  Prisma: {},
}));

const mockRequireTenantContext = vi.hoisted(() => vi.fn());
const mockTenantFindUnique = vi.hoisted(() => vi.fn());
const mockTenantUpdate = vi.hoisted(() => vi.fn());
const mockBranchUpdate = vi.hoisted(() => vi.fn());
const mockBranchCount = vi.hoisted(() => vi.fn());
const mockBranchCountForStatus = vi.hoisted(() => vi.fn());
const mockPatientCount = vi.hoisted(() => vi.fn());
const mockPatientFindMany = vi.hoisted(() => vi.fn());
const mockPatientUpdate = vi.hoisted(() => vi.fn());

vi.mock("@/lib/tenant/context", () => ({
  requireTenantContext: () => mockRequireTenantContext(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    tenant: { findUnique: mockTenantFindUnique, update: mockTenantUpdate },
    branch: { update: mockBranchUpdate, count: mockBranchCount },
    patient: {
      count: mockPatientCount,
      findMany: mockPatientFindMany,
      update: mockPatientUpdate,
    },
  },
}));

describe("F-10: getIdMigrationStatus always reports 0 pending now that patientId is required", () => {
  beforeEach(() => {
    mockRequireTenantContext.mockReset().mockResolvedValue({ tenantId: "ten_1" });
    mockTenantFindUnique
      .mockReset()
      .mockResolvedValue({ tenantCode: "AE-0001-ABC", globalTenantId: "TEN-x", countryCode: "AE" });
    mockBranchCountForStatus.mockReset();
    mockPatientCount.mockReset().mockResolvedValue(42);
  });

  it("reports patientsPending: 0 and patientsWithId === patientsTotal, with no query for patientId: { not: null }", async () => {
    const { getIdMigrationStatus } = await import(
      "@/app/(dashboard)/features/admin/id-migration-actions"
    );

    mockBranchCount
      .mockReset()
      .mockResolvedValueOnce(2) // branchesTotal
      .mockResolvedValueOnce(2); // branchesWithCode

    const status = await getIdMigrationStatus();

    expect(status.patientsTotal).toBe(42);
    expect(status.patientsWithId).toBe(42);
    expect(status.patientsPending).toBe(0);
    // Only one patient count call now (the total) -- no second count for
    // "with id", since that's no longer a meaningful/expressible query.
    expect(mockPatientCount).toHaveBeenCalledTimes(1);
  });
});

describe("F-10: assignCodestoExistingTenant no longer touches Patient rows", () => {
  beforeEach(() => {
    mockTenantFindUnique.mockReset();
    mockTenantUpdate.mockReset();
    mockBranchUpdate.mockReset();
    mockPatientFindMany.mockReset();
    mockPatientUpdate.mockReset();
  });

  it("returns patientsUpdated: 0 and never calls patient.findMany/update", async () => {
    const { assignCodestoExistingTenant } = await import("@/lib/ids/generate-ids");

    mockTenantFindUnique.mockResolvedValue({
      id: "ten_1",
      tenantCode: "AE-0001-ABC",
      globalTenantId: "TEN-x",
      countryCode: "AE",
      city: "Dubai",
      branches: [],
    });

    const result = await assignCodestoExistingTenant("ten_1");

    expect(result.patientsUpdated).toBe(0);
    expect(mockPatientFindMany).not.toHaveBeenCalled();
    expect(mockPatientUpdate).not.toHaveBeenCalled();
    // tenantCode/globalTenantId already set, so no tenant.update needed
    // for a tenant that was fully provisioned already.
    expect(mockTenantUpdate).not.toHaveBeenCalled();
  });
});
