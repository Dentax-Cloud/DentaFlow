import { requireRouteAccess } from "@/lib/rbac/require-route-access";
import { getPatients } from "@/app/(dashboard)/features/patients/actions";
import { getInvoices, getProcedureCatalog } from "@/app/(dashboard)/features/billing/actions";
import { serializeDecimal, serializeEntity } from "@/lib/utils/serialize";
import { hasPermission, PERMISSIONS } from "@/lib/rbac/permissions";
import { requireStaffMemberRole } from "@/lib/rbac/staff-role";
import { BillingClient } from "./billing-client";
import { isSoloClinic } from "@/lib/clinic-type";

export default async function BillingPage() {
  const ctx = await requireRouteAccess("billing", "read");
  const role = requireStaffMemberRole(ctx);
  const canWrite = hasPermission(role, PERMISSIONS.billing.write);
  const canCollectPayment = hasPermission(role, PERMISSIONS.billing_collect.write);
  const [invoices, patients, procedures] = await Promise.all([
    getInvoices(),
    getPatients(),
    getProcedureCatalog(),
  ]);

  const serializedInvoices = invoices.map((invoice) =>
    serializeEntity(invoice, { payments: "array", items: "array", patient: "object" }),
  );

  return (
    <BillingClient
      invoices={serializedInvoices}
      patients={patients}
      procedures={procedures.map(serializeDecimal)}
      countryCode={ctx.tenant.countryCode}
      canWrite={canWrite}
      canCollectPayment={canCollectPayment}
      isSolo={isSoloClinic(
        (ctx.tenant as { clinicType?: string | null }).clinicType,
      )}
    />
  );
}
