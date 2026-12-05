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

  // Solo mode is just an alternate home page + theme (clinic type, changed
  // only by a superadmin, routes "solo" -> /solo, "practice" -> /dashboard)
  // wrapping the SAME underlying
  // feature pages (/patients, /billing, /inventory, ...) as Enterprise mode --
  // it is not a separate route tree or a plan/entitlement gate (isSoloClinic
  // confirmed to be a pure display preference). This used to redirect every
  // solo-type tenant away from every route under this shared layout, which
  // made /patients, /billing, /inventory etc. completely unreachable for
  // them -- including from the Solo home page's own action cards, whose
  // whole purpose is to link to these exact routes. The dashboard-home-only
  // version of this redirect now lives in dashboard/page.tsx instead, where
  // it belongs: visiting the bare /dashboard root still sends a solo tenant
  // to their own home page, but every other route under this layout is
  // reachable by both modes as intended.
  const clinicType =
    (ctx.tenant as { clinicType?: string | null }).clinicType ??
    (ctx.tenant as { clinicMode?: string | null }).clinicMode;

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
