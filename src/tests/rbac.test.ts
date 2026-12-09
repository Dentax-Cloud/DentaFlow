import { describe, it, expect } from "vitest";
import { can, hasPermission, PERMISSIONS, normalizeDashboardRole } from "@/lib/rbac/permissions";
import { canAccessPath, getRoleHomePath, resolveRouteRule } from "@/lib/rbac/routes";
import { getNavItemsForRole } from "@/lib/rbac/navigation";
import { UserRole } from "@prisma/client";

describe("RBAC permission matrix", () => {
  it("admin has full patient access", () => {
    expect(can(UserRole.ADMIN, "delete", "patients")).toBe(true);
    expect(hasPermission(UserRole.ADMIN, PERMISSIONS.patients.delete)).toBe(true);
  });

  it("owner maps to admin dashboard role", () => {
    expect(normalizeDashboardRole(UserRole.OWNER)).toBe("ADMIN");
    expect(hasPermission(UserRole.OWNER, PERMISSIONS.admin.write)).toBe(true);
  });

  it("receptionist can write patients but not delete", () => {
    expect(can(UserRole.RECEPTIONIST, "write", "patients")).toBe(true);
    expect(can(UserRole.RECEPTIONIST, "delete", "patients")).toBe(false);
  });

  it("nurse has clinical chart read-only, not write", () => {
    expect(normalizeDashboardRole(UserRole.NURSE)).toBe("NURSE");
    expect(can(UserRole.NURSE, "read", "clinical_chart")).toBe(true);
    expect(can(UserRole.NURSE, "write", "clinical_chart")).toBe(false);
    expect(hasPermission(UserRole.NURSE, PERMISSIONS.clinical_chart.read)).toBe(true);
    expect(hasPermission(UserRole.NURSE, PERMISSIONS.clinical_chart.write)).toBe(false);
    expect(can(UserRole.NURSE, "read", "clinical_schedule")).toBe(true);
    expect(can(UserRole.NURSE, "write", "patients")).toBe(true);
    expect(hasPermission(UserRole.NURSE, PERMISSIONS.clinical_assist.write)).toBe(true);
    expect(hasPermission(UserRole.NURSE, PERMISSIONS.clinical_chart.write)).toBe(false);
  });

  it("clinical assist write is limited to clinical staff", () => {
    expect(hasPermission(UserRole.DOCTOR, PERMISSIONS.clinical_assist.write)).toBe(true);
    expect(hasPermission(UserRole.ADMIN, PERMISSIONS.clinical_assist.write)).toBe(true);
    expect(hasPermission(UserRole.RECEPTIONIST, PERMISSIONS.clinical_assist.write)).toBe(false);
    expect(hasPermission(UserRole.STORE, PERMISSIONS.clinical_assist.write)).toBe(false);
  });

  it("hygienist retains clinical chart write access", () => {
    expect(can(UserRole.HYGIENIST, "write", "clinical_chart")).toBe(true);
    expect(can(UserRole.HYGIENIST, "read", "clinical_chart")).toBe(true);
  });

  it("admin and owner retain clinical chart write access", () => {
    expect(can(UserRole.ADMIN, "write", "clinical_chart")).toBe(true);
    expect(can(UserRole.OWNER, "write", "clinical_chart")).toBe(true);
  });

  it("doctor can write clinical chart and patients but not appointments", () => {
    expect(can(UserRole.DOCTOR, "write", "clinical_chart")).toBe(true);
    expect(can(UserRole.DOCTOR, "write", "patients")).toBe(true);
    expect(can(UserRole.DOCTOR, "write", "appointments")).toBe(false);
    expect(can(UserRole.DENTIST, "write", "appointments")).toBe(false);
  });

  it("receptionist has clinical schedule read but not clinical chart", () => {
    expect(can(UserRole.RECEPTIONIST, "read", "clinical_schedule")).toBe(true);
    expect(can(UserRole.RECEPTIONIST, "read", "clinical_chart")).toBe(false);
    expect(can(UserRole.RECEPTIONIST, "write", "clinical_chart")).toBe(false);
  });

  it("receptionist has insurance.write; doctor does not (override is a separate path)", () => {
    expect(hasPermission(UserRole.RECEPTIONIST, PERMISSIONS.insurance.write)).toBe(true);
    expect(can(UserRole.RECEPTIONIST, "write", "insurance")).toBe(true);
    expect(hasPermission(UserRole.DOCTOR, PERMISSIONS.insurance.write)).toBe(false);
    expect(hasPermission(UserRole.DOCTOR, PERMISSIONS.clinical_chart.write)).toBe(true);
    expect(hasPermission(UserRole.NURSE, PERMISSIONS.insurance.write)).toBe(false);
    expect(hasPermission(UserRole.ADMIN, PERMISSIONS.insurance.write)).toBe(true);
  });

  it("finance has billing full access and reports export", () => {
    expect(can(UserRole.FINANCE, "write", "billing")).toBe(true);
    expect(can(UserRole.FINANCE, "refund", "billing")).toBe(true);
    expect(can(UserRole.FINANCE, "export", "reports")).toBe(true);
    expect(can(UserRole.ACCOUNTANT, "refund", "billing")).toBe(true);
    expect(can(UserRole.FINANCE, "read", "clinical_chart")).toBe(false);
  });

  it("store has inventory full access only", () => {
    expect(can(UserRole.STORE, "write", "inventory")).toBe(true);
    expect(can(UserRole.STORE, "write", "billing")).toBe(false);
    expect(can(UserRole.STORE, "write", "patients")).toBe(false);
    expect(can(UserRole.STORE, "read", "patients")).toBe(false);
    expect(can(UserRole.STORE, "read", "appointments")).toBe(false);
    expect(can(UserRole.STORE, "read", "billing")).toBe(false);
  });

  it("store has chair_inventory read but not clinical_chart", () => {
    expect(can(UserRole.STORE, "read", "chair_inventory")).toBe(true);
    expect(hasPermission(UserRole.STORE, PERMISSIONS.chair_inventory.read)).toBe(true);
    expect(can(UserRole.STORE, "read", "clinical_chart")).toBe(false);
    expect(can(UserRole.STORE, "write", "clinical_chart")).toBe(false);
    expect(can(UserRole.NURSE, "read", "chair_inventory")).toBe(true);
    expect(can(UserRole.RECEPTIONIST, "read", "chair_inventory")).toBe(false);
  });

  it("non-admin roles cannot access team or admin settings", () => {
    for (const role of [UserRole.DOCTOR, UserRole.RECEPTIONIST, UserRole.FINANCE, UserRole.STORE]) {
      expect(can(role, "write", "team")).toBe(false);
      expect(can(role, "write", "admin")).toBe(false);
    }
  });
});

describe("RBAC routes and navigation", () => {
  it("returns role-specific home paths", () => {
    expect(getRoleHomePath(UserRole.ADMIN)).toBe("/dashboard");
    expect(getRoleHomePath(UserRole.DOCTOR)).toBe("/clinical");
    expect(getRoleHomePath(UserRole.NURSE)).toBe("/clinical");
    expect(getRoleHomePath(UserRole.RECEPTIONIST)).toBe("/appointments");
    expect(getRoleHomePath(UserRole.FINANCE)).toBe("/billing");
    expect(getRoleHomePath(UserRole.STORE)).toBe("/inventory");
  });

  it("blocks doctor from admin routes", () => {
    expect(canAccessPath(UserRole.DOCTOR, "/admin")).toBe(false);
    expect(canAccessPath(UserRole.DOCTOR, "/clinical")).toBe(true);
  });

  it("allows nurse clinical chart read routes including chair setup", () => {
    expect(canAccessPath(UserRole.NURSE, "/clinical")).toBe(true);
    expect(canAccessPath(UserRole.NURSE, "/clinical/chair-setup")).toBe(true);
    expect(canAccessPath(UserRole.NURSE, "/clinical/chair-prep")).toBe(true);
    expect(canAccessPath(UserRole.NURSE, "/clinical/radiographs")).toBe(true);
    expect(canAccessPath(UserRole.NURSE, "/clinical/encounter/appt-1")).toBe(true);
    expect(canAccessPath(UserRole.NURSE, "/clinical/chairside")).toBe(true);
  });

  it("store can open inventory chair stock but not clinical chair-setup", () => {
    expect(canAccessPath(UserRole.STORE, "/inventory/chairs")).toBe(true);
    expect(canAccessPath(UserRole.STORE, "/inventory")).toBe(true);
    expect(canAccessPath(UserRole.STORE, "/clinical/chair-setup")).toBe(false);
    expect(canAccessPath(UserRole.STORE, "/clinical")).toBe(false);

    const storeNav = getNavItemsForRole(UserRole.STORE);
    expect(storeNav.some((item) => item.href === "/inventory/chairs")).toBe(true);
    expect(storeNav.some((item) => item.href === "/clinical/chair-setup")).toBe(false);
  });

  it("blocks receptionist from clinical chart routes but allows treatment plans", () => {
    expect(canAccessPath(UserRole.RECEPTIONIST, "/clinical/radiographs")).toBe(false);
    expect(canAccessPath(UserRole.RECEPTIONIST, "/clinical/treatment-plans")).toBe(true);
    expect(canAccessPath(UserRole.RECEPTIONIST, "/clinical")).toBe(false);
  });

  it("allows every dashboard role onto identity-scoped /account", () => {
    for (const role of [
      UserRole.ADMIN,
      UserRole.DOCTOR,
      UserRole.NURSE,
      UserRole.RECEPTIONIST,
      UserRole.FINANCE,
      UserRole.STORE,
    ]) {
      expect(canAccessPath(role, "/account")).toBe(true);
    }
  });

  it("gates /onboarding to admin.read (no fail-open omission)", () => {
    expect(canAccessPath(UserRole.ADMIN, "/onboarding")).toBe(true);
    expect(canAccessPath(UserRole.OWNER, "/onboarding/checklist")).toBe(true);
    expect(canAccessPath(UserRole.DOCTOR, "/onboarding/checklist")).toBe(false);
    expect(canAccessPath(UserRole.NURSE, "/onboarding")).toBe(false);
    expect(canAccessPath(UserRole.STORE, "/onboarding/checklist")).toBe(false);
    expect(canAccessPath(UserRole.FINANCE, "/onboarding")).toBe(false);
    expect(canAccessPath(UserRole.RECEPTIONIST, "/onboarding/checklist")).toBe(false);
  });

  it("binds /account and /onboarding to explicit ROUTE_RULES", () => {
    expect(resolveRouteRule("/account")?.prefix).toBe("/account");
    expect(resolveRouteRule("/onboarding/checklist")?.prefix).toBe("/onboarding");
    expect(resolveRouteRule("/onboarding")?.resource).toBe("admin");
  });

  it("filters sidebar items by role", () => {
    const doctorNav = getNavItemsForRole(UserRole.DOCTOR);
    expect(doctorNav.some((item) => item.href === "/clinical")).toBe(true);
    expect(doctorNav.some((item) => item.href === "/clinical/treatment-plans")).toBe(true);
    expect(doctorNav.some((item) => item.href === "/clinical/chairside")).toBe(false);
    expect(doctorNav.some((item) => item.href === "/admin")).toBe(false);

    const receptionNav = getNavItemsForRole(UserRole.RECEPTIONIST);
    expect(receptionNav.some((item) => item.href === "/clinical/treatment-plans")).toBe(true);
    expect(receptionNav.some((item) => item.href === "/clinical/radiographs")).toBe(false);
    expect(receptionNav.some((item) => item.href === "/clinical")).toBe(false);

    const financeNav = getNavItemsForRole(UserRole.FINANCE);
    expect(financeNav.some((item) => item.href === "/billing")).toBe(true);
    expect(financeNav.some((item) => item.href === "/clinical/chairside")).toBe(false);
    expect(financeNav.some((item) => item.href === "/admin")).toBe(false);

    const nurseNav = getNavItemsForRole(UserRole.NURSE);
    expect(nurseNav.some((item) => item.href === "/clinical")).toBe(true);
    expect(nurseNav.some((item) => item.href === "/clinical/chair-setup")).toBe(true);
    expect(nurseNav.some((item) => item.href === "/clinical/chair-prep")).toBe(true);
    expect(nurseNav.some((item) => item.href === "/clinical/radiographs")).toBe(false);

    const nurseNavSpineOff = getNavItemsForRole(UserRole.NURSE, { spineEnabled: false });
    expect(nurseNavSpineOff.some((item) => item.href === "/clinical/chair-prep")).toBe(false);
  });
});
