export const runtime = "nodejs";

import { redirect } from "next/navigation";
import { getServerAuthSession } from "@/lib/auth";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getTenantContext } from "@/lib/tenant/context";
import { isMaintenanceMode } from "@/lib/settings/platform-settings";
import {
  ACCOUNT_SETUP_INCOMPLETE_PATH,
  requireStaffMemberRole,
} from "@/lib/rbac/staff-role";
import { isHrModuleEnabled } from "@/lib/hr/feature-flag";
import { db } from "@/lib/db";
import { isEncounterSpineEnabled } from "@/lib/encounter/feature-flag";
import { isSoloClinic } from "@/lib/clinic-type";
import { isFuturisticUiEnabled } from "@/lib/ui-theme/feature-flag";
import { getTenantAccentColorId } from "@/lib/ui-theme/accent-color";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerAuthSession();
  if (!session?.user?.id) redirect("/login");

  if (session.user.isSuperAdmin) {
    redirect("/superadmin/tenants");
  }

  if (await isMaintenanceMode()) {
    redirect("/maintenance");
  }

  const ctx = await getTenantContext();
  if (!ctx) redirect("/select-org");

  if (ctx.tenant.status === "SUSPENDED" || ctx.tenant.status === "CLOSED") {
    redirect("/pending-approval");
  }

  if (!ctx.staffMember) {
    redirect(ACCOUNT_SETUP_INCOMPLETE_PATH);
  }

  const clinicType =
    (ctx.tenant as { clinicType?: string | null }).clinicType ??
    (ctx.tenant as { clinicMode?: string | null }).clinicMode;

  if (isSoloClinic(clinicType)) {
    redirect("/solo");
  }

  const userRole = requireStaffMemberRole(ctx);
  const spineEnabled = isEncounterSpineEnabled(ctx.tenant);

  let showHrSelfService = false;
  if (isHrModuleEnabled(ctx.tenant) && ctx.staffMember.id) {
    const linked = await db.employee.findFirst({
      where: {
        tenantId: ctx.tenantId,
        staffMemberId: ctx.staffMember.id,
        deletedAt: null,
      },
      select: { id: true },
    });
    showHrSelfService = Boolean(linked);
  }

  return (
    <DashboardShell
      userRole={userRole}
      user={
        ctx.staffMember
          ? {
              firstName: ctx.staffMember.firstName,
              lastName: ctx.staffMember.lastName,
              email: ctx.staffMember.email,
              avatarUrl: ctx.staffMember.avatarUrl,
              staffRef: ctx.staffMember.staffRef,
            }
          : undefined
      }
      tenantName={ctx.tenant.name}
      tenantLogoUrl={ctx.tenant.logoUrl}
      trialDaysLeft={
        ctx.tenant.subscriptionStatus === "TRIALING"
          ? ctx.trial.trialDaysRemaining
          : null
      }
      showHrSelfService={showHrSelfService}
      showHrNav={isHrModuleEnabled(ctx.tenant)}
      spineEnabled={spineEnabled}
      clinicMode={clinicType ?? null}
      futuristicUiEnabled={isFuturisticUiEnabled(ctx.tenant)}
      accentColorId={getTenantAccentColorId(ctx.tenant)}
    >
      {children}
    </DashboardShell>
  );
}
