/**
 * Solo-clinic presentation pass: the "Insurance claims" link on /billing
 * (src/app/(dashboard)/billing/billing-client.tsx) should move from a
 * primary toolbar button to a de-emphasized text link for solo clinics —
 * still reachable, just not front-and-center, since a solo practice is
 * disproportionately cash/self-pay (see the proposal doc, §5.2). Enterprise
 * keeps the toolbar button unchanged.
 */
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("@/app/(dashboard)/features/billing/actions", () => ({
  createInvoice: vi.fn(),
  markInvoiceSent: vi.fn(),
  recordPayment: vi.fn(),
}));

afterEach(() => {
  cleanup();
});

async function renderBilling(overrides: Record<string, unknown> = {}) {
  const { BillingClient } = await import(
    "@/app/(dashboard)/billing/billing-client"
  );
  return render(
    createElement(BillingClient, {
      invoices: [],
      patients: [],
      procedures: [],
      countryCode: "AE",
      ...overrides,
    }),
  );
}

describe("BillingClient solo insurance-claims link", () => {
  it("keeps Insurance claims in the primary action toolbar for Enterprise (isSolo=false, the default)", async () => {
    await renderBilling({ isSolo: false });
    const heading = screen.getByRole("heading", { name: "Billing" });
    const link = screen.getByRole("link", { name: "Insurance claims" });
    // Enterprise: the link lives in the toolbar, NOT inside the heading's
    // own header block (where the solo text-link variant would be).
    expect(heading.parentElement!.contains(link)).toBe(false);
  });

  it("moves Insurance claims into the header block as a de-emphasized text link for solo clinics", async () => {
    await renderBilling({ isSolo: true });
    const heading = screen.getByRole("heading", { name: "Billing" });
    const links = screen.getAllByRole("link", { name: "Insurance claims" });
    // exactly one instance -- not both the toolbar button AND the text-link
    // variant rendered at once.
    expect(links).toHaveLength(1);
    expect(heading.parentElement!.contains(links[0])).toBe(true);
  });
});
