import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildInvoicePdfBytes, type InvoicePdfInput } from "@/lib/billing/generate-invoice-pdf";

function baseInput(overrides: Partial<InvoicePdfInput> = {}): InvoicePdfInput {
  return {
    clinicName: "Kensington Smile Studio",
    clinicAddress: "London Main Street",
    clinicPhone: "+44 7700 900123",
    clinicEmail: "owner.gb.kensington@test.dentaflow.io",
    clinicLogoUrl: null,
    taxNumber: "GB123456789",
    invoiceNumber: "INV-000027",
    invoiceRef: "INV-GB-0002-DXG-20261014-0001",
    invoiceDate: new Date("2026-10-14"),
    dueDate: new Date("2026-10-28"),
    patientName: "George Jones",
    patientPhone: "+44 7700 111222",
    patientAddressLines: ["14 Baker Street", "London, NW1 6XE"],
    items: [
      {
        description: "Composite Resin Restoration — 1 Surface",
        quantity: 1,
        unitPrice: 191,
        total: 191,
        procedureCode: "GPMR-R001",
      },
      {
        description: "Material · Amalgam Condenser",
        quantity: 1,
        unitPrice: 30,
        total: 30,
        itemType: "GOOD",
      },
    ],
    subtotal: 221,
    tax: 0,
    total: 221,
    currency: "GBP",
    countryCode: "GB",
    insuranceAmount: 0,
    patientAmount: 221,
    status: "DRAFT",
    amountPaid: 0,
    balanceDue: 221,
    ...overrides,
  };
}

async function pageCount(bytes: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPageCount();
}

describe("buildInvoicePdfBytes", () => {
  it("generates a single-page PDF for a normal invoice", async () => {
    const bytes = await buildInvoicePdfBytes(baseInput());
    expect(bytes.byteLength).toBeGreaterThan(500);
    expect(await pageCount(bytes)).toBe(1);
  });

  it("never throws for India-tenant invoices using the Rupee symbol (regression)", async () => {
    // The base-14 Helvetica font used for PDF text is WinAnsi-encoded and
    // cannot represent ₹ (U+20B9) — without the sanitizer this throws and
    // every India-tenant invoice would fail to generate at all.
    const input = baseInput({
      countryCode: "IN",
      isIndiaGst: true,
      currency: "INR",
      taxNumber: "29ABCDE1234F1Z5",
      items: [
        {
          description: "Root Canal Treatment — Molar",
          quantity: 1,
          unitPrice: 8000,
          total: 8000,
          procedureCode: "D3330",
          itemType: "SERVICE",
          hsnSacCode: "999312",
        },
        {
          description: "Composite Filling Kit",
          quantity: 2,
          unitPrice: 450,
          total: 900,
          itemType: "GOOD",
          hsnSacCode: "9018",
          gstRate: 12,
        },
      ],
      subtotal: 8900,
      exemptSubtotal: 8000,
      taxableSubtotal: 900,
      cgstTotal: 54,
      sgstTotal: 54,
      tax: 108,
      total: 9008,
      insuranceAmount: 0,
      patientAmount: 9008,
      amountPaid: 9008,
      balanceDue: 0,
    });

    await expect(buildInvoicePdfBytes(input)).resolves.toBeInstanceOf(Uint8Array);
  });

  it("paginates when the line-item table overflows a single page", async () => {
    const manyItems = Array.from({ length: 30 }, (_, i) => ({
      description: `Procedure line item number ${i + 1} with a moderately long description to exercise wrapping`,
      quantity: 1,
      unitPrice: 50 + i,
      total: 50 + i,
      procedureCode: `D${1000 + i}`,
    }));
    const bytes = await buildInvoicePdfBytes(
      baseInput({ items: manyItems, subtotal: 2000, total: 2000, patientAmount: 2000, balanceDue: 2000 }),
    );
    const pages = await pageCount(bytes);
    expect(pages).toBeGreaterThan(1);
  });

  it("does not throw when the clinic logo URL is unreachable (falls back to a monogram)", async () => {
    const input = baseInput({ clinicLogoUrl: "https://example.invalid/does-not-exist.png" });
    await expect(buildInvoicePdfBytes(input)).resolves.toBeInstanceOf(Uint8Array);
  });

  it("produces a distinct 'Payment Receipt' document when a receipt payment is supplied", async () => {
    const bytes = await buildInvoicePdfBytes(
      baseInput({
        status: "PARTIAL",
        amountPaid: 100,
        balanceDue: 121,
        receiptPaymentAmount: 100,
        receiptPaymentMethod: "CARD",
        receiptPaymentDate: new Date("2026-10-20"),
      }),
    );
    expect(bytes.byteLength).toBeGreaterThan(500);
  });

  it("sanitizes arbitrary unencodable characters anywhere in the input rather than crashing", async () => {
    // Defensive: any future free-text field (patient name, notes, etc.)
    // could contain a character outside the PDF font's WinAnsi encoding.
    const input = baseInput({ patientName: "José 🙂 Núñez", notes: "VAT № reference: 🚀" });
    await expect(buildInvoicePdfBytes(input)).resolves.toBeInstanceOf(Uint8Array);
  });
});
