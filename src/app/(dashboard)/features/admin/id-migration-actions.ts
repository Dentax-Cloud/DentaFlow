"use server";

import { requireTenantContext } from "@/lib/tenant/context";
import { db } from "@/lib/db";
import { assignCodestoExistingTenant } from "@/lib/ids/generate-ids";

export async function getIdMigrationStatus() {
  const ctx = await requireTenantContext();

  const [tenant, branchCount, branchesWithCode, patientTotal] = await Promise.all([
    db.tenant.findUnique({
      where: { id: ctx.tenantId },
      select: { tenantCode: true, globalTenantId: true, countryCode: true },
    }),
    db.branch.count({ where: { tenantId: ctx.tenantId } }),
    db.branch.count({ where: { tenantId: ctx.tenantId, branchCode: { not: null } } }),
    db.patient.count({ where: { tenantId: ctx.tenantId, deletedAt: null } }),
  ]);

  // F-10: patientId is now a required, per-tenant-unique column (see
  // prisma/migrations/20261205000001_finalize_patient_id_not_null_unique)
  // -- every non-deleted patient is guaranteed to have one, and Prisma's
  // generated type for a required String field no longer even allows
  // filtering on `patientId: { not: null }`. This always reads 0 pending
  // now; kept (rather than removed) so the existing id-migration-client.tsx
  // UI keeps working unchanged.
  return {
    tenantCode: tenant?.tenantCode ?? null,
    globalTenantId: tenant?.globalTenantId ?? null,
    countryCode: tenant?.countryCode ?? "AE",
    branchesTotal: branchCount,
    branchesWithCode,
    patientsTotal: patientTotal,
    patientsWithId: patientTotal,
    patientsPending: 0,
  };
}

export async function runIdMigration() {
  const ctx = await requireTenantContext();
  if (ctx.staffMember?.role !== "OWNER" && !ctx.isSuperAdmin) {
    throw new Error("Only clinic owners can run ID migration");
  }
  return assignCodestoExistingTenant(ctx.tenantId);
}
