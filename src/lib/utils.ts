import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Generic Intl currency formatter. For any tenant/clinic-facing amount, use
 * `formatCurrency` from `@/lib/countries` instead — it is tenant-currency-aware
 * (country profile symbols, decimals, locale) and is the single source of
 * truth for clinic currency across the app. Only use this one for amounts
 * that are genuinely not tied to a tenant's currency (e.g. DentaFlow's own
 * platform-level SaaS billing in USD).
 */
export function formatCurrency(amount: number | string, currency = "USD") {
  const value = typeof amount === "string" ? parseFloat(amount) : amount;
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(value);
}

export function formatDate(date: Date | string, options?: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    ...options,
  }).format(new Date(date));
}

/** Stable date/time for SSR + client (fixed locale and timezone). */
export function formatDateTime(
  date: Date | string,
  options?: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
    ...options,
  }).format(new Date(date));
}

export function generatePatientNumber(sequence: number) {
  return `P${String(sequence).padStart(6, "0")}`;
}

export function generateInvoiceNumber(sequence: number) {
  return `INV-${String(sequence).padStart(6, "0")}`;
}
