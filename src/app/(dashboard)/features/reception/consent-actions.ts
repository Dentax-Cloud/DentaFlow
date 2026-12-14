"use server";

import { randomBytes } from "node:crypto";
import { requireTenantContext } from "@/lib/tenant/context";
import { requireStaffMemberRole } from "@/lib/rbac/staff-role";
import { hasPermission, PERMISSIONS } from "@/lib/rbac/permissions";
import { db } from "@/lib/db";
import { isEncounterSpineEnabled } from "@/lib/encounter/feature-flag";
import { createEncounterFromAppointment } from "@/lib/encounter/lifecycle";
import { revalidatePath } from "next/cache";

const SPINE_DISABLED_MESSAGE =
  "The encounter workspace is not enabled for this clinic. Contact your administrator.";

/**
 * Front-desk clinical-consent handoff (Module 6 Gate #2, moved to Reception
 * per user decision 2026-12-14 - patient reads and signs on their own
 * device/tablet at arrival, rather than clinical staff attesting on the
 * patient's behalf at the Gates stage).
 *
 * Accepts `consent.write` only (receptionist / admin) - this never reads or
 * writes the clinical chart, it only mints a short-lived, token-scoped
 * /visit/[token] link. The actual ConsentRecord write happens later, from
 * the public, unauthenticated signVisitConsent action in
 * src/app/visit/[token]/consent-sign-actions.ts, gated purely by possession
 * of that token - not by this permission.
 */
async function requireFrontOfficeConsentWrite() {
  const ctx = await requireTenantContext();
  const role = requireStaffMemberRole(ctx);
  if (!hasPermission(role, PERMISSIONS.consent.write)) {
    throw new Error("FORBIDDEN");
  }
  if (!isEncounterSpineEnabled(ctx.tenant)) {
    throw new Error(SPINE_DISABLED_MESSAGE);
  }
  return ctx;
}

/** Reception-minted links are meant for same-visit, in-person handoff - a
 * few hours comfortably covers arrival through being seen, even with
 * delays, without lingering like the clinician's 7-day take-home estimate
 * link (createVisitShareLink in encounter-spine-actions.ts). */
const CONSENT_LINK_TTL_MS = 12 * 60 * 60 * 1000;

export type StartConsentSigningResult =
  | { status: "already_signed"; attestedName: string | null; grantedAt: string }
  | { status: "link_ready"; shareUrl: string; expiresAt: string };

export async function startFrontOfficeConsentSigning(
  appointmentId: string,
): Promise<StartConsentSigningResult> {
  const ctx = await requireFrontOfficeConsentWrite();

  const appointment = await db.appointment.findFirst({
    where: {
      id: appointmentId,
      tenantId: ctx.tenantId,
      deletedAt: null,
      isBlock: false,
    },
    select: { id: true },
  });
  if (!appointment) {
    throw new Error("Appointment not found");
  }

  const encounter = await createEncounterFromAppointment({
    tenantId: ctx.tenantId,
    appointmentId: appointment.id,
    userId: ctx.staffMember?.id,
    staffMemberId: ctx.staffMember?.id ?? null,
  });

  const existing = await db.consentRecord.findFirst({
    where: {
      tenantId: ctx.tenantId,
      encounterId: encounter.id,
      purpose: "clinical",
      revokedAt: null,
    },
    orderBy: { grantedAt: "desc" },
  });
  if (existing) {
    revalidatePath("/reception");
    return {
      status: "already_signed",
      attestedName: existing.attestedName,
      grantedAt: existing.grantedAt.toISOString(),
    };
  }

  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + CONSENT_LINK_TTL_MS);

  await db.encounterVisitShare.create({
    data: {
      encounterId: encounter.id,
      tenantId: ctx.tenantId,
      token,
      expiresAt,
    },
  });

  const baseUrl = process.env.NEXTAUTH_URL ?? "http://localhost:3000";
  const shareUrl = `${baseUrl}/visit/${token}`;
  revalidatePath("/reception");
  return { status: "link_ready", shareUrl, expiresAt: expiresAt.toISOString() };
}
