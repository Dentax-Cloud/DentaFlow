import { describe, expect, it } from "vitest";
import { getChairStatus } from "@/lib/chair-setup/helpers";

/**
 * getChairStatus() had no dedicated test before this (nurse-dashboard
 * redesign, Priority 1) reused it as the single source of truth for chair
 * status on both the Chair Setup page and the new Nurse dashboard task
 * cards/chair-status board. Pure function, no Prisma import, so (unlike most
 * of this project's dashboard/chair-setup tests) it can actually run in this
 * sandbox.
 */
describe("getChairStatus", () => {
  const base = {
    chairStatus: "ACTIVE",
    sessionStatus: "OPEN" as string | null,
    setup: null as { status: string } | null,
    hasActivePatient: false,
    hasLowStock: false,
  };

  it("is INACTIVE when the chair itself isn't ACTIVE, regardless of session/setup", () => {
    expect(getChairStatus({ ...base, chairStatus: "MAINTENANCE" })).toBe("INACTIVE");
  });

  it("is INACTIVE when no day session is open yet", () => {
    expect(getChairStatus({ ...base, sessionStatus: null })).toBe("INACTIVE");
    expect(getChairStatus({ ...base, sessionStatus: "PENDING" })).toBe("INACTIVE");
  });

  it("is NOT_SETUP when the day is open but this chair has no tray setup row", () => {
    expect(getChairStatus({ ...base, setup: null })).toBe("NOT_SETUP");
  });

  it("is SETTING_UP while the tray setup is still PENDING", () => {
    expect(getChairStatus({ ...base, setup: { status: "PENDING" } })).toBe("SETTING_UP");
  });

  it("is CLOSED once the chair's setup has been closed out", () => {
    expect(getChairStatus({ ...base, setup: { status: "CLOSED" } })).toBe("CLOSED");
  });

  it("is READY when set up and active with no patient in the chair", () => {
    expect(
      getChairStatus({ ...base, setup: { status: "ACTIVE" }, hasActivePatient: false }),
    ).toBe("READY");
  });

  it("is IN_USE when set up and active with a patient seated", () => {
    expect(
      getChairStatus({ ...base, setup: { status: "ACTIVE" }, hasActivePatient: true }),
    ).toBe("IN_USE");
  });

  it("is ALERT when active and ready but running low on tray stock", () => {
    expect(
      getChairStatus({
        ...base,
        setup: { status: "ACTIVE" },
        hasActivePatient: false,
        hasLowStock: true,
      }),
    ).toBe("ALERT");
  });

  it("low stock takes precedence over IN_USE — a patient seated at a chair about to run out of tray stock is still surfaced as ALERT, not masked as a normal in-use chair", () => {
    expect(
      getChairStatus({
        ...base,
        setup: { status: "ACTIVE" },
        hasActivePatient: true,
        hasLowStock: true,
      }),
    ).toBe("ALERT");
  });
});
