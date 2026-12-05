/**
 * F-12 (CRM consent filtering): getTargetPatients must exclude any patient
 * with Patient.marketingOptOut = true from every audience, including the
 * OVERDUE_RECALL path which builds its list from Recall rows rather than
 * querying Patient directly (so it can't rely on the shared `base` filter).
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

// This sandbox's generated @prisma/client is stale (network egress to run
// `prisma generate` is blocked here — see engagement notes), so importing
// @/lib/tenant/context for real pulls in tenant provisioning code that
// crashes at module-load time on a missing UserRole enum member, well
// before any test runs. None of that is exercised by this test, so we
// mock @/lib/tenant/context directly (no importOriginal) instead of
// pulling in the real module graph.
const mockRequireTenantContext = vi.hoisted(() => vi.fn());
const mockPatientFindMany = vi.hoisted(() => vi.fn());
const mockRecallFindMany = vi.hoisted(() => vi.fn());
const enumProxy = vi.hoisted(
  () => new Proxy({}, { get: (_target, prop) => prop }) as Record<string, string>,
);

vi.mock("@/lib/tenant/context", () => ({
  requireTenantContext: () => mockRequireTenantContext(),
}));

vi.mock("@prisma/client", () => ({
  UserRole: enumProxy,
  AuditAction: enumProxy,
  SubscriptionPlan: enumProxy,
  SubscriptionStatus: enumProxy,
  TenantStatus: enumProxy,
  CampaignChannel: enumProxy,
  CampaignStatus: enumProxy,
  Prisma: {},
}));

vi.mock("@/lib/db", () => ({
  db: {
    patient: { findMany: mockPatientFindMany },
    recall: { findMany: mockRecallFindMany },
  },
}));

import { getTargetPatients } from "@/app/(dashboard)/features/crm/actions";

describe("getTargetPatients — marketing opt-out filtering (F-12)", () => {
  beforeEach(() => {
    mockRequireTenantContext.mockReset();
    mockPatientFindMany.mockReset();
    mockRecallFindMany.mockReset();
    mockRequireTenantContext.mockResolvedValue({ tenantId: "ten_1" });
  });

  it("ALL_PATIENTS: filters marketingOptOut: false into the Patient query itself", async () => {
    mockPatientFindMany.mockResolvedValue([]);
    await getTargetPatients("ALL_PATIENTS");
    expect(mockPatientFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: "ten_1",
          deletedAt: null,
          marketingOptOut: false,
        }),
      }),
    );
  });

  it("ACTIVE_PATIENTS and INACTIVE also push marketingOptOut: false down to the query", async () => {
    mockPatientFindMany.mockResolvedValue([]);
    await getTargetPatients("ACTIVE_PATIENTS");
    await getTargetPatients("INACTIVE");
    for (const call of mockPatientFindMany.mock.calls) {
      expect(call[0].where).toEqual(
        expect.objectContaining({ marketingOptOut: false }),
      );
    }
  });

  it("OVERDUE_RECALL: excludes an opted-out patient even though this path never touches `base`", async () => {
    mockRecallFindMany.mockResolvedValue([
      {
        patient: {
          id: "pat_optout",
          email: "optout@example.com",
          deletedAt: null,
          marketingOptOut: true,
        },
      },
      {
        patient: {
          id: "pat_ok",
          email: "ok@example.com",
          deletedAt: null,
          marketingOptOut: false,
        },
      },
    ]);
    const result = await getTargetPatients("OVERDUE_RECALL");
    expect(result.map((p) => p.id)).toEqual(["pat_ok"]);
  });

  it("OVERDUE_RECALL: still de-dupes and drops emailless/deleted patients alongside the new opt-out check", async () => {
    mockRecallFindMany.mockResolvedValue([
      {
        patient: {
          id: "pat_1",
          email: null,
          deletedAt: null,
          marketingOptOut: false,
        },
      },
      {
        patient: {
          id: "pat_2",
          email: "x@example.com",
          deletedAt: new Date(),
          marketingOptOut: false,
        },
      },
      {
        patient: {
          id: "pat_3",
          email: "dup@example.com",
          deletedAt: null,
          marketingOptOut: false,
        },
      },
      {
        patient: {
          id: "pat_3",
          email: "dup@example.com",
          deletedAt: null,
          marketingOptOut: false,
        },
      },
    ]);
    const result = await getTargetPatients("OVERDUE_RECALL");
    expect(result.map((p) => p.id)).toEqual(["pat_3"]);
  });
});
