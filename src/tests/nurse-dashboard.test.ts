import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { UserRole } from "@prisma/client";
import { normalizeDashboardRole } from "@/lib/rbac/permissions";

describe("Nurse dashboard wiring", () => {
  it("maps NURSE to its own dashboard role (not DOCTOR/RECEPTIONIST)", () => {
    expect(normalizeDashboardRole(UserRole.NURSE)).toBe("NURSE");
    expect(normalizeDashboardRole(UserRole.NURSE)).not.toBe("DOCTOR");
    expect(normalizeDashboardRole(UserRole.NURSE)).not.toBe("RECEPTIONIST");
  });

  it("renders an isNurseView branch in DashboardClient", () => {
    const src = readFileSync(
      resolve(__dirname, "../app/(dashboard)/dashboard/dashboard-client.tsx"),
      "utf8",
    );
    expect(src).toContain('dashboardRole === "NURSE"');
    expect(src).toContain("isNurseView");
    expect(src).toMatch(/isNurseView\s*&&/);
  });

  it("wires the task-oriented NurseDashboardTasks component in for the nurse view, with a fallback when the query failed", () => {
    const src = readFileSync(
      resolve(__dirname, "../app/(dashboard)/dashboard/dashboard-client.tsx"),
      "utf8",
    );
    expect(src).toContain("NurseDashboardTasks");
    expect(src).toContain("isNurseView && extras.nurseTasks");
    // read-safe fallback: a failed/null nurseTasks query must not blank the
    // nurse dashboard, same discipline as this project's gate code.
    expect(src).toContain("isNurseView && !extras.nurseTasks");
  });

  it("the nurse-dashboard task-card query reuses the existing chair-status and low-stock logic instead of a second, independently-maintained copy", () => {
    const src = readFileSync(
      resolve(__dirname, "../app/(dashboard)/features/dashboard/queries.ts"),
      "utf8",
    );
    expect(src).toContain('from "@/lib/chair-setup/helpers"');
    expect(src).toContain("getChairStatus(");
    expect(src).toContain('from "@/lib/inventory/inventory-list-filters"');
    expect(src).toContain("isLowStock(");
    expect(src).toContain("reorderAt(");
    // the nurse-tasks query must never be allowed to break the whole dashboard page
    expect(src).toContain("getNurseDashboardTasks(tenantId, todayStart, todayEnd).catch(");
  });

  it("wires the handover-notes panel into both the Nurse and Doctor dashboards, gated and tenant-scoped", () => {
    const nurseClientSrc = readFileSync(
      resolve(__dirname, "../app/(dashboard)/dashboard/dashboard-client.tsx"),
      "utf8",
    );
    const doctorClientSrc = readFileSync(
      resolve(__dirname, "../app/(dashboard)/dashboard/doctor/doctor-dashboard-client.tsx"),
      "utf8",
    );
    expect(nurseClientSrc).toContain("isNurseView && <HandoverNotesPanel");
    expect(doctorClientSrc).toContain("<HandoverNotesPanel");

    const actionsSrc = readFileSync(
      resolve(__dirname, "../app/(dashboard)/features/dashboard/handover-notes-actions.ts"),
      "utf8",
    );
    // every exported action must re-check the permission AND re-scope to
    // tenantId itself — never trust the caller's dashboard gating alone.
    expect(
      (actionsSrc.match(/requirePermission\(PERMISSIONS\.clinical_assist\.write\)/g) ?? [])
        .length,
    ).toBe(3);
    expect(
      (actionsSrc.match(/tenantId: ctx\.tenantId/g) ?? []).length,
    ).toBeGreaterThanOrEqual(3);
  });

  it("wires the AI 'what needs attention' widget in for the nurse view, gated server-side and PHI-free", () => {
    const clientSrc = readFileSync(
      resolve(__dirname, "../app/(dashboard)/dashboard/dashboard-client.tsx"),
      "utf8",
    );
    expect(clientSrc).toContain("NursePriorityAIWidget");
    expect(clientSrc).toContain("<NursePriorityAIWidget tasks={extras.nurseTasks} plan={plan} />");

    const routeSrc = readFileSync(
      resolve(__dirname, "../app/api/ai/nurse-priority-summary/route.ts"),
      "utf8",
    );
    // least privilege enforced server-side, not just by which page has the
    // button: a request without clinical_assist.write must be rejected
    // regardless of what the client believes its own role to be.
    expect(routeSrc).toContain("requirePermission(PERMISSIONS.clinical_assist.write)");
    expect(routeSrc).toContain('canUseFeature(plan, "aiEnabled")');
    // the payload to the AI provider must stay aggregated counts only —
    // never patient names or allergy text.
    expect(routeSrc).not.toMatch(/patientId|patientName|allergies/);
  });
});
