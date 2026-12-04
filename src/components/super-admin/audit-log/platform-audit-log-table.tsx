import Link from "next/link";
import { formatDate } from "@/lib/utils";
import type { PlatformAuditRow } from "@/lib/super-admin/audit-log-queries";
import { Button } from "@/components/ui/button";

const ACTION_STYLES: Record<string, string> = {
  CREATE: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
  UPDATE: "border-sky-400/30 bg-sky-400/10 text-sky-300",
  DELETE: "border-red-400/30 bg-red-400/10 text-red-300",
  LOGIN: "border-zinc-400/30 bg-zinc-400/10 text-zinc-300",
  EXPORT: "border-amber-400/30 bg-amber-400/10 text-amber-300",
  PERMISSION_CHANGE: "border-violet-400/30 bg-violet-400/10 text-violet-300",
};

function ActionBadge({ action }: { action: string }) {
  return (
    <span
      className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
        ACTION_STYLES[action] ?? "border-white/10 bg-white/5 text-zinc-300"
      }`}
    >
      {action}
    </span>
  );
}

export function PlatformAuditLogTable({
  rows,
  totalCount,
  page,
  pageSize,
  currentFilters,
}: {
  rows: PlatformAuditRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  /** The active filter query params (tenantId/action/entity), so pagination links keep them. */
  currentFilters: Record<string, string | undefined>;
}) {
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  function pageHref(targetPage: number) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(currentFilters)) {
      if (value) params.set(key, value);
    }
    params.set("page", String(targetPage));
    return `/superadmin/audit-log?${params.toString()}`;
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-400">
        {totalCount} event{totalCount === 1 ? "" : "s"} total · page {page} of {totalPages}
      </p>

      {rows.length === 0 ? (
        <p className="rounded-lg border border-white/10 p-6 text-center text-sm text-zinc-500">
          No audit events match the current filters.
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-white/10">
          <table className="w-full text-sm">
            <thead className="bg-white/5 text-left text-zinc-400">
              <tr>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Clinic</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">By</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((log) => (
                <tr key={log.id} className="border-t border-white/10 align-top">
                  <td className="whitespace-nowrap px-4 py-3 text-zinc-400">
                    {formatDate(log.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/superadmin/tenants/${log.tenant.id}`}
                      className="font-medium hover:text-sky-400"
                    >
                      {log.tenant.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <ActionBadge action={log.action} />
                  </td>
                  <td className="px-4 py-3 text-zinc-300">
                    {log.entity}
                    {log.entityId && (
                      <div className="font-mono text-[10px] text-zinc-600">{log.entityId}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-zinc-400">
                    {log.user
                      ? [log.user.firstName, log.user.lastName].filter(Boolean).join(" ") ||
                        log.user.email
                      : "System"}
                  </td>
                  <td className="max-w-xs px-4 py-3 text-xs text-zinc-500">
                    {log.metadata && typeof log.metadata === "object"
                      ? JSON.stringify(log.metadata)
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center gap-2">
          {page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={pageHref(page - 1)}>Previous</Link>
            </Button>
          ) : (
            <Button variant="outline" size="sm" disabled>
              Previous
            </Button>
          )}
          {page < totalPages ? (
            <Button asChild variant="outline" size="sm">
              <Link href={pageHref(page + 1)}>Next</Link>
            </Button>
          ) : (
            <Button variant="outline" size="sm" disabled>
              Next
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
