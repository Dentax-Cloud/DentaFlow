/**
 * F-10 (patient ID / duplicate phone numbers): non-blocking duplicate-phone
 * warning at patient-creation time. Shared household numbers are legitimate,
 * so this must never block creation — it only surfaces a warning string for
 * the UI to toast, and must stay silent (no extra query, no warning) for a
 * blank phone.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({
  db: {
    patient: {
      findFirst: vi.fn(),
    },
  },
}));

import { db } from "@/lib/db";
import { findDuplicatePhoneWarning } from "@/app/(dashboard)/features/patients/actions";

const findFirst = db.patient.findFirst as ReturnType<typeof vi.fn>;

describe("findDuplicatePhoneWarning", () => {
  beforeEach(() => {
    findFirst.mockReset();
  });

  it("returns null and skips the query entirely for a blank phone", async () => {
    await expect(findDuplicatePhoneWarning("ten_1", undefined)).resolves.toBeNull();
    await expect(findDuplicatePhoneWarning("ten_1", null)).resolves.toBeNull();
    await expect(findDuplicatePhoneWarning("ten_1", "   ")).resolves.toBeNull();
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("returns null when no other active patient shares the phone", async () => {
    findFirst.mockResolvedValue(null);
    await expect(
      findDuplicatePhoneWarning("ten_1", "+971-50-123-4567"),
    ).resolves.toBeNull();
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: "ten_1", phone: "+971-50-123-4567", deletedAt: null },
      }),
    );
  });

  it("warns, but does not throw, when another active patient already uses the phone", async () => {
    findFirst.mockResolvedValue({
      firstName: "Amina",
      lastName: "Haddad",
      patientNumber: "P-0042",
    });
    const warning = await findDuplicatePhoneWarning("ten_1", "+971-50-123-4567");
    expect(warning).toContain("Amina Haddad");
    expect(warning).toContain("P-0042");
  });

  it("scopes the lookup to non-deleted patients within the same tenant only", async () => {
    findFirst.mockResolvedValue(null);
    await findDuplicatePhoneWarning("ten_2", "0501234567");
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: "ten_2", deletedAt: null }),
      }),
    );
  });
});
