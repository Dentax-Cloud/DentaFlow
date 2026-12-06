/**
 * On-demand LLM risk-predictor expansion (Solo proposal, question 5) —
 * server action regression tests. These actions only ever run on an explicit
 * click (never on page load) and must not change the rule-based
 * Patient.noShowRisk/churnRisk badges already shown in the UI; they just
 * gather tenant-scoped stats and hand them to the existing (previously
 * dormant) predictNoShowRisk/predictChurnRisk functions.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SubscriptionPlan } from "@/lib/subscription/plan-types";
import type { TenantContext } from "@/lib/tenant/context";

// See voice-recording-actions.test.ts for why @prisma/client is mocked
// directly here (stale generated client in this sandbox breaks module-scope
// enum access, e.g. in @/lib/features/gate).
const enumProxy = vi.hoisted(
  () => new Proxy({}, { get: (_target, prop) => prop }) as Record<string, string>,
);

vi.mock("@prisma/client", () => ({
  UserRole: enumProxy,
  AuditAction: enumProxy,
  SubscriptionStatus: enumProxy,
  TenantStatus: enumProxy,
  Prisma: {},
}));

import { SubscriptionStatus, TenantStatus, UserRole } from "@prisma/client";

const mockRequireTenantContext = vi.hoisted(() => vi.fn());
const mockAppointmentFindFirst = vi.hoisted(() => vi.fn());
const mockAppointmentCount = vi.hoisted(() => vi.fn());
const mockPatientFindFirst = vi.hoisted(() => vi.fn());
const mockInvoiceAggregate = vi.hoisted(() => vi.fn());
const mockRecallCount = vi.hoisted(() => vi.fn());
const mockPredictNoShowRisk = vi.hoisted(() => vi.fn());
const mockPredictChurnRisk = vi.hoisted(() => vi.fn());

// Not using `importOriginal` here: the real module's transitive graph
// (tenant/service.ts -> seed-default-staff.ts) breaks module-scope enum
// access on this sandbox's stale generated @prisma/client when re-entered
// from inside a vi.mock factory. A plain replacement is also all that's
// needed -- requireFeature/requirePermission/createAction only ever call
// requireTenantContext() itself, never any other export of this module.
vi.mock("@/lib/tenant/context", () => ({
  requireTenantContext: (...args: unknown[]) => mockRequireTenantContext(...args),
}));

vi.mock("@/lib/db", () => ({
  db: {
    appointment: {
      findFirst: (...a: unknown[]) => mockAppointmentFindFirst(...a),
      count: (...a: unknown[]) => mockAppointmentCount(...a),
    },
    patient: { findFirst: (...a: unknown[]) => mockPatientFindFirst(...a) },
    invoice: { aggregate: (...a: unknown[]) => mockInvoiceAggregate(...a) },
    recall: { count: (...a: unknown[]) => mockRecallCount(...a) },
  },
}));

vi.mock("@/lib/ai", () => ({
  predictNoShowRisk: (...a: unknown[]) => mockPredictNoShowRisk(...a),
  predictChurnRisk: (...a: unknown[]) => mockPredictChurnRisk(...a),
}));

function staffContext(
  role: UserRole,
  idSuffix: string,
  plan: SubscriptionPlan = SubscriptionPlan.PROFESSIONAL,
): TenantContext {
  const staffMember = {
    id: `staff_${idSuffix}`,
    tenantId: "tenant_test",
    authUserId: `user_${idSuffix}`,
    email: `${idSuffix}@example.com`,
    firstName: idSuffix,
    lastName: "User",
    avatarUrl: null,
    role,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  } as TenantContext["staffMember"];

  return {
    tenant: {
      id: "tenant_test",
      name: "Test Clinic",
      slug: "test-clinic",
      email: null,
      phone: null,
      address: null,
      city: null,
      country: null,
      timezone: "UTC",
      logoUrl: null,
      subscriptionPlan: plan,
      subscriptionStatus: SubscriptionStatus.ACTIVE,
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      onboardingCompleted: true,
      status: TenantStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      featureFlags: {},
    } as TenantContext["tenant"],
    staffMember,
    user: staffMember,
    authUserId: `user_${idSuffix}`,
    tenantSlug: "test-clinic",
    tenantId: "tenant_test",
    isSuperAdmin: false,
    trial: {
      isTrialing: false,
      daysRemaining: 0,
      trialEndsAt: null,
      isExpired: false,
    },
    countryProfile: {} as TenantContext["countryProfile"],
    currency: "AED",
    taxRate: 5,
    taxName: "VAT",
  };
}

describe("risk-explain-actions", () => {
  const ACTION_MS = 60_000;

  let explainAppointmentNoShowRisk: typeof import("@/app/(dashboard)/features/dashboard/risk-explain-actions").explainAppointmentNoShowRisk;
  let explainPatientChurnRisk: typeof import("@/app/(dashboard)/features/dashboard/risk-explain-actions").explainPatientChurnRisk;

  beforeAll(async () => {
    ({ explainAppointmentNoShowRisk, explainPatientChurnRisk } = await import(
      "@/app/(dashboard)/features/dashboard/risk-explain-actions"
    ));
  }, ACTION_MS);

  beforeEach(() => {
    mockRequireTenantContext.mockReset();
    mockAppointmentFindFirst.mockReset();
    mockAppointmentCount.mockReset();
    mockPatientFindFirst.mockReset();
    mockInvoiceAggregate.mockReset();
    mockRecallCount.mockReset();
    mockPredictNoShowRisk.mockReset();
    mockPredictChurnRisk.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("explainAppointmentNoShowRisk", () => {
    it(
      "is gated behind ai.use (RECEPTIONIST has none)",
      async () => {
        mockRequireTenantContext.mockResolvedValue(staffContext(UserRole.RECEPTIONIST, "front"));

        const result = await explainAppointmentNoShowRisk({ appointmentId: "apt_1" });

        expect(result.success).toBe(false);
        if (!result.success) expect(result.error).toBe("You do not have permission");
        expect(mockPredictNoShowRisk).not.toHaveBeenCalled();
      },
      ACTION_MS,
    );

    it(
      "gathers tenant-scoped stats and calls the existing predictor (never on page load -- only here, on click)",
      async () => {
        mockRequireTenantContext.mockResolvedValue(staffContext(UserRole.DOCTOR, "doc"));
        mockAppointmentFindFirst.mockResolvedValue({
          id: "apt_1",
          patientId: "pat_1",
          startTime: new Date("2026-12-07T15:00:00Z"), // a Monday
        });
        mockAppointmentCount
          .mockResolvedValueOnce(20) // totalAppointments
          .mockResolvedValueOnce(3) // noShows
          .mockResolvedValueOnce(1); // cancellations
        mockPredictNoShowRisk.mockResolvedValue({
          riskLevel: "HIGH",
          confidence: 0.82,
          factors: ["3 prior no-shows"],
        });

        const result = await explainAppointmentNoShowRisk({ appointmentId: "apt_1" });

        expect(result.success).toBe(true);
        if (result.success) expect(result.data.riskLevel).toBe("HIGH");
        expect(mockPredictNoShowRisk).toHaveBeenCalledWith(
          expect.objectContaining({
            totalAppointments: 20,
            noShows: 3,
            cancellations: 1,
            patientNoShowHistory: 3,
          }),
        );
      },
      ACTION_MS,
    );

    it(
      "rejects an appointment with no linked patient",
      async () => {
        mockRequireTenantContext.mockResolvedValue(staffContext(UserRole.DOCTOR, "doc"));
        mockAppointmentFindFirst.mockResolvedValue({
          id: "apt_1",
          patientId: null,
          startTime: new Date(),
        });

        const result = await explainAppointmentNoShowRisk({ appointmentId: "apt_1" });

        expect(result.success).toBe(false);
        expect(mockPredictNoShowRisk).not.toHaveBeenCalled();
      },
      ACTION_MS,
    );
  });

  describe("explainPatientChurnRisk", () => {
    it(
      "computes missedRecalls from the Recall model (not a non-existent Patient.nextRecallDue field)",
      async () => {
        mockRequireTenantContext.mockResolvedValue(staffContext(UserRole.DOCTOR, "doc"));
        mockPatientFindFirst.mockResolvedValue({ id: "pat_1" });
        mockAppointmentFindFirst.mockResolvedValue({ startTime: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000) });
        mockAppointmentCount.mockResolvedValue(2); // visitsPastYear
        mockInvoiceAggregate.mockResolvedValue({ _sum: { total: 150 } });
        mockRecallCount.mockResolvedValue(2); // missedRecalls
        mockPredictChurnRisk.mockResolvedValue({
          riskLevel: "MEDIUM",
          score: 55,
          factors: ["2 missed recalls"],
          recommendedActions: ["Call to reschedule"],
        });

        const result = await explainPatientChurnRisk({ patientId: "pat_1" });

        expect(result.success).toBe(true);
        if (result.success) expect(result.data.score).toBe(55);

        expect(mockRecallCount).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              patientId: "pat_1",
              status: "PENDING",
              completedAt: null,
              dueDate: { lt: expect.any(Date) },
            }),
          }),
        );
        expect(mockPredictChurnRisk).toHaveBeenCalledWith(
          expect.objectContaining({
            missedRecalls: 2,
            visitFrequencyPerYear: 2,
            outstandingBalance: 150,
          }),
        );
      },
      ACTION_MS,
    );

    it(
      "rejects a patient not found in this tenant",
      async () => {
        mockRequireTenantContext.mockResolvedValue(staffContext(UserRole.DOCTOR, "doc"));
        mockPatientFindFirst.mockResolvedValue(null);

        const result = await explainPatientChurnRisk({ patientId: "pat_other_tenant" });

        expect(result.success).toBe(false);
        expect(mockPredictChurnRisk).not.toHaveBeenCalled();
      },
      ACTION_MS,
    );
  });
});
