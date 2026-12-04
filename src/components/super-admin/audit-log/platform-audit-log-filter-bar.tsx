"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AuditAction } from "@prisma/client";

const selectClass = "h-9 rounded-md border border-white/10 bg-zinc-900 px-2 text-sm text-zinc-100";

export function PlatformAuditLogFilterBar({
  tenants,
  entities,
  actions,
}: {
  tenants: { id: string; name: string }[];
  entities: string[];
  actions: AuditAction[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const tenantId = searchParams.get("tenantId") ?? "";
  const action = searchParams.get("action") ?? "";
  const entity = searchParams.get("entity") ?? "";
  const hasActiveFilters = !!(tenantId || action || entity);

  function updateParam(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    params.delete("page");
    router.push(`${pathname}?${params.toString()}`);
  }

  function clearFilters() {
    router.push(pathname);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={tenantId}
        onChange={(e) => updateParam("tenantId", e.target.value)}
        className={selectClass}
      >
        <option value="">All clinics</option>
        {tenants.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      <select
        value={action}
        onChange={(e) => updateParam("action", e.target.value)}
        className={selectClass}
      >
        <option value="">All actions</option>
        {actions.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>
      <select
        value={entity}
        onChange={(e) => updateParam("entity", e.target.value)}
        className={selectClass}
      >
        <option value="">All entities</option>
        {entities.map((e) => (
          <option key={e} value={e}>
            {e}
          </option>
        ))}
      </select>
      {hasActiveFilters && (
        <Button variant="ghost" size="sm" onClick={clearFilters} className="text-zinc-400 hover:text-white">
          <X className="h-3.5 w-3.5" />
          Clear filters
        </Button>
      )}
    </div>
  );
}
