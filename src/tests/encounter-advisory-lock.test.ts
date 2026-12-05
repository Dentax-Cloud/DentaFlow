import { describe, expect, it } from "vitest";
import { encounterCreationLockKey } from "@/lib/encounter/advisory-lock";

describe("encounterCreationLockKey", () => {
  it("combines tenantId and appointmentId into a stable key", () => {
    expect(encounterCreationLockKey("tenant-1", "appt-1")).toBe(
      "encounter:tenant-1:appt-1",
    );
  });

  it("produces distinct keys for different tenants with the same appointment id", () => {
    const keyA = encounterCreationLockKey("tenant-a", "appt-1");
    const keyB = encounterCreationLockKey("tenant-b", "appt-1");
    expect(keyA).not.toBe(keyB);
  });

  it("produces distinct keys for different appointments in the same tenant", () => {
    const keyA = encounterCreationLockKey("tenant-1", "appt-1");
    const keyB = encounterCreationLockKey("tenant-1", "appt-2");
    expect(keyA).not.toBe(keyB);
  });

  it("is deterministic for the same inputs", () => {
    expect(encounterCreationLockKey("tenant-1", "appt-1")).toBe(
      encounterCreationLockKey("tenant-1", "appt-1"),
    );
  });
});
