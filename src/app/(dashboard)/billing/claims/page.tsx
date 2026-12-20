import { Suspense } from "react";
import { requireRouteAccess } from "@/lib/rbac/require-route-access";
import {
  getClaims,
  getClaimableInvoices,
} from "@/app/(dashboard)/features/insurance/claim-actions";
import { hasPermission, PERMISSIONS } from "@/lib/rbac/permissions";
import { requireStaffMemberRole } from "@/lib/rbac/staff-role";
import { ClaimsClient } from "./claims-client";

export default async function ClaimsPage() {
  const ctx = await requireRouteAccess("billing", "read");
  // This page is reachable with billing read access alone (e.g. reception
  // checking claim status), but every write action below (submit/approve/
  // deny/appeal/mark paid/write-off) calls a claim-actions server action
  // gated behind billing.write and is already rejected server-side for an
  // unauthorized role — this flag only keeps those buttons from being shown
  // in the first place, matching the pattern already used on billing/page.tsx
  // and the treatment-plan detail page.
  const role = requireStaffMemberRole(ctx);
  const canWrite = hasPermission(role, PERMISSIONS.billing.write);
  const [claims, claimableInvoices] = await Promise.all([
    getClaims(),
    getClaimableInvoices(),
  ]);

  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading claims…</div>}>
      <ClaimsClient
        claims={claims}
        claimableInvoices={claimableInvoices}
        countryCode={ctx.tenant.countryCode}
        canWrite={canWrite}
      />
    </Suspense>
  );
}
