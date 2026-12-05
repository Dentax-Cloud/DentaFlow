import { describe, expect, it } from "vitest";
import { PERMISSION_MATRIX } from "@/lib/rbac/permissions";

// RA-02: Receptionist front-desk payment collection was piggybacking on
// billing.write (which Receptionist does not and should not have), with no
// narrower capability available. These assert the new billing_collect
// resource is wired into the matrix as a capability independent from the
// broader billing resource — reading PERMISSION_MATRIX directly (plain
// string data, no UserRole enum values) so this stays runnable without a
// live Prisma client.
describe("billing_collect permission matrix (RA-02)", () => {
  it("grants Receptionist write-level billing_collect while billing itself stays read-only", () => {
    expect(PERMISSION_MATRIX.RECEPTIONIST.billing_collect).toBe("write");
    expect(PERMISSION_MATRIX.RECEPTIONIST.billing).toBe("read");
  });

  it("keeps Doctor, Nurse, and Store without billing_collect", () => {
    expect(PERMISSION_MATRIX.DOCTOR.billing_collect).toBe("none");
    expect(PERMISSION_MATRIX.NURSE.billing_collect).toBe("none");
    expect(PERMISSION_MATRIX.STORE.billing_collect).toBe("none");
  });

  it("grants Admin and Finance full billing_collect access, consistent with their full billing access", () => {
    expect(PERMISSION_MATRIX.ADMIN.billing_collect).toBe("full");
    expect(PERMISSION_MATRIX.ADMIN.billing).toBe("full");
    expect(PERMISSION_MATRIX.FINANCE.billing_collect).toBe("full");
    expect(PERMISSION_MATRIX.FINANCE.billing).toBe("full");
  });

  it("every dashboard role defines a billing_collect level (no silently-missing entries)", () => {
    for (const role of Object.keys(PERMISSION_MATRIX) as (keyof typeof PERMISSION_MATRIX)[]) {
      expect(PERMISSION_MATRIX[role].billing_collect).toBeDefined();
    }
  });
});
