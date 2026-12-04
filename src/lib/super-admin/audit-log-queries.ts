import { db } from "@/lib/db";
import { AuditAction, type AuditLog, type StaffMember } from "@prisma/client";

export type PlatformAuditRow = AuditLog & {
  user: StaffMember | null;
  tenant: { id: string; name: string; slug: string };
};

export type PlatformAuditLogFilters = {
  tenantId?: string;
  action?: AuditAction;
  entity?: string;
};

/**
 * Cross-tenant audit log for the superadmin console (see
 * /superadmin/audit-log). The per-tenant audit log on each tenant's detail
 * page (TenantAuditLogSection) already covers single-clinic history — this
 * is the platform-wide view for spotting patterns or investigating an
 * incident across all clinics at once.
 */
export async function listPlatformAuditLog(
  filters: PlatformAuditLogFilters,
  page: number,
  pageSize: number,
): Promise<{ rows: PlatformAuditRow[]; totalCount: number }> {
  const where = {
    ...(filters.tenantId ? { tenantId: filters.tenantId } : {}),
    ...(filters.action ? { action: filters.action } : {}),
    ...(filters.entity ? { entity: filters.entity } : {}),
  };

  const [rows, totalCount] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        user: true,
        tenant: { select: { id: true, name: true, slug: true } },
      },
    }),
    db.auditLog.count({ where }),
  ]);

  return { rows, totalCount };
}

export async function listDistinctAuditEntities(): Promise<string[]> {
  const rows = await db.auditLog.findMany({
    distinct: ["entity"],
    select: { entity: true },
    orderBy: { entity: "asc" },
    take: 200,
  });
  return rows.map((r) => r.entity);
}

export async function listTenantsForAuditFilter(): Promise<{ id: string; name: string }[]> {
  return db.tenant.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}
