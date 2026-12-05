export const runtime = "nodejs";

import { requireRouteAccess } from "@/lib/rbac/require-route-access";
import { db } from "@/lib/db";
import { serializeDecimal } from "@/lib/utils/serialize";
import { getVisitNumber } from "@/lib/clinical/treatment-plan-types";
import { hasPermission, PERMISSIONS } from "@/lib/rbac/permissions";
import { requireStaffMemberRole } from "@/lib/rbac/staff-role";
import { TreatmentPlansListClient } from "./treatment-plans-list-client";

export default async function TreatmentPlansPage() {
  const ctx = await requireRouteAccess("clinical_schedule", "read");
  // The list page is reachable with clinical_schedule read access alone (e.g.
  // reception), but Propose/Accept call clinical_chart.write-gated server
  // actions and are already rejected server-side for an unauthorized role —
  // this only keeps the buttons from being shown in the first place.
  const role = requireStaffMemberRole(ctx);
  const canManagePlan = hasPermission(role, PERMISSIONS.clinical_chart.write);

  const [plans, patients] = await Promise.all([
    db.treatmentPlan.findMany({
      where: { tenantId: ctx.tenant.id, deletedAt: null },
      include: {
        patient: { select: { id: true, firstName: true, lastName: true } },
        items: {
          select: {
            id: true,
            status: true,
            totalCost: true,
            visitNumber: true,
            phase: true,
            priority: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db.patient.findMany({
      where: { tenantId: ctx.tenant.id, deletedAt: null },
      orderBy: { lastName: "asc" },
      take: 200,
      select: { id: true, firstName: true, lastName: true },
    }),
  ]);

  return (
    <TreatmentPlansListClient
      plans={plans.map((plan) => ({
        id: plan.id,
        title: plan.title,
        status: plan.status,
        totalCost: Number(serializeDecimal(plan).totalCost ?? 0),
        totalEstimate: Number(plan.totalEstimate ?? plan.totalCost ?? 0),
        createdAt: plan.createdAt.toISOString(),
        patient: plan.patient,
        items: plan.items.map((item) => ({
          id: item.id,
          status: item.status,
          estimatedCost: Number(serializeDecimal(item).totalCost ?? 0),
          visitNumber: getVisitNumber(item),
          priority: item.priority ?? "ELECTIVE",
        })),
      }))}
      patients={patients}
      countryCode={ctx.tenant.countryCode ?? "AE"}
      canManagePlan={canManagePlan}
    />
  );
}
