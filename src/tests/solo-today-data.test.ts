/**
 * Solo-mode "Today" command center data (getSoloTodayAppointments,
 * getSoloAttentionDigest) — see
 * src/app/(dashboard)/features/dashboard/solo-queries.ts and
 * claude/solo-clinic-futuristic-ai-redesign-proposal.md (project docs).
 *
 * Mocks every leaf dependency (tenant context, db, the two reused
 * dashboard/chair-setup helpers) rather than letting their real
 * implementations run, so this test never needs a generated Prisma client.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

const mockRequireTenantContext = vi.hoisted(() => vi.fn());
const mockAppointmentFindMany = vi.hoisted(() => vi.fn());
const mockRecallCount = vi.hoisted(() => vi.fn());
const mockTreatmentPlanCount = vi.hoisted(() => vi.fn());
const mockPatientCount = vi.hoisted(() => vi.fn());
const mockGetStoreDashboardStats = vi.hoisted(() => vi.fn());
const mockGetTodaySession = vi.hoisted(() => vi.fn());

vi.mock("@/lib/tenant/context", () => ({
  requireTenantContext: () => mockRequireTenantContext(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    appointment: { findMany: mockAppointmentFindMany },
    recall: { count: mockRecallCount },
    treatmentPlan: { count: mockTreatmentPlanCount },
    patient: { count: mockPatientCount },
  },
}));

vi.mock("@/app/(dashboard)/features/dashboard/queries", () => ({
  getStoreDashboardStats: (...args: unknown[]) => mockGetStoreDashboardStats(...args),
}));

vi.mock("@/app/(dashboard)/features/clinical/chair-setup-actions", () => ({
  getTodaySession: () => mockGetTodaySession(),
}));

beforeEach(() => {
  mockRequireTenantContext.mockReset().mockResolvedValue({ tenantId: "ten_1" });
  mockAppointmentFindMany.mockReset();
  mockRecallCount.mockReset().mockResolvedValue(0);
  mockTreatmentPlanCount.mockReset().mockResolvedValue(0);
  mockPatientCount.mockReset().mockResolvedValue(0);
  mockGetStoreDashboardStats.mockReset().mockResolvedValue({
    itemCount: 0,
    lowStockCount: 0,
    supplierCount: 0,
    expiringBatchCount: 0,
  });
  mockGetTodaySession.mockReset().mockResolvedValue(null);
});

describe("getSoloTodayAppointments", () => {
  it("maps today's non-deleted, non-block appointments with patient risk, tenant-scoped, and drops rows with no linked patient", async () => {
    const { getSoloTodayAppointments } = await import(
      "@/app/(dashboard)/features/dashboard/solo-queries"
    );

    mockAppointmentFindMany.mockResolvedValue([
      {
        id: "apt_1",
        title: "Checkup",
        status: "SCHEDULED",
        startTime: new Date("2026-12-06T09:00:00Z"),
        patient: { id: "pat_1", firstName: "Asha", lastName: "Rao", noShowRisk: "HIGH" },
      },
      {
        id: "apt_2",
        title: "Blocked slot leftover",
        status: "SCHEDULED",
        startTime: new Date("2026-12-06T10:00:00Z"),
        patient: null,
      },
    ]);

    const rows = await getSoloTodayAppointments();

    expect(mockAppointmentFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: "ten_1",
          deletedAt: null,
          isBlock: false,
        }),
      }),
    );
    expect(rows).toEqual([
      {
        id: "apt_1",
        title: "Checkup",
        status: "SCHEDULED",
        startTime: new Date("2026-12-06T09:00:00Z"),
        patientId: "pat_1",
        patientName: "Asha Rao",
        noShowRisk: "HIGH",
      },
    ]);
  });
});

describe("getSoloAttentionDigest", () => {
  it("combines overdue recalls, unaccepted plans, high churn risk, low stock and chair status, tenant-scoped", async () => {
    const { getSoloAttentionDigest } = await import(
      "@/app/(dashboard)/features/dashboard/solo-queries"
    );

    mockRecallCount.mockResolvedValue(3);
    mockTreatmentPlanCount.mockResolvedValue(1);
    mockPatientCount.mockResolvedValue(2);
    mockGetStoreDashboardStats.mockResolvedValue({
      itemCount: 50,
      lowStockCount: 4,
      supplierCount: 2,
      expiringBatchCount: 0,
    });
    mockGetTodaySession.mockResolvedValue({
      chairSetups: [{ readyAt: new Date() }, { readyAt: null }],
    });

    const digest = await getSoloAttentionDigest();

    expect(mockRecallCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: "ten_1",
          status: "PENDING",
          completedAt: null,
        }),
      }),
    );
    expect(mockTreatmentPlanCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: "ten_1", status: "PROPOSED" }),
      }),
    );
    expect(mockPatientCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: "ten_1", churnRisk: "HIGH" }),
      }),
    );
    expect(digest).toEqual({
      overdueRecallCount: 3,
      unacceptedPlanCount: 1,
      highChurnRiskCount: 2,
      lowStockCount: 4,
      chairStatus: "in_progress",
    });
  });

  it("reports chairStatus 'ready' only when every chair setup for the day is ready, and 'not_started' when no session exists yet", async () => {
    const { getSoloAttentionDigest } = await import(
      "@/app/(dashboard)/features/dashboard/solo-queries"
    );

    mockGetTodaySession.mockResolvedValueOnce({
      chairSetups: [{ readyAt: new Date() }, { readyAt: new Date() }],
    });
    let digest = await getSoloAttentionDigest();
    expect(digest.chairStatus).toBe("ready");

    mockGetTodaySession.mockResolvedValueOnce(null);
    digest = await getSoloAttentionDigest();
    expect(digest.chairStatus).toBe("not_started");
  });
});
