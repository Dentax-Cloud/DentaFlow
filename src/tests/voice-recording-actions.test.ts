/**
 * Voice-to-SOAP-note capture (§5.4) — server action regression tests.
 *
 * Covers the policy decisions confirmed with the user before this was built:
 *  - consent is required on every call (schema enforces consentAcknowledged
 *    as a literal `true`, not a one-time setting)
 *  - clinical_chart.write / ai.use gating (RECEPTIONIST has neither)
 *  - retention: expiresAt is ~48h out from creation
 *  - transcription is idempotent once transcribed, and refuses to proceed
 *    once the audio has already been deleted (past the review window)
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SubscriptionPlan } from "@/lib/subscription/plan-types";
import type { TenantContext } from "@/lib/tenant/context";

// This sandbox's generated @prisma/client is stale (network egress to run
// `prisma generate` is blocked here), so importing anything in this file's
// transitive graph that references a Prisma enum at module scope (e.g.
// @/lib/features/gate's `BLOCKED_STATUSES: SubscriptionStatus[] = [...]`)
// crashes at import time. Mocking @prisma/client directly with a Proxy that
// returns the accessed property name as its own value sidesteps this without
// touching production code -- string equality against PERMISSION_MATRIX's
// plain-string keys still works the same way.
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
const mockPatientFindFirst = vi.hoisted(() => vi.fn());
const mockAppointmentFindFirst = vi.hoisted(() => vi.fn());
const mockRecordingCreate = vi.hoisted(() => vi.fn());
const mockRecordingFindFirst = vi.hoisted(() => vi.fn());
const mockRecordingUpdate = vi.hoisted(() => vi.fn());
const mockResolveRawOpenAIClient = vi.hoisted(() => vi.fn());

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
    patient: { findFirst: (...a: unknown[]) => mockPatientFindFirst(...a) },
    appointment: { findFirst: (...a: unknown[]) => mockAppointmentFindFirst(...a) },
    clinicalVoiceRecording: {
      create: (...a: unknown[]) => mockRecordingCreate(...a),
      findFirst: (...a: unknown[]) => mockRecordingFindFirst(...a),
      update: (...a: unknown[]) => mockRecordingUpdate(...a),
    },
  },
}));

vi.mock("@/lib/ai/client", () => ({
  resolveRawOpenAIClient: (...a: unknown[]) => mockResolveRawOpenAIClient(...a),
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

describe("voice-recording-actions", () => {
  const ACTION_MS = 60_000;

  let createVoiceRecording: typeof import("@/app/(dashboard)/features/clinical/voice-recording-actions").createVoiceRecording;
  let transcribeVoiceRecording: typeof import("@/app/(dashboard)/features/clinical/voice-recording-actions").transcribeVoiceRecording;

  beforeAll(async () => {
    ({ createVoiceRecording, transcribeVoiceRecording } = await import(
      "@/app/(dashboard)/features/clinical/voice-recording-actions"
    ));
  }, ACTION_MS);

  beforeEach(() => {
    mockRequireTenantContext.mockReset();
    mockPatientFindFirst.mockReset();
    mockAppointmentFindFirst.mockReset();
    mockRecordingCreate.mockReset();
    mockRecordingFindFirst.mockReset();
    mockRecordingUpdate.mockReset();
    mockResolveRawOpenAIClient.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("createVoiceRecording", () => {
    it(
      "denies RECEPTIONIST (no clinical_chart.write)",
      async () => {
        mockRequireTenantContext.mockResolvedValue(staffContext(UserRole.RECEPTIONIST, "front"));

        const result = await createVoiceRecording({
          patientId: "pat_1",
          audioUrl: "https://files.example.com/abc123.webm",
          consentAcknowledged: true,
        });

        expect(result.success).toBe(false);
        if (!result.success) expect(result.error).toBe("You do not have permission");
        expect(mockRecordingCreate).not.toHaveBeenCalled();
      },
      ACTION_MS,
    );

    it(
      "rejects a call without a true consentAcknowledged (schema-enforced every time)",
      async () => {
        mockRequireTenantContext.mockResolvedValue(staffContext(UserRole.DOCTOR, "doc"));

        const result = await createVoiceRecording({
          patientId: "pat_1",
          audioUrl: "https://files.example.com/abc123.webm",
          // @ts-expect-error -- intentionally wrong to prove the server enforces this, not just the UI
          consentAcknowledged: false,
        });

        expect(result.success).toBe(false);
        expect(mockRecordingCreate).not.toHaveBeenCalled();
      },
      ACTION_MS,
    );

    it(
      "allows DOCTOR, records consent timestamp, and sets a ~48h retention window",
      async () => {
        mockRequireTenantContext.mockResolvedValue(staffContext(UserRole.DOCTOR, "doc"));
        mockPatientFindFirst.mockResolvedValue({ id: "pat_1" });
        mockRecordingCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          id: "rec_1",
          expiresAt: data.expiresAt,
        }));

        const before = Date.now();
        const result = await createVoiceRecording({
          patientId: "pat_1",
          audioUrl: "https://files.example.com/abc123.webm",
          consentAcknowledged: true,
        });
        const after = Date.now();

        expect(result.success).toBe(true);
        if (!result.success) throw new Error("expected success");
        expect(mockRecordingCreate).toHaveBeenCalledTimes(1);
        const callArgs = mockRecordingCreate.mock.calls[0][0];
        expect(callArgs.data.tenantId).toBe("tenant_test");
        expect(callArgs.data.patientId).toBe("pat_1");
        expect(callArgs.data.recordedByStaffId).toBe("staff_doc");
        expect(callArgs.data.status).toBe("recorded");
        expect(callArgs.data.consentAcknowledgedAt).toBeInstanceOf(Date);

        const expiresAtMs = new Date(result.data.expiresAt).getTime();
        const expectedMin = before + 48 * 60 * 60 * 1000 - 1000;
        const expectedMax = after + 48 * 60 * 60 * 1000 + 1000;
        expect(expiresAtMs).toBeGreaterThanOrEqual(expectedMin);
        expect(expiresAtMs).toBeLessThanOrEqual(expectedMax);
      },
      ACTION_MS,
    );

    it(
      "rejects when the patient is not found in this tenant (tenant isolation)",
      async () => {
        mockRequireTenantContext.mockResolvedValue(staffContext(UserRole.DOCTOR, "doc"));
        mockPatientFindFirst.mockResolvedValue(null);

        const result = await createVoiceRecording({
          patientId: "pat_other_tenant",
          audioUrl: "https://files.example.com/abc123.webm",
          consentAcknowledged: true,
        });

        expect(result.success).toBe(false);
        if (!result.success) expect(result.error).toBe("This patient was not found in your clinic.");
        expect(mockRecordingCreate).not.toHaveBeenCalled();
      },
      ACTION_MS,
    );
  });

  describe("transcribeVoiceRecording", () => {
    it(
      "is gated behind aiEnabled (STARTER plan has it off)",
      async () => {
        mockRequireTenantContext.mockResolvedValue(
          staffContext(UserRole.DOCTOR, "doc", SubscriptionPlan.STARTER),
        );

        const result = await transcribeVoiceRecording({ recordingId: "rec_1" });

        expect(result.success).toBe(false);
        if (!result.success) expect(result.error).toBe("Upgrade your plan to use this feature");
        expect(mockRecordingFindFirst).not.toHaveBeenCalled();
      },
      ACTION_MS,
    );

    it(
      "is idempotent: returns the existing transcript without calling OpenAI again",
      async () => {
        mockRequireTenantContext.mockResolvedValue(staffContext(UserRole.DOCTOR, "doc"));
        mockRecordingFindFirst.mockResolvedValue({
          id: "rec_1",
          status: "transcribed",
          transcript: "Patient reports mild sensitivity on tooth 14.",
          audioUrl: "https://files.example.com/abc123.webm",
        });

        const result = await transcribeVoiceRecording({ recordingId: "rec_1" });

        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.data.transcript).toBe("Patient reports mild sensitivity on tooth 14.");
        }
        expect(mockResolveRawOpenAIClient).not.toHaveBeenCalled();
        expect(mockRecordingUpdate).not.toHaveBeenCalled();
      },
      ACTION_MS,
    );

    it(
      "refuses once the audio has already been deleted (past the 48h window)",
      async () => {
        mockRequireTenantContext.mockResolvedValue(staffContext(UserRole.DOCTOR, "doc"));
        mockRecordingFindFirst.mockResolvedValue({
          id: "rec_1",
          status: "recorded",
          transcript: null,
          audioUrl: null,
        });

        const result = await transcribeVoiceRecording({ recordingId: "rec_1" });

        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.error).toContain("already been deleted");
        }
        expect(mockResolveRawOpenAIClient).not.toHaveBeenCalled();
      },
      ACTION_MS,
    );

    it(
      "transcribes via Whisper and marks the recording transcribed",
      async () => {
        mockRequireTenantContext.mockResolvedValue(staffContext(UserRole.DOCTOR, "doc"));
        mockRecordingFindFirst.mockResolvedValue({
          id: "rec_1",
          status: "recorded",
          transcript: null,
          audioUrl: "https://files.example.com/abc123.webm",
        });
        mockRecordingUpdate.mockResolvedValue({});
        const mockBlob = { type: "audio/webm" } as unknown as Blob;
        const fetchMock = vi.fn().mockResolvedValue({
          ok: true,
          blob: () => Promise.resolve(mockBlob),
        });
        vi.stubGlobal("fetch", fetchMock);
        mockResolveRawOpenAIClient.mockResolvedValue({
          audio: {
            transcriptions: {
              create: vi.fn().mockResolvedValue({ text: "Transcribed text." }),
            },
          },
        });

        const result = await transcribeVoiceRecording({ recordingId: "rec_1" });

        expect(result.success).toBe(true);
        if (result.success) expect(result.data.transcript).toBe("Transcribed text.");
        expect(mockRecordingUpdate).toHaveBeenCalledWith({
          where: { id: "rec_1" },
          data: { status: "transcribing" },
        });
        expect(mockRecordingUpdate).toHaveBeenCalledWith({
          where: { id: "rec_1" },
          data: { status: "transcribed", transcript: "Transcribed text." },
        });

        vi.unstubAllGlobals();
      },
      ACTION_MS,
    );
  });
});
