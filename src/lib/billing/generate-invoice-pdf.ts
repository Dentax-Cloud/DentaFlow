import {
  PDFDocument,
  PDFFont,
  PDFImage,
  PDFPage,
  StandardFonts,
  rgb,
  degrees,
  type Color,
} from "pdf-lib";
import { formatCurrency, getCountryProfile } from "@/lib/countries";
import { INDIA_EXEMPT_SERVICE_SAC } from "@/lib/billing/india-gst";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type InvoicePdfLineItem = {
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  procedureCode?: string | null;
  itemType?: string | null;
  hsnSacCode?: string | null;
  gstRate?: number | null;
  cgstAmount?: number | null;
  sgstAmount?: number | null;
  igstAmount?: number | null;
};

export type InvoicePdfInput = {
  clinicName: string;
  clinicAddress?: string | null;
  clinicPhone?: string | null;
  clinicEmail?: string | null;
  /** Tenant.logoUrl — embedded in the header when reachable; falls back to a monogram. */
  clinicLogoUrl?: string | null;
  taxNumber?: string | null;
  invoiceNumber: string;
  invoiceRef?: string | null;
  invoiceDate: Date;
  dueDate?: Date | null;
  patientName: string;
  patientPhone?: string | null;
  /** Pre-formatted address lines (street / city, state / etc.) — already assembled by the caller. */
  patientAddressLines?: string[];
  items: InvoicePdfLineItem[];
  subtotal: number;
  /** Only shown when > 0 — not currently a populated feature, rendered defensively. */
  discount?: number;
  discountReason?: string | null;
  tax: number;
  taxName?: string | null;
  total: number;
  currency: string;
  countryCode: string;
  isIndiaGst?: boolean;
  exemptSubtotal?: number;
  taxableSubtotal?: number;
  cgstTotal?: number;
  sgstTotal?: number;
  igstTotal?: number;
  insuranceAmount: number;
  patientAmount: number;
  providerCode?: string | null;
  networkType?: string | null;
  preAuthCode?: string | null;
  status: string;
  amountPaid: number;
  balanceDue: number;
  notes?: string | null;
  receiptPaymentAmount?: number;
  receiptPaymentMethod?: string;
  receiptPaymentDate?: Date;
};

// ---------------------------------------------------------------------------
// Layout constants
// ---------------------------------------------------------------------------

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN_X = 42;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2; // 511
const CONTENT_RIGHT = MARGIN_X + CONTENT_WIDTH; // 553
const FOOTER_RESERVED = 58;
const HEADER_HEIGHT = 100;

const COLOR = {
  accent: rgb(0.067, 0.267, 0.431),
  accentDark: rgb(0.043, 0.188, 0.306),
  accentTint: rgb(0.91, 0.94, 0.97),
  ink: rgb(0.11, 0.13, 0.16),
  muted: rgb(0.44, 0.47, 0.52),
  mutedLight: rgb(0.62, 0.65, 0.69),
  border: rgb(0.82, 0.84, 0.88),
  rowAlt: rgb(0.965, 0.97, 0.975),
  white: rgb(1, 1, 1),
  headerSubtext: rgb(0.84, 0.88, 0.93),
  success: rgb(0.09, 0.45, 0.27),
  successTint: rgb(0.89, 0.96, 0.91),
  warn: rgb(0.62, 0.42, 0.04),
  warnTint: rgb(1, 0.96, 0.85),
  danger: rgb(0.72, 0.16, 0.16),
  dangerTint: rgb(1, 0.92, 0.92),
  watermark: rgb(0.55, 0.57, 0.6),
} as const;

type TextOpts = {
  size?: number;
  bold?: boolean;
  italic?: boolean;
  color?: Color;
  opacity?: number;
  rotate?: ReturnType<typeof degrees>;
};

// ---------------------------------------------------------------------------
// Small pure helpers
// ---------------------------------------------------------------------------

function formatDate(date: Date, countryCode: string): string {
  const { locale } = getCountryProfile(countryCode);
  return date.toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric" });
}

function wrapText(font: PDFFont, text: string, size: number, maxWidth: number): string[] {
  if (!text) return [""];
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[1]![0]!).toUpperCase();
}

function statusStyle(status: string): { label: string; fg: Color; bg: Color } {
  const s = status.toUpperCase();
  if (s === "PAID") return { label: "PAID", fg: COLOR.success, bg: COLOR.successTint };
  if (s === "DRAFT") return { label: "DRAFT", fg: COLOR.warn, bg: COLOR.warnTint };
  if (s === "OVERDUE") return { label: "OVERDUE", fg: COLOR.danger, bg: COLOR.dangerTint };
  if (s === "VOID" || s === "REFUNDED") return { label: s, fg: COLOR.muted, bg: rgb(0.93, 0.94, 0.95) };
  return { label: s.replace(/_/g, " "), fg: COLOR.accent, bg: COLOR.accentTint };
}

// The base-14 PDF fonts used here are encoded as WinAnsi (~CP1252), which
// cannot represent every Unicode character — notably the Indian Rupee sign
// (₹, U+20B9), which postdates that encoding. Left unhandled, pdf-lib throws
// on the first widthOfTextAtSize/drawText call, so *every* India-tenant
// invoice would fail to generate. Known substitutions are applied first;
// anything else unencodable falls back to "?" rather than crashing.
const FONT_SAFE_REPLACEMENTS: Array<[string, string]> = [["₹", "Rs."]];
const fontSafeCharCache = new Map<string, boolean>();

function isFontSafeChar(font: PDFFont, ch: string): boolean {
  const cached = fontSafeCharCache.get(ch);
  if (cached !== undefined) return cached;
  let safe: boolean;
  try {
    font.widthOfTextAtSize(ch, 10);
    safe = true;
  } catch {
    safe = false;
  }
  fontSafeCharCache.set(ch, safe);
  return safe;
}

function sanitizeForFont(font: PDFFont, text: string): string {
  let out = text;
  for (const [from, to] of FONT_SAFE_REPLACEMENTS) {
    if (out.includes(from)) out = out.split(from).join(to);
  }
  let needsFallback = false;
  for (const ch of out) {
    if (!isFontSafeChar(font, ch)) {
      needsFallback = true;
      break;
    }
  }
  if (!needsFallback) return out;
  let result = "";
  for (const ch of out) {
    result += isFontSafeChar(font, ch) ? ch : "?";
  }
  return result;
}

/** Best-effort logo fetch; any failure silently falls back to a monogram. Never throws. */
async function tryEmbedLogo(doc: PDFDocument, url: string | null | undefined): Promise<PDFImage | null> {
  if (!url) return null;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    let res: Response;
    try {
      res = await fetch(url, { signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
    if (!res.ok) return null;
    const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
    const bytes = new Uint8Array(await res.arrayBuffer());
    const looksPng = contentType.includes("png") || /\.png(\?|$)/i.test(url);
    const looksJpg = contentType.includes("jpeg") || contentType.includes("jpg") || /\.jpe?g(\?|$)/i.test(url);
    if (looksPng) return await doc.embedPng(bytes);
    if (looksJpg) return await doc.embedJpg(bytes);
    try {
      return await doc.embedPng(bytes);
    } catch {
      return await doc.embedJpg(bytes);
    }
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Renderer — owns the current page/cursor and every drawing primitive used
// by buildInvoicePdfBytes below. Keeping this as one class (rather than
// splitting table-drawing from totals-drawing into free functions) avoids
// reaching into its font/page state from the outside.
// ---------------------------------------------------------------------------

const COLS = {
  code: { x: MARGIN_X, w: 60 },
  desc: { x: MARGIN_X + 60, w: 235 },
  qty: { x: MARGIN_X + 60 + 235, w: 35 },
  unit: { x: MARGIN_X + 60 + 235 + 35, w: 85 },
  amount: { x: MARGIN_X + 60 + 235 + 35 + 85, w: 94 },
} as const;

class InvoiceRenderer {
  readonly pages: PDFPage[] = [];
  private page!: PDFPage;
  y = 0;

  constructor(
    private readonly doc: PDFDocument,
    private readonly font: PDFFont,
    private readonly fontBold: PDFFont,
    private readonly fontItalic: PDFFont,
    private readonly logo: PDFImage | null,
    private readonly input: InvoicePdfInput,
    private readonly isReceipt: boolean,
  ) {}

  // -- primitives -------------------------------------------------------------

  box(x: number, y: number, width: number, height: number, color: Color, borderColor: Color = COLOR.border) {
    this.page.drawRectangle({ x, y, width, height, color, borderColor, borderWidth: 0.75 });
  }

  fill(x: number, y: number, width: number, height: number, color: Color) {
    this.page.drawRectangle({ x, y, width, height, color });
  }

  hline(x1: number, x2: number, y: number, color: Color = COLOR.border, thickness = 0.75) {
    this.page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness, color });
  }

  text(str: string, x: number, y: number, opts: TextOpts = {}) {
    const font = opts.italic ? this.fontItalic : opts.bold ? this.fontBold : this.font;
    const safe = sanitizeForFont(font, str);
    this.page.drawText(safe, {
      x,
      y,
      size: opts.size ?? 10,
      font,
      color: opts.color ?? COLOR.ink,
      opacity: opts.opacity,
      rotate: opts.rotate,
    });
  }

  textRight(str: string, rightX: number, y: number, opts: TextOpts = {}) {
    const font = opts.italic ? this.fontItalic : opts.bold ? this.fontBold : this.font;
    const size = opts.size ?? 10;
    const safe = sanitizeForFont(font, str);
    this.text(safe, rightX - font.widthOfTextAtSize(safe, size), y, opts);
  }

  textCenter(str: string, centerX: number, y: number, opts: TextOpts = {}) {
    const font = opts.italic ? this.fontItalic : opts.bold ? this.fontBold : this.font;
    const size = opts.size ?? 10;
    const safe = sanitizeForFont(font, str);
    this.text(safe, centerX - font.widthOfTextAtSize(safe, size) / 2, y, opts);
  }

  wrap(text: string, size: number, maxWidth: number): string[] {
    return wrapText(this.font, sanitizeForFont(this.font, text), size, maxWidth);
  }

  // -- page / header lifecycle -------------------------------------------------

  start() {
    this.newPage(false);
  }

  private newPage(continuation: boolean) {
    const page = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.pages.push(page);
    this.page = page;
    this.y = continuation ? this.drawContinuationHeader() : this.drawMainHeader();
  }

  /** Ensure `height` of vertical room remains above the footer; if not, start a new page (optionally redrawing a table header). */
  ensureSpace(height: number, redrawTableHeader?: () => void): boolean {
    if (this.y - height < FOOTER_RESERVED) {
      this.newPage(true);
      redrawTableHeader?.();
      return true;
    }
    return false;
  }

  private drawMainHeader(): number {
    const input = this.input;
    const bandBottom = PAGE_HEIGHT - HEADER_HEIGHT;
    this.fill(0, bandBottom, PAGE_WIDTH, HEADER_HEIGHT, COLOR.accent);

    const markSize = 54;
    const markX = MARGIN_X;
    const markY = bandBottom + (HEADER_HEIGHT - markSize) / 2;

    if (this.logo) {
      this.fill(markX, markY, markSize, markSize, COLOR.white);
      const fit = this.logo.scaleToFit(markSize - 10, markSize - 10);
      this.page.drawImage(this.logo, {
        x: markX + (markSize - fit.width) / 2,
        y: markY + (markSize - fit.height) / 2,
        width: fit.width,
        height: fit.height,
      });
    } else {
      this.fill(markX, markY, markSize, markSize, COLOR.accentDark);
      this.textCenter(initials(input.clinicName), markX + markSize / 2, markY + markSize / 2 - 7, {
        size: 18,
        bold: true,
        color: COLOR.white,
      });
    }

    const textX = markX + markSize + 16;
    this.text(input.clinicName, textX, bandBottom + HEADER_HEIGHT - 34, { size: 17, bold: true, color: COLOR.white });
    const contactParts = [input.clinicAddress, input.clinicPhone, input.clinicEmail].filter(
      (part): part is string => Boolean(part && part.trim()),
    );
    if (contactParts.length > 0) {
      this.text(contactParts.join("   ·   "), textX, bandBottom + HEADER_HEIGHT - 50, { size: 9, color: COLOR.headerSubtext });
    }

    // The invoice number/reference is shown once, in the meta box below —
    // repeating it here would collide with a long clinic contact line.
    const title = this.isReceipt ? "PAYMENT RECEIPT" : "TAX INVOICE";
    this.textRight(title, CONTENT_RIGHT, bandBottom + HEADER_HEIGHT - 40, { size: 15, bold: true, color: COLOR.white });

    return this.drawMetaRow(bandBottom);
  }

  private drawMetaRow(headerBottom: number): number {
    const input = this.input;
    const y = headerBottom - 20;

    const leftX = MARGIN_X;
    this.text("BILL TO", leftX, y, { size: 8, bold: true, color: COLOR.mutedLight });
    let leftY = y - 16;
    this.text(input.patientName, leftX, leftY, { size: 12.5, bold: true });
    leftY -= 15;
    if (input.patientPhone) {
      this.text(input.patientPhone, leftX, leftY, { size: 9.5, color: COLOR.muted });
      leftY -= 13;
    }
    for (const line of input.patientAddressLines ?? []) {
      if (!line) continue;
      this.text(line, leftX, leftY, { size: 9.5, color: COLOR.muted });
      leftY -= 13;
    }

    const boxWidth = 220;
    const boxX = CONTENT_RIGHT - boxWidth;
    const rows: Array<[string, string]> = [["Invoice #", input.invoiceNumber]];
    if (input.invoiceRef) rows.push(["Reference", input.invoiceRef]);
    rows.push(["Issue date", formatDate(input.invoiceDate, input.countryCode)]);
    if (input.dueDate) rows.push(["Due date", formatDate(input.dueDate, input.countryCode)]);

    const pillHeight = 18;
    const rowHeight = 15.5;
    const boxHeight = pillHeight + 10 + rows.length * rowHeight + 10;
    const boxTop = y + 4;
    const boxBottom = boxTop - boxHeight;

    this.box(boxX, boxBottom, boxWidth, boxHeight, COLOR.accentTint);

    const { label, fg, bg } = statusStyle(input.status);
    const pillTextSize = 8.5;
    const pillWidth = this.fontBold.widthOfTextAtSize(label, pillTextSize) + 16;
    const pillX = boxX + boxWidth - 10 - pillWidth;
    const pillY = boxTop - 10 - pillHeight;
    this.fill(pillX, pillY, pillWidth, pillHeight, bg);
    this.textCenter(label, pillX + pillWidth / 2, pillY + 5.5, { size: pillTextSize, bold: true, color: fg });

    let rowY = pillY - 14;
    for (const [rowLabel, rowValue] of rows) {
      this.text(rowLabel, boxX + 10, rowY, { size: 9, color: COLOR.muted });
      this.textRight(rowValue, boxX + boxWidth - 10, rowY, { size: 9.5, bold: true });
      rowY -= rowHeight;
    }

    return Math.min(leftY, boxBottom) - 18;
  }

  private drawContinuationHeader(): number {
    const input = this.input;
    const y = PAGE_HEIGHT - 32;
    this.text(input.clinicName, MARGIN_X, y, { size: 10, bold: true, color: COLOR.muted });
    this.textRight(`Invoice ${input.invoiceNumber} — continued`, CONTENT_RIGHT, y, { size: 9, color: COLOR.muted });
    this.hline(MARGIN_X, CONTENT_RIGHT, y - 10, COLOR.border);
    return y - 10 - 18;
  }

  // -- line items table ---------------------------------------------------------

  drawTableHeader = () => {
    const headerHeight = 22;
    this.fill(MARGIN_X, this.y - headerHeight, CONTENT_WIDTH, headerHeight, COLOR.accentTint);
    const ty = this.y - headerHeight + 7;
    this.text("CODE", COLS.code.x + 6, ty, { size: 8, bold: true, color: COLOR.accentDark });
    this.text("DESCRIPTION", COLS.desc.x + 6, ty, { size: 8, bold: true, color: COLOR.accentDark });
    this.textRight("QTY", COLS.qty.x + COLS.qty.w - 6, ty, { size: 8, bold: true, color: COLOR.accentDark });
    this.textRight("UNIT PRICE", COLS.unit.x + COLS.unit.w - 6, ty, { size: 8, bold: true, color: COLOR.accentDark });
    this.textRight("AMOUNT", COLS.amount.x + COLS.amount.w - 6, ty, { size: 8, bold: true, color: COLOR.accentDark });
    this.hline(MARGIN_X, CONTENT_RIGHT, this.y - headerHeight, COLOR.accent, 1);
    this.y -= headerHeight;
  };

  drawItemRow(item: InvoicePdfLineItem, index: number, money: (n: number) => string) {
    const isIndia = this.input.isIndiaGst === true;
    const descLines = this.wrap(item.description, 9.5, COLS.desc.w - 12);
    const metaLine = isIndia
      ? item.itemType === "GOOD"
        ? `HSN ${item.hsnSacCode ?? "—"}${item.gstRate != null ? ` · GST ${item.gstRate}%` : ""}`
        : `SAC ${item.hsnSacCode ?? INDIA_EXEMPT_SERVICE_SAC} · Exempt`
      : null;

    const lineHeight = 11.5;
    const rowHeight = 7 + descLines.length * lineHeight + (metaLine ? lineHeight : 0) + 6;

    this.ensureSpace(rowHeight, this.drawTableHeader);

    if (index % 2 === 1) {
      this.fill(MARGIN_X, this.y - rowHeight, CONTENT_WIDTH, rowHeight, COLOR.rowAlt);
    }
    let ty = this.y - 15;
    this.text(item.procedureCode ?? "—", COLS.code.x + 6, ty, { size: 9, color: COLOR.muted });
    this.textRight(String(item.quantity), COLS.qty.x + COLS.qty.w - 6, ty, { size: 9.5 });
    this.textRight(money(item.unitPrice), COLS.unit.x + COLS.unit.w - 6, ty, { size: 9.5 });
    this.textRight(money(item.total), COLS.amount.x + COLS.amount.w - 6, ty, { size: 9.5, bold: true });
    for (const line of descLines) {
      this.text(line, COLS.desc.x + 6, ty, { size: 9.5 });
      ty -= lineHeight;
    }
    if (metaLine) {
      this.text(metaLine, COLS.desc.x + 6, ty, { size: 8, italic: true, color: COLOR.muted });
    }
    this.hline(MARGIN_X, CONTENT_RIGHT, this.y - rowHeight, COLOR.border, 0.5);
    this.y -= rowHeight;
  }

  // -- totals / insurance / payment / notes ------------------------------------

  drawTotalsAndInsurance(money: (n: number) => string) {
    const input = this.input;
    const isIndia = input.isIndiaGst === true;
    const totalsWidth = 230;
    const insuranceWidth = CONTENT_WIDTH - totalsWidth - 16;
    const needsInsuranceBox = input.insuranceAmount > 0 || Boolean(input.providerCode);
    const rowHeight = 15.5;

    type Row = { label: string; value: string; muted?: boolean };
    const totalsRows: Row[] = [];
    if (isIndia) {
      if ((input.exemptSubtotal ?? 0) > 0) totalsRows.push({ label: "Exempt services subtotal", value: money(input.exemptSubtotal ?? 0) });
      if ((input.taxableSubtotal ?? 0) > 0) totalsRows.push({ label: "Taxable goods subtotal", value: money(input.taxableSubtotal ?? 0) });
      if ((input.cgstTotal ?? 0) > 0) totalsRows.push({ label: "CGST", value: money(input.cgstTotal ?? 0) });
      if ((input.sgstTotal ?? 0) > 0) totalsRows.push({ label: "SGST", value: money(input.sgstTotal ?? 0) });
      if ((input.igstTotal ?? 0) > 0) totalsRows.push({ label: "IGST", value: money(input.igstTotal ?? 0) });
    } else {
      totalsRows.push({ label: "Subtotal", value: money(input.subtotal) });
      if ((input.discount ?? 0) > 0) {
        totalsRows.push({ label: input.discountReason ?? "Discount", value: `−${money(input.discount ?? 0)}`, muted: true });
      }
      if (input.tax > 0) totalsRows.push({ label: input.taxName ?? "Tax", value: money(input.tax) });
    }

    const insuranceRows: Array<[string, string]> = [];
    if (input.providerCode) {
      insuranceRows.push(["Provider", `${input.providerCode}${input.networkType ? ` · ${input.networkType}` : ""}`]);
    }
    if (input.preAuthCode) insuranceRows.push(["Pre-auth", input.preAuthCode]);
    if (needsInsuranceBox) {
      insuranceRows.push(["Insurer portion", money(input.insuranceAmount)]);
      insuranceRows.push(["Patient portion", money(input.patientAmount)]);
    }

    const totalsBoxHeight = 14 + totalsRows.length * rowHeight + 10 + 22 + 10;
    const insuranceBoxHeight = needsInsuranceBox ? 30 + insuranceRows.length * rowHeight : 0;
    const sectionHeight = Math.max(totalsBoxHeight, insuranceBoxHeight);

    this.ensureSpace(14 + sectionHeight);
    this.y -= 14;
    const top = this.y;
    const totalsBoxX = CONTENT_RIGHT - totalsWidth;

    if (needsInsuranceBox) {
      this.box(MARGIN_X, top - insuranceBoxHeight, insuranceWidth, insuranceBoxHeight, COLOR.white);
      let iy = top - 16;
      this.text("INSURANCE SPLIT", MARGIN_X + 12, iy, { size: 8, bold: true, color: COLOR.accentDark });
      iy -= 15;
      for (const [label, value] of insuranceRows) {
        this.text(label, MARGIN_X + 12, iy, { size: 9, color: COLOR.muted });
        this.textRight(value, MARGIN_X + insuranceWidth - 12, iy, { size: 9.5, bold: true });
        iy -= rowHeight;
      }
    }

    this.box(totalsBoxX, top - totalsBoxHeight, totalsWidth, totalsBoxHeight, COLOR.white);
    let ty = top - 14;
    for (const row of totalsRows) {
      this.text(row.label, totalsBoxX + 12, ty, { size: 9, color: row.muted ? COLOR.muted : COLOR.ink });
      this.textRight(row.value, totalsBoxX + totalsWidth - 12, ty, { size: 9.5, bold: !row.muted, color: row.muted ? COLOR.muted : COLOR.ink });
      ty -= rowHeight;
    }
    ty -= 4;
    this.hline(totalsBoxX + 12, totalsBoxX + totalsWidth - 12, ty);
    ty -= 16;
    this.text("TOTAL", totalsBoxX + 12, ty, { size: 11, bold: true, color: COLOR.accentDark });
    this.textRight(money(input.total), totalsBoxX + totalsWidth - 12, ty, { size: 12.5, bold: true, color: COLOR.accentDark });

    this.y = top - sectionHeight - 14;
    this.drawAmountPaidAndBalance(money, totalsBoxX, totalsWidth);
  }

  private drawAmountPaidAndBalance(money: (n: number) => string, boxX: number, boxWidth: number) {
    const input = this.input;
    const height = 44;
    this.ensureSpace(height);
    const top = this.y;
    const balanceCleared = input.balanceDue <= 0;
    this.box(boxX, top - height, boxWidth, height, balanceCleared ? COLOR.successTint : COLOR.dangerTint);
    this.text("Amount paid", boxX + 12, top - 15, { size: 9, color: COLOR.muted });
    this.textRight(money(input.amountPaid), boxX + boxWidth - 12, top - 15, { size: 9.5, bold: true });
    this.text(balanceCleared ? "PAID IN FULL" : "Balance due", boxX + 12, top - 33, {
      size: balanceCleared ? 10 : 9,
      bold: true,
      color: balanceCleared ? COLOR.success : COLOR.danger,
    });
    if (!balanceCleared) {
      this.textRight(money(input.balanceDue), boxX + boxWidth - 12, top - 33, { size: 11, bold: true, color: COLOR.danger });
    }
    this.y = top - height - 14;
  }

  drawPaymentReceipt(money: (n: number) => string) {
    const input = this.input;
    const height = 56;
    this.ensureSpace(height);
    const top = this.y;
    this.box(MARGIN_X, top - height, CONTENT_WIDTH, height, COLOR.successTint);
    this.text("PAYMENT RECEIVED", MARGIN_X + 12, top - 16, { size: 8.5, bold: true, color: COLOR.success });
    this.text(`Amount received: ${money(input.receiptPaymentAmount ?? 0)}`, MARGIN_X + 12, top - 32, { size: 9.5 });
    const extras: string[] = [];
    if (input.receiptPaymentMethod) extras.push(`Method: ${input.receiptPaymentMethod.replace(/_/g, " ")}`);
    if (input.receiptPaymentDate) extras.push(`Paid on: ${formatDate(input.receiptPaymentDate, input.countryCode)}`);
    if (extras.length > 0) this.text(extras.join("   ·   "), MARGIN_X + 12, top - 46, { size: 9, color: COLOR.muted });
    this.y = top - height - 14;
  }

  drawNotes() {
    const input = this.input;
    if (!input.notes || !input.notes.trim()) return;
    const noteLines = this.wrap(input.notes.trim(), 9, CONTENT_WIDTH - 24);
    const height = 14 + noteLines.length * 12 + 8;
    this.ensureSpace(height);
    const top = this.y;
    this.box(MARGIN_X, top - height, CONTENT_WIDTH, height, COLOR.white);
    this.text("NOTES", MARGIN_X + 12, top - 14, { size: 8, bold: true, color: COLOR.mutedLight });
    let ny = top - 28;
    for (const line of noteLines) {
      this.text(line, MARGIN_X + 12, ny, { size: 9, color: COLOR.muted });
      ny -= 12;
    }
    this.y = top - height - 14;
  }

  // -- footer / watermark -------------------------------------------------------

  finish() {
    const total = this.pages.length;
    const input = this.input;
    this.pages.forEach((page, i) => {
      this.page = page;
      this.hline(MARGIN_X, CONTENT_RIGHT, FOOTER_RESERVED - 14, COLOR.border);
      const footerLeft = input.taxNumber
        ? `${input.isIndiaGst ? "GSTIN" : "Tax / TRN"}: ${input.taxNumber}`
        : "Questions about this bill? Contact the clinic using the details above.";
      this.text(footerLeft, MARGIN_X, FOOTER_RESERVED - 26, { size: 7.5, color: COLOR.muted });
      this.textRight(`Page ${i + 1} of ${total}`, CONTENT_RIGHT, FOOTER_RESERVED - 26, { size: 7.5, color: COLOR.muted });
      this.textCenter(
        "This is a system-generated document and is valid without a signature.",
        PAGE_WIDTH / 2,
        FOOTER_RESERVED - 38,
        { size: 7, italic: true, color: COLOR.mutedLight },
      );

      if (input.status.toUpperCase() === "DRAFT") {
        this.text("DRAFT", 120, 330, { size: 92, bold: true, color: COLOR.watermark, opacity: 0.1, rotate: degrees(35) });
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

export async function buildInvoicePdfBytes(input: InvoicePdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontItalic = await doc.embedFont(StandardFonts.HelveticaOblique);
  const logo = await tryEmbedLogo(doc, input.clinicLogoUrl);

  const money = (amount: number) => formatCurrency(amount, input.countryCode);
  const isReceipt = input.receiptPaymentAmount != null;

  const r = new InvoiceRenderer(doc, font, fontBold, fontItalic, logo, input, isReceipt);
  r.start();

  r.ensureSpace(22);
  r.drawTableHeader();
  input.items.forEach((item, i) => r.drawItemRow(item, i, money));

  r.drawTotalsAndInsurance(money);
  if (isReceipt) r.drawPaymentReceipt(money);
  r.drawNotes();

  r.finish();
  return doc.save();
}
