/**
 * F-12 (CRM scheduled-dispatch worker): executeCampaignSend is the shared
 * dispatch logic used both by the manual "Send now" action and by the
 * worker's scheduled-dispatch job. These tests cover the part that's new
 * for this fix: the atomic claim (so a manual click and a worker poll
 * racing on the same campaign can't double-send), the plan-feature check
 * (needed since the worker path never goes through requireCrmPlan), and
 * that per-recipient send failures are still tracked rather than aborting
 * the whole send — all independent of any particular caller.
 *
 * This sandbox's generated @prisma/client is stale (network egress to run
 * `prisma generate` is blocked here), so importing anything in this file's
 * transitive graph that references a Prisma enum at module scope (e.g.
 * @/lib/features/gate's `BLOCKED_STATUSES: SubscriptionStatus[] = [...]`)
 * crashes at import time. Mocking @prisma/client directly (never via
 * importOriginal) with a Proxy that returns the accessed property name as
 * its own value sidesteps this without touching production code.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

const mockTenantFindUnique = vi.hoisted(() => vi.fn());
const mockCampaignUpdateMany = vi.hoisted(() => vi.fn());
const mockCampaignFindFirst = vi.hoisted(() => vi.fn());
const mockCampaignUpdate = vi.hoisted(() => vi.fn());
const mockPatientFindMany = vi.hoisted(() => vi.fn());
const mockRecallFindMany = vi.hoisted(() => vi.fn());
const mockCommunicationLogCreate = vi.hoisted(() => vi.fn());
const mockSendMail = vi.hoisted(() => vi.fn());

const enumProxy = vi.hoisted(
  () => new Proxy({}, { get: (_target, prop) => prop }) as Record<string, string>,
);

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
    tenant: { findUnique: mockTenantFindUnique },
    campaign: {
      updateMany: mockCampaignUpdateMany,
      findFirst: mockCampaignFindFirst,
      update: mockCampaignUpdate,
    },
    patient: { findMany: mockPatientFindMany },
    recall: { findMany: mockRecallFindMany },
    communicationLog: { create: mockCommunicationLogCreate },
  },
}));

vi.mock("@/lib/mail", () => ({
  sendMail: mockSendMail,
}));

import {
  executeCampaignSend,
  CampaignDispatchSkippedError,
} from "@/lib/crm/campaign-dispatch";

const PROFESSIONAL_TENANT = { id: "ten_1", subscriptionPlan: "PROFESSIONAL" };
const STARTER_TENANT = { id: "ten_2", subscriptionPlan: "STARTER" }; // crm: false

describe("executeCampaignSend (F-12)", () => {
  beforeEach(() => {
    mockTenantFindUnique.mockReset();
    mockCampaignUpdateMany.mockReset();
    mockCampaignFindFirst.mockReset();
    mockCampaignUpdate.mockReset();
    mockPatientFindMany.mockReset();
    mockRecallFindMany.mockReset();
    mockCommunicationLogCreate.mockReset().mockResolvedValue({});
    mockSendMail.mockReset();
  });

  it("claims a DRAFT/SCHEDULED campaign, sends to every recipient, and finalizes as COMPLETED", async () => {
    mockTenantFindUnique.mockResolvedValue(PROFESSIONAL_TENANT);
    mockCampaignUpdateMany.mockResolvedValue({ count: 1 });
    mockCampaignFindFirst.mockResolvedValue({
      id: "camp_1",
      tenantId: "ten_1",
      channel: "EMAIL",
      subject: "Hello",
      name: "Spring campaign",
      body: "Come in for a cleaning",
      targetAudience: "ALL_PATIENTS",
    });
    mockPatientFindMany.mockResolvedValue([
      { id: "pat_1", email: "a@example.com" },
      { id: "pat_2", email: "b@example.com" },
    ]);
    mockSendMail.mockResolvedValue(true);
    mockCampaignUpdate.mockResolvedValue({});

    const result = await executeCampaignSend("ten_1", "camp_1");

    expect(mockCampaignUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "camp_1",
          tenantId: "ten_1",
          status: { in: ["DRAFT", "SCHEDULED"] },
        }),
        data: { status: "RUNNING" },
      }),
    );
    expect(mockSendMail).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ sent: 2, failed: 0, failures: [], total: 2 });
    expect(mockCampaignUpdate).toHaveBeenCalledWith({
      where: { id: "camp_1" },
      data: expect.objectContaining({
        status: "COMPLETED",
        sentCount: 2,
        recipientCount: 2,
      }),
    });
  });

  it("tracks a per-recipient send failure instead of aborting the whole send", async () => {
    mockTenantFindUnique.mockResolvedValue(PROFESSIONAL_TENANT);
    mockCampaignUpdateMany.mockResolvedValue({ count: 1 });
    mockCampaignFindFirst.mockResolvedValue({
      id: "camp_1",
      tenantId: "ten_1",
      channel: "EMAIL",
      name: "Spring campaign",
      body: "Come in for a cleaning",
      targetAudience: "ALL_PATIENTS",
    });
    mockPatientFindMany.mockResolvedValue([
      { id: "pat_1", email: "good@example.com" },
      { id: "pat_2", email: "bad@example.com" },
      { id: "pat_3", email: "also-good@example.com" },
    ]);
    mockSendMail.mockImplementation(async ({ to }: { to: string }) => {
      if (to === "bad@example.com") throw new Error("mailbox full");
      return true;
    });
    mockCampaignUpdate.mockResolvedValue({});

    const result = await executeCampaignSend("ten_1", "camp_1");

    expect(result.sent).toBe(2);
    expect(result.failed).toBe(1);
    expect(result.failures).toEqual([
      { patientId: "pat_2", email: "bad@example.com", error: "mailbox full" },
    ]);
    // the failed send is still logged (status "failed"), not dropped
    expect(mockCommunicationLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "failed" }) }),
    );
    expect(mockCampaignUpdate).toHaveBeenCalledWith({
      where: { id: "camp_1" },
      data: expect.objectContaining({ sentCount: 2, recipientCount: 3 }),
    });
  });

  it("throws CampaignDispatchSkippedError, without touching patients/mail, when the claim fails (already RUNNING/COMPLETED)", async () => {
    mockTenantFindUnique.mockResolvedValue(PROFESSIONAL_TENANT);
    mockCampaignUpdateMany.mockResolvedValue({ count: 0 });

    await expect(executeCampaignSend("ten_1", "camp_1")).rejects.toThrow(
      CampaignDispatchSkippedError,
    );
    expect(mockCampaignFindFirst).not.toHaveBeenCalled();
    expect(mockPatientFindMany).not.toHaveBeenCalled();
    expect(mockSendMail).not.toHaveBeenCalled();
  });

  it("stops before claiming when the tenant's current plan doesn't include CRM", async () => {
    mockTenantFindUnique.mockResolvedValue(STARTER_TENANT);

    await expect(executeCampaignSend("ten_2", "camp_1")).rejects.toThrow(
      "FEATURE_NOT_AVAILABLE",
    );
    // left SCHEDULED/DRAFT (not claimed) so it's retried if the tenant
    // re-subscribes, rather than being silently dropped
    expect(mockCampaignUpdateMany).not.toHaveBeenCalled();
  });
});
