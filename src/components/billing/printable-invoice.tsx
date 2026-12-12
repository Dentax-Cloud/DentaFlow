"use client";

import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";
import QRCode from "qrcode";
import { toBarcodeValue } from "@/lib/ids/barcode-utils";
import { formatDate } from "@/lib/utils";
import { formatCurrency } from "@/lib/countries";
import { Button } from "@/components/ui/button";

export type PrintableInvoiceLineItem = {
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  procedureCode?: string | null;
  itemType?: string | null;
  hsnSacCode?: string | null;
  gstRate?: number | null;
};

export type PrintableInvoiceProps = {
  clinicName: string;
  clinicAddress?: string | null;
  clinicPhone?: string | null;
  clinicEmail?: string | null;
  clinicLogoUrl?: string | null;
  taxNumber?: string | null;
  invoiceRef?: string | null;
  invoiceNumber: string;
  createdAt: string;
  dueDate?: string | null;
  /** Defaults to "DRAFT" — this is a status-aware document, not a fixed template. */
  status?: string;
  patientName: string;
  patientId?: string | null;
  patientPhone?: string | null;
  patientAddressLines?: string[];
  items: PrintableInvoiceLineItem[];
  subtotal: number;
  tax: number;
  /** Shown as `${taxName} (${taxRatePercent}%)` when both are given; falls back to "Tax". */
  taxName?: string | null;
  taxRatePercent?: number | null;
  discount?: number;
  discountReason?: string | null;
  total: number;
  amountPaid?: number;
  balanceDue?: number;
  countryCode?: string;
  isIndiaGst?: boolean;
  exemptSubtotal?: number;
  taxableSubtotal?: number;
  cgstTotal?: number;
  sgstTotal?: number;
  igstTotal?: number;
  insuranceAmount?: number;
  patientAmount?: number;
  providerCode?: string | null;
  networkType?: string | null;
  preAuthCode?: string | null;
  notes?: string | null;
};

const STATUS_STYLE: Record<string, { label: string; fg: string; bg: string }> = {
  PAID: { label: "PAID", fg: "#177345", bg: "#e3f5e8" },
  DRAFT: { label: "DRAFT", fg: "#9e6b0a", bg: "#fff5d9" },
  OVERDUE: { label: "OVERDUE", fg: "#b82929", bg: "#ffebeb" },
  VOID: { label: "VOID", fg: "#70747d", bg: "#edeef0" },
  REFUNDED: { label: "REFUNDED", fg: "#70747d", bg: "#edeef0" },
};
const DEFAULT_STATUS_STYLE = { fg: "#11446e", bg: "#e8f0f7" };

function statusStyle(status: string) {
  const s = status.toUpperCase();
  return STATUS_STYLE[s] ?? { label: s.replace(/_/g, " "), ...DEFAULT_STATUS_STYLE };
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[1]![0]!).toUpperCase();
}

export function PrintableInvoice(props: PrintableInvoiceProps) {
  const countryCode = props.countryCode ?? "AE";
  const status = props.status ?? "DRAFT";
  const { fg: statusFg, bg: statusBg, label: statusLabel } = statusStyle(status);
  const isIndia = props.isIndiaGst === true;
  const balanceCleared = (props.balanceDue ?? props.total) <= 0;
  const needsInsuranceBox = (props.insuranceAmount ?? 0) > 0 || Boolean(props.providerCode);

  const barcodeRef = useRef<SVGSVGElement>(null);
  const qrRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const code = props.invoiceRef ?? props.invoiceNumber;
    if (barcodeRef.current && code) {
      try {
        JsBarcode(barcodeRef.current, toBarcodeValue(code), {
          format: "CODE128",
          width: 1.5,
          height: 36,
          fontSize: 10,
        });
      } catch {
        // ignore
      }
    }
    if (qrRef.current) {
      void QRCode.toCanvas(qrRef.current, code, { width: 72, margin: 1 });
    }
  }, [props.invoiceRef, props.invoiceNumber]);

  function handlePrint() {
    window.print();
  }

  const money = (amount: number) => formatCurrency(amount, countryCode);

  return (
    // Deliberately always a white "paper" surface, independent of the app's
    // light/dark theme — a printed/emailed document should look like paper
    // in both modes, so colors here are literal, not semantic theme tokens.
    <div className="mx-auto max-w-2xl overflow-hidden rounded-lg border border-gray-200 bg-white text-sm text-gray-900 shadow-sm print:border-0 print:shadow-none">
      <div className="flex items-center justify-between gap-4 bg-[#11446e] px-6 py-5 text-white">
        <div className="flex items-center gap-3">
          {props.clinicLogoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={props.clinicLogoUrl}
              alt=""
              className="h-12 w-12 rounded bg-white object-contain p-1"
            />
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded bg-[#0b304e] text-base font-bold">
              {initials(props.clinicName)}
            </div>
          )}
          <div>
            <h2 className="text-lg font-bold leading-tight">{props.clinicName}</h2>
            <p className="text-xs text-[#d6e2ec]">
              {[props.clinicAddress, props.clinicPhone, props.clinicEmail].filter(Boolean).join("   ·   ")}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right text-lg font-bold">TAX INVOICE</div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4 px-6 pt-5">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Bill to</div>
          <div className="mt-1 font-semibold">{props.patientName}</div>
          {props.patientId && <div className="font-mono text-xs text-gray-500">{props.patientId}</div>}
          {props.patientPhone && <div className="text-xs text-gray-500">{props.patientPhone}</div>}
          {(props.patientAddressLines ?? []).map((line) => (
            <div key={line} className="text-xs text-gray-500">
              {line}
            </div>
          ))}
        </div>

        <div className="w-56 shrink-0 rounded-md border border-gray-200 bg-[#f3f7fa] p-3">
          <div className="mb-2 flex justify-end">
            <span
              className="rounded px-2 py-0.5 text-[11px] font-bold"
              style={{ color: statusFg, backgroundColor: statusBg }}
            >
              {statusLabel}
            </span>
          </div>
          <dl className="space-y-1 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Invoice #</dt>
              <dd className="font-semibold">{props.invoiceNumber}</dd>
            </div>
            {props.invoiceRef && (
              <div className="flex justify-between gap-2">
                <dt className="text-gray-500">Reference</dt>
                <dd className="font-mono">{props.invoiceRef}</dd>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Issue date</dt>
              <dd className="font-semibold">{formatDate(props.createdAt)}</dd>
            </div>
            {props.dueDate && (
              <div className="flex justify-between gap-2">
                <dt className="text-gray-500">Due date</dt>
                <dd className="font-semibold">{formatDate(props.dueDate)}</dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      <div className="mt-5 px-6">
        <div className="flex items-center justify-center">
          <canvas ref={qrRef} className="hidden" />
        </div>
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-[#11446e] bg-[#e8f0f7] text-[11px] uppercase tracking-wide text-[#0b304e]">
              <th className="px-2 py-2 font-semibold">Code</th>
              <th className="px-2 py-2 font-semibold">Description</th>
              <th className="px-2 py-2 text-right font-semibold">Qty</th>
              <th className="px-2 py-2 text-right font-semibold">Unit price</th>
              <th className="px-2 py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {props.items.map((item, i) => {
              const metaLine = isIndia
                ? item.itemType === "GOOD"
                  ? `HSN ${item.hsnSacCode ?? "—"}${item.gstRate != null ? ` · GST ${item.gstRate}%` : ""}`
                  : item.hsnSacCode
                    ? `SAC ${item.hsnSacCode} · Exempt`
                    : null
                : null;
              return (
                <tr key={i} className={i % 2 === 1 ? "bg-gray-50" : undefined}>
                  <td className="px-2 py-2 align-top text-xs text-gray-500">{item.procedureCode ?? "—"}</td>
                  <td className="px-2 py-2 align-top">
                    <div>{item.description}</div>
                    {metaLine && <div className="text-xs italic text-gray-500">{metaLine}</div>}
                  </td>
                  <td className="px-2 py-2 text-right align-top">{item.quantity}</td>
                  <td className="px-2 py-2 text-right align-top">{money(item.unitPrice)}</td>
                  <td className="px-2 py-2 text-right align-top font-semibold">{money(item.total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap gap-4 px-6">
        {needsInsuranceBox && (
          <div className="min-w-[220px] flex-1 rounded-md border border-gray-200 p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#0b304e]">Insurance split</div>
            <div className="mt-2 space-y-1 text-xs">
              {props.providerCode && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Provider</span>
                  <span className="font-semibold">
                    {props.providerCode}
                    {props.networkType ? ` · ${props.networkType}` : ""}
                  </span>
                </div>
              )}
              {props.preAuthCode && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Pre-auth</span>
                  <span className="font-semibold">{props.preAuthCode}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-gray-500">Insurer portion</span>
                <span className="font-semibold">{money(props.insuranceAmount ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Patient portion</span>
                <span className="font-semibold">{money(props.patientAmount ?? props.total)}</span>
              </div>
            </div>
          </div>
        )}

        <div className="w-56 shrink-0 rounded-md border border-gray-200 p-3">
          <div className="space-y-1 text-xs">
            {isIndia ? (
              <>
                {(props.exemptSubtotal ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Exempt services</span>
                    <span>{money(props.exemptSubtotal ?? 0)}</span>
                  </div>
                )}
                {(props.taxableSubtotal ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Taxable goods</span>
                    <span>{money(props.taxableSubtotal ?? 0)}</span>
                  </div>
                )}
                {(props.cgstTotal ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">CGST</span>
                    <span>{money(props.cgstTotal ?? 0)}</span>
                  </div>
                )}
                {(props.sgstTotal ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">SGST</span>
                    <span>{money(props.sgstTotal ?? 0)}</span>
                  </div>
                )}
                {(props.igstTotal ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">IGST</span>
                    <span>{money(props.igstTotal ?? 0)}</span>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="flex justify-between">
                  <span className="text-gray-500">Subtotal</span>
                  <span>{money(props.subtotal)}</span>
                </div>
                {(props.discount ?? 0) > 0 && (
                  <div className="flex justify-between text-gray-500">
                    <span>{props.discountReason ?? "Discount"}</span>
                    <span>−{money(props.discount ?? 0)}</span>
                  </div>
                )}
                {props.tax > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">
                      {props.taxName ?? "Tax"}
                      {props.taxRatePercent != null ? ` (${props.taxRatePercent}%)` : ""}
                    </span>
                    <span>{money(props.tax)}</span>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="mt-2 flex justify-between border-t border-gray-200 pt-2 text-sm font-bold text-[#0b304e]">
            <span>Total</span>
            <span>{money(props.total)}</span>
          </div>
        </div>
      </div>

      <div className="mt-4 px-6">
        <div
          className="flex items-center justify-between rounded-md border border-gray-200 px-3 py-2"
          style={{ backgroundColor: balanceCleared ? "#e3f5e8" : "#ffebeb" }}
        >
          <div className="text-xs">
            <span className="text-gray-500">Amount paid </span>
            <span className="font-semibold">{money(props.amountPaid ?? 0)}</span>
          </div>
          {balanceCleared ? (
            <span className="text-sm font-bold" style={{ color: "#177345" }}>
              PAID IN FULL
            </span>
          ) : (
            <div className="text-right text-xs">
              <span className="text-gray-500">Balance due </span>
              <span className="text-sm font-bold" style={{ color: "#b82929" }}>
                {money(props.balanceDue ?? props.total)}
              </span>
            </div>
          )}
        </div>
      </div>

      {props.notes && (
        <div className="mt-4 px-6">
          <div className="rounded-md border border-gray-200 p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Notes</div>
            <p className="mt-1 text-xs text-gray-600">{props.notes}</p>
          </div>
        </div>
      )}

      <div className="mt-5 flex items-center justify-between gap-4 px-6">
        <svg ref={barcodeRef} className="h-9" />
        <p className="shrink-0 text-xs text-gray-400">Thank you for choosing {props.clinicName}</p>
      </div>

      <div className="flex items-center justify-between gap-4 border-t border-gray-200 px-6 py-3 text-[10px] text-gray-400">
        <span>{props.taxNumber ? `${isIndia ? "GSTIN" : "Tax / TRN"}: ${props.taxNumber}` : "Questions about this bill? Contact the clinic above."}</span>
        <span className="italic">System-generated — valid without a signature.</span>
      </div>

      <div className="px-6 pb-6 print:hidden">
        <Button className="w-full" onClick={handlePrint}>
          Print invoice
        </Button>
      </div>
    </div>
  );
}
