/**
 * Regression test for a real bug found while reviewing the Solo clinic
 * experience: src/components/layout/sidebar.tsx hardcoded
 * `<ModeBadge mode="enterprise" .../>` regardless of the tenant's actual
 * clinicMode, even though the exact same `clinicMode` prop is already used
 * correctly a few lines above to pick the Solo vs Enterprise nav items. This
 * is almost certainly the literal, direct cause of the original report
 * ("once you select any card it moves to enterprise mode") — every page
 * besides the /solo home hub renders through this shared Sidebar, so a solo
 * clinic saw "ENTERPRISE MODE" the instant they left the home hub, even
 * though the (solo)/layout.tsx header correctly showed "Solo Mode" there.
 *
 * See claude/solo-clinic-futuristic-ai-redesign-proposal.md (project docs).
 */
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
}));

// src/lib/rbac/permissions.ts builds a CLINICAL_ROLES array from the real
// UserRole enum at module scope, so it needs a real-enough value even though
// nothing in this test touches clinical-role logic directly.
const enumProxy = vi.hoisted(
  () => new Proxy({}, { get: (_target, prop) => prop }) as Record<string, string>,
);
vi.mock("@prisma/client", () => ({ UserRole: enumProxy }));

vi.mock("@/components/layout/notification-bell", () => ({
  NotificationBell: () => createElement("div", { "data-testid": "notification-bell-stub" }),
}));

vi.mock("@/lib/auth/client", () => ({
  SignOutButton: () => createElement("div", { "data-testid": "sign-out-stub" }),
}));

vi.mock("@/components/layout/accent-color-picker", () => ({
  AccentColorPicker: () => createElement("div", { "data-testid": "accent-picker-stub" }),
}));

afterEach(() => {
  cleanup();
});

async function renderSidebar(overrides: Record<string, unknown> = {}) {
  const { Sidebar } = await import("@/components/layout/sidebar");
  return render(
    createElement(Sidebar, {
      userRole: "OWNER",
      futuristicUiEnabled: true,
      ...overrides,
    }),
  );
}

describe("Sidebar mode badge reflects the tenant's actual clinicMode", () => {
  it("shows 'Solo Mode' when clinicMode is 'solo'", async () => {
    await renderSidebar({ clinicMode: "solo" });
    expect(screen.getByText("Solo Mode")).toBeTruthy();
    expect(screen.queryByText("Enterprise Mode")).toBeNull();
  });

  it("shows 'Enterprise Mode' for practice/group clinics", async () => {
    await renderSidebar({ clinicMode: "practice" });
    expect(screen.getByText("Enterprise Mode")).toBeTruthy();
    expect(screen.queryByText("Solo Mode")).toBeNull();
  });

  it("defaults to 'Enterprise Mode' when clinicMode is null/unset", async () => {
    await renderSidebar({ clinicMode: null });
    expect(screen.getByText("Enterprise Mode")).toBeTruthy();
  });
});
