"use server";

import { revalidatePath } from "next/cache";
import { requireTenantContext } from "@/lib/tenant/context";
import { db } from "@/lib/db";
import { isAccentColorId, type AccentColorId } from "@/lib/ui-theme/accent-color";
import { isFuturisticUiEnabled } from "@/lib/ui-theme/feature-flag";

export async function setTenantAccentColor(accentColorId: AccentColorId) {
  const ctx = await requireTenantContext();
  if (!ctx.staffMember) {
    return { success: false as const, error: "Not authorized" };
  }
  if (!isFuturisticUiEnabled(ctx.tenant)) {
    return { success: false as const, error: "Not enabled for this clinic" };
  }
  if (!isAccentColorId(accentColorId)) {
    return { success: false as const, error: "Invalid color" };
  }

  const tenant = await db.tenant.findUnique({
    where: { id: ctx.tenantId },
    select: { metadata: true },
  });
  const existingMetadata =
    tenant?.metadata && typeof tenant.metadata === "object" && !Array.isArray(tenant.metadata)
      ? (tenant.metadata as Record<string, unknown>)
      : {};

  await db.tenant.update({
    where: { id: ctx.tenantId },
    data: { metadata: { ...existingMetadata, uiAccentColor: accentColorId } },
  });

  revalidatePath("/");
  revalidatePath("/solo");
  revalidatePath("/dashboard");

  return { success: true as const, accentColorId };
}
