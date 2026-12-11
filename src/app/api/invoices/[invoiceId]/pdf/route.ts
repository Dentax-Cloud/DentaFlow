export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { generateInvoicePdf } from "@/lib/billing/invoice-pdf";
import { requirePermission } from "@/lib/rbac/guard";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requireTenantContext } from "@/lib/tenant/context";

/**
 * On-demand invoice PDF (the "View invoice" action). Reuses the same
 * tenant-scoped generator already used for emailed invoices
 * (`@/lib/billing/invoice-pdf`) — this was built but never had a route
 * exposing it for direct viewing/printing, which is the gap this closes.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ invoiceId: string }> },
) {
  const { invoiceId } = await params;

  const ctx = await requireTenantContext();
  await requirePermission(PERMISSIONS.billing.read);

  // generateInvoicePdf itself scopes the lookup by tenantId (deletedAt: null
  // included) and returns null for a missing or cross-tenant invoice, so a
  // separate existence check here would just be a redundant query.
  const bytes = await generateInvoicePdf(ctx.tenantId, invoiceId);

  if (!bytes) {
    return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="invoice-${invoiceId}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
