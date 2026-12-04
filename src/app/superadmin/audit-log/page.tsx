import { AuditAction } from "@prisma/client";
import {
  listDistinctAuditEntities,
  listPlatformAuditLog,
  listTenantsForAuditFilter,
} from "@/lib/super-admin/audit-log-queries";
import { PlatformAuditLogFilterBar } from "@/components/super-admin/audit-log/platform-audit-log-filter-bar";
import { PlatformAuditLogTable } from "@/components/super-admin/audit-log/platform-audit-log-table";

export const runtime = "nodejs";

const PAGE_SIZE = 30;
const AUDIT_ACTIONS: AuditAction[] = [
  "CREATE",
  "UPDATE",
  "DELETE",
  "LOGIN",
  "EXPORT",
  "PERMISSION_CHANGE",
];

type Props = {
  searchParams: Promise<{
    tenantId?: string;
    action?: string;
    entity?: string;
    page?: string;
  }>;
};

export default async function PlatformAuditLogPage({ searchParams }: Props) {
  const { tenantId, action, entity, page: pageParam } = await searchParams;
  const page = Math.max(1, parseInt(pageParam ?? "1", 10) || 1);

  const validAction =
    action && (AUDIT_ACTIONS as string[]).includes(action) ? (action as AuditAction) : undefined;

  const [{ rows, totalCount }, tenants, entities] = await Promise.all([
    listPlatformAuditLog(
      { tenantId: tenantId || undefined, action: validAction, entity: entity || undefined },
      page,
      PAGE_SIZE,
    ),
    listTenantsForAuditFilter(),
    listDistinctAuditEntities(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold">Platform audit log</h2>
        <p className="text-sm text-zinc-400">
          Every tracked action across all clinics — plan changes, suspensions, password resets,
          deletions, and more. Use this to investigate an incident or spot a pattern platform-wide;
          each clinic&apos;s own audit log (on its detail page) covers just that one clinic.
        </p>
      </div>

      <PlatformAuditLogFilterBar tenants={tenants} entities={entities} actions={AUDIT_ACTIONS} />

      <PlatformAuditLogTable
        rows={rows}
        totalCount={totalCount}
        page={page}
        pageSize={PAGE_SIZE}
        currentFilters={{ tenantId, action: validAction, entity }}
      />
    </div>
  );
}
