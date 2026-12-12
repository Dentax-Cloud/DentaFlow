import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { PrintableInvoice, type PrintableInvoiceProps } from "@/components/billing/printable-invoice";

// jsdom does not implement a real 2D canvas rendering context, so the
// `qrcode` package's browser renderer (which calls ctx.createImageData)
// throws when run under vitest. The component only uses this for a
// cosmetic, hidden (`className="hidden"`) QR canvas — unrelated to what
// these tests assert — so stub it out rather than pull in a canvas polyfill.
vi.mock("qrcode", () => ({
  default: {
    toCanvas: vi.fn().mockResolvedValue(undefined),
  },
}));

// jsbarcode measures text via a scratch <canvas> too, which hits the same
// jsdom limitation (logged, not thrown, but noisy and irrelevant here).
vi.mock("jsbarcode", () => ({
  default: vi.fn(),
}));

afterEach(() => {
  cleanup();
});

function baseProps(overrides: Partial<PrintableInvoiceProps> = {}): PrintableInvoiceProps {
  return {
    clinicName: "Kensington Smile Studio",
    clinicAddress: "London Main Street",
    clinicPhone: "+44 7700 900123",
    invoiceNumber: "INV-000027",
    createdAt: "2026-10-14",
    patientName: "George Jones",
    items: [{ description: "Composite Resin Restoration", quantity: 1, unitPrice: 191, total: 191 }],
    subtotal: 191,
    tax: 9.55,
    total: 200.55,
    countryCode: "GB",
    ...overrides,
  };
}

describe("PrintableInvoice", () => {
  it("defaults to a DRAFT status pill when none is given", () => {
    render(createElement(PrintableInvoice, baseProps()));
    expect(screen.getByText("DRAFT")).toBeTruthy();
  });

  it("shows a custom status label instead of the default", () => {
    render(createElement(PrintableInvoice, baseProps({ status: "OVERDUE" })));
    expect(screen.getByText("OVERDUE")).toBeTruthy();
    expect(screen.queryByText("DRAFT")).toBeNull();
  });

  it("uses the invoice's real tax name/rate instead of a hardcoded 'VAT (5%)' label (regression)", () => {
    render(
      createElement(
        PrintableInvoice,
        baseProps({ taxName: "GST", taxRatePercent: 18, tax: 34.38 }),
      ),
    );
    expect(screen.getByText(/GST \(18%\)/)).toBeTruthy();
    expect(screen.queryByText(/VAT \(5%\)/)).toBeNull();
  });

  it("falls back to a plain 'Tax' label when no taxName is supplied", () => {
    render(createElement(PrintableInvoice, baseProps({ taxName: null, tax: 9.55 })));
    expect(screen.getByText("Tax")).toBeTruthy();
  });

  it("only renders the insurance split box when insurance actually applies", () => {
    const { rerender } = render(createElement(PrintableInvoice, baseProps()));
    expect(screen.queryByText("Insurance split")).toBeNull();

    rerender(
      createElement(
        PrintableInvoice,
        baseProps({ insuranceAmount: 150, patientAmount: 50, providerCode: "AVIVA" }),
      ),
    );
    expect(screen.getByText("Insurance split")).toBeTruthy();
    expect(screen.getByText("AVIVA")).toBeTruthy();
  });

  it("shows the India GST breakdown rows instead of a flat subtotal/tax when isIndiaGst is set", () => {
    render(
      createElement(
        PrintableInvoice,
        baseProps({
          isIndiaGst: true,
          countryCode: "IN",
          exemptSubtotal: 8000,
          taxableSubtotal: 900,
          cgstTotal: 54,
          sgstTotal: 54,
          tax: 108,
          total: 9008,
        }),
      ),
    );
    expect(screen.getByText("Exempt services")).toBeTruthy();
    expect(screen.getByText("CGST")).toBeTruthy();
    expect(screen.getByText("SGST")).toBeTruthy();
    expect(screen.queryByText("Subtotal")).toBeNull();
  });

  it("shows PAID IN FULL when the balance is cleared, and a red balance due otherwise", () => {
    const { rerender } = render(createElement(PrintableInvoice, baseProps({ balanceDue: 200.55 })));
    expect(screen.getByText(/Balance due/)).toBeTruthy();
    expect(screen.queryByText("PAID IN FULL")).toBeNull();

    rerender(createElement(PrintableInvoice, baseProps({ balanceDue: 0, amountPaid: 200.55 })));
    expect(screen.getByText("PAID IN FULL")).toBeTruthy();
  });

  it("renders a notes box only when notes are present", () => {
    const { rerender } = render(createElement(PrintableInvoice, baseProps()));
    expect(screen.queryByText("Notes")).toBeNull();

    rerender(createElement(PrintableInvoice, baseProps({ notes: "Please pay within 14 days." })));
    expect(screen.getByText("Notes")).toBeTruthy();
    expect(screen.getByText("Please pay within 14 days.")).toBeTruthy();
  });
});
