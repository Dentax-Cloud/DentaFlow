import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  READINESS_STAGES,
  READINESS_STAGE_LABEL,
  isValidReadinessStage,
  nextReadinessStage,
} from "@/lib/appointments/readiness";

// This import chain has no @prisma/client dependency, so (unlike almost
// every other appointments/dashboard test in this project) it actually runs
// in the sandbox — see chair-setup-get-chair-status.test.ts for the same
// reasoning.
describe("Patient readiness stages", () => {
  it("does not duplicate the ARRIVED appointment status as a stage", () => {
    // ARRIVED already means "checked in" — a CHECKED_IN sub-stage would be
    // two names for the same fact.
    expect(READINESS_STAGES).not.toContain("CHECKED_IN");
    expect(READINESS_STAGES[0]).toBe("CALLED_IN");
  });

  it("every stage has a label", () => {
    for (const stage of READINESS_STAGES) {
      expect(READINESS_STAGE_LABEL[stage]).toBeTruthy();
    }
  });

  it("validates only real stage values", () => {
    expect(isValidReadinessStage("SEATED")).toBe(true);
    expect(isValidReadinessStage("CHECKED_IN")).toBe(false);
    expect(isValidReadinessStage(null)).toBe(false);
    expect(isValidReadinessStage(undefined)).toBe(false);
    expect(isValidReadinessStage(42)).toBe(false);
  });

  it("advances to the first stage from null, and caps at the last stage", () => {
    expect(nextReadinessStage(null)).toBe("CALLED_IN");
    expect(nextReadinessStage("CALLED_IN")).toBe("SEATED");
    expect(nextReadinessStage("SEATED")).toBe("VITALS_TAKEN");
    expect(nextReadinessStage("VITALS_TAKEN")).toBe("READY_FOR_DOCTOR");
    // already at the end — nowhere further to go within this sub-progression
    expect(nextReadinessStage("READY_FOR_DOCTOR")).toBe("READY_FOR_DOCTOR");
  });

  it("the server action enforces an either/or permission gate, not a single permission key", () => {
    const src = readFileSync(
      resolve(
        __dirname,
        "../app/(dashboard)/features/appointments/actions.ts",
      ),
      "utf8",
    );
    expect(src).toContain("export const advancePatientReadiness = createAction({");
    // RECEPTIONIST only has appointments.write, NURSE/DOCTOR only have
    // clinical_assist.write — neither alone covers both roles that
    // legitimately own part of this progression.
    expect(src).toMatch(
      /hasPermission\(role, PERMISSIONS\.appointments\.write\)\s*\|\|\s*\n?\s*hasPermission\(role, PERMISSIONS\.clinical_assist\.write\)/,
    );
    // re-scoped to the tenant, and only writable while actually checked in
    expect(src).toContain("tenantWhere(ctx.tenant.id, { id: input.id })");
    expect(src).toContain('existing.status !== "ARRIVED"');
  });

  it("the appointments UI wires the readiness controls behind the same either/or gate", () => {
    const src = readFileSync(
      resolve(__dirname, "../app/(dashboard)/appointments/appointments-client.tsx"),
      "utf8",
    );
    expect(src).toContain("const canAdvanceReadiness = staffRole");
    expect(src).toContain("hasPermission(staffRole, PERMISSIONS.appointments.write) ||");
    expect(src).toContain("hasPermission(staffRole, PERMISSIONS.clinical_assist.write)");
    expect(src).toContain('showReadiness = canAdvanceReadiness && apt.status === "ARRIVED"');
  });

  it("the nurse-dashboard chair board distinguishes Ready-but-unconfirmed trays", () => {
    const queriesSrc = readFileSync(
      resolve(__dirname, "../app/(dashboard)/features/dashboard/queries.ts"),
      "utf8",
    );
    expect(queriesSrc).toContain("trayConfirmed");
    expect(queriesSrc).toContain("db.chairPrepDay.findMany(");

    const taskCardSrc = readFileSync(
      resolve(
        __dirname,
        "../components/dashboard/role-dashboards/nurse-dashboard-tasks.tsx",
      ),
      "utf8",
    );
    expect(taskCardSrc).toContain(
      'const trayUnconfirmed = chair.status === "READY" && !chair.trayConfirmed;',
    );
  });
});
